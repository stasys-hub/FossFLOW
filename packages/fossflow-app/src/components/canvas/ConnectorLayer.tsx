import {
  type Connector,
  type Coords,
  DEFAULT_TILE_SIZE,
  findPath,
  getTileBounds,
  isoToScreen,
  type ScreenPoint,
  tileKey,
  type ViewNode
} from '@fossflow/core';
import type React from 'react';
import { Fragment, useMemo } from 'react';
import { useEditorStore } from '@/store/editorStore';
import type { EditorTool } from '@/types/editor';
import {
  formatSvgPoints,
  getPolylineMidpoint,
  resolveDiagramColor,
  simplifyCollinearPoints,
  trimSegmentEndpoint
} from './canvasMath';

/** Live in-progress connector draft state rendered while using the `connector` tool. */
export interface ConnectorDraft {
  sourceNodeId: string;
  sourceTile: Coords;
  targetWorld: ScreenPoint;
  hoveredTargetNodeId: string | null;
}

export interface ConnectorLayerProps {
  /** Connectors belonging to the active diagram view. */
  connectors: readonly Connector[];
  /** View nodes used for anchor resolution and obstacle avoidance. */
  viewNodes: readonly ViewNode[];
  /** Document color palette lookup map. */
  colorMap: ReadonlyMap<string, string>;
  /** Currently active editor tool. */
  tool: EditorTool;
  /** Selected connector IDs from editor selection state. */
  selectedConnectorIds: readonly string[];
  /** Active draft connector preview (if currently drawing/connecting). */
  connectorDraft: ConnectorDraft | null;
  /** Whether temporary Spacebar panning is currently active. */
  isSpacePanning: boolean;
  /** Invoked on right-click (`contextmenu`) on a connector. */
  onConnectorContextMenu?: (connector: Connector, event: React.MouseEvent<SVGGElement>) => void;
  /** Full horizontal width of one isometric tile in world pixels. */
  tileSize?: number;
}

interface RoutedConnectorEntry {
  connector: Connector;
  points: ScreenPoint[];
  midpoint: ScreenPoint | undefined;
}

const DEFAULT_CONNECTOR_COLOR = '#64748b';
const MAX_INTERACTIVE_PATHFINDER_CELLS = 100_000;

const sanitizeMarkerKey = (color: string): string => color.replace(/[^a-zA-Z0-9_-]/g, '_');

const resolveConnectorWaypoints = (
  connector: Connector,
  nodeTileMap: ReadonlyMap<string, Coords>,
  anchorTileMap: ReadonlyMap<string, Coords>
): Coords[] => {
  const waypoints: Coords[] = [];
  for (const anchor of connector.anchors) {
    if (anchor.ref.tile) {
      waypoints.push(anchor.ref.tile);
    } else if (anchor.ref.item) {
      const tile = nodeTileMap.get(anchor.ref.item);
      if (!tile) return [];
      waypoints.push(tile);
    } else if (anchor.ref.anchor) {
      const tile = anchorTileMap.get(anchor.ref.anchor);
      if (!tile) return [];
      waypoints.push(tile);
    }
  }
  return waypoints.length >= 2 ? waypoints : [];
};

const routeWaypoints = (
  waypoints: readonly Coords[],
  allNodeTiles: ReadonlySet<string>,
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
): Coords[] => {
  const offsetX = bounds.minX - 2;
  const offsetY = bounds.minY - 2;
  const gridSize = {
    width: bounds.maxX - bounds.minX + 5,
    height: bounds.maxY - bounds.minY + 5
  };

  const usePathfinder =
    gridSize.width > 0 &&
    gridSize.height > 0 &&
    gridSize.width * gridSize.height <= MAX_INTERACTIVE_PATHFINDER_CELLS;

  const fullPath: Coords[] = [];

  for (let i = 0; i < waypoints.length - 1; i += 1) {
    const start = waypoints[i];
    const end = waypoints[i + 1];
    if (!start || !end) continue;

    let segment: Coords[] = [];
    if (usePathfinder) {
      const shiftedFrom = { x: start.x - offsetX, y: start.y - offsetY };
      const shiftedTo = { x: end.x - offsetX, y: end.y - offsetY };
      const startKey = tileKey(start);
      const endKey = tileKey(end);

      const blocked = new Set<string>();
      for (const rawKey of allNodeTiles) {
        if (rawKey === startKey || rawKey === endKey) continue;
        const parts = rawKey.split(',');
        const rx = Number(parts[0]);
        const ry = Number(parts[1]);
        if (Number.isInteger(rx) && Number.isInteger(ry)) {
          blocked.add(`${rx - offsetX},${ry - offsetY}`);
        }
      }

      const routedWithAvoidance = findPath({
        gridSize,
        from: shiftedFrom,
        to: shiftedTo,
        blocked
      });
      const resolved =
        routedWithAvoidance.length > 0
          ? routedWithAvoidance
          : findPath({ gridSize, from: shiftedFrom, to: shiftedTo });
      segment = resolved.map((pt) => ({ x: pt.x + offsetX, y: pt.y + offsetY }));
    }

    // Fallback to direct line when out of pathfinder bounds or unreachable.
    if (segment.length === 0) {
      segment = [start, end];
    }

    for (const [segIndex, tile] of segment.entries()) {
      if (i > 0 && segIndex === 0) continue;
      fullPath.push(tile);
    }
  }

  return fullPath;
};

const getDashArray = (style: Connector['style']): string | undefined => {
  if (style === 'DASHED') return '10 6';
  if (style === 'DOTTED') return '3 5';
  return undefined;
};

/**
 * Renders routed isometric connectors with A* obstacle avoidance, stroke patterns, directional SVG
 * `<marker>` arrowheads, midpoint description badges, wide click hit-targets, and live draft
 * preview lines.
 */
export function ConnectorLayer({
  connectors,
  viewNodes,
  colorMap,
  tool,
  selectedConnectorIds,
  connectorDraft,
  isSpacePanning,
  onConnectorContextMenu,
  tileSize = DEFAULT_TILE_SIZE
}: ConnectorLayerProps) {
  const selectedSet = useMemo(() => new Set(selectedConnectorIds), [selectedConnectorIds]);
  const canInteract = tool === 'select' && !isSpacePanning;

  const nodeTileMap = useMemo(
    () => new Map<string, Coords>(viewNodes.map((node) => [node.id, node.tile])),
    [viewNodes]
  );

  // Memoize A* routing on connector/node geometry so panning and zooming stay 120fps.
  const routedEntries = useMemo<RoutedConnectorEntry[]>(() => {
    const allNodeTiles = new Set<string>(viewNodes.map((node) => tileKey(node.tile)));
    const anchorTileMap = new Map<string, Coords>();
    const allTiles: Coords[] = viewNodes.map((node) => node.tile);

    for (const connector of connectors) {
      for (const anchor of connector.anchors) {
        if (anchor.ref.tile) {
          anchorTileMap.set(anchor.id, anchor.ref.tile);
          allTiles.push(anchor.ref.tile);
        } else if (anchor.ref.item) {
          const tile = nodeTileMap.get(anchor.ref.item);
          if (tile) {
            anchorTileMap.set(anchor.id, tile);
          }
        }
      }
    }

    const bounds = getTileBounds(allTiles) ?? { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    const trimDist = tileSize * 0.28;
    const entries: RoutedConnectorEntry[] = [];

    for (const connector of connectors) {
      const waypoints = resolveConnectorWaypoints(connector, nodeTileMap, anchorTileMap);
      if (waypoints.length < 2) continue;

      const routedTiles = routeWaypoints(waypoints, allNodeTiles, bounds);
      if (routedTiles.length < 2) continue;

      const rawScreenPts = routedTiles.map((tile) => isoToScreen(tile, tileSize));
      const screenPts = simplifyCollinearPoints(rawScreenPts);
      if (screenPts.length < 2) continue;

      const firstAnchor = connector.anchors[0];
      const lastAnchor = connector.anchors[connector.anchors.length - 1];
      const p0 = screenPts[0];
      const p1 = screenPts[1];
      if (firstAnchor?.ref.item && p0 && p1) {
        screenPts[0] = trimSegmentEndpoint(p1, p0, trimDist);
      }

      const lastIdx = screenPts.length - 1;
      const pn = screenPts[lastIdx];
      const prev = screenPts[lastIdx - 1];
      if (lastAnchor?.ref.item && pn && prev) {
        screenPts[lastIdx] = trimSegmentEndpoint(prev, pn, trimDist);
      }

      entries.push({
        connector,
        points: screenPts,
        midpoint: getPolylineMidpoint(screenPts)
      });
    }

    return entries;
  }, [connectors, nodeTileMap, tileSize, viewNodes]);

  // Collect all distinct stroke colors needed for SVG `<marker>` arrowhead definitions.
  const markerColors = useMemo(() => {
    const colors = new Set<string>(['var(--accent)', DEFAULT_CONNECTOR_COLOR]);
    for (const entry of routedEntries) {
      colors.add(resolveDiagramColor(entry.connector.color, colorMap, DEFAULT_CONNECTOR_COLOR));
    }
    return Array.from(colors);
  }, [colorMap, routedEntries]);

  const handleConnectorPointerDown = (
    event: React.PointerEvent<SVGGElement>,
    connectorId: string
  ) => {
    if (!canInteract || event.button !== 0) return;
    event.stopPropagation();

    const store = useEditorStore.getState();
    if (event.shiftKey) {
      const exists = store.selection.connectorIds.includes(connectorId);
      const nextIds = exists
        ? store.selection.connectorIds.filter((id) => id !== connectorId)
        : [...store.selection.connectorIds, connectorId];
      store.setSelection({ connectorIds: nextIds });
    } else {
      store.setSelection({
        nodeIds: [],
        zoneIds: [],
        connectorIds: [connectorId],
        textBoxIds: []
      });
    }
  };

  let draftPoints: [ScreenPoint, ScreenPoint] | null = null;
  if (connectorDraft) {
    const sourceWorld = isoToScreen(connectorDraft.sourceTile, tileSize);
    const snappedTargetTile =
      connectorDraft.hoveredTargetNodeId &&
      connectorDraft.hoveredTargetNodeId !== connectorDraft.sourceNodeId
        ? nodeTileMap.get(connectorDraft.hoveredTargetNodeId)
        : undefined;
    const rawTarget = snappedTargetTile
      ? isoToScreen(snappedTargetTile, tileSize)
      : connectorDraft.targetWorld;
    const trimmedTarget = snappedTargetTile
      ? trimSegmentEndpoint(sourceWorld, rawTarget, tileSize * 0.28)
      : rawTarget;
    draftPoints = [sourceWorld, trimmedTarget];
  }

  return (
    <g className="fossflow-connectors">
      <defs>
        {markerColors.map((color) => {
          const key = sanitizeMarkerKey(color);
          return (
            <Fragment key={key}>
              <marker
                id={`ff-arrow-end-${key}`}
                viewBox="0 0 10 10"
                refX={8.5}
                refY={5}
                markerWidth={11}
                markerHeight={11}
                markerUnits="userSpaceOnUse"
                orient="auto"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill={color} />
              </marker>
              <marker
                id={`ff-arrow-start-${key}`}
                viewBox="0 0 10 10"
                refX={1.5}
                refY={5}
                markerWidth={11}
                markerHeight={11}
                markerUnits="userSpaceOnUse"
                orient="auto"
              >
                <path d="M 10 1 L 0 5 L 10 9 z" fill={color} />
              </marker>
            </Fragment>
          );
        })}
      </defs>

      {routedEntries.map(({ connector, points, midpoint }) => {
        const isSelected = selectedSet.has(connector.id);
        const baseColor = resolveDiagramColor(connector.color, colorMap, DEFAULT_CONNECTOR_COLOR);
        const strokeColor = isSelected ? 'var(--accent)' : baseColor;
        const markerKey = sanitizeMarkerKey(strokeColor);
        const strokeWidth = Math.max(2, Math.min(8, connector.width * 0.28));
        const dashArray = getDashArray(connector.style);
        const pointsAttr = formatSvgPoints(points);

        const hasEndArrow =
          connector.direction === 'FORWARD' || connector.direction === 'BIDIRECTIONAL';
        const hasStartArrow =
          connector.direction === 'BACKWARD' || connector.direction === 'BIDIRECTIONAL';

        const descText = connector.description?.trim() ?? '';
        const descWidth = descText.length > 0 ? Math.max(44, descText.length * 6.8 + 16) : 0;

        return (
          // biome-ignore lint/a11y/noStaticElementInteractions: SVG connector primitive relies on canvas application keyboard navigation and pointer/context gestures.
          <g
            key={connector.id}
            data-connector-id={connector.id}
            style={{
              cursor: canInteract ? 'pointer' : undefined,
              pointerEvents: canInteract ? 'auto' : 'none'
            }}
            onPointerDown={(event) => handleConnectorPointerDown(event, connector.id)}
            onContextMenu={(event) => {
              if (!onConnectorContextMenu) return;
              event.preventDefault();
              event.stopPropagation();
              onConnectorContextMenu(connector, event);
            }}
          >
            {/* Wide transparent hit-stroke so thin connectors remain effortless to click. */}
            <polyline
              points={pointsAttr}
              fill="none"
              stroke="transparent"
              strokeWidth={18}
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {isSelected && (
              <polyline
                points={pointsAttr}
                fill="none"
                stroke="var(--accent)"
                strokeOpacity={0.28}
                strokeWidth={strokeWidth + 6}
                strokeLinecap="round"
                strokeLinejoin="round"
                pointerEvents="none"
              />
            )}

            <polyline
              points={pointsAttr}
              fill="none"
              stroke={strokeColor}
              strokeWidth={strokeWidth}
              strokeDasharray={dashArray}
              strokeLinecap="round"
              strokeLinejoin="round"
              markerEnd={hasEndArrow ? `url(#ff-arrow-end-${markerKey})` : undefined}
              markerStart={hasStartArrow ? `url(#ff-arrow-start-${markerKey})` : undefined}
              pointerEvents="none"
            />

            {descText.length > 0 && midpoint && (
              <g pointerEvents="none">
                <rect
                  x={midpoint.x - descWidth / 2}
                  y={midpoint.y - 10}
                  width={descWidth}
                  height={20}
                  rx={10}
                  fill="var(--surface-elevated)"
                  stroke={strokeColor}
                  strokeWidth={1.1}
                />
                <text
                  x={midpoint.x}
                  y={midpoint.y + 3.5}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight={600}
                  fill="var(--text-primary)"
                  style={{ userSelect: 'none' }}
                >
                  {descText}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {draftPoints && (
        <polyline
          points={formatSvgPoints(draftPoints)}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2.5}
          strokeDasharray="6 4"
          strokeLinecap="round"
          markerEnd={`url(#ff-arrow-end-${sanitizeMarkerKey('var(--accent)')})`}
          pointerEvents="none"
          data-connector-draft="true"
        />
      )}
    </g>
  );
}

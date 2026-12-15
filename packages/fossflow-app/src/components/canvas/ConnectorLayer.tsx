import {
  type Connector,
  type Coords,
  DEFAULT_TILE_SIZE,
  findPath,
  getPolylinePointAt,
  getTileBounds,
  isoToScreen,
  type ScreenPoint,
  tileKey,
  type ViewNode
} from '@fossflow/core';
import type React from 'react';
import { Fragment, useEffect, useMemo, useRef } from 'react';
import { useEditorStore } from '@/store/editorStore';
import type { EditorTool } from '@/types/editor';
import {
  buildConnectNodesCommand,
  type CanvasRect,
  type EditableConnectorRoute,
  extractConnectorRoute,
  findClosestAnchorSegmentIndex,
  formatSvgPoints,
  pruneRedundantWaypoints,
  resolveDiagramColor,
  screenToTile,
  screenToWorld,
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
  /** Active diagram view ID for command dispatches. */
  viewId: string;
  /** Document color palette lookup map. */
  colorMap: ReadonlyMap<string, string>;
  /** Currently active editor tool. */
  tool: EditorTool;
  /** Selected connector IDs from editor selection state. */
  selectedConnectorIds: readonly string[];
  /** Active draft connector preview (if currently drawing/connecting). */
  connectorDraft: ConnectorDraft | null;
  /** Getter returning the live canvas bounding rect for pointer-to-tile projection. */
  getCanvasRect: () => CanvasRect;
  /** Whether temporary Spacebar panning is currently active. */
  isSpacePanning: boolean;
  /** Invoked on right-click (`contextmenu`) on a connector. */
  onConnectorContextMenu?: (connector: Connector, event: React.MouseEvent<SVGGElement>) => void;
  /** Registers an active drag cancellation handler so pressing `Escape` rolls back the drag. */
  registerDragCancel?: (cancel: (() => void) | null) => void;
  /** Full horizontal width of one isometric tile in world pixels. */
  tileSize?: number;
}

interface RoutedConnectorEntry {
  connector: Connector;
  points: ScreenPoint[];
  labelPoint: ScreenPoint | undefined;
  editableRoute: EditableConnectorRoute | null;
  anchorPoints: ScreenPoint[];
  segmentMidpoints: ScreenPoint[];
}

interface WaypointDragSessionOptions {
  connectorId: string;
  route: EditableConnectorRoute;
  sourceTile: Coords;
  targetTile: Coords;
  waypointIndex: number;
  mode: 'insert' | 'move';
  startClientX: number;
  startClientY: number;
  thresholdPx: number;
  initialTile: Coords | null;
}

const DEFAULT_CONNECTOR_COLOR = '#64748b';
const MAX_INTERACTIVE_PATHFINDER_CELLS = 100_000;
const DRAG_THRESHOLD_PX = 4;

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
): { fullPath: Coords[]; segments: Coords[][] } => {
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
  const segments: Coords[][] = [];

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

    segments.push(segment);
    for (const [segIndex, tile] of segment.entries()) {
      if (i > 0 && segIndex === 0) continue;
      fullPath.push(tile);
    }
  }

  return { fullPath, segments };
};

const getDashArray = (style: Connector['style']): string | undefined => {
  if (style === 'DASHED') return '10 6';
  if (style === 'DOTTED') return '3 5';
  return undefined;
};

/**
 * Renders routed isometric connectors with A* obstacle avoidance, stroke patterns, directional SVG
 * `<marker>` arrowheads, midpoint description badges, wide click hit-targets, interactive bend/waypoint
 * handles, and live draft preview lines.
 */
export function ConnectorLayer({
  connectors,
  viewNodes,
  viewId,
  colorMap,
  tool,
  selectedConnectorIds,
  connectorDraft,
  getCanvasRect,
  isSpacePanning,
  onConnectorContextMenu,
  registerDragCancel,
  tileSize = DEFAULT_TILE_SIZE
}: ConnectorLayerProps) {
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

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
      const anchorTiles = resolveConnectorWaypoints(connector, nodeTileMap, anchorTileMap);
      if (anchorTiles.length < 2) continue;

      const { fullPath: routedTiles, segments } = routeWaypoints(anchorTiles, allNodeTiles, bounds);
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

      const editableRoute = extractConnectorRoute(connector);
      const anchorPoints = anchorTiles.map((tile) => isoToScreen(tile, tileSize));
      const segmentMidpoints: ScreenPoint[] = [];

      if (editableRoute && segments.length === editableRoute.waypoints.length + 1) {
        for (let segIdx = 0; segIdx < segments.length; segIdx += 1) {
          const segTiles = segments[segIdx];
          const fromPt = anchorPoints[segIdx];
          const toPt = anchorPoints[segIdx + 1];
          if (!segTiles || !fromPt || !toPt) continue;

          const segScreenPts = simplifyCollinearPoints(
            segTiles.map((tile) => isoToScreen(tile, tileSize))
          );
          const chordMid: ScreenPoint = {
            x: (fromPt.x + toPt.x) / 2,
            y: (fromPt.y + toPt.y) / 2
          };
          segmentMidpoints.push(getPolylinePointAt(segScreenPts, 0.5) ?? chordMid);
        }
      }

      entries.push({
        connector,
        points: screenPts,
        labelPoint: getPolylinePointAt(screenPts, connector.labelPosition ?? 0.5),
        editableRoute,
        anchorPoints,
        segmentMidpoints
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

  const startWaypointDragSession = ({
    connectorId,
    route,
    sourceTile,
    targetTile,
    waypointIndex,
    mode,
    startClientX,
    startClientY,
    thresholdPx,
    initialTile
  }: WaypointDragSessionOptions) => {
    cleanupRef.current?.();

    let didStart = false;
    let lastTile = initialTile ? { x: initialTile.x, y: initialTile.y } : null;
    let latestWaypoints = route.waypoints;

    const getLiveConnector = (store: ReturnType<typeof useEditorStore.getState>) => {
      const currentView =
        store.document.views.find((v) => v.id === viewId) ?? store.document.views[0];
      return currentView?.connectors.find((c) => c.id === connectorId);
    };

    const buildUpdatedWaypoints = (tile: Coords): Coords[] => {
      if (mode === 'insert') {
        const next = [...route.waypoints];
        next.splice(waypointIndex, 0, { x: tile.x, y: tile.y });
        return next;
      }
      return route.waypoints.map((wp, idx) =>
        idx === waypointIndex ? { x: tile.x, y: tile.y } : wp
      );
    };

    const teardown = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      cleanupRef.current = null;
      registerDragCancel?.(null);
    };

    const cancelDrag = () => {
      teardown();
      if (didStart) {
        didStart = false;
        useEditorStore.getState().rollbackTransaction();
      }
    };

    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (!didStart && thresholdPx > 0) {
        const dist = Math.hypot(moveEvent.clientX - startClientX, moveEvent.clientY - startClientY);
        if (dist <= thresholdPx) {
          return;
        }
      }

      const currentStore = useEditorStore.getState();
      // Always re-read from the live store so concurrent sync/MCP edits to style or colour survive the drag.
      const liveConnector = getLiveConnector(currentStore);
      if (!liveConnector) {
        cancelDrag();
        return;
      }

      const nextTile = screenToTile(
        { x: moveEvent.clientX, y: moveEvent.clientY },
        getCanvasRect(),
        currentStore.viewport,
        tileSize
      );

      if (lastTile && nextTile.x === lastTile.x && nextTile.y === lastTile.y) {
        return;
      }

      if (!didStart) {
        didStart = true;
        currentStore.beginTransaction();
      }

      lastTile = nextTile;
      latestWaypoints = buildUpdatedWaypoints(nextTile);

      currentStore.executeCommand(
        buildConnectNodesCommand(
          viewId,
          liveConnector,
          route.sourceItemId,
          route.targetItemId,
          latestWaypoints
        )
      );
    };

    const finishDrag = () => {
      teardown();

      if (!didStart) return;

      const currentStore = useEditorStore.getState();
      const liveConnector = getLiveConnector(currentStore);
      const cleaned = pruneRedundantWaypoints(latestWaypoints, sourceTile, targetTile);
      if (liveConnector && cleaned.length !== latestWaypoints.length) {
        currentStore.executeCommand(
          buildConnectNodesCommand(
            viewId,
            liveConnector,
            route.sourceItemId,
            route.targetItemId,
            cleaned
          )
        );
      }
      currentStore.commitTransaction();
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    cleanupRef.current = finishDrag;
    registerDragCancel?.(cancelDrag);
  };

  const handleConnectorPointerDown = (
    event: React.PointerEvent<SVGGElement>,
    entry: RoutedConnectorEntry
  ) => {
    if (!canInteract || event.button !== 0) return;
    event.stopPropagation();

    const { connector, editableRoute, anchorPoints } = entry;
    const store = useEditorStore.getState();
    if (event.shiftKey) {
      const exists = store.selection.connectorIds.includes(connector.id);
      const nextIds = exists
        ? store.selection.connectorIds.filter((id) => id !== connector.id)
        : [...store.selection.connectorIds, connector.id];
      store.setSelection({ connectorIds: nextIds });
      return;
    }

    store.setSelection({
      nodeIds: [],
      zoneIds: [],
      connectorIds: [connector.id],
      textBoxIds: []
    });

    if (!editableRoute) return;
    const sourceTile = nodeTileMap.get(editableRoute.sourceItemId);
    const targetTile = nodeTileMap.get(editableRoute.targetItemId);
    if (!sourceTile || !targetTile) return;

    event.preventDefault();
    const pointerWorld = screenToWorld(
      { x: event.clientX, y: event.clientY },
      getCanvasRect(),
      store.viewport
    );
    const insertIndex = findClosestAnchorSegmentIndex(pointerWorld, anchorPoints);

    startWaypointDragSession({
      connectorId: connector.id,
      route: editableRoute,
      sourceTile,
      targetTile,
      waypointIndex: insertIndex,
      mode: 'insert',
      startClientX: event.clientX,
      startClientY: event.clientY,
      thresholdPx: DRAG_THRESHOLD_PX,
      initialTile: null
    });
  };

  const handleWaypointPointerDown = (
    event: React.PointerEvent<SVGCircleElement>,
    connector: Connector,
    route: EditableConnectorRoute,
    waypointIndex: number,
    waypointTile: Coords
  ) => {
    if (!canInteract || event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();

    const sourceTile = nodeTileMap.get(route.sourceItemId);
    const targetTile = nodeTileMap.get(route.targetItemId);
    if (!sourceTile || !targetTile) return;

    startWaypointDragSession({
      connectorId: connector.id,
      route,
      sourceTile,
      targetTile,
      waypointIndex,
      mode: 'move',
      startClientX: event.clientX,
      startClientY: event.clientY,
      thresholdPx: 0,
      initialTile: waypointTile
    });
  };

  const handleWaypointDoubleClick = (
    event: React.MouseEvent<SVGCircleElement>,
    connector: Connector,
    route: EditableConnectorRoute,
    waypointIndex: number
  ) => {
    if (!canInteract) return;
    event.stopPropagation();
    event.preventDefault();

    const store = useEditorStore.getState();
    const currentView =
      store.document.views.find((v) => v.id === viewId) ?? store.document.views[0];
    const liveConnector = currentView?.connectors.find((c) => c.id === connector.id) ?? connector;
    const nextWaypoints = route.waypoints.filter((_, idx) => idx !== waypointIndex);
    store.executeCommand(
      buildConnectNodesCommand(
        viewId,
        liveConnector,
        route.sourceItemId,
        route.targetItemId,
        nextWaypoints
      )
    );
  };

  const handleMidpointPointerDown = (
    event: React.PointerEvent<SVGCircleElement>,
    connector: Connector,
    route: EditableConnectorRoute,
    segmentIndex: number
  ) => {
    if (!canInteract || event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();

    const sourceTile = nodeTileMap.get(route.sourceItemId);
    const targetTile = nodeTileMap.get(route.targetItemId);
    if (!sourceTile || !targetTile) return;

    startWaypointDragSession({
      connectorId: connector.id,
      route,
      sourceTile,
      targetTile,
      waypointIndex: segmentIndex,
      mode: 'insert',
      startClientX: event.clientX,
      startClientY: event.clientY,
      thresholdPx: 0,
      initialTile: null
    });
  };

  let draftPoints: [ScreenPoint, ScreenPoint] | null = null;
  let isDraftSnapped = false;
  if (connectorDraft) {
    const sourceWorld = isoToScreen(connectorDraft.sourceTile, tileSize);
    const snappedTargetTile =
      connectorDraft.hoveredTargetNodeId &&
      connectorDraft.hoveredTargetNodeId !== connectorDraft.sourceNodeId
        ? nodeTileMap.get(connectorDraft.hoveredTargetNodeId)
        : undefined;
    isDraftSnapped = Boolean(snappedTargetTile);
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

      {routedEntries.map((entry) => {
        const { connector, points, labelPoint, editableRoute, segmentMidpoints } = entry;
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
        const showHandles = isSelected && canInteract && editableRoute !== null;
        const isAnimated = connector.animated === true;
        const flowClass =
          connector.direction === 'BACKWARD'
            ? 'fossflow-connector-flow-backward'
            : 'fossflow-connector-flow-forward';

        return (
          // biome-ignore lint/a11y/noStaticElementInteractions: SVG connector primitive relies on canvas application keyboard navigation and pointer/context gestures.
          <g
            key={connector.id}
            data-connector-id={connector.id}
            data-animated={isAnimated ? 'true' : undefined}
            style={{
              cursor: canInteract ? (isSelected ? 'grab' : 'pointer') : undefined,
              pointerEvents: canInteract ? 'auto' : 'none'
            }}
            onPointerDown={(event) => handleConnectorPointerDown(event, entry)}
            onContextMenu={(event) => {
              if (!onConnectorContextMenu) return;
              event.preventDefault();
              event.stopPropagation();
              onConnectorContextMenu(connector, event);
            }}
          >
            {/* Wide transparent hit-stroke so thin connectors remain effortless to click and drag. */}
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

            {isAnimated && connector.style === 'SOLID' && (
              <polyline
                points={pointsAttr}
                fill="none"
                stroke={strokeColor}
                strokeOpacity={0.28}
                strokeWidth={strokeWidth}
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
              strokeDasharray={isAnimated && connector.style === 'SOLID' ? '10 6' : dashArray}
              strokeLinecap="round"
              strokeLinejoin="round"
              className={isAnimated ? flowClass : undefined}
              markerEnd={hasEndArrow ? `url(#ff-arrow-end-${markerKey})` : undefined}
              markerStart={hasStartArrow ? `url(#ff-arrow-start-${markerKey})` : undefined}
              pointerEvents="none"
            />

            {descText.length > 0 && labelPoint && (
              <g
                pointerEvents="none"
                data-connector-label={connector.id}
                data-label-position={String(connector.labelPosition ?? 0.5)}
              >
                <rect
                  x={labelPoint.x - descWidth / 2}
                  y={labelPoint.y - 10}
                  width={descWidth}
                  height={20}
                  rx={10}
                  fill="var(--surface-elevated)"
                  stroke={strokeColor}
                  strokeWidth={1.1}
                />
                <text
                  x={labelPoint.x}
                  y={labelPoint.y + 3.5}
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

            {showHandles &&
              segmentMidpoints.map((segMid, segIndex) => {
                const startAnchorId = connector.anchors[segIndex]?.id ?? 'start';
                const endAnchorId = connector.anchors[segIndex + 1]?.id ?? 'end';
                return (
                  <circle
                    key={`mid-${connector.id}-${startAnchorId}-${endAnchorId}`}
                    cx={segMid.x}
                    cy={segMid.y}
                    r={4.5}
                    fill="var(--accent)"
                    fillOpacity={0.55}
                    stroke="var(--surface-elevated)"
                    strokeWidth={1.5}
                    data-connector-midpoint={`${connector.id}:${segIndex}`}
                    aria-label={`Bend segment ${segIndex + 1}`}
                    style={{ cursor: 'grab' }}
                    onPointerDown={(event) =>
                      handleMidpointPointerDown(event, connector, editableRoute, segIndex)
                    }
                  />
                );
              })}

            {showHandles &&
              editableRoute.waypoints.map((wpTile, wpIndex) => {
                const wpPos = isoToScreen(wpTile, tileSize);
                const wpAnchorId = connector.anchors[wpIndex + 1]?.id ?? `${wpTile.x},${wpTile.y}`;
                return (
                  // biome-ignore lint/a11y/noStaticElementInteractions: SVG waypoint handle relies on pointer drag and double-click removal gestures.
                  <circle
                    key={`wp-${connector.id}-${wpAnchorId}`}
                    cx={wpPos.x}
                    cy={wpPos.y}
                    r={6}
                    fill="var(--surface-elevated)"
                    stroke="var(--accent)"
                    strokeWidth={2.25}
                    data-connector-waypoint={`${connector.id}:${wpIndex}`}
                    aria-label={`Move waypoint ${wpIndex + 1}`}
                    style={{ cursor: 'grab' }}
                    onPointerDown={(event) =>
                      handleWaypointPointerDown(event, connector, editableRoute, wpIndex, wpTile)
                    }
                    onDoubleClick={(event) =>
                      handleWaypointDoubleClick(event, connector, editableRoute, wpIndex)
                    }
                  />
                );
              })}
          </g>
        );
      })}

      {draftPoints && (
        <g pointerEvents="none">
          {isDraftSnapped && (
            <polyline
              points={formatSvgPoints(draftPoints)}
              fill="none"
              stroke="var(--accent)"
              strokeOpacity={0.3}
              strokeWidth={8}
              strokeLinecap="round"
            />
          )}
          <polyline
            points={formatSvgPoints(draftPoints)}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={isDraftSnapped ? 3 : 2.5}
            strokeDasharray={isDraftSnapped ? undefined : '6 4'}
            strokeLinecap="round"
            markerEnd={`url(#ff-arrow-end-${sanitizeMarkerKey('var(--accent)')})`}
            data-connector-draft="true"
            data-connector-snapped={isDraftSnapped ? 'true' : undefined}
          />
        </g>
      )}
    </g>
  );
}

import {
  type Coords,
  type CustomIcon,
  computeNodeLabelLayout,
  DEFAULT_TILE_SIZE,
  formatNodeDescriptionLines,
  getCoreIcon,
  getCoreIconDataUrl,
  isoToScreen,
  type NodeItem,
  type ViewNode
} from '@fossflow/core';
import type React from 'react';
import { useEffect, useMemo, useRef } from 'react';
import { useEditorStore } from '@/store/editorStore';
import type { EditorTool } from '@/types/editor';
import type { ConnectorDraft } from './ConnectorLayer';
import { type CanvasRect, formatSvgPoints, screenToTile, shadeHexColor } from './canvasMath';

export interface NodeLayerProps {
  /** Positioned nodes in the active diagram view. */
  viewNodes: readonly ViewNode[];
  /** Node metadata catalog from the diagram document. */
  items: readonly NodeItem[];
  /** Custom uploaded icons stored on the diagram document. */
  customIcons: readonly CustomIcon[];
  /** Active diagram view ID for command dispatches. */
  viewId: string;
  /** Currently active editor tool. */
  tool: EditorTool;
  /** Selected node IDs from editor selection state. */
  selectedNodeIds: readonly string[];
  /** Currently hovered node ID, if any. */
  hoveredNodeId: string | null;
  /** Active connector draft state (used for source/target visual rings). */
  connectorDraft: ConnectorDraft | null;
  /** Getter returning the live canvas bounding rect for pointer-to-tile projection. */
  getCanvasRect: () => CanvasRect;
  /** Whether temporary Spacebar panning is currently active. */
  isSpacePanning: boolean;
  /** Invoked on pointerdown on a node when `tool === 'connector'` or a connector draft is active. */
  onConnectorNodePointerDown: (node: ViewNode, event: React.PointerEvent<SVGGElement>) => void;
  /** Invoked on pointerup on a node when `tool === 'connector'` or a connector draft is active. */
  onConnectorNodePointerUp: (node: ViewNode, event: React.PointerEvent<SVGGElement>) => void;
  /** Invoked on double-click on a node in `select` mode to open inline label editing. */
  onNodeDoubleClick?: (node: ViewNode, event: React.MouseEvent<SVGGElement>) => void;
  /** Invoked on right-click (`contextmenu`) on a node. */
  onNodeContextMenu?: (node: ViewNode, event: React.MouseEvent<SVGGElement>) => void;
  /** Invoked on pointerdown on a node's quick-connect `+` handle in `select` mode. */
  onStartQuickConnect?: (node: ViewNode, event: React.PointerEvent<SVGGElement>) => void;
  /** Full horizontal width of one isometric tile in world pixels. */
  tileSize?: number;
  /** When true (default), flat 2D icons (`isIsometric: false`) are projected onto 2.5D isometric tiles. */
  projectFlatIcons?: boolean;
  /** When true (default), node descriptions render beneath node title pills. */
  showNodeDescriptions?: boolean;
}

interface ActiveNodeDrag {
  clickedNodeId: string;
  wasAlreadyMultiSelected: boolean;
  originTile: Coords;
  initialPositions: Map<string, Coords>;
  lastDeltaX: number;
  lastDeltaY: number;
  didMove: boolean;
}

const DEFAULT_NODE_ACCENT = '#64748b';
const SAFE_ICON_URL_REGEX =
  /^(?:data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml)(?:;[a-z0-9=+.-]+)*,|https?:\/\/|\/)/i;

const deriveFallbackGlyph = (name: string): string => {
  const cleaned = name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return cleaned.slice(0, 3) || 'ICO';
};

/**
 * Renders depth-sorted isometric nodes (3D core blocks or custom icons on isometric plinths)
 * with hover/selection rings, non-blocking label pills, multi-node drag movement, and connector
 * endpoint interactions.
 */
export function NodeLayer({
  viewNodes,
  items,
  customIcons,
  viewId,
  tool,
  selectedNodeIds,
  hoveredNodeId,
  connectorDraft,
  getCanvasRect,
  isSpacePanning,
  onConnectorNodePointerDown,
  onConnectorNodePointerUp,
  onNodeDoubleClick,
  onNodeContextMenu,
  onStartQuickConnect,
  tileSize = DEFAULT_TILE_SIZE,
  projectFlatIcons = true,
  showNodeDescriptions = true
}: NodeLayerProps) {
  const dragRef = useRef<ActiveNodeDrag | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  const itemMap = useMemo(
    () => new Map<string, NodeItem>(items.map((item) => [item.id, item])),
    [items]
  );

  const customIconMap = useMemo(
    () => new Map<string, CustomIcon>(customIcons.map((icon) => [icon.id, icon])),
    [customIcons]
  );

  const selectedSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);

  // Sort back-to-front in painter's order so foreground nodes cleanly overlap rear nodes.
  const sortedNodes = useMemo(() => {
    return [...viewNodes].sort((a, b) => {
      const depthDiff = a.tile.x + a.tile.y - (b.tile.x + b.tile.y);
      if (depthDiff !== 0) return depthDiff;
      if (a.tile.x !== b.tile.x) return a.tile.x - b.tile.x;
      return a.id.localeCompare(b.id);
    });
  }, [viewNodes]);

  const halfW = tileSize / 2;
  const halfH = tileSize / 4;
  const blockHalfW = halfW * 0.62;
  const blockHalfH = halfH * 0.62;
  const tileHalfW = halfW * 0.72;
  const tileHalfH = halfH * 0.72;
  const extrudeH = tileSize * 0.34;
  const plinthH = tileSize * 0.14;
  const ringHalfW = halfW * 0.84;
  const ringHalfH = halfH * 0.84;

  const isSelectMode = tool === 'select' && !isSpacePanning;
  const isConnectorMode = tool === 'connector' && !isSpacePanning;
  const allowPointerEvents = isSelectMode || isConnectorMode;

  const handleNodePointerDown = (event: React.PointerEvent<SVGGElement>, viewNode: ViewNode) => {
    if (isSpacePanning || event.button !== 0) return;

    if (isConnectorMode || connectorDraft) {
      event.stopPropagation();
      onConnectorNodePointerDown(viewNode, event);
      return;
    }

    if (!isSelectMode) return;

    event.stopPropagation();
    const store = useEditorStore.getState();

    if (event.shiftKey) {
      store.toggleNodeSelection(viewNode.id);
      return;
    }

    const alreadySelected = store.selection.nodeIds.includes(viewNode.id);
    const wasAlreadyMultiSelected = alreadySelected && store.selection.nodeIds.length > 1;
    let movingIds: string[];

    if (alreadySelected) {
      movingIds = [...store.selection.nodeIds];
    } else {
      movingIds = [viewNode.id];
      store.setSelection({
        nodeIds: [viewNode.id],
        zoneIds: [],
        connectorIds: [],
        textBoxIds: []
      });
    }

    const activeView = store.document.views.find((v) => v.id === viewId) ?? store.document.views[0];
    const initialPositions = new Map<string, Coords>();
    if (activeView) {
      const movingSet = new Set(movingIds);
      for (const candidate of activeView.items) {
        if (movingSet.has(candidate.id)) {
          initialPositions.set(candidate.id, { x: candidate.tile.x, y: candidate.tile.y });
        }
      }
    }
    if (!initialPositions.has(viewNode.id)) {
      initialPositions.set(viewNode.id, { x: viewNode.tile.x, y: viewNode.tile.y });
    }

    const originTile = screenToTile(
      { x: event.clientX, y: event.clientY },
      getCanvasRect(),
      store.viewport,
      tileSize
    );

    cleanupRef.current?.();

    dragRef.current = {
      clickedNodeId: viewNode.id,
      wasAlreadyMultiSelected,
      originTile,
      initialPositions,
      lastDeltaX: 0,
      lastDeltaY: 0,
      didMove: false
    };

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const active = dragRef.current;
      if (!active) return;

      const currentStore = useEditorStore.getState();
      const currentTile = screenToTile(
        { x: moveEvent.clientX, y: moveEvent.clientY },
        getCanvasRect(),
        currentStore.viewport,
        tileSize
      );

      const dx = currentTile.x - active.originTile.x;
      const dy = currentTile.y - active.originTile.y;
      if (dx === active.lastDeltaX && dy === active.lastDeltaY) {
        return;
      }

      const moves: Array<{ id: string; tile: Coords }> = [];
      for (const [id, startTile] of active.initialPositions.entries()) {
        moves.push({
          id,
          tile: { x: startTile.x + dx, y: startTile.y + dy }
        });
      }

      // Prevent dropping or sliding nodes onto tiles occupied by other stationary nodes.
      const currentView =
        currentStore.document.views.find((v) => v.id === viewId) ?? currentStore.document.views[0];
      if (currentView) {
        const stationaryOccupied = new Set<string>();
        for (const existing of currentView.items) {
          if (!active.initialPositions.has(existing.id)) {
            stationaryOccupied.add(`${existing.tile.x},${existing.tile.y}`);
          }
        }
        const wouldCollide = moves.some((move) =>
          stationaryOccupied.has(`${move.tile.x},${move.tile.y}`)
        );
        if (wouldCollide) {
          return;
        }
      }

      // Open the undo transaction lazily on the first actual valid tile change so clicks don't add history entries.
      if (!active.didMove) {
        active.didMove = true;
        currentStore.beginTransaction();
      }

      active.lastDeltaX = dx;
      active.lastDeltaY = dy;

      currentStore.executeCommand({
        type: 'moveNodes',
        viewId,
        moves
      });
    };

    const finishDrag = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      cleanupRef.current = null;

      const finished = dragRef.current;
      dragRef.current = null;
      if (!finished) return;

      const currentStore = useEditorStore.getState();
      if (finished.didMove) {
        currentStore.commitTransaction();
      } else if (finished.wasAlreadyMultiSelected) {
        currentStore.setSelection({
          nodeIds: [finished.clickedNodeId],
          zoneIds: [],
          connectorIds: [],
          textBoxIds: []
        });
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    cleanupRef.current = finishDrag;
  };

  const handleNodePointerUp = (event: React.PointerEvent<SVGGElement>, viewNode: ViewNode) => {
    if ((!isConnectorMode && !connectorDraft) || event.button !== 0) return;
    event.stopPropagation();
    onConnectorNodePointerUp(viewNode, event);
  };

  return (
    <g className="fossflow-nodes">
      {sortedNodes.map((viewNode) => {
        const item = itemMap.get(viewNode.id);
        const label = item?.name ?? viewNode.id;
        const iconId = item?.icon ?? 'core:server';
        const coreIcon = getCoreIcon(iconId);
        const coreIconUrl = coreIcon ? getCoreIconDataUrl(coreIcon.id) : undefined;
        const customIcon = coreIcon ? undefined : customIconMap.get(iconId);
        const hasValidCustomImage =
          Boolean(customIcon) && SAFE_ICON_URL_REGEX.test(customIcon?.url.trim() ?? '');
        const isFlatCustomIcon =
          projectFlatIcons && hasValidCustomImage && customIcon?.isIsometric === false;

        const accentColor = coreIcon?.accentColor ?? DEFAULT_NODE_ACCENT;
        const topFill = accentColor;
        const leftFill = shadeHexColor(accentColor, 0.82);
        const rightFill = shadeHexColor(accentColor, 0.64);
        const strokeColor = shadeHexColor(accentColor, 0.45);

        const c = isoToScreen(viewNode.tile, tileSize);
        const isSelected = selectedSet.has(viewNode.id);
        const isHovered = hoveredNodeId === viewNode.id;
        const isConnectorSource = connectorDraft?.sourceNodeId === viewNode.id;
        const isConnectorTarget =
          Boolean(connectorDraft) && isHovered && connectorDraft?.sourceNodeId !== viewNode.id;
        const showQuickConnect =
          isSelectMode &&
          !connectorDraft &&
          (isHovered || (isSelected && selectedNodeIds.length === 1));

        const ringPoints = formatSvgPoints([
          { x: c.x, y: c.y - ringHalfH },
          { x: c.x + ringHalfW, y: c.y },
          { x: c.x, y: c.y + ringHalfH },
          { x: c.x - ringHalfW, y: c.y }
        ]);

        const shadowPoints = formatSvgPoints([
          { x: c.x, y: c.y - blockHalfH * 0.92 + 3 },
          { x: c.x + blockHalfW * 0.92, y: c.y + 3 },
          { x: c.x, y: c.y + blockHalfH * 0.92 + 3 },
          { x: c.x - blockHalfW * 0.92, y: c.y + 3 }
        ]);

        const activeHalfW = isFlatCustomIcon ? tileHalfW : blockHalfW;
        const activeHalfH = isFlatCustomIcon ? tileHalfH : blockHalfH;
        const bRight = { x: c.x + activeHalfW, y: c.y };
        const bBottom = { x: c.x, y: c.y + activeHalfH };
        const bLeft = { x: c.x - activeHalfW, y: c.y };

        const height = isFlatCustomIcon ? plinthH : extrudeH;
        const tTop = { x: c.x, y: c.y - activeHalfH - height };
        const tRight = { x: c.x + activeHalfW, y: c.y - height };
        const tBottom = { x: c.x, y: c.y + activeHalfH - height };
        const tLeft = { x: c.x - activeHalfW, y: c.y - height };

        const leftFace = formatSvgPoints([tLeft, tBottom, bBottom, bLeft]);
        const rightFace = formatSvgPoints([tBottom, tRight, bRight, bBottom]);
        const topFace = formatSvgPoints([tTop, tRight, tBottom, tLeft]);

        const glyph = coreIcon?.glyph ?? deriveFallbackGlyph(customIcon?.name ?? label);
        const coreIsoSize = tileSize * 0.86;
        const customIsoSize = tileSize * 0.74;
        const flatBadgeSize = tileHalfW * 1.24;
        const pillWidth = Math.max(46, label.length * 6.9 + 16);
        const descLines = showNodeDescriptions ? formatNodeDescriptionLines(item?.description) : [];
        const descLineHeight = 11.5;
        const descHeight = descLines.length > 0 ? descLines.length * descLineHeight + 6 : 0;
        const labelLayout = computeNodeLabelLayout({
          centerY: c.y,
          activeHalfH,
          labelHeight: viewNode.labelHeight,
          descHeight
        });
        const { labelY, descTop, isElevated, stemBaseY, stemTopY } = labelLayout;
        const descWidth =
          descLines.length > 0
            ? Math.max(
                pillWidth,
                Math.min(184, Math.max(...descLines.map((line) => line.length)) * 5.6 + 14)
              )
            : 0;

        return (
          // biome-ignore lint/a11y/noStaticElementInteractions: SVG node primitive relies on canvas application keyboard navigation and pointer/context gestures.
          <g
            key={viewNode.id}
            data-node-id={viewNode.id}
            data-core-icon={coreIcon?.id}
            data-icon-glyph={coreIcon?.glyph}
            style={{
              cursor: isConnectorMode ? 'crosshair' : isSelectMode ? 'pointer' : undefined,
              pointerEvents: allowPointerEvents ? 'auto' : 'none'
            }}
            onPointerEnter={() => useEditorStore.getState().setHoveredNodeId(viewNode.id)}
            onPointerLeave={() => {
              const store = useEditorStore.getState();
              if (store.hoveredNodeId === viewNode.id) {
                store.setHoveredNodeId(null);
              }
            }}
            onPointerDown={(event) => handleNodePointerDown(event, viewNode)}
            onPointerUp={(event) => handleNodePointerUp(event, viewNode)}
            onDoubleClick={(event) => {
              if (!isSelectMode) return;
              event.stopPropagation();
              onNodeDoubleClick?.(viewNode, event);
            }}
            onContextMenu={(event) => {
              if (!onNodeContextMenu) return;
              event.preventDefault();
              event.stopPropagation();
              onNodeContextMenu(viewNode, event);
            }}
          >
            {/* Subtle hover glow ring */}
            {isHovered && !isSelected && !isConnectorSource && !isConnectorTarget && (
              <polygon
                points={ringPoints}
                fill="var(--accent-soft)"
                fillOpacity={0.5}
                stroke="var(--accent)"
                strokeOpacity={0.6}
                strokeWidth={1.5}
                strokeLinejoin="round"
                pointerEvents="none"
              />
            )}

            {/* Bright selection diamond ring */}
            {isSelected && (
              <polygon
                points={ringPoints}
                fill="var(--accent-soft)"
                stroke="var(--accent)"
                strokeWidth={2.25}
                strokeLinejoin="round"
                pointerEvents="none"
              />
            )}

            {/* Active connector source / target lock rings */}
            {(isConnectorSource || isConnectorTarget) && (
              <polygon
                points={ringPoints}
                fill="var(--accent-soft)"
                stroke="var(--accent)"
                strokeWidth={2.5}
                strokeDasharray={isConnectorTarget ? '4 3' : undefined}
                strokeLinejoin="round"
                pointerEvents="none"
              />
            )}

            {coreIcon && coreIconUrl ? (
              <image
                href={coreIconUrl}
                x={c.x - coreIsoSize / 2}
                y={c.y - coreIsoSize * 0.72}
                width={coreIsoSize}
                height={coreIsoSize}
                preserveAspectRatio="xMidYMid meet"
              />
            ) : hasValidCustomImage && customIcon ? (
              isFlatCustomIcon ? (
                <>
                  {/* 2.5D extruded isometric token tile with flat 2D logo projected onto top plane */}
                  <polygon
                    points={leftFace}
                    fill="#cbd5e1"
                    stroke="#64748b"
                    strokeWidth={1.1}
                    strokeLinejoin="round"
                  />
                  <polygon
                    points={rightFace}
                    fill="#94a3b8"
                    stroke="#64748b"
                    strokeWidth={1.1}
                    strokeLinejoin="round"
                  />
                  <polygon
                    points={topFace}
                    fill="#f8fafc"
                    stroke="#64748b"
                    strokeWidth={1.1}
                    strokeLinejoin="round"
                  />
                  <g
                    transform={`translate(${c.x}, ${c.y - plinthH}) matrix(0.5, 0.25, -0.5, 0.25, 0, 0)`}
                  >
                    <image
                      href={customIcon.url.trim()}
                      x={-flatBadgeSize / 2}
                      y={-flatBadgeSize / 2}
                      width={flatBadgeSize}
                      height={flatBadgeSize}
                      preserveAspectRatio="xMidYMid meet"
                    />
                  </g>
                </>
              ) : (
                <>
                  {/* True 3D isometric artwork anchored directly on a subtle ground shadow */}
                  <polygon
                    points={shadowPoints}
                    fill="#0f172a"
                    fillOpacity={0.14}
                    pointerEvents="none"
                  />
                  <image
                    href={customIcon.url.trim()}
                    x={c.x - customIsoSize / 2}
                    y={c.y - customIsoSize * 0.72}
                    width={customIsoSize}
                    height={customIsoSize}
                    preserveAspectRatio="xMidYMid meet"
                  />
                </>
              )
            ) : (
              <>
                {/* Fallback 3D shaded isometric block */}
                <polygon
                  points={leftFace}
                  fill={leftFill}
                  stroke={strokeColor}
                  strokeWidth={1.2}
                  strokeLinejoin="round"
                />
                <polygon
                  points={rightFace}
                  fill={rightFill}
                  stroke={strokeColor}
                  strokeWidth={1.2}
                  strokeLinejoin="round"
                />
                <polygon
                  points={topFace}
                  fill={topFill}
                  stroke={strokeColor}
                  strokeWidth={1.2}
                  strokeLinejoin="round"
                />
                <text
                  x={c.x}
                  y={c.y - extrudeH + 3.5}
                  textAnchor="middle"
                  fontSize={Math.max(9.5, tileSize * 0.11)}
                  fontWeight={700}
                  letterSpacing="0.04em"
                  fill="#ffffff"
                  pointerEvents="none"
                  style={{ userSelect: 'none' }}
                >
                  {glyph}
                </text>
              </>
            )}

            {isElevated && (
              <>
                <line
                  data-label-stem="true"
                  x1={c.x}
                  y1={stemBaseY}
                  x2={c.x}
                  y2={stemTopY}
                  stroke="var(--text-muted)"
                  strokeOpacity={0.65}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeDasharray="0 5.5"
                  pointerEvents="none"
                />
                <circle
                  cx={c.x}
                  cy={stemBaseY}
                  r={2.2}
                  fill="var(--text-muted)"
                  fillOpacity={0.7}
                  pointerEvents="none"
                />
              </>
            )}

            {/* Label pill strictly disables pointer events so labels never block clicks on adjacent nodes. */}
            <g pointerEvents="none" style={{ pointerEvents: 'none' }}>
              <rect
                x={c.x - pillWidth / 2}
                y={labelY - 11}
                width={pillWidth}
                height={18}
                rx={4}
                fill="var(--surface-elevated)"
                fillOpacity={0.94}
                stroke={isSelected ? 'var(--accent)' : 'var(--border-strong)'}
                strokeWidth={1}
                pointerEvents="none"
              />
              <text
                x={c.x}
                y={labelY + 2}
                textAnchor="middle"
                fontSize={11}
                fontWeight={600}
                fill="var(--text-primary)"
                pointerEvents="none"
                style={{ userSelect: 'none' }}
              >
                {label}
              </text>
              {descLines.length > 0 && (
                <g className="fossflow-node-description" pointerEvents="none">
                  <rect
                    x={c.x - descWidth / 2}
                    y={descTop}
                    width={descWidth}
                    height={descHeight}
                    rx={4}
                    fill="var(--surface-elevated)"
                    fillOpacity={0.86}
                    stroke="var(--border-subtle)"
                    strokeWidth={0.8}
                    pointerEvents="none"
                  />
                  {descLines[0] && (
                    <text
                      x={c.x}
                      y={descTop + 11.5}
                      textAnchor="middle"
                      fontSize={9.5}
                      fontWeight={400}
                      fill="var(--text-secondary)"
                      pointerEvents="none"
                      style={{ userSelect: 'none' }}
                    >
                      {descLines[0]}
                    </text>
                  )}
                  {descLines[1] && (
                    <text
                      x={c.x}
                      y={descTop + 11.5 + descLineHeight}
                      textAnchor="middle"
                      fontSize={9.5}
                      fontWeight={400}
                      fill="var(--text-secondary)"
                      pointerEvents="none"
                      style={{ userSelect: 'none' }}
                    >
                      {descLines[1]}
                    </text>
                  )}
                </g>
              )}
            </g>

            {showQuickConnect && (
              <g
                aria-label={`Connect from ${label}`}
                data-testid={`quick-connect-handle-${viewNode.id}`}
                transform={`translate(${c.x + ringHalfW * 0.88}, ${c.y - ringHalfH * 0.56})`}
                style={{ cursor: 'crosshair', pointerEvents: 'auto' }}
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  event.stopPropagation();
                  event.preventDefault();
                  onStartQuickConnect?.(viewNode, event);
                }}
              >
                <circle
                  cx={0}
                  cy={0}
                  r={8.5}
                  fill="var(--surface-elevated)"
                  stroke="var(--accent)"
                  strokeWidth={1.75}
                />
                <path
                  d="M -3.5 0 L 3.5 0 M 0 -3.5 L 0 3.5"
                  stroke="var(--accent)"
                  strokeWidth={1.75}
                  strokeLinecap="round"
                  pointerEvents="none"
                />
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}

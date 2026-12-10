import {
  type Coords,
  type CustomIcon,
  DEFAULT_TILE_SIZE,
  getCoreIcon,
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
  /** Invoked on pointerdown on a node when `tool === 'connector'`. */
  onConnectorNodePointerDown: (node: ViewNode, event: React.PointerEvent<SVGGElement>) => void;
  /** Invoked on pointerup on a node when `tool === 'connector'`. */
  onConnectorNodePointerUp: (node: ViewNode, event: React.PointerEvent<SVGGElement>) => void;
  /** Full horizontal width of one isometric tile in world pixels. */
  tileSize?: number;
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
  tileSize = DEFAULT_TILE_SIZE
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
  const extrudeH = tileSize * 0.34;
  const plinthH = tileSize * 0.1;
  const ringHalfW = halfW * 0.84;
  const ringHalfH = halfH * 0.84;

  const isSelectMode = tool === 'select' && !isSpacePanning;
  const isConnectorMode = tool === 'connector' && !isSpacePanning;
  const allowPointerEvents = isSelectMode || isConnectorMode;

  const handleNodePointerDown = (event: React.PointerEvent<SVGGElement>, viewNode: ViewNode) => {
    if (isSpacePanning || event.button !== 0) return;

    if (isConnectorMode) {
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

      // Open the undo transaction lazily on the first actual tile change so clicks don't add history entries.
      if (!active.didMove) {
        active.didMove = true;
        currentStore.beginTransaction();
      }

      active.lastDeltaX = dx;
      active.lastDeltaY = dy;

      const moves: Array<{ id: string; tile: Coords }> = [];
      for (const [id, startTile] of active.initialPositions.entries()) {
        moves.push({
          id,
          tile: { x: startTile.x + dx, y: startTile.y + dy }
        });
      }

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
    if (!isConnectorMode || event.button !== 0) return;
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
        const customIcon = coreIcon ? undefined : customIconMap.get(iconId);
        const hasValidCustomImage =
          Boolean(customIcon) && SAFE_ICON_URL_REGEX.test(customIcon?.url.trim() ?? '');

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

        const ringPoints = formatSvgPoints([
          { x: c.x, y: c.y - ringHalfH },
          { x: c.x + ringHalfW, y: c.y },
          { x: c.x, y: c.y + ringHalfH },
          { x: c.x - ringHalfW, y: c.y }
        ]);

        const bRight = { x: c.x + blockHalfW, y: c.y };
        const bBottom = { x: c.x, y: c.y + blockHalfH };
        const bLeft = { x: c.x - blockHalfW, y: c.y };

        const height = hasValidCustomImage ? plinthH : extrudeH;
        const tTop = { x: c.x, y: c.y - blockHalfH - height };
        const tRight = { x: c.x + blockHalfW, y: c.y - height };
        const tBottom = { x: c.x, y: c.y + blockHalfH - height };
        const tLeft = { x: c.x - blockHalfW, y: c.y - height };

        const leftFace = formatSvgPoints([tLeft, tBottom, bBottom, bLeft]);
        const rightFace = formatSvgPoints([tBottom, tRight, bRight, bBottom]);
        const topFace = formatSvgPoints([tTop, tRight, tBottom, tLeft]);

        const glyph = coreIcon?.glyph ?? deriveFallbackGlyph(customIcon?.name ?? label);
        const customImgSize = tileSize * 0.54;
        const labelOffsetY = viewNode.labelHeight ?? 15;
        const labelY = c.y + blockHalfH + labelOffsetY;
        const pillWidth = Math.max(46, label.length * 6.9 + 16);

        return (
          <g
            key={viewNode.id}
            data-node-id={viewNode.id}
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

            {hasValidCustomImage && customIcon ? (
              <>
                {/* Crisp isometric plinth beneath custom uploaded icon */}
                <polygon
                  points={leftFace}
                  fill="var(--surface-subtle)"
                  stroke="var(--border-strong)"
                  strokeWidth={1.1}
                  strokeLinejoin="round"
                />
                <polygon
                  points={rightFace}
                  fill="var(--surface-hover)"
                  stroke="var(--border-strong)"
                  strokeWidth={1.1}
                  strokeLinejoin="round"
                />
                <polygon
                  points={topFace}
                  fill="var(--surface-elevated)"
                  stroke="var(--border-strong)"
                  strokeWidth={1.1}
                  strokeLinejoin="round"
                />
                <image
                  href={customIcon.url.trim()}
                  x={c.x - customImgSize / 2}
                  y={c.y - plinthH - customImgSize * 0.72}
                  width={customImgSize}
                  height={customImgSize}
                  preserveAspectRatio="xMidYMid meet"
                />
              </>
            ) : (
              <>
                {/* 3D shaded isometric block */}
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
            </g>
          </g>
        );
      })}
    </g>
  );
}

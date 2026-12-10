import {
  type Coords,
  DEFAULT_TILE_SIZE,
  normalizeBounds,
  type ScreenPoint,
  type Zone
} from '@fossflow/core';
import type React from 'react';
import { useEffect, useRef } from 'react';
import { useEditorStore } from '@/store/editorStore';
import type { EditorTool } from '@/types/editor';
import {
  type CanvasRect,
  formatSvgPoints,
  getIsoDiamondPoints,
  resolveDiagramColor,
  screenToTile
} from './canvasMath';

export interface ZoneLayerProps {
  /** Zones belonging to the active diagram view. */
  zones: readonly Zone[];
  /** Active diagram view ID for command dispatches. */
  viewId: string;
  /** Document color palette lookup map. */
  colorMap: ReadonlyMap<string, string>;
  /** Currently active editor tool. */
  tool: EditorTool;
  /** Selected zone IDs from editor selection state. */
  selectedZoneIds: readonly string[];
  /** Getter returning the live canvas bounding rect for pointer-to-tile projection. */
  getCanvasRect: () => CanvasRect;
  /** Whether pointer click events should be ignored right after a marquee drag. */
  shouldSuppressClick: () => boolean;
  /** Whether temporary Spacebar panning is currently active. */
  isSpacePanning: boolean;
  /** Full horizontal width of one isometric tile in world pixels. */
  tileSize?: number;
}

interface ActiveZoneResize {
  zoneId: string;
  fixedCorner: Coords;
  color: string | undefined;
  label: string | undefined;
  lastFrom: Coords;
  lastTo: Coords;
}

interface CornerHandleSpec {
  key: 'from' | 'topRight' | 'to' | 'bottomLeft';
  point: ScreenPoint;
  fixedCorner: Coords;
  cursor: string;
}

const DEFAULT_ZONE_COLOR = '#3b82f6';

/**
 * Renders isometric zones as translucent diamond polygons with isometric-aligned labels and
 * non-flipping 4-corner resize handles when a single zone is selected in `select` mode.
 */
export function ZoneLayer({
  zones,
  viewId,
  colorMap,
  tool,
  selectedZoneIds,
  getCanvasRect,
  shouldSuppressClick,
  isSpacePanning,
  tileSize = DEFAULT_TILE_SIZE
}: ZoneLayerProps) {
  const resizeRef = useRef<ActiveZoneResize | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  const selectedSet = new Set(selectedZoneIds);
  const canInteract = tool === 'select' && !isSpacePanning;

  const handleZonePointerUp = (event: React.PointerEvent<SVGPolygonElement>, zoneId: string) => {
    if (!canInteract || event.button !== 0 || shouldSuppressClick()) return;

    const store = useEditorStore.getState();
    if (event.shiftKey) {
      const exists = store.selection.zoneIds.includes(zoneId);
      const nextZoneIds = exists
        ? store.selection.zoneIds.filter((id) => id !== zoneId)
        : [...store.selection.zoneIds, zoneId];
      store.setSelection({ zoneIds: nextZoneIds });
    } else {
      store.setSelection({
        nodeIds: [],
        zoneIds: [zoneId],
        connectorIds: [],
        textBoxIds: []
      });
    }
  };

  const startCornerResize = (
    event: React.PointerEvent<SVGCircleElement>,
    zone: Zone,
    fixedCorner: Coords
  ) => {
    if (!canInteract || event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();

    cleanupRef.current?.();

    const store = useEditorStore.getState();
    const initialBounds = normalizeBounds(zone.from, zone.to);

    // Capture the opposite corner once on pointerdown so dragging past it never flips the zone.
    resizeRef.current = {
      zoneId: zone.id,
      fixedCorner: { x: fixedCorner.x, y: fixedCorner.y },
      color: zone.color,
      label: zone.label,
      lastFrom: initialBounds.from,
      lastTo: initialBounds.to
    };

    store.beginTransaction();

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const active = resizeRef.current;
      if (!active) return;

      const currentStore = useEditorStore.getState();
      const pointerTile = screenToTile(
        { x: moveEvent.clientX, y: moveEvent.clientY },
        getCanvasRect(),
        currentStore.viewport,
        tileSize
      );
      const nextBounds = normalizeBounds(active.fixedCorner, pointerTile);

      if (
        nextBounds.from.x === active.lastFrom.x &&
        nextBounds.from.y === active.lastFrom.y &&
        nextBounds.to.x === active.lastTo.x &&
        nextBounds.to.y === active.lastTo.y
      ) {
        return;
      }

      active.lastFrom = nextBounds.from;
      active.lastTo = nextBounds.to;

      currentStore.executeCommand({
        type: 'upsertZone',
        viewId,
        id: active.zoneId,
        from: nextBounds.from,
        to: nextBounds.to,
        ...(active.color !== undefined ? { color: active.color } : {}),
        ...(active.label !== undefined ? { label: active.label } : {})
      });
    };

    const finishResize = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishResize);
      window.removeEventListener('pointercancel', finishResize);
      cleanupRef.current = null;
      if (resizeRef.current) {
        resizeRef.current = null;
        useEditorStore.getState().commitTransaction();
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', finishResize);
    window.addEventListener('pointercancel', finishResize);
    cleanupRef.current = finishResize;
  };

  return (
    <g className="fossflow-zones">
      {zones.map((zone) => {
        const { from, to } = normalizeBounds(zone.from, zone.to);
        const corners = getIsoDiamondPoints(from, to, tileSize);
        const [topVertex, rightVertex, bottomVertex, leftVertex] = corners;
        const zoneColor = resolveDiagramColor(zone.color, colorMap, DEFAULT_ZONE_COLOR);
        const isSelected = selectedSet.has(zone.id);
        const showResizeHandles = canInteract && isSelected && selectedZoneIds.length === 1;

        const handles: CornerHandleSpec[] = [
          {
            key: 'from',
            point: topVertex,
            fixedCorner: { x: to.x, y: to.y },
            cursor: 'ns-resize'
          },
          {
            key: 'topRight',
            point: rightVertex,
            fixedCorner: { x: from.x, y: to.y },
            cursor: 'ew-resize'
          },
          {
            key: 'to',
            point: bottomVertex,
            fixedCorner: { x: from.x, y: from.y },
            cursor: 'ns-resize'
          },
          {
            key: 'bottomLeft',
            point: leftVertex,
            fixedCorner: { x: to.x, y: from.y },
            cursor: 'ew-resize'
          }
        ];

        return (
          <g key={zone.id} data-zone-id={zone.id}>
            <polygon
              points={formatSvgPoints(corners)}
              fill={zoneColor}
              fillOpacity={isSelected ? 0.2 : 0.12}
              stroke={isSelected ? 'var(--accent)' : zoneColor}
              strokeWidth={isSelected ? 2.5 : 1.75}
              strokeLinejoin="round"
              data-zone-id={zone.id}
              style={{
                cursor: canInteract ? 'pointer' : undefined,
                pointerEvents: canInteract ? 'auto' : 'none'
              }}
              onPointerUp={(event) => handleZonePointerUp(event, zone.id)}
            />

            {zone.label && zone.label.trim().length > 0 && (
              <g
                transform={`matrix(0.86, 0.43, -0.86, 0.43, ${topVertex.x}, ${topVertex.y + 10})`}
                pointerEvents="none"
              >
                <text
                  x={12}
                  y={10}
                  fontSize={12}
                  fontWeight={700}
                  letterSpacing="0.04em"
                  fill={isSelected ? 'var(--accent)' : zoneColor}
                  style={{ userSelect: 'none' }}
                >
                  {zone.label}
                </text>
              </g>
            )}

            {showResizeHandles &&
              handles.map((handle) => (
                <circle
                  key={handle.key}
                  cx={handle.point.x}
                  cy={handle.point.y}
                  r={6.5}
                  fill="var(--surface-elevated)"
                  stroke="var(--accent)"
                  strokeWidth={2.25}
                  data-zone-handle={`${zone.id}:${handle.key}`}
                  style={{ cursor: handle.cursor }}
                  onPointerDown={(event) => startCornerResize(event, zone, handle.fixedCorner)}
                />
              ))}
          </g>
        );
      })}
    </g>
  );
}

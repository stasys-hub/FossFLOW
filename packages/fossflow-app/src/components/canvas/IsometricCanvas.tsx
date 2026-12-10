import {
  type Coords,
  DEFAULT_TILE_SIZE,
  getCoreIcon,
  normalizeBounds,
  type ViewNode
} from '@fossflow/core';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEditorStore } from '@/store/editorStore';
import { CanvasGrid } from './CanvasGrid';
import { type ConnectorDraft, ConnectorLayer } from './ConnectorLayer';
import {
  type CanvasRect,
  clampZoom,
  createElementId,
  formatSvgPoints,
  getIsoDiamondPoints,
  getMarqueeIntersectingNodes,
  type MarqueeRect,
  normalizeMarqueeRect,
  screenToTile,
  screenToWorld,
  tileToWorld
} from './canvasMath';
import { NodeLayer } from './NodeLayer';
import { TextBoxLayer } from './TextBoxLayer';
import { useCanvasKeyboard } from './useCanvasKeyboard';
import { ZoneLayer } from './ZoneLayer';

interface ActivePanState {
  startClientX: number;
  startClientY: number;
  originPanX: number;
  originPanY: number;
}

interface ActiveMarqueeState {
  startX: number;
  startY: number;
  shiftKey: boolean;
  isDragging: boolean;
  startedOnElement: boolean;
}

interface ZoneDraftState {
  startTile: Coords;
  currentTile: Coords;
}

interface ConnectorInteractionState {
  sourceNodeId: string;
  downClientX: number;
  downClientY: number;
  isPointerDown: boolean;
}

const DRAG_THRESHOLD_PX = 4;

/**
 * Full-viewport interactive isometric SVG canvas supporting zoom-to-cursor, multi-mode panning,
 * marquee multi-select, creation tools (`node`, `zone`, `connector`, `text`), and silky-smooth
 * single-transform pan/zoom rendering.
 */
export function IsometricCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 1200,
    height: 800
  });
  const [isPanning, setIsPanning] = useState(false);
  const [marqueeRect, setMarqueeRect] = useState<MarqueeRect | null>(null);
  const [hoverTile, setHoverTile] = useState<Coords | null>(null);
  const [zoneDraft, setZoneDraft] = useState<ZoneDraftState | null>(null);
  const [connectorDraft, setConnectorDraft] = useState<ConnectorDraft | null>(null);

  const panRef = useRef<ActivePanState | null>(null);
  const marqueeRef = useRef<ActiveMarqueeState | null>(null);
  const zoneDraftRef = useRef<ZoneDraftState | null>(null);
  const connectorDraftRef = useRef<ConnectorDraft | null>(null);
  const connectorInteractionRef = useRef<ConnectorInteractionState | null>(null);
  const suppressClickRef = useRef(false);

  const document = useEditorStore((s) => s.document);
  const activeViewId = useEditorStore((s) => s.activeViewId);
  const tool = useEditorStore((s) => s.tool);
  const activeIconId = useEditorStore((s) => s.activeIconId);
  const selection = useEditorStore((s) => s.selection);
  const hoveredNodeId = useEditorStore((s) => s.hoveredNodeId);
  const viewport = useEditorStore((s) => s.viewport);
  const settings = useEditorStore((s) => s.settings);

  const activeView = useMemo(
    () => document.views.find((v) => v.id === activeViewId) ?? document.views[0],
    [activeViewId, document.views]
  );

  const colorMap = useMemo(
    () => new Map<string, string>(document.colors.map((c) => [c.id, c.value])),
    [document.colors]
  );

  const cancelActiveDrafts = useCallback((): boolean => {
    let cancelled = false;
    if (connectorDraftRef.current) {
      connectorDraftRef.current = null;
      connectorInteractionRef.current = null;
      setConnectorDraft(null);
      cancelled = true;
    }
    if (zoneDraftRef.current) {
      zoneDraftRef.current = null;
      setZoneDraft(null);
      cancelled = true;
    }
    return cancelled;
  }, []);

  const { isSpacePanning } = useCanvasKeyboard({ onCancelDraft: cancelActiveDrafts });

  // Reset transient drafts and hover ghost whenever the active tool changes.
  useEffect(() => {
    connectorDraftRef.current = null;
    connectorInteractionRef.current = null;
    zoneDraftRef.current = null;
    setConnectorDraft(null);
    setZoneDraft(null);
    if (tool !== 'node' && tool !== 'zone' && tool !== 'text') {
      setHoverTile(null);
    }
  }, [tool]);

  // Measure container viewport dimensions synchronously via ResizeObserver.
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const updateSize = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({ width: rect.width, height: rect.height });
      }
    };

    updateSize();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateSize);
      return () => window.removeEventListener('resize', updateSize);
    }

    const observer = new ResizeObserver(updateSize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const getCanvasRect = useCallback((): CanvasRect => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) {
      return {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height
      };
    }
    return {
      left: 0,
      top: 0,
      width: canvasSize.width,
      height: canvasSize.height
    };
  }, [canvasSize.height, canvasSize.width]);

  // Native non-passive wheel listener for zoom-to-cursor without browser scroll/zoom conflict.
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const width = rect.width > 0 ? rect.width : canvasSize.width;
      const height = rect.height > 0 ? rect.height : canvasSize.height;
      const pointerX = event.clientX - rect.left;
      const pointerY = event.clientY - rect.top;

      const store = useEditorStore.getState();
      const clampedDelta = Math.max(-120, Math.min(120, event.deltaY));
      const sensitivity = event.ctrlKey ? 0.008 : 0.0018;
      const zoomFactor = Math.exp(-clampedDelta * sensitivity);
      const nextZoom = clampZoom(store.viewport.zoom * zoomFactor);

      store.zoomAtScreenPoint(nextZoom, pointerX, pointerY, width, height);
    };

    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, [canvasSize.height, canvasSize.width]);

  const shouldSuppressClick = useCallback(
    () => suppressClickRef.current || Boolean(marqueeRef.current?.isDragging),
    []
  );

  const commitConnector = useCallback(
    (sourceNodeId: string, targetNodeId: string) => {
      if (!activeView || sourceNodeId === targetNodeId) return;
      const store = useEditorStore.getState();
      const connectorId = createElementId('conn');
      store.executeCommand({
        type: 'connectNodes',
        viewId: activeView.id,
        id: connectorId,
        sourceItemId: sourceNodeId,
        targetItemId: targetNodeId,
        style: 'SOLID',
        direction: 'FORWARD'
      });
      store.setSelection({
        nodeIds: [],
        zoneIds: [],
        connectorIds: [connectorId],
        textBoxIds: []
      });
    },
    [activeView]
  );

  const handleConnectorNodePointerDown = useCallback(
    (node: ViewNode, event: React.PointerEvent<SVGGElement>) => {
      const existing = connectorDraftRef.current;
      if (existing) {
        if (existing.sourceNodeId === node.id) {
          connectorDraftRef.current = null;
          connectorInteractionRef.current = null;
          setConnectorDraft(null);
          return;
        }
        // Complete click-A -> click-B workflow.
        commitConnector(existing.sourceNodeId, node.id);
        connectorDraftRef.current = null;
        connectorInteractionRef.current = null;
        setConnectorDraft(null);
        return;
      }

      const nextDraft: ConnectorDraft = {
        sourceNodeId: node.id,
        sourceTile: { x: node.tile.x, y: node.tile.y },
        targetWorld: tileToWorld(node.tile, DEFAULT_TILE_SIZE),
        hoveredTargetNodeId: null
      };
      connectorDraftRef.current = nextDraft;
      connectorInteractionRef.current = {
        sourceNodeId: node.id,
        downClientX: event.clientX,
        downClientY: event.clientY,
        isPointerDown: true
      };
      setConnectorDraft(nextDraft);
    },
    [commitConnector]
  );

  const handleConnectorNodePointerUp = useCallback(
    (node: ViewNode, _event: React.PointerEvent<SVGGElement>) => {
      const existing = connectorDraftRef.current;
      const interaction = connectorInteractionRef.current;
      if (!existing || !interaction?.isPointerDown) return;

      interaction.isPointerDown = false;
      if (node.id !== existing.sourceNodeId) {
        // Complete drag-from-A-to-B workflow.
        commitConnector(existing.sourceNodeId, node.id);
        connectorDraftRef.current = null;
        connectorInteractionRef.current = null;
        setConnectorDraft(null);
      }
    },
    [commitConnector]
  );

  const handleCanvasPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!activeView) return;
    const store = useEditorStore.getState();
    const rect = getCanvasRect();

    // Panning: middle-click drag, Spacebar + left-drag, pan tool, or select empty-drag pan.
    const isMiddleButton = event.button === 1;
    const isLeftButton = event.button === 0;
    const shouldPan =
      isMiddleButton ||
      (isLeftButton &&
        (isSpacePanning ||
          tool === 'pan' ||
          (tool === 'select' && settings.emptyDragBehavior === 'pan')));

    if (shouldPan) {
      event.preventDefault();
      panRef.current = {
        startClientX: event.clientX,
        startClientY: event.clientY,
        originPanX: store.viewport.panX,
        originPanY: store.viewport.panY
      };
      setIsPanning(true);
      event.currentTarget.setPointerCapture?.(event.pointerId);
      return;
    }

    if (!isLeftButton) return;

    if (tool === 'select') {
      const targetEl = event.target instanceof Element ? event.target : null;
      const startedOnElement = Boolean(
        targetEl?.closest('[data-zone-id], [data-node-id], [data-connector-id], [data-textbox-id]')
      );
      marqueeRef.current = {
        startX: event.clientX - rect.left,
        startY: event.clientY - rect.top,
        shiftKey: event.shiftKey,
        isDragging: false,
        startedOnElement
      };
      return;
    }

    if (tool === 'node') {
      const tile = screenToTile(
        { x: event.clientX, y: event.clientY },
        rect,
        store.viewport,
        DEFAULT_TILE_SIZE
      );
      const isOccupied = activeView.items.some(
        (existing) => existing.tile.x === tile.x && existing.tile.y === tile.y
      );
      if (isOccupied) {
        return;
      }

      const id = createElementId('node');
      const coreIcon = getCoreIcon(activeIconId);
      const customIcon = document.customIcons.find((icon) => icon.id === activeIconId);
      const name = coreIcon?.name ?? customIcon?.name ?? 'Node';

      store.executeCommand({
        type: 'upsertNode',
        viewId: activeView.id,
        id,
        name,
        icon: activeIconId,
        tile
      });
      store.setSelection({
        nodeIds: [id],
        zoneIds: [],
        connectorIds: [],
        textBoxIds: []
      });
      return;
    }

    if (tool === 'zone') {
      const startTile = screenToTile(
        { x: event.clientX, y: event.clientY },
        rect,
        store.viewport,
        DEFAULT_TILE_SIZE
      );
      const nextDraft: ZoneDraftState = { startTile, currentTile: startTile };
      zoneDraftRef.current = nextDraft;
      setZoneDraft(nextDraft);
      event.currentTarget.setPointerCapture?.(event.pointerId);
      return;
    }

    if (tool === 'text') {
      const tile = screenToTile(
        { x: event.clientX, y: event.clientY },
        rect,
        store.viewport,
        DEFAULT_TILE_SIZE
      );
      const id = createElementId('text');
      store.executeCommand({
        type: 'upsertTextBox',
        viewId: activeView.id,
        id,
        tile,
        content: 'Text',
        fontSize: 16,
        orientation: 'X'
      });
      store.setSelection({
        nodeIds: [],
        zoneIds: [],
        connectorIds: [],
        textBoxIds: [id]
      });
      return;
    }

    if (tool === 'connector' && connectorDraftRef.current) {
      // Clicking empty canvas cancels an active click-mode connector draft.
      connectorDraftRef.current = null;
      connectorInteractionRef.current = null;
      setConnectorDraft(null);
    }
  };

  const handleCanvasPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const store = useEditorStore.getState();
    const rect = getCanvasRect();

    if (panRef.current) {
      const dx = event.clientX - panRef.current.startClientX;
      const dy = event.clientY - panRef.current.startClientY;
      store.setViewport({
        panX: panRef.current.originPanX + dx,
        panY: panRef.current.originPanY + dy
      });
      return;
    }

    if (marqueeRef.current) {
      const endX = event.clientX - rect.left;
      const endY = event.clientY - rect.top;
      const dist = Math.hypot(endX - marqueeRef.current.startX, endY - marqueeRef.current.startY);
      if (dist >= DRAG_THRESHOLD_PX) {
        if (!marqueeRef.current.isDragging) {
          marqueeRef.current.isDragging = true;
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }
        setMarqueeRect({
          startX: marqueeRef.current.startX,
          startY: marqueeRef.current.startY,
          endX,
          endY
        });
      }
      return;
    }

    if (zoneDraftRef.current) {
      const currentTile = screenToTile(
        { x: event.clientX, y: event.clientY },
        rect,
        store.viewport,
        DEFAULT_TILE_SIZE
      );
      if (
        currentTile.x !== zoneDraftRef.current.currentTile.x ||
        currentTile.y !== zoneDraftRef.current.currentTile.y
      ) {
        const nextDraft: ZoneDraftState = {
          startTile: zoneDraftRef.current.startTile,
          currentTile
        };
        zoneDraftRef.current = nextDraft;
        setZoneDraft(nextDraft);
      }
      return;
    }

    if (connectorDraftRef.current) {
      const worldPt = screenToWorld({ x: event.clientX, y: event.clientY }, rect, store.viewport);
      const nextDraft: ConnectorDraft = {
        ...connectorDraftRef.current,
        targetWorld: worldPt,
        hoveredTargetNodeId: store.hoveredNodeId
      };
      connectorDraftRef.current = nextDraft;
      setConnectorDraft(nextDraft);
      return;
    }

    if (tool === 'node' || tool === 'zone' || tool === 'text') {
      const nextTile = screenToTile(
        { x: event.clientX, y: event.clientY },
        rect,
        store.viewport,
        DEFAULT_TILE_SIZE
      );
      setHoverTile((prev) =>
        prev && prev.x === nextTile.x && prev.y === nextTile.y ? prev : nextTile
      );
    }
  };

  const handleCanvasPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const store = useEditorStore.getState();

    if (panRef.current) {
      panRef.current = null;
      setIsPanning(false);
      return;
    }

    if (marqueeRef.current) {
      const activeMarquee = marqueeRef.current;
      marqueeRef.current = null;
      const rect = getCanvasRect();

      if (activeMarquee.isDragging && activeView) {
        const finalRect: MarqueeRect = {
          startX: activeMarquee.startX,
          startY: activeMarquee.startY,
          endX: event.clientX - rect.left,
          endY: event.clientY - rect.top
        };
        const hitNodeIds = getMarqueeIntersectingNodes(
          finalRect,
          rect,
          store.viewport,
          activeView.items,
          DEFAULT_TILE_SIZE
        );

        if (activeMarquee.shiftKey) {
          const merged = Array.from(new Set([...store.selection.nodeIds, ...hitNodeIds]));
          store.setSelection({ nodeIds: merged });
        } else {
          store.setSelection({
            nodeIds: hitNodeIds,
            zoneIds: [],
            connectorIds: [],
            textBoxIds: []
          });
        }

        // Prevent the synthetic click right after marquee drag from selecting an underlying zone.
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      } else if (!activeMarquee.startedOnElement && !activeMarquee.shiftKey) {
        store.clearSelection();
      }

      setMarqueeRect(null);
      return;
    }

    if (zoneDraftRef.current && activeView) {
      const finishedZone = zoneDraftRef.current;
      zoneDraftRef.current = null;
      setZoneDraft(null);

      const { from, to } = normalizeBounds(finishedZone.startTile, finishedZone.currentTile);
      const id = createElementId('zone');
      const defaultColor = document.colors[0]?.id ?? 'blue';
      store.executeCommand({
        type: 'upsertZone',
        viewId: activeView.id,
        id,
        from,
        to,
        color: defaultColor,
        label: 'Zone'
      });
      store.setSelection({
        nodeIds: [],
        zoneIds: [id],
        connectorIds: [],
        textBoxIds: []
      });
      return;
    }

    if (connectorInteractionRef.current?.isPointerDown) {
      const interaction = connectorInteractionRef.current;
      interaction.isPointerDown = false;
      const draggedDistance = Math.hypot(
        event.clientX - interaction.downClientX,
        event.clientY - interaction.downClientY
      );
      // If user dragged far from the source node and released on empty space, cancel the draft.
      if (draggedDistance > 16) {
        connectorDraftRef.current = null;
        connectorInteractionRef.current = null;
        setConnectorDraft(null);
      }
    }
  };

  const handleCanvasPointerLeave = () => {
    if (!zoneDraftRef.current) {
      setHoverTile(null);
    }
  };

  const cx = canvasSize.width / 2;
  const cy = canvasSize.height / 2;

  const isHoverTileOccupied = Boolean(
    hoverTile &&
      tool === 'node' &&
      activeView?.items.some((vi) => vi.tile.x === hoverTile.x && vi.tile.y === hoverTile.y)
  );

  const cursorClass = isPanning
    ? 'cursor-grabbing'
    : isSpacePanning || tool === 'pan'
      ? 'cursor-grab'
      : isHoverTileOccupied
        ? 'cursor-not-allowed'
        : tool === 'node' || tool === 'zone' || tool === 'connector' || tool === 'text'
          ? 'cursor-crosshair'
          : 'cursor-default';

  const normalizedMarquee = marqueeRect ? normalizeMarqueeRect(marqueeRect) : null;
  const hoverDiamondPoints = hoverTile
    ? formatSvgPoints(getIsoDiamondPoints(hoverTile, hoverTile, DEFAULT_TILE_SIZE))
    : null;
  const zoneDraftPoints = zoneDraft
    ? formatSvgPoints(
        getIsoDiamondPoints(zoneDraft.startTile, zoneDraft.currentTile, DEFAULT_TILE_SIZE)
      )
    : null;
  const ghostIconAccent = getCoreIcon(activeIconId)?.accentColor ?? 'var(--accent)';

  return (
    <div
      ref={containerRef}
      className={`w-full h-full relative overflow-hidden select-none ${cursorClass}`}
      style={{ backgroundColor: 'var(--surface-canvas)', touchAction: 'none' }}
      data-testid="isometric-canvas"
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerUp}
      onPointerCancel={handleCanvasPointerUp}
      onPointerLeave={handleCanvasPointerLeave}
      onAuxClick={(event) => {
        if (event.button === 1) {
          event.preventDefault();
        }
      }}
    >
      <svg
        className="w-full h-full block"
        role="application"
        aria-label={document.title || 'Isometric architecture diagram canvas'}
      >
        <title>{document.title || 'Isometric architecture diagram canvas'}</title>

        <CanvasGrid
          canvasWidth={canvasSize.width}
          canvasHeight={canvasSize.height}
          viewport={viewport}
          showGrid={settings.showGrid}
          tileSize={DEFAULT_TILE_SIZE}
        />

        {activeView && (
          <g
            transform={`translate(${cx + viewport.panX}, ${cy + viewport.panY}) scale(${viewport.zoom})`}
          >
            <ZoneLayer
              zones={activeView.zones}
              viewId={activeView.id}
              colorMap={colorMap}
              tool={tool}
              selectedZoneIds={selection.zoneIds}
              getCanvasRect={getCanvasRect}
              shouldSuppressClick={shouldSuppressClick}
              isSpacePanning={isSpacePanning}
              tileSize={DEFAULT_TILE_SIZE}
            />

            {zoneDraftPoints && (
              <polygon
                points={zoneDraftPoints}
                fill="var(--accent-soft)"
                stroke="var(--accent)"
                strokeWidth={2}
                strokeDasharray="6 4"
                strokeLinejoin="round"
                pointerEvents="none"
                data-zone-draft="true"
              />
            )}

            <ConnectorLayer
              connectors={activeView.connectors}
              viewNodes={activeView.items}
              colorMap={colorMap}
              tool={tool}
              selectedConnectorIds={selection.connectorIds}
              connectorDraft={connectorDraft}
              isSpacePanning={isSpacePanning}
              tileSize={DEFAULT_TILE_SIZE}
            />

            {/* Hover tile preview ghost for placement tools */}
            {hoverDiamondPoints &&
              !zoneDraft &&
              (tool === 'node' || tool === 'zone' || tool === 'text') && (
                <polygon
                  points={hoverDiamondPoints}
                  fill={
                    isHoverTileOccupied
                      ? '#ef4444'
                      : tool === 'node'
                        ? ghostIconAccent
                        : 'var(--accent)'
                  }
                  fillOpacity={isHoverTileOccupied ? 0.24 : 0.18}
                  stroke={
                    isHoverTileOccupied
                      ? '#ef4444'
                      : tool === 'node'
                        ? ghostIconAccent
                        : 'var(--accent)'
                  }
                  strokeWidth={1.75}
                  strokeDasharray="4 3"
                  strokeLinejoin="round"
                  pointerEvents="none"
                  data-hover-tile="true"
                  data-occupied={isHoverTileOccupied ? 'true' : undefined}
                />
              )}

            <NodeLayer
              viewNodes={activeView.items}
              items={document.items}
              customIcons={document.customIcons}
              viewId={activeView.id}
              tool={tool}
              selectedNodeIds={selection.nodeIds}
              hoveredNodeId={hoveredNodeId}
              connectorDraft={connectorDraft}
              getCanvasRect={getCanvasRect}
              isSpacePanning={isSpacePanning}
              onConnectorNodePointerDown={handleConnectorNodePointerDown}
              onConnectorNodePointerUp={handleConnectorNodePointerUp}
              tileSize={DEFAULT_TILE_SIZE}
              projectFlatIcons={settings.projectFlatIcons}
              showNodeDescriptions={settings.showNodeDescriptions}
            />

            <TextBoxLayer
              textBoxes={activeView.textBoxes}
              viewId={activeView.id}
              tool={tool}
              selectedTextBoxIds={selection.textBoxIds}
              getCanvasRect={getCanvasRect}
              isSpacePanning={isSpacePanning}
              tileSize={DEFAULT_TILE_SIZE}
            />
          </g>
        )}
      </svg>

      {normalizedMarquee && normalizedMarquee.width > 0 && normalizedMarquee.height > 0 && (
        <div
          className="pointer-events-none absolute rounded-sm"
          data-testid="canvas-marquee"
          style={{
            left: normalizedMarquee.left,
            top: normalizedMarquee.top,
            width: normalizedMarquee.width,
            height: normalizedMarquee.height,
            border: '1px solid var(--accent)',
            backgroundColor: 'var(--accent-soft)'
          }}
        />
      )}
    </div>
  );
}

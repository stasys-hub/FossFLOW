import { type Coords, DEFAULT_TILE_SIZE, isTileInsideZone } from '@fossflow/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEditorStore } from '@/store/editorStore';
import { CanvasContextMenu } from './CanvasContextMenu';
import { CanvasGrid } from './CanvasGrid';
import { type ConnectorDraft, ConnectorLayer } from './ConnectorLayer';
import {
  type CanvasRect,
  formatSvgPoints,
  getIsoDiamondPoints,
  normalizeMarqueeRect
} from './canvasMath';
import { InlineLabelEditor } from './InlineLabelEditor';
import { NodeLayer } from './NodeLayer';
import { PlacementGhost } from './PlacementGhost';
import { SnapPulseLayer } from './SnapPulseLayer';
import { TextBoxLayer } from './TextBoxLayer';
import { useCanvasContextMenu } from './useCanvasContextMenu';
import { useCanvasKeyboard } from './useCanvasKeyboard';
import { useCanvasPointer } from './useCanvasPointer';
import { useSnapPulses } from './useSnapPulses';
import { ZoneLayer } from './ZoneLayer';

/**
 * Full-viewport interactive isometric SVG canvas supporting zoom-to-cursor, multi-mode panning,
 * marquee multi-select, creation tools (`node`, `zone`, `connector`, `text`), and silky-smooth
 * single-transform pan/zoom rendering.
 */
export function IsometricCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cancelInteractionRef = useRef<() => boolean>(() => false);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 1200,
    height: 800
  });

  const document = useEditorStore((s) => s.document);
  const activeViewId = useEditorStore((s) => s.activeViewId);
  const tool = useEditorStore((s) => s.tool);
  const activeIconId = useEditorStore((s) => s.activeIconId);
  const draggingIconId = useEditorStore((s) => s.draggingIconId);
  const motionHint = useEditorStore((s) => s.motionHint);
  const selection = useEditorStore((s) => s.selection);
  const hoveredNodeId = useEditorStore((s) => s.hoveredNodeId);
  const viewport = useEditorStore((s) => s.viewport);
  const clipboard = useEditorStore((s) => s.clipboard);
  const settings = useEditorStore((s) => s.settings);

  const activeView = useMemo(
    () => document.views.find((v) => v.id === activeViewId) ?? document.views[0],
    [activeViewId, document.views]
  );

  const colorMap = useMemo(
    () => new Map<string, string>(document.colors.map((c) => [c.id, c.value])),
    [document.colors]
  );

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

  const handleCancelDraft = useCallback(() => cancelInteractionRef.current(), []);
  const { isSpacePanning } = useCanvasKeyboard({ onCancelDraft: handleCancelDraft });
  const { pulses, recentNodeIds, triggerTilePulses, triggerZonePulse, markNodeEntered } =
    useSnapPulses();

  const contextMenuState = useCanvasContextMenu({
    activeView,
    document,
    showNodeDescriptions: settings.showNodeDescriptions,
    getCanvasRect,
    triggerTilePulses,
    markNodeEntered
  });

  const pointer = useCanvasPointer({
    containerRef,
    canvasSize,
    activeView,
    document,
    colorMap,
    tool,
    activeIconId,
    emptyDragBehavior: settings.emptyDragBehavior,
    isSpacePanning,
    getCanvasRect,
    triggerTilePulses,
    triggerZonePulse,
    markNodeEntered,
    onDismissOverlays: contextMenuState.dismissOverlays
  });

  cancelInteractionRef.current = pointer.cancelActiveInteractions;

  const cx = canvasSize.width / 2;
  const cy = canvasSize.height / 2;

  const isHoverTileOccupied = Boolean(
    pointer.hoverTile &&
      tool === 'node' &&
      activeView?.items.some(
        (vi) => vi.tile.x === pointer.hoverTile?.x && vi.tile.y === pointer.hoverTile?.y
      )
  );

  const cursorClass = pointer.isPanning
    ? 'cursor-grabbing'
    : isSpacePanning || tool === 'pan'
      ? 'cursor-grab'
      : isHoverTileOccupied
        ? 'cursor-not-allowed'
        : tool === 'node' || tool === 'zone' || tool === 'connector' || tool === 'text'
          ? 'cursor-crosshair'
          : 'cursor-default';

  const normalizedMarquee = pointer.marqueeRect ? normalizeMarqueeRect(pointer.marqueeRect) : null;
  const zoneDraftPoints = pointer.zoneDraft
    ? formatSvgPoints(
        getIsoDiamondPoints(
          pointer.zoneDraft.startTile,
          pointer.zoneDraft.currentTile,
          DEFAULT_TILE_SIZE
        )
      )
    : null;

  const dropTargetZoneIds = useMemo<ReadonlySet<string>>(() => {
    if (!activeView || activeView.zones.length === 0) return new Set();
    let probeTiles: readonly Coords[] = [];
    if (pointer.draggingNodeTiles && pointer.draggingNodeTiles.length > 0) {
      probeTiles = pointer.draggingNodeTiles;
    } else if (pointer.dragDropTile) {
      probeTiles = [pointer.dragDropTile];
    } else if (
      pointer.hoverTile &&
      !isHoverTileOccupied &&
      !pointer.zoneDraft &&
      (tool === 'node' || tool === 'text')
    ) {
      probeTiles = [pointer.hoverTile];
    }
    if (probeTiles.length === 0) return new Set();

    const matched = new Set<string>();
    for (const zone of activeView.zones) {
      if (probeTiles.some((tile) => isTileInsideZone(tile, zone))) {
        matched.add(zone.id);
      }
    }
    return matched;
  }, [
    activeView,
    isHoverTileOccupied,
    pointer.dragDropTile,
    pointer.draggingNodeTiles,
    pointer.hoverTile,
    pointer.zoneDraft,
    tool
  ]);

  const effectiveConnectorDraft = useMemo<ConnectorDraft | null>(() => {
    if (!pointer.connectorDraft) return null;
    return {
      ...pointer.connectorDraft,
      hoveredTargetNodeId: hoveredNodeId ?? pointer.connectorDraft.hoveredTargetNodeId
    };
  }, [hoveredNodeId, pointer.connectorDraft]);

  const sceneKey = `${document.id}:${activeView?.id ?? 'none'}`;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Canvas wrapper delegates pointer/context/drop gestures while inner SVG carries role="application".
    <div
      ref={containerRef}
      className={`w-full h-full relative overflow-hidden select-none ${cursorClass}`}
      style={{ backgroundColor: 'var(--surface-canvas)', touchAction: 'none' }}
      data-testid="isometric-canvas"
      onPointerDown={pointer.handleCanvasPointerDown}
      onPointerMove={pointer.handleCanvasPointerMove}
      onPointerUp={pointer.handleCanvasPointerUp}
      onPointerCancel={pointer.handleCanvasPointerUp}
      onPointerLeave={pointer.handleCanvasPointerLeave}
      onContextMenu={contextMenuState.handleCanvasContextMenu}
      onDragOver={pointer.handleCanvasDragOver}
      onDragLeave={pointer.handleCanvasDragLeave}
      onDrop={pointer.handleCanvasDrop}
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
        data-motion-mode={motionHint}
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
              key={`zones:${sceneKey}`}
              zones={activeView.zones}
              viewId={activeView.id}
              colorMap={colorMap}
              tool={tool}
              selectedZoneIds={selection.zoneIds}
              getCanvasRect={getCanvasRect}
              shouldSuppressClick={pointer.shouldSuppressClick}
              isSpacePanning={isSpacePanning}
              onZoneDoubleClick={(zone) => contextMenuState.openZoneInlineEdit(zone.id)}
              onZoneContextMenu={contextMenuState.handleZoneContextMenu}
              dropTargetZoneIds={dropTargetZoneIds}
              onZoneLand={triggerZonePulse}
              registerDragCancel={pointer.registerDragCancel}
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
              viewId={activeView.id}
              colorMap={colorMap}
              tool={tool}
              selectedConnectorIds={selection.connectorIds}
              connectorDraft={effectiveConnectorDraft}
              getCanvasRect={getCanvasRect}
              isSpacePanning={isSpacePanning}
              onConnectorContextMenu={contextMenuState.handleConnectorContextMenu}
              registerDragCancel={pointer.registerDragCancel}
              tileSize={DEFAULT_TILE_SIZE}
            />

            <SnapPulseLayer pulses={pulses} tileSize={DEFAULT_TILE_SIZE} />

            <NodeLayer
              key={`nodes:${sceneKey}`}
              viewNodes={activeView.items}
              items={document.items}
              customIcons={document.customIcons}
              viewId={activeView.id}
              tool={tool}
              selectedNodeIds={selection.nodeIds}
              hoveredNodeId={hoveredNodeId}
              connectorDraft={effectiveConnectorDraft}
              getCanvasRect={getCanvasRect}
              isSpacePanning={isSpacePanning}
              onConnectorNodePointerDown={pointer.handleConnectorNodePointerDown}
              onConnectorNodePointerUp={pointer.handleConnectorNodePointerUp}
              onNodeDoubleClick={(viewNode) => contextMenuState.openNodeInlineEdit(viewNode.id)}
              onNodeContextMenu={contextMenuState.handleNodeContextMenu}
              onStartQuickConnect={pointer.handleStartQuickConnect}
              onNodeDragTilesChange={pointer.setDraggingNodeTiles}
              onNodeDragLand={triggerTilePulses}
              recentNodeIds={recentNodeIds}
              registerDragCancel={pointer.registerDragCancel}
              tileSize={DEFAULT_TILE_SIZE}
              projectFlatIcons={settings.projectFlatIcons}
              showNodeDescriptions={settings.showNodeDescriptions}
            />

            <PlacementGhost
              tool={tool}
              hoverTile={pointer.hoverTile}
              isHoverTileOccupied={isHoverTileOccupied}
              dragDropTile={pointer.dragDropTile}
              rawDragTile={pointer.rawDragTile}
              activeIconId={activeIconId}
              draggingIconId={draggingIconId}
              customIcons={document.customIcons}
              hasZoneDraft={Boolean(pointer.zoneDraft)}
              tileSize={DEFAULT_TILE_SIZE}
              projectFlatIcons={settings.projectFlatIcons}
            />

            <TextBoxLayer
              key={`text:${sceneKey}`}
              textBoxes={activeView.textBoxes}
              viewId={activeView.id}
              tool={tool}
              selectedTextBoxIds={selection.textBoxIds}
              getCanvasRect={getCanvasRect}
              isSpacePanning={isSpacePanning}
              onTextBoxDoubleClick={(tb) => contextMenuState.openTextBoxInlineEdit(tb.id)}
              onTextBoxContextMenu={contextMenuState.handleTextBoxContextMenu}
              onTextBoxLand={(tile) => triggerTilePulses([tile])}
              registerDragCancel={pointer.registerDragCancel}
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

      {contextMenuState.inlineEditTarget && (
        <InlineLabelEditor
          key={`${contextMenuState.inlineEditTarget.kind}:${contextMenuState.inlineEditTarget.id}`}
          target={contextMenuState.inlineEditTarget}
          viewport={viewport}
          canvasSize={canvasSize}
          tileSize={DEFAULT_TILE_SIZE}
          onCommit={contextMenuState.handleInlineEditCommit}
          onCancel={contextMenuState.closeInlineEdit}
        />
      )}

      {contextMenuState.contextMenu && (
        <CanvasContextMenu
          state={contextMenuState.contextMenu}
          selection={selection}
          hasClipboard={clipboard !== null}
          onClose={contextMenuState.closeContextMenu}
          onRenameNode={contextMenuState.openNodeInlineEdit}
          onConnectFromNode={pointer.handleConnectFromNode}
          onRenameZone={contextMenuState.openZoneInlineEdit}
          onResetConnectorPath={contextMenuState.handleResetConnectorPath}
          onEditTextBox={contextMenuState.openTextBoxInlineEdit}
          onAddNodeAtTile={contextMenuState.handleAddNodeAtTile}
          onAddTextBoxAtTile={contextMenuState.handleAddTextBoxAtTile}
          onCopySvg={contextMenuState.handleCopySvg}
          onCopyPng={contextMenuState.handleCopyPng}
          onZoomToFit={() => {
            const rect = getCanvasRect();
            useEditorStore.getState().zoomToFit(rect.width, rect.height);
          }}
        />
      )}

      {contextMenuState.toastMessage && (
        <div
          role="status"
          aria-live="polite"
          data-testid="canvas-status-toast"
          className="pointer-events-none absolute bottom-16 left-1/2 z-40 -translate-x-1/2 rounded-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-lg backdrop-blur-md"
        >
          {contextMenuState.toastMessage}
        </div>
      )}
    </div>
  );
}

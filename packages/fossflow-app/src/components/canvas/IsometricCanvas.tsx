import {
  type Connector,
  type Coords,
  DEFAULT_TILE_SIZE,
  formatNodeDescriptionLines,
  getCoreIcon,
  isTileInsideZone,
  normalizeBounds,
  resolveEffectiveIconScale,
  type TextBox,
  type ViewNode,
  type Zone
} from '@fossflow/core';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { copyDiagramPngToClipboard, copyDiagramSvgToClipboard } from '@/services/exportService';
import { getAllCatalogIcons } from '@/services/iconPacks';
import { useEditorStore } from '@/store/editorStore';
import { CanvasContextMenu, type CanvasContextMenuState } from './CanvasContextMenu';
import { CanvasGrid } from './CanvasGrid';
import { type ConnectorDraft, ConnectorLayer } from './ConnectorLayer';
import {
  buildConnectNodesCommand,
  type CanvasRect,
  clampZoom,
  createElementId,
  extractConnectorRoute,
  formatSvgPoints,
  getIsoDiamondPoints,
  getMarqueeIntersectingNodes,
  type MarqueeRect,
  normalizeMarqueeRect,
  screenToTile,
  screenToWorld,
  tileToWorld
} from './canvasMath';
import { type InlineEditTarget, InlineLabelEditor } from './InlineLabelEditor';
import { NodeLayer } from './NodeLayer';
import { PlacementGhost } from './PlacementGhost';
import { SnapPulseLayer } from './SnapPulseLayer';
import { TextBoxLayer } from './TextBoxLayer';
import { useCanvasKeyboard } from './useCanvasKeyboard';
import { useSnapPulses } from './useSnapPulses';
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
  dragOnly?: boolean;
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
  const [dragDropTile, setDragDropTile] = useState<Coords | null>(null);
  const [rawDragTile, setRawDragTile] = useState<Coords | null>(null);
  const [draggingNodeTiles, setDraggingNodeTiles] = useState<readonly Coords[] | null>(null);
  const [zoneDraft, setZoneDraft] = useState<ZoneDraftState | null>(null);
  const [connectorDraft, setConnectorDraft] = useState<ConnectorDraft | null>(null);
  const [contextMenu, setContextMenu] = useState<CanvasContextMenuState | null>(null);
  const [inlineEditTarget, setInlineEditTarget] = useState<InlineEditTarget | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const panRef = useRef<ActivePanState | null>(null);
  const marqueeRef = useRef<ActiveMarqueeState | null>(null);
  const zoneDraftRef = useRef<ZoneDraftState | null>(null);
  const connectorDraftRef = useRef<ConnectorDraft | null>(null);
  const connectorInteractionRef = useRef<ConnectorInteractionState | null>(null);
  const suppressClickRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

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
  const { pulses, recentNodeIds, triggerTilePulses, triggerZonePulse, markNodeEntered } =
    useSnapPulses();

  // Clear any pending status toast timer on unmount.
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMessage(message);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToastMessage(null);
    }, 2200);
  }, []);

  // Reset transient drafts and hover ghost whenever the active tool changes.
  useEffect(() => {
    connectorDraftRef.current = null;
    connectorInteractionRef.current = null;
    zoneDraftRef.current = null;
    setConnectorDraft(null);
    setZoneDraft(null);
    setContextMenu(null);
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
      } else if (interaction.dragOnly) {
        connectorDraftRef.current = null;
        connectorInteractionRef.current = null;
        setConnectorDraft(null);
      }
    },
    [commitConnector]
  );

  const handleStartQuickConnect = useCallback(
    (node: ViewNode, event: React.PointerEvent<SVGGElement>) => {
      setContextMenu(null);
      setInlineEditTarget(null);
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
        isPointerDown: true,
        dragOnly: true
      };
      setConnectorDraft(nextDraft);
    },
    []
  );

  const handleConnectFromNode = useCallback(
    (nodeId: string) => {
      const viewNode = activeView?.items.find((vi) => vi.id === nodeId);
      if (!viewNode) return;
      const nextDraft: ConnectorDraft = {
        sourceNodeId: viewNode.id,
        sourceTile: { x: viewNode.tile.x, y: viewNode.tile.y },
        targetWorld: tileToWorld(viewNode.tile, DEFAULT_TILE_SIZE),
        hoveredTargetNodeId: null
      };
      connectorDraftRef.current = nextDraft;
      connectorInteractionRef.current = null;
      setConnectorDraft(nextDraft);
    },
    [activeView]
  );

  const openNodeInlineEdit = useCallback(
    (nodeId: string) => {
      if (!activeView) return;
      const viewNode = activeView.items.find((vi) => vi.id === nodeId);
      if (!viewNode) return;
      const item = document.items.find((entry) => entry.id === nodeId);
      const customIcon = item
        ? document.customIcons.find((icon) => icon.id === item.icon)
        : undefined;
      const effectiveScale = resolveEffectiveIconScale(customIcon?.scale, viewNode.iconScale);
      const descLines = settings.showNodeDescriptions
        ? formatNodeDescriptionLines(item?.description)
        : [];
      const descHeight = descLines.length > 0 ? descLines.length * 11.5 + 6 : 0;
      setInlineEditTarget({
        kind: 'node',
        id: nodeId,
        initialValue: item?.name ?? nodeId,
        tile: { x: viewNode.tile.x, y: viewNode.tile.y },
        ...(viewNode.labelHeight !== undefined ? { labelHeight: viewNode.labelHeight } : {}),
        ...(effectiveScale !== 1 ? { iconScale: effectiveScale } : {}),
        descHeight
      });
    },
    [activeView, document.customIcons, document.items, settings.showNodeDescriptions]
  );

  const openZoneInlineEdit = useCallback(
    (zoneId: string) => {
      if (!activeView) return;
      const zone = activeView.zones.find((z) => z.id === zoneId);
      if (!zone) return;
      setInlineEditTarget({
        kind: 'zone',
        id: zone.id,
        initialValue: zone.label ?? '',
        from: { x: zone.from.x, y: zone.from.y },
        to: { x: zone.to.x, y: zone.to.y }
      });
    },
    [activeView]
  );

  const openTextBoxInlineEdit = useCallback(
    (textBoxId: string) => {
      if (!activeView) return;
      const tb = activeView.textBoxes.find((entry) => entry.id === textBoxId);
      if (!tb) return;
      setInlineEditTarget({
        kind: 'textBox',
        id: tb.id,
        initialValue: tb.content,
        tile: { x: tb.tile.x, y: tb.tile.y },
        fontSize: tb.fontSize
      });
    },
    [activeView]
  );

  const handleInlineEditCommit = useCallback(
    (rawValue: string) => {
      const target = inlineEditTarget;
      setInlineEditTarget(null);
      if (!target) return;

      const store = useEditorStore.getState();
      const view =
        store.document.views.find((v) => v.id === store.activeViewId) ?? store.document.views[0];
      if (!view) return;

      const trimmed = rawValue.trim();

      if (target.kind === 'node') {
        if (!trimmed || trimmed === target.initialValue) return;
        const viewNode = view.items.find((vi) => vi.id === target.id);
        if (!viewNode) return;
        const item = store.document.items.find((entry) => entry.id === target.id);
        store.executeCommand({
          type: 'upsertNode',
          viewId: view.id,
          id: target.id,
          name: trimmed,
          icon: item?.icon ?? 'core:server',
          ...(item?.description !== undefined ? { description: item.description } : {}),
          ...(item?.tags !== undefined ? { tags: [...item.tags] } : {}),
          tile: viewNode.tile,
          ...(viewNode.labelHeight !== undefined ? { labelHeight: viewNode.labelHeight } : {}),
          ...(viewNode.iconScale !== undefined ? { iconScale: viewNode.iconScale } : {})
        });
        return;
      }

      if (target.kind === 'zone') {
        if (trimmed === target.initialValue) return;
        const zone = view.zones.find((z) => z.id === target.id);
        if (!zone) return;
        store.executeCommand({
          type: 'upsertZone',
          viewId: view.id,
          id: zone.id,
          from: zone.from,
          to: zone.to,
          ...(zone.color !== undefined ? { color: zone.color } : {}),
          label: trimmed
        });
        return;
      }

      if (!trimmed || trimmed === target.initialValue) return;
      const tb = view.textBoxes.find((entry) => entry.id === target.id);
      if (!tb) return;
      store.executeCommand({
        type: 'upsertTextBox',
        viewId: view.id,
        id: tb.id,
        tile: tb.tile,
        content: trimmed,
        fontSize: tb.fontSize,
        orientation: tb.orientation
      });
    },
    [inlineEditTarget]
  );

  const handleAddNodeAtTile = useCallback(
    (rawTile: Coords) => {
      if (!activeView) return;
      const store = useEditorStore.getState();
      const tile = store.findFreeTileNear(rawTile);
      const catalogIcons = getAllCatalogIcons(store.document.customIcons);
      const matched = catalogIcons.find((icon) => icon.id === store.activeIconId);
      const coreIcon = getCoreIcon(store.activeIconId);
      const customIcon = store.document.customIcons.find((icon) => icon.id === store.activeIconId);
      const name = matched?.name ?? coreIcon?.name ?? customIcon?.name ?? 'Node';
      const id = createElementId('node');

      store.executeCommand({
        type: 'upsertNode',
        viewId: activeView.id,
        id,
        name,
        icon: store.activeIconId,
        tile
      });
      store.setSelection({
        nodeIds: [id],
        zoneIds: [],
        connectorIds: [],
        textBoxIds: []
      });
      triggerTilePulses([tile], matched?.accentColor ?? coreIcon?.accentColor);
      markNodeEntered(id);
    },
    [activeView, markNodeEntered, triggerTilePulses]
  );

  const handleAddTextBoxAtTile = useCallback(
    (tile: Coords) => {
      if (!activeView) return;
      const store = useEditorStore.getState();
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
      setInlineEditTarget({
        kind: 'textBox',
        id,
        initialValue: 'Text',
        tile,
        fontSize: 16
      });
      triggerTilePulses([tile]);
    },
    [activeView, triggerTilePulses]
  );

  const handleCopySvg = useCallback(() => {
    void copyDiagramSvgToClipboard(useEditorStore.getState().document)
      .then(() => {
        showToast('SVG copied to clipboard.');
      })
      .catch((error) => {
        const message = error instanceof Error ? error.message : 'Failed to copy SVG.';
        useEditorStore.getState().setServerState({ lastError: message });
      });
  }, [showToast]);

  const handleCopyPng = useCallback(() => {
    void copyDiagramPngToClipboard(useEditorStore.getState().document)
      .then(() => {
        showToast('PNG copied to clipboard.');
      })
      .catch((error) => {
        const message = error instanceof Error ? error.message : 'Failed to copy PNG.';
        useEditorStore.getState().setServerState({ lastError: message });
      });
  }, [showToast]);

  const handleNodeContextMenu = useCallback(
    (viewNode: ViewNode, event: React.MouseEvent<SVGGElement>) => {
      const store = useEditorStore.getState();
      if (!store.selection.nodeIds.includes(viewNode.id)) {
        store.setSelection({
          nodeIds: [viewNode.id],
          zoneIds: [],
          connectorIds: [],
          textBoxIds: []
        });
      }
      setContextMenu({
        clientX: event.clientX,
        clientY: event.clientY,
        target: { kind: 'node', nodeId: viewNode.id }
      });
    },
    []
  );

  const handleZoneContextMenu = useCallback(
    (zone: Zone, event: React.MouseEvent<SVGPolygonElement>) => {
      const store = useEditorStore.getState();
      if (!store.selection.zoneIds.includes(zone.id)) {
        store.setSelection({
          nodeIds: [],
          zoneIds: [zone.id],
          connectorIds: [],
          textBoxIds: []
        });
      }
      setContextMenu({
        clientX: event.clientX,
        clientY: event.clientY,
        target: { kind: 'zone', zoneId: zone.id }
      });
    },
    []
  );

  const handleConnectorContextMenu = useCallback(
    (connector: Connector, event: React.MouseEvent<SVGGElement>) => {
      const store = useEditorStore.getState();
      if (!store.selection.connectorIds.includes(connector.id)) {
        store.setSelection({
          nodeIds: [],
          zoneIds: [],
          connectorIds: [connector.id],
          textBoxIds: []
        });
      }
      setContextMenu({
        clientX: event.clientX,
        clientY: event.clientY,
        target: {
          kind: 'connector',
          connectorId: connector.id,
          hasCustomWaypoints: connector.anchors.length > 2
        }
      });
    },
    []
  );

  const handleResetConnectorPath = useCallback((connectorId: string) => {
    const store = useEditorStore.getState();
    const view =
      store.document.views.find((v) => v.id === store.activeViewId) ?? store.document.views[0];
    if (!view) return;
    const connector = view.connectors.find((c) => c.id === connectorId);
    if (!connector) return;
    const route = extractConnectorRoute(connector);
    if (!route) return;
    store.executeCommand(
      buildConnectNodesCommand(view.id, connector, route.sourceItemId, route.targetItemId, [])
    );
  }, []);

  const handleTextBoxContextMenu = useCallback(
    (textBox: TextBox, event: React.MouseEvent<SVGGElement>) => {
      const store = useEditorStore.getState();
      if (!store.selection.textBoxIds.includes(textBox.id)) {
        store.setSelection({
          nodeIds: [],
          zoneIds: [],
          connectorIds: [],
          textBoxIds: [textBox.id]
        });
      }
      setContextMenu({
        clientX: event.clientX,
        clientY: event.clientY,
        target: { kind: 'textBox', textBoxId: textBox.id }
      });
    },
    []
  );

  const handleCanvasContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    const store = useEditorStore.getState();
    const tile = screenToTile(
      { x: event.clientX, y: event.clientY },
      getCanvasRect(),
      store.viewport,
      DEFAULT_TILE_SIZE
    );
    setContextMenu({
      clientX: event.clientX,
      clientY: event.clientY,
      target: { kind: 'canvas', tile }
    });
  };

  const handleCanvasDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    const types = Array.from(event.dataTransfer?.types ?? []);
    const isFileOnlyDrag =
      types.includes('Files') &&
      !types.includes('application/x-fossflow-icon') &&
      !types.includes('text/plain');
    if (isFileOnlyDrag) {
      return;
    }

    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }

    const store = useEditorStore.getState();
    const rect = getCanvasRect();
    const clientX = Number.isFinite(event.clientX) ? event.clientX : rect.left + rect.width / 2;
    const clientY = Number.isFinite(event.clientY) ? event.clientY : rect.top + rect.height / 2;
    const rawTile = screenToTile(
      { x: clientX, y: clientY },
      rect,
      store.viewport,
      DEFAULT_TILE_SIZE
    );
    const freeTile = store.findFreeTileNear(rawTile);
    setRawDragTile((prev) =>
      prev && prev.x === rawTile.x && prev.y === rawTile.y ? prev : rawTile
    );
    setDragDropTile((prev) =>
      prev && prev.x === freeTile.x && prev.y === freeTile.y ? prev : freeTile
    );
  };

  const handleCanvasDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) {
      return;
    }
    setDragDropTile(null);
    setRawDragTile(null);
  };

  const handleCanvasDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragDropTile(null);
    setRawDragTile(null);
    useEditorStore.getState().setDraggingIconId(null);

    if (!activeView) return;

    const customPayload = event.dataTransfer?.getData('application/x-fossflow-icon')?.trim() ?? '';
    const plainPayload = event.dataTransfer?.getData('text/plain')?.trim() ?? '';
    const store = useEditorStore.getState();
    const catalogIcons = getAllCatalogIcons(store.document.customIcons);

    const matchedIcon =
      (customPayload ? catalogIcons.find((icon) => icon.id === customPayload) : undefined) ??
      (plainPayload ? catalogIcons.find((icon) => icon.id === plainPayload) : undefined);

    if (!matchedIcon) {
      return;
    }

    const rect = getCanvasRect();
    const clientX = Number.isFinite(event.clientX) ? event.clientX : rect.left + rect.width / 2;
    const clientY = Number.isFinite(event.clientY) ? event.clientY : rect.top + rect.height / 2;
    const rawTile = screenToTile(
      { x: clientX, y: clientY },
      rect,
      store.viewport,
      DEFAULT_TILE_SIZE
    );
    const tile = store.findFreeTileNear(rawTile);
    const nodeId = createElementId('node');

    const commands: Parameters<typeof store.executeCommands>[0] = [];
    if (
      matchedIcon.url &&
      matchedIcon.packId !== 'core' &&
      !store.document.customIcons.some((existing) => existing.id === matchedIcon.id)
    ) {
      commands.push({
        type: 'upsertCustomIcon',
        icon: {
          id: matchedIcon.id,
          name: matchedIcon.name,
          url: matchedIcon.url,
          collection: matchedIcon.packId,
          isIsometric: matchedIcon.isIsometric ?? true
        }
      });
    }

    commands.push({
      type: 'upsertNode',
      viewId: activeView.id,
      id: nodeId,
      name: matchedIcon.name,
      icon: matchedIcon.id,
      tile
    });

    store.executeCommands(commands);
    store.setSelection({
      nodeIds: [nodeId],
      zoneIds: [],
      connectorIds: [],
      textBoxIds: []
    });
    store.setActiveIconId(matchedIcon.id);
    triggerTilePulses([tile], matchedIcon.accentColor);
    markNodeEntered(nodeId);
  };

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
      if (connectorDraftRef.current) {
        // Clicking empty canvas cancels an active click-mode connector draft (e.g. from context menu).
        connectorDraftRef.current = null;
        connectorInteractionRef.current = null;
        setConnectorDraft(null);
        return;
      }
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
      triggerTilePulses([tile], coreIcon?.accentColor);
      markNodeEntered(id);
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
      triggerTilePulses([tile]);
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
      triggerZonePulse(from, to, colorMap.get(defaultColor));
      return;
    }

    if (connectorInteractionRef.current?.isPointerDown) {
      const interaction = connectorInteractionRef.current;
      interaction.isPointerDown = false;
      const draggedDistance = Math.hypot(
        event.clientX - interaction.downClientX,
        event.clientY - interaction.downClientY
      );
      if (store.hoveredNodeId && store.hoveredNodeId !== interaction.sourceNodeId) {
        commitConnector(interaction.sourceNodeId, store.hoveredNodeId);
        connectorDraftRef.current = null;
        connectorInteractionRef.current = null;
        setConnectorDraft(null);
        return;
      }
      // Quick-connect drags or far drags released on empty space cancel the draft cleanly.
      if (interaction.dragOnly || draggedDistance > 16) {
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
  const zoneDraftPoints = zoneDraft
    ? formatSvgPoints(
        getIsoDiamondPoints(zoneDraft.startTile, zoneDraft.currentTile, DEFAULT_TILE_SIZE)
      )
    : null;
  const dropTargetZoneIds = useMemo<ReadonlySet<string>>(() => {
    if (!activeView || activeView.zones.length === 0) return new Set();
    let probeTiles: readonly Coords[] = [];
    if (draggingNodeTiles && draggingNodeTiles.length > 0) {
      probeTiles = draggingNodeTiles;
    } else if (dragDropTile) {
      probeTiles = [dragDropTile];
    } else if (
      hoverTile &&
      !isHoverTileOccupied &&
      !zoneDraft &&
      (tool === 'node' || tool === 'text')
    ) {
      probeTiles = [hoverTile];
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
    dragDropTile,
    draggingNodeTiles,
    hoverTile,
    isHoverTileOccupied,
    tool,
    zoneDraft
  ]);

  const effectiveConnectorDraft = useMemo<ConnectorDraft | null>(() => {
    if (!connectorDraft) return null;
    return {
      ...connectorDraft,
      hoveredTargetNodeId: hoveredNodeId ?? connectorDraft.hoveredTargetNodeId
    };
  }, [connectorDraft, hoveredNodeId]);
  const sceneKey = `${document.id}:${activeView?.id ?? 'none'}`;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Canvas wrapper delegates pointer/context/drop gestures while inner SVG carries role="application".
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
      onContextMenu={handleCanvasContextMenu}
      onDragOver={handleCanvasDragOver}
      onDragLeave={handleCanvasDragLeave}
      onDrop={handleCanvasDrop}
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
              shouldSuppressClick={shouldSuppressClick}
              isSpacePanning={isSpacePanning}
              onZoneDoubleClick={(zone) => openZoneInlineEdit(zone.id)}
              onZoneContextMenu={handleZoneContextMenu}
              dropTargetZoneIds={dropTargetZoneIds}
              onZoneLand={triggerZonePulse}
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
              onConnectorContextMenu={handleConnectorContextMenu}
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
              onConnectorNodePointerDown={handleConnectorNodePointerDown}
              onConnectorNodePointerUp={handleConnectorNodePointerUp}
              onNodeDoubleClick={(viewNode) => openNodeInlineEdit(viewNode.id)}
              onNodeContextMenu={handleNodeContextMenu}
              onStartQuickConnect={handleStartQuickConnect}
              onNodeDragTilesChange={setDraggingNodeTiles}
              onNodeDragLand={triggerTilePulses}
              recentNodeIds={recentNodeIds}
              tileSize={DEFAULT_TILE_SIZE}
              projectFlatIcons={settings.projectFlatIcons}
              showNodeDescriptions={settings.showNodeDescriptions}
            />

            <PlacementGhost
              tool={tool}
              hoverTile={hoverTile}
              isHoverTileOccupied={isHoverTileOccupied}
              dragDropTile={dragDropTile}
              rawDragTile={rawDragTile}
              activeIconId={activeIconId}
              draggingIconId={draggingIconId}
              customIcons={document.customIcons}
              hasZoneDraft={Boolean(zoneDraft)}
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
              onTextBoxDoubleClick={(tb) => openTextBoxInlineEdit(tb.id)}
              onTextBoxContextMenu={handleTextBoxContextMenu}
              onTextBoxLand={(tile) => triggerTilePulses([tile])}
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

      {inlineEditTarget && (
        <InlineLabelEditor
          key={`${inlineEditTarget.kind}:${inlineEditTarget.id}`}
          target={inlineEditTarget}
          viewport={viewport}
          canvasSize={canvasSize}
          tileSize={DEFAULT_TILE_SIZE}
          onCommit={handleInlineEditCommit}
          onCancel={() => setInlineEditTarget(null)}
        />
      )}

      {contextMenu && (
        <CanvasContextMenu
          state={contextMenu}
          selection={selection}
          hasClipboard={clipboard !== null}
          onClose={() => setContextMenu(null)}
          onRenameNode={openNodeInlineEdit}
          onConnectFromNode={handleConnectFromNode}
          onRenameZone={openZoneInlineEdit}
          onResetConnectorPath={handleResetConnectorPath}
          onEditTextBox={openTextBoxInlineEdit}
          onAddNodeAtTile={handleAddNodeAtTile}
          onAddTextBoxAtTile={handleAddTextBoxAtTile}
          onCopySvg={handleCopySvg}
          onCopyPng={handleCopyPng}
          onZoomToFit={() => {
            const rect = getCanvasRect();
            useEditorStore.getState().zoomToFit(rect.width, rect.height);
          }}
        />
      )}

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          data-testid="canvas-status-toast"
          className="pointer-events-none absolute bottom-16 left-1/2 z-40 -translate-x-1/2 rounded-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-lg backdrop-blur-md"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

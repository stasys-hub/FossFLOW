import { useCallback, useEffect, useRef } from 'react';
import { useModelStore } from 'src/stores/modelStore';
import { useSceneStore } from 'src/stores/sceneStore';
import { useUiStateStore } from 'src/stores/uiStateStore';
import { ModeActions, State, SlimMouseEvent } from 'src/types';
import { DialogTypeEnum } from 'src/types/ui';
import {
  getMouse,
  getItemAtPosition,
  getNodeAtPosition,
  getItemById,
  generateId
} from 'src/utils';
import { useResizeObserver } from 'src/hooks/useResizeObserver';
import { useSceneActions } from 'src/hooks/useScene';
import { HOTKEY_PROFILES } from 'src/config/hotkeys';
import { TEXTBOX_DEFAULTS } from 'src/config';
import { Cursor } from './modes/Cursor';
import { DragItems } from './modes/DragItems';
import { DrawRectangle } from './modes/Rectangle/DrawRectangle';
import { TransformRectangle } from './modes/Rectangle/TransformRectangle';
import { Connector } from './modes/Connector';
import { Pan } from './modes/Pan';
import { PlaceIcon } from './modes/PlaceIcon';
import { TextBox } from './modes/TextBox';
import { usePanHandlers } from './usePanHandlers';

const modes: { [k in string]: ModeActions } = {
  CURSOR: Cursor,
  DRAG_ITEMS: DragItems,
  'RECTANGLE.DRAW': DrawRectangle,
  'RECTANGLE.TRANSFORM': TransformRectangle,
  CONNECTOR: Connector,
  PAN: Pan,
  PLACE_ICON: PlaceIcon,
  TEXTBOX: TextBox
};

const getModeFunction = (mode: ModeActions, e: SlimMouseEvent) => {
  switch (e.type) {
    case 'mousemove':
      return mode.mousemove;
    case 'mousedown':
      return mode.mousedown;
    case 'mouseup':
      return mode.mouseup;
    default:
      return null;
  }
};

export const useInteractionManager = () => {
  const rendererRef = useRef<HTMLElement>();
  const reducerTypeRef = useRef<string>();

  // Subscribe ONLY to stable store action refs and rare structural flags —
  // NEVER subscribe to uiState.mouse, model, or scene here so moving the mouse
  // never re-renders <Renderer> and all its child layers.
  const uiStateActions = useUiStateStore((state) => {
    return state.actions;
  });
  const modelActions = useModelStore((state) => {
    return state.actions;
  });
  const sceneStoreActions = useSceneStore((state) => {
    return state.actions;
  });
  const editorMode = useUiStateStore((state) => {
    return state.editorMode;
  });
  const isInteractionsDisabled = useUiStateStore((state) => {
    return state.mode.type === 'INTERACTIONS_DISABLED';
  });
  const rendererEl = useUiStateStore((state) => {
    return state.rendererEl;
  });

  const sceneActions = useSceneActions();
  const { size: rendererSize } = useResizeObserver(rendererEl);
  const {
    handleMouseDown: handlePanMouseDown,
    handleMouseUp: handlePanMouseUp
  } = usePanHandlers();

  const keyDownHandlerRef = useRef<(e: KeyboardEvent) => void>();
  keyDownHandlerRef.current = (e: KeyboardEvent) => {
    // Don't handle shortcuts when typing in input fields
    const target = e.target as HTMLElement;
    if (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.contentEditable === 'true' ||
      target.closest('.ql-editor') // Quill editor
    ) {
      return;
    }

    const latestUiState = uiStateActions.get();
    const isCtrlOrCmd = e.ctrlKey || e.metaKey;

    if (isCtrlOrCmd && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      if (modelActions.canUndo()) {
        modelActions.undo();
      }
      if (sceneStoreActions.canUndo()) {
        sceneStoreActions.undo();
      }
      return;
    }

    if (
      isCtrlOrCmd &&
      (e.key.toLowerCase() === 'y' ||
        (e.key.toLowerCase() === 'z' && e.shiftKey))
    ) {
      e.preventDefault();
      if (modelActions.canRedo()) {
        modelActions.redo();
      }
      if (sceneStoreActions.canRedo()) {
        sceneStoreActions.redo();
      }
      return;
    }

    // Escape cancels in-progress connector / rectangle draw / context menu
    if (e.key === 'Escape') {
      if (latestUiState.contextMenu) {
        latestUiState.actions.setContextMenu(null);
      }
      if (
        latestUiState.mode.type === 'CONNECTOR' &&
        latestUiState.mode.id
      ) {
        sceneActions.deleteConnector(latestUiState.mode.id);
        sceneActions.endTransaction();
        latestUiState.actions.setMode({
          type: 'CONNECTOR',
          showCursor: true,
          id: null,
          isClickPending: false
        });
        return;
      }
      if (
        latestUiState.mode.type === 'RECTANGLE.DRAW' &&
        latestUiState.mode.id
      ) {
        sceneActions.deleteRectangle(latestUiState.mode.id);
        sceneActions.endTransaction();
        latestUiState.actions.setMode({
          type: 'RECTANGLE.DRAW',
          showCursor: true,
          id: null
        });
        return;
      }
      if (latestUiState.mode.type !== 'CURSOR') {
        latestUiState.actions.setMode({
          type: 'CURSOR',
          showCursor: true,
          mousedownItem: null
        });
        return;
      }
    }

    // Help dialog shortcut
    if (e.key === 'F1') {
      e.preventDefault();
      latestUiState.actions.setDialog(DialogTypeEnum.HELP);
    }

    // Tool hotkeys
    const hotkeyMapping = HOTKEY_PROFILES[latestUiState.hotkeyProfile];
    const key = e.key.toLowerCase();

    // Quick icon selection for selected node (when ItemControls is an ItemReference with type 'ITEM')
    if (
      key === 'i' &&
      latestUiState.itemControls &&
      'id' in latestUiState.itemControls &&
      latestUiState.itemControls.type === 'ITEM'
    ) {
      e.preventDefault();
      const event = new CustomEvent('quickIconChange');
      window.dispatchEvent(event);
    }

    // Check if key matches any hotkey
    if (hotkeyMapping.select && key === hotkeyMapping.select) {
      e.preventDefault();
      latestUiState.actions.setMode({
        type: 'CURSOR',
        showCursor: true,
        mousedownItem: null
      });
    } else if (hotkeyMapping.pan && key === hotkeyMapping.pan) {
      e.preventDefault();
      latestUiState.actions.setMode({
        type: 'PAN',
        showCursor: false
      });
      latestUiState.actions.setItemControls(null);
    } else if (hotkeyMapping.addItem && key === hotkeyMapping.addItem) {
      e.preventDefault();
      latestUiState.actions.setItemControls({
        type: 'ADD_ITEM'
      });
      latestUiState.actions.setMode({
        type: 'PLACE_ICON',
        showCursor: true,
        id: null
      });
    } else if (hotkeyMapping.rectangle && key === hotkeyMapping.rectangle) {
      e.preventDefault();
      latestUiState.actions.setMode({
        type: 'RECTANGLE.DRAW',
        showCursor: true,
        id: null
      });
    } else if (hotkeyMapping.connector && key === hotkeyMapping.connector) {
      e.preventDefault();
      latestUiState.actions.setMode({
        type: 'CONNECTOR',
        id: null,
        showCursor: true
      });
    } else if (hotkeyMapping.text && key === hotkeyMapping.text) {
      e.preventDefault();
      const textBoxId = generateId();
      sceneActions.createTextBox({
        ...TEXTBOX_DEFAULTS,
        id: textBoxId,
        tile: latestUiState.mouse.position.tile
      });
      latestUiState.actions.setMode({
        type: 'TEXTBOX',
        showCursor: false,
        id: textBoxId
      });
    }
  };

  // Keyboard shortcuts for undo/redo & tool hotkeys (bound once)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      keyDownHandlerRef.current?.(e);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const onMouseEvent = useCallback(
    (e: SlimMouseEvent) => {
      if (!rendererRef.current) return;

      const currentUiState = uiStateActions.get();
      const isRendererInteraction = rendererRef.current === e.target;

      // Always compute and commit nextMouse BEFORE pan handling or mode dispatch
      // so every handler sees the current event's position, delta, and mousedown.
      const nextMouse = getMouse({
        interactiveElement: rendererRef.current,
        zoom: currentUiState.zoom,
        scroll: currentUiState.scroll,
        lastMouse: currentUiState.mouse,
        mouseEvent: e,
        rendererSize
      });

      uiStateActions.setMouse(nextMouse);

      // Check pan handlers (middle/right/modifier clicks) with updated mouse state
      if (e.type === 'mousedown' && handlePanMouseDown(e, isRendererInteraction)) {
        return;
      }
      if (e.type === 'mouseup' && handlePanMouseUp()) {
        return;
      }

      // Read LIVE state from all stores so rapid events (e.g. fast click or drag)
      // never see stale React render closures.
      const latestUiState = uiStateActions.get();
      const liveModel = modelActions.get();
      const liveScene = sceneActions.getLiveScene();

      // Update hovered node highlight in CURSOR and CONNECTOR modes
      if (e.type === 'mousemove') {
        let nextHoveredNodeId: string | null = null;
        if (
          isRendererInteraction &&
          (latestUiState.mode.type === 'CURSOR' ||
            latestUiState.mode.type === 'CONNECTOR')
        ) {
          let excludeNodeId: string | undefined;

          if (
            latestUiState.mode.type === 'CONNECTOR' &&
            latestUiState.mode.id
          ) {
            const activeConnector = getItemById(
              liveScene.currentView.connectors ?? [],
              latestUiState.mode.id
            );
            excludeNodeId = activeConnector?.value.anchors[0]?.ref.item;
          }

          const hoveredNode = getNodeAtPosition({
            tile: nextMouse.position.tile,
            screen: nextMouse.position.screen,
            scene: liveScene,
            rendererRef: rendererRef.current,
            rendererSize,
            zoom: latestUiState.zoom,
            scroll: latestUiState.scroll,
            excludeNodeId,
            snapRadius: 0
          });
          nextHoveredNodeId = hoveredNode?.id ?? null;
        }

        if (nextHoveredNodeId !== latestUiState.hoveredNodeId) {
          uiStateActions.setHoveredNodeId(nextHoveredNodeId);
        }
      }

      const mode = modes[latestUiState.mode.type];
      if (!mode) return;

      const modeFunction = getModeFunction(mode, e);
      if (!modeFunction) return;

      const baseState: State = {
        model: liveModel as any,
        scene: liveScene,
        uiState: latestUiState,
        rendererRef: rendererRef.current,
        rendererSize,
        isRendererInteraction
      };

      if (reducerTypeRef.current !== latestUiState.mode.type) {
        const prevReducer = reducerTypeRef.current
          ? modes[reducerTypeRef.current]
          : null;

        if (prevReducer && prevReducer.exit) {
          prevReducer.exit(baseState);
        }

        if (mode.entry) {
          mode.entry(baseState);
        }
      }

      modeFunction(baseState);
      reducerTypeRef.current = latestUiState.mode.type;
    },
    [
      uiStateActions,
      modelActions,
      sceneActions,
      rendererSize,
      handlePanMouseDown,
      handlePanMouseUp
    ]
  );

  const onContextMenu = useCallback(
    (e: SlimMouseEvent) => {
      if (!rendererRef.current || rendererRef.current !== e.target) return;

      e.preventDefault();

      const currentUiState = uiStateActions.get();

      // Don't show context menu if right-click pan is enabled
      if (currentUiState.panSettings.rightClickPan) {
        return;
      }

      // Right-click cancels an in-progress connector
      if (
        currentUiState.mode.type === 'CONNECTOR' &&
        currentUiState.mode.id
      ) {
        sceneActions.deleteConnector(currentUiState.mode.id);
        sceneActions.endTransaction();
        uiStateActions.setMode({
          type: 'CONNECTOR',
          showCursor: true,
          id: null,
          isClickPending: false
        });
        return;
      }

      const nextMouse = getMouse({
        interactiveElement: rendererRef.current,
        zoom: currentUiState.zoom,
        scroll: currentUiState.scroll,
        lastMouse: currentUiState.mouse,
        mouseEvent: e,
        rendererSize
      });
      uiStateActions.setMouse(nextMouse);

      const liveScene = sceneActions.getLiveScene();
      const itemAtTile = getItemAtPosition({
        tile: nextMouse.position.tile,
        screen: nextMouse.position.screen,
        scene: liveScene,
        rendererRef: rendererRef.current,
        rendererSize,
        zoom: currentUiState.zoom,
        scroll: currentUiState.scroll
      });

      if (itemAtTile) {
        uiStateActions.setContextMenu({
          type: 'ITEM',
          item: itemAtTile,
          tile: nextMouse.position.tile
        });
      } else {
        uiStateActions.setContextMenu({
          type: 'EMPTY',
          tile: nextMouse.position.tile
        });
      }
    },
    [sceneActions, uiStateActions, rendererSize]
  );

  const onMouseEventRef = useRef(onMouseEvent);
  onMouseEventRef.current = onMouseEvent;

  const onContextMenuRef = useRef(onContextMenu);
  onContextMenuRef.current = onContextMenu;

  useEffect(() => {
    if (isInteractionsDisabled) return;

    const el = window;

    const handleMouse = (e: MouseEvent) => {
      onMouseEventRef.current(e);
    };

    const handleContextMenu = (e: MouseEvent) => {
      onContextMenuRef.current(e);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (!e.touches[0]) return;
      onMouseEventRef.current({
        ...e,
        clientX: Math.floor(e.touches[0].clientX),
        clientY: Math.floor(e.touches[0].clientY),
        type: 'mousedown',
        button: 0
      });
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!e.touches[0]) return;
      onMouseEventRef.current({
        ...e,
        clientX: Math.floor(e.touches[0].clientX),
        clientY: Math.floor(e.touches[0].clientY),
        type: 'mousemove',
        button: 0
      });
    };

    const onTouchEnd = (e: TouchEvent) => {
      onMouseEventRef.current({
        ...e,
        clientX: 0,
        clientY: 0,
        type: 'mouseup',
        button: 0
      });
    };

    const onScroll = (e: WheelEvent) => {
      if (e.deltaY > 0) {
        uiStateActions.decrementZoom();
      } else {
        uiStateActions.incrementZoom();
      }
    };

    el.addEventListener('mousemove', handleMouse);
    el.addEventListener('mousedown', handleMouse);
    el.addEventListener('mouseup', handleMouse);
    el.addEventListener('contextmenu', handleContextMenu);
    el.addEventListener('touchstart', onTouchStart);
    el.addEventListener('touchmove', onTouchMove);
    el.addEventListener('touchend', onTouchEnd);
    rendererEl?.addEventListener('wheel', onScroll);

    return () => {
      el.removeEventListener('mousemove', handleMouse);
      el.removeEventListener('mousedown', handleMouse);
      el.removeEventListener('mouseup', handleMouse);
      el.removeEventListener('contextmenu', handleContextMenu);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      rendererEl?.removeEventListener('wheel', onScroll);
    };
  }, [editorMode, isInteractionsDisabled, uiStateActions, rendererEl]);

  const setInteractionsElement = useCallback((element: HTMLElement) => {
    rendererRef.current = element;
  }, []);

  return {
    setInteractionsElement
  };
};

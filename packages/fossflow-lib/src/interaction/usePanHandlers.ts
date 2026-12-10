import { useCallback, useEffect, useRef } from 'react';
import { useUiStateStore } from 'src/stores/uiStateStore';
import { CoordsUtils, setWindowCursor } from 'src/utils';
import { Mode, SlimMouseEvent } from 'src/types';

export const usePanHandlers = () => {
  const uiStateActions = useUiStateStore((state) => state.actions);
  const isPanningRef = useRef(false);
  const panMethodRef = useRef<string | null>(null);
  const previousModeRef = useRef<Mode | null>(null);

  // Helper to start temporary panning (middle/right/modifier click)
  const startPan = useCallback(
    (method: string) => {
      const currentUiState = uiStateActions.get();
      if (currentUiState.mode.type !== 'PAN') {
        previousModeRef.current = currentUiState.mode;
        isPanningRef.current = true;
        panMethodRef.current = method;
        uiStateActions.setMode({
          type: 'PAN',
          showCursor: false,
          previousMode: currentUiState.mode
        });
        setWindowCursor('grabbing');
      }
    },
    [uiStateActions]
  );

  // Helper to end temporary panning and restore previous mode
  const endPan = useCallback(() => {
    if (isPanningRef.current) {
      isPanningRef.current = false;
      panMethodRef.current = null;
      const prevMode = previousModeRef.current;
      previousModeRef.current = null;

      setWindowCursor('default');

      if (prevMode) {
        uiStateActions.setMode(
          prevMode.type === 'CURSOR'
            ? { ...prevMode, mousedownItem: null }
            : prevMode
        );
      } else {
        uiStateActions.setMode({
          type: 'CURSOR',
          showCursor: true,
          mousedownItem: null
        });
      }
    }
  }, [uiStateActions]);

  // Enhanced mouse down handler (runs after mouse state is updated)
  const handleMouseDown = useCallback(
    (e: SlimMouseEvent, isRendererInteraction: boolean): boolean => {
      if (!isRendererInteraction) return false;

      const currentUiState = uiStateActions.get();
      const { panSettings } = currentUiState;

      // Middle click pan (button 1)
      if (e.button === 1 && panSettings.middleClickPan) {
        e.preventDefault();
        startPan('middle');
        return true;
      }

      // Right click pan (button 2)
      if (e.button === 2 && panSettings.rightClickPan) {
        e.preventDefault();
        startPan('right');
        return true;
      }

      // Left button (0) with modifier keys
      // Note: emptyAreaClickPan is intentionally handled in Cursor.mousemove
      // only when dragging empty space in CURSOR mode so it never hijacks
      // other tools (RECTANGLE.DRAW, CONNECTOR, PLACE_ICON, etc.) or simple deselection clicks.
      if (e.button === 0) {
        // Ctrl + click pan
        if (panSettings.ctrlClickPan && e.ctrlKey) {
          e.preventDefault();
          startPan('ctrl');
          return true;
        }

        // Alt + click pan
        if (panSettings.altClickPan && e.altKey) {
          e.preventDefault();
          startPan('alt');
          return true;
        }
      }

      return false;
    },
    [uiStateActions, startPan]
  );

  // Enhanced mouse up handler
  const handleMouseUp = useCallback((): boolean => {
    if (isPanningRef.current) {
      endPan();
      return true;
    }
    return false;
  }, [endPan]);

  // Keyboard pan handler (bound once; reads latest state via uiStateActions.get())
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't handle if typing in input fields
      const target = e.target as HTMLElement;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.contentEditable === 'true' ||
        target.closest('.ql-editor')
      ) {
        return;
      }

      const currentUiState = uiStateActions.get();
      const { panSettings, scroll } = currentUiState;
      const speed = panSettings.keyboardPanSpeed;
      let dx = 0;
      let dy = 0;

      // Arrow keys
      if (panSettings.arrowKeysPan) {
        if (e.key === 'ArrowUp') {
          dy = speed;
          e.preventDefault();
        } else if (e.key === 'ArrowDown') {
          dy = -speed;
          e.preventDefault();
        } else if (e.key === 'ArrowLeft') {
          dx = speed;
          e.preventDefault();
        } else if (e.key === 'ArrowRight') {
          dx = -speed;
          e.preventDefault();
        }
      }

      // WASD keys
      if (panSettings.wasdPan) {
        const key = e.key.toLowerCase();
        if (key === 'w') {
          dy = speed;
          e.preventDefault();
        } else if (key === 's') {
          dy = -speed;
          e.preventDefault();
        } else if (key === 'a') {
          dx = speed;
          e.preventDefault();
        } else if (key === 'd') {
          dx = -speed;
          e.preventDefault();
        }
      }

      // IJKL keys
      if (panSettings.ijklPan) {
        const key = e.key.toLowerCase();
        if (key === 'i') {
          dy = speed;
          e.preventDefault();
        } else if (key === 'k') {
          dy = -speed;
          e.preventDefault();
        } else if (key === 'j') {
          dx = speed;
          e.preventDefault();
        } else if (key === 'l') {
          dx = -speed;
          e.preventDefault();
        }
      }

      // Apply pan if any movement
      if (dx !== 0 || dy !== 0) {
        const newPosition = CoordsUtils.add(scroll.position, { x: dx, y: dy });
        uiStateActions.setScroll({
          position: newPosition,
          offset: scroll.offset
        });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [uiStateActions]);

  return {
    handleMouseDown,
    handleMouseUp,
    isPanning: isPanningRef.current
  };
};
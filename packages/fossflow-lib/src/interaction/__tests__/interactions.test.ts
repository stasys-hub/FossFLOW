import { PROJECTED_TILE_SIZE } from 'src/config';
import { DEFAULT_PAN_SETTINGS } from 'src/config/panSettings';
import { Connector } from 'src/interaction/modes/Connector';
import { Cursor } from 'src/interaction/modes/Cursor';
import { Pan } from 'src/interaction/modes/Pan';
import { TransformRectangle } from 'src/interaction/modes/Rectangle/TransformRectangle';
import type { Coords, Mode, State } from 'src/types';
import {
  CoordsUtils,
  convertBoundsToNamedAnchors,
  getBoundingBox,
  getNodeAtPosition,
  getTilePosition
} from 'src/utils';
import { vi } from 'vitest';

const createMockState = (overrides?: {
  mode?: Mode;
  tile?: Coords;
  screen?: Coords;
  mousedown?: { screen: Coords; tile: Coords } | null;
  delta?: { screen: Coords; tile: Coords } | null;
  items?: Array<{ id: string; tile: Coords }>;
  rectangles?: Array<{ id: string; from: Coords; to: Coords; color?: string }>;
  connectors?: Array<any>;
  panSettings?: typeof DEFAULT_PAN_SETTINGS;
  isRendererInteraction?: boolean;
}) => {
  let currentMode: Mode = overrides?.mode ?? {
    type: 'CURSOR',
    showCursor: true,
    mousedownItem: null
  };
  let currentContextMenu: any = null;
  let currentItemControls: any = null;
  let currentScroll = { position: { x: 0, y: 0 }, offset: { x: 0, y: 0 } };
  let hoveredNodeId: string | null = null;

  const rectangles = (overrides?.rectangles ?? []).map((r) => ({ ...r }));
  const connectors = (overrides?.connectors ?? []).map((c) => ({ ...c }));

  const actions = {
    get: () => uiState,
    setMode: vi.fn((m: Mode) => {
      currentMode = m;
      uiState.mode = m;
    }),
    setContextMenu: vi.fn((cm: any) => {
      currentContextMenu = cm;
      uiState.contextMenu = cm;
    }),
    setItemControls: vi.fn((ic: any) => {
      currentItemControls = ic;
      uiState.itemControls = ic;
    }),
    setScroll: vi.fn((s: any) => {
      currentScroll = s;
      uiState.scroll = s;
    }),
    setHoveredNodeId: vi.fn((id: string | null) => {
      hoveredNodeId = id;
      uiState.hoveredNodeId = id;
    })
  };

  const uiState: any = {
    mode: currentMode,
    contextMenu: currentContextMenu,
    itemControls: currentItemControls,
    scroll: currentScroll,
    zoom: 1,
    hoveredNodeId,
    panSettings: overrides?.panSettings ?? DEFAULT_PAN_SETTINGS,
    mouse: {
      position: {
        tile: overrides?.tile ?? { x: 0, y: 0 },
        screen: overrides?.screen ?? { x: 500, y: 500 }
      },
      mousedown: overrides?.mousedown ?? null,
      delta: overrides?.delta ?? {
        tile: { x: 1, y: 0 },
        screen: { x: 20, y: 0 }
      }
    },
    actions
  };

  const scene: any = {
    items: overrides?.items ?? [],
    rectangles,
    connectors,
    textBoxes: [],
    colors: [{ id: 'color1', value: '#000000' }],
    currentView: {
      id: 'view1',
      name: 'Main',
      items: overrides?.items ?? [],
      rectangles,
      connectors
    },
    beginTransaction: vi.fn(),
    endTransaction: vi.fn(),
    updateRectangle: vi.fn((id: string, updates: any) => {
      const rect = rectangles.find((r) => r.id === id);
      if (rect) Object.assign(rect, updates);
    }),
    createConnector: vi.fn((c: any) => {
      connectors.push({
        ...c,
        path: { tiles: [], rectangle: { from: { x: 0, y: 0 }, to: { x: 0, y: 0 } } }
      });
    }),
    updateConnector: vi.fn((id: string, updates: any) => {
      const idx = connectors.findIndex((c) => c.id === id);
      if (idx !== -1) {
        connectors[idx] = { ...connectors[idx], ...updates };
      }
    }),
    deleteConnector: vi.fn((id: string) => {
      const idx = connectors.findIndex((c) => c.id === id);
      if (idx !== -1) connectors.splice(idx, 1);
    })
  };

  const rendererRef = document.createElement('div');
  const state: State = {
    model: {} as any,
    scene,
    uiState,
    rendererRef,
    rendererSize: { width: 1000, height: 1000 },
    isRendererInteraction: overrides?.isRendererInteraction ?? true
  };

  return { state, uiState, scene, actions, rectangles, connectors };
};

describe('UI interaction bugfixes', () => {
  describe('3D icon hit-testing (getNodeAtPosition)', () => {
    test('hits a node when clicking its 3D icon graphic above the base tile', () => {
      const nodeTile = { x: 2, y: 2 };
      const { state } = createMockState({
        items: [{ id: 'nodeA', tile: nodeTile }]
      });

      const base = getTilePosition({ tile: nodeTile, origin: 'BOTTOM' });
      // Click 50px straight above the node's base (visually inside its 3D icon,
      // even though the underlying grid tile is different!)
      const clickScreen = {
        x: state.rendererSize.width * 0.5 + base.x,
        y: state.rendererSize.height * 0.5 + base.y - 50
      };

      const hit = getNodeAtPosition({
        tile: { x: 3, y: 3 }, // underlying tile above nodeTile
        screen: clickScreen,
        scene: state.scene,
        rendererRef: state.rendererRef,
        rendererSize: state.rendererSize,
        zoom: 1,
        scroll: state.uiState.scroll
      });

      expect(hit).toEqual({ type: 'ITEM', id: 'nodeA' });
    });

    test('respects front-to-back z-order when two icons overlap visually', () => {
      // Lower (x + y) has higher order (-x - y) and renders in front
      const frontTile = { x: 0, y: 0 };
      const backTile = { x: 1, y: 1 };
      const { state } = createMockState({
        items: [
          { id: 'backNode', tile: backTile },
          { id: 'frontNode', tile: frontTile }
        ]
      });

      const frontBase = getTilePosition({ tile: frontTile, origin: 'BOTTOM' });
      // Near the top of frontNode's icon, which overlaps backNode's bottom
      const overlapScreen = {
        x: state.rendererSize.width * 0.5 + frontBase.x,
        y: state.rendererSize.height * 0.5 + frontBase.y - PROJECTED_TILE_SIZE.height * 0.9
      };

      const hit = getNodeAtPosition({
        tile: backTile,
        screen: overlapScreen,
        scene: state.scene,
        rendererRef: state.rendererRef,
        rendererSize: state.rendererSize,
        zoom: 1,
        scroll: state.uiState.scroll
      });

      expect(hit).toEqual({ type: 'ITEM', id: 'frontNode' });
    });

    test('snaps to nearest node within snapRadius when configured', () => {
      const { state } = createMockState({
        items: [
          { id: 'source', tile: { x: 0, y: 0 } },
          { id: 'target', tile: { x: 5, y: 5 } }
        ]
      });

      const hit = getNodeAtPosition({
        tile: { x: 6, y: 5 }, // 1 tile away from target
        scene: state.scene,
        excludeNodeId: 'source',
        snapRadius: 1
      });

      expect(hit).toEqual({ type: 'ITEM', id: 'target' });
    });
  });

  describe('Rectangle resizing with fixedCorner (Bug 5)', () => {
    test('resizes smoothly even when dragging a corner past the opposite side', () => {
      const initialFrom = { x: 4, y: 4 };
      const initialTo = { x: 1, y: 1 };
      const corners = getBoundingBox([initialFrom, initialTo]);
      const named = convertBoundsToNamedAnchors(corners);

      // Dragging BOTTOM_LEFT -> fixed corner is TOP_RIGHT
      const fixedCorner = named.TOP_RIGHT;

      const { state, rectangles } = createMockState({
        mode: {
          type: 'RECTANGLE.TRANSFORM',
          id: 'rect1',
          selectedAnchor: 'BOTTOM_LEFT',
          fixedCorner,
          showCursor: true
        },
        rectangles: [{ id: 'rect1', from: initialFrom, to: initialTo }],
        tile: { x: 7, y: 7 }, // dragged way past fixedCorner!
        delta: { tile: { x: 1, y: 1 }, screen: { x: 10, y: 10 } }
      });

      TransformRectangle.mousemove!(state);

      // Bounding box should strictly span fixedCorner <-> (7, 7) with no flip/jump
      const expectedBounds = getBoundingBox([fixedCorner, { x: 7, y: 7 }]);
      const expectedNamed = convertBoundsToNamedAnchors(expectedBounds);
      expect(rectangles[0].from).toEqual(expectedNamed.TOP_RIGHT);
      expect(rectangles[0].to).toEqual(expectedNamed.BOTTOM_LEFT);

      // Continuing to drag further keeps fixedCorner anchored at the exact same tile
      state.uiState.mouse.position.tile = { x: -2, y: 6 };
      TransformRectangle.mousemove!(state);

      const expectedBounds2 = getBoundingBox([fixedCorner, { x: -2, y: 6 }]);
      const expectedNamed2 = convertBoundsToNamedAnchors(expectedBounds2);
      expect(rectangles[0].from).toEqual(expectedNamed2.TOP_RIGHT);
      expect(rectangles[0].to).toEqual(expectedNamed2.BOTTOM_LEFT);
    });
  });

  describe('Cursor & Pan coordination (Bugs 2 & 4)', () => {
    test('left-clicking empty space clears selection without opening context menu', () => {
      const { state, actions } = createMockState({
        tile: { x: 10, y: 10 }
      });

      Cursor.mousedown!(state);

      expect(actions.setItemControls).toHaveBeenCalledWith(null);
      expect(actions.setContextMenu).toHaveBeenCalledWith(null);
    });

    test('dragging empty space in CURSOR enters temporary PAN and mouseup restores CURSOR', () => {
      const { state, uiState, actions } = createMockState({
        tile: { x: 10, y: 10 },
        screen: { x: 520, y: 500 },
        mousedown: { tile: { x: 10, y: 10 }, screen: { x: 500, y: 500 } },
        delta: { tile: { x: 0, y: 0 }, screen: { x: 20, y: 0 } }
      });

      Cursor.mousemove!(state);

      expect(uiState.mode.type).toBe('PAN');
      expect((uiState.mode as any).previousMode?.type).toBe('CURSOR');

      Pan.mouseup!(state);

      expect(actions.setMode).toHaveBeenLastCalledWith({
        type: 'CURSOR',
        showCursor: true,
        mousedownItem: null
      });
    });

    test('dragging empty space does NOT pan when emptyAreaClickPan is disabled', () => {
      const { state, uiState } = createMockState({
        tile: { x: 10, y: 10 },
        screen: { x: 520, y: 500 },
        mousedown: { tile: { x: 10, y: 10 }, screen: { x: 500, y: 500 } },
        panSettings: { ...DEFAULT_PAN_SETTINGS, emptyAreaClickPan: false }
      });

      Cursor.mousemove!(state);

      expect(uiState.mode.type).toBe('CURSOR');
    });

    test('explicit PAN mode (without previousMode) stays in PAN after mouseup', () => {
      const { state, uiState } = createMockState({
        mode: { type: 'PAN', showCursor: false }
      });

      Pan.mouseup!(state);

      expect(uiState.mode.type).toBe('PAN');
    });
  });

  describe('Connector creation UX (Bug 4)', () => {
    test('supports drag-from-source-to-target via target 3D icon hitbox', () => {
      const { state, uiState, connectors } = createMockState({
        mode: { type: 'CONNECTOR', showCursor: true, id: null },
        items: [
          { id: 'nodeA', tile: { x: 0, y: 0 } },
          { id: 'nodeB', tile: { x: 5, y: 5 } }
        ],
        tile: { x: 0, y: 0 }
      });

      // Mousedown on nodeA
      Connector.mousedown!(state);
      expect(connectors).toHaveLength(1);
      expect(uiState.mode.type).toBe('CONNECTOR');
      expect((uiState.mode as any).id).toBe(connectors[0].id);

      // Drag onto nodeB's 3D icon graphic (above nodeB's base tile)
      const nodeBBase = getTilePosition({ tile: { x: 5, y: 5 }, origin: 'BOTTOM' });
      uiState.mouse.position.tile = { x: 6, y: 6 };
      uiState.mouse.position.screen = {
        x: state.rendererSize.width * 0.5 + nodeBBase.x,
        y: state.rendererSize.height * 0.5 + nodeBBase.y - 40
      };
      Connector.mousemove!(state);
      expect(connectors[0].anchors[1].ref).toEqual({ item: 'nodeB' });

      // Release -> finalizes connector and resets mode id to null
      Connector.mouseup!(state);
      expect(connectors).toHaveLength(1);
      expect(connectors[0].anchors[0].ref).toEqual({ item: 'nodeA' });
      expect(connectors[0].anchors[1].ref).toEqual({ item: 'nodeB' });
      expect((uiState.mode as any).id).toBeNull();
    });

    test('exact base tile click is not stolen by a nearby node behind or beside it', () => {
      const serverTile = { x: 2, y: 2 };
      const customIconTile = { x: 3, y: 2 };
      const { state } = createMockState({
        items: [
          { id: 'server', tile: serverTile },
          { id: 'customIcon', tile: customIconTile }
        ]
      });

      const serverBase = getTilePosition({ tile: serverTile, origin: 'CENTER' });
      const hit = getNodeAtPosition({
        tile: serverTile,
        screen: {
          x: state.rendererSize.width * 0.5 + serverBase.x,
          y: state.rendererSize.height * 0.5 + serverBase.y
        },
        scene: state.scene,
        rendererRef: state.rendererRef,
        rendererSize: state.rendererSize,
        zoom: 1,
        scroll: state.uiState.scroll
      });

      expect(hit).toEqual({ type: 'ITEM', id: 'server' });
    });

    test('supports click-source then click-target workflow', () => {
      const { state, uiState, connectors } = createMockState({
        mode: { type: 'CONNECTOR', showCursor: true, id: null },
        items: [
          { id: 'nodeA', tile: { x: 0, y: 0 } },
          { id: 'nodeB', tile: { x: 5, y: 5 } }
        ],
        tile: { x: 0, y: 0 },
        screen: { x: 0, y: 0 }
      });

      // Click & release on nodeA
      Connector.mousedown!(state);
      Connector.mouseup!(state);

      // Connector remains active & pending instead of being deleted!
      expect(connectors).toHaveLength(1);
      expect((uiState.mode as any).isClickPending).toBe(true);
      expect((uiState.mode as any).id).toBe(connectors[0].id);

      // Move to nodeB and click to finalize
      uiState.mouse.position.tile = { x: 5, y: 5 };
      Connector.mousemove!(state);
      Connector.mousedown!(state);

      expect(connectors).toHaveLength(1);
      expect(connectors[0].anchors[0].ref).toEqual({ item: 'nodeA' });
      expect(connectors[0].anchors[1].ref).toEqual({ item: 'nodeB' });
      expect((uiState.mode as any).id).toBeNull();
      expect((uiState.mode as any).isClickPending).toBe(false);
    });

    test('clicking empty space in click-to-connect cancels pending connector', () => {
      const { state, uiState, connectors } = createMockState({
        mode: { type: 'CONNECTOR', showCursor: true, id: null },
        items: [
          { id: 'nodeA', tile: { x: 0, y: 0 } },
          { id: 'nodeB', tile: { x: 5, y: 5 } }
        ],
        tile: { x: 0, y: 0 },
        screen: { x: 0, y: 0 }
      });

      Connector.mousedown!(state);
      Connector.mouseup!(state);
      expect(connectors).toHaveLength(1);

      // Click empty space far from any node
      uiState.mouse.position.tile = { x: 20, y: 20 };
      Connector.mousedown!(state);

      expect(connectors).toHaveLength(0);
      expect((uiState.mode as any).id).toBeNull();
    });
  });
});

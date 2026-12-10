import { createEmptyDiagram, type DiagramDocument } from '@fossflow/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { useEditorStore } from '@/store/editorStore';

const resetStore = (doc?: DiagramDocument) => {
  const base = doc ?? createEmptyDiagram('Test Diagram', 'test-diagram');
  useEditorStore.setState({
    clipboard: null,
    hoveredNodeId: null,
    tool: 'select',
    activeIconId: 'core:server',
    viewport: { panX: 0, panY: 0, zoom: 1 },
    syncMode: 'local',
    serverAvailable: false,
    savedDiagrams: [],
    lastError: null
  });
  useEditorStore.getState().setDocument(base, {
    id: base.id ?? 'test-diagram',
    revision: 1,
    updatedAt: '2026-12-10T00:00:00.000Z',
    markClean: true
  });
};

describe('useEditorStore', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetStore();
  });

  describe('command execution, transactions, and undo/redo', () => {
    it('executes commands, tracks dirty/validation state, and supports undo/redo', () => {
      const store = useEditorStore.getState();
      store.executeCommand({
        type: 'upsertNode',
        id: 'api',
        name: 'API Server',
        icon: 'core:server',
        tile: { x: 1, y: 2 }
      });

      let state = useEditorStore.getState();
      expect(state.dirty).toBe(true);
      expect(state.past).toHaveLength(1);
      expect(state.future).toHaveLength(0);
      expect(state.document.items).toHaveLength(1);
      expect(state.validationIssues).toEqual([]);

      state.undo();
      state = useEditorStore.getState();
      expect(state.document.items).toHaveLength(0);
      expect(state.past).toHaveLength(0);
      expect(state.future).toHaveLength(1);

      state.redo();
      state = useEditorStore.getState();
      expect(state.document.items).toHaveLength(1);
      expect(state.document.views[0]?.items[0]?.tile).toEqual({ x: 1, y: 2 });
      expect(state.past).toHaveLength(1);
      expect(state.future).toHaveLength(0);
    });

    it('collapses continuous drag moves inside a transaction into a single undo step', () => {
      const store = useEditorStore.getState();
      store.executeCommand({
        type: 'upsertNode',
        id: 'db',
        name: 'Database',
        icon: 'core:database',
        tile: { x: 0, y: 0 }
      });
      expect(useEditorStore.getState().past).toHaveLength(1);

      store.beginTransaction();
      store.executeCommand({ type: 'moveNodes', moves: [{ id: 'db', tile: { x: 1, y: 0 } }] });
      store.executeCommand({ type: 'moveNodes', moves: [{ id: 'db', tile: { x: 2, y: 1 } }] });
      store.executeCommand({ type: 'moveNodes', moves: [{ id: 'db', tile: { x: 4, y: 3 } }] });

      // While transaction is open, no intermediate undo entries are pushed.
      expect(useEditorStore.getState().past).toHaveLength(1);
      expect(useEditorStore.getState().document.views[0]?.items[0]?.tile).toEqual({ x: 4, y: 3 });

      store.commitTransaction();
      expect(useEditorStore.getState().past).toHaveLength(2);

      // Single undo restores the pre-drag coordinate directly.
      useEditorStore.getState().undo();
      expect(useEditorStore.getState().document.views[0]?.items[0]?.tile).toEqual({ x: 0, y: 0 });
      expect(useEditorStore.getState().past).toHaveLength(1);
    });

    it('skips pushing an undo snapshot when a committed transaction made no changes', () => {
      const store = useEditorStore.getState();
      store.beginTransaction();
      store.commitTransaction();
      expect(useEditorStore.getState().past).toHaveLength(0);
    });

    it('caps undo history at 100 entries', () => {
      const store = useEditorStore.getState();
      for (let i = 0; i < 105; i += 1) {
        store.executeCommand({
          type: 'upsertNode',
          id: `node-${i}`,
          name: `Node ${i}`,
          tile: { x: i, y: 0 }
        });
      }
      expect(useEditorStore.getState().past).toHaveLength(100);
    });
  });

  describe('selection, clipboard, duplication, and nudging', () => {
    beforeEach(() => {
      const store = useEditorStore.getState();
      store.executeCommands([
        {
          type: 'upsertZone',
          id: 'zone-1',
          from: { x: 0, y: 0 },
          to: { x: 5, y: 4 },
          color: 'blue',
          label: 'VPC'
        },
        {
          type: 'upsertNode',
          id: 'gw',
          name: 'Gateway',
          icon: 'core:gateway',
          tile: { x: 1, y: 2 }
        },
        {
          type: 'upsertNode',
          id: 'svc',
          name: 'Service',
          icon: 'core:server',
          tile: { x: 3, y: 2 }
        },
        {
          type: 'upsertNode',
          id: 'db',
          name: 'Database',
          icon: 'core:database',
          tile: { x: 5, y: 2 }
        },
        {
          type: 'connectNodes',
          id: 'c-gw-svc',
          sourceItemId: 'gw',
          targetItemId: 'svc',
          description: 'HTTP'
        },
        {
          type: 'connectNodes',
          id: 'c-svc-db',
          sourceItemId: 'svc',
          targetItemId: 'db',
          description: 'SQL'
        },
        {
          type: 'upsertTextBox',
          id: 'note-1',
          tile: { x: 2, y: 4 },
          content: 'Cluster Note'
        }
      ]);
      // Clear undo stack so tests inspect editing operations cleanly.
      useEditorStore.setState({ past: [], future: [] });
    });

    it('supports toggleNodeSelection, selectAll, clearSelection, and deleteSelection', () => {
      const store = useEditorStore.getState();
      store.toggleNodeSelection('gw');
      store.toggleNodeSelection('svc');
      expect(useEditorStore.getState().selection.nodeIds).toEqual(['gw', 'svc']);

      store.toggleNodeSelection('gw');
      expect(useEditorStore.getState().selection.nodeIds).toEqual(['svc']);

      store.selectAll();
      const sel = useEditorStore.getState().selection;
      expect(sel.nodeIds).toEqual(['gw', 'svc', 'db']);
      expect(sel.zoneIds).toEqual(['zone-1']);
      expect(sel.connectorIds).toEqual(['c-gw-svc', 'c-svc-db']);
      expect(sel.textBoxIds).toEqual(['note-1']);

      store.clearSelection();
      expect(useEditorStore.getState().selection).toEqual({
        nodeIds: [],
        zoneIds: [],
        connectorIds: [],
        textBoxIds: []
      });

      store.setSelection({ nodeIds: ['db'], textBoxIds: ['note-1'] });
      store.deleteSelection();

      const view = useEditorStore.getState().document.views[0];
      expect(view?.items.map((i) => i.id)).toEqual(['gw', 'svc']);
      expect(view?.textBoxes).toHaveLength(0);
      // Connector attached to deleted node 'db' is cascade-removed.
      expect(view?.connectors.map((c) => c.id)).toEqual(['c-gw-svc']);
      expect(useEditorStore.getState().selection.nodeIds).toEqual([]);
    });

    it('copies and pastes selection with unique remapped IDs, +2/+2 tile offset, and internal connectors only', () => {
      const store = useEditorStore.getState();
      // Select gw and svc (c-gw-svc has both endpoints selected; c-svc-db does not).
      store.setSelection({
        nodeIds: ['gw', 'svc'],
        zoneIds: ['zone-1'],
        textBoxIds: ['note-1']
      });
      store.copySelection();
      store.pasteClipboard();

      const state = useEditorStore.getState();
      const view = state.document.views[0];
      expect(view?.items).toHaveLength(5);
      expect(view?.zones).toHaveLength(2);
      expect(view?.textBoxes).toHaveLength(2);
      expect(view?.connectors).toHaveLength(3);

      // Selection now points to the newly pasted elements.
      expect(state.selection.nodeIds).toHaveLength(2);
      expect(state.selection.nodeIds[0]).not.toBe('gw');
      expect(state.selection.nodeIds[1]).not.toBe('svc');
      expect(state.selection.connectorIds).toHaveLength(1);

      const pastedNodes = state.selection.nodeIds.map((id) =>
        view?.items.find((vi) => vi.id === id)
      );
      expect(pastedNodes[0]?.tile).toEqual({ x: 3, y: 4 });
      expect(pastedNodes[1]?.tile).toEqual({ x: 5, y: 4 });

      const pastedZone = view?.zones.find((z) => z.id === state.selection.zoneIds[0]);
      expect(pastedZone?.from).toEqual({ x: 2, y: 2 });
      expect(pastedZone?.to).toEqual({ x: 7, y: 6 });

      const pastedTextBox = view?.textBoxes.find((tb) => tb.id === state.selection.textBoxIds[0]);
      expect(pastedTextBox?.tile).toEqual({ x: 4, y: 6 });

      const pastedConn = view?.connectors.find((c) => c.id === state.selection.connectorIds[0]);
      expect(pastedConn?.anchors[0]?.ref.item).toBe(state.selection.nodeIds[0]);
      expect(pastedConn?.anchors[1]?.ref.item).toBe(state.selection.nodeIds[1]);
    });

    it('duplicates selection in a single undoable step', () => {
      const store = useEditorStore.getState();
      store.setSelection({ nodeIds: ['gw'] });
      store.duplicateSelection();

      expect(useEditorStore.getState().document.views[0]?.items).toHaveLength(4);
      expect(useEditorStore.getState().past).toHaveLength(1);

      useEditorStore.getState().undo();
      expect(useEditorStore.getState().document.views[0]?.items).toHaveLength(3);
    });

    it('nudges selected nodes, zones, and textBoxes atomically in one undo step', () => {
      const store = useEditorStore.getState();
      store.setSelection({
        nodeIds: ['gw'],
        zoneIds: ['zone-1'],
        textBoxIds: ['note-1']
      });
      store.nudgeSelection(1, -1);

      const view = useEditorStore.getState().document.views[0];
      expect(view?.items.find((i) => i.id === 'gw')?.tile).toEqual({ x: 2, y: 1 });
      expect(view?.zones.find((z) => z.id === 'zone-1')?.from).toEqual({ x: 1, y: -1 });
      expect(view?.zones.find((z) => z.id === 'zone-1')?.to).toEqual({ x: 6, y: 3 });
      expect(view?.textBoxes.find((tb) => tb.id === 'note-1')?.tile).toEqual({ x: 3, y: 3 });
      expect(useEditorStore.getState().past).toHaveLength(1);

      useEditorStore.getState().undo();
      const restored = useEditorStore.getState().document.views[0];
      expect(restored?.items.find((i) => i.id === 'gw')?.tile).toEqual({ x: 1, y: 2 });
      expect(restored?.zones.find((z) => z.id === 'zone-1')?.from).toEqual({ x: 0, y: 0 });
    });
  });

  describe('viewport zoom-to-cursor and zoomToFit', () => {
    it('preserves the exact world coordinate under the pointer during zoomAtScreenPoint', () => {
      const canvasWidth = 1200;
      const canvasHeight = 800;
      const pointerX = 910;
      const pointerY = 235;

      useEditorStore.getState().setViewport({ panX: 45, panY: -30, zoom: 1.2 });

      const before = useEditorStore.getState().viewport;
      const worldXBefore = (pointerX - canvasWidth / 2 - before.panX) / before.zoom;
      const worldYBefore = (pointerY - canvasHeight / 2 - before.panY) / before.zoom;

      useEditorStore
        .getState()
        .zoomAtScreenPoint(2.1, pointerX, pointerY, canvasWidth, canvasHeight);

      const after = useEditorStore.getState().viewport;
      const worldXAfter = (pointerX - canvasWidth / 2 - after.panX) / after.zoom;
      const worldYAfter = (pointerY - canvasHeight / 2 - after.panY) / after.zoom;

      expect(after.zoom).toBe(2.1);
      expect(worldXAfter).toBeCloseTo(worldXBefore, 8);
      expect(worldYAfter).toBeCloseTo(worldYBefore, 8);
    });

    it('clamps zoom to [0.25, 3.0]', () => {
      const store = useEditorStore.getState();
      store.zoomAtScreenPoint(10, 400, 300, 800, 600);
      expect(useEditorStore.getState().viewport.zoom).toBe(3.0);

      store.zoomAtScreenPoint(0.05, 400, 300, 800, 600);
      expect(useEditorStore.getState().viewport.zoom).toBe(0.25);
    });

    it('resets viewport on empty diagram and centers/scales populated diagrams on zoomToFit', () => {
      const store = useEditorStore.getState();
      store.setViewport({ panX: 120, panY: -80, zoom: 2 });
      store.zoomToFit(1000, 700);
      expect(useEditorStore.getState().viewport).toEqual({ panX: 0, panY: 0, zoom: 1 });

      store.executeCommands([
        { type: 'upsertNode', id: 'a', name: 'A', tile: { x: 0, y: 0 } },
        { type: 'upsertNode', id: 'b', name: 'B', tile: { x: 10, y: 6 } }
      ]);
      store.zoomToFit(1000, 700);

      const vp = useEditorStore.getState().viewport;
      expect(vp.zoom).toBeGreaterThanOrEqual(0.25);
      expect(vp.zoom).toBeLessThanOrEqual(1.5);
      expect(vp.panX).not.toBe(0);
    });
  });

  describe('importJsonText, auto-layout, and remote sync', () => {
    it('imports valid v2 JSON documents', () => {
      const v2Doc = createEmptyDiagram('Imported V2', 'imp-v2');
      v2Doc.items.push({ id: 'n1', name: 'Edge', icon: 'core:gateway' });
      v2Doc.views[0]?.items.push({ id: 'n1', tile: { x: 2, y: 3 } });

      useEditorStore.getState().importJsonText(JSON.stringify(v2Doc));
      const state = useEditorStore.getState();
      expect(state.document.title).toBe('Imported V2');
      expect(state.document.items).toHaveLength(1);
      expect(state.dirty).toBe(true);
      expect(state.lastError).toBeNull();
    });

    it('falls back to legacy v1 FossFLOW JSON conversion', () => {
      const legacyV1 = {
        title: 'Legacy V1',
        icons: [{ id: 'custom-1', name: 'Box', url: 'data:image/png;base64,AAA' }],
        items: [{ id: 'srv-1', name: 'Legacy Server', icon: 'custom-1' }],
        views: [
          {
            id: 'v1',
            name: 'Main',
            items: [{ id: 'srv-1', tile: { x: 1, y: 1 } }],
            rectangles: [{ id: 'rect-1', from: { x: 0, y: 0 }, to: { x: 3, y: 3 }, color: 'blue' }],
            connectors: [
              {
                id: 'c1',
                anchors: [
                  { id: 'a1', ref: { item: 'srv-1' } },
                  { id: 'a2', ref: { tile: { x: 2, y: 2 } } }
                ],
                showArrow: false
              }
            ]
          }
        ]
      };

      useEditorStore.getState().importJsonText(JSON.stringify(legacyV1));
      const state = useEditorStore.getState();
      expect(state.document.schemaVersion).toBe('2.0');
      expect(state.document.title).toBe('Legacy V1');
      expect(state.document.customIcons).toHaveLength(1);
      expect(state.document.views[0]?.zones).toHaveLength(1);
      expect(state.document.views[0]?.connectors[0]?.direction).toBe('NONE');
    });

    it('sets lastError and throws on invalid JSON input', () => {
      expect(() => useEditorStore.getState().importJsonText('{bad json')).toThrow();
      expect(useEditorStore.getState().lastError).toBeTruthy();
    });

    it('runs auto-layout as an undoable operation', () => {
      const store = useEditorStore.getState();
      store.executeCommands([
        { type: 'upsertNode', id: 'n1', name: 'N1', tile: { x: 5, y: 5 } },
        { type: 'upsertNode', id: 'n2', name: 'N2', tile: { x: 5, y: 6 } }
      ]);

      store.runAutoLayout('grid');
      const view = useEditorStore.getState().document.views[0];
      expect(view?.items[0]?.tile).not.toEqual({ x: 5, y: 5 });

      useEditorStore.getState().undo();
      const restored = useEditorStore.getState().document.views[0];
      expect(restored?.items[0]?.tile).toEqual({ x: 5, y: 5 });
      expect(restored?.items[1]?.tile).toEqual({ x: 5, y: 6 });
    });

    it('applies remote sync updates without touching viewport or ignoring newer revisions', () => {
      const store = useEditorStore.getState();
      store.setViewport({ panX: 150, panY: -75, zoom: 1.75 });

      const remoteDoc = createEmptyDiagram('Remote Updated', 'test-diagram');
      remoteDoc.items.push({ id: 'remote-node', name: 'Remote', icon: 'core:server' });
      remoteDoc.views[0]?.items.push({ id: 'remote-node', tile: { x: 3, y: 4 } });

      store.applyRemoteSync({
        id: 'test-diagram',
        revision: 5,
        updatedAt: '2026-12-10T12:00:00.000Z',
        document: remoteDoc
      });

      const state = useEditorStore.getState();
      expect(state.revision).toBe(5);
      expect(state.document.title).toBe('Remote Updated');
      expect(state.dirty).toBe(false);
      // Viewport must remain untouched during live remote sync.
      expect(state.viewport).toEqual({ panX: 150, panY: -75, zoom: 1.75 });

      // Stale revision is ignored.
      store.applyRemoteSync({
        id: 'test-diagram',
        revision: 3,
        updatedAt: '2026-12-10T11:00:00.000Z',
        document: createEmptyDiagram('Stale', 'test-diagram')
      });
      expect(useEditorStore.getState().revision).toBe(5);
      expect(useEditorStore.getState().document.title).toBe('Remote Updated');
    });

    it('adds and removes online custom icons cleanly, resetting activeIconId and node icon refs', () => {
      const store = useEditorStore.getState();
      store.addCustomIcon({
        id: 'iconify:lucide:server',
        name: 'Server',
        url: 'data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Crect%20width%3D%2210%22%20height%3D%2210%22%2F%3E%3C%2Fsvg%3E',
        collection: 'lucide',
        isIsometric: false
      });
      store.setActiveIconId('iconify:lucide:server');
      store.executeCommand({
        type: 'upsertNode',
        id: 'srv-online',
        name: 'Online Server',
        icon: 'iconify:lucide:server',
        tile: { x: 2, y: 2 }
      });

      expect(useEditorStore.getState().document.customIcons).toHaveLength(1);

      useEditorStore.getState().removeCustomIcon('iconify:lucide:server');

      const after = useEditorStore.getState();
      expect(after.document.customIcons).toHaveLength(0);
      expect(after.activeIconId).toBe('core:server');
      expect(after.document.items.find((i) => i.id === 'srv-online')?.icon).toBe('core:server');
    });

    it('prevents nudging or pasting nodes onto already occupied tiles', () => {
      const store = useEditorStore.getState();
      store.executeCommands([
        { type: 'upsertNode', id: 'a', name: 'A', tile: { x: 1, y: 1 } },
        { type: 'upsertNode', id: 'b', name: 'B', tile: { x: 2, y: 1 } },
        { type: 'upsertNode', id: 'c', name: 'C', tile: { x: 2, y: 2 } }
      ]);

      // Nudging 'a' right (+1, 0) into 'b' at (2, 1) must be blocked.
      store.setSelection({ nodeIds: ['a'], zoneIds: [], connectorIds: [], textBoxIds: [] });
      store.nudgeSelection(1, 0);
      const afterNudge = useEditorStore.getState().document.views[0]?.items;
      expect(afterNudge?.find((i) => i.id === 'a')?.tile).toEqual({ x: 1, y: 1 });

      // Duplicating 'a' (default offset +1,+1 -> (2,2) occupied by 'c') must step to free tile (3,3).
      store.duplicateSelection();
      const itemsAfterDup = useEditorStore.getState().document.views[0]?.items ?? [];
      const uniqueTiles = new Set(itemsAfterDup.map((i) => `${i.tile.x},${i.tile.y}`));
      expect(itemsAfterDup).toHaveLength(4);
      expect(uniqueTiles.size).toBe(4);
    });
  });
});

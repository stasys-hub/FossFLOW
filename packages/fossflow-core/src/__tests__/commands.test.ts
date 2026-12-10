import { describe, expect, it } from 'vitest';
import { applyCommand, applyCommands } from '../commands.js';
import { createEmptyDiagram } from '../schema/diagram.js';

describe('commands (applyCommand & applyCommands)', () => {
  it('supports all command types immutably with accurate undo snapshots', () => {
    const initial = createEmptyDiagram('Initial');
    const initialCopy = structuredClone(initial);

    const r1 = applyCommand(initial, {
      type: 'setTitle',
      title: 'Updated Title',
      description: 'System arch'
    });
    expect(initial).toEqual(initialCopy);
    expect(r1.previous).toEqual(initialCopy);
    expect(r1.document.title).toBe('Updated Title');
    expect(r1.document.description).toBe('System arch');

    const r2 = applyCommand(r1.document, {
      type: 'upsertCustomIcon',
      icon: {
        id: 'custom:logo',
        name: 'Logo',
        url: 'data:image/png;base64,AAAA',
        isIsometric: true,
        collection: 'custom'
      }
    });
    expect(r2.document.customIcons).toHaveLength(1);

    const r3 = applyCommand(r2.document, {
      type: 'upsertNode',
      id: 'api',
      name: 'API',
      icon: 'core:gateway',
      tags: ['public'],
      tile: { x: 2, y: 3 }
    });
    expect(r3.document.items).toHaveLength(1);
    expect(r3.document.views[0]?.items[0]?.tile).toEqual({ x: 2, y: 3 });

    const r4 = applyCommand(r3.document, {
      type: 'upsertNode',
      id: 'db',
      name: 'Database',
      icon: 'core:database',
      tile: { x: 6, y: 3 }
    });

    const r5 = applyCommand(r4.document, {
      type: 'moveNodes',
      moves: [{ id: 'db', tile: { x: 8, y: 4 } }]
    });
    expect(r5.document.views[0]?.items.find((i) => i.id === 'db')?.tile).toEqual({ x: 8, y: 4 });
    expect(r4.document.views[0]?.items.find((i) => i.id === 'db')?.tile).toEqual({ x: 6, y: 3 });

    const r6 = applyCommand(r5.document, {
      type: 'upsertZone',
      id: 'vpc',
      from: { x: 10, y: 10 },
      to: { x: 0, y: 0 },
      color: 'blue',
      label: 'VPC'
    });
    expect(r6.document.views[0]?.zones[0]).toEqual({
      id: 'vpc',
      from: { x: 0, y: 0 },
      to: { x: 10, y: 10 },
      color: 'blue',
      label: 'VPC'
    });

    const r7 = applyCommand(r6.document, {
      type: 'connectNodes',
      id: 'c1',
      sourceItemId: 'api',
      targetItemId: 'db',
      waypoints: [{ x: 5, y: 3 }],
      style: 'DASHED',
      direction: 'BIDIRECTIONAL',
      description: 'SQL'
    });
    expect(r7.document.views[0]?.connectors[0]?.anchors).toHaveLength(3);

    const r8 = applyCommand(r7.document, {
      type: 'upsertTextBox',
      id: 'tb1',
      tile: { x: 1, y: 8 },
      content: 'Primary Region',
      fontSize: 18,
      orientation: 'X'
    });
    expect(r8.document.views[0]?.textBoxes).toHaveLength(1);

    // Mutating returned document does not alter previous snapshot
    r8.document.title = 'Mutated';
    expect(r8.previous.title).toBe('Updated Title');
  });

  it('cascades connector and unreferenced item deletion on removeElements', () => {
    const base = createEmptyDiagram('Cascade Test');
    const { document } = applyCommands(base, [
      { type: 'upsertNode', id: 'n1', name: 'A', tile: { x: 0, y: 0 } },
      { type: 'upsertNode', id: 'n2', name: 'B', tile: { x: 4, y: 0 } },
      { type: 'upsertZone', id: 'z1', from: { x: 0, y: 0 }, to: { x: 5, y: 5 } },
      { type: 'connectNodes', id: 'c1', sourceItemId: 'n1', targetItemId: 'n2' },
      { type: 'upsertTextBox', id: 'tb1', tile: { x: 2, y: 2 }, content: 'Hi' }
    ]);

    const afterRemove = applyCommand(document, {
      type: 'removeElements',
      nodeIds: ['n1'],
      zoneIds: ['z1'],
      textBoxIds: ['tb1']
    });

    const view = afterRemove.document.views[0];
    expect(view?.items.map((i) => i.id)).toEqual(['n2']);
    expect(view?.connectors).toHaveLength(0);
    expect(view?.zones).toHaveLength(0);
    expect(view?.textBoxes).toHaveLength(0);
    expect(afterRemove.document.items.map((i) => i.id)).toEqual(['n2']);
  });

  it('executes applyCommands atomically and throws on invalid view or arguments without mutating input', () => {
    const base = createEmptyDiagram('Batch Test');
    const snapshot = structuredClone(base);

    expect(() =>
      applyCommands(base, [
        { type: 'upsertNode', id: 'n1', name: 'Valid', tile: { x: 0, y: 0 } },
        {
          type: 'upsertNode',
          viewId: 'missing-view',
          id: 'n2',
          name: 'Invalid',
          tile: { x: 1, y: 1 }
        }
      ])
    ).toThrow(/View "missing-view" not found/);

    expect(base).toEqual(snapshot);

    const emptyBatch = applyCommands(base, []);
    expect(emptyBatch.document).toEqual(base);
    expect(emptyBatch.document).not.toBe(base);
    expect(emptyBatch.previous).toEqual(base);
    expect(emptyBatch.previous).not.toBe(base);
  });

  it('removes custom icons and resets referencing nodes back to core:server on removeCustomIcon', () => {
    const base = createEmptyDiagram('Custom Icon Removal');
    const { document } = applyCommands(base, [
      {
        type: 'upsertCustomIcon',
        icon: {
          id: 'iconify:lucide:server',
          name: 'Server',
          url: 'data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C/svg%3E',
          collection: 'lucide',
          isIsometric: false
        }
      },
      {
        type: 'upsertNode',
        id: 'n1',
        name: 'App Server',
        icon: 'iconify:lucide:server',
        tile: { x: 1, y: 1 }
      }
    ]);

    const afterRemove = applyCommand(document, {
      type: 'removeCustomIcon',
      id: 'iconify:lucide:server'
    });

    expect(afterRemove.document.customIcons).toHaveLength(0);
    expect(afterRemove.document.items[0]?.icon).toBe('core:server');
    expect(afterRemove.previous.customIcons).toHaveLength(1);
    expect(afterRemove.previous.items[0]?.icon).toBe('iconify:lucide:server');
  });

  it('prevents placing or moving nodes onto occupied tiles while allowing atomic swaps and group shifts', () => {
    const base = createEmptyDiagram('Collision Guard');
    const { document } = applyCommands(base, [
      { type: 'upsertNode', id: 'n1', name: 'Node 1', tile: { x: 1, y: 1 } },
      { type: 'upsertNode', id: 'n2', name: 'Node 2', tile: { x: 2, y: 1 } }
    ]);

    // Placing a new node on an occupied tile throws without mutating input.
    expect(() =>
      applyCommand(document, {
        type: 'upsertNode',
        id: 'n3',
        name: 'Overlap',
        tile: { x: 1, y: 1 }
      })
    ).toThrow(/already occupied by node "n1"/);

    // Updating an existing node at its own tile is permitted.
    const updatedSelf = applyCommand(document, {
      type: 'upsertNode',
      id: 'n1',
      name: 'Node 1 Renamed',
      tile: { x: 1, y: 1 }
    });
    expect(updatedSelf.document.items[0]?.name).toBe('Node 1 Renamed');

    // Moving a single node onto another node's tile throws.
    expect(() =>
      applyCommand(document, {
        type: 'moveNodes',
        moves: [{ id: 'n1', tile: { x: 2, y: 1 } }]
      })
    ).toThrow(/already occupied by node "n2"/);

    // Shifting a contiguous group together by +1 in X succeeds atomically.
    const shifted = applyCommand(document, {
      type: 'moveNodes',
      moves: [
        { id: 'n1', tile: { x: 2, y: 1 } },
        { id: 'n2', tile: { x: 3, y: 1 } }
      ]
    });
    expect(shifted.document.views[0]?.items.map((i) => [i.id, i.tile])).toEqual([
      ['n1', { x: 2, y: 1 }],
      ['n2', { x: 3, y: 1 }]
    ]);
  });
});

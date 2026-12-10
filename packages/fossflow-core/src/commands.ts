import type { CommandResult, DiagramCommand } from './contracts.js';
import { normalizeBounds } from './geometry.js';
import type { Coords, DiagramDocument, DiagramView } from './schema/diagram.js';

const cloneDocument = (doc: DiagramDocument): DiagramDocument => structuredClone(doc);

const resolveView = (doc: DiagramDocument, viewId?: string): DiagramView => {
  const view = viewId ? doc.views.find((v) => v.id === viewId) : doc.views[0];
  if (!view) {
    throw new Error(`View "${viewId ?? 'default'}" not found in diagram.`);
  }
  return view;
};

const assertNonEmpty = (value: string, label: string): string => {
  if (value.trim().length === 0) {
    throw new Error(`${label} must not be empty.`);
  }
  return value;
};

const cloneIntegerCoords = (tile: Coords, label: string): Coords => {
  if (!Number.isInteger(tile.x) || !Number.isInteger(tile.y)) {
    throw new Error(`${label} coordinates must be finite integers.`);
  }
  return { x: tile.x, y: tile.y };
};

const applyCommandMutable = (next: DiagramDocument, command: DiagramCommand): void => {
  switch (command.type) {
    case 'setTitle': {
      const title = assertNonEmpty(command.title, 'Title');
      if (title.length > 200) {
        throw new Error('Title must not exceed 200 characters.');
      }
      next.title = title;
      if (command.description !== undefined) {
        next.description = command.description;
      }
      break;
    }
    case 'upsertCustomIcon': {
      assertNonEmpty(command.icon.id, 'Custom icon ID');
      assertNonEmpty(command.icon.name, 'Custom icon name');
      assertNonEmpty(command.icon.url, 'Custom icon URL');
      const idx = next.customIcons.findIndex((i) => i.id === command.icon.id);
      const clonedIcon = { ...command.icon };
      if (idx >= 0) next.customIcons[idx] = clonedIcon;
      else next.customIcons.push(clonedIcon);
      break;
    }
    case 'removeCustomIcon': {
      const targetId = assertNonEmpty(command.id, 'Custom icon ID');
      next.customIcons = next.customIcons.filter((icon) => icon.id !== targetId);
      for (const item of next.items) {
        if (item.icon === targetId) {
          item.icon = 'core:server';
        }
      }
      break;
    }
    case 'upsertNode': {
      const view = resolveView(next, command.viewId);
      assertNonEmpty(command.id, 'Node ID');
      assertNonEmpty(command.name, 'Node name');
      const tile = cloneIntegerCoords(command.tile, 'Node tile');

      const occupant = view.items.find(
        (vi) => vi.id !== command.id && vi.tile.x === tile.x && vi.tile.y === tile.y
      );
      if (occupant) {
        throw new Error(
          `Tile (${tile.x}, ${tile.y}) is already occupied by node "${occupant.id}".`
        );
      }

      const itemIdx = next.items.findIndex((item) => item.id === command.id);
      const existingItem = itemIdx >= 0 ? next.items[itemIdx] : undefined;
      const nextItem = {
        id: command.id,
        name: command.name,
        icon: command.icon ?? existingItem?.icon ?? 'core:server',
        ...(command.description !== undefined ? { description: command.description } : {}),
        ...(command.tags !== undefined ? { tags: [...command.tags] } : {})
      };
      if (itemIdx >= 0) next.items[itemIdx] = nextItem;
      else next.items.push(nextItem);

      const viewIdx = view.items.findIndex((vi) => vi.id === command.id);
      const nextViewNode = {
        id: command.id,
        tile,
        ...(command.labelHeight !== undefined ? { labelHeight: command.labelHeight } : {})
      };
      if (viewIdx >= 0) view.items[viewIdx] = nextViewNode;
      else view.items.push(nextViewNode);
      break;
    }
    case 'moveNodes': {
      const view = resolveView(next, command.viewId);
      const nextTilesById = new Map<string, Coords>();
      for (const node of view.items) {
        nextTilesById.set(node.id, { x: node.tile.x, y: node.tile.y });
      }

      const validatedMoves: Array<{ id: string; tile: Coords }> = [];
      for (const move of command.moves) {
        const tile = cloneIntegerCoords(move.tile, `Move tile for "${move.id}"`);
        if (nextTilesById.has(move.id)) {
          nextTilesById.set(move.id, tile);
          validatedMoves.push({ id: move.id, tile });
        }
      }

      // Enforce zero node tile collisions across the resulting view state atomically.
      // Check stationary nodes first so error messages report the existing occupant accurately.
      const movedIds = new Set(validatedMoves.map((move) => move.id));
      const seenTiles = new Map<string, string>();
      for (const [nodeId, pos] of nextTilesById.entries()) {
        if (!movedIds.has(nodeId)) {
          seenTiles.set(`${pos.x},${pos.y}`, nodeId);
        }
      }
      for (const move of validatedMoves) {
        const key = `${move.tile.x},${move.tile.y}`;
        const existingId = seenTiles.get(key);
        if (existingId && existingId !== move.id) {
          throw new Error(
            `Tile (${move.tile.x}, ${move.tile.y}) is already occupied by node "${existingId}".`
          );
        }
        seenTiles.set(key, move.id);
      }

      for (const move of validatedMoves) {
        const node = view.items.find((vi) => vi.id === move.id);
        if (node) {
          node.tile = move.tile;
        }
      }
      break;
    }
    case 'upsertZone': {
      const view = resolveView(next, command.viewId);
      assertNonEmpty(command.id, 'Zone ID');
      const rawFrom = cloneIntegerCoords(command.from, 'Zone from');
      const rawTo = cloneIntegerCoords(command.to, 'Zone to');
      const { from, to } = normalizeBounds(rawFrom, rawTo);
      const zoneIdx = view.zones.findIndex((z) => z.id === command.id);
      const nextZone = {
        id: command.id,
        from,
        to,
        ...(command.color !== undefined ? { color: command.color } : {}),
        ...(command.label !== undefined ? { label: command.label } : {})
      };
      if (zoneIdx >= 0) view.zones[zoneIdx] = nextZone;
      else view.zones.push(nextZone);
      break;
    }
    case 'connectNodes': {
      const view = resolveView(next, command.viewId);
      assertNonEmpty(command.id, 'Connector ID');
      assertNonEmpty(command.sourceItemId, 'Connector source item ID');
      assertNonEmpty(command.targetItemId, 'Connector target item ID');

      const waypoints = (command.waypoints ?? []).map((tile, idx) =>
        cloneIntegerCoords(tile, `Connector waypoint ${idx}`)
      );
      const anchors = [
        { id: `${command.id}_src`, ref: { item: command.sourceItemId } },
        ...waypoints.map((tile, idx) => ({
          id: `${command.id}_wp_${idx}`,
          ref: { tile }
        })),
        { id: `${command.id}_dst`, ref: { item: command.targetItemId } }
      ];
      const connIdx = view.connectors.findIndex((c) => c.id === command.id);
      const nextConn = {
        id: command.id,
        anchors,
        width: command.width ?? 10,
        style: command.style ?? 'SOLID',
        direction: command.direction ?? 'FORWARD',
        ...(command.color !== undefined ? { color: command.color } : {}),
        ...(command.description !== undefined ? { description: command.description } : {})
      };
      if (connIdx >= 0) view.connectors[connIdx] = nextConn;
      else view.connectors.push(nextConn);
      break;
    }
    case 'upsertTextBox': {
      const view = resolveView(next, command.viewId);
      assertNonEmpty(command.id, 'TextBox ID');
      assertNonEmpty(command.content, 'TextBox content');
      const tile = cloneIntegerCoords(command.tile, 'TextBox tile');
      const tbIdx = view.textBoxes.findIndex((tb) => tb.id === command.id);
      const nextTb = {
        id: command.id,
        tile,
        content: command.content,
        fontSize: command.fontSize ?? 16,
        orientation: command.orientation ?? 'X'
      };
      if (tbIdx >= 0) view.textBoxes[tbIdx] = nextTb;
      else view.textBoxes.push(nextTb);
      break;
    }
    case 'removeElements': {
      const view = resolveView(next, command.viewId);
      const nodeSet = new Set(command.nodeIds ?? []);
      const zoneSet = new Set(command.zoneIds ?? []);
      const connSet = new Set(command.connectorIds ?? []);
      const tbSet = new Set(command.textBoxIds ?? []);

      if (nodeSet.size > 0) {
        view.items = view.items.filter((vi) => !nodeSet.has(vi.id));
        const stillReferenced = new Set(next.views.flatMap((v) => v.items.map((vi) => vi.id)));
        next.items = next.items.filter(
          (item) => !nodeSet.has(item.id) || stillReferenced.has(item.id)
        );
      }

      if (nodeSet.size > 0 || connSet.size > 0) {
        const removedAnchorIds = new Set<string>();
        let removedAny = true;
        while (removedAny) {
          removedAny = false;
          const keptConnectors = [];
          for (const conn of view.connectors) {
            const shouldRemove =
              connSet.has(conn.id) ||
              conn.anchors.some(
                (a) =>
                  (a.ref.item && nodeSet.has(a.ref.item)) ||
                  (a.ref.anchor && removedAnchorIds.has(a.ref.anchor))
              );
            if (shouldRemove) {
              removedAny = true;
              for (const anchor of conn.anchors) {
                removedAnchorIds.add(anchor.id);
              }
            } else {
              keptConnectors.push(conn);
            }
          }
          view.connectors = keptConnectors;
        }
      }

      if (zoneSet.size > 0) {
        view.zones = view.zones.filter((z) => !zoneSet.has(z.id));
      }
      if (tbSet.size > 0) {
        view.textBoxes = view.textBoxes.filter((tb) => !tbSet.has(tb.id));
      }
      break;
    }
  }
};

/**
 * Applies a pure, deterministic `DiagramCommand` to a `DiagramDocument`,
 * returning both the updated document and the previous snapshot for undo support.
 *
 * @param document - Source diagram document (never mutated).
 * @param command - Command to apply.
 * @returns Updated document and cloned previous snapshot.
 * @throws {Error} When the target view is missing or command arguments are invalid.
 */
export const applyCommand = (document: DiagramDocument, command: DiagramCommand): CommandResult => {
  const previous = cloneDocument(document);
  const next = cloneDocument(document);
  applyCommandMutable(next, command);
  return { document: next, previous };
};

/**
 * Atomically applies a sequence of `DiagramCommand` operations to a `DiagramDocument`.
 * If any command in the batch throws, no changes are returned and the input remains untouched.
 *
 * @param document - Source diagram document (never mutated).
 * @param commands - Ordered list of commands to apply sequentially.
 * @returns Final document after all commands and the pre-batch snapshot.
 * @throws {Error} When any command references a missing view or has invalid arguments.
 */
export const applyCommands = (
  document: DiagramDocument,
  commands: readonly DiagramCommand[]
): CommandResult => {
  const previous = cloneDocument(document);
  const next = cloneDocument(document);
  for (const command of commands) {
    applyCommandMutable(next, command);
  }
  return { document: next, previous };
};

import type { CommandResult, DiagramCommand } from './contracts.js';
import { normalizeBounds } from './geometry.js';
import type { DiagramDocument, DiagramView } from './schema/diagram.js';

const cloneDocument = (doc: DiagramDocument): DiagramDocument => structuredClone(doc);

const resolveView = (doc: DiagramDocument, viewId?: string): DiagramView => {
  const view = viewId ? doc.views.find((v) => v.id === viewId) : doc.views[0];
  if (!view) {
    throw new Error(`View "${viewId ?? 'default'}" not found in diagram.`);
  }
  return view;
};

/**
 * Applies a pure, deterministic `DiagramCommand` to a `DiagramDocument`,
 * returning both the updated document and the previous snapshot for undo support.
 */
export const applyCommand = (document: DiagramDocument, command: DiagramCommand): CommandResult => {
  const previous = cloneDocument(document);
  const next = cloneDocument(document);

  switch (command.type) {
    case 'setTitle': {
      next.title = command.title;
      if (command.description !== undefined) {
        next.description = command.description;
      }
      break;
    }
    case 'upsertCustomIcon': {
      const idx = next.customIcons.findIndex((i) => i.id === command.icon.id);
      if (idx >= 0) next.customIcons[idx] = { ...command.icon };
      else next.customIcons.push({ ...command.icon });
      break;
    }
    case 'upsertNode': {
      const view = resolveView(next, command.viewId);
      const itemIdx = next.items.findIndex((item) => item.id === command.id);
      const nextItem = {
        id: command.id,
        name: command.name,
        icon: command.icon ?? next.items[itemIdx]?.icon ?? 'core:server',
        ...(command.description !== undefined ? { description: command.description } : {}),
        ...(command.tags !== undefined ? { tags: command.tags } : {})
      };
      if (itemIdx >= 0) next.items[itemIdx] = nextItem;
      else next.items.push(nextItem);

      const viewIdx = view.items.findIndex((vi) => vi.id === command.id);
      const nextViewNode = {
        id: command.id,
        tile: { ...command.tile },
        ...(command.labelHeight !== undefined ? { labelHeight: command.labelHeight } : {})
      };
      if (viewIdx >= 0) view.items[viewIdx] = nextViewNode;
      else view.items.push(nextViewNode);
      break;
    }
    case 'moveNodes': {
      const view = resolveView(next, command.viewId);
      for (const move of command.moves) {
        const node = view.items.find((vi) => vi.id === move.id);
        if (node) {
          node.tile = { ...move.tile };
        }
      }
      break;
    }
    case 'upsertZone': {
      const view = resolveView(next, command.viewId);
      const { from, to } = normalizeBounds(command.from, command.to);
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
      const anchors = [
        { id: `${command.id}_src`, ref: { item: command.sourceItemId } },
        ...(command.waypoints ?? []).map((tile, idx) => ({
          id: `${command.id}_wp_${idx}`,
          ref: { tile: { ...tile } }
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
      const tbIdx = view.textBoxes.findIndex((tb) => tb.id === command.id);
      const nextTb = {
        id: command.id,
        tile: { ...command.tile },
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
        view.connectors = view.connectors.filter(
          (c) => !c.anchors.some((a) => a.ref.item && nodeSet.has(a.ref.item))
        );
        const stillReferenced = new Set(next.views.flatMap((v) => v.items.map((vi) => vi.id)));
        next.items = next.items.filter(
          (item) => !nodeSet.has(item.id) || stillReferenced.has(item.id)
        );
      }
      if (zoneSet.size > 0) {
        view.zones = view.zones.filter((z) => !zoneSet.has(z.id));
      }
      if (connSet.size > 0) {
        view.connectors = view.connectors.filter((c) => !connSet.has(c.id));
      }
      if (tbSet.size > 0) {
        view.textBoxes = view.textBoxes.filter((tb) => !tbSet.has(tb.id));
      }
      break;
    }
  }

  return { document: next, previous };
};

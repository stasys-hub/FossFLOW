import type { LayoutStrategy, RelativeDirection } from './contracts.js';
import { normalizeBounds } from './geometry.js';
import { tileKey } from './pathfinder.js';
import type { Coords, DiagramDocument } from './schema/diagram.js';

/**
 * Computes a collision-free tile inside a named zone for placing a node.
 */
export const placeInZone = (document: DiagramDocument, zoneId: string, viewId?: string): Coords => {
  const view = viewId ? document.views.find((v) => v.id === viewId) : document.views[0];
  if (!view) throw new Error(`View "${viewId ?? 'default'}" not found.`);
  const zone = view.zones.find((z) => z.id === zoneId);
  if (!zone) throw new Error(`Zone "${zoneId}" not found in view "${view.id}".`);

  const { from, to } = normalizeBounds(zone.from, zone.to);
  const occupied = new Set(view.items.map((item) => tileKey(item.tile)));

  for (let y = from.y; y <= to.y; y += 1) {
    for (let x = from.x; x <= to.x; x += 1) {
      if (!occupied.has(tileKey({ x, y }))) {
        return { x, y };
      }
    }
  }
  return { x: to.x + 1, y: from.y };
};

/**
 * Computes a collision-free tile positioned relative to an existing anchor node.
 */
export const placeRelativeTo = (
  document: DiagramDocument,
  anchorNodeId: string,
  direction: RelativeDirection,
  gap: number = 2,
  viewId?: string
): Coords => {
  const view = viewId ? document.views.find((v) => v.id === viewId) : document.views[0];
  if (!view) throw new Error(`View "${viewId ?? 'default'}" not found.`);
  const anchor = view.items.find((item) => item.id === anchorNodeId);
  if (!anchor) throw new Error(`Anchor node "${anchorNodeId}" not found in view "${view.id}".`);

  const step = Math.max(1, Math.round(gap));
  const delta: Record<RelativeDirection, Coords> = {
    north: { x: 0, y: -1 },
    south: { x: 0, y: 1 },
    east: { x: 1, y: 0 },
    west: { x: -1, y: 0 }
  };
  const d = delta[direction];
  const occupied = new Set(view.items.map((item) => tileKey(item.tile)));

  let candidate: Coords = {
    x: anchor.tile.x + d.x * step,
    y: anchor.tile.y + d.y * step
  };
  while (occupied.has(tileKey(candidate))) {
    candidate = { x: candidate.x + d.x, y: candidate.y + d.y };
  }
  return candidate;
};

/**
 * Deterministically rearranges nodes (and fits enclosing zones) with zero tile collisions.
 * Baseline contract implementation; expanded by the core engine worker.
 */
export const autoLayout = (
  document: DiagramDocument,
  viewId?: string,
  _strategy: LayoutStrategy = 'layered'
): DiagramDocument => {
  const next = structuredClone(document);
  const view = viewId ? next.views.find((v) => v.id === viewId) : next.views[0];
  if (!view) throw new Error(`View "${viewId ?? 'default'}" not found.`);

  const cols = Math.max(1, Math.ceil(Math.sqrt(view.items.length)));
  view.items.forEach((item, index) => {
    item.tile = {
      x: (index % cols) * 3,
      y: Math.floor(index / cols) * 3
    };
  });
  return next;
};

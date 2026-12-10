import type { Coords, Size } from './schema/diagram.js';

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const DEFAULT_TILE_SIZE = 100;

/**
 * Projects integer isometric tile coordinates into 2D screen space.
 * Uses the standard 2:1 dimetric projection where +x moves down-right and +y moves down-left.
 */
export const isoToScreen = (tile: Coords, tileSize: number = DEFAULT_TILE_SIZE): ScreenPoint => {
  const halfW = tileSize / 2;
  const halfH = tileSize / 4;
  return {
    x: (tile.x - tile.y) * halfW,
    y: (tile.x + tile.y) * halfH
  };
};

/**
 * Unprojects 2D screen coordinates back to the nearest integer isometric tile.
 */
export const screenToIso = (point: ScreenPoint, tileSize: number = DEFAULT_TILE_SIZE): Coords => {
  const halfW = tileSize / 2;
  const halfH = tileSize / 4;
  const x = Math.round((point.x / halfW + point.y / halfH) / 2);
  const y = Math.round((point.y / halfH - point.x / halfW) / 2);
  return { x: x === 0 ? 0 : x, y: y === 0 ? 0 : y };
};

/** Normalizes any two opposite rectangle/zone corners into sorted `{ from, to }`. */
export const normalizeBounds = (a: Coords, b: Coords): { from: Coords; to: Coords } => {
  return {
    from: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) },
    to: { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) }
  };
};

/** Computes the integer bounding box covering a list of tiles. */
export const getTileBounds = (tiles: readonly Coords[]): Bounds | null => {
  const first = tiles[0];
  if (!first) return null;
  let minX = first.x;
  let minY = first.y;
  let maxX = first.x;
  let maxY = first.y;
  for (const tile of tiles) {
    if (tile.x < minX) minX = tile.x;
    if (tile.y < minY) minY = tile.y;
    if (tile.x > maxX) maxX = tile.x;
    if (tile.y > maxY) maxY = tile.y;
  }
  return { minX, minY, maxX, maxY };
};

/** Computes the inclusive grid size of a bounding box. */
export const getBoundsSize = (bounds: Bounds): Size => {
  return {
    width: bounds.maxX - bounds.minX + 1,
    height: bounds.maxY - bounds.minY + 1
  };
};

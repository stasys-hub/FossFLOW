import type { Coords, Size } from './schema/diagram.js';

export interface FindPathOptions {
  gridSize: Size;
  from: Coords;
  to: Coords;
  blocked?: ReadonlySet<string>;
}

/** Formats a tile coordinate into a deterministic map/set key. */
export const tileKey = (tile: Coords): string => `${tile.x},${tile.y}`;

/**
 * Computes an 8-directional shortest tile path between two coordinates inside a grid.
 * Baseline contract implementation; expanded by the core engine worker.
 */
export const findPath = ({ gridSize, from, to }: FindPathOptions): Coords[] => {
  if (
    from.x < 0 ||
    from.y < 0 ||
    to.x < 0 ||
    to.y < 0 ||
    from.x >= gridSize.width ||
    from.y >= gridSize.height ||
    to.x >= gridSize.width ||
    to.y >= gridSize.height
  ) {
    return [];
  }
  const path: Coords[] = [{ ...from }];
  let cx = from.x;
  let cy = from.y;
  while (cx !== to.x || cy !== to.y) {
    if (cx < to.x) cx += 1;
    else if (cx > to.x) cx -= 1;
    if (cy < to.y) cy += 1;
    else if (cy > to.y) cy -= 1;
    path.push({ x: cx, y: cy });
  }
  return path;
};

import { findPath } from 'src/utils/pathfinder';

describe('findPath (A* 8-directional grid pathfinder)', () => {
  it('returns single tile when start equals destination', () => {
    const path = findPath({
      gridSize: { width: 5, height: 5 },
      from: { x: 2, y: 3 },
      to: { x: 2, y: 3 }
    });

    expect(path).toEqual([{ x: 2, y: 3 }]);
  });

  it('finds optimal straight horizontal and vertical paths', () => {
    const horizontal = findPath({
      gridSize: { width: 6, height: 6 },
      from: { x: 1, y: 2 },
      to: { x: 4, y: 2 }
    });
    expect(horizontal).toEqual([
      { x: 1, y: 2 },
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      { x: 4, y: 2 }
    ]);

    const vertical = findPath({
      gridSize: { width: 6, height: 6 },
      from: { x: 2, y: 4 },
      to: { x: 2, y: 1 }
    });
    expect(vertical).toEqual([
      { x: 2, y: 4 },
      { x: 2, y: 3 },
      { x: 2, y: 2 },
      { x: 2, y: 1 }
    ]);
  });

  it('uses diagonal moves to produce optimal Chebyshev step count', () => {
    const path = findPath({
      gridSize: { width: 10, height: 10 },
      from: { x: 1, y: 1 },
      to: { x: 6, y: 4 }
    });

    expect(path[0]).toEqual({ x: 1, y: 1 });
    expect(path[path.length - 1]).toEqual({ x: 6, y: 4 });
    // Chebyshev distance max(|6-1|, |4-1|) = 5 steps => 6 tiles inclusive
    expect(path).toHaveLength(6);

    for (let i = 1; i < path.length; i += 1) {
      expect(Math.abs(path[i].x - path[i - 1].x)).toBeLessThanOrEqual(1);
      expect(Math.abs(path[i].y - path[i - 1].y)).toBeLessThanOrEqual(1);
    }
  });

  it('returns identical optimal path lengths in reverse direction', () => {
    const forward = findPath({
      gridSize: { width: 12, height: 12 },
      from: { x: 0, y: 0 },
      to: { x: 9, y: 7 }
    });
    const reverse = findPath({
      gridSize: { width: 12, height: 12 },
      from: { x: 9, y: 7 },
      to: { x: 0, y: 0 }
    });

    expect(forward.length).toBe(reverse.length);
    expect(forward.length).toBe(10);
  });

  it('returns an empty path safely for out-of-bounds endpoints or empty grids', () => {
    expect(
      findPath({
        gridSize: { width: 5, height: 5 },
        from: { x: -1, y: 0 },
        to: { x: 2, y: 2 }
      })
    ).toEqual([]);

    expect(
      findPath({
        gridSize: { width: 5, height: 5 },
        from: { x: 0, y: 0 },
        to: { x: 5, y: 2 }
      })
    ).toEqual([]);

    expect(
      findPath({
        gridSize: { width: 0, height: 5 },
        from: { x: 0, y: 0 },
        to: { x: 0, y: 0 }
      })
    ).toEqual([]);
  });
});

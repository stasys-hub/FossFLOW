import type { Coords, Size } from 'src/types';

interface FindPathArgs {
  gridSize: Size;
  from: Coords;
  to: Coords;
}

interface HeapNode {
  index: number;
  fScore: number;
}

const SQRT2 = Math.SQRT2;

const DIRECTIONS: ReadonlyArray<readonly [number, number, number]> = [
  [0, -1, 1],
  [1, 0, 1],
  [0, 1, 1],
  [-1, 0, 1],
  [-1, -1, SQRT2],
  [1, -1, SQRT2],
  [1, 1, SQRT2],
  [-1, 1, SQRT2]
];

class MinHeap {
  private readonly items: HeapNode[] = [];

  get size(): number {
    return this.items.length;
  }

  push(node: HeapNode): void {
    this.items.push(node);
    this.bubbleUp(this.items.length - 1);
  }

  pop(): HeapNode | undefined {
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0 && last) {
      this.items[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(index: number): void {
    let i = index;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[parent].fScore <= this.items[i].fScore) {
        break;
      }
      const tmp = this.items[parent];
      this.items[parent] = this.items[i];
      this.items[i] = tmp;
      i = parent;
    }
  }

  private sinkDown(index: number): void {
    let i = index;
    const len = this.items.length;
    while (true) {
      const left = (i << 1) + 1;
      const right = left + 1;
      let smallest = i;

      if (left < len && this.items[left].fScore < this.items[smallest].fScore) {
        smallest = left;
      }
      if (right < len && this.items[right].fScore < this.items[smallest].fScore) {
        smallest = right;
      }
      if (smallest === i) {
        break;
      }
      const tmp = this.items[smallest];
      this.items[smallest] = this.items[i];
      this.items[i] = tmp;
      i = smallest;
    }
  }
}

/**
 * Computes an 8-directional shortest tile path between two grid coordinates
 * using A* search with a Manhattan heuristic and Euclidean diagonal step cost.
 *
 * @param args - Grid dimensions and start/end coordinates.
 * @returns Ordered tile coordinates from `from` to `to` (inclusive), or `[]` if out of bounds.
 */
export const findPath = ({ gridSize, from, to }: FindPathArgs): Coords[] => {
  const { width, height } = gridSize;
  if (
    width <= 0 ||
    height <= 0 ||
    from.x < 0 ||
    from.x >= width ||
    from.y < 0 ||
    from.y >= height ||
    to.x < 0 ||
    to.x >= width ||
    to.y < 0 ||
    to.y >= height
  ) {
    return [];
  }

  if (from.x === to.x && from.y === to.y) {
    return [{ x: from.x, y: from.y }];
  }

  const totalCells = width * height;
  const startIdx = from.y * width + from.x;
  const goalIdx = to.y * width + to.x;

  const gScore = new Float64Array(totalCells).fill(Number.POSITIVE_INFINITY);
  const cameFrom = new Int32Array(totalCells).fill(-1);
  const closed = new Uint8Array(totalCells);
  const openHeap = new MinHeap();

  gScore[startIdx] = 0;
  openHeap.push({
    index: startIdx,
    fScore: Math.abs(to.x - from.x) + Math.abs(to.y - from.y)
  });

  while (openHeap.size > 0) {
    const current = openHeap.pop();
    if (!current) {
      break;
    }
    const currIdx = current.index;
    if (closed[currIdx]) {
      continue;
    }
    if (currIdx === goalIdx) {
      const path: Coords[] = [];
      let trace = goalIdx;
      while (trace !== -1) {
        path.push({ x: trace % width, y: Math.floor(trace / width) });
        trace = cameFrom[trace];
      }
      path.reverse();
      return path;
    }

    closed[currIdx] = 1;
    const cx = currIdx % width;
    const cy = Math.floor(currIdx / width);
    const currG = gScore[currIdx];

    for (const [dx, dy, stepCost] of DIRECTIONS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) {
        continue;
      }

      const neighborIdx = ny * width + nx;
      if (closed[neighborIdx]) {
        continue;
      }

      const tentativeG = currG + stepCost;
      if (tentativeG < gScore[neighborIdx]) {
        cameFrom[neighborIdx] = currIdx;
        gScore[neighborIdx] = tentativeG;
        const h = Math.abs(to.x - nx) + Math.abs(to.y - ny);
        openHeap.push({ index: neighborIdx, fScore: tentativeG + h });
      }
    }
  }

  return [];
};

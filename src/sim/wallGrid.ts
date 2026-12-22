import { raySegment, segmentsIntersect } from './geometry.ts';

/**
 * Wall segments bucketed into a uniform grid, so sensors and collisions only
 * look at walls near the car. The same walls serve both.
 */
export class WallGrid {
  readonly count: number;
  private readonly walls: Float64Array; // x1, y1, x2, y2 per wall
  private readonly cell: number;
  private readonly minX: number;
  private readonly minY: number;
  private readonly cols: number;
  private readonly rows: number;
  private readonly start: Int32Array; // start[c]..start[c + 1] indexes items
  private readonly items: Int32Array;

  constructor(walls: Float64Array, cell = 32) {
    this.walls = walls;
    this.count = walls.length / 4;
    this.cell = cell;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < walls.length; i += 2) {
      minX = Math.min(minX, walls[i]!);
      maxX = Math.max(maxX, walls[i]!);
      minY = Math.min(minY, walls[i + 1]!);
      maxY = Math.max(maxY, walls[i + 1]!);
    }
    this.minX = minX - 1;
    this.minY = minY - 1;
    this.cols = Math.floor((maxX + 1 - this.minX) / cell) + 1;
    this.rows = Math.floor((maxY + 1 - this.minY) / cell) + 1;

    const buckets: number[][] = Array.from({ length: this.cols * this.rows }, () => []);
    for (let w = 0; w < this.count; w++) {
      const x1 = walls[w * 4]!;
      const y1 = walls[w * 4 + 1]!;
      const x2 = walls[w * 4 + 2]!;
      const y2 = walls[w * 4 + 3]!;
      const c0 = this.col(Math.min(x1, x2));
      const c1 = this.col(Math.max(x1, x2));
      const r0 = this.row(Math.min(y1, y2));
      const r1 = this.row(Math.max(y1, y2));
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) buckets[r * this.cols + c]!.push(w);
      }
    }
    this.start = new Int32Array(buckets.length + 1);
    buckets.forEach((b, i) => (this.start[i + 1] = this.start[i]! + b.length));
    this.items = Int32Array.from(buckets.flat());
  }

  private col(x: number): number {
    return Math.max(0, Math.min(this.cols - 1, Math.floor((x - this.minX) / this.cell)));
  }

  private row(y: number): number {
    return Math.max(0, Math.min(this.rows - 1, Math.floor((y - this.minY) / this.cell)));
  }

  /** Distance along the unit vector (dx, dy) to the nearest wall, capped at `range`. */
  raycast(ox: number, oy: number, dx: number, dy: number, range: number): number {
    const { walls, cell, cols, rows } = this;
    let c = Math.floor((ox - this.minX) / cell);
    let r = Math.floor((oy - this.minY) / cell);
    const stepC = dx > 0 ? 1 : -1;
    const stepR = dy > 0 ? 1 : -1;
    const deltaX = dx !== 0 ? Math.abs(cell / dx) : Infinity;
    const deltaY = dy !== 0 ? Math.abs(cell / dy) : Infinity;
    let nextX = dx !== 0 ? (this.minX + (c + (dx > 0 ? 1 : 0)) * cell - ox) / dx : Infinity;
    let nextY = dy !== 0 ? (this.minY + (r + (dy > 0 ? 1 : 0)) * cell - oy) / dy : Infinity;
    let best = range;
    let entered = 0;
    // Walk the cells in order; once a hit is closer than the next cell, stop.
    while (entered <= best) {
      if (c >= 0 && c < cols && r >= 0 && r < rows) {
        const cellIndex = r * cols + c;
        for (let k = this.start[cellIndex]!; k < this.start[cellIndex + 1]!; k++) {
          const w = this.items[k]! * 4;
          const t = raySegment(ox, oy, dx, dy, walls[w]!, walls[w + 1]!, walls[w + 2]!, walls[w + 3]!);
          if (t < best) best = t;
        }
      }
      if (nextX < nextY) {
        entered = nextX;
        nextX += deltaX;
        c += stepC;
      } else {
        entered = nextY;
        nextY += deltaY;
        r += stepR;
      }
    }
    return best;
  }

  /** True when any edge of the closed polygon (flat x, y list) crosses a wall. */
  hitsPolygon(corners: ArrayLike<number>): boolean {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < corners.length; i += 2) {
      minX = Math.min(minX, corners[i]!);
      maxX = Math.max(maxX, corners[i]!);
      minY = Math.min(minY, corners[i + 1]!);
      maxY = Math.max(maxY, corners[i + 1]!);
    }
    const c1 = this.col(maxX);
    const r1 = this.row(maxY);
    for (let r = this.row(minY); r <= r1; r++) {
      for (let c = this.col(minX); c <= c1; c++) {
        const cellIndex = r * this.cols + c;
        for (let k = this.start[cellIndex]!; k < this.start[cellIndex + 1]!; k++) {
          const w = this.items[k]! * 4;
          for (let i = 0; i < corners.length; i += 2) {
            const j = (i + 2) % corners.length;
            if (segmentsIntersect(
              corners[i]!, corners[i + 1]!, corners[j]!, corners[j + 1]!,
              this.walls[w]!, this.walls[w + 1]!, this.walls[w + 2]!, this.walls[w + 3]!,
            )) return true;
          }
        }
      }
    }
    return false;
  }
}

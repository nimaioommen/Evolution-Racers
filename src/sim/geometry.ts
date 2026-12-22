export interface Point {
  x: number;
  y: number;
}

export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Where the ray from (ox, oy) along (dx, dy) meets segment a-b, measured in
 * multiples of the direction vector. Infinity when it misses.
 */
export function raySegment(
  ox: number, oy: number, dx: number, dy: number,
  ax: number, ay: number, bx: number, by: number,
): number {
  const ex = bx - ax;
  const ey = by - ay;
  const det = dx * ey - dy * ex;
  if (Math.abs(det) < 1e-12) return Infinity; // parallel
  const t = ((ax - ox) * ey - (ay - oy) * ex) / det;
  const u = ((ax - ox) * dy - (ay - oy) * dx) / det;
  return t >= 0 && u >= 0 && u <= 1 ? t : Infinity;
}

export function segmentsIntersect(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number,
): boolean {
  return raySegment(ax, ay, bx - ax, by - ay, cx, cy, dx, dy) <= 1;
}

/** Total length of a polyline, including the closing edge when `closed`. */
export function pathLength(points: readonly Point[], closed: boolean): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1]!, points[i]!);
  if (closed && points.length > 1) total += distance(points[points.length - 1]!, points[0]!);
  return total;
}

/** Evenly spaced points round a closed polyline, starting at its first point. */
export function resampleClosed(points: readonly Point[], spacing: number): Point[] {
  const total = pathLength(points, true);
  const count = Math.max(3, Math.round(total / spacing));
  const step = total / count;
  const out: Point[] = [];
  let segment = 0;
  let segmentStart = 0;
  let a = points[0]!;
  let b = points[1 % points.length]!;
  let segmentLength = distance(a, b);
  for (let i = 0; i < count; i++) {
    const target = i * step;
    while (segmentStart + segmentLength < target && segment < points.length - 1) {
      segmentStart += segmentLength;
      segment++;
      a = points[segment]!;
      b = points[(segment + 1) % points.length]!;
      segmentLength = distance(a, b);
    }
    const t = segmentLength > 0 ? Math.min(1, (target - segmentStart) / segmentLength) : 0;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

/** Circular Gaussian blur of evenly spaced points. `sigma` is in samples. */
export function smoothClosed(points: readonly Point[], sigma: number): Point[] {
  const n = points.length;
  const reach = Math.min(Math.ceil(sigma * 3), Math.floor((n - 1) / 2));
  const kernel: number[] = [];
  let sum = 0;
  for (let k = -reach; k <= reach; k++) {
    const w = Math.exp((-k * k) / (2 * sigma * sigma));
    kernel.push(w);
    sum += w;
  }
  return points.map((_, i) => {
    let x = 0;
    let y = 0;
    for (let k = -reach; k <= reach; k++) {
      const p = points[(i + k + n) % n]!;
      const w = kernel[k + reach]! / sum;
      x += p.x * w;
      y += p.y * w;
    }
    return { x, y };
  });
}

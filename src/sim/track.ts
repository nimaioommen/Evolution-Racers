import { TRACK, WORLD_HEIGHT, WORLD_WIDTH } from './config.ts';
import {
  type Point, distance, pathLength, resampleClosed, segmentsIntersect, smoothClosed,
} from './geometry.ts';
import { WallGrid } from './wallGrid.ts';

export interface Projection {
  /** Centreline segment the point was matched to. */
  index: number;
  /** Arc length from the start line, in [0, length). */
  s: number;
  /** Distance from the centreline. */
  offset: number;
}

/** A closed circuit: an evenly sampled centreline with a wall either side. */
export class Track {
  readonly name: string;
  readonly centre: readonly Point[];
  readonly left: readonly Point[];
  readonly right: readonly Point[];
  readonly halfWidth: number;
  readonly length: number;
  readonly walls: WallGrid;
  /** Signed curvature (1 / radius) at each centreline point. */
  readonly curvature: readonly number[];
  private readonly arc: Float64Array; // arc length at each point, plus the full lap

  constructor(name: string, centre: readonly Point[], halfWidth: number) {
    const n = centre.length;
    this.name = name;
    this.centre = centre;
    this.halfWidth = halfWidth;
    this.arc = new Float64Array(n + 1);
    const left: Point[] = [];
    const right: Point[] = [];
    for (let i = 0; i < n; i++) {
      const prev = centre[(i - 1 + n) % n]!;
      const next = centre[(i + 1) % n]!;
      const p = centre[i]!;
      const d = distance(prev, next);
      const nx = -(next.y - prev.y) / d;
      const ny = (next.x - prev.x) / d;
      // y points down on screen, so the right-hand side is +normal.
      right.push({ x: p.x + nx * halfWidth, y: p.y + ny * halfWidth });
      left.push({ x: p.x - nx * halfWidth, y: p.y - ny * halfWidth });
      this.arc[i + 1] = this.arc[i]! + distance(p, next);
    }
    this.left = left;
    this.right = right;
    this.length = this.arc[n]!;
    this.curvature = curvatures(centre);

    const walls = new Float64Array(n * 8);
    [left, right].forEach((side, k) => {
      side.forEach((a, i) => {
        const b = side[(i + 1) % n]!;
        walls.set([a.x, a.y, b.x, b.y], (k * n + i) * 4);
      });
    });
    this.walls = new WallGrid(walls);
  }

  /** Direction of travel on the start line. */
  get startHeading(): number {
    const a = this.centre[this.centre.length - 1]!;
    const b = this.centre[1]!;
    return Math.atan2(b.y - a.y, b.x - a.x);
  }

  /** Nearest centreline position, searching the whole lap. */
  project(x: number, y: number): Projection {
    return this.search(x, y, 0, this.centre.length);
  }

  /**
   * Nearest centreline position close to a known segment. Tracking a car this
   * way means it can never be credited for jumping to a neighbouring stretch.
   */
  projectNear(x: number, y: number, index: number, reach = 6): Projection {
    return this.search(x, y, index - reach, reach * 2 + 1);
  }

  private search(x: number, y: number, from: number, count: number): Projection {
    const n = this.centre.length;
    let bestIndex = 0;
    let bestT = 0;
    let best = Infinity;
    for (let k = 0; k < count; k++) {
      const i = (((from + k) % n) + n) % n;
      const a = this.centre[i]!;
      const b = this.centre[(i + 1) % n]!;
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey)));
      const dx = a.x + ex * t - x;
      const dy = a.y + ey * t - y;
      const d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        bestIndex = i;
        bestT = t;
      }
    }
    const s = this.arc[bestIndex]! + (this.arc[bestIndex + 1]! - this.arc[bestIndex]!) * bestT;
    return { index: bestIndex, s: s >= this.length ? 0 : s, offset: Math.sqrt(best) };
  }

  /** Position and direction of travel on the centreline at arc length `s`. */
  poseAt(s: number): Point & { heading: number } {
    const n = this.centre.length;
    // Samples are almost evenly spaced, so start from the obvious guess.
    let i = Math.max(0, Math.min(n - 1, Math.floor((s / this.length) * n)));
    while (i > 0 && this.arc[i]! > s) i--;
    while (i < n - 1 && this.arc[i + 1]! <= s) i++;
    const a = this.centre[i]!;
    const b = this.centre[(i + 1) % n]!;
    const t = (s - this.arc[i]!) / (this.arc[i + 1]! - this.arc[i]!);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, heading: Math.atan2(b.y - a.y, b.x - a.x) };
  }

  /** Signed shortest way round from arc position `from` to `to`. */
  arcDelta(from: number, to: number): number {
    let d = to - from;
    if (d > this.length / 2) d -= this.length;
    else if (d < -this.length / 2) d += this.length;
    return d;
  }
}

/** Signed curvature by the circle through each point and its neighbours. */
function curvatures(p: readonly Point[]): number[] {
  const n = p.length;
  return p.map((b, i) => {
    const a = p[(i - 1 + n) % n]!;
    const c = p[(i + 1) % n]!;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    return (2 * cross) / (distance(a, b) * distance(b, c) * distance(a, c));
  });
}

export type TrackProblem =
  | 'too-short' | 'not-closed' | 'crosses-itself' | 'too-tight' | 'overlaps' | 'out-of-bounds';

export type TrackResult =
  | { ok: true; track: Track }
  | { ok: false; problem: TrackProblem; message: string; at?: Point };

const MIN_LENGTH = 700;
const MAX_CLOSING_GAP = 90;
/** Blur widths to try, gentlest first, in world units. */
const SMOOTHING = [18, 26, 36, 48];

/** Turns a rough drawn loop into a track, or explains why it cannot be one. */
export function buildTrack(
  name: string,
  drawn: readonly Point[],
  halfWidth: number = TRACK.defaultHalfWidth,
): TrackResult {
  const points = drawn.filter(
    (p, i) => Number.isFinite(p.x) && Number.isFinite(p.y) && (i === 0 || distance(p, drawn[i - 1]!) > 0),
  );
  if (points.length < 4 || pathLength(points, false) < MIN_LENGTH) {
    return fail('too-short', 'That track is too short. Draw a bigger loop.', points[0]);
  }
  const loop = trimOvershoot(points);
  if (distance(loop[0]!, loop[loop.length - 1]!) > MAX_CLOSING_GAP) {
    return fail(
      'not-closed',
      'The loop is not closed. Finish your line back where you started.',
      loop[loop.length - 1],
    );
  }

  // Smooth only as hard as needed to open up corners too tight for the width.
  let result: TrackResult | undefined;
  for (const sigma of SMOOTHING) {
    const even = resampleClosed(loop, TRACK.spacing);
    const centre = resampleClosed(smoothClosed(even, sigma / TRACK.spacing), TRACK.spacing);
    result = check(name, centre, halfWidth);
    if (result.ok || result.problem !== 'too-tight') return result;
  }
  return result!;
}

/** Drops the tail of a stroke that ran on past the point where it closed. */
function trimOvershoot(points: readonly Point[]): Point[] {
  let best = points.length - 1;
  for (let i = Math.floor(points.length * 0.75); i < points.length; i++) {
    if (distance(points[i]!, points[0]!) < distance(points[best]!, points[0]!)) best = i;
  }
  return points.slice(0, best + 1);
}

function check(name: string, centre: Point[], halfWidth: number): TrackResult {
  const n = centre.length;
  if (n * TRACK.spacing < MIN_LENGTH) {
    return fail('too-short', 'That track is too short. Draw a bigger loop.', centre[0]);
  }
  for (let i = 0; i < n; i++) {
    const a = centre[i]!;
    const b = centre[(i + 1) % n]!;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // neighbours across the start line
      const c = centre[j]!;
      const d = centre[(j + 1) % n]!;
      if (segmentsIntersect(a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y)) {
        return fail('crosses-itself', 'The track crosses itself. Draw one loop with no crossovers.', a);
      }
    }
  }
  const outside = centre.find(
    (p) => p.x < halfWidth || p.y < halfWidth || p.x > WORLD_WIDTH - halfWidth || p.y > WORLD_HEIGHT - halfWidth,
  );
  if (outside) {
    return fail('out-of-bounds', 'The track runs off the edge. Keep the line further inside the map.', outside);
  }
  const maxCurvature = 1 / (halfWidth * 1.15); // any tighter and the inside wall folds over
  const curvature = curvatures(centre);
  const tight = curvature.findIndex((k) => Math.abs(k) > maxCurvature);
  if (tight >= 0) {
    return fail('too-tight', 'A corner is too sharp for this track width. Make it rounder or narrow the track.', centre[tight]);
  }
  // Points far apart round the lap must leave room for both widths and a barrier.
  const minGap = halfWidth * 2 + 4;
  const skip = Math.ceil((halfWidth * 4) / TRACK.spacing);
  for (let i = 0; i < n; i++) {
    for (let j = i + skip; j < n && n - (j - i) >= skip; j++) {
      if (distance(centre[i]!, centre[j]!) < minGap) {
        return fail('overlaps', 'Two parts of the track overlap. Space them out or narrow the track.', centre[i]);
      }
    }
  }
  return { ok: true, track: new Track(name, centre, halfWidth) };
}

function fail(problem: TrackProblem, message: string, at?: Point): TrackResult {
  return at ? { ok: false, problem, message, at } : { ok: false, problem, message };
}

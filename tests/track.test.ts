import { describe, expect, it } from 'vitest';
import type { Point } from '../src/sim/geometry.ts';
import { distance } from '../src/sim/geometry.ts';
import { PRESETS, presetTrack } from '../src/sim/presets.ts';
import { buildTrack } from '../src/sim/track.ts';
import { circle, mustBuild } from './helpers.ts';

/** Joins corner points with straight, finely sampled strokes. */
function stroke(...corners: [number, number][]): Point[] {
  const out: Point[] = [];
  for (let i = 1; i < corners.length; i++) {
    const [ax, ay] = corners[i - 1]!;
    const [bx, by] = corners[i]!;
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 5);
    for (let k = 0; k < n; k++) out.push({ x: ax + ((bx - ax) * k) / n, y: ay + ((by - ay) * k) / n });
  }
  const [x, y] = corners[corners.length - 1]!;
  out.push({ x, y });
  return out;
}

const problem = (points: Point[], halfWidth?: number) => {
  const result = buildTrack('Test', points, halfWidth);
  if (!result.ok) expect(result.message.length).toBeGreaterThan(10);
  return result.ok ? 'ok' : result.problem;
};

describe('building a track', () => {
  it('turns a circle into an evenly sampled loop of the right length and width', () => {
    const track = mustBuild(circle(600, 360, 250), 30);
    expect(track.length).toBeCloseTo(2 * Math.PI * 250, -1.3);
    const gaps = track.centre.map((p, i) => distance(p, track.centre[(i + 1) % track.centre.length]!));
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.1);
    track.centre.forEach((p, i) => {
      expect(distance(p, track.left[i]!)).toBeCloseTo(30);
      expect(distance(p, track.right[i]!)).toBeCloseTo(30);
    });
  });

  it('smooths a jittery hand-drawn line', () => {
    const shaky = circle(600, 360, 250).map((p, i) => ({ x: p.x + (i % 2 ? 4 : -4), y: p.y + (i % 3 ? 3 : -3) }));
    const track = mustBuild(shaky, 30);
    for (const p of track.centre) expect(Math.abs(distance(p, { x: 600, y: 360 }) - 250)).toBeLessThan(5);
  });

  it('rounds the square corners of a rectangle', () => {
    expect(problem(stroke([200, 150], [1000, 150], [1000, 560], [200, 560], [200, 150]))).toBe('ok');
  });

  it('trims a stroke that overshoots its own start', () => {
    const loop = circle(600, 360, 250);
    expect(problem([...loop, ...loop.slice(0, 12)])).toBe('ok');
  });

  it.each([
    ['a dot', [{ x: 5, y: 5 }], 'too-short'],
    ['nothing', [], 'too-short'],
    ['a tiny loop', circle(600, 360, 40), 'too-short'],
    ['an open line', stroke([100, 100], [1000, 100], [1000, 600]), 'not-closed'],
    ['a figure of eight', stroke([200, 150], [1000, 560], [1000, 150], [200, 560], [200, 150]), 'crosses-itself'],
    ['a line over the edge', stroke([10, 150], [1000, 150], [1000, 560], [10, 560], [10, 150]), 'out-of-bounds'],
  ] as const)('rejects %s', (_, points, expected) => {
    expect(problem([...points])).toBe(expected);
  });

  it('rejects parallel stretches that would overlap, and accepts them when narrower', () => {
    // A horseshoe whose open ends curl round to 64 units apart with gentle corners.
    const wobble = (gap: number) => {
      const points: Point[] = [];
      for (let i = 0; i < 400; i++) {
        const a = (i / 400) * Math.PI * 2;
        const pinch = Math.exp(-((Math.sin(a) ** 2 - 1) ** 2) / 0.02);
        const ry = 250 * (1 - pinch) + (gap / 2) * pinch;
        points.push({ x: 600 + 480 * Math.cos(a), y: 360 + ry * Math.sin(a) });
      }
      return points;
    };
    expect(problem(wobble(64), 44)).toBe('overlaps');
    expect(problem(wobble(64), 26)).toBe('ok');
  });

  it('rejects a corner too sharp for the width', () => {
    // A deep, thin spike cannot be rounded off at full width.
    expect(problem(stroke(
      [100, 100], [560, 100], [600, 420], [640, 100], [1100, 100], [1100, 620], [100, 620], [100, 100],
    ), 44)).toBe('too-tight');
  });
});

describe('presets', () => {
  it.each(PRESETS.map((p, i) => [p.name, i] as const))('%s passes validation', (_, i) => {
    expect(presetTrack(i).length).toBeGreaterThan(2000);
  });
});

import type { Point } from '../src/sim/geometry.ts';
import { GENOME_LENGTH } from '../src/sim/network.ts';
import { buildTrack, Track } from '../src/sim/track.ts';

export const zeroGenome = () => new Float64Array(GENOME_LENGTH);

export function circle(cx: number, cy: number, r: number, count = 200): Point[] {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  });
}

/** Two long straights along y = 200 (heading +x) and y = 500, joined by half circles. */
export function stadium(halfWidth = 30): Track {
  const points: Point[] = [];
  for (let x = 600; x < 900; x += 8) points.push({ x, y: 200 });
  for (let a = -90; a < 90; a += 3) {
    points.push({ x: 900 + 150 * Math.cos((a * Math.PI) / 180), y: 350 + 150 * Math.sin((a * Math.PI) / 180) });
  }
  for (let x = 900; x > 300; x -= 8) points.push({ x, y: 500 });
  for (let a = 90; a < 270; a += 3) {
    points.push({ x: 300 + 150 * Math.cos((a * Math.PI) / 180), y: 350 + 150 * Math.sin((a * Math.PI) / 180) });
  }
  for (let x = 300; x < 600; x += 8) points.push({ x, y: 200 });
  return new Track('Stadium', points, halfWidth);
}

export function mustBuild(points: Point[], halfWidth?: number): Track {
  const result = buildTrack('Test', points, halfWidth);
  if (!result.ok) throw new Error(result.message);
  return result.track;
}

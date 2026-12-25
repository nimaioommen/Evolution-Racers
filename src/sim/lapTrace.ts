import type { Point } from './geometry.ts';
import type { Genome } from './network.ts';
import { Race } from './race.ts';
import type { Track } from './track.ts';

export interface TracePoint extends Point {
  speed: number;
}

/** Drives a genome alone and returns the path of its fastest lap, or null if it never completes one. */
export function traceBestLap(track: Track, genome: Genome): TracePoint[] | null {
  const race = new Race(track, [genome]);
  const car = race.cars[0]!;
  let best: TracePoint[] | null = null;
  let current: TracePoint[] = [];
  while (!race.over) {
    const { laps, bestLap } = car;
    race.step();
    current.push({ x: car.x, y: car.y, speed: car.speed });
    if (car.laps > laps) {
      if (car.bestLap < bestLap) best = current;
      current = [];
    }
  }
  return best;
}

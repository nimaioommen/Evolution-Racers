import { DT, RACE } from './config.ts';
import { Car } from './car.ts';
import type { Genome } from './network.ts';
import type { Track } from './track.ts';

/** One run of a group of cars on a track. Cars do not interact. */
export class Race {
  readonly track: Track;
  readonly cars: readonly Car[];
  readonly timeLimit: number;
  alive: number;
  private steps = 0;

  constructor(track: Track, genomes: readonly Genome[]) {
    this.track = track;
    this.cars = genomes.map((g) => new Car(g, track));
    this.alive = this.cars.length;
    this.timeLimit = (RACE.targetLaps * track.length) / RACE.minAverageSpeed;
  }

  get time(): number {
    return this.steps * DT;
  }

  get over(): boolean {
    return this.alive === 0;
  }

  step(): void {
    if (this.over) return;
    this.steps++;
    const time = this.time;
    const expired = time >= this.timeLimit;
    this.alive = 0;
    for (const car of this.cars) {
      car.step(this.track, time);
      if (expired && car.status === 'racing') car.status = 'timeout';
      if (car.status === 'racing') this.alive++;
    }
  }

  /** The racing car that is furthest ahead, or the best overall once none are left. */
  leader(): Car {
    let best = this.cars[0]!;
    for (const car of this.cars) {
      const racing = car.status === 'racing';
      const bestRacing = best.status === 'racing';
      if (racing === bestRacing ? car.maxProgress > best.maxProgress : racing) best = car;
    }
    return best;
  }

  /** Runs to the end. For headless use. */
  finish(): this {
    while (!this.over) this.step();
    return this;
  }
}

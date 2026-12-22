import { describe, expect, it } from 'vitest';
import { Car } from '../src/sim/car.ts';
import { DT, HIDDEN, RACE } from '../src/sim/config.ts';
import { GENOME_LENGTH, outputWeight } from '../src/sim/network.ts';
import { presetTrack } from '../src/sim/presets.ts';
import { Race } from '../src/sim/race.ts';
import { stadium, zeroGenome } from './helpers.ts';

const track = stadium(30);

/** Carries a car along the centreline at a steady speed, forwards or backwards. */
function carry(car: Car, on: typeof track, distance: number, speed: number, clock = { time: 0 }): void {
  const direction = Math.sign(distance);
  let s = car.progress;
  const end = s + distance;
  while ((end - s) * direction > 1e-9) {
    s += direction * Math.min(speed * DT, Math.abs(end - s));
    const wrapped = ((s % on.length) + on.length) % on.length;
    let i = 0;
    let along = wrapped;
    const n = on.centre.length;
    const gap = (k: number) => Math.hypot(
      on.centre[(k + 1) % n]!.x - on.centre[k]!.x, on.centre[(k + 1) % n]!.y - on.centre[k]!.y);
    while (i < n - 1 && along > gap(i)) along -= gap(i++);
    const a = on.centre[i]!;
    const b = on.centre[(i + 1) % n]!;
    car.x = a.x + ((b.x - a.x) * along) / gap(i);
    car.y = a.y + ((b.y - a.y) * along) / gap(i);
    clock.time += DT;
    car.track(on, clock.time);
  }
}

describe('progress', () => {
  it('equals distance along the centreline', () => {
    const car = new Car(zeroGenome(), track);
    carry(car, track, 500, 200);
    expect(car.maxProgress).toBeCloseTo(500, 3);
  });

  it('ignores the car being off to one side on a straight', () => {
    const car = new Car(zeroGenome(), track);
    car.x += 5;
    car.y += 20;
    car.track(track, DT);
    expect(car.maxProgress).toBeCloseTo(5, 5);
  });

  it('counts laps and times them', () => {
    const car = new Car(zeroGenome(), track);
    const clock = { time: 0 };
    carry(car, track, track.length + 10, 200, clock);
    expect(car.laps).toBe(1);
    expect(car.bestLap).toBeCloseTo(track.length / 200, 1);
    carry(car, track, track.length, 300, clock);
    expect(car.laps).toBe(2);
    expect(car.bestLap).toBeCloseTo(track.length / 300, 1); // keeps the quicker one
  });

  it('gives nothing for driving backwards, even for a whole lap over the line', () => {
    const car = new Car(zeroGenome(), track);
    carry(car, track, -(track.length * 1.5), 200);
    expect(car.progress).toBeCloseTo(-track.length * 1.5, 1);
    expect(car.maxProgress).toBe(0);
    expect(car.laps).toBe(0);
    expect(car.fitness(track)).toBe(0);
  });

  it('gives nothing for covering the same stretch again', () => {
    const car = new Car(zeroGenome(), track);
    carry(car, track, 300, 200);
    carry(car, track, -200, 200);
    carry(car, track, 200, 200);
    expect(car.maxProgress).toBeCloseTo(300, 3);
  });

  it('cannot score by shuffling back and forth over the start line', () => {
    const car = new Car(zeroGenome(), track);
    for (let i = 0; i < 10; i++) {
      carry(car, track, -50, 200);
      carry(car, track, 50.5, 200);
    }
    expect(car.laps).toBe(0);
    expect(car.maxProgress).toBeLessThan(10);
  });

  it('does not jump to a neighbouring stretch of track', () => {
    const serpent = presetTrack(1);
    const car = new Car(zeroGenome(), serpent);
    carry(car, serpent, serpent.length * 0.9, 250);
    expect(car.maxProgress).toBeCloseTo(serpent.length * 0.9, 1);
  });
});

describe('fitness', () => {
  const after = (speed: number, laps: number) => {
    const car = new Car(zeroGenome(), track);
    carry(car, track, track.length * laps + 1, speed);
    return car.fitness(track);
  };

  it('rises with distance and with faster laps', () => {
    expect(after(200, 0.5)).toBeGreaterThan(after(200, 0.25));
    expect(after(200, 0.5)).toBeCloseTo(after(300, 0.5), 0); // no bonus before a full lap
    expect(after(300, 1)).toBeGreaterThan(after(200, 1));
  });
});

describe('making no progress', () => {
  it('kills a parked car after one stall window', () => {
    const race = new Race(track, [zeroGenome()]).finish();
    expect(race.cars[0]!.status).toBe('stalled');
    expect(race.time).toBeCloseTo(RACE.stallWindow, 1);
  });

  it('kills a reversing car with no score', () => {
    const genome = new Float64Array(GENOME_LENGTH);
    genome[outputWeight(HIDDEN, 1)] = -5;
    const race = new Race(track, [genome]).finish();
    expect(race.cars[0]!.status).toBe('stalled');
    expect(race.cars[0]!.progress).toBeLessThan(0);
    expect(race.cars[0]!.fitness(track)).toBe(0);
  });
});

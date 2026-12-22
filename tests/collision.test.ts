import { describe, expect, it } from 'vitest';
import { Car } from '../src/sim/car.ts';
import { CAR } from '../src/sim/config.ts';
import { Race } from '../src/sim/race.ts';
import { GENOME_LENGTH, outputWeight } from '../src/sim/network.ts';
import { HIDDEN } from '../src/sim/config.ts';
import { stadium, zeroGenome } from './helpers.ts';

// The start straight runs along y = 200 with walls at y = 170 and y = 230.
const track = stadium(30);

function carAt(y: number, heading: number): Car {
  const car = new Car(zeroGenome(), track);
  car.y = y;
  car.heading = heading;
  return car;
}

describe('collision', () => {
  it('is clear on the centreline at any angle', () => {
    for (let a = 0; a < 6.3; a += 0.1) expect(carAt(200, a).collides(track)).toBe(false);
  });

  it('uses the edge of the body, not its centre', () => {
    const half = CAR.width / 2;
    expect(carAt(230 - half - 0.1, 0).collides(track)).toBe(false);
    expect(carAt(230 - half + 0.1, 0).collides(track)).toBe(true);
    expect(carAt(170 + half + 0.1, 0).collides(track)).toBe(false);
    expect(carAt(170 + half - 0.1, 0).collides(track)).toBe(true);
  });

  it('takes the heading into account', () => {
    const half = CAR.length / 2;
    expect(carAt(230 - half + 0.5, 0).collides(track)).toBe(false); // alongside the wall
    expect(carAt(230 - half + 0.5, Math.PI / 2).collides(track)).toBe(true); // nose into it
  });

  it('catches a car entirely outside the track', () => {
    expect(carAt(260, 0).collides(track)).toBe(true);
    expect(carAt(100, 0).collides(track)).toBe(true);
  });

  it('ends the run of a car that drives into a wall, and freezes it there', () => {
    // Full throttle with no steering: straight on at the first bend.
    const genome = new Float64Array(GENOME_LENGTH);
    genome[outputWeight(HIDDEN, 1)] = 5; // throttle bias
    const race = new Race(track, [genome]).finish();
    const car = race.cars[0]!;
    expect(car.status).toBe('crashed');
    expect(car.x).toBeGreaterThan(900);
    const { x, maxProgress } = car;
    car.step(track, race.time + 1);
    expect([car.x, car.maxProgress]).toEqual([x, maxProgress]);
  });

  it('cannot tunnel through a wall at top speed', () => {
    const car = carAt(200, Math.PI / 2);
    car.speed = CAR.maxSpeed;
    let hit = false;
    for (let i = 0; i < 60 && !hit; i++) {
      car.drive(0, 1);
      hit = car.collides(track);
    }
    expect(hit).toBe(true);
    expect(car.y).toBeLessThan(230);
  });
});

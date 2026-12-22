import { describe, expect, it } from 'vitest';
import { Car } from '../src/sim/car.ts';
import { CAR, SENSOR_ANGLES, SENSOR_RANGE } from '../src/sim/config.ts';
import { raySegment } from '../src/sim/geometry.ts';
import { PRESETS, presetTrack } from '../src/sim/presets.ts';
import { Rng } from '../src/sim/rng.ts';
import { stadium, zeroGenome } from './helpers.ts';

describe('raySegment', () => {
  it('measures distance to a hit and misses what is behind or beside', () => {
    expect(raySegment(0, 0, 1, 0, 10, -5, 10, 5)).toBeCloseTo(10);
    expect(raySegment(0, 0, -1, 0, 10, -5, 10, 5)).toBe(Infinity);
    expect(raySegment(0, 0, 1, 0, 10, 1, 10, 5)).toBe(Infinity);
    expect(raySegment(0, 0, 1, 0, 5, 0, 10, 0)).toBe(Infinity); // parallel
  });
});

describe('sensors', () => {
  const track = stadium(30);

  it('match trigonometry on a straight', () => {
    const car = new Car(zeroGenome(), track); // centred, walls 30 to each side
    SENSOR_ANGLES.forEach((angle, i) => {
      const expected = angle === 0 ? SENSOR_RANGE : Math.min(SENSOR_RANGE, 30 / Math.abs(Math.sin(angle)));
      expect(car.sensors[i]).toBeCloseTo(expected, 5);
    });
  });

  it('tell left from right', () => {
    const car = new Car(zeroGenome(), track);
    car.y = 180; // 10 from the left-hand wall, 50 from the right
    car.sense(track);
    expect(car.sensors[0]).toBeCloseTo(10 / Math.sin(-SENSOR_ANGLES[0]!), 5);
    expect(car.sensors[6]).toBeCloseTo(50 / Math.sin(SENSOR_ANGLES[6]!), 5);
  });

  it('feed the network values from 0 to 1, with speed last', () => {
    const car = new Car(zeroGenome(), track);
    car.speed = CAR.maxSpeed / 2;
    car.sense(track);
    expect(car.net.inputs).toHaveLength(8);
    expect(car.net.inputs[3]).toBe(1); // nothing ahead within range
    expect(car.net.inputs[7]).toBeCloseTo(0.5);
  });

  it.each(PRESETS.map((p, i) => [p.name, i] as const))('grid lookup agrees with checking every wall on %s', (_, i) => {
    const preset = presetTrack(i);
    const rng = new Rng(1);
    for (let k = 0; k < 500; k++) {
      const p = preset.centre[rng.int(preset.centre.length)]!;
      const ox = p.x + rng.next() * 20 - 10;
      const oy = p.y + rng.next() * 20 - 10;
      const a = rng.next() * Math.PI * 2;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      let nearest = SENSOR_RANGE;
      for (const side of [preset.left, preset.right]) {
        side.forEach((s, j) => {
          const e = side[(j + 1) % side.length]!;
          nearest = Math.min(nearest, raySegment(ox, oy, dx, dy, s.x, s.y, e.x, e.y));
        });
      }
      expect(preset.walls.raycast(ox, oy, dx, dy, SENSOR_RANGE)).toBeCloseTo(nearest, 9);
    }
  });
});

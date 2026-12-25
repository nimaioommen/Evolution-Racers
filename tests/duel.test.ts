import { beforeAll, describe, expect, it } from 'vitest';
import { DT, HIDDEN, RACE } from '../src/sim/config.ts';
import { Duel } from '../src/sim/duel.ts';
import { Evolution } from '../src/sim/evolution.ts';
import { distance } from '../src/sim/geometry.ts';
import { traceBestLap } from '../src/sim/lapTrace.ts';
import { GENOME_LENGTH, type Genome, outputWeight } from '../src/sim/network.ts';
import { PlayerCar } from '../src/sim/player.ts';
import { presetTrack } from '../src/sim/presets.ts';
import { mustBuild, circle, stadium, zeroGenome } from './helpers.ts';

/** Steers a player along the centreline by aiming a little way ahead. */
function autopilot(player: PlayerCar, duel: Duel, throttle: number): void {
  const at = duel.track.project(player.x, player.y);
  const aim = duel.track.poseAt((at.s + 45) % duel.track.length);
  const angle = Math.atan2(aim.y - player.y, aim.x - player.x) - player.heading;
  const wrapped = Math.atan2(Math.sin(angle), Math.cos(angle));
  player.input.steering = Math.max(-1, Math.min(1, wrapped * 3));
  player.input.throttle = player.speed > 150 ? 0 : throttle;
}

const track = stadium(30);

describe('poseAt', () => {
  it('is the inverse of project on every preset', () => {
    for (let i = 0; i < 3; i++) {
      const preset = presetTrack(i);
      for (let s = 0; s < preset.length; s += 37.3) {
        const pose = preset.poseAt(s);
        expect(preset.project(pose.x, pose.y).s).toBeCloseTo(s, 6);
      }
    }
  });
});

describe('a player car', () => {
  it('goes back to the centreline after a crash, losing time but not progress', () => {
    const player = new PlayerCar(track);
    player.input.throttle = 1;
    let time = 0;
    while (player.crashes === 0) player.step(track, (time += DT)); // straight on at the first bend
    expect(player.status).toBe('racing');
    expect(player.speed).toBe(0);
    expect(track.project(player.x, player.y).offset).toBeLessThan(0.01);
    expect(player.maxProgress).toBeGreaterThan(300);
    const { x } = player;
    player.step(track, (time += DT));
    expect(player.x).toBe(x); // still waiting
    for (let i = 0; i < 60; i++) player.step(track, (time += DT));
    expect(player.speed).toBeGreaterThan(0);
  });

  it('is never removed for standing still', () => {
    const player = new PlayerCar(track);
    for (let t = 0; t < RACE.stallWindow * 3; t += DT) player.step(track, t);
    expect(player.status).toBe('racing');
  });
});

describe('a duel', () => {
  it('counts down from 3 before anyone moves', () => {
    const duel = new Duel(track, zeroGenome());
    duel.player.input.throttle = 1;
    const seen = new Set([duel.countdown]);
    while (duel.countdown > 0) {
      expect(duel.player.progress).toBe(0);
      duel.step();
      seen.add(duel.countdown);
    }
    expect([...seen]).toEqual([3, 2, 1, 0]);
    expect(duel.time).toBe(0);
  });

  it('is won by finishing when the rival has crashed', () => {
    const genome = new Float64Array(GENOME_LENGTH);
    genome[outputWeight(HIDDEN, 1)] = 5; // flat out into the first bend
    const duel = new Duel(track, genome);
    while (!duel.over && duel.time < 120) {
      autopilot(duel.player, duel, 1);
      duel.step();
    }
    expect(duel.over).toBe(true);
    expect(duel.player.laps).toBe(RACE.targetLaps);
    expect(duel.margin).toBe(Infinity);
  });

  it('measures the gap in seconds from the same point on the track', () => {
    // On a circle of constant speed the gap is simply how long the player waited.
    const ring = mustBuild(circle(600, 360, 260), 30);
    const duel = new Duel(ring, zeroGenome());
    while (duel.countdown > 0) duel.step();
    expect(duel.gap).toBe(0);
    for (let i = 0; i < 120; i++) {
      autopilot(duel.player, duel, 1);
      duel.step();
    }
    expect(duel.gap).toBe(0); // the rival never moved, so both have only passed the start
    expect(duel.margin).toBeNull();
  });
});

describe('against an evolved rival', () => {
  let champion: Genome;
  const harbour = presetTrack(0);
  beforeAll(() => {
    const evolution = new Evolution(harbour, { seed: 7 });
    for (let g = 0; g < 8; g++) evolution.runGeneration();
    champion = evolution.champion!.genome;
  });

  it('a slow player loses by the true difference in finishing time', () => {
    const duel = new Duel(harbour, champion);
    let sawBehind = false;
    while (!duel.over && duel.time < 200) {
      autopilot(duel.player, duel, 0.5);
      duel.step();
      if (duel.gap < -1) sawBehind = true;
    }
    expect(duel.rival.status).toBe('finished');
    expect(sawBehind).toBe(true);
    expect(duel.margin).toBeCloseTo(duel.rival.lapStart - duel.player.lapStart, 9);
    expect(duel.margin!).toBeLessThan(0);
  });

  it('traces a closed fastest lap that stays on the track', () => {
    const lap = traceBestLap(harbour, champion)!;
    expect(lap.length).toBeGreaterThan(300);
    expect(distance(lap[0]!, lap[lap.length - 1]!)).toBeLessThan(harbour.halfWidth * 2);
    for (const p of lap) expect(harbour.project(p.x, p.y).offset).toBeLessThan(harbour.halfWidth);
    expect(traceBestLap(harbour, zeroGenome())).toBeNull();
  });
});

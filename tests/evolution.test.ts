import { describe, expect, it } from 'vitest';
import { parseBrain, serialiseBrain } from '../src/sim/brain.ts';
import { Evolution } from '../src/sim/evolution.ts';
import { breed, crossover, eliteCount, mutate } from '../src/sim/genetics.ts';
import {
  createActivations, forward, GENOME_LENGTH, hiddenWeight, outputWeight, randomGenome,
} from '../src/sim/network.ts';
import { HIDDEN, INPUTS } from '../src/sim/config.ts';
import { presetTrack } from '../src/sim/presets.ts';
import { Rng } from '../src/sim/rng.ts';

describe('network', () => {
  it('computes a hand-worked example', () => {
    const genome = new Float64Array(GENOME_LENGTH);
    genome[hiddenWeight(2, 1)] = 2; // input 2 -> hidden 1
    genome[hiddenWeight(INPUTS, 1)] = -0.5; // hidden 1 bias
    genome[outputWeight(1, 0)] = 1.5; // hidden 1 -> steering
    genome[outputWeight(HIDDEN, 1)] = 0.3; // throttle bias
    const a = createActivations();
    a.inputs[2] = 0.75;
    forward(genome, a);
    expect(a.hidden[1]).toBeCloseTo(Math.tanh(1));
    expect(a.outputs[0]).toBeCloseTo(Math.tanh(1.5 * Math.tanh(1)));
    expect(a.outputs[1]).toBeCloseTo(Math.tanh(0.3));
  });
});

describe('genetic algorithm', () => {
  const rng = new Rng(3);
  const scored = Array.from({ length: 50 }, (_, i) => ({ genome: randomGenome(rng), fitness: i }));

  it('keeps the elites unchanged and does not alias their weights', () => {
    const next = breed(scored, 50, 0.5, new Rng(1));
    expect(next).toHaveLength(50);
    for (let i = 0; i < eliteCount(50); i++) {
      expect(next[i]).toEqual(scored[49 - i]!.genome);
      expect(next[i]).not.toBe(scored[49 - i]!.genome);
    }
  });

  it('breeds the size asked for', () => {
    expect(breed(scored, 200, 0.1, new Rng(1))).toHaveLength(200);
    expect(breed(scored, 10, 0.1, new Rng(1))).toHaveLength(10);
  });

  it('crosses over whole neurons from the two parents', () => {
    const child = crossover(new Float64Array(GENOME_LENGTH).fill(1), new Float64Array(GENOME_LENGTH).fill(2), new Rng(5));
    for (let n = 0; n < HIDDEN; n++) {
      const start = hiddenWeight(0, n);
      expect(new Set(child.subarray(start, start + INPUTS + 1)).size).toBe(1);
    }
    expect(new Set(child)).toEqual(new Set([1, 2]));
  });

  it('mutates about the requested share of weights', () => {
    const r = new Rng(9);
    let changed = 0;
    for (let i = 0; i < 100; i++) changed += mutate(new Float64Array(GENOME_LENGTH), 0.2, r).filter((w) => w !== 0).length;
    expect(changed / (100 * GENOME_LENGTH)).toBeCloseTo(0.2, 1);
    expect(mutate(new Float64Array(GENOME_LENGTH), 0, r).every((w) => w === 0)).toBe(true);
  });
});

describe('saved brains', () => {
  const brain = { genome: randomGenome(new Rng(4)), track: 'Test', generation: 12, fitness: 3500.5, bestLap: 14.2 };

  it('survive a round trip exactly', () => {
    expect(parseBrain(serialiseBrain(brain))).toEqual(brain);
    expect(parseBrain(serialiseBrain({ ...brain, bestLap: null })).bestLap).toBeNull();
  });

  it('are rejected with a clear message when invalid', () => {
    const data = JSON.parse(serialiseBrain(brain));
    expect(() => parseBrain('nope')).toThrow('not valid JSON');
    expect(() => parseBrain('null')).toThrow('not an Evolution Racers brain');
    expect(() => parseBrain('{}')).toThrow('not an Evolution Racers brain');
    expect(() => parseBrain(JSON.stringify({ ...data, layers: [3, 3, 1] }))).toThrow('different network layout');
    expect(() => parseBrain(JSON.stringify({ ...data, weights: [1, 2] }))).toThrow('damaged');
    expect(() => parseBrain(JSON.stringify({ ...data, weights: data.weights.map(() => 'x') }))).toThrow('damaged');
  });
});

describe('evolution', () => {
  it('repeats exactly for the same seed and differs for another', () => {
    const run = (seed: number) => {
      const e = new Evolution(presetTrack(0), { population: 30, seed });
      for (let i = 0; i < 3; i++) e.runGeneration();
      return e.history;
    };
    expect(run(5)).toEqual(run(5));
    expect(run(5)).not.toEqual(run(6));
  });

  it('applies a new population size from the next generation', () => {
    const e = new Evolution(presetTrack(0), { population: 20 });
    e.population = 35;
    expect(e.race.cars).toHaveLength(20);
    e.runGeneration();
    expect(e.race.cars).toHaveLength(35);
  });
});

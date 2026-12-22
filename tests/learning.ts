import { expect, it } from 'vitest';
import { Evolution } from '../src/sim/evolution.ts';
import { PRESETS, presetTrack } from '../src/sim/presets.ts';
import { Race } from '../src/sim/race.ts';

/** Trains on one preset. Each has its own test file so they run in parallel. */
export function learnsPreset(index: number): void {
  it(`learns to lap ${PRESETS[index]!.name}`, () => {
    const track = presetTrack(index);
    const evolution = new Evolution(track, { seed: 7 });
    for (let g = 0; g < 15; g++) evolution.runGeneration();
    const { history } = evolution;
    const first = history[0]!;
    const last = history[history.length - 1]!;
    expect(last.best).toBeGreaterThan(first.best * 2);
    expect(last.mean).toBeGreaterThan(first.mean * 5);
    expect(last.finished).toBeGreaterThan(0);
    // Elites are replayed unchanged, so the best score can never drop.
    for (let g = 1; g < history.length; g++) {
      expect(history[g]!.best).toBeGreaterThanOrEqual(history[g - 1]!.best);
    }
    // Replaying the champion alone gives exactly the score it was bred for.
    const replay = new Race(track, [evolution.champion!.genome]).finish().cars[0]!;
    expect(replay.fitness(track)).toBe(evolution.champion!.fitness);
  });
}

/**
 * Trains on every preset with no browser and prints the results as Markdown.
 * Each track and seed runs in its own worker thread.
 *
 *   npm run headless -- [--generations 30] [--population 100] [--mutation 0.1] [--seeds 1,2,3]
 */
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { DEFAULTS, RACE } from '../src/sim/config.ts';
import { type Champion, Evolution, type EvolutionSettings, type GenerationStats } from '../src/sim/evolution.ts';
import { PRESETS, presetTrack } from '../src/sim/presets.ts';
import { Race } from '../src/sim/race.ts';

interface Job extends EvolutionSettings {
  preset: number;
  generations: number;
}
interface Result {
  stats: GenerationStats[];
  champion: Champion;
}

function train({ preset, generations, ...settings }: Job): Result {
  const evolution = new Evolution(presetTrack(preset), settings);
  const stats = Array.from({ length: generations }, () => evolution.runGeneration());
  return { stats, champion: evolution.champion! };
}

function trainInWorker(job: Job): Promise<Result> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: job });
    worker.once('message', resolve);
    worker.once('error', reject);
  });
}

async function trainAll(jobs: readonly Job[]): Promise<Result[]> {
  const results: Result[] = [];
  let next = 0;
  const lane = async (): Promise<void> => {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await trainInWorker(jobs[i]!);
    }
  };
  await Promise.all(Array.from({ length: availableParallelism() }, lane));
  return results;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      generations: { type: 'string', default: '30' },
      population: { type: 'string', default: String(DEFAULTS.population) },
      mutation: { type: 'string', default: String(DEFAULTS.mutationRate) },
      seeds: { type: 'string', default: '1,2,3' },
    },
  });
  const generations = Number(values.generations);
  const population = Number(values.population);
  const mutationRate = Number(values.mutation);
  const seeds = values.seeds.split(',').map(Number);

  const lap = (t: number): string => (Number.isFinite(t) ? `${t.toFixed(2)}s` : '-');
  const row = (cells: (string | number)[]): void => console.log(`| ${cells.join(' | ')} |`);
  const header = (cells: string[]): void => {
    row(cells);
    row(cells.map(() => '---'));
  };

  const tracks = PRESETS.map((_, i) => presetTrack(i));
  const jobs = tracks.flatMap((_, preset) =>
    seeds.map((seed): Job => ({ preset, generations, population, mutationRate, seed })));
  const results = await trainAll(jobs);
  const shown = [...new Set([1, 5, 10, 20, generations])].filter((g) => g <= generations);
  let improved = true;

  console.log(`${population} cars, ${generations} generations, mutation rate ${mutationRate}, seeds ${seeds.join(', ')}\n`);
  const champions = tracks.map((track, t) => {
    const runs = results.slice(t * seeds.length, (t + 1) * seeds.length);
    console.log(`### ${track.name} (${Math.round(track.length)} units)\n`);
    header(['Seed', 'Generation', 'Best fitness', 'Mean', 'Median', `Finished ${RACE.targetLaps} laps`, 'Best lap']);
    runs.forEach(({ stats }, r) => {
      for (const g of shown) {
        const s = stats[g - 1]!;
        row([seeds[r]!, g, s.best.toFixed(0), s.mean.toFixed(0), s.median.toFixed(0), `${s.finished}/${population}`, lap(s.bestLap)]);
      }
      const last = stats[stats.length - 1]!;
      if (last.best <= stats[0]!.best || last.mean <= stats[0]!.mean) improved = false;
    });
    console.log();
    return runs.map((r) => r.champion).reduce((a, b) => (b.fitness > a.fitness ? b : a));
  });

  console.log('### Champions on tracks they were not trained on\n');
  header(['Trained on', ...tracks.map((t) => t.name)]);
  champions.forEach((champion, i) => {
    row([tracks[i]!.name, ...tracks.map((track) => {
      const car = new Race(track, [champion.genome]).finish().cars[0]!;
      return `${Math.min(RACE.targetLaps, car.maxProgress / track.length).toFixed(2)} laps, ${car.status}, best ${lap(car.bestLap)}`;
    })]);
  });

  console.log(improved
    ? '\nPASS: best and mean fitness improved in every run.'
    : '\nFAIL: fitness did not improve in every run.');
  process.exitCode = improved ? 0 : 1;
}

if (isMainThread) await main();
else parentPort!.postMessage(train(workerData as Job));

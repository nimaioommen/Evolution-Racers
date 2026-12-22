import { DEFAULTS } from './config.ts';
import { breed, mutate } from './genetics.ts';
import { type Genome, randomGenome } from './network.ts';
import { Race } from './race.ts';
import { Rng } from './rng.ts';
import type { Track } from './track.ts';

export interface EvolutionSettings {
  population: number;
  mutationRate: number;
  seed: number;
}

export interface GenerationStats {
  generation: number;
  best: number;
  mean: number;
  median: number;
  /** Cars that completed every lap. */
  finished: number;
  /** Fastest lap this generation, or Infinity if nobody completed one. */
  bestLap: number;
}

export interface Champion {
  genome: Genome;
  fitness: number;
  generation: number;
  bestLap: number;
}

/** Runs generation after generation on one track. */
export class Evolution {
  readonly track: Track;
  readonly seed: number;
  /** Both take effect when the next generation is bred. */
  population: number;
  mutationRate: number;

  generation = 1;
  race: Race;
  readonly history: GenerationStats[] = [];
  /** Highest-scoring car of any completed generation. */
  champion: Champion | null = null;
  private readonly rng: Rng;

  constructor(track: Track, settings: Partial<EvolutionSettings> = {}, ancestor?: Genome) {
    const { population, mutationRate, seed } = { ...DEFAULTS, ...settings };
    this.track = track;
    this.seed = seed;
    this.population = population;
    this.mutationRate = mutationRate;
    this.rng = new Rng(seed);
    const genomes = Array.from({ length: population }, (_, i) => {
      if (!ancestor) return randomGenome(this.rng);
      return i === 0 ? ancestor.slice() : mutate(ancestor.slice(), 0.3, this.rng);
    });
    this.race = new Race(track, genomes);
  }

  /** Fastest lap by any car so far, including the generation still running. */
  get bestLap(): number {
    let best = Infinity;
    for (const g of this.history) best = Math.min(best, g.bestLap);
    for (const car of this.race.cars) best = Math.min(best, car.bestLap);
    return best;
  }

  /** One fixed timestep. Returns the stats when it completes a generation. */
  step(): GenerationStats | null {
    this.race.step();
    return this.race.over ? this.advance() : null;
  }

  runGeneration(): GenerationStats {
    for (;;) {
      const stats = this.step();
      if (stats) return stats;
    }
  }

  private advance(): GenerationStats {
    const { cars } = this.race;
    const scored = cars
      .map((car) => ({ car, genome: car.genome, fitness: car.fitness(this.track) }))
      .sort((a, b) => b.fitness - a.fitness);
    const top = scored[0]!;
    const mid = scored.length >> 1;
    const stats: GenerationStats = {
      generation: this.generation,
      best: top.fitness,
      mean: scored.reduce((sum, s) => sum + s.fitness, 0) / scored.length,
      median: scored.length % 2 ? scored[mid]!.fitness : (scored[mid - 1]!.fitness + scored[mid]!.fitness) / 2,
      finished: cars.filter((c) => c.status === 'finished').length,
      bestLap: Math.min(...cars.map((c) => c.bestLap)),
    };
    this.history.push(stats);
    if (!this.champion || top.fitness > this.champion.fitness) {
      this.champion = {
        genome: top.genome.slice(),
        fitness: top.fitness,
        generation: this.generation,
        bestLap: top.car.bestLap,
      };
    }
    this.race = new Race(this.track, breed(scored, this.population, this.mutationRate, this.rng));
    this.generation++;
    return stats;
  }
}

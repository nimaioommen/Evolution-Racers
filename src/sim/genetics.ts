import { GENETICS, HIDDEN, INPUTS } from './config.ts';
import { GENOME_LENGTH, type Genome, OUTPUT_OFFSET } from './network.ts';
import type { Rng } from './rng.ts';

export interface Scored {
  genome: Genome;
  fitness: number;
}

/** Best of a few random picks: favours fit parents without letting one take over. */
export function tournament(ranked: readonly Scored[], rng: Rng): Genome {
  let best = ranked[rng.int(ranked.length)]!;
  for (let i = 1; i < GENETICS.tournamentSize; i++) {
    const rival = ranked[rng.int(ranked.length)]!;
    if (rival.fitness > best.fitness) best = rival;
  }
  return best.genome;
}

/**
 * Builds a child neuron by neuron, taking each neuron's whole set of incoming
 * weights from one parent, because those weights only make sense together.
 */
export function crossover(a: Genome, b: Genome, rng: Rng): Genome {
  const child = new Float64Array(GENOME_LENGTH);
  for (let g = 0; g < GENOME_LENGTH;) {
    const size = g < OUTPUT_OFFSET ? INPUTS + 1 : HIDDEN + 1;
    const parent = rng.next() < 0.5 ? a : b;
    child.set(parent.subarray(g, g + size), g);
    g += size;
  }
  return child;
}

/** Changes each weight with probability `rate`, in place. */
export function mutate(genome: Genome, rate: number, rng: Rng): Genome {
  for (let i = 0; i < genome.length; i++) {
    if (rng.next() >= rate) continue;
    genome[i] = rng.next() < GENETICS.mutationResetChance
      ? rng.gaussian()
      : genome[i]! + rng.gaussian() * GENETICS.mutationSigma;
  }
  return genome;
}

export function eliteCount(population: number): number {
  return Math.min(population, Math.max(GENETICS.minElites, Math.round(population * GENETICS.eliteFraction)));
}

/** The next generation: the best few unchanged, then mutated children. */
export function breed(scored: readonly Scored[], size: number, mutationRate: number, rng: Rng): Genome[] {
  const ranked = [...scored].sort((a, b) => b.fitness - a.fitness);
  const next = ranked.slice(0, Math.min(size, eliteCount(size))).map((s) => s.genome.slice());
  while (next.length < size) {
    const mother = tournament(ranked, rng);
    const child = rng.next() < GENETICS.crossoverChance
      ? crossover(mother, tournament(ranked, rng), rng)
      : mother.slice();
    next.push(mutate(child, mutationRate, rng));
  }
  return next;
}

import { GENOME_LENGTH, type Genome, LAYERS } from './network.ts';

const FORMAT = 'evolution-racers-brain';

/** A trained network plus where it came from. */
export interface Brain {
  genome: Genome;
  track: string;
  generation: number;
  fitness: number;
  /** Seconds, or null if it never completed a lap. */
  bestLap: number | null;
}

export function serialiseBrain(brain: Brain): string {
  const { genome, ...about } = brain;
  return JSON.stringify({ format: FORMAT, version: 1, layers: LAYERS, ...about, weights: [...genome] }, null, 2);
}

/** Reads a saved brain, throwing an Error with a readable message if it is not one. */
export function parseBrain(text: string): Brain {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (data?.format !== FORMAT) throw new Error('That file is not an Evolution Racers brain.');
  if (data.version !== 1 || JSON.stringify(data.layers) !== JSON.stringify(LAYERS)) {
    throw new Error('That brain was made for a different network layout.');
  }
  const weights = data.weights;
  if (!Array.isArray(weights) || weights.length !== GENOME_LENGTH || !weights.every(Number.isFinite)) {
    throw new Error('That brain file is damaged: its weights are missing or invalid.');
  }
  return {
    genome: Float64Array.from(weights as number[]),
    track: typeof data.track === 'string' ? data.track : 'Unknown track',
    generation: finiteOr(data.generation, 0),
    fitness: finiteOr(data.fitness, 0),
    bestLap: typeof data.bestLap === 'number' && data.bestLap > 0 ? data.bestLap : null,
  };
}

const finiteOr = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

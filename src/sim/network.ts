import { HIDDEN, INPUTS, OUTPUTS } from './config.ts';
import type { Rng } from './rng.ts';

/** Every weight and bias of one brain in a flat list. */
export type Genome = Float64Array<ArrayBuffer>;

/** Inputs -> one tanh hidden layer -> tanh outputs, each layer with biases. */
export const LAYERS = [INPUTS, HIDDEN, OUTPUTS] as const;
export const GENOME_LENGTH = (INPUTS + 1) * HIDDEN + (HIDDEN + 1) * OUTPUTS;
export const OUTPUT_OFFSET = (INPUTS + 1) * HIDDEN;

/** Values of every neuron, kept so the dashboard can show the network live. */
export interface Activations {
  readonly inputs: Float64Array;
  readonly hidden: Float64Array;
  readonly outputs: Float64Array;
}

export function createActivations(): Activations {
  return {
    inputs: new Float64Array(INPUTS),
    hidden: new Float64Array(HIDDEN),
    outputs: new Float64Array(OUTPUTS),
  };
}

/** Position of the weight from `from` into neuron `to` of a layer; the bias sits last. */
export const hiddenWeight = (from: number, to: number): number => to * (INPUTS + 1) + from;
export const outputWeight = (from: number, to: number): number =>
  OUTPUT_OFFSET + to * (HIDDEN + 1) + from;

export function forward(genome: Genome, a: Activations): void {
  layer(genome, 0, a.inputs, a.hidden);
  layer(genome, OUTPUT_OFFSET, a.hidden, a.outputs);
}

function layer(genome: Genome, offset: number, input: Float64Array, output: Float64Array): void {
  let g = offset;
  for (let to = 0; to < output.length; to++) {
    let sum = 0;
    for (let from = 0; from < input.length; from++) sum += genome[g++]! * input[from]!;
    sum += genome[g++]!; // bias
    output[to] = Math.tanh(sum);
  }
}

export function randomGenome(rng: Rng): Genome {
  return Float64Array.from({ length: GENOME_LENGTH }, () => rng.gaussian());
}

/** All tunable simulation constants. Distances are world units, times are seconds. */

export const WORLD_WIDTH = 1200;
export const WORLD_HEIGHT = 720;

/** The simulation only ever advances in steps of exactly this length. */
export const DT = 1 / 60;

export const TRACK = {
  /** Distance between neighbouring centreline samples. */
  spacing: 8,
  defaultHalfWidth: 32,
  minHalfWidth: 24,
  maxHalfWidth: 44,
} as const;

export const CAR = {
  length: 16,
  width: 8,
  maxSpeed: 320,
  maxReverse: 40,
  acceleration: 220,
  braking: 420,
  /** Speed lost per second as a fraction of speed; balances acceleration near maxSpeed. */
  drag: 0.68,
  /** Tightest curvature the front wheels allow (1 / radius). */
  maxCurvature: 1 / 26,
  /** Tyre grip: sideways acceleration limit, so fast cars understeer. */
  maxLateral: 480,
} as const;

/** Sensor directions relative to the car's nose, in radians. Negative is left. */
export const SENSOR_ANGLES: readonly number[] = [-80, -45, -20, 0, 20, 45, 80].map(
  (deg) => (deg * Math.PI) / 180,
);
export const SENSOR_RANGE = 220;

export const INPUTS = SENSOR_ANGLES.length + 1;
export const HIDDEN = 8;
export const OUTPUTS = 2;

export const RACE = {
  /** A car that completes this many laps has finished. */
  targetLaps: 3,
  /** Every `stallWindow` seconds a car must reach at least `stallDistance` of new track. */
  stallWindow: 2,
  stallDistance: 60,
  /** The generation is stopped once a car averaging this speed would have finished. */
  minAverageSpeed: 80,
} as const;

export const GENETICS = {
  eliteFraction: 0.04,
  minElites: 2,
  tournamentSize: 4,
  crossoverChance: 0.7,
  /** Standard deviation of a mutation nudge. */
  mutationSigma: 0.35,
  /** Share of mutations that replace the weight instead of nudging it. */
  mutationResetChance: 0.05,
} as const;

export const DEFAULTS = {
  population: 100,
  mutationRate: 0.1,
  seed: 7,
} as const;

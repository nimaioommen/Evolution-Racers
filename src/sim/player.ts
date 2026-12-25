import { Car } from './car.ts';
import { DT } from './config.ts';
import { GENOME_LENGTH } from './network.ts';
import type { Track } from './track.ts';

/** How fast the wheel turns towards where the player asks, per second. */
const STEERING_RATE = 7;
/** Seconds a player waits after hitting a wall. */
const CRASH_DELAY = 0.7;

/**
 * A car driven by a person. It obeys the same physics as the evolved cars, but
 * a crash costs time instead of ending the race.
 */
export class PlayerCar extends Car {
  /** What the player is asking for, each from -1 to 1. */
  readonly input = { steering: 0, throttle: 0 };
  crashes = 0;
  private wheel = 0;
  private waitUntil = 0;

  constructor(track: Track) {
    super(new Float64Array(GENOME_LENGTH), track);
  }

  protected override control(time: number): void {
    if (time < this.waitUntil) return;
    // Keys are all or nothing, so ease the wheel over rather than snapping it.
    const change = this.input.steering - this.wheel;
    const limit = STEERING_RATE * DT;
    this.wheel += Math.max(-limit, Math.min(limit, change));
    this.drive(this.wheel, this.input.throttle);
  }

  protected override crash(track: Track, time: number): void {
    this.crashes++;
    this.waitUntil = time + CRASH_DELAY;
    this.wheel = 0;
    this.speed = 0;
    const pose = track.poseAt(this.arc);
    this.x = this.previousX = pose.x;
    this.y = this.previousY = pose.y;
    this.heading = this.previousHeading = pose.heading;
    this.sense(track);
  }

  protected override hasStalled(): boolean {
    return false;
  }
}

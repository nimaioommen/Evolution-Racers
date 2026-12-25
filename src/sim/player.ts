import { Car } from './car.ts';
import { CAR, DT } from './config.ts';
import { GENOME_LENGTH } from './network.ts';
import type { Track } from './track.ts';

/** How fast the wheel turns towards where the player asks, per second. */
const STEERING_RATE = 6;
/** Quickest the player can turn, in radians per second. Keys are too blunt for more. */
const MAX_TURN = 2.6;
/** How strongly the car lines up with the track while no steering is held, per second. */
const STRAIGHTEN = 1.6;
/** Share of speed kept after scraping a wall. */
const SCRAPE = 0.45;

/**
 * A car driven by a person. It has the same engine, brakes and grip as the
 * evolved cars, with help for steering by keyboard: hitting a wall costs speed
 * instead of ending the race, and letting go of the wheel straightens the car.
 */
export class PlayerCar extends Car {
  /** What the player is asking for, each from -1 to 1. */
  readonly input = { steering: 0, throttle: 0 };
  /** Separate times the car has hit a wall. */
  scrapes = 0;
  private readonly circuit: Track;
  private wheel = 0;
  private lastScrape = -Infinity;

  constructor(track: Track) {
    super(new Float64Array(GENOME_LENGTH), track);
    this.circuit = track;
  }

  protected override control(): void {
    // Keys are all or nothing, so ease the wheel over rather than snapping it.
    const change = this.input.steering - this.wheel;
    const limit = STEERING_RATE * DT;
    this.wheel += Math.max(-limit, Math.min(limit, change));
    if (this.input.steering === 0 && this.speed > 0) {
      const off = angleBetween(this.heading, this.circuit.poseAt(this.arc).heading);
      if (Math.abs(off) < 1) this.heading += off * STRAIGHTEN * DT;
    }
    const speed = Math.abs(this.speed);
    const fullLock = speed * Math.min(CAR.maxCurvature, CAR.maxLateral / Math.max(1, speed * speed));
    this.drive(this.wheel * Math.min(1, MAX_TURN / Math.max(fullLock, 0.01)), this.input.throttle);
  }

  /** Slides along the wall: slower, back inside the track and pointing the right way. */
  protected override crash(track: Track, time: number): void {
    if (time - this.lastScrape > 0.5) this.scrapes++;
    this.lastScrape = time;
    this.speed *= SCRAPE;
    this.wheel = 0;
    const pose = track.poseAt(this.arc);
    const nx = -Math.sin(pose.heading);
    const ny = Math.cos(pose.heading);
    const side = Math.sign((this.x - pose.x) * nx + (this.y - pose.y) * ny) || 1;
    this.heading = pose.heading;
    this.previousHeading = pose.heading;
    // Ease back from the wall until the whole body is clear of it.
    let offset = track.halfWidth - CAR.width / 2;
    do {
      offset -= 1;
      this.x = pose.x + nx * side * offset;
      this.y = pose.y + ny * side * offset;
    } while (offset > 0 && this.collides(track));
    this.sense(track);
  }

  protected override hasStalled(): boolean {
    return false;
  }
}

/** Signed turn from one heading to another, the short way round. */
function angleBetween(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

import { CAR, DT, RACE, SENSOR_ANGLES, SENSOR_RANGE } from './config.ts';
import { type Activations, createActivations, forward, type Genome } from './network.ts';
import type { Track } from './track.ts';

export type CarStatus = 'racing' | 'finished' | 'crashed' | 'stalled' | 'timeout';

const DIAGONAL = Math.hypot(CAR.length, CAR.width) / 2;
const CORNER = Math.atan2(CAR.width, CAR.length);

export class Car {
  readonly genome: Genome;
  readonly net: Activations = createActivations();
  /** Distance to the wall along each sensor, up to SENSOR_RANGE. */
  readonly sensors = new Float64Array(SENSOR_ANGLES.length);
  status: CarStatus = 'racing';
  x: number;
  y: number;
  heading: number;
  /** Pose before the latest step, so drawing can glide between fixed steps. */
  previousX: number;
  previousY: number;
  previousHeading: number;
  speed = 0;
  steering = 0;
  throttle = 0;

  /** Net distance travelled round the lap. Goes down when driving backwards. */
  progress = 0;
  /** Furthest `progress` ever reached; the only distance that scores. */
  maxProgress = 0;
  laps = 0;
  bestLap = Infinity;
  /** When the car last crossed the line: its finishing time once finished. */
  lapStart = 0;
  protected arc = 0;
  private segment = 0;
  private checkpointTime = 0;
  private checkpointProgress = 0;

  constructor(genome: Genome, track: Track) {
    this.genome = genome;
    const start = track.centre[0]!;
    this.x = start.x;
    this.y = start.y;
    this.heading = track.startHeading;
    this.previousX = this.x;
    this.previousY = this.y;
    this.previousHeading = this.heading;
    this.sense(track);
  }

  /** One fixed timestep. `time` is the race clock at the end of the step. */
  step(track: Track, time: number): void {
    this.previousX = this.x;
    this.previousY = this.y;
    this.previousHeading = this.heading;
    if (this.status !== 'racing') return;
    this.control(time);
    this.track(track, time);
    if (this.collides(track)) {
      this.crash(track, time);
      return;
    }
    if (this.laps >= RACE.targetLaps) {
      this.status = 'finished';
      return;
    }
    if (this.hasStalled(time)) {
      this.status = 'stalled';
      return;
    }
    this.sense(track);
  }

  /** Decides the controls for this step and applies them. */
  protected control(_time: number): void {
    forward(this.genome, this.net);
    this.drive(this.net.outputs[0]!, this.net.outputs[1]!);
  }

  protected crash(_track: Track, _time: number): void {
    this.status = 'crashed';
  }

  protected hasStalled(time: number): boolean {
    if (time - this.checkpointTime < RACE.stallWindow) return false;
    if (this.maxProgress - this.checkpointProgress < RACE.stallDistance) return true;
    this.checkpointTime = time;
    this.checkpointProgress = this.maxProgress;
    return false;
  }

  /** Moves the car. Both controls run from -1 to 1 (left/right, brake/accelerate). */
  drive(steering: number, throttle: number): void {
    this.steering = steering;
    this.throttle = throttle;
    const force = throttle * (throttle < 0 && this.speed > 0 ? CAR.braking : CAR.acceleration);
    this.speed += (force - CAR.drag * this.speed) * DT;
    this.speed = Math.max(-CAR.maxReverse, Math.min(CAR.maxSpeed, this.speed));
    // Grip limits how hard the car can turn, so corners must be taken slower.
    const grip = CAR.maxLateral / Math.max(1, this.speed * this.speed);
    const curvature = steering * Math.min(CAR.maxCurvature, grip);
    this.heading += this.speed * curvature * DT;
    this.x += Math.cos(this.heading) * this.speed * DT;
    this.y += Math.sin(this.heading) * this.speed * DT;
  }

  /** Updates progress and lap times from the car's position. */
  track(track: Track, time: number): void {
    const at = track.projectNear(this.x, this.y, this.segment);
    const delta = track.arcDelta(this.arc, at.s);
    this.segment = at.index;
    this.arc = at.s;
    this.progress += delta;
    if (this.progress <= this.maxProgress) return;
    this.maxProgress = this.progress;
    const line = (this.laps + 1) * track.length;
    if (this.maxProgress >= line) {
      // Work out when within the step the line was crossed.
      const crossed = time - DT * Math.min(1, (this.progress - line) / delta);
      this.bestLap = Math.min(this.bestLap, crossed - this.lapStart);
      this.lapStart = crossed;
      this.laps++;
    }
  }

  collides(track: Track): boolean {
    const { offset } = track.projectNear(this.x, this.y, this.segment);
    // Skip the exact test for cars too central for any corner to reach a wall.
    if (offset < track.halfWidth - DIAGONAL - 2) return false;
    // The offset test catches a car that is somehow wholly beyond a wall.
    return offset > track.halfWidth || track.walls.hitsPolygon(this.corners());
  }

  /** The body's four corners as a flat x, y list. */
  corners(): number[] {
    const out: number[] = [];
    for (const angle of [CORNER, Math.PI - CORNER, Math.PI + CORNER, -CORNER]) {
      out.push(
        this.x + Math.cos(this.heading + angle) * DIAGONAL,
        this.y + Math.sin(this.heading + angle) * DIAGONAL,
      );
    }
    return out;
  }

  sense(track: Track): void {
    for (let i = 0; i < SENSOR_ANGLES.length; i++) {
      const angle = this.heading + SENSOR_ANGLES[i]!;
      const d = track.walls.raycast(this.x, this.y, Math.cos(angle), Math.sin(angle), SENSOR_RANGE);
      this.sensors[i] = d;
      this.net.inputs[i] = d / SENSOR_RANGE;
    }
    this.net.inputs[SENSOR_ANGLES.length] = this.speed / CAR.maxSpeed;
  }

  /**
   * 1000 points per lap of new track covered, plus a bonus for the fastest lap:
   * 1000 for averaging top speed along the centreline, half that for half the
   * speed, and nothing until a lap is completed.
   */
  fitness(track: Track): number {
    const laps = Math.min(RACE.targetLaps, this.maxProgress / track.length);
    const bonus = this.laps > 0 ? track.length / CAR.maxSpeed / this.bestLap : 0;
    return 1000 * (laps + bonus);
  }
}

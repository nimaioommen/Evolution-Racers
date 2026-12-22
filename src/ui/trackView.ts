import type { Car } from '../sim/car.ts';
import { CAR, SENSOR_ANGLES, SENSOR_RANGE, WORLD_HEIGHT, WORLD_WIDTH } from '../sim/config.ts';
import type { Point } from '../sim/geometry.ts';
import type { Race } from '../sim/race.ts';
import type { Track } from '../sim/track.ts';
import { COLOURS, fitCanvas } from './canvas.ts';

export interface Sketch {
  points: readonly Point[];
  halfWidth: number;
  /** Set once the stroke has been rejected; `at` marks where it went wrong. */
  rejected: boolean;
  at?: Point | undefined;
  /** The pen is close enough to the start to finish the loop. */
  closing: boolean;
}

/** Draws the circuit and cars. Only ever reads the simulation. */
export class TrackView {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  /** The track itself never changes, so it is painted once and reused. */
  private readonly backdrop = document.createElement('canvas');
  private backdropTrack: Track | null = null;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  /** Converts a pointer position on the page to world coordinates. */
  toWorld(clientX: number, clientY: number): Point {
    const box = this.canvas.getBoundingClientRect();
    const dpr = this.canvas.width / box.width;
    return {
      x: ((clientX - box.left) * dpr - this.offsetX) / this.scale,
      y: ((clientY - box.top) * dpr - this.offsetY) / this.scale,
    };
  }

  drawRace(race: Race, leader: Car): void {
    const resized = this.resize();
    if (resized || this.backdropTrack !== race.track) this.paintBackdrop(race.track);
    const { ctx } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.backdrop, 0, 0);
    this.useWorld(ctx);

    for (const car of race.cars) {
      if (car.status === 'crashed' || car.status === 'stalled') this.drawCar(car, '#7d4a4a', 0.45);
    }
    if (leader.status === 'racing') this.drawSensors(leader);
    for (const car of race.cars) {
      if (car !== leader && (car.status === 'racing' || car.status === 'finished')) {
        this.drawCar(car, '#c9d2dc', 0.7);
      }
    }
    this.drawCar(leader, COLOURS.best, 1, 1.25);
  }

  drawSketch(sketch: Sketch): void {
    this.resize();
    this.backdropTrack = null;
    const { ctx } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.useWorld(ctx);
    ctx.fillStyle = '#14181d';
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    ctx.strokeStyle = '#1e242b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= WORLD_WIDTH; x += 60) { ctx.moveTo(x, 0); ctx.lineTo(x, WORLD_HEIGHT); }
    for (let y = 0; y <= WORLD_HEIGHT; y += 60) { ctx.moveTo(0, y); ctx.lineTo(WORLD_WIDTH, y); }
    ctx.stroke();

    const { points } = sketch;
    const start = points[0];
    if (!start) return;
    ctx.lineJoin = ctx.lineCap = 'round';
    trace(ctx, points, false);
    ctx.strokeStyle = '#2b323a';
    ctx.lineWidth = sketch.halfWidth * 2;
    ctx.stroke();
    ctx.strokeStyle = sketch.rejected ? COLOURS.danger : COLOURS.text;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(start.x, start.y, sketch.closing ? 16 : 9, 0, Math.PI * 2);
    ctx.fillStyle = sketch.closing ? COLOURS.best : COLOURS.text;
    ctx.fill();
    if (sketch.at) {
      ctx.beginPath();
      ctx.arc(sketch.at.x, sketch.at.y, 24, 0, Math.PI * 2);
      ctx.strokeStyle = COLOURS.danger;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  }

  private resize(): boolean {
    const changed = fitCanvas(this.canvas);
    const { width, height } = this.canvas;
    this.scale = Math.min(width / WORLD_WIDTH, height / WORLD_HEIGHT);
    this.offsetX = (width - WORLD_WIDTH * this.scale) / 2;
    this.offsetY = (height - WORLD_HEIGHT * this.scale) / 2;
    return changed;
  }

  private useWorld(ctx: CanvasRenderingContext2D): void {
    ctx.setTransform(this.scale, 0, 0, this.scale, this.offsetX, this.offsetY);
  }

  private paintBackdrop(track: Track): void {
    this.backdropTrack = track;
    this.backdrop.width = this.canvas.width;
    this.backdrop.height = this.canvas.height;
    const ctx = this.backdrop.getContext('2d')!;
    ctx.fillStyle = '#0f1216';
    ctx.fillRect(0, 0, this.backdrop.width, this.backdrop.height);
    this.useWorld(ctx);
    ctx.lineJoin = 'round';

    // Run-off, then asphalt.
    trace(ctx, track.centre, true);
    ctx.strokeStyle = '#181d22';
    ctx.lineWidth = track.halfWidth * 2 + 26;
    ctx.stroke();
    ctx.strokeStyle = '#2a3037';
    ctx.lineWidth = track.halfWidth * 2;
    ctx.stroke();

    ctx.strokeStyle = '#a4adb8';
    ctx.lineWidth = 2;
    for (const side of [track.left, track.right]) {
      trace(ctx, side, true);
      ctx.stroke();
    }

    // Kerbs wherever the track bends.
    const n = track.centre.length;
    ctx.lineWidth = 5;
    for (let i = 0; i < n; i++) {
      if (Math.abs(track.curvature[i]!) < 1 / 130) continue;
      ctx.strokeStyle = i % 4 < 2 ? '#d8423f' : '#e9ecef';
      for (const side of [track.left, track.right]) {
        const a = side[i]!;
        const b = side[(i + 1) % n]!;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    // Chequered start line and direction chevrons.
    const start = track.centre[0]!;
    ctx.save();
    ctx.translate(start.x, start.y);
    ctx.rotate(track.startHeading);
    const squares = 8;
    const size = (track.halfWidth * 2) / squares;
    for (let row = 0; row < squares; row++) {
      for (let col = 0; col < 2; col++) {
        ctx.fillStyle = (row + col) % 2 ? '#eef1f4' : '#14171c';
        ctx.fillRect((col - 1) * size, row * size - track.halfWidth, size, size);
      }
    }
    ctx.strokeStyle = '#69737e';
    ctx.lineWidth = 3;
    for (const x of [26, 38, 50]) {
      ctx.beginPath();
      ctx.moveTo(x, -8);
      ctx.lineTo(x + 7, 0);
      ctx.lineTo(x, 8);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawSensors(car: Car): void {
    const { ctx } = this;
    ctx.lineWidth = 1.5;
    SENSOR_ANGLES.forEach((angle, i) => {
      const d = car.sensors[i]!;
      const x = car.x + Math.cos(car.heading + angle) * d;
      const y = car.y + Math.sin(car.heading + angle) * d;
      ctx.strokeStyle = 'rgb(152 135 239 / 0.65)';
      ctx.beginPath();
      ctx.moveTo(car.x, car.y);
      ctx.lineTo(x, y);
      ctx.stroke();
      if (d < SENSOR_RANGE) {
        ctx.fillStyle = COLOURS.text;
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  private drawCar(car: Car, colour: string, alpha: number, size = 1): void {
    const { ctx } = this;
    const l = CAR.length * size;
    const w = CAR.width * size;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(car.x, car.y);
    ctx.rotate(car.heading);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.roundRect(-l / 2, -w / 2, l, w, [w * 0.2, w * 0.45, w * 0.45, w * 0.2]);
    ctx.fill();
    ctx.fillStyle = '#14171c';
    ctx.fillRect(-l * 0.12, -w * 0.3, l * 0.24, w * 0.6); // cockpit
    ctx.restore();
  }
}

function trace(ctx: CanvasRenderingContext2D, points: readonly Point[], closed: boolean): void {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  if (closed) ctx.closePath();
}

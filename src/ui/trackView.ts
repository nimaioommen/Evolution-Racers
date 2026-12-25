import type { Car } from '../sim/car.ts';
import { CAR, SENSOR_ANGLES, SENSOR_RANGE, WORLD_HEIGHT, WORLD_WIDTH } from '../sim/config.ts';
import type { Point } from '../sim/geometry.ts';
import type { TracePoint } from '../sim/lapTrace.ts';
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

export interface Scene {
  track: Track;
  cars: readonly Car[];
  /** The car drawn in purple with its sensors showing. */
  leader: Car;
  /** The human driver, if there is one. */
  player?: Car | undefined;
  /** Fastest lap to paint on the track, or null for none. */
  line: readonly TracePoint[] | null;
  /** How far between the last two steps to draw, from 0 to 1. */
  blend: number;
}

interface Pose extends Point {
  heading: number;
}

/** Draws the circuit and cars. Only ever reads the simulation. */
export class TrackView {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  /** The track itself never changes, so it is painted once and reused. */
  private readonly backdrop = document.createElement('canvas');
  private backdropTrack: Track | null = null;
  private backdropLine: Scene['line'] = null;
  /** Car pictures by colour, redrawn when the size on screen changes. */
  private readonly sprites = new Map<string, HTMLCanvasElement>();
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

  draw(scene: Scene): void {
    const { track, cars, leader, player, line, blend } = scene;
    const resized = this.resize();
    if (resized || this.backdropTrack !== track || this.backdropLine !== line) this.paintBackdrop(track, line);
    const { ctx } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.backdrop, 0, 0);
    this.useWorld(ctx);

    ctx.globalAlpha = 0.5;
    for (const car of cars) {
      if (car.status === 'crashed' || car.status === 'stalled') this.drawCar('#7d4a4a', car);
    }
    ctx.globalAlpha = 1;
    const leaderPose = pose(leader, blend);
    if (leader.status === 'racing') this.drawSensors(track, leaderPose);
    ctx.globalAlpha = 0.8;
    for (const car of cars) {
      if (car !== leader && car !== player && (car.status === 'racing' || car.status === 'finished')) {
        this.drawCar('#c9d2dc', pose(car, blend), 1.15);
      }
    }
    ctx.globalAlpha = 1;
    this.drawCar(COLOURS.best, leaderPose, player ? 1.6 : 1.4);
    if (player) this.drawCar(COLOURS.player, pose(player, blend), 1.6);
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
    if (changed) this.sprites.clear();
    const { width, height } = this.canvas;
    this.scale = Math.min(width / WORLD_WIDTH, height / WORLD_HEIGHT);
    this.offsetX = (width - WORLD_WIDTH * this.scale) / 2;
    this.offsetY = (height - WORLD_HEIGHT * this.scale) / 2;
    return changed;
  }

  private useWorld(ctx: CanvasRenderingContext2D): void {
    ctx.setTransform(this.scale, 0, 0, this.scale, this.offsetX, this.offsetY);
  }

  private paintBackdrop(track: Track, line: Scene['line']): void {
    this.backdropTrack = track;
    this.backdropLine = line;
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

    if (line) this.paintLine(ctx, line);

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

  /** The racing line, darker where it is slow and brighter where it is fast. */
  private paintLine(ctx: CanvasRenderingContext2D, line: readonly TracePoint[]): void {
    const speeds = line.map((p) => p.speed);
    const slow = Math.min(...speeds);
    const range = Math.max(1, Math.max(...speeds) - slow);
    ctx.save();
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    const stride = 3;
    for (let i = 0; i + stride < line.length; i += stride) {
      const a = line[i]!;
      const b = line[i + stride]!;
      const t = (a.speed - slow) / range;
      ctx.strokeStyle = `rgb(${mix(SLOW, FAST, t).join(' ')})`;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawSensors(track: Track, from: Pose): void {
    const { ctx } = this;
    ctx.lineWidth = 1.5;
    for (const angle of SENSOR_ANGLES) {
      const dx = Math.cos(from.heading + angle);
      const dy = Math.sin(from.heading + angle);
      // Cast again from the drawn pose so the dots sit exactly on the wall.
      const d = track.walls.raycast(from.x, from.y, dx, dy, SENSOR_RANGE);
      const x = from.x + dx * d;
      const y = from.y + dy * d;
      ctx.strokeStyle = 'rgb(152 135 239 / 0.65)';
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(x, y);
      ctx.stroke();
      if (d < SENSOR_RANGE) {
        ctx.fillStyle = COLOURS.text;
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawCar(colour: string, at: Pose, size = 1): void {
    const { ctx } = this;
    const sprite = this.sprite(colour);
    const l = CAR.length * SPRITE_ROOM * size;
    const w = CAR.width * SPRITE_ROOM * size;
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(at.heading);
    ctx.drawImage(sprite, -l / 2, -w / 2, l, w);
    ctx.restore();
  }

  /** A single-seater seen from above, nose pointing right. */
  private sprite(colour: string): HTMLCanvasElement {
    const cached = this.sprites.get(colour);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    const detail = Math.max(2, this.scale * 2.5);
    canvas.width = Math.ceil(CAR.length * SPRITE_ROOM * detail);
    canvas.height = Math.ceil(CAR.width * SPRITE_ROOM * detail);
    const ctx = canvas.getContext('2d')!;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale((CAR.length * detail) / 100, (CAR.width * detail) / 50); // body is 100 by 50
    ctx.fillStyle = '#07080a';
    for (const x of [-42, 18]) for (const y of [-27, 15]) ctx.fillRect(x, y, 24, 12); // wheels
    ctx.fillStyle = colour;
    ctx.fillRect(-52, -22, 10, 44); // rear wing
    ctx.fillRect(43, -22, 9, 44); // front wing
    ctx.beginPath();
    ctx.moveTo(48, -7);
    ctx.lineTo(48, 7);
    ctx.lineTo(16, 13);
    ctx.lineTo(8, 22);
    ctx.lineTo(-18, 22);
    ctx.lineTo(-46, 13);
    ctx.lineTo(-46, -13);
    ctx.lineTo(-18, -22);
    ctx.lineTo(8, -22);
    ctx.lineTo(16, -13);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#07080a';
    ctx.beginPath();
    ctx.ellipse(-3, 0, 12, 8, 0, 0, Math.PI * 2); // cockpit
    ctx.fill();
    this.sprites.set(colour, canvas);
    return canvas;
  }
}

/** Sprites are drawn a little larger than the body so nothing is clipped. */
const SPRITE_ROOM = 1.12;
const SLOW = [74, 62, 140] as const;
const FAST = [214, 205, 255] as const;

const mix = (a: readonly number[], b: readonly number[], t: number): number[] =>
  a.map((v, i) => Math.round(v + (b[i]! - v) * t));

function pose(car: Car, blend: number): Pose {
  return {
    x: car.previousX + (car.x - car.previousX) * blend,
    y: car.previousY + (car.y - car.previousY) * blend,
    heading: car.previousHeading + (car.heading - car.previousHeading) * blend,
  };
}

function trace(ctx: CanvasRenderingContext2D, points: readonly Point[], closed: boolean): void {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  if (closed) ctx.closePath();
}

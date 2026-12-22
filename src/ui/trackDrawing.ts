import { distance, pathLength, type Point } from '../sim/geometry.ts';
import { buildTrack, type Track } from '../sim/track.ts';
import type { Sketch, TrackView } from './trackView.ts';

interface Handlers {
  onTrack(track: Track, points: readonly Point[]): void;
  /** Called with a message on rejection, or null when a new stroke starts. */
  onProblem(message: string | null): void;
}

const NAME = 'My track';

/** Turns pointer strokes on the canvas into a track. */
export class TrackDrawing {
  active = false;
  private sketch: Sketch = { points: [], halfWidth: 30, rejected: false, closing: false };
  private points: Point[] = [];
  private pointer: number | null = null;
  private readonly handlers: Handlers;

  constructor(canvas: HTMLCanvasElement, view: TrackView, handlers: Handlers) {
    this.handlers = handlers;
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || e.button !== 0 || this.pointer !== null) return;
      this.pointer = e.pointerId;
      canvas.setPointerCapture(e.pointerId);
      this.points = [view.toWorld(e.clientX, e.clientY)];
      this.sketch = { ...this.sketch, points: this.points, rejected: false, at: undefined, closing: false };
      handlers.onProblem(null);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.pointer) return;
      const p = view.toWorld(e.clientX, e.clientY);
      if (distance(p, this.points[this.points.length - 1]!) < 3) return;
      this.points.push(p);
      this.sketch.closing = distance(p, this.points[0]!) < 45 && pathLength(this.points, false) > 600;
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== this.pointer) return;
      this.pointer = null;
      if (this.active) this.finish();
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  get current(): Sketch {
    return this.sketch;
  }

  open(halfWidth: number): void {
    this.active = true;
    this.points = [];
    this.sketch = { points: this.points, halfWidth, rejected: false, closing: false };
  }

  close(): void {
    this.active = false;
    this.pointer = null;
  }

  /** Changes the width, and retries a rejected stroke in case it now fits. */
  setHalfWidth(halfWidth: number): void {
    this.sketch.halfWidth = halfWidth;
    if (this.sketch.rejected) this.finish();
  }

  private finish(): void {
    const result = buildTrack(NAME, this.points, this.sketch.halfWidth);
    if (result.ok) {
      this.handlers.onTrack(result.track, this.points);
    } else {
      this.sketch = { ...this.sketch, rejected: true, at: result.at, closing: false };
      this.handlers.onProblem(result.message);
    }
  }
}

/** The drawn track, saved so it survives a reload. */
export function serialiseDrawing(points: readonly Point[], halfWidth: number): string {
  return JSON.stringify({ halfWidth, points: points.map((p) => [Math.round(p.x), Math.round(p.y)]) });
}

export function parseDrawing(text: string | null): Track | null {
  if (!text) return null;
  try {
    const data = JSON.parse(text) as { halfWidth: number; points: [number, number][] };
    const result = buildTrack(NAME, data.points.map(([x, y]) => ({ x, y })), Number(data.halfWidth));
    return result.ok ? result.track : null;
  } catch {
    return null;
  }
}

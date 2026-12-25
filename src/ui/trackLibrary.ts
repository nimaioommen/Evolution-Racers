import type { Point } from '../sim/geometry.ts';
import { PRESETS, presetTrack } from '../sim/presets.ts';
import { buildTrack, type Track } from '../sim/track.ts';
import { storage } from './dom.ts';

const KEY = 'evolution-racers:tracks';
/** Version 1 kept a single drawing here. */
const OLD_KEY = 'evolution-racers:drawing';

interface Drawing {
  name: string;
  halfWidth: number;
  points: [number, number][];
}

export interface Entry {
  track: Track;
  blurb: string;
  drawing?: Drawing;
}

/** The presets plus every track drawn in this browser. */
export class TrackLibrary {
  readonly entries: Entry[] = PRESETS.map((preset, i) => ({ track: presetTrack(i), blurb: preset.blurb }));

  constructor() {
    for (const drawing of readDrawings()) {
      const entry = open(drawing);
      if (entry && !this.find(entry.track.name)) this.entries.push(entry);
    }
  }

  find(name: string): Entry | undefined {
    return this.entries.find((e) => e.track.name === name);
  }

  /** The first unused "My track" number. */
  nextName(): string {
    let n = 1;
    while (this.find(`My track ${n}`)) n++;
    return `My track ${n}`;
  }

  add(track: Track, points: readonly Point[]): void {
    this.entries.push({
      track,
      blurb: 'Drawn by you',
      drawing: {
        name: track.name,
        halfWidth: track.halfWidth,
        points: points.map((p) => [Math.round(p.x), Math.round(p.y)]),
      },
    });
    this.save();
  }

  remove(entry: Entry): number {
    const index = this.entries.indexOf(entry);
    this.entries.splice(index, 1);
    this.save();
    return index;
  }

  restore(entry: Entry, index: number): void {
    this.entries.splice(index, 0, entry);
    this.save();
  }

  private save(): void {
    storage.write(KEY, JSON.stringify(this.entries.flatMap((e) => e.drawing ?? [])));
  }
}

function open(drawing: Drawing): Entry | null {
  const result = buildTrack(drawing.name, drawing.points.map(([x, y]) => ({ x, y })), drawing.halfWidth);
  return result.ok ? { track: result.track, blurb: 'Drawn by you', drawing } : null;
}

/** Reads saved drawings, ignoring anything damaged. */
function readDrawings(): Drawing[] {
  try {
    const saved = storage.read(KEY);
    if (saved !== null) {
      const list = JSON.parse(saved) as unknown;
      return Array.isArray(list) ? list.filter(isDrawing) : [];
    }
    const single = { ...JSON.parse(storage.read(OLD_KEY) ?? '{}'), name: 'My track 1' } as unknown;
    if (isDrawing(single)) return [single];
  } catch {
    // Fall through: unreadable data is treated as no saved tracks.
  }
  return [];
}

function isDrawing(value: unknown): value is Drawing {
  const d = value as Partial<Drawing> | null;
  return typeof d?.name === 'string' && Number.isFinite(d.halfWidth) && Array.isArray(d.points)
    && d.points.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
}

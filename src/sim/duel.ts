import { Car } from './car.ts';
import { DT } from './config.ts';
import type { Genome } from './network.ts';
import { PlayerCar } from './player.ts';
import type { Track } from './track.ts';

const COUNTDOWN_STEPS = Math.round(3 / DT);
/** Distance between the timing points used for the gap. */
const SPLIT = 20;

/** A person against an evolved car, over the usual number of laps. */
export class Duel {
  readonly track: Track;
  readonly player: PlayerCar;
  readonly rival: Car;
  private steps = -COUNTDOWN_STEPS;
  /** When each car first reached every timing point. */
  private readonly playerSplits: number[] = [];
  private readonly rivalSplits: number[] = [];

  constructor(track: Track, rival: Genome) {
    this.track = track;
    this.player = new PlayerCar(track);
    this.rival = new Car(rival, track);
  }

  /** Seconds since the start, or 0 during the countdown. */
  get time(): number {
    return Math.max(0, this.steps) * DT;
  }

  /** Whole seconds until the start: 3, 2, 1, then 0 once racing. */
  get countdown(): number {
    return Math.max(0, Math.ceil(-this.steps * DT));
  }

  get over(): boolean {
    return this.player.status === 'finished';
  }

  step(): void {
    if (this.over) return;
    this.steps++;
    if (this.steps <= 0) return;
    for (const [car, splits] of [[this.player, this.playerSplits], [this.rival, this.rivalSplits]] as const) {
      car.step(this.track, this.time);
      while (splits.length * SPLIT <= car.maxProgress) splits.push(this.time);
    }
  }

  /** Seconds the player is ahead (negative when behind), at the last point both have passed. */
  get gap(): number {
    const last = Math.min(this.playerSplits.length, this.rivalSplits.length) - 1;
    return last < 0 ? 0 : this.rivalSplits[last]! - this.playerSplits[last]!;
  }

  /** The player's winning margin in seconds, negative for a loss. Infinity if the rival is out. */
  get margin(): number | null {
    if (!this.over) return null;
    if (this.rival.status === 'finished') return this.rival.lapStart - this.player.lapStart;
    // The rival is still on its way or has crashed, so the player got there first.
    return this.rival.status === 'racing' ? this.gap : Infinity;
  }
}

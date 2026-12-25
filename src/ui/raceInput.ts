import type { PlayerCar } from '../sim/player.ts';

const KEYS: Record<string, { axis: 'steering' | 'throttle'; value: number }> = {
  ArrowLeft: { axis: 'steering', value: -1 },
  KeyA: { axis: 'steering', value: -1 },
  ArrowRight: { axis: 'steering', value: 1 },
  KeyD: { axis: 'steering', value: 1 },
  ArrowUp: { axis: 'throttle', value: 1 },
  KeyW: { axis: 'throttle', value: 1 },
  ArrowDown: { axis: 'throttle', value: -1 },
  KeyS: { axis: 'throttle', value: -1 },
};

/** Collects arrow keys, WASD and the on-screen pad into steering and throttle. */
export class RaceInput {
  private readonly held = new Map<string, { axis: 'steering' | 'throttle'; value: number }>();
  private readonly active: () => boolean;

  constructor(pad: HTMLElement, active: () => boolean) {
    this.active = active;
    window.addEventListener('keydown', (e) => {
      const key = KEYS[e.code];
      if (!key || !active() || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); // stop the arrows scrolling the page
      this.held.set(e.code, key);
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => this.held.clear());
    for (const button of pad.querySelectorAll('button')) {
      const { steer, throttle } = button.dataset;
      const control = steer
        ? { axis: 'steering' as const, value: Number(steer) }
        : { axis: 'throttle' as const, value: Number(throttle) };
      const id = `pad:${steer ?? ''}:${throttle ?? ''}`;
      button.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        button.setPointerCapture(e.pointerId);
        this.held.set(id, control);
      });
      for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
        button.addEventListener(end, () => this.held.delete(id));
      }
      button.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  apply(player: PlayerCar): void {
    const sum = { steering: 0, throttle: 0 };
    if (this.active()) for (const { axis, value } of this.held.values()) sum[axis] += value;
    player.input.steering = Math.max(-1, Math.min(1, sum.steering));
    player.input.throttle = Math.max(-1, Math.min(1, sum.throttle));
  }

  release(): void {
    this.held.clear();
  }
}

import type { Car } from '../sim/car.ts';
import { hiddenWeight, outputWeight } from '../sim/network.ts';
import { COLOURS, fitCanvas, FONT } from './canvas.ts';

const INPUT_LABELS = ['Left 80°', 'Left 45°', 'Left 20°', 'Ahead', 'Right 20°', 'Right 45°', 'Right 80°', 'Speed'];
const OUTPUT_LABELS = [
  { name: 'Steering', negative: 'left', positive: 'right' },
  { name: 'Throttle', negative: 'brake', positive: 'power' },
];

/** Live picture of one car's inputs, network and controls. */
export class NetworkView {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  draw(car: Car): void {
    fitCanvas(this.canvas);
    const { ctx } = this;
    const dpr = this.canvas.width / this.canvas.clientWidth;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const { inputs, hidden, outputs } = car.net;
    const { genome } = car;

    const barLeft = 60;
    const barWidth = 52;
    const inputX = barLeft + barWidth + 16;
    const outputX = width - 78;
    const hiddenX = (inputX + outputX) / 2;
    const rowY = (i: number, n: number): number => (height * (i + 0.5)) / n;

    // Connections: colour is the sign of the signal, strength is its size.
    hidden.forEach((_, h) => {
      inputs.forEach((value, i) => {
        this.link(inputX, rowY(i, inputs.length), hiddenX, rowY(h, hidden.length), value * genome[hiddenWeight(i, h)]!);
      });
      outputs.forEach((_, o) => {
        this.link(hiddenX, rowY(h, hidden.length), outputX, height * (0.3 + o * 0.4), hidden[h]! * genome[outputWeight(h, o)]!);
      });
    });

    ctx.font = `500 15px ${FONT}`;
    ctx.textBaseline = 'middle';
    inputs.forEach((value, i) => {
      const y = rowY(i, inputs.length);
      ctx.fillStyle = COLOURS.muted;
      ctx.textAlign = 'left';
      ctx.fillText(INPUT_LABELS[i]!, 0, y);
      ctx.fillStyle = '#242a31';
      ctx.fillRect(barLeft, y - 4, barWidth, 8);
      ctx.fillStyle = COLOURS.best;
      ctx.fillRect(barLeft, y - 4, barWidth * Math.max(0, Math.min(1, value)), 8);
      this.node(inputX, y, 6, value);
    });
    hidden.forEach((value, h) => this.node(hiddenX, rowY(h, hidden.length), 9, value));
    outputs.forEach((value, o) => {
      const y = height * (0.3 + o * 0.4);
      const label = OUTPUT_LABELS[o]!;
      this.node(outputX, y, 12, value);
      const x = outputX + 20;
      ctx.textAlign = 'left';
      ctx.fillStyle = COLOURS.muted;
      ctx.fillText(label.name, x, y - 20);
      ctx.fillStyle = COLOURS.text;
      ctx.font = `600 18px ${FONT}`;
      ctx.fillText(`${Math.round(Math.abs(value) * 100)}%`, x, y);
      ctx.font = `500 15px ${FONT}`;
      ctx.fillStyle = COLOURS.muted;
      ctx.fillText(value < 0 ? label.negative : label.positive, x, y + 18);
    });
  }

  private link(x1: number, y1: number, x2: number, y2: number, signal: number): void {
    const strength = Math.min(1, Math.abs(signal) / 1.5);
    if (strength < 0.03) return;
    const { ctx } = this;
    ctx.globalAlpha = 0.1 + strength * 0.8;
    ctx.strokeStyle = signal > 0 ? COLOURS.positive : COLOURS.negative;
    ctx.lineWidth = 0.5 + strength * 2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private node(x: number, y: number, r: number, value: number): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, r + 2, 0, Math.PI * 2);
    ctx.fillStyle = '#14171c'; // a gap so links do not touch the node
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = COLOURS.neutral;
    ctx.fill();
    ctx.globalAlpha = Math.min(1, Math.abs(value));
    ctx.fillStyle = value > 0 ? COLOURS.positive : COLOURS.negative;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

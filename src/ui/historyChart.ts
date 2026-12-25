import type { GenerationStats } from '../sim/evolution.ts';
import { element, formatLap, svg } from './dom.ts';

export type HistoryView = 'fitness' | 'lap' | 'table';

interface Series {
  name: string;
  colour: string;
  value(g: GenerationStats): number;
}

const MARGIN = { top: 10, right: 10, bottom: 22, left: 42 };
const FITNESS: readonly Series[] = [
  { name: 'Best', colour: 'var(--best)', value: (g) => g.best },
  { name: 'Mean', colour: 'var(--mean)', value: (g) => g.mean },
];
const LAP: readonly Series[] = [{ name: 'Fastest lap', colour: 'var(--best)', value: (g) => g.bestLap }];

/** Fitness or lap time per generation, with a hover readout and a table view. */
export class HistoryChart {
  private readonly root: HTMLElement;
  private readonly legend: HTMLElement;
  private history: readonly GenerationStats[] = [];
  private view: HistoryView = 'fitness';
  /** Generation index being read, kept while new generations arrive. */
  private reading: number | null = null;

  constructor(root: HTMLElement, legend: HTMLElement) {
    this.root = root;
    this.legend = legend;
    new ResizeObserver(() => this.render()).observe(root);
  }

  update(history: readonly GenerationStats[]): void {
    if (history !== this.history) this.reading = null;
    this.history = history;
    this.render();
  }

  show(view: HistoryView): void {
    this.view = view;
    this.reading = null;
    this.render();
  }

  private render(): void {
    const { history, view } = this;
    const none = (message: string): void => {
      this.root.replaceChildren(element('p', { className: 'empty' }, message));
    };
    this.legend.replaceChildren(...(view === 'fitness'
      ? FITNESS.flatMap((s) => [swatch(s.colour), s.name])
      : [view === 'lap' ? 'Fastest lap of each generation, in seconds' : 'Newest generation first']));
    if (history.length === 0) none('Results appear after the first generation.');
    else if (view === 'table') this.renderTable();
    else if (view === 'fitness') this.renderChart(FITNESS, whole, { from: 0 });
    else if (history.some((g) => Number.isFinite(g.bestLap))) this.renderChart(LAP, formatLap, {});
    else none('No car has completed a lap yet.');
  }

  private renderTable(): void {
    const cells = (tag: 'th' | 'td', values: string[]) =>
      element('tr', {}, ...values.map((v) => element(tag, {}, v)));
    const rows = this.history.slice(-200).reverse().map((g) =>
      cells('td', [String(g.generation), whole(g.best), whole(g.mean), String(g.finished), formatLap(g.bestLap)]));
    const scrolled = this.root.querySelector('.scroll')?.scrollTop ?? 0;
    const scroll = element('div', { className: 'scroll', tabIndex: 0 },
      element('table', {},
        element('thead', {}, cells('th', ['Gen', 'Best', 'Mean', 'Finished', 'Best lap'])),
        element('tbody', {}, ...rows)));
    this.root.replaceChildren(scroll);
    scroll.scrollTop = scrolled;
  }

  private renderChart(series: readonly Series[], format: (n: number) => string, axis: { from?: number }): void {
    const { history } = this;
    const width = this.root.clientWidth;
    const height = this.root.clientHeight;
    const right = width - MARGIN.right;
    const bottom = height - MARGIN.bottom;
    const first = history[0]!.generation;
    const last = Math.max(history[history.length - 1]!.generation, first + 1);
    const values = history.flatMap((g) => series.map((s) => s.value(g))).filter(Number.isFinite);
    const { low, high, step } = niceRange(axis.from ?? Math.min(...values), Math.max(...values));
    const x = (gen: number): number => MARGIN.left + ((gen - first) / (last - first)) * (right - MARGIN.left);
    const y = (value: number): number => bottom - ((value - low) / (high - low)) * (bottom - MARGIN.top);

    const latest = history[history.length - 1]!;
    const chart = svg('svg', {
      viewBox: `0 0 ${width} ${height}`,
      tabindex: 0,
      role: 'img',
      'aria-label': `By generation. Latest: ${series.map((s) => `${s.name} ${format(s.value(latest))}`).join(', ')}. Arrow keys read values.`,
    });
    const ticks = Math.round((high - low) / step);
    for (let i = 0; i <= ticks; i++) {
      const v = low + i * step;
      chart.append(
        svg('line', { x1: MARGIN.left, x2: right, y1: y(v), y2: y(v), stroke: 'var(--line)' }),
        svg('text', { x: MARGIN.left - 8, y: y(v) + 4, 'text-anchor': 'end' },
          v.toLocaleString('en-GB', { maximumFractionDigits: 2 })),
      );
    }
    chart.append(
      svg('text', { x: MARGIN.left, y: height - 5 }, `Gen ${first}`),
      svg('text', { x: right, y: height - 5, 'text-anchor': 'end' }, `Gen ${last}`),
    );
    for (const { value, colour } of [...series].reverse()) {
      const known = history.filter((g) => Number.isFinite(value(g)));
      const end = known[known.length - 1];
      if (!end) continue;
      chart.append(
        svg('polyline', {
          points: known.map((g) => `${x(g.generation).toFixed(1)},${y(value(g)).toFixed(1)}`).join(' '),
          fill: 'none', stroke: colour, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round',
        }),
        svg('circle', { cx: x(end.generation), cy: y(value(end)), r: 4, fill: colour, stroke: 'var(--panel)', 'stroke-width': 2 }),
      );
    }
    const focused = this.root.contains(document.activeElement);
    const { reading } = this; // removing the old chart fires blur, which clears it
    this.root.replaceChildren(chart);
    if (focused) chart.focus({ preventScroll: true });

    // Crosshair and readout, for pointer and arrow keys alike.
    const hair = svg('line', { y1: MARGIN.top, y2: bottom, stroke: 'var(--muted)', visibility: 'hidden' });
    chart.append(hair);
    const tooltip = element('div', { className: 'tooltip', hidden: true });
    this.root.append(tooltip);
    const show = (index: number): void => {
      this.reading = Math.max(0, Math.min(history.length - 1, index));
      const g = history[this.reading]!;
      const at = x(g.generation);
      hair.setAttribute('x1', String(at));
      hair.setAttribute('x2', String(at));
      hair.setAttribute('visibility', 'visible');
      tooltip.replaceChildren(
        element('p', {}, `Generation ${g.generation}`),
        ...series.map((s) => element('p', {}, swatch(s.colour), element('strong', {}, format(s.value(g))), s.name)),
        element('p', {}, element('strong', {}, String(g.finished)), 'finished'),
      );
      tooltip.hidden = false;
      const flip = at > width / 2;
      tooltip.style.left = flip ? '' : `${at + 10}px`;
      tooltip.style.right = flip ? `${width - at + 10}px` : '';
    };
    const hide = (): void => {
      this.reading = null;
      hair.setAttribute('visibility', 'hidden');
      tooltip.hidden = true;
    };
    chart.addEventListener('pointermove', (e) => {
      const px = e.clientX - this.root.getBoundingClientRect().left;
      show(Math.round(((px - MARGIN.left) / (right - MARGIN.left)) * (last - first)));
    });
    chart.addEventListener('pointerleave', hide);
    chart.addEventListener('blur', hide);
    chart.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        show((this.reading ?? history.length) + (e.key === 'ArrowLeft' ? -1 : 1));
      }
    });
    if (reading !== null) show(reading);
  }
}

const whole = (n: number): string => Math.round(n).toLocaleString('en-GB');

function swatch(colour: string): HTMLElement {
  const line = element('i', { className: 'line' });
  line.style.background = colour;
  return line;
}

/** Widens a range to round numbers, with about four gridlines. */
function niceRange(min: number, max: number): { low: number; high: number; step: number } {
  const rough = Math.max(max - min, max * 0.02, 0.1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = power * ([1, 2, 5, 10].find((m) => m * power >= rough) ?? 10);
  const low = Math.floor(min / step) * step;
  return { low, high: Math.max(low + step, Math.ceil(max / step) * step), step };
}

import type { GenerationStats } from '../sim/evolution.ts';
import { element, formatLap, svg } from './dom.ts';

const MARGIN = { top: 10, right: 10, bottom: 22, left: 42 };
const SERIES = [
  { key: 'mean', name: 'Mean', colour: 'var(--mean)' },
  { key: 'best', name: 'Best', colour: 'var(--best)' },
] as const;

/** Best and mean fitness per generation, with a hover readout and a table view. */
export class FitnessChart {
  private readonly root: HTMLElement;
  private history: readonly GenerationStats[] = [];
  private table = false;
  /** Generation index being read, kept while new generations arrive. */
  private reading: number | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    new ResizeObserver(() => this.render()).observe(root);
  }

  update(history: readonly GenerationStats[]): void {
    this.history = history;
    this.render();
  }

  showTable(table: boolean): void {
    this.table = table;
    this.render();
  }

  private render(): void {
    if (this.history.length === 0) {
      this.root.replaceChildren(element('p', { className: 'empty' }, 'Scores appear after the first generation.'));
    } else if (this.table) {
      this.renderTable();
    } else {
      this.renderChart();
    }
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

  private renderChart(): void {
    const { history } = this;
    const width = this.root.clientWidth;
    const height = this.root.clientHeight;
    const right = width - MARGIN.right;
    const bottom = height - MARGIN.bottom;
    const first = history[0]!.generation;
    const last = Math.max(history[history.length - 1]!.generation, first + 1);
    const step = niceStep(Math.max(...history.map((g) => g.best), 100) / 4);
    const top = Math.max(step, Math.ceil(Math.max(...history.map((g) => g.best)) / step) * step);
    const x = (gen: number): number => MARGIN.left + ((gen - first) / (last - first)) * (right - MARGIN.left);
    const y = (value: number): number => bottom - (value / top) * (bottom - MARGIN.top);

    const latest = history[history.length - 1]!;
    const chart = svg('svg', {
      viewBox: `0 0 ${width} ${height}`,
      tabindex: 0,
      role: 'img',
      'aria-label': `Fitness by generation. Latest best ${whole(latest.best)}, mean ${whole(latest.mean)}.`,
    });
    for (let v = 0; v <= top; v += step) {
      chart.append(
        svg('line', { x1: MARGIN.left, x2: right, y1: y(v), y2: y(v), stroke: 'var(--line)' }),
        svg('text', { x: MARGIN.left - 8, y: y(v) + 4, 'text-anchor': 'end' }, v.toLocaleString('en-GB')),
      );
    }
    chart.append(
      svg('text', { x: MARGIN.left, y: height - 5 }, `Gen ${first}`),
      svg('text', { x: right, y: height - 5, 'text-anchor': 'end' }, `Gen ${last}`),
    );
    for (const { key, colour } of SERIES) {
      chart.append(
        svg('polyline', {
          points: history.map((g) => `${x(g.generation).toFixed(1)},${y(g[key]).toFixed(1)}`).join(' '),
          fill: 'none', stroke: colour, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round',
        }),
        svg('circle', { cx: x(latest.generation), cy: y(latest[key]), r: 4, fill: colour, stroke: 'var(--panel)', 'stroke-width': 2 }),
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
      const key = (colour: string) => {
        const i = element('i');
        i.style.background = colour;
        return i;
      };
      tooltip.replaceChildren(
        element('p', {}, `Generation ${g.generation}`),
        ...[...SERIES].reverse().map((s) => element('p', {}, key(s.colour), element('strong', {}, whole(g[s.key])), s.name)),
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

/** Rounds a rough gridline step up to 1, 2 or 5 times a power of ten. */
function niceStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(rough));
  return power * ([1, 2, 5, 10].find((m) => m * power >= rough) ?? 10);
}

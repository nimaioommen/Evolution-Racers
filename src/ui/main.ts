import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700-italic.css';
import './style.css';
import { type Brain, parseBrain, serialiseBrain } from '../sim/brain.ts';
import type { Car } from '../sim/car.ts';
import { DEFAULTS, DT, RACE, TRACK } from '../sim/config.ts';
import { Evolution } from '../sim/evolution.ts';
import type { Genome } from '../sim/network.ts';
import { PRESETS, presetTrack } from '../sim/presets.ts';
import { Race } from '../sim/race.ts';
import type { Track } from '../sim/track.ts';
import { byId, element, formatLap, storage, svg } from './dom.ts';
import { FitnessChart } from './fitnessChart.ts';
import { NetworkView } from './networkView.ts';
import { parseDrawing, serialiseDrawing, TrackDrawing } from './trackDrawing.ts';
import { TrackView } from './trackView.ts';

const BRAIN_KEY = 'evolution-racers:brain';
const DRAWING_KEY = 'evolution-racers:drawing';
/** Longest the simulation may hold up one frame, in milliseconds. */
const FRAME_BUDGET = 14;

const settings: { population: number; mutationRate: number; seed: number } = { ...DEFAULTS };
let speed = 1;
let paused = false;
let customTrack = parseDrawing(storage.read(DRAWING_KEY));
let evolution = new Evolution(presetTrack(0), settings);
/** Set while the saved brain is driving alone; training waits. */
let test: Race | null = null;
let leader: Car = evolution.race.cars[0]!;
let brain = loadStoredBrain();

const canvas = byId<HTMLCanvasElement>('track-canvas');
const stage = byId('stage');
const trackView = new TrackView(canvas);
const networkView = new NetworkView(byId<HTMLCanvasElement>('network-canvas'));
const chart = new FitnessChart(byId('fitness-chart'));

// ---------- Tracks ----------

function selectTrack(track: Track): void {
  const testing = test !== null;
  startTraining(track);
  if (testing) startTest();
  renderTrackList();
}

function renderTrackList(): void {
  const choices = PRESETS.map((preset, i) => ({ track: presetTrack(i), blurb: preset.blurb }));
  if (customTrack) choices.push({ track: customTrack, blurb: 'Drawn by you' });
  byId('track-list').replaceChildren(...choices.map(({ track, blurb }) => {
    const button = element('button', { type: 'button' }, thumbnail(track),
      element('span', {}, track.name, element('small', {}, blurb)));
    button.setAttribute('aria-pressed', String(track.name === evolution.track.name && !drawing.active));
    button.addEventListener('click', () => {
      stopDrawing();
      selectTrack(track);
    });
    return button;
  }));
  byId('draw').setAttribute('aria-pressed', String(drawing.active));
}

function thumbnail(track: Track): SVGElement {
  const icon = svg('svg', { viewBox: '0 0 1200 720', 'aria-hidden': 'true' });
  const line = track.centre.filter((_, i) => i % 3 === 0).map((p) => `${p.x.toFixed(0)} ${p.y.toFixed(0)}`);
  icon.append(svg('path', { d: `M${line.join('L')}Z` }));
  return icon;
}

const widthInput = byId<HTMLInputElement>('width');
const drawing = new TrackDrawing(canvas, trackView, {
  onTrack(track, points) {
    customTrack = track;
    storage.write(DRAWING_KEY, serialiseDrawing(points, track.halfWidth));
    stopDrawing();
    selectTrack(track);
    toast('Track ready. Evolution has started on it.');
  },
  onProblem: (message) => renderBanner(message),
});

function stopDrawing(): void {
  drawing.close();
  stage.classList.remove('drawing');
  renderBanner();
  renderTrackList();
}

byId('draw').addEventListener('click', () => {
  if (drawing.active) return stopDrawing();
  drawing.open(Number(widthInput.value) / 2);
  stage.classList.add('drawing');
  renderBanner();
  renderTrackList();
});
widthInput.min = String(TRACK.minHalfWidth * 2);
widthInput.max = String(TRACK.maxHalfWidth * 2);
widthInput.value = String(TRACK.defaultHalfWidth * 2);
byId('width-value').textContent = widthInput.value;
widthInput.addEventListener('input', () => {
  byId('width-value').textContent = widthInput.value;
  drawing.setHalfWidth(Number(widthInput.value) / 2);
});

// ---------- Training and testing ----------

function startTraining(track: Track, ancestor?: Genome): void {
  evolution = new Evolution(track, settings, ancestor);
  test = null;
  leader = evolution.race.cars[0]!;
  chart.update(evolution.history);
  renderBanner();
  renderBrain();
}

function startTest(): void {
  if (!brain) return;
  test = new Race(evolution.track, [brain.genome]);
  leader = test.cars[0]!;
  setPaused(false);
  renderBanner();
}

function step(): void {
  if (test) {
    test.step();
    if (test.over) renderBanner();
    return;
  }
  if (evolution.step()) {
    leader = evolution.race.cars[0]!;
    chart.update(evolution.history);
    renderBrain();
  }
}

function describeTest(race: Race): string {
  const car = race.cars[0]!;
  const from = `Brain from ${brain!.track}`;
  const lap = car.laps ? ` Best lap ${formatLap(car.bestLap)}.` : '';
  const covered = `${(car.maxProgress / race.track.length).toFixed(2)} laps`;
  switch (car.status) {
    case 'racing': return `${from} is driving ${race.track.name}`;
    case 'finished': return `${from} finished all ${RACE.targetLaps} laps.${lap}`;
    case 'crashed': return `${from} crashed after ${covered}.${lap}`;
    case 'stalled': return `${from} stopped making progress after ${covered}.${lap}`;
    case 'timeout': return `${from} ran out of time after ${covered}.${lap}`;
  }
}

/** The strip over the track: drawing help, a rejected drawing, or a test run. */
function renderBanner(problem: string | null = null): void {
  const banner = byId('banner');
  banner.hidden = !drawing.active && !test;
  banner.classList.toggle('error', drawing.active && problem !== null);
  byId('width-field').hidden = !drawing.active;
  byId('banner-action').textContent = drawing.active ? 'Cancel' : 'Back to training';
  byId('banner-text').textContent = drawing.active
    ? problem ?? 'Drag to draw one loop, finishing where you started. Cars race in the direction you draw.'
    : test ? describeTest(test) : '';
}

byId('banner-action').addEventListener('click', () => {
  if (drawing.active) return stopDrawing();
  test = null;
  leader = evolution.race.leader();
  renderBanner();
});

// ---------- Saved brain ----------

function loadStoredBrain(): Brain | null {
  const text = storage.read(BRAIN_KEY);
  if (!text) return null;
  try {
    return parseBrain(text);
  } catch {
    return null;
  }
}

function keepBrain(next: Brain, message: string): void {
  brain = next;
  const stored = storage.write(BRAIN_KEY, serialiseBrain(next));
  toast(stored ? message : `${message} This browser blocks storage, so export a file to keep it.`);
  renderBrain();
}

function renderBrain(): void {
  byId('brain-line').textContent = brain
    ? `${brain.track}, generation ${brain.generation}, ${brain.bestLap ? `best lap ${formatLap(brain.bestLap)}` : 'no full lap yet'}`
    : 'Nothing saved yet. Finish a generation first.';
  byId<HTMLButtonElement>('brain-save').disabled = !evolution.champion;
  for (const id of ['brain-test', 'brain-train', 'brain-export']) byId<HTMLButtonElement>(id).disabled = !brain;
}

byId('brain-save').addEventListener('click', () => {
  const { champion, track } = evolution;
  if (!champion) return;
  keepBrain({
    genome: champion.genome,
    track: track.name,
    generation: champion.generation,
    fitness: champion.fitness,
    bestLap: Number.isFinite(champion.bestLap) ? champion.bestLap : null,
  }, 'Best brain saved. Pick another track to test it there.');
});
byId('brain-test').addEventListener('click', () => {
  stopDrawing();
  startTest();
});
byId('brain-train').addEventListener('click', () => {
  if (!brain) return;
  stopDrawing();
  startTraining(evolution.track, brain.genome);
  toast('Restarted evolution from the saved brain.');
});
byId('brain-export').addEventListener('click', () => {
  if (!brain) return;
  const url = URL.createObjectURL(new Blob([serialiseBrain(brain)], { type: 'application/json' }));
  const name = brain.track.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  element('a', { href: url, download: `brain-${name}-gen${brain.generation}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
const fileInput = byId<HTMLInputElement>('brain-file');
byId('brain-import').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  fileInput.value = '';
  if (!file) return;
  try {
    keepBrain(parseBrain(await file.text()), 'Brain loaded.');
  } catch (error) {
    toast(error instanceof Error ? error.message : 'That file could not be read.');
  }
});

// ---------- Controls ----------

function setPaused(next: boolean): void {
  paused = next;
  byId('pause').textContent = paused ? 'Resume' : 'Pause';
}
byId('pause').addEventListener('click', () => setPaused(!paused));
document.addEventListener('keydown', (e) => {
  const onControl = (e.target as HTMLElement).closest('button, input, .chart');
  if (e.key === ' ' && !onControl) {
    e.preventDefault();
    setPaused(!paused);
  } else if (e.key === 'Escape' && drawing.active) {
    stopDrawing();
  }
});

const speedButtons = document.querySelectorAll<HTMLButtonElement>('[data-speed]');
function setSpeed(next: number): void {
  speed = next;
  speedButtons.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === speed)));
}
speedButtons.forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.speed))));

const mutationInput = byId<HTMLInputElement>('mutation');
mutationInput.value = String(settings.mutationRate * 100);
function readMutation(): void {
  settings.mutationRate = evolution.mutationRate = Number(mutationInput.value) / 100;
  byId('mutation-value').textContent = `${mutationInput.value}%`;
}
mutationInput.addEventListener('input', readMutation);

const populationInput = byId<HTMLInputElement>('population');
populationInput.value = String(settings.population);
function readPopulation(): void {
  settings.population = evolution.population = Number(populationInput.value);
  byId('population-value').textContent = populationInput.value;
}
populationInput.addEventListener('input', readPopulation);

const seedInput = byId<HTMLInputElement>('seed');
seedInput.value = String(settings.seed);
seedInput.addEventListener('change', () => {
  settings.seed = Math.max(0, Math.min(999999, Math.floor(Number(seedInput.value)) || 0));
  seedInput.value = String(settings.seed);
});
byId('reset').addEventListener('click', () => {
  stopDrawing();
  startTraining(evolution.track);
  toast(`Restarted from generation 1 with seed ${settings.seed}.`);
});

byId('chart-toggle').addEventListener('click', (e) => {
  const button = e.currentTarget as HTMLButtonElement;
  const table = button.getAttribute('aria-pressed') !== 'true';
  button.setAttribute('aria-pressed', String(table));
  button.textContent = table ? 'Show graph' : 'Show table';
  chart.showTable(table);
});

let toastTimer = 0;
function toast(message: string): void {
  const box = byId('toast');
  box.textContent = message;
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => box.classList.remove('show'), 3500);
}

// ---------- Frame loop ----------

function setText(id: string, text: string): void {
  const node = byId(id);
  if (node.textContent !== text) node.textContent = text;
}

/** Follows the car in front, without flickering between two side by side. */
function pickLeader(race: Race): void {
  const front = race.leader();
  if (leader.status !== 'racing' || !race.cars.includes(leader) || front.maxProgress > leader.maxProgress + 12) {
    leader = front;
  }
}

function renderStats(race: Race): void {
  setText('stat-generation', test ? 'Test' : String(evolution.generation));
  setText('stat-alive', `${race.alive} / ${race.cars.length}`);
  setText('stat-best', formatLap(test ? test.cars[0]!.bestLap : evolution.bestLap));
  const last = evolution.history[evolution.history.length - 1];
  setText('stat-finished', last ? String(last.finished) : '–');
  setText('stat-clock', `${race.time.toFixed(1)}s`);
  const lap = Math.min(RACE.targetLaps, leader.laps + 1);
  const covered = Math.max(0, Math.min(1, leader.maxProgress / race.track.length - leader.laps));
  setText('leader-line', leader.status === 'finished'
    ? `Finished, best lap ${formatLap(leader.bestLap)}`
    : `Lap ${lap} of ${RACE.targetLaps}, ${Math.round(covered * 100)}% round, speed ${Math.round(Math.abs(leader.speed))}`);
}

let previous = performance.now();
let owed = 0; // simulated seconds still to run

function frame(now: number): void {
  requestAnimationFrame(frame);
  const elapsed = Math.min(0.1, (now - previous) / 1000);
  previous = now;
  if (drawing.active) {
    trackView.drawSketch(drawing.current);
    return;
  }
  if (!paused) {
    // Speed changes only how many fixed steps run, never their size.
    owed += elapsed * speed;
    const deadline = performance.now() + FRAME_BUDGET;
    while (owed >= DT) {
      step();
      owed -= DT;
      if (performance.now() > deadline) owed = 0; // too slow to keep up, so drop the rest
    }
  }
  const race = test ?? evolution.race;
  pickLeader(race);
  trackView.drawRace(race, leader);
  networkView.draw(leader);
  renderStats(race);
}

setSpeed(speed);
readMutation();
readPopulation();
chart.update(evolution.history);
renderTrackList();
renderBanner();
renderBrain();
// Canvas text needs the font loaded before the first frame.
void document.fonts.load("500 15px 'Barlow Condensed'").finally(() => requestAnimationFrame(frame));

if (import.meta.env.DEV) {
  Object.assign(window, { racers: { get evolution() { return evolution; }, get test() { return test; } } });
}

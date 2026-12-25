import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700-italic.css';
import './style.css';
import { type Brain, parseBrain, serialiseBrain } from '../sim/brain.ts';
import type { Car } from '../sim/car.ts';
import { DEFAULTS, DT, RACE, TRACK } from '../sim/config.ts';
import { Duel } from '../sim/duel.ts';
import { type Champion, Evolution } from '../sim/evolution.ts';
import { type TracePoint, traceBestLap } from '../sim/lapTrace.ts';
import type { Genome } from '../sim/network.ts';
import { Race } from '../sim/race.ts';
import type { Track } from '../sim/track.ts';
import { byId, element, formatLap, formatSpeed, storage, svg } from './dom.ts';
import { HistoryChart, type HistoryView } from './historyChart.ts';
import { NetworkView } from './networkView.ts';
import { RaceInput } from './raceInput.ts';
import { TrackDrawing } from './trackDrawing.ts';
import { type Entry, TrackLibrary } from './trackLibrary.ts';
import { TrackView } from './trackView.ts';

const BRAIN_KEY = 'evolution-racers:brain';
/** Longest the simulation may hold up one frame, in milliseconds. */
const FRAME_BUDGET = 14;

/** Training waits, exactly where it was, while a test or a race is on. */
type Mode =
  | { kind: 'train' }
  | { kind: 'test'; race: Race }
  | { kind: 'race'; duel: Duel; rival: string };

const settings: { population: number; mutationRate: number; seed: number } = { ...DEFAULTS };
const touch = matchMedia('(any-pointer: coarse)').matches;
let speed = 1;
let paused = false;
/** Speed of a race against the player. Slower is easier, and equally so for both cars. */
let pace = 0.6;
let showLine = true;
const library = new TrackLibrary();
/** Training so far on each track, so switching between them loses nothing. */
const evolutions = new Map<Track, Evolution>();
let evolution = evolutionFor(library.entries[0]!.track);
let mode: Mode = { kind: 'train' };
let leader: Car = evolution.race.cars[0]!;
let brain = loadStoredBrain();

const canvas = byId<HTMLCanvasElement>('track-canvas');
const stage = byId('stage');
const trackView = new TrackView(canvas);
const networkView = new NetworkView(byId<HTMLCanvasElement>('network-canvas'));
const chart = new HistoryChart(byId('history-chart'), byId('chart-legend'));
const input = new RaceInput(byId('pad'), () => mode.kind === 'race');

// ---------- Tracks ----------

function evolutionFor(track: Track): Evolution {
  let found = evolutions.get(track);
  if (!found) {
    found = new Evolution(track, settings);
    evolutions.set(track, found);
  }
  found.population = settings.population;
  found.mutationRate = settings.mutationRate;
  return found;
}

function selectTrack(track: Track): void {
  const testing = mode.kind === 'test';
  evolution = evolutionFor(track);
  setMode({ kind: 'train' });
  chart.update(evolution.history);
  renderProgress();
  if (testing) startTest();
}

function renderTrackList(): void {
  const list = byId('track-list');
  const atEnd = list.scrollLeft > 0 && list.scrollLeft + list.clientWidth >= list.scrollWidth - 2;
  list.replaceChildren(...library.entries.map((entry) => {
    const { track } = entry;
    const button = element('button', { type: 'button', className: 'choice' }, thumbnail(track),
      element('span', {}, track.name, element('small', {}, trackStatus(entry))));
    button.dataset.track = track.name;
    button.setAttribute('aria-pressed', String(track === evolution.track && !drawing.active));
    button.addEventListener('click', () => {
      stopDrawing();
      selectTrack(track);
    });
    if (!entry.drawing) return button;
    const remove = element('button', { type: 'button', className: 'remove', title: `Delete ${track.name}` }, '×');
    remove.setAttribute('aria-label', `Delete ${track.name}`);
    remove.addEventListener('click', () => removeTrack(entry));
    return element('div', { className: 'own-track' }, button, remove);
  }));
  if (atEnd) list.scrollLeft = list.scrollWidth; // labels grow as cars improve, so stay at the end
  byId('draw').setAttribute('aria-pressed', String(drawing.active));
}

function trackStatus({ track, blurb }: Entry): string {
  const trained = evolutions.get(track);
  if (!trained?.history.length) return blurb;
  const best = Number.isFinite(trained.bestLap) ? `, best ${formatLap(trained.bestLap)}` : '';
  return `Gen ${trained.generation}${best}`;
}

function removeTrack(entry: Entry): void {
  const index = library.remove(entry);
  if (entry.track === evolution.track) selectTrack(library.entries[0]!.track);
  else renderTrackList();
  toast(`${entry.track.name} deleted.`, {
    label: 'Undo',
    run() {
      library.restore(entry, index);
      renderTrackList();
    },
  });
}

function thumbnail(track: Track): SVGElement {
  const icon = svg('svg', { viewBox: '0 0 1200 720', 'aria-hidden': 'true' });
  const line = track.centre.filter((_, i) => i % 3 === 0).map((p) => `${p.x.toFixed(0)} ${p.y.toFixed(0)}`);
  icon.append(svg('path', { d: `M${line.join('L')}Z` }));
  return icon;
}

const widthInput = byId<HTMLInputElement>('width');
const drawing = new TrackDrawing(canvas, trackView, {
  nextName: () => library.nextName(),
  onTrack(track, points) {
    library.add(track, points);
    stopDrawing();
    selectTrack(track);
    byId('track-list').lastElementChild?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    toast('Track ready. Evolution has started on it.');
  },
  onProblem: (message) => renderBanner(message),
});

function stopDrawing(): void {
  if (!drawing.active) return;
  drawing.close();
  stage.classList.remove('drawing');
  renderBanner();
  renderTrackList();
}

byId('draw').addEventListener('click', () => {
  if (drawing.active) return stopDrawing();
  setMode({ kind: 'train' });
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

// ---------- Training, testing and racing ----------

function setMode(next: Mode): void {
  mode = next;
  input.release();
  if (next.kind === 'train') leader = evolution.race.leader();
  else if (next.kind === 'test') leader = next.race.cars[0]!;
  else leader = next.duel.rival;
  if (next.kind !== 'train') setPaused(false);
  byId('leader-title').textContent = { train: 'Leading car', test: 'Test car', race: 'Your rival' }[next.kind];
  byId('pad').hidden = next.kind !== 'race' || !touch;
  speedButtons.forEach((b) => (b.disabled = next.kind === 'race'));
  renderBanner();
  renderTrackList();
}

function restart(ancestor?: Genome): void {
  evolution = new Evolution(evolution.track, settings, ancestor);
  evolutions.set(evolution.track, evolution);
  setMode({ kind: 'train' });
  chart.update(evolution.history);
  renderProgress();
}

function startTest(): void {
  if (brain) setMode({ kind: 'test', race: new Race(evolution.track, [brain.genome]) });
}

/** The best opponent available: this track's champion, or the saved brain if it is the better bet. */
function findRival(): { genome: Genome; name: string } | null {
  const { champion } = evolution;
  if (champion && (Number.isFinite(champion.bestLap) || !brain)) {
    return { genome: champion.genome, name: `The best car from generation ${champion.generation}` };
  }
  return brain ? { genome: brain.genome, name: `Your saved brain from ${brain.track}` } : null;
}

function startRace(): void {
  const rival = findRival();
  if (!rival) return;
  stopDrawing();
  setMode({ kind: 'race', duel: new Duel(evolution.track, rival.genome), rival: rival.name });
  stage.scrollIntoView({ block: 'nearest' });
}

function step(): void {
  if (mode.kind === 'race') {
    input.apply(mode.duel.player);
    mode.duel.step();
  } else if (mode.kind === 'test') {
    if (mode.race.over) return;
    mode.race.step();
    if (mode.race.over) renderBanner();
  } else {
    const hadLap = Number.isFinite(evolution.bestLap);
    const stats = evolution.step();
    if (!stats) {
      if (!hadLap && Number.isFinite(evolution.bestLap)) toast(`Generation ${evolution.generation}: first full lap!`);
      return;
    }
    leader = evolution.race.cars[0]!;
    chart.update(evolution.history);
    renderProgress();
    renderTrackList();
  }
}

byId('race').addEventListener('click', startRace);
byId('race-again').addEventListener('click', startRace);
byId('race-leave').addEventListener('click', () => setMode({ kind: 'train' }));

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

/** The strip under the track: drawing help, a rejected drawing, a test run or a race. */
function renderBanner(problem: string | null = null): void {
  const banner = byId('banner');
  banner.hidden = !drawing.active && mode.kind === 'train';
  banner.classList.toggle('error', drawing.active && problem !== null);
  byId('width-field').hidden = !drawing.active;
  byId('pace-field').hidden = drawing.active || mode.kind !== 'race';
  byId('banner-action').textContent = drawing.active ? 'Cancel' : 'Back to training';
  if (drawing.active) {
    byId('banner-text').textContent = problem
      ?? 'Drag to draw one loop, finishing where you started. Cars race in the direction you draw.';
  } else if (mode.kind === 'test') {
    byId('banner-text').textContent = describeTest(mode.race);
  } else if (mode.kind === 'race') {
    byId('banner-text').textContent =
      `You are yellow. ${mode.rival} is purple. ${touch
        ? 'Drive with the buttons, or arrow keys if you have them.' : 'Drive with the arrow keys or WASD.'}`;
  }
}

byId('banner-action').addEventListener('click', () => {
  if (drawing.active) stopDrawing();
  else setMode({ kind: 'train' });
});

/** Countdown and result, over the track. */
function renderStageMessage(): void {
  const box = byId('stage-message');
  if (mode.kind !== 'race' || (mode.duel.countdown === 0 && mode.duel.time > 0.8 && !mode.duel.over)) {
    box.hidden = true;
    return;
  }
  const { duel } = mode;
  const margin = duel.margin;
  let title = duel.countdown > 0 ? String(duel.countdown) : 'Go!';
  let text = '';
  if (margin !== null) {
    const by = `${Math.abs(margin).toFixed(2)}s`;
    title = margin === Infinity ? 'You win!' : margin > 0 ? `You win by ${by}` : `Beaten by ${by}`;
    const { scrapes } = duel.player;
    text = `${margin === Infinity ? 'Your rival crashed out. ' : ''}Your best lap was ${formatLap(duel.player.bestLap)}, `
      + `and you hit the wall ${scrapes === 0 ? 'zero times' : scrapes === 1 ? 'once' : `${scrapes} times`}.`;
  }
  setText('message-title', title);
  setText('message-text', text);
  byId('message-text').hidden = byId('message-actions').hidden = margin === null;
  box.classList.toggle('result', margin !== null);
  box.hidden = false;
}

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
  renderProgress();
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
  restart(brain.genome);
  toast('Restarted evolution from the saved brain.');
});
byId('brain-export').addEventListener('click', () => {
  if (!brain) return;
  const url = URL.createObjectURL(new Blob([serialiseBrain(brain)], { type: 'application/json' }));
  const name = brain.track.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const link = element('a', { href: url, download: `brain-${name}-gen${brain.generation}.json` });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
const fileInput = byId<HTMLInputElement>('brain-file');
byId('brain-import').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  try {
    keepBrain(parseBrain(await file.text()), 'Brain loaded.');
  } catch (error) {
    toast(error instanceof Error ? error.message : 'That file could not be read.');
  }
  fileInput.value = '';
});

// ---------- Controls ----------

function setPaused(next: boolean): void {
  paused = next;
  byId('pause').textContent = paused ? 'Resume' : 'Pause';
}
byId('pause').addEventListener('click', () => setPaused(!paused));

const helpDialog = byId<HTMLDialogElement>('help-dialog');
byId('help').addEventListener('click', () => helpDialog.showModal());
byId('help-close').addEventListener('click', () => helpDialog.close());
helpDialog.addEventListener('click', (e) => {
  if (e.target === helpDialog) helpDialog.close(); // the backdrop
});

document.addEventListener('click', (e) => {
  // Let go of buttons clicked with a mouse or finger, so Space goes back to meaning pause.
  if (e.detail > 0) (e.target as Element).closest<HTMLElement>('button')?.blur();
});
document.addEventListener('keydown', (e) => {
  if (helpDialog.open) return;
  const onControl = (e.target as Element).closest('button, input, .chart');
  if (e.key === ' ' && !onControl) {
    e.preventDefault();
    setPaused(!paused);
  } else if (e.key === 'Escape') {
    if (drawing.active) stopDrawing();
    else if (mode.kind !== 'train') setMode({ kind: 'train' });
  }
});

const speedButtons = document.querySelectorAll<HTMLButtonElement>('[data-speed]');
function setSpeed(next: number): void {
  speed = next;
  speedButtons.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === speed)));
}
speedButtons.forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.speed))));

const paceButtons = document.querySelectorAll<HTMLButtonElement>('[data-pace]');
function setPace(next: number): void {
  pace = next;
  paceButtons.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.pace) === pace)));
}
paceButtons.forEach((b) => b.addEventListener('click', () => setPace(Number(b.dataset.pace))));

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
  restart();
  toast(`Restarted from generation 1 with seed ${settings.seed}.`);
});

const lineToggle = byId('line-toggle');
lineToggle.addEventListener('click', () => {
  showLine = !showLine;
  lineToggle.setAttribute('aria-pressed', String(showLine));
});

const viewButtons = document.querySelectorAll<HTMLButtonElement>('[data-view]');
function setView(view: HistoryView): void {
  viewButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
  chart.show(view);
}
viewButtons.forEach((b) => b.addEventListener('click', () => setView(b.dataset.view as HistoryView)));

let toastTimer = 0;
function toast(message: string, action?: { label: string; run(): void }): void {
  const box = byId('toast');
  byId('toast-text').textContent = message;
  const button = byId<HTMLButtonElement>('toast-action');
  button.hidden = !action;
  button.textContent = action?.label ?? '';
  button.onclick = () => {
    action?.run();
    box.classList.remove('show');
  };
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => box.classList.remove('show'), action ? 7000 : 3500);
}

// ---------- Numbers ----------

function setText(id: string, text: string): void {
  const node = byId(id);
  if (node.textContent !== text) node.textContent = text;
}

/** Everything that changes once a generation rather than every frame. */
function renderProgress(): void {
  const { history, champion } = evolution;
  const firstLap = history.find((g) => Number.isFinite(g.bestLap));
  const firstFinish = history.find((g) => g.finished > 0);
  setText('milestones', !firstLap
    ? 'No full lap yet.'
    : `First lap: gen ${firstLap.generation}. First ${RACE.targetLaps}-lap finish: ${firstFinish ? `gen ${firstFinish.generation}` : 'not yet'}.`);
  setText('brain-line', brain
    ? `${brain.track}, generation ${brain.generation}, ${brain.bestLap ? `best lap ${formatLap(brain.bestLap)}` : 'no full lap yet'}`
    : champion ? 'Nothing saved yet.' : 'Nothing saved yet. Finish a generation first.');
  byId<HTMLButtonElement>('brain-save').disabled = !champion;
  for (const id of ['brain-test', 'brain-train', 'brain-export']) byId<HTMLButtonElement>(id).disabled = !brain;
  const race = byId<HTMLButtonElement>('race');
  race.disabled = !findRival();
  race.title = race.disabled ? 'Finish a generation first' : 'Drive against it yourself, over 3 laps';
}

const timing = Array.from({ length: 5 }, (_, i) => {
  const label = element('dt');
  const value = element('dd');
  byId('timing').append(element('div', { className: i === 2 ? 'best' : '' }, label, value));
  return { label, value };
});

function timingValues(): [string, string][] {
  const lapOf = (car: Car): string => `${Math.min(RACE.targetLaps, car.laps + 1)} / ${RACE.targetLaps}`;
  const clock = (time: number): [string, string] => ['Race clock', `${time.toFixed(1)}s`];
  if (mode.kind === 'race') {
    const { player, rival, gap, time } = mode.duel;
    return [
      ['Your lap', lapOf(player)],
      [gap < 0 ? 'Behind by' : 'Ahead by', `${Math.abs(gap).toFixed(2)}s`],
      ['Your best lap', formatLap(player.bestLap)],
      ["Rival's best lap", formatLap(rival.bestLap)],
      clock(time),
    ];
  }
  if (mode.kind === 'test') {
    const car = mode.race.cars[0]!;
    return [
      ['Lap', lapOf(car)],
      ['Speed', formatSpeed(car.speed)],
      ['Best lap', formatLap(car.bestLap)],
      ['Best in training here', formatLap(evolution.bestLap)],
      clock(mode.race.time),
    ];
  }
  const { race, history } = evolution;
  const last = history[history.length - 1];
  return [
    ['Generation', String(evolution.generation)],
    ['Cars alive', `${race.alive} / ${race.cars.length}`],
    ['Best lap', formatLap(evolution.bestLap)],
    ['Finished last gen', last ? String(last.finished) : '–'],
    clock(race.time),
  ];
}

function renderNumbers(): void {
  timingValues().forEach(([label, value], i) => {
    const cell = timing[i]!;
    if (cell.label.textContent !== label) cell.label.textContent = label;
    if (cell.value.textContent !== value) cell.value.textContent = value;
  });
  const covered = Math.max(0, Math.min(1, leader.maxProgress / evolution.track.length - leader.laps));
  setText('leader-line', leader.status === 'finished'
    ? `Finished, best lap ${formatLap(leader.bestLap)}`
    : `Lap ${Math.min(RACE.targetLaps, leader.laps + 1)} of ${RACE.targetLaps}, ${Math.round(covered * 100)}% round, ${formatSpeed(leader.speed)}`);
}

/** The champion's fastest lap, worked out once per champion. */
const traces = new WeakMap<Champion, TracePoint[] | null>();
function racingLine(): TracePoint[] | null {
  const { champion, track } = evolution;
  if (!showLine || !champion || !Number.isFinite(champion.bestLap)) return null;
  let line = traces.get(champion);
  if (line === undefined) traces.set(champion, (line = traceBestLap(track, champion.genome)));
  return line;
}

// ---------- Frame loop ----------

/** Follows the car in front, without flickering between two side by side. */
function followLeader(): void {
  const { race } = evolution;
  const front = race.leader();
  if (leader.status !== 'racing' || !race.cars.includes(leader) || front.maxProgress > leader.maxProgress + 12) {
    leader = front;
  }
}

let previous = performance.now();
let owed = 0; // simulated seconds still to run

function frame(now: number): void {
  requestAnimationFrame(frame);
  const elapsed = Math.min(0.1, Math.max(0, (now - previous) / 1000));
  previous = now;
  if (drawing.active) {
    trackView.drawSketch(drawing.current);
    return;
  }
  if (!paused && !helpDialog.open) {
    // Speed changes only how many fixed steps run, never their size.
    owed += elapsed * (mode.kind === 'race' ? pace : speed);
    const deadline = performance.now() + FRAME_BUDGET;
    while (owed >= DT) {
      step();
      owed -= DT;
      if (performance.now() > deadline) owed %= DT; // too slow to keep up, so drop the rest
    }
  }
  if (mode.kind === 'train') followLeader();
  const cars = mode.kind === 'race' ? [mode.duel.rival] : (mode.kind === 'test' ? mode.race : evolution.race).cars;
  const over = mode.kind === 'race' ? mode.duel.over : mode.kind === 'test' && mode.race.over;
  const line = racingLine();
  trackView.draw({
    track: evolution.track,
    cars,
    leader,
    player: mode.kind === 'race' ? mode.duel.player : undefined,
    line,
    blend: over ? 1 : owed / DT,
  });
  byId('speed-key').hidden = !line;
  networkView.draw(leader);
  renderNumbers();
  renderStageMessage();
}

setSpeed(speed);
setPace(pace);
readMutation();
readPopulation();
lineToggle.setAttribute('aria-pressed', String(showLine));
setView('fitness');
setMode(mode);
renderProgress();
// Canvas text needs the font loaded before the first frame.
void document.fonts.load("500 15px 'Barlow Condensed'").finally(() => requestAnimationFrame(frame));

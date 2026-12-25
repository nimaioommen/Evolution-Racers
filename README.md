# Evolution Racers

Draw a race track and watch 100 cars teach themselves to drive it. Each car is steered by a tiny neural network, and a genetic algorithm breeds better drivers every generation. Both are written from scratch in TypeScript, with no machine learning libraries and no backend. Once they are good enough, race the best one yourself.

**[Play it in your browser](https://nimaioommen.github.io/Evolution-Racers/)**

![The dashboard: cars on Harbour Loop with the best lap's racing line, the leading car's sensors and network, and the fitness graph](docs/screenshot.png)

## Run it on your own computer

You need [Node.js](https://nodejs.org) 22.18 or newer.

```bash
npm install
```

```bash
npm run dev
```

Then open <http://localhost:5173/Evolution-Racers/>.

| Command | What it does |
| --- | --- |
| `npm test` | Runs the test suite |
| `npm run headless` | Trains on all three presets with no browser and prints the results |
| `npm run build` | Type-checks and builds the site into `dist/` |
| `npm run preview` | Serves the built site locally |
| `npm run test:e2e` | Runs the browser tests against the built site. Needs `npm run build` and `npx playwright install` first |

## Using it

- **Draw a track:** press "Draw a track", drag one loop and finish where you started. Cars race in the direction you draw. If the track won't work, the message says why and a red ring marks the spot. Changing the width retries the same drawing. Your tracks are kept in your browser.
- **Race the best car:** drive against it over 3 laps with the arrow keys or WASD, or on-screen buttons on a touch screen. Easy pace runs the whole race at 60% speed, for both cars. A car from about generation 7 is beatable; a well-trained one is not easy.
- **Racing line:** the fastest lap so far, brighter where the car is faster.
- **Speed:** 1x, 5x or 20x. This only changes how many steps run per frame, so it never changes the result. A slow computer may not reach 20x.
- **Mutation rate and population:** apply from the next generation.
- **Seed:** the same seed, track and settings always give the same run. Applies when you press Reset.
- **Saved brain:** "Save best" keeps the best driver in your browser. Pick another track and press "Test on this track" to see if it copes somewhere new, or "Train from it" to carry on evolving from it. You can export it to a file and import it again.
- Each track keeps its own training while the page is open. Reloading the page starts again, so save the best brain first if you want to keep it.

Space pauses. Escape cancels drawing or leaves a race or test.

## How it works

### The car's brain

Eight inputs go through one hidden layer of eight neurons to two outputs, 90 weights in total.

- **Inputs:** the distance to the wall along seven sensors (80°, 45° and 20° to each side, and straight ahead), plus speed.
- **Outputs:** steering (left to right) and throttle (brake to accelerate).

Each neuron multiplies its inputs by its weights, adds them up with a bias, and squashes the total to between -1 and 1 with `tanh`. Tyre grip is limited, so a car that goes too fast runs wide and has to learn to brake.

### Fitness

- **Progress:** 1,000 points per lap along the centreline, for up to 3 laps.
- **Speed bonus:** once a lap is complete, 1,000 × (time for a lap at top speed ÷ best lap time).

Progress is tracked as a running total that goes down when a car reverses, and only a new furthest point scores. Driving backwards, repeating a stretch or shuffling over the start line earns nothing.

A car is out if any part of its body touches a wall, or if it gains less than 60 units of new track in 2 seconds.

### Racing a person

Your car has the same engine, brakes and grip as the evolved cars. To make it drivable with keys, it gets three kinds of help: walls slow it down instead of ending its race, its turning speed is capped, and it straightens up slightly when you let go of the steering.

### Evolution

This works like natural selection. Each generation:

1. The best 4% are copied unchanged.
2. Parents are chosen by tournament: pick four cars at random and keep the fittest.
3. Crossover mixes two parents, neuron by neuron.
4. Mutation randomly changes some weights.

## Does it learn?

Yes, on every preset with every seed tested. These figures come from `npm run headless`, which prints the full table. They are for 100 cars, a 10% mutation rate and seeds 1, 2 and 3, comparing generation 1 with generation 30.

| Track | Seed | Best fitness | Mean fitness | Finished 3 laps | Best lap |
| --- | --- | --- | --- | --- | --- |
| Harbour Loop | 1 | 187 → 3790 | 24 → 2160 | 0 → 52 | none → 14.17s |
| Harbour Loop | 2 | 323 → 3808 | 16 → 3483 | 0 → 91 | none → 13.85s |
| Harbour Loop | 3 | 198 → 3772 | 12 → 2623 | 0 → 68 | none → 14.48s |
| Serpent Pass | 1 | 255 → 3796 | 20 → 3004 | 0 → 77 | none → 17.11s |
| Serpent Pass | 2 | 332 → 3813 | 16 → 3343 | 0 → 87 | none → 16.75s |
| Serpent Pass | 3 | 268 → 3792 | 12 → 2417 | 0 → 60 | none → 17.20s |
| Ridge Circuit | 1 | 96 → 3775 | 11 → 2580 | 0 → 65 | none → 17.42s |
| Ridge Circuit | 2 | 154 → 3693 | 8 → 2079 | 0 → 53 | none → 19.50s |
| Ridge Circuit | 3 | 109 → 3727 | 8 → 2030 | 0 → 51 | none → 18.58s |

The best driver from each track was then sent round the tracks it had never seen:

| Trained on | Harbour Loop | Serpent Pass | Ridge Circuit |
| --- | --- | --- | --- |
| Harbour Loop | 3.00 laps, finished, best 13.85s | 3.00 laps, finished, best 16.77s | 3.00 laps, finished, best 17.55s |
| Serpent Pass | 3.00 laps, finished, best 14.20s | 3.00 laps, finished, best 16.75s | 3.00 laps, finished, best 17.90s |
| Ridge Circuit | 3.00 laps, finished, best 13.97s | 3.00 laps, finished, best 16.61s | 3.00 laps, finished, best 17.42s |

The best score never falls, because the best cars are replayed unchanged on an identical track. The mean wobbles from one generation to the next, because mutation keeps producing some bad drivers.

## Code layout

```
src/sim/      The simulation. No browser code, checked by tsconfig.sim.json
src/ui/       Drawing, dashboard and controls. Only reads the simulation
scripts/      Headless training
tests/        Collision, sensors, progress, track rules, genetics, racing and learning
e2e/          The whole app in Chromium, Firefox and WebKit (Safari's engine)
```

The simulation always advances in steps of 1/60 second and takes all its randomness from one seeded generator.

## Deployment

`.github/workflows/deploy.yml` runs the tests, browser tests, build and headless training on every pull request, and deploys to GitHub Pages on every push to `main`. In the repository, set **Settings > Pages > Source** to **GitHub Actions** once. If you rename the repository, change `base` in `vite.config.ts` to match.

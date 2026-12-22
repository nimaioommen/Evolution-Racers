import { type Point, resampleClosed } from './geometry.ts';
import { buildTrack, type Track } from './track.ts';

interface Preset {
  name: string;
  blurb: string;
  halfWidth: number;
  /** Corner points; the usual track pipeline rounds them off. */
  points: readonly (readonly [number, number])[];
}

export const PRESETS: readonly Preset[] = [
  {
    name: 'Harbour Loop',
    blurb: 'Long straights, heavy braking',
    halfWidth: 34,
    points: [
      [560, 80], [980, 80], [1110, 130], [1120, 260], [1010, 330], [860, 330],
      [800, 420], [880, 500], [1040, 510], [1090, 590], [1020, 650], [640, 650],
      [560, 570], [540, 420], [430, 370], [340, 440], [320, 590], [230, 650],
      [110, 610], [80, 470], [80, 200], [160, 90], [340, 80],
    ],
  },
  {
    name: 'Serpent Pass',
    blurb: 'Back-to-back hairpins',
    halfWidth: 32,
    points: [
      [600, 650], [160, 650], [80, 590], [80, 130], [150, 70], [250, 90], [290, 180],
      [290, 420], [340, 510], [430, 510], [480, 420], [480, 180], [530, 80], [630, 80],
      [680, 180], [680, 420], [730, 510], [820, 510], [870, 420], [870, 180], [930, 80],
      [1050, 80], [1120, 170], [1120, 580], [1040, 650],
    ],
  },
  {
    name: 'Ridge Circuit',
    blurb: 'Technical, mixed corners',
    halfWidth: 30,
    points: [
      [420, 650], [180, 650], [80, 580], [90, 470], [200, 420], [330, 440], [420, 380],
      [390, 290], [250, 270], [120, 270], [70, 180], [130, 80], [300, 70], [480, 100],
      [560, 190], [560, 330], [620, 420], [720, 400], [740, 290], [700, 180], [760, 80],
      [920, 70], [1090, 90], [1130, 190], [1060, 280], [920, 300], [880, 390], [960, 460],
      [1100, 470], [1130, 570], [1050, 650], [820, 640], [700, 570], [560, 580],
    ],
  },
];

export function presetTrack(index: number): Track {
  const preset = PRESETS[index]!;
  const corners: Point[] = preset.points.map(([x, y]) => ({ x, y }));
  const result = buildTrack(preset.name, resampleClosed(corners, 8), preset.halfWidth);
  if (!result.ok) throw new Error(`Preset "${preset.name}" is invalid: ${result.message}`);
  return result.track;
}

export const COLOURS = {
  text: '#eef1f4',
  muted: '#9ba4af',
  best: '#9887ef',
  player: '#f2c230',
  positive: '#338ced',
  negative: '#e76624',
  neutral: '#383d45',
  danger: '#f06a63',
} as const;

export const FONT = "'Barlow Condensed', 'Arial Narrow', sans-serif";

/** Matches a canvas's pixels to its size on the page. Returns true if it changed. */
export function fitCanvas(canvas: HTMLCanvasElement): boolean {
  const dpr = window.devicePixelRatio || 1;
  const width = Math.round(canvas.clientWidth * dpr);
  const height = Math.round(canvas.clientHeight * dpr);
  if (canvas.width === width && canvas.height === height) return false;
  canvas.width = width;
  canvas.height = height;
  return true;
}

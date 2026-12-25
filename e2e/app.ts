import { test as base, expect, type Page } from '@playwright/test';

/** Opens the app and fails the test if anything goes wrong in the console. */
export const test = base.extend<{ app: Page }>({
  app: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
    page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
    await page.goto('./');
    await use(page);
    expect(problems).toEqual([]);
  },
});
export { expect };

/** The value under a label in the timing strip. */
export const timing = (page: Page, label: string) =>
  page.locator('#timing div').filter({ has: page.getByText(label, { exact: true }) }).locator('dd');

export async function finishGenerations(page: Page, count: number): Promise<void> {
  await page.getByRole('button', { name: '20x' }).click();
  await expect.poll(async () => Number(await timing(page, 'Generation').textContent()), { timeout: 50_000 })
    .toBeGreaterThan(count);
}

/** Drags through points given in track coordinates (the map is 1200 by 720). */
export async function draw(page: Page, points: [number, number][]): Promise<void> {
  const box = (await page.locator('#track-canvas').boundingBox())!;
  const scale = Math.min(box.width / 1200, box.height / 720);
  const at = ([x, y]: [number, number]): [number, number] => [
    box.x + (box.width - 1200 * scale) / 2 + x * scale,
    box.y + (box.height - 720 * scale) / 2 + y * scale,
  ];
  await page.mouse.move(...at(points[0]!));
  await page.mouse.down();
  for (const p of points.slice(1)) await page.mouse.move(...at(p), { steps: 4 });
  await page.mouse.up();
}

export function ring(rx: number, ry: number): [number, number][] {
  return Array.from({ length: 41 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2;
    return [600 + rx * Math.cos(a), 360 + ry * Math.sin(a)];
  });
}

/**
 * Moves a fake clock on in tenths of a second, the longest gap between frames
 * the app will simulate in full. Every physics step still runs, but far fewer
 * frames are drawn, which matters on machines with no graphics card.
 */
export async function skip(page: Page, seconds: number): Promise<void> {
  for (let i = 0; i < seconds * 10; i++) await page.clock.fastForward(100);
}

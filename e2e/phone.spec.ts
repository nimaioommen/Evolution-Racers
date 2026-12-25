import { expect, finishGenerations, test, timing } from './app.ts';

test('fits a phone and can be raced by touch', async ({ app }) => {
  expect(await app.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await finishGenerations(app, 1);
  await app.getByRole('button', { name: 'Race the best car' }).tap();
  const go = app.getByRole('button', { name: 'Go', exact: true });
  await expect(go).toBeVisible();
  await expect(app.locator('#stage-message')).toBeHidden({ timeout: 15_000 }); // countdown over
  // Without power the car has not reached the first timing point; with it, the gap starts to count.
  await go.dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, bubbles: true });
  await expect(timing(app, 'Behind by')).toBeVisible();
  expect(await app.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

import { readFile } from 'node:fs/promises';
import { draw, expect, finishGenerations, ring, skip, test, timing } from './app.ts';

test('trains, and keeps each track\'s progress when switching', async ({ app }) => {
  await finishGenerations(app, 2);
  await app.getByRole('button', { name: /Serpent Pass/ }).click();
  await expect(timing(app, 'Generation')).toHaveText('1');
  await app.getByRole('button', { name: /Harbour Loop/ }).click();
  // The strip is redrawn on the next frame, so wait for it rather than reading it once.
  await expect.poll(async () => Number(await timing(app, 'Generation').textContent()), { timeout: 2000 }).toBeGreaterThan(2);
  await app.getByRole('button', { name: 'Table' }).click();
  expect(await app.locator('#history-chart tbody tr').count()).toBeGreaterThan(1);
});

test('pauses with the button and with Space, even after clicking elsewhere', async ({ app }) => {
  await app.getByRole('button', { name: '5x' }).click();
  await app.keyboard.press('Space');
  await expect(app.getByRole('button', { name: 'Resume' })).toBeVisible();
  const clock = await timing(app, 'Race clock').textContent();
  await app.waitForTimeout(300);
  await expect(timing(app, 'Race clock')).toHaveText(clock!);
  await app.getByRole('button', { name: 'Resume' }).click();
  await expect(timing(app, 'Race clock')).not.toHaveText(clock!);
});

test('rejects bad drawings with a reason, then accepts a good one and remembers it', async ({ app }) => {
  await app.getByRole('button', { name: 'Draw a track' }).click();
  const banner = app.locator('#banner');
  await draw(app, [[200, 200], [900, 200], [900, 500]]);
  await expect(banner).toContainText('not closed');
  await draw(app, [[200, 150], [1000, 560], [1000, 150], [200, 560], [200, 150]]);
  await expect(banner).toContainText('crosses itself');
  await draw(app, ring(420, 240));
  const mine = app.getByRole('button', { name: /^My track 1/ });
  await expect(mine).toHaveAttribute('aria-pressed', 'true');
  await expect(banner).toBeHidden();

  await app.reload();
  await mine.click();
  await app.getByRole('button', { name: 'Delete My track 1' }).click();
  await expect(mine).toHaveCount(0);
  await app.getByRole('button', { name: 'Undo' }).click();
  await expect(mine).toHaveCount(1);
});

test('still opens a track drawn in version 1', async ({ app }) => {
  await app.evaluate((points) => {
    localStorage.setItem('evolution-racers:drawing', JSON.stringify({ halfWidth: 32, points }));
  }, ring(420, 240));
  await app.reload();
  await expect(app.getByRole('button', { name: /^My track 1/ })).toBeVisible();
});

test('saves, exports, imports and tests a brain', async ({ app }) => {
  await finishGenerations(app, 1);
  await app.getByRole('button', { name: 'Save best' }).click();
  await expect(app.locator('#brain-line')).toContainText('Harbour Loop, generation');
  const download = app.waitForEvent('download');
  await app.getByRole('button', { name: 'Export file' }).click();
  const text = await readFile(await (await download).path(), 'utf8');
  expect(JSON.parse(text).weights).toHaveLength(90);

  await app.locator('#brain-file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(app.locator('#toast')).toContainText('not an Evolution Racers brain');
  await app.locator('#brain-file').setInputFiles({ name: 'good.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(app.locator('#toast')).toContainText('Brain loaded');

  await app.getByRole('button', { name: /Ridge Circuit/ }).click();
  await app.getByRole('button', { name: 'Test on this track' }).click();
  await expect(app.locator('#banner')).toContainText(/finished|crashed|stopped|ran out/);
  await app.getByRole('button', { name: 'Back to training' }).click();
  await expect(timing(app, 'Generation')).toBeVisible();
});

test('races the player against the best car to a result', async ({ page }) => {
  await page.clock.install(); // run the race as fast as the computer can, not in real time
  await page.goto('./');
  await page.getByRole('button', { name: 'Draw a track' }).click();
  await page.clock.runFor(50);
  await draw(page, ring(170, 150)); // about the shortest track allowed
  await page.getByRole('button', { name: '20x' }).click();
  const race = page.getByRole('button', { name: 'Race the best car' });
  for (let i = 0; i < 20 && await race.isDisabled(); i++) await page.clock.runFor(1000);
  await race.click();
  await page.clock.runFor(100);
  await expect(page.locator('#message-title')).toHaveText('3');
  await page.getByRole('button', { name: 'Full pace' }).click();
  await page.clock.runFor(3500);
  await page.keyboard.down('ArrowUp');
  await page.clock.runFor(1500);
  expect(Number.parseFloat((await timing(page, 'Race clock').textContent())!)).toBeGreaterThan(1);
  const again = page.getByRole('button', { name: 'Race again' });
  for (let i = 0; i < 80 && !await again.isVisible(); i++) await skip(page, 1);
  await expect(page.locator('#message-title')).toHaveText(/You win|Beaten by/);
  await again.click();
  await page.clock.runFor(100);
  await expect(page.locator('#message-title')).toHaveText('3');
  await page.keyboard.press('Escape');
  await expect(timing(page, 'Generation')).toBeVisible();
});

test('explains itself, pausing while the explanation is open', async ({ app }) => {
  await app.getByRole('button', { name: 'How it works' }).click();
  await expect(app.getByRole('heading', { name: 'How the cars learn' })).toBeVisible();
  const clock = await timing(app, 'Race clock').textContent();
  await app.waitForTimeout(300);
  await expect(timing(app, 'Race clock')).toHaveText(clock!);
  await app.keyboard.press('Escape');
  await expect(app.locator('#help-dialog')).toBeHidden();
});

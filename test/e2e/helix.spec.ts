// Helix / HX (#75): no connection, "Download preset" makes a .hlx with the values of the card.
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { closeDevice, open, openDevice, search, text } from './fixtures.ts';

test('helix: a preset file instead of a connection, with the values on the card', async ({ page }) => {
  const errors = await open(page, { kemper: true });
  await page.selectOption('#devSel', 'helix'); // opens the device sheet
  await expect(page.locator('body')).toHaveClass(/dev-file/);
  await expect(text(page, 'brandSub')).toHaveText('voor Line 6 Helix / HX (presetbestand)');
  await expect(page.locator('#sendBtn')).toHaveText('Preset downloaden');
  for (const id of ['midiBtn', 'fxBtn', 'midiStatus', 'live']) await expect(page.locator('#' + id)).toBeHidden();
  await openDevice(page);
  await expect(page.locator('.file-only')).toBeVisible();
  await closeDevice(page);
  await search(page);
  await expect(page.locator('.dial')).toHaveCount(12);
  await expect(text(page, 'aiStatus')).toHaveText('Klaar. Pas aan waar nodig en download het presetbestand voor de Helix.');
  await expect(page.locator('#grp_amp .rec')).toHaveText('ToneMatch kiest de US Deluxe Nrm-versterker met het 1x12 US Deluxe-cabinet voor dit toontype.');
  await expect(page.locator('#sendBtn')).toBeEnabled();

  await page.focus('#k_gain');
  await page.keyboard.press('PageUp');
  const gain = Number(await page.locator('#o_gain').innerText());
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#sendBtn')]);
  expect(download.suggestedFilename()).toBe('ToneMatch - Sultans of Swing.hlx');
  const file = JSON.parse(readFileSync((await download.path())!, 'utf8'));
  expect(file.schema).toBe('L6Preset');
  expect(file.data.meta.name).toBe('Sultans of Swing');
  expect(file.data.tone.dsp0.block1.Drive).toBeCloseTo(gain / 10, 5);
  await expect(text(page, 'sendStatus')).toContainText('ToneMatch - Sultans of Swing.hlx');
  await page.focus('#k_gain');
  await page.keyboard.press('PageUp');
  await expect(text(page, 'sendStatus')).toHaveText(''); // the file no longer matches the card

  await page.selectOption('#devSel', 'kemper');
  await expect(page.locator('body')).not.toHaveClass(/dev-file/);
  await expect(page.locator('#midiBtn')).toBeVisible();
  expect(errors).toEqual([]);
});

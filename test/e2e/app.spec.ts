// The general flow and the Kemper path (Chromium, simulated Kemper).
import { expect, test } from '@playwright/test';
import { open, search, text } from './fixtures.ts';

const nrpn = (page: number, num: number, v: number) => {
  const x = Math.round((v / 10) * 16383);
  return [[0xb0, 99, page], [0xb0, 98, num], [0xb0, 6, x >> 7], [0xb0, 38, x & 127]];
};
const sent = (page: import('@playwright/test').Page) => page.evaluate(() => (window as any).__kemper.sent as number[][]);

test('search, suggestion, guitars, remembered tone and version', async ({ page }) => {
  const errors = await open(page);
  const version = await page.locator('meta[name="version"]').getAttribute('content');
  await expect(text(page, 'ver')).toHaveText('ToneMatch v' + version);
  await expect(text(page, 'ver')).toHaveAttribute('href', 'https://github.com/DonnyWeijers/tonematch/releases/tag/v' + version);
  await search(page);
  await expect(text(page, 'song')).toHaveText('Sultans of Swing – Dire Straits');
  await expect(text(page, 'desc')).toContainText('Artiest-voorstel (strak en helder)');
  await expect(page.locator('#catChips .chip.on')).toHaveText('Clean');
  await expect(page.locator('.dial')).toHaveCount(34);
  await expect(text(page, 'o_gain')).toHaveText('1.4'); // clean 2.0, Les Paul -0.6
  await page.click('#gtrChips .chip:has-text("Telecaster")');
  await expect(text(page, 'o_gain')).toHaveText('2.6');
  await expect(text(page, 'gtrNote')).toContainText('Squier Telecaster 2019');
  expect(await page.evaluate(() => localStorage.getItem('gtr'))).toBe('"tele"');
  await page.click('#catChips .chip:has-text("High gain")');
  await expect(text(page, 'o_gain')).toHaveText('9.1');
  await page.click('#saveBtn');
  await expect(text(page, 'sendStatus')).toHaveText('Opgeslagen voor Dire Straits met deze gitaar.');
  await search(page);
  await expect(text(page, 'desc')).toHaveText('Je opgeslagen instelling voor deze artiest met deze gitaar.');
  await expect(text(page, 'o_gain')).toHaveText('9.1');
  expect(errors).toEqual([]);
});

test('Kemper: diagnose, scan, load the chosen rig, send and live', async ({ page }) => {
  const errors = await open(page, { kemper: true });
  await page.click('#midiBtn');
  await expect(text(page, 'midiStatus')).toHaveText('Verbonden. Kies de Kemper-uitgang.');
  await page.click('#testBtn');
  await expect(text(page, 'midiStatus')).toContainText('Verbinding in twee richtingen werkt. Actieve rig: "Clean Rig"');
  await search(page);
  await page.click('#rigCount');
  await page.fill('#pTo', '1');
  await page.click('#scanBtn');
  await expect(page.locator('#rigList .rigrow')).toHaveCount(5, { timeout: 15_000 });
  await page.click('#rigList [data-p="0:3"]');
  await page.click('#selBtn');
  await expect(text(page, 'scanSt')).toHaveText('Rig geladen en gecontroleerd: "Rig P1-3". Er is nog niets overschreven.');
  await expect(text(page, 'rigPillT')).toHaveText('Rig P1-3 (P1-3)');
  const before = (await sent(page)).length;
  await page.click('#sendBtn');
  await expect(text(page, 'sendStatus')).toContainText('Verstuurd naar "Rig P1-3"');
  const out = (await sent(page)).slice(before).filter((m) => m[0] === 0xb0);
  expect(out.slice(0, 2)).toEqual([[0xb0, 47, 0], [0xb0, 52, 1]]); // selects the chosen rig again first
  expect(out).toHaveLength(2 + 34 * 4 + 5 * 4); // then 34 knobs + 5 effect switches, 4 CCs each
  expect(JSON.stringify(out)).toContain(JSON.stringify(nrpn(10, 4, 1.4)).slice(1, -1)); // amp gain
  await page.check('#live');
  await page.focus('.dial[data-k="gain"]');
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => JSON.stringify((await sent(page)).slice(-4))).toBe(JSON.stringify(nrpn(10, 4, 1.5)));
  expect(errors).toEqual([]);
});

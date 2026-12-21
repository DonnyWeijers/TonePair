// Rhythm/Lead switch: the lead part follows the rhythm part, sends only what changed, and only to a checked rig.
import { expect, test, type Page } from '@playwright/test';
import { open, search, text } from './fixtures.ts';

const sent = (page: Page) => page.evaluate(() => (window as any).__kemper.sent as number[][]);
/** The Kemper parameters (page, number) written with NRPN after message `from`, with their 14-bit values. */
const writes = async (page: Page, from: number) => {
  const out: Record<string, number> = {};
  let pg = 0, num = 0, hi = 0;
  for (const m of (await sent(page)).slice(from)) {
    if (m[0] !== 0xb0) continue;
    if (m[1] === 99) pg = m[2];
    if (m[1] === 98) num = m[2];
    if (m[1] === 6) hi = m[2];
    if (m[1] === 38) out[pg + ':' + num] = hi * 128 + m[2];
  }
  return out;
};
const fx = (page: Page) => page.evaluate(() => (window as any).__fx.sets as { par: string; v?: number }[]);

async function ready(page: Page) {
  await page.click('#midiBtn');
  await search(page);
  await page.selectOption('#rigSel', 'current');
  await page.click('#sendBtn');
  await expect(text(page, 'sendStatus')).toContainText('bevestigd', { timeout: 10_000 });
}

test('the switch: keyboard, state for screen readers, own values per part, tip and remembered part', async ({ page }) => {
  const errors = await open(page);
  await search(page);
  const rhythm = page.locator('#partChips [data-part="rhythm"]');
  const lead = page.locator('#partChips [data-part="lead"]');
  await expect(page.locator('#partChips')).toHaveAttribute('role', 'group');
  await expect(rhythm).toHaveAttribute('aria-pressed', 'true');
  await expect(lead).toHaveText('Solo');
  await expect(text(page, 'partTip')).toBeHidden();
  const gain = await text(page, 'o_gain').textContent();
  await lead.focus();
  await page.keyboard.press('Enter');
  await expect(lead).toHaveAttribute('aria-pressed', 'true');
  await expect(rhythm).toHaveAttribute('aria-pressed', 'false');
  await expect(text(page, 'partTip')).toContainText('Een solo heeft meestal een paar dB meer nodig');
  await expect(text(page, 'o_gain')).toHaveText((Number(gain) + 1).toFixed(1));
  await expect(page.locator('[data-g="dly"]')).toBeChecked();
  // a change in the lead part stays there
  await page.focus('#k_gain');
  await page.keyboard.press('Shift+ArrowUp');
  const leadGain = await text(page, 'o_gain').textContent();
  await page.keyboard.press('Shift+Tab'); // back to the switch
  await rhythm.click();
  await expect(text(page, 'o_gain')).toHaveText(gain!);
  await lead.click();
  await expect(text(page, 'o_gain')).toHaveText(leadGain!);
  // remembered per song: a new search of the song opens the lead part
  expect(await page.evaluate(() => localStorage.getItem('songParts'))).toBe('{"dire straits|sultans of swing":"lead"}');
  await search(page);
  await expect(lead).toHaveAttribute('aria-pressed', 'true');
  await expect(text(page, 'o_gain')).toHaveText((Number(gain) + 1).toFixed(1));
  await rhythm.click();
  expect(await page.evaluate(() => localStorage.getItem('songParts'))).toBe('{}');
  expect(errors).toEqual([]);
});

test('Kemper: switching parts with live editing sends only the knobs that changed', async ({ page }) => {
  const errors = await open(page, { kemper: true });
  await ready(page);
  await page.check('#live');
  let from = (await sent(page)).length;
  await page.locator('#partChips [data-part="lead"]').click();
  // gain 1.4 -> 2.4, mid 5 -> 6, delay mix 0 -> 2.5, and the drive and delay blocks switched on
  await expect.poll(async () => Object.keys(await writes(page, from)).sort()).toEqual(['10:4', '11:5', '50:0', '50:16', '50:17', '50:3', '50:6', '60:3', '60:69']);
  const w = await writes(page, from);
  expect(w['10:4']).toBe(Math.round((2.4 / 10) * 16383));
  expect(w['11:5']).toBe(Math.round((6 / 10) * 16383));
  expect(w['60:69']).toBe(Math.round((2.5 / 10) * 16383));
  from = (await sent(page)).length;
  await page.locator('#partChips [data-part="rhythm"]').click();
  await expect.poll(async () => Object.keys(await writes(page, from)).sort()).toEqual(['10:4', '11:5', '50:3', '60:3', '60:69']);
  expect((await writes(page, from))['10:4']).toBe(Math.round((1.4 / 10) * 16383));
  // with live editing off nothing goes out until Send
  await page.uncheck('#live');
  from = (await sent(page)).length;
  await page.locator('#partChips [data-part="lead"]').click();
  await page.waitForTimeout(400);
  expect(await sent(page)).toHaveLength(from);
  expect(errors).toEqual([]);
});

test('Kemper: when the rig check fails, switching parts sends nothing', async ({ page }) => {
  const errors = await open(page, { kemper: true });
  await page.click('#midiBtn');
  await search(page);
  await page.selectOption('#rigSel', 'current');
  await page.selectOption('#proto', 'sysex');
  await page.evaluate(() => { (window as any).__kemper.mode = 'rig'; });
  await page.click('#sendBtn');
  await expect(text(page, 'sendStatus')).toContainText('actieve rig is gewijzigd', { timeout: 10_000 });
  await page.check('#live');
  const from = (await sent(page)).length;
  await page.locator('#partChips [data-part="lead"]').click();
  await expect(text(page, 'o_gain')).toHaveText('2.4'); // the card still shows the lead part
  await page.waitForTimeout(400);
  expect(await sent(page)).toHaveLength(from);
  expect(errors).toEqual([]);
});

test('FX100: switching parts with live editing sends only the knobs the FX100 has that changed', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await open(page, { fx100: {} });
  await page.selectOption('#devSel', 'fx100');
  await search(page);
  await page.click('#fxBtn');
  await expect(text(page, 'fxStatus')).toHaveText(/^Verbonden/, { timeout: 30_000 });
  await page.click('#sendBtn');
  await expect(text(page, 'sendStatus')).toContainText('instellingen staan op de FX100', { timeout: 30_000 });
  await page.check('#live');
  const from = (await fx(page)).length;
  await page.locator('#partChips [data-part="lead"]').click();
  await expect(text(page, 'partTip')).toContainText('FX100');
  await expect.poll(async () => [...new Set((await fx(page)).slice(from).map((s) => s.par))].sort()).toEqual(['Drive', 'FX2Enable', 'FX2Mix', 'Mid']);
  expect((await fx(page)).slice(from).filter((s) => s.par === 'Drive').at(-1)?.v).toBe(0.24);
  expect(errors).toEqual([]);
});

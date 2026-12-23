// The action bar (docs/ui-architecture.md, section 5): one main button per situation, the result of a send as a chip
// that opens the check table, and what is left to do after a send that did not finish.
import { expect, test, type Page } from '@playwright/test';
import { closeDevice, open, search, text } from './fixtures.ts';

/** The bar's main button: the visible one that is not a secondary (`alt`), icon or chip button. */
const main = (page: Page) => page.locator('#actionBar button:not(.alt):not(.chip):visible');
const sentCount = (page: Page) => page.evaluate(() => (window as any).__kemper.sent.length as number);

test('Kemper: Connect, Choose a rig, Send, then Check my tone; the chip opens the check table', async ({ page }) => {
  const errors = await open(page, { kemper: true });
  await search(page);
  await expect(main(page)).toHaveText('Verbind');
  await main(page).click();
  await expect(page.locator('#sheet-device')).toBeVisible();
  await page.locator('#midiBtn').click();
  await expect(text(page, 'sheetState')).toHaveText('Verbonden, kies nog een rig');
  await closeDevice(page);
  await expect(main(page)).toHaveText('Kies een rig');
  await main(page).click();
  await expect(page.locator('#rigSel')).toBeFocused();
  await page.locator('#rigSel').selectOption('current');
  expect(await sentCount(page)).toBe(0); // no press on Send yet
  await closeDevice(page);
  await expect(main(page)).toHaveText('Stuur naar rig');
  await main(page).focus();
  await page.keyboard.press('Enter');
  await expect(text(page, 'sendBtn')).toHaveText('Bezig met sturen…');
  await expect(page.locator('#sendBtn')).toBeDisabled();
  const chip = page.locator('#sentChip');
  await expect(chip).toHaveText('Gestuurd · 40 van 40 gecontroleerd', { timeout: 15_000 });
  await expect(main(page)).toHaveText('Check mijn toon');
  await expect(main(page)).toBeFocused(); // the send button made way for it
  await expect(page.locator('#sendStatus')).toBeHidden();
  await chip.click();
  await expect(page.locator('#sheet-check')).toBeVisible();
  await expect(text(page, 'checkSum')).toContainText('Opslaan doe je op de Kemper.');
  await expect(page.locator('#checkRows tr')).toHaveCount(40);
  // the same tone once more, such as after another rig was chosen on the Stage
  await page.locator('#againBtn').click();
  await expect(page.locator('#sheet-check')).toBeHidden();
  await expect(text(page, 'sendBtn')).toHaveText('Bezig met sturen…');
  await expect(chip).toBeVisible({ timeout: 15_000 });
  // a change makes the check old: Send again is the main button
  await page.focus('#k_gain');
  await page.keyboard.press('ArrowUp');
  await expect(chip).toBeHidden();
  await expect(main(page)).toHaveText('Stuur naar rig');
  expect(errors).toEqual([]);
});

test('Kemper: a cable pulled during a send says how much went out; after connecting nothing is sent by itself', async ({ page }) => {
  await open(page, { kemper: true });
  await page.click('#midiBtn');
  await search(page);
  await page.selectOption('#rigSel', 'current');
  await page.click('#sendBtn');
  await expect.poll(() => sentCount(page)).toBeGreaterThan(40);
  await page.evaluate(() => (window as any).__kemper.unplug());
  await expect(text(page, 'lostNote')).toContainText(/^\d+ van 40 instellingen zijn verstuurd/);
  await expect(page.locator('#sendStatus')).toBeVisible();
  await expect(page.locator('#undoBtn')).toBeHidden(); // the Kemper's old values were not read
  await expect(main(page)).toHaveText('Verbind');
  const before = await sentCount(page);
  await page.evaluate(() => (window as any).__kemper.plug());
  await page.click('#midiBtn');
  await expect(text(page, 'sheetState')).toHaveText('Verbonden');
  await closeDevice(page);
  await expect(main(page)).toHaveText('Stuur opnieuw');
  expect(await sentCount(page)).toBe(before);
  await main(page).click();
  await expect(page.locator('#sentChip')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#lostNote')).toBeHidden();
});

test('FX100: a send that stops partway offers the old tone, which goes back through the same checks', async ({ page }) => {
  const errors = await open(page, { fx100: {}, storage: { device: 'fx100' } });
  await page.click('#fxBtn');
  await expect(text(page, 'fxStatus')).toHaveText(/^Verbonden/, { timeout: 30_000 });
  await search(page);
  await page.click('#sendBtn');
  await expect.poll(() => page.evaluate(() => (window as any).__fx.sets.length)).toBeGreaterThan(1);
  await page.evaluate(() => (window as any).__fx.event('Treble', 0.99)); // a knob turned on the FX100
  await expect(page.locator('#lostNote')).toContainText(/^\d+ van 9 instellingen zijn verstuurd/, { timeout: 15_000 });
  await expect(main(page)).toHaveText('Stuur opnieuw');
  const from = await page.evaluate(() => (window as any).__fx.sets.length as number);
  // another tone on the FX100: nothing is written, and the half-sent tone and its old values are not forgotten
  await page.evaluate(() => (window as any).__fx.rename('Other Tone'));
  await page.locator('#undoBtn').click();
  await expect(text(page, 'sendStatus')).toContainText('Mislukt', { timeout: 15_000 });
  await expect(page.locator('#lostNote')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__fx.sets.length)).toBe(from);
  await page.evaluate(() => (window as any).__fx.rename('Mock Tone'));
  // a second send that stops partway as well keeps the values from before the first
  await page.click('#sendBtn');
  await expect.poll(() => page.evaluate(() => (window as any).__fx.sets.length)).toBeGreaterThan(from + 1);
  await page.evaluate(() => (window as any).__fx.event('Treble', 0.98));
  await expect(page.locator('#undoBtn')).toBeVisible({ timeout: 15_000 });
  const again = await page.evaluate(() => (window as any).__fx.sets.length as number);
  await page.locator('#undoBtn').click();
  await expect(text(page, 'sendStatus')).toContainText('De oude toon staat terug', { timeout: 30_000 });
  await expect(page.locator('#undoBtn')).toBeHidden();
  await expect(main(page)).toHaveText('Stuur naar FX100');
  const back = await page.evaluate((n) => (window as any).__fx.sets.slice(n) as { par: string; v: number }[], again);
  // the values the FX100 had before the send, the turned knob included
  expect(Object.fromEntries(back.map((x) => [x.par, x.v]))).toEqual({
    Drive: 0.4, Bass: 0.5, Mid: 0.5, Treble: 0.5, Presence: 0.5, FX2Enable: 0, FX2Mix: 0.2, FX4Enable: 1, FX4Mix: 0.3,
  });
  const m = await page.evaluate(() => { const { forbidden, bad } = (window as any).__fx; return [forbidden, bad] });
  expect(m).toEqual([[], 0]);
  expect(errors).toEqual([]);
});

test('FX100: a half-sent tone is never offered as the old one', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, { fx100: {}, storage: { device: 'fx100' } });
  await page.click('#fxBtn');
  await expect(text(page, 'fxStatus')).toHaveText(/^Verbonden/, { timeout: 30_000 });
  await search(page);
  const stopPartway = async (treble: number) => {
    const from = await page.evaluate(() => (window as any).__fx.sets.length as number);
    await page.click('#sendBtn');
    await expect.poll(() => page.evaluate(() => (window as any).__fx.sets.length)).toBeGreaterThan(from + 1);
    await page.evaluate((v) => (window as any).__fx.event('Treble', v), treble);
    await expect(page.locator('#sendBtn')).toHaveText('Stuur opnieuw', { timeout: 15_000 });
    await expect(page.locator('#lostNote')).toBeVisible();
  };
  await stopPartway(0.99);
  await expect(page.locator('#undoBtn')).toBeVisible();
  // another delay model on the FX100: the old values no longer fit, and the ones read now are part new
  await page.evaluate(() => (window as any).__fx.moveDelay());
  await stopPartway(0.98);
  await expect(page.locator('#undoBtn')).toBeHidden();
  // nor after another device and back
  await page.selectOption('#devSel', 'manual');
  await page.selectOption('#devSel', 'fx100');
  await page.click('#fxBtn');
  await expect(text(page, 'fxStatus')).toHaveText(/^Verbonden/, { timeout: 30_000 });
  await stopPartway(0.97);
  await expect(page.locator('#undoBtn')).toBeHidden();
  // a finished send makes what is on the FX100 known again
  await page.click('#sendBtn');
  await expect(page.locator('#sentChip')).toBeVisible({ timeout: 30_000 });
  await page.focus('#k_gain');
  await page.keyboard.press('ArrowUp');
  await stopPartway(0.96);
  await expect(page.locator('#undoBtn')).toBeVisible();
});

for (const [locale, label] of [['nl-NL', 'Check mijn toon'], ['en-US', 'Check my tone']] as const) {
  test.describe(`after a send on a phone, ${locale}`, () => {
    test.use({ locale, viewport: { width: 390, height: 844 } });
    test('the main button keeps its label on one line; the chip goes below it', async ({ page }) => {
      await open(page, { kemper: true });
      await page.click('#midiBtn');
      await search(page);
      await page.selectOption('#rigSel', 'current');
      const lines = () => main(page).evaluate((el) => {
        const text = document.createRange();
        text.selectNodeContents(el);
        return text.getClientRects().length;
      });
      expect(await lines()).toBe(1); // "Send to rig"
      await page.click('#sendBtn');
      await expect(page.locator('#sentChip')).toBeVisible({ timeout: 15_000 });
      await expect(main(page)).toHaveText(label);
      expect(await lines()).toBe(1);
      const [bar, button, chip] = await Promise.all(['#actionBar', '#checkBtn', '#sentChip'].map(async (s) => (await page.locator(s).boundingBox())!));
      expect(chip.y).toBeGreaterThanOrEqual(button.y + button.height);
      for (const b of [button, chip]) expect(b.x + b.width).toBeLessThanOrEqual(bar.x + bar.width);
    });
  });
}

// The device chip and its sheet (docs/ui-architecture.md, section 4): one place to connect, choose a rig and start the
// demo, on a phone and on a wide screen. Clicks are on locators, so the helper in fixtures.ts opens nothing here.
import { expect, test } from '@playwright/test';
import { open, search, text } from './fixtures.ts';

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe(`${size.width} px`, () => {
    test.use({ viewport: size });

    test('Kemper: connect and choose a rig; the chip, the steps and the state follow, and nothing is written', async ({ page }) => {
      const errors = await open(page, { kemper: true });
      const chip = page.locator('#devChip');
      const sheet = page.locator('#sheet-device');
      await expect(chip).toHaveAccessibleName(/^Apparaat: ?Kemper\s· niet verbonden$/);
      await chip.click();
      await expect(sheet).toBeVisible();
      await expect(text(page, 'sheetState')).toHaveText('Nog niet verbonden');
      await expect(page.locator('#devSteps li')).toHaveCount(3);
      await expect(page.locator('#devSteps [aria-current="step"]')).toContainText('Sluit de Kemper aan');
      await expect(page.locator('#outSel')).toBeHidden(); // expert fields wait under Advanced
      await expect(page.locator('#demo')).toBeVisible();
      await sheet.locator('#midiBtn').click();
      await expect(text(page, 'sheetState')).toHaveText('Verbonden, kies nog een rig');
      await expect(page.locator('#devSteps [aria-current="step"]')).toContainText('Kies de rig om te bewerken');
      await expect(page.locator('#chipLed')).toHaveClass('led on');
      await sheet.locator('#rigSel').selectOption('current');
      await expect(text(page, 'sheetState')).toHaveText('Verbonden');
      await expect(page.locator('#devSteps')).toBeHidden();
      await expect(page.locator('#chipLed')).toHaveClass('led ok');
      await sheet.locator('#devAdvanced > summary').click();
      await expect(page.locator('#outSel')).toHaveValue('out1');
      await expect(text(page, 'chipState')).toHaveText(', verbonden');
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
      await expect(chip).toBeFocused();
      await expect(chip).toContainText('Kemper · Huidige rig');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      expect(await page.evaluate(() => (window as any).__kemper.sent.length)).toBe(0);
      expect(errors).toEqual([]);
    });

    test('FX100: connect from the sheet', async ({ page }) => {
      const errors = await open(page, { fx100: {} });
      await page.locator('#devChip').click();
      await page.locator('#devSel').selectOption('fx100');
      await expect(page.locator('#devSteps li')).toHaveCount(3);
      await expect(page.locator('#demo')).toBeHidden();
      await page.locator('#fxBtn').click();
      await expect(text(page, 'sheetState')).toHaveText('Verbonden', { timeout: 30_000 });
      await page.locator('#sheet-device [data-close]').click();
      await expect(page.locator('#devChip')).toContainText('FX100 · Live: Mock Tone');
      expect(errors).toEqual([]);
    });

    test('the demo starts from the sheet, without a device or Web MIDI', async ({ page }) => {
      await page.addInitScript(() => { delete (Navigator.prototype as { requestMIDIAccess?: unknown }).requestMIDIAccess });
      const errors = await open(page, { storage: { device: 'kemper' } });
      await expect(page.locator('#devChip')).toContainText('Kemper · met de hand');
      await page.locator('#devChip').click();
      await expect(page.locator('#midiBtn')).toBeHidden(); // nothing to connect in this browser
      await Promise.all([page.waitForEvent('load'), page.locator('#demo').click()]);
      await expect(page.locator('#devChip')).toContainText('Kemper · Geen rig gekozen');
      await page.locator('#devChip').click();
      await expect(page.locator('#demo')).toBeChecked(); // and can be switched off here
      await expect(page.locator('#demo')).toBeVisible();
      expect(errors).toEqual([]);
    });
  });
}

test('during a send the device, the rig and the demo cannot change, and the open sheet does not disturb it', async ({ page }) => {
  const errors = await open(page, { kemper: true });
  await page.click('#midiBtn');
  await search(page);
  await page.selectOption('#rigSel', 'current');
  await page.click('#sendBtn');
  await page.locator('#devChip').click();
  await expect(text(page, 'sheetState')).toHaveText('Bezig…');
  for (const id of ['devSel', 'rigSel', 'midiBtn', 'scanBtn']) expect(await page.locator('#' + id).isDisabled(), id).toBe(true);
  const demo = await page.locator('#demo').evaluate((b: HTMLInputElement) => { b.click(); return b.checked });
  expect(demo).toBe(false);
  await page.keyboard.press('Escape');
  await expect(text(page, 'sendStatus')).toContainText('40/40 bevestigd', { timeout: 15_000 });
  expect(errors).toEqual([]);
});

test('results are shown and announced in the open sheet, and "busy" ends with the action', async ({ page }) => {
  await open(page, { kemper: true });
  await page.locator('#devChip').click();
  const sheet = page.locator('#sheet-device');
  await page.locator('#midiBtn').click();
  await expect(sheet.getByRole('status')).toContainText('Verbonden'); // outside the dialog it would be inert
  await page.locator('#rigSel').selectOption('current');
  await page.locator('#selBtn').click();
  await expect(sheet.getByRole('status')).toContainText('Rig geladen');
  await expect(text(page, 'sheetState')).toHaveText('Verbonden');
  await page.locator('#devAdvanced > summary').click();
  await page.locator('#testBtn').click();
  await expect(text(page, 'diag')).toContainText('Rigwissels', { timeout: 30_000 });
  await expect(text(page, 'sheetState')).toHaveText('Verbonden', { timeout: 30_000 });
  await expect(page.locator('#demo')).toBeEnabled();
  // another device and back: the status line still says what the lamp says
  const connected = await text(page, 'midiStatus').textContent();
  await page.locator('#devSel').selectOption('manual');
  await expect(text(page, 'midiStatus')).toContainText('Geen apparaat gekozen');
  await page.locator('#devSel').selectOption('kemper');
  await expect(text(page, 'midiStatus')).toHaveText(connected!);
  await expect(text(page, 'midiStatus')).toHaveClass('status ok');
});

test('live editing that is refused says so on the page, not in the closed sheet', async ({ page }) => {
  await open(page, { kemper: true });
  await page.click('#midiBtn');
  await page.selectOption('#rigSel', 'current');
  await search(page);
  await page.check('#live');
  await expect(text(page, 'sendStatus')).toBeVisible();
  await expect(text(page, 'sendStatus')).toContainText('Live sturen werkt pas nadat');
});

test('FX100: reading the tone answers in the sheet', async ({ page }) => {
  await open(page, { fx100: {}, storage: { device: 'fx100' } });
  await page.locator('#devChip').click();
  await page.locator('#fxBtn').click();
  await expect(text(page, 'sheetState')).toHaveText('Verbonden', { timeout: 30_000 });
  await page.locator('#fxReadBtn').click();
  await expect(text(page, 'fxReadSt')).toHaveClass('status ok');
  await expect(text(page, 'fxReadSt')).toBeVisible();
  await expect(text(page, 'fxReadSt')).not.toBeEmpty();
  await expect(text(page, 'sheetState')).toHaveText('Verbonden');
});

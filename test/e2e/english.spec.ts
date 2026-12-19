// The page in English (#32): an English browser gets it, the language menu switches and remembers, and in the app the
// app's language decides. The other specs run in Dutch (locale nl-NL in playwright.config.ts).
import { expect, test } from '@playwright/test';
import { open, search, text } from './fixtures.ts';

test.describe('English browser', () => {
  test.use({ locale: 'en-US' });

  test('English page: search, suggestion, guitar, knobs and tone analysis texts', async ({ page }) => {
    const errors = await open(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page).toHaveTitle('ToneMatch · for Kemper Profiler Stage and Line 6 AMPLIFi FX100');
    await expect(page.locator('h1')).toHaveText('Find the right tone.');
    await expect(page.locator('#term')).toHaveAttribute('placeholder', 'Song, artist or Spotify link');
    await expect(page.locator('#goBtn')).toHaveText('Find tone');
    await page.click('#goBtn');
    await expect(text(page, 'aiStatus')).toHaveText('Enter a song, artist or Spotify link.');
    await search(page);
    await expect(text(page, 'desc')).toHaveText('Artist suggestion (tight and clear). Genre: Rock, rock. Confidence: high.');
    await expect(page.locator('#gtrChips .chip.on')).toHaveText('Humbuckers');
    await page.click('#gtrChips .chip:has-text("bright bridge pickup")');
    await expect(text(page, 'gtrNote')).toContainText('Single coils, bright bridge pickup: Neck or in-between, tone 7-9;');
    await expect(page.locator('#grp_amp .ghead b')).toHaveText('Amplifier');
    await expect(page.locator('#k_gain')).toHaveAttribute('aria-label', 'Amplifier: Gain');
    await expect(page.locator('#k_gain')).toHaveAttribute('aria-valuetext', /^\d\.\d of 10$/);
    await expect(page.locator('#saveBtn')).toHaveAttribute('aria-label', 'Remember for artist');
    await page.click('#saveBtn');
    await expect(text(page, 'sendStatus')).toHaveText('Saved for Dire Straits with this guitar.');
    await expect(page.locator('#bandT tr').first()).toContainText('Low 80–250 Hz');
    await expect(page.locator('#measureBtn')).toHaveText('Measure tone');
    await expect(page.locator('.foot').first()).toContainText('not affiliated with Kemper GmbH');
    expect(errors).toEqual([]);
  });

  test('language menu: Dutch on request, remembered after a reload, and back to English', async ({ page }) => {
    const errors = await open(page);
    const menu = page.locator('#langSel');
    await expect(menu).toHaveValue('en');
    await expect(menu.locator('option[value="nl"]')).toHaveAttribute('lang', 'nl');
    await Promise.all([page.waitForEvent('load'), menu.selectOption('nl')]);
    await expect(page.locator('html')).toHaveAttribute('lang', 'nl');
    await expect(page.locator('h1')).toHaveText('Vind de juiste toon.');
    await page.reload();
    await expect(page.locator('#goBtn')).toHaveText('Zoek toon');
    await Promise.all([page.waitForEvent('load'), page.locator('#langSel').selectOption('en')]);
    await expect(page.locator('#goBtn')).toHaveText('Find tone');
    expect(errors).toEqual([]);
  });
});

test('a browser in another language gets English, a Dutch one Dutch', async ({ browser }) => {
  for (const [locale, button] of [['de-DE', 'Find tone'], ['nl-BE', 'Zoek toon']]) {
    const context = await browser.newContext({ locale });
    const page = await context.newPage();
    await open(page);
    await expect(page.locator('#goBtn')).toHaveText(button);
    await context.close();
  }
});

test('in the app: the app language decides and the page has no language menu', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { ToneMatchApp: unknown }).ToneMatchApp = Object.freeze({ platform: 'ios', version: '0', language: 'en' });
  });
  await open(page, { storage: { lang: 'nl' } }); // an earlier web choice does not count in the app
  await expect(page.locator('#goBtn')).toHaveText('Find tone');
  await expect(page.locator('#langSel')).toBeHidden();
});

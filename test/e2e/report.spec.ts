// "Report a problem" (#51): the text on the screen is all there is, holds no names, and goes only where the player puts it.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { closeDevice, open, openDevice, search, text } from './fixtures.ts';

for (const [width, height] of [[390, 844], [1440, 900]]) {
  test(`problem report at ${width}x${height}: read, add songs, download, copy and open GitHub`, async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await context.route('https://github.com/**', (r) => r.fulfill({ body: 'GitHub' }));
    await page.setViewportSize({ width, height });
    const errors = await open(page, { kemper: true, storage: { guitars: [{ id: 'g1', name: 'Janes Paul', base: 'hb', trim: 0 }], gtr: 'g1' } });
    await search(page);
    await page.click('#midiBtn');
    await page.selectOption('#rigSel', 'current');
    await page.click('#testBtn');
    await expect(text(page, 'midiStatus')).toContainText('Clean Rig');
    await closeDevice(page);
    await page.evaluate(() => { (window as any).__kemper.mode = "wrong"; });
    await page.click('#sendBtn');
    await expect(text(page, 'sendStatus')).toContainText('bevestigd');
    await page.evaluate(() => { setTimeout(() => { throw new Error('boom https://itunes.apple.com/search?term=Sultans'); }) });
    await expect.poll(() => errors.length).toBe(1);

    const asked: string[] = [];
    page.on('request', (r) => { if (/^http/.test(r.url())) asked.push(r.url()) });
    await page.locator('.foot [data-report]').click();
    await expect(page.locator('#sheet-report')).toBeVisible();
    const report = text(page, 'repText');
    await expect(report).toContainText('Apparaat: Kemper Profiler Stage · verbinding: ready');
    await expect(report).toContainText('Gitaar: Humbuckers · Taal: Nederlands');
    await expect(report).toContainText(/Laatst gestuurd om [\d:]+ \(Stage\): \d+ van 40 bevestigd/);
    await expect(report).toContainText(/boom https:\/\/itunes\.apple\.com\/… \(\d+:\d+\)/);
    await expect(report).toContainText('MIDI-monitor (');
    await expect(report).toContainText('Diagnose-resultaat (');
    await expect(report).toContainText('"Rig A"');
    // the rig, also as bytes, the guitar, the port and the song
    await expect(report).not.toContainText(/Clean Rig|43 6c 65 61 6e|Janes|Stage MIDI|Sultans|Dire Straits/i);
    await page.locator('#repWhat').fill('Twee instellingen klopten niet.');
    await expect(report).toContainText('Wat ging er mis\n  Twee instellingen klopten niet.');
    await page.locator('#repSongs').check();
    await expect(report).toContainText('Opgezochte nummers\n  Dire Straits – Sultans of Swing');
    await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(violations.map((v) => v.id + ': ' + v.nodes.map((n) => n.target.join(' ')).join(' | '))).toEqual([]);
    expect(await page.locator('#sheet-report .sheet-body').evaluate((b) => b.scrollWidth - b.clientWidth)).toBeLessThanOrEqual(0);

    const shown = await report.textContent();
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#repGo').click()]);
    expect(file.suggestedFilename()).toBe('tonepair-verslag.txt');
    expect(readFileSync(await file.path(), 'utf8')).toBe(shown);
    await page.locator('#repCopy').click();
    await expect(text(page, 'repSt')).toHaveText('Gekopieerd.');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shown);
    expect(asked).toEqual([]);
    await page.evaluate(() => navigator.clipboard.writeText(''));
    const [tab] = await Promise.all([page.waitForEvent('popup'), page.locator('#repGit').click()]);
    await tab.waitForLoadState();
    expect(tab.url()).toBe('https://github.com/DonnyWeijers/tonematch/issues/new'); // nothing in the address
    await tab.close();
    await page.bringToFront();
    await expect(text(page, 'repSt')).toHaveText('Gekopieerd. Plak de tekst in het GitHub-issue.');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shown);
    await page.keyboard.press('Escape');
    await expect(page.locator('#sheet-report')).toBeHidden();
  });
}

test('problem report: also from the device sheet and a failure card', async ({ page }) => {
  await open(page, { kemper: true });
  await openDevice(page, true);
  await page.locator('#devAdvanced [data-report]').click();
  await expect(page.locator('#sheet-report')).toBeVisible();
  await expect(page.locator('#sheet-device')).toBeHidden();
  await expect(text(page, 'repText')).toContainText('Laatst gestuurd: nog niets');
  await page.locator('#sheet-report [data-close]').click();
  await page.route('https://itunes.apple.com/**', (r) => r.abort());
  await page.route('https://musicbrainz.org/**', (r) => r.abort());
  await page.fill('#term', 'Geheim liedje');
  await page.click('#goBtn');
  await page.locator('#searchFail [data-report]').click();
  await expect(text(page, 'repText')).toContainText(/Fouten \([1-9]/);
  await expect(text(page, 'repText')).not.toContainText('Geheim liedje');
});

test('problem report: a send that stopped partway keeps its device when another one is chosen', async ({ page }) => {
  await open(page, { kemper: true });
  await search(page);
  await page.click('#midiBtn');
  await page.selectOption('#rigSel', 'current');
  await page.evaluate(() => { (window as any).__kemper.mode = 'disconnect'; });
  await page.click('#sendBtn');
  await expect(text(page, 'lostNote')).toBeVisible({ timeout: 15000 });
  await page.selectOption('#devSel', 'manual');
  await closeDevice(page);
  await page.locator('.foot [data-report]').click();
  await expect(text(page, 'repText')).toContainText(/Laatst gestuurd om [\d:]+ \(Stage\): gestopt na [1-9]\d* van 40/);
});

test.describe('English', () => {
  test.use({ locale: 'en-US' });
  test('problem report in English', async ({ page }) => {
    await open(page);
    await page.locator('.foot [data-report]').click();
    await expect(page.locator('#sheet-report')).toContainText('TonePair sends nothing by itself.');
    await expect(text(page, 'repText')).toContainText('Last send: none yet');
    expect(await page.locator('#sheet-report').innerText()).not.toMatch(/\b(het|een|van|niet|verslag)\b/i);
  });
});

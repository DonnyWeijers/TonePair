// The page in English (#32): an English browser gets it, the language menu switches and remembers, and in the app the
// app's language decides. The other specs run in Dutch (locale nl-NL in playwright.config.ts).
import { expect, test, type Page } from '@playwright/test';
import { open, search, text } from './fixtures.ts';

test.describe('English browser', () => {
  test.use({ locale: 'en-US' });

  test('English page: search, suggestion, guitar, knobs and tone analysis texts', async ({ page }) => {
    const errors = await open(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page).toHaveTitle('TonePair · for Kemper Profiler Stage and Line 6 AMPLIFi FX100');
    await expect(page.locator('h1')).toHaveText('Find the right tone.');
    await expect(page.locator('#term')).toHaveAttribute('placeholder', 'Song, artist or Spotify link');
    await expect(page.locator('#goBtn')).toHaveText('Find tone');
    await page.click('#goBtn');
    await expect(text(page, 'aiStatus')).toHaveText('Enter a song, artist or Spotify link.');
    await search(page);
    await expect(text(page, 'desc')).toHaveText('Artist suggestion (tight and clear). Genre: Rock. Confidence: high.');
    await expect(page.locator('#gtr option:checked')).toHaveText('Humbuckers');
    await page.selectOption('#gtr', 'sc_bright');
    await expect(text(page, 'gtrNote')).toContainText('Single coils, bright bridge pickup: Neck or in-between, tone 7-9;');
    await expect(page.locator('#grp_amp .ghead b')).toHaveText('Amplifier');
    await expect(page.locator('.core h3')).toHaveText('The core');
    await expect(page.locator('#fineTune summary')).toHaveText('Fine-tune');
    await expect(page.locator('#tab_amp')).toHaveAttribute('aria-label', 'Amp, on');
    await expect(page.locator('#catNext')).toHaveAttribute('aria-label', 'Next tone type');
    await page.click('#gtrAdd');
    await expect(page.locator('#sheetGuitarT')).toHaveText('Guitars');
    await expect(page.locator('#gtrName')).toHaveAttribute('placeholder', 'My guitar 1');
    await page.keyboard.press('Escape');
    await expect(page.locator('#k_gain')).toHaveAttribute('aria-label', 'Amplifier: Gain');
    await expect(page.locator('#k_gain')).toHaveAttribute('aria-valuetext', /^\d\.\d of 10$/);
    await expect(page.locator('#saveBtn')).toHaveAttribute('aria-label', 'Save this tone');
    await page.click('#saveBtn');
    await expect(page.locator('#sheet-save')).toContainText('Sultans of Swing gets its own tone.');
    await expect(page.locator('#sheet-save')).toContainText('Every Dire Straits song');
    expect(await page.locator('#sheet-save').innerText()).not.toMatch(DUTCH);
    await page.locator('#saveGo').click();
    await expect(page.locator('#sheet-save')).toBeHidden();
    await expect(text(page, 'sendStatus')).toHaveText('Saved for Sultans of Swing with this guitar and device.');
    await page.click('#libBtn');
    await page.locator('.libmore').click();
    await expect(page.locator('.libmenu')).toContainText('Export this tone');
    await expect(page.locator('#library')).toContainText('Clean · Single coils, bright bridge pickup · Kemper');
    expect(await page.locator('#library').innerText()).not.toMatch(DUTCH);
    await page.setInputFiles('#libFile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"guitar-tones","version":1,"tones":[{"song":"Paranoid"}]}') });
    await expect(page.locator('#sheet-import')).toContainText('"Paranoid" is not complete.');
    expect(await page.locator('#sheet-import').innerText()).not.toMatch(DUTCH);
    await page.keyboard.press('Escape');
    // a setlist: its sheets, the editor and playing it (the tone's menu is still open)
    await page.locator('.libmenu').getByRole('button', { name: 'Add to a setlist' }).click();
    await page.locator('#toSetName').fill('Friday');
    await page.keyboard.press('Enter');
    await expect(text(page, 'toSetSt')).toHaveText('Sultans of Swing is in Friday.');
    expect(await page.locator('#sheet-toset').innerText()).not.toMatch(DUTCH);
    await page.locator('#sheet-toset [data-close]').click();
    await page.click('#tabSets');
    expect(await page.locator('#library').innerText()).not.toMatch(DUTCH);
    await page.locator('#setList .libopen').click();
    await expect(text(page, 'setFacts')).toContainText('1 song');
    expect(await page.locator('#library').innerText()).not.toMatch(DUTCH);
    await page.click('#setStart');
    await expect(text(page, 'playPos')).toHaveText(/Song 1 of 1/i);
    expect(await page.locator('#play').innerText()).not.toMatch(DUTCH);
    await page.click('#playEnd');
    await page.click('#setBack');
    await page.click('#libBack');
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

test('the page calls itself TonePair, and what ToneMatch stored in this browser still counts', async ({ page }) => {
  const saved = [{ track: { trackName: 'Old Song', artistName: 'Old Band', primaryGenreName: 'Rock' } }];
  await open(page, { storage: { lang: 'en', device: 'manual', recentTracks: saved } });
  await expect(page.locator('.brand b')).toHaveText('TonePair');
  await expect(page.locator('#devSel')).toHaveValue('manual');
  await expect(page.locator('#recent')).toContainText('Old Song');
  // the licenses, the privacy policy and file names may still say it
  const left = await page.evaluate(() => {
    const copy = document.body.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('script, style, pre').forEach((e) => e.remove());
    return (copy.textContent ?? '').match(/.{0,40}ToneMatch.{0,20}/g);
  });
  expect(left).toBeNull();
});

// ---------- The devices in English (#32 part 2) ----------

/** Words that only Dutch uses; none of them is English. */
const DUTCH = /\b(de|het|een|niet|geen|naar|voor|met|je|nog|stuur|sturen|verbind|kies|controleer|gewijzigd|antwoord|uitgang|ingang|verbonden|mislukt|gelezen|instellingen|toon|rig gekozen)\b/i;
/** Every place where a device writes text for the player. */
const SHOWN = ['midiStatus', 'scanSt', 'sendStatus', 'rigCount', 'rigSel', 'diag', 'fxStatus', 'fxLog', 'fxInfo', 'fxReadSt', 'actionBar', 'checkSum', 'fxPreview', 'fxBtn', 'devSteps', 'devHelpList', 'sheetState', 'chipState', 'fxNote', 'fx', 'aiStatus',
  'sendBtn', 'scanBtn', 'chipTarget', 'chipName', 'brandSub', 'checkRows', 'rigList', 'verificationReport', 'audSt'];

/** The texts on the page that hold Dutch, as "id: word". */
const dutchLeft = (page: Page) =>
  page.evaluate(({ ids, re }) => {
    const found: string[] = [];
    for (const id of ids) {
      const text = document.getElementById(id)?.textContent ?? '';
      const m = text.match(new RegExp(re, 'i'));
      if (m) found.push(`${id}: ${m[0]} in "${text.slice(0, 80)}"`);
    }
    return found;
  }, { ids: SHOWN, re: DUTCH.source });

test.describe('English devices', () => {
  test.use({ locale: 'en-US' });
  const sent = (page: Page) => page.evaluate(() => (window as any).__kemper.sent as number[][]);

  test('Kemper: search, scan, load and send show no Dutch', async ({ page }) => {
    const errors = await open(page, { kemper: true });
    await expect(text(page, 'sendBtn')).toHaveText('Send to rig');
    await expect(text(page, 'rigCount')).toHaveText('Not scanned yet.');
    await page.click('#midiBtn');
    await expect(text(page, 'midiStatus')).toHaveText('Connected. Now choose your rig. The MIDI ports are under Advanced.');
    await page.click('#testBtn');
    await expect(text(page, 'midiStatus')).toContainText('The connection works in both directions. Active rig: "Clean Rig" (via rig name ($43)).');
    await expect(text(page, 'diag')).toContainText('Outputs: Kemper Profiler Stage MIDI');
    await search(page);
    await expect(text(page, 'aiStatus')).toHaveText('Done. Adjust where needed and send to the Kemper.');
    await expect(text(page, 'chipTarget')).toHaveText('No rig chosen');
    await page.click('#rigCount');
    await page.fill('#pTo', '1');
    await page.click('#scanBtn');
    await expect(text(page, 'rigCount')).toHaveText('5 rigs saved', { timeout: 15_000 });
    await expect(page.locator('#rigSel option').first()).toHaveText('— choose a rig —');
    await expect(page.locator('#rigList [data-p="0:3"]')).toHaveText('Choose');
    await page.click('#rigList [data-p="0:3"]');
    await expect(text(page, 'scanSt')).toHaveText('Chosen to edit: Rig P1-3. Click "Load chosen rig".');
    await page.click('#selBtn');
    await expect(text(page, 'scanSt')).toHaveText('Rig loaded and checked: "Rig P1-3" (via rig name). Nothing has been overwritten yet.');
    const before = (await sent(page)).length;
    await page.click('#sendBtn');
    await expect(text(page, 'sendStatus')).toContainText('Sent to "Rig P1-3" (checked by rig name). 40/40 confirmed. You save on the Stage itself.');
    expect((await sent(page)).length).toBeGreaterThan(before);
    await page.click('#matchBtn');
    await expect(text(page, 'scanSt')).toHaveText('None of your rig names fit Clean (such as Twin, JC-120 or "clean"). Choose a rig yourself.');
    expect(await dutchLeft(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  for (const [mode, summary] of [
    ['wrong', '39/40 confirmed. Different: 1.'],
    ['timeout', '39/40 confirmed. Unconfirmed: 1.'],
    ['rig', 'The active rig has changed or can no longer be checked. Check the rig again.'],
    ['disconnect', 'MIDI connection changed.'],
  ] as const) {
    test('Kemper: a send that goes wrong (' + mode + ') says so in English', async ({ page }) => {
      const errors = await open(page, { kemper: true });
      await page.click('#midiBtn');
      await search(page);
      await page.selectOption('#rigSel', 'current');
      await page.selectOption('#proto', 'sysex');
      await page.evaluate((m) => { (window as any).__kemper.mode = m; }, mode);
      await page.click('#sendBtn');
      await expect(text(page, 'sendStatus')).toContainText(summary, { timeout: 10_000 });
      expect(await dutchLeft(page)).toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  test('Kemper: no rig loaded, nothing found and no MIDI input say so in English', async ({ page }) => {
    const errors = await open(page, { kemper: true });
    await page.click('#rigCount');
    await page.click('#matchBtn');
    await expect(text(page, 'scanSt')).toHaveText('First search for a song: the matching rig depends on the suggested tone type.');
    await page.click('#scanBtn');
    await expect(text(page, 'scanSt')).toContainText('Connect MIDI first.');
    await search(page);
    await page.click('#matchBtn');
    await expect(text(page, 'scanSt')).toHaveText('First scan your rigs (below): the app chooses by rig name.');
    await expect(page.locator('#sendBtn')).toBeHidden();
    await expect(text(page, 'linkBtn')).toHaveText('Connect');
    expect(await dutchLeft(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('FX100: connect, send and live changes show no Dutch', async ({ page }) => {
    test.setTimeout(90_000);
    const errors = await open(page, { fx100: {} });
    await page.selectOption('#devSel', 'fx100');
    await expect(text(page, 'brandSub')).toHaveText('for Line 6 AMPLIFi FX100');
    await expect(text(page, 'sendBtn')).toHaveText('Send to FX100');
    await expect(text(page, 'chipTarget')).toHaveText('not connected');
    await expect(page.locator('#devSteps')).toContainText('Update the FX100');
    await expect(page.locator('#devHelpList')).toContainText('Close the AMPLIFi Remote app');
    await search(page);
    await expect(text(page, 'linkBtn')).toHaveText('Connect');
    await page.click('#fxBtn');
    await expect(text(page, 'fxStatus')).toHaveText('Connected. Changes go to the live tone of the FX100.', { timeout: 30_000 });
    await expect(text(page, 'fxInfo')).toContainText('Firmware 2.60.0 · live tone "Mock Tone"');
    await expect(text(page, 'fxBtn')).toHaveText('Disconnect');
    await expect(text(page, 'chipTarget')).toHaveText('Live: Mock Tone');
    await expect(text(page, 'fxPreview')).toHaveText(/^(Keeping|Current model|No matching)/);
    await expect(text(page, 'fxLog')).toContainText('Chosen port:');
    await page.click('#sendBtn');
    await expect(text(page, 'sendStatus')).toContainText('9 of 9 settings are on the FX100 (read back).', { timeout: 30_000 });
    await expect(text(page, 'sendStatus')).toContainText('Only the live tone has changed: you save on the FX100 itself.');
    await page.click('#fxBtn');
    await expect(text(page, 'fxStatus')).toHaveText('Connection lost.');
    expect(await dutchLeft(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('FX100: a refused write, a connection that fails and a browser without Web Serial say so in English', async ({ page, browser }) => {
    test.setTimeout(90_000);
    const errors = await open(page, { fx100: { real: true, refuseBass: true } });
    await page.selectOption('#devSel', 'fx100');
    await page.click('#fxBtn');
    await expect(text(page, 'fxStatus')).toHaveText(/^Connected/, { timeout: 30_000 });
    await search(page);
    await page.click('#sendBtn');
    await expect(page.locator('#checkRows tr').filter({ hasText: 'Bass' })).toContainText('Write command not confirmed', { timeout: 15_000 });
    await expect(text(page, 'sendStatus')).toContainText('Write command not confirmed: Bass.');
    expect(await dutchLeft(page)).toEqual([]);
    expect(errors).toEqual([]);

    const silent = await (await browser.newContext({ locale: 'en-US' })).newPage();
    await open(silent, { fx100: { silent: true } });
    await silent.selectOption('#devSel', 'fx100');
    await silent.click('#fxBtn');
    await expect(text(silent, 'fxStatus')).toContainText('The FX100 does not answer. Check:', { timeout: 20_000 });
    await expect(text(silent, 'fxLog')).toContainText('Received: nothing.');
    expect(await dutchLeft(silent)).toEqual([]);

    const noSerial = await (await browser.newContext({ locale: 'en-US' })).newPage();
    await open(noSerial, { storage: { device: 'fx100' }, noSerial: true });
    await expect(text(noSerial, 'fxStatus')).toContainText('This browser cannot open a Bluetooth serial connection');
    expect(await dutchLeft(noSerial)).toEqual([]);
  });

  test('no device: the values by hand are explained in English', async ({ page }) => {
    const errors = await open(page, { storage: { device: 'manual' } });
    await search(page);
    await expect(text(page, 'aiStatus')).toHaveText('Done. Adjust where needed and copy the values to your amp.');
    await expect(text(page, 'fx')).toContainText('Copy these values by hand (0 = closed, 10 = fully open).');
    await expect(text(page, 'brandSub')).toHaveText('for any amp');
    await expect(text(page, 'chipName')).toHaveText('By hand');
    await expect(page.locator('#grp_amp .rec').first()).toContainText('Choose a clean amp:');
    expect(await dutchLeft(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});

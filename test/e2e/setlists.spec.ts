// Setlists (#136): making one, playing it, and that playing sends only when a button says Send.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { open, openDevice, text } from './fixtures.ts';

const T = (id: string, artist: string, song: string, gain: number, device: string, category = 'clean') => ({
  id, name: '', scope: 'song', artist, song, guitar: 'hb', device, category, params: { gain }, at: 1766000000000, genre: 'Rock',
});
const seed = (device: string) => ({
  device,
  tones: [T('a', 'Dire Straits', 'Sultans of Swing', 1.1, device), T('b', 'AC/DC', 'Back in Black', 5.2, device, 'crunch'), T('c', 'Jimi Hendrix', 'Little Wing', 3.3, device)],
  setlists: [{ id: 's1', name: 'Vrijdag', songs: [{ artist: 'Dire Straits', song: 'Sultans of Swing', tone: 'a' }, { artist: 'AC/DC', song: 'Back in Black', tone: 'b' }, { artist: 'Metallica', song: 'Enter Sandman', genre: 'Metal' }, { artist: 'Jimi Hendrix', song: 'Little Wing', tone: 'c' }] }],
  rigs: [{ perf: 0, slot: 3, name: 'Rig P1-3' }, { perf: 0, slot: 4, name: 'Rig P1-4' }],
});
const songs = (page: Page) => page.locator('#setSongs b').allTextContents();
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('setlists') || '[]') as { name: string; songs: { song: string; tone?: string }[] }[]);
const axe = async (page: Page) => {
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
};
const start = async (page: Page) => {
  await page.click('#setsBtn');
  await page.locator('#setList .libopen').first().click();
  await page.click('#setStart');
  await expect(text(page, 'playSong')).toHaveText('Sultans of Swing');
};
const turnOn = async (page: Page) => {
  await page.locator('#playAuto').click();
  await expect(page.locator('#playAuto')).not.toBeChecked(); // it only asks
  await page.click('#playYes');
  await expect(page.locator('#playAuto')).toBeChecked();
};

for (const [width, height] of [[390, 844], [1180, 820], [1440, 900]]) {
  test(`setlists at ${width}x${height}: make, order, play with the keys, restart, export and import`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const s = seed('kemper');
    const errors = await open(page, { storage: { tones: s.tones, recentTracks: [{ track: { trackName: 'Song 2', artistName: 'Blur', primaryGenreName: 'Rock' }, tags: '' }] } });
    await expect(text(page, 'setsCount')).toHaveText('Nog geen setlists');
    await page.click('#setsBtn');
    await axe(page);
    await page.click('#setNew');
    await expect(page.locator('#setName')).toBeFocused();
    await page.keyboard.type('Vrijdag');
    await page.keyboard.press('Enter');
    await expect(page.locator('#setStart')).toBeDisabled();
    await page.click('#setAdd');
    for (const name of ['Back in Black', 'Sultans of Swing', 'Song 2']) await page.locator('.addrow', { hasText: name }).click();
    await axe(page);
    await page.locator('#sheet-addsong [data-close]').click();
    expect(await songs(page)).toEqual(['Back in Black', 'Sultans of Swing', 'Song 2']);
    await expect(page.locator('#setSongs li').nth(2)).toContainText('gebruikt het voorstel');
    await axe(page);

    // the keyboard moves a row, says where it is and keeps the focus on it
    await page.locator('.grip').nth(1).focus();
    await page.keyboard.press('ArrowUp');
    expect(await songs(page)).toEqual(['Sultans of Swing', 'Back in Black', 'Song 2']);
    await expect(page.locator('#announceOk')).toHaveText('Sultans of Swing staat nu op 1 van 3.');
    await expect(page.locator('.grip').first()).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    expect(await songs(page)).toEqual(['Back in Black', 'Song 2', 'Sultans of Swing']);
    // and so does dragging its handle
    const grip = async (n: number) => (await page.locator('.grip').nth(n).boundingBox())!;
    const [from, to] = [await grip(2), await grip(0)];
    await page.mouse.move(from.x + 20, from.y + 20);
    await page.mouse.down();
    await page.mouse.move(to.x + 20, to.y + 60, { steps: 5 });
    await page.mouse.move(to.x + 20, to.y + 2, { steps: 5 });
    await page.mouse.up();
    expect(await songs(page)).toEqual(['Sultans of Swing', 'Back in Black', 'Song 2']);
    // take one out and put it back
    await page.locator('.rowx').nth(1).click();
    expect(await songs(page)).toEqual(['Sultans of Swing', 'Song 2']);
    await expect(page.locator('#libUndo')).toBeFocused();
    await page.keyboard.press('Enter');
    expect(await songs(page)).toEqual(['Sultans of Swing', 'Back in Black', 'Song 2']);

    // play: no connection, so it only shows
    await page.click('#setStart');
    await expect(text(page, 'playPos')).toHaveText('Nummer 1 van 3');
    await expect(page.locator('#playCore dd').first()).toHaveText('1.1');
    await expect(text(page, 'playNextN')).toHaveText('Back in Black');
    await expect(page.locator('#playAuto')).toBeDisabled();
    for (const id of ['playPrev', 'playNext']) expect((await page.locator('#' + id).boundingBox())!.height).toBeGreaterThanOrEqual(96);
    await expect(page.locator('#playNext')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#playList')).toBeVisible({ visible: width >= 900 });
    await axe(page);
    await page.keyboard.press('ArrowRight');
    await expect(text(page, 'playSong')).toHaveText('Back in Black');
    await page.keyboard.press('PageDown');
    await expect(text(page, 'playSong')).toHaveText('Song 2');
    await expect(page.locator('#playNext')).toBeDisabled();
    await page.keyboard.press('PageDown');
    await page.keyboard.press('PageUp');
    await page.keyboard.press('ArrowLeft');
    await expect(text(page, 'playSong')).toHaveText('Sultans of Swing');
    // not while a sheet is open
    await page.locator('#devChip').click();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await expect(page.locator('#sheet-device')).toBeHidden();
    await expect(text(page, 'playSong')).toHaveText('Sultans of Swing');
    await page.locator(width >= 900 ? '#playEnd' : '#playClose').click();
    await expect(page.locator('#play')).toBeHidden();
    await expect(page.locator('#setSongs li')).toHaveCount(3);

    // a restart keeps the setlist and does not go on playing
    await page.click('#setStart');
    await page.reload();
    await expect(page.locator('#play')).toBeHidden();
    await expect(text(page, 'setsCount')).toHaveText('1 setlist');
    await page.click('#setsBtn');
    await page.locator('#setList .libopen').click();
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#setExport')]);
    expect(file.suggestedFilename()).toBe('vrijdag.tones.json');
    const body = readFileSync(await file.path());
    expect(JSON.parse(String(body)).tones).toHaveLength(2);
    await page.click('#setDelete');
    await expect(page.locator('#libUndo')).toBeFocused();
    await expect(page.locator('#setList li')).toHaveCount(0);
    await page.setInputFiles('#libFile', { name: 'v.tones.json', mimeType: 'application/json', buffer: body });
    await expect(text(page, 'impGo')).toHaveText('Importeer 1 setlist');
    await page.locator('#impGo').click();
    await expect(page.locator('#setList li')).toHaveCount(1);
    await expect.poll(async () => (await stored(page))[0].songs.map((x) => x.tone)).toEqual(['a', 'b', undefined]);
    expect(errors).toEqual([]);
  });
}

test('a tone goes into a setlist from its menu; without it the song uses the suggestion, and an undo brings it back', async ({ page }) => {
  const errors = await open(page, { storage: { ...seed('kemper'), setlists: [] } });
  await page.click('#libBtn');
  const row = page.locator('#libList .librow', { hasText: 'Little Wing' });
  await row.locator('.libmore').click();
  await row.getByRole('button', { name: 'Zet in een setlist' }).click();
  await page.locator('#toSetName').fill('Zaterdag');
  await page.keyboard.press('Enter');
  await expect(text(page, 'toSetSt')).toHaveText('Little Wing staat in Zaterdag.');
  await page.locator('#toSetList .addrow').click();
  await page.locator('#sheet-toset [data-close]').click();
  expect((await stored(page)).map((x) => [x.name, x.songs.length])).toEqual([['Zaterdag', 2]]);
  await row.locator('.libmore').click();
  await row.getByRole('button', { name: 'Verwijder' }).click();
  await page.click('#tabSets');
  await expect(page.locator('#libUndo')).toBeVisible();
  await page.click('#libUndo');
  await page.click('#tabSets');
  await page.locator('#setList .libopen').click();
  await expect(page.locator('#setSongs li').first()).toContainText('Jimi Hendrix · Clean');
  await page.click('#setBack');
  await page.click('#tabTones');
  await row.locator('.libmore').click();
  await row.getByRole('button', { name: 'Verwijder' }).click();
  await page.click('#tabSets');
  await page.locator('#setList .libopen').click();
  await expect(page.locator('#setSongs li').first()).toContainText('Geen bewaarde toon');
  expect(errors).toEqual([]);
});

for (const device of ['kemper', 'fx100'] as const) {
  test.describe(device, () => {
    test.describe.configure({ timeout: 90_000 });
    const writes = (page: Page) => page.evaluate((d) => (d === 'kemper' ? (window as any).__kemper.sent.length : (window as any).__fx.sets.length) as number, device);
    const connected = async (page: Page) => {
      const errors = await open(page, { kemper: device === 'kemper', fx100: device === 'fx100' ? {} : false, storage: seed(device) });
      // counts the reports of sends: each is one read-back
      await page.evaluate(() => {
        (window as any).__reports = [];
        document.addEventListener('tonematch:sent', () => (window as any).__reports.push([document.getElementById('playSong')!.textContent, document.querySelectorAll('#checkRows tr').length > 0]));
      });
      if (device === 'kemper') {
        await page.click('#midiBtn');
        await page.selectOption('#rigSel', '0:3');
      } else {
        await page.click('#fxBtn');
        await expect(text(page, 'fxStatus')).toContainText('Verbonden', { timeout: 30_000 });
      }
      await start(page);
      return errors;
    };
    const done = (page: Page) => expect(page.locator('#play')).not.toHaveAttribute('inert', /.*/, { timeout: 30_000 });
    const verified = (page: Page) => expect(text(page, 'playSt')).toContainText('gecontroleerd', { timeout: 30_000 });

    test('Next only shows; Send sends once; "Send as I go" sends each song once and ignores keys during a send', async ({ page }) => {
      const errors = await connected(page);
      await page.waitForTimeout(1500);
      const before = await writes(page);
      await page.click('#playNext');
      await page.keyboard.press('ArrowRight');
      await page.click('#playPrev');
      await expect(text(page, 'playSong')).toHaveText('Back in Black');
      await expect(page.locator('#playCore dd').first()).toHaveText('5.2');
      await page.waitForTimeout(500);
      expect(await writes(page)).toBe(before);
      await expect(text(page, 'playSt')).toHaveText('Nog niet gestuurd.');

      await page.click('#playSend');
      await verified(page);
      await done(page);
      expect(await writes(page)).toBeGreaterThan(before);
      await expect(page.locator('#playSend')).toBeHidden();
      await page.click('#playNext');
      await expect(text(page, 'playSt')).toHaveText(`Nog niet gestuurd: de ${device === 'kemper' ? 'Kemper' : 'FX100'} speelt nog Back in Black.`);
      await expect(page.locator('#playRows .mark').nth(1)).toHaveText('✓');

      await turnOn(page);
      await expect(text(page, 'playAskT')).toContainText(device === 'kemper' ? 'Rig P1-3' : 'Mock Tone');
      await expect(text(page, 'playPrevT')).toHaveText('Stuur vorige');
      await expect(text(page, 'playNextT')).toHaveText('Stuur volgende');
      await page.keyboard.press('ArrowRight');
      await expect(page.locator('#play')).toHaveAttribute('inert', /.*/);
      await page.keyboard.press('ArrowLeft'); // during the send: nothing, also not later
      await page.keyboard.press('PageUp');
      await verified(page);
      await done(page);
      await page.waitForTimeout(500);
      await expect(text(page, 'playSong')).toHaveText('Little Wing');
      await expect(page.locator('#playAuto')).toBeChecked();
      await page.click('#playPrev');
      await done(page);
      await expect(text(page, 'playSong')).toHaveText('Enter Sandman');
      await verified(page);
      expect(await page.evaluate(() => (window as any).__reports)).toEqual([['Back in Black', true], ['Little Wing', true], ['Enter Sandman', true]]);

      // ending it turns it off, and it does not come back
      await page.click('#playEnd');
      await page.click('#setStart');
      await expect(page.locator('#playAuto')).not.toBeChecked();
      expect(errors).toEqual([]);
    });

    test('another rig or tone turns "Send as I go" off without a write', async ({ page }) => {
      const errors = await connected(page);
      await turnOn(page);
      await page.waitForTimeout(1500);
      let before = await writes(page);
      if (device === 'kemper') {
        await page.evaluate(() => (window as any).__kemper.foot(4, true)); // a footswitch, reported by the Stage
        await expect(page.locator('#playAuto')).not.toBeChecked();
        await expect(text(page, 'playAutoN')).toHaveText('Uit: er is een andere rig of toon gekozen.');
        await turnOn(page);
        await page.selectOption('#rigSel', '0:4');
        await page.locator('#sheet-device [data-close]').click();
      } else {
        await page.evaluate(() => (window as any).__fx.rename('Other tone'));
        await page.locator('#devChip').click();
        await page.locator('#fxReadBtn').click();
        await page.locator('#sheet-device [data-close]').click();
      }
      await expect(page.locator('#playAuto')).not.toBeChecked({ timeout: 15_000 });
      await expect(text(page, 'playAutoN')).toHaveText('Uit: er is een andere rig of toon gekozen.');
      await expect(page.locator('#sheet-device')).toBeHidden();
      before = await writes(page);
      await page.click('#playNext');
      await page.waitForTimeout(500);
      expect(await writes(page)).toBe(before);
      expect(errors).toEqual([]);
    });

    test('a lost connection turns "Send as I go" off, and a reconnect does not turn it on', async ({ page }) => {
      const errors = await connected(page);
      if (device === 'kemper') await page.evaluate(() => (window as any).__kemper.second()); // an output that stays
      await turnOn(page);
      if (device === 'kemper') await page.evaluate(() => (window as any).__kemper.away());
      else await page.click('#fxBtn');
      await expect(page.locator('#playAuto')).not.toBeChecked();
      await expect(text(page, 'playAutoN')).toHaveText('Uit: de verbinding viel weg.');
      if (device === 'kemper') await page.evaluate(() => (window as any).__kemper.return());
      else {
        await page.click('#fxBtn');
        await expect(text(page, 'fxStatus')).toContainText('Verbonden', { timeout: 30_000 });
        await page.locator('#sheet-device [data-close]').click();
      }
      await page.waitForTimeout(300);
      await expect(page.locator('#playAuto')).not.toBeChecked();
      const before = await writes(page);
      await page.click('#playNext');
      await page.waitForTimeout(500);
      expect(await writes(page)).toBe(before);
      expect(await page.evaluate(() => (window as any).__kemper?.sentOther ?? [])).toEqual([]);
      expect(errors).toEqual([]);
    });

    test('holding Enter on "Send next" sends one song', async ({ page }) => {
      await connected(page);
      await turnOn(page);
      await page.focus('#playNext');
      await page.keyboard.down('Enter');
      await done(page);
      for (let i = 0; i < 10; i++) {
        await page.waitForTimeout(100);
        await page.keyboard.down('Enter'); // a repeat
      }
      await page.keyboard.up('Enter');
      await done(page);
      await expect(text(page, 'playSong')).toHaveText('Back in Black');
      expect(await page.evaluate(() => (window as any).__reports.length)).toBe(1);
    });
  });
}

test('FX100: another tone chosen on the amp gets nothing, also when the page has not noticed it yet', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await open(page, { fx100: {}, storage: seed('fx100') });
  await page.click('#fxBtn');
  await expect(text(page, 'fxStatus')).toContainText('Verbonden', { timeout: 30_000 });
  await start(page);
  await turnOn(page);
  await page.click('#playNext');
  await expect(text(page, 'playSt')).toContainText('gecontroleerd', { timeout: 30_000 });
  const sets = () => page.evaluate(() => (window as any).__fx.sets.length as number);
  const before = await sets();
  await page.evaluate(() => (window as any).__fx.rename('Other tone'));
  await page.click('#playNext');
  await expect(text(page, 'playAutoN')).toHaveText('Uit: er is een andere rig of toon gekozen.', { timeout: 15_000 });
  await expect(page.locator('#playAuto')).not.toBeChecked();
  expect(await sets()).toBe(before);
  await expect(text(page, 'playSong')).toHaveText('Enter Sandman');
  // asked again, for the tone that is live now
  await turnOn(page);
  await expect(text(page, 'playAskT')).toContainText('Other tone');
  await page.click('#playNext');
  await expect(text(page, 'playSt')).toContainText('gecontroleerd', { timeout: 30_000 });
  // and when the page sees the change by itself, the switch goes off before anything is pressed
  await page.evaluate(() => (window as any).__fx.rename('Third tone'));
  await expect(page.locator('#playAuto')).not.toBeChecked({ timeout: 15_000 });
  await expect(text(page, 'playSt')).not.toContainText('speelt deze toon al');
  await page.locator('#playAuto').click();
  await expect(text(page, 'playAskT')).toContainText('Third tone');
  expect(errors).toEqual([]);
});

test('FX100: a send that is not confirmed turns the switch off and leaves the view usable', async ({ page }) => {
  test.setTimeout(90_000);
  const s = seed('fx100');
  const errors = await open(page, { fx100: { wrongBass: true }, storage: { ...s, tones: s.tones.map((x) => ({ ...x, params: { ...x.params, bass: 8 } })) } });
  await page.click('#fxBtn');
  await expect(text(page, 'fxStatus')).toContainText('Verbonden', { timeout: 30_000 });
  await start(page);
  await turnOn(page);
  await page.click('#playNext');
  await expect(text(page, 'playAutoN')).toContainText('Uit: ', { timeout: 30_000 });
  await expect(page.locator('#playAuto')).not.toBeChecked();
  await expect(page.locator('#play')).not.toHaveAttribute('inert', /.*/);
  await expect(text(page, 'playSend')).toHaveText('Stuur opnieuw');
  // the next song is a new start: the failed send does not keep the switch off
  await page.click('#playNext');
  await turnOn(page);
  expect(errors).toEqual([]);
});

test('Kemper: another rig found in the chosen slot turns the switch off', async ({ page }) => {
  await open(page, { kemper: true, storage: seed('kemper') });
  await page.click('#midiBtn');
  await page.selectOption('#rigSel', '0:3');
  await start(page);
  await turnOn(page);
  await page.evaluate(() => { (window as any).__kemper.names = { '0:3': 'Totally other' }; });
  await openDevice(page);
  await page.click('#rigCount');
  await page.fill('#pTo', '1');
  await page.click('#scanBtn');
  await expect(page.locator('#rigList .rigrow')).toHaveCount(5, { timeout: 15_000 });
  await page.locator('#sheet-device [data-close]').click();
  await expect(page.locator('#playAuto')).not.toBeChecked();
  await expect(text(page, 'playAutoN')).toHaveText('Uit: er is een andere rig of toon gekozen.');
});

test('the same setlist gives the same tones the second time, whatever guitar its last song has', async ({ page }) => {
  const s = seed('manual');
  const errors = await open(page, { storage: { ...s, tones: s.tones.map((x) => (x.id === 'c' ? { ...x, guitar: 'sc' } : x)) } });
  const values = async () => {
    const all: string[][] = [];
    for (let i = 0; i < 4; i++) {
      all.push(await page.locator('#playCore dd').allTextContents());
      await page.keyboard.press('ArrowRight');
    }
    return all;
  };
  await start(page);
  const first = await values();
  await expect(page.locator('#gtr')).toHaveValue('sc');
  // Forward onto the entry of a closed sheet does not end it
  await page.locator('#devChip').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet-device')).toBeHidden();
  await page.goForward();
  await expect(text(page, 'playSong')).toHaveText('Little Wing');
  await expect(page.locator('#play')).toBeVisible();
  await page.click('#playEnd');
  await expect(page.locator('#gtr')).toHaveValue('hb');
  await expect(page.locator('#gtrNote')).toContainText('Humbuckers');
  await page.click('#setStart');
  expect(await values()).toEqual(first);
  expect(errors).toEqual([]);
});

test('Kemper: a tone that cannot be sent (two blocks in one slot) does not lock the view', async ({ page }) => {
  await open(page, { kemper: true, storage: { ...seed('kemper'), slots: { drive: 'A', cmp: 'A' } } });
  await page.click('#midiBtn');
  await page.selectOption('#rigSel', '0:3');
  await start(page);
  await page.click('#playSend');
  await expect(page.locator('#playSt')).toHaveClass(/err/, { timeout: 15_000 });
  await expect(page.locator('#play')).not.toHaveAttribute('inert', /.*/, { timeout: 15_000 });
});

test('a song keeps its lead part and its guitar, and a search that ends meanwhile stays out of the way', async ({ page }) => {
  const s = seed('manual');
  const errors = await open(page, { storage: { ...s, tones: [{ ...s.tones[0], guitar: 'sc' }, ...s.tones.slice(1)], songParts: { 'dire straits|sultans of swing': 'lead' } }, tracks: [{ trackName: 'Paranoid', artistName: 'Black Sabbath', primaryGenreName: 'Metal' }] });
  let answer = () => {};
  await page.route('https://itunes.apple.com/search**', async (r) => {
    await new Promise<void>((ok) => { answer = ok; });
    await r.fallback();
  });
  await page.fill('#term', 'Paranoid');
  await page.click('#goBtn');
  await start(page);
  await expect(page.locator('#gtr')).toHaveValue('sc');
  expect(await page.evaluate(() => localStorage.getItem('songParts'))).toContain('lead');
  answer();
  await expect(page.locator('#goBtn')).toBeEnabled();
  await expect(text(page, 'playSong')).toHaveText('Sultans of Swing');
  await expect(page.locator('#play')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#gtr')).toHaveValue('hb'); // a song without a tone: the guitar from before
  expect(errors).toEqual([]);
});

test('Kemper: a wrong rig stops the send before a write, turns the switch off and leaves the view usable', async ({ page }) => {
  const errors = await open(page, { kemper: true, storage: seed('kemper') });
  await page.click('#midiBtn');
  await page.selectOption('#rigSel', '0:3');
  await start(page);
  await turnOn(page);
  await page.evaluate(() => { (window as any).__kemper.ignoreSelect = true; }); // stays on "Clean Rig"
  await page.click('#playNext');
  await expect(page.locator('#playAuto')).not.toBeChecked({ timeout: 15_000 });
  await expect(text(page, 'playAutoN')).toHaveText('Uit: het sturen is niet gelukt.');
  await expect(text(page, 'playSt')).toContainText('Clean Rig');
  await expect(text(page, 'playSend')).not.toHaveText('Sturen…');
  expect(await page.evaluate(() => (window as any).__kemper.trace.filter((x: { k: string }) => x.k === 'write').length)).toBe(0);
  await page.click('#playNext'); // only shows now
  await expect(text(page, 'playSong')).toHaveText('Enter Sandman');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).__kemper.trace.filter((x: { k: string }) => x.k === 'write').length)).toBe(0);
  expect(errors).toEqual([]);
});

for (const [mode, why] of [['wrong', 'Uit: niet alles is bevestigd.'], ['disconnect', 'Uit: '], ['rig', 'Uit: het sturen is niet gelukt.']] as const) {
  test(`Kemper: a send that ends "${mode}" turns the switch off`, async ({ page }) => {
    const errors = await open(page, { kemper: true, storage: { ...seed('kemper'), proto: 'sysex' } });
    await page.click('#midiBtn');
    await page.selectOption('#rigSel', '0:3');
    await start(page);
    await turnOn(page);
    await page.evaluate((m) => { (window as any).__kemper.mode = m; }, mode);
    await page.click('#playNext');
    await expect(text(page, 'playAutoN')).toContainText(why, { timeout: 20_000 });
    await expect(page.locator('#playAuto')).not.toBeChecked();
    await expect(page.locator('#play')).not.toHaveAttribute('inert', /.*/);
    await expect(text(page, 'playSend')).not.toHaveText('Sturen…');
    await expect(text(page, 'playNextT')).toHaveText('Volgende');
    expect(errors).toEqual([]);
  });
}

test('iOS app: the shortcuts step through the setlist, send a saved tone by name, and say why not', async ({ page }) => {
  await page.addInitScript(() => { (window as any).ToneMatchApp = Object.freeze({ platform: 'ios', version: 'test', language: 'en' }) });
  await page.addInitScript(readFileSync('test/mocks/kemper.js', 'utf8'));
  const { rigs, ...rest } = seed('kemper');
  const errors = await open(page, { storage: { ...rest, rigs } });
  const ask = (action: string, name = '') => page.evaluate(([a, n]) => (window as any).ToneMatchShortcut(a, n), [action, name]) as Promise<{ ok: boolean; text: string }>;
  const sent = () => page.evaluate(() => (window as any).__kemper.trace.filter((e: any) => e.k === 'write').length);
  expect(await ask('next')).toEqual({ ok: false, text: 'No setlist is playing. Start one in TonePair first.' });
  expect(await ask('send', 'Wonderwall')).toEqual({ ok: false, text: 'No saved tone found for "Wonderwall".' });
  expect((await ask('send', 'little wing')).text).toBe('Little Wing is ready, but was not sent: Kemper is not connected.');
  await page.evaluate(() => document.getElementById('midiBtn')!.click());
  await expect(page.locator('#outSel option')).not.toHaveCount(0);
  await page.evaluate(() => { const r = document.getElementById('rigSel') as HTMLSelectElement; r.value = ''; r.dispatchEvent(new Event('change')) });
  expect((await ask('send', 'little wing')).text).toBe('Little Wing is ready, but was not sent: choose a rig first.');
  await page.evaluate(() => { const r = document.getElementById('rigSel') as HTMLSelectElement; r.value = '0:3'; r.dispatchEvent(new Event('change')) });
  expect(await sent()).toBe(0);
  // two presses: the second is refused, not done later
  const both = await page.evaluate(() => Promise.all([(window as any).ToneMatchShortcut('send', 'back in black'), (window as any).ToneMatchShortcut('send', 'little wing')]));
  expect(both).toEqual([{ ok: true, text: 'Back in Black. Sent to Rig P1-3 (P1-3) and checked.' }, { ok: false, text: 'TonePair is still busy. Try again in a moment.' }]);
  const once = await sent();
  expect(once).toBeGreaterThan(30);
  // open and changed: the shortcut sends it as it was saved (gain 5.2)
  await page.evaluate(() => { (window as any).__kemper.trace.length = 0 });
  await page.focus('#k_gain'); // a turned knob
  await page.keyboard.press('End');
  expect((await ask('send', 'back in black')).ok).toBe(true);
  expect(await page.evaluate(() => (window as any).__kemper.trace.filter((e: any) => e.k === 'write' && e.pg === 10 && e.num === 4).at(-1).v)).toBe(Math.round(0.52 * 16383));
  // a dialog is open: the player is busy with it
  await page.evaluate(() => (document.getElementById('editValue') as HTMLDialogElement).showModal());
  expect((await ask('send', 'little wing')).text).toBe('A window is still open in TonePair. Close it first.');
  await page.evaluate(() => (document.getElementById('editValue') as HTMLDialogElement).close());
  await page.evaluate(() => { (window as any).__kemper.trace.length = 0 });
  // another rig in that slot: the device's own check stops it before a write
  await page.evaluate(() => { (window as any).__kemper.names = { '0:3': 'Someone else' } });
  const other = await ask('send', 'little wing');
  expect(other.ok).toBe(false);
  expect(other.text).toContain('Someone else');
  expect(await sent()).toBe(0);
  await page.evaluate(() => { (window as any).__kemper.names = {} });
  // the setlist: next only shows, until "Send as I go" is on
  await page.evaluate(() => (document.querySelector('.view-back, #backBtn') as HTMLElement | null)?.click());
  await page.locator('#setsBtn').click();
  await page.locator('#setList .libopen').first().click();
  await page.click('#setStart');
  expect(await ask('next')).toEqual({ ok: true, text: 'Back in Black. Song 2 of 4. Not sent.' });
  expect(await sent()).toBe(0);
  expect((await ask('send', 'little wing')).text).toBe('A setlist is playing. End it first.');
  await turnOn(page);
  expect(await ask('previous')).toEqual({ ok: true, text: 'Sultans of Swing. Song 1 of 4. Sent to Rig P1-3 (P1-3) and checked.' });
  expect(await sent()).toBeGreaterThan(30);
  expect(await ask('previous')).toEqual({ ok: false, text: 'This is the first song.' });
  expect(errors).toEqual([]);
});

test('Kemper: "the active rig" can change with a footswitch, so it is not offered for "Send as I go"', async ({ page }) => {
  await open(page, { kemper: true, storage: seed('kemper') });
  await page.click('#midiBtn');
  await page.selectOption('#rigSel', 'current');
  await start(page);
  await page.locator('#playAuto').click();
  await expect(page.locator('#playAuto')).not.toBeChecked();
  await expect(page.locator('#playAsk')).toBeHidden();
  await expect(text(page, 'playAutoN')).toContainText('Kies eerst een rig uit de lijst');
});

for (const device of ['manual', 'helix']) {
  test(`${device}: playing shows the values, without Send and without the switch`, async ({ page }) => {
    const errors = await open(page, { storage: seed(device) });
    await start(page);
    await expect(page.locator('#playCore dd').first()).toHaveText('1.1');
    await expect(page.locator('#playSend')).toBeHidden();
    await expect(page.locator('#playAutoRow')).toBeHidden();
    await page.keyboard.press('PageDown');
    await expect(text(page, 'playSong')).toHaveText('Back in Black');
    expect(errors).toEqual([]);
  });
}

test('the screen stays on while a setlist plays, and is asked for again when the page comes back', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.__locks = [];
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => {
      const lock = Object.assign(new EventTarget(), { held: true, release: async () => { lock.held = false; lock.dispatchEvent(new Event('release')); } });
      w.__locks.push(lock);
      return lock;
    } } });
  });
  await open(page, { storage: seed('manual') });
  const held = () => page.evaluate(() => (window as any).__locks.map((l: { held: boolean }) => l.held));
  await start(page);
  await expect.poll(held).toEqual([true]);
  await page.evaluate(() => { (window as any).__locks[0].release(); document.dispatchEvent(new Event('visibilitychange')); });
  await expect.poll(held).toEqual([false, true]);
  await page.goBack();
  await expect(page.locator('#play')).toBeHidden();
  await expect.poll(held).toEqual([false, false]);
});

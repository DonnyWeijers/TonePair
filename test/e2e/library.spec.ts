// Saved tones (#135): the save sheet, the "My tones" view, export and import, and that nothing of it reaches a device
// by itself or while a send runs.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { open, save, search, text } from './fixtures.ts';

const setKnob = (page: Page, k: string, v: number) =>
  page.locator('#k_' + k).evaluate((i, v) => { (i as HTMLInputElement).value = String(v); i.dispatchEvent(new Event('input')) }, v);
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('tones') || '[]') as Record<string, any>[]);
const rows = (page: Page) => page.locator('#libList .librow');
const toLibrary = async (page: Page) => {
  if (await page.locator('#backBtn').isVisible()) await page.click('#backBtn');
  await page.click('#libBtn');
  await expect(page.locator('#libT')).toBeFocused();
};
const act = async (page: Page, row: number, name: string) => {
  await rows(page).nth(row).locator('.libmore').click();
  await rows(page).nth(row).getByRole('button', { name, exact: true }).click();
};
const axe = async (page: Page) => {
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
};
const tone = (o: object = {}) => ({
  id: 't1', name: '', scope: 'song', artist: 'Dire Straits', song: 'Sultans of Swing', guitar: 'hb', device: 'kemper', category: 'clean', params: { gain: 3.3 }, at: 1766000000000, genre: 'Rock', ...o,
});

for (const [width, height] of [[390, 844], [1180, 820], [1440, 900]]) {
  test(`saved tones at ${width}x${height}: save, find, rename, delete with undo, export and import`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors = await open(page);
    await expect(text(page, 'libCount')).toHaveText('Nog geen tonen');
    await search(page);
    await expect(page.locator('#savedToggle')).toBeHidden();
    await setKnob(page, 'gain', 4.2);
    await page.click('#saveBtn');
    await expect(page.locator('#saveSong')).toBeChecked();
    await expect(page.locator('#saveName')).toHaveValue('Sultans of Swing');
    await expect(text(page, 'saveFacts')).toHaveText('Humbuckers · Kemper');
    await axe(page);
    await page.locator('#saveGo').click();
    await expect(page.locator('#sheet-save')).toBeHidden();
    await expect(page.locator('#saveBtn')).toHaveText('Bewaard');
    await expect(text(page, 'eyebrow')).toHaveText('Jouw bewaarde toon');
    await expect(text(page, 'desc')).toHaveText('Bewaard voor dit nummer met Humbuckers (Kemper). Anders dan het voorstel: Gain.');
    // a change is not saved yet; back to the saved value is
    await setKnob(page, 'gain', 5);
    await expect(page.locator('#saveT')).toBeHidden();
    await setKnob(page, 'gain', 4.2);
    await expect(page.locator('#saveT')).toBeVisible();
    // the suggestion and back
    await page.click('#savedToggle');
    await expect(text(page, 'o_gain')).toHaveText('1.4');
    await expect(text(page, 'eyebrow')).toHaveText('Voorgestelde toon');
    await page.click('#savedToggle');
    await expect(text(page, 'o_gain')).toHaveText('4.2');

    await toLibrary(page);
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Clean · Humbuckers · Kemper');
    await expect(page.locator('#result')).toBeVisible({ visible: width >= 900 }); // the tone stays in the right pane
    await rows(page).first().locator('.libmore').click();
    await axe(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('.libmenu')).toHaveCount(0);
    await expect(rows(page).first().locator('.libmore')).toBeFocused();

    await act(page, 0, 'Wijzig naam');
    await page.keyboard.type('Oefenruimte');
    await page.keyboard.press('Enter');
    await expect(rows(page).first().locator('b')).toHaveText('Oefenruimte');
    await expect(rows(page).first()).toContainText('Sultans of Swing · Clean');
    await act(page, 0, 'Dupliceer');
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).nth(1).locator('b')).toHaveText('Oefenruimte (kopie)');
    await act(page, 1, 'Verwijder');
    await expect(rows(page)).toHaveCount(1);
    await expect(page.locator('#libUndo')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(rows(page)).toHaveCount(2);
    expect((await stored(page)).map((x) => x.name)).toEqual(['Oefenruimte', 'Oefenruimte (kopie)']);
    await act(page, 1, 'Verwijder');

    // export, delete, import
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#libExport')]);
    expect(file.suggestedFilename()).toBe('mijn-tonen.tones.json');
    const path = await file.path();
    await act(page, 0, 'Verwijder');
    await expect(page.locator('#libEmpty')).toBeVisible();
    await page.setInputFiles('#libFile', path);
    await expect(text(page, 'impFresh')).toHaveText('Nieuw: 1 toon');
    expect(await stored(page)).toEqual([]); // nothing before Import
    await axe(page);
    await page.locator('#impGo').click();
    await expect(rows(page)).toHaveCount(1);
    await expect(text(page, 'libSt')).toHaveText('Geïmporteerd: 1 toon.');

    // opened from the list, and Back leads there on a phone
    await rows(page).first().locator('.libopen').click();
    await expect(text(page, 'eyebrow')).toHaveText('Jouw bewaarde toon');
    await expect(text(page, 'o_gain')).toHaveText('4.2');
    if (width < 900) {
      await expect(page.locator('#library')).toBeHidden();
      await page.goBack();
    }
    await expect(page.locator('#library')).toBeVisible();
    await expect(rows(page).first()).toHaveClass(/on/);
    await page.goBack();
    await expect(page.locator('#term')).toBeVisible();
    await expect(page.locator('#library')).toBeHidden();
    await expect(page.locator('#recent .mark')).toHaveCount(1);
    // a restart keeps it
    await page.reload();
    await expect(text(page, 'libCount')).toHaveText('1 toon');
    expect(errors).toEqual([]);
  });
}

test('a tone belongs to its song, guitar and device; the artist\'s tone is for the other songs', async ({ page }) => {
  await open(page);
  await search(page);
  await setKnob(page, 'gain', 6);
  await save(page, 'artist');
  await setKnob(page, 'gain', 7);
  await page.click('#saveBtn');
  await expect(page.locator('#saveArtist')).toBeChecked(); // the tone on the card
  await expect(text(page, 'saveArtistN')).toContainText('Vervangt "Elk nummer van Dire Straits" van');
  await page.locator('#saveSong').check();
  await expect(page.locator('#saveName')).toHaveValue('Sultans of Swing');
  await page.locator('#saveGo').click();
  await expect(page.locator('#sheet-save')).toBeHidden();
  await search(page);
  await expect(text(page, 'o_gain')).toHaveText('7.0');
  await page.locator('#cands button').nth(1).click(); // the live version: no tone of its own
  await expect(text(page, 'songTitle')).toHaveText('Sultans of Swing (Live)');
  await expect(text(page, 'o_gain')).toHaveText('6.0');
  await expect(text(page, 'desc')).toContainText('Bewaard voor elk nummer van Dire Straits');
  // another device has its own
  await page.selectOption('#devSel', 'manual');
  await expect(text(page, 'eyebrow')).toHaveText('Voorgestelde toon');
  await page.selectOption('#devSel', 'kemper');
  await expect(text(page, 'o_gain')).toHaveText('6.0');
  // and so has another guitar
  await page.selectOption('#gtr', 'p90');
  await expect(text(page, 'eyebrow')).toHaveText('Voorgestelde toon');
});

test('removing from the save sheet leaves the knobs as they are', async ({ page }) => {
  await open(page, { storage: { tones: [tone()] } });
  await search(page);
  await expect(text(page, 'o_gain')).toHaveText('3.3');
  await page.click('#saveBtn');
  await page.locator('#saveRemove').click();
  await expect(text(page, 'sendStatus')).toHaveText('"Sultans of Swing" is verwijderd.');
  await expect(text(page, 'o_gain')).toHaveText('3.3');
  await expect(page.locator('#saveT')).toBeHidden();
  expect(await stored(page)).toEqual([]);
  await page.click('#savedToggle');
  await expect(text(page, 'o_gain')).toHaveText('1.4');
});

test('a change in another tab is not written away, and a slow search does not change the card under the save sheet', async ({ page, context }) => {
  await open(page);
  await search(page);
  const other = await context.newPage();
  await open(other);
  await search(other);
  await save(other, 'artist');
  await save(page);
  expect((await stored(page)).map((x) => x.scope)).toEqual(['artist', 'song']);
  // the genre lookup of the next song answers while the sheet is open
  let answer: (() => void) | undefined;
  await page.route('https://musicbrainz.org/ws/2/artist/**', async (r) => {
    await new Promise<void>((done) => { answer = done });
    await r.fulfill({ json: { artists: [] } });
  });
  await page.locator('#cands button').nth(1).click();
  await page.click('#saveBtn');
  await expect.poll(() => !!answer).toBe(true);
  answer!();
  await page.waitForTimeout(600);
  await expect(text(page, 'songTitle')).toHaveText('Sultans of Swing');
  await page.keyboard.press('Escape');
  await expect(text(page, 'songTitle')).toHaveText('Sultans of Swing (Live)');
});

test('import: a damaged tone is named, a tone that exists asks, and another file is refused', async ({ page }) => {
  await open(page, { storage: { tones: [tone()] } });
  await toLibrary(page);
  const entry = { for: 'song', artist: 'Dire Straits', song: 'Sultans of Swing', guitar: { type: 'hb' }, device: 'kemper', type: 'clean', values: { gain: 9 } };
  const file = (tones: object[]) => ({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'guitar-tones', version: 1, tones, setlists: [] })) });
  await page.setInputFiles('#libFile', { name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('hello') });
  await expect(text(page, 'libSt')).toHaveText('notes.json kan niet worden gelezen.');
  await page.setInputFiles('#libFile', file([entry, { ...entry, song: '<b>Paranoid</b>', values: { gain: 99 } }, { ...entry, song: 'Walk of Life', guitar: { type: 'sc', name: 'Rode' } }]));
  await expect(text(page, 'impExists')).toHaveText('Al hier met andere waarden: 1 toon');
  await expect(text(page, 'impOutList')).toContainText('"<b>Paranoid</b>" heeft een waarde die niet tussen 0 en 10 ligt.');
  await expect(text(page, 'impGo')).toHaveText('Importeer 1 toon');
  await axe(page);
  await page.locator('#impKeep input[value=file]').check();
  await expect(text(page, 'impGo')).toHaveText('Importeer 2 tonen');
  await page.locator('#impGo').click();
  await expect(rows(page)).toHaveCount(2);
  expect((await stored(page)).map((x) => [x.id === 't1', x.params.gain])).toEqual([[true, 9], [false, 9]]);
  await expect(page.locator('#gtr option', { hasText: 'Rode' })).toHaveCount(1);
});

for (const device of ['kemper', 'fx100'] as const) {
  test(`${device}: opening a saved tone sends nothing, and a send locks the list and the save button`, async ({ page }) => {
    test.setTimeout(90_000);
    const other = tone({ id: 't2', song: 'Walk of Life', params: { gain: 8 }, device });
    const errors = await open(page, { kemper: device === 'kemper', fx100: device === 'fx100' ? {} : false, storage: { device, tones: [tone({ device }), other] } });
    const writes = () => page.evaluate((d) => (d === 'kemper' ? (window as any).__kemper.sent.length : (window as any).__fx.sets.length) as number, device);
    if (device === 'kemper') {
      await page.click('#midiBtn');
      await page.selectOption('#rigSel', 'current');
    } else {
      await page.click('#fxBtn');
      await expect(text(page, 'fxStatus')).toContainText('Verbonden', { timeout: 30_000 });
    }
    await toLibrary(page);
    await rows(page).first().locator('.libopen').click();
    await expect(text(page, 'o_gain')).toHaveText('3.3');
    await page.check('#live'); // the library stays next to the tone here
    await page.waitForTimeout(1500); // what "Adjust live" reads by itself is over
    const before = await writes();
    await rows(page).nth(1).locator('.libopen').click();
    await expect(text(page, 'o_gain')).toHaveText('8.0');
    await page.waitForTimeout(500);
    expect(await writes()).toBe(before);
    await page.uncheck('#live');

    const during = await page.evaluate(() => {
      document.getElementById('sendBtn')!.click();
      const row = document.querySelector<HTMLElement>('#libList .libopen')!;
      const state = {
        list: document.getElementById('library')!.inert, toggle: document.getElementById('savedToggle')!.inert,
        save: (document.getElementById('saveBtn') as HTMLButtonElement).disabled,
      };
      row.click(); // also from a script
      return { ...state, gain: document.getElementById('o_gain')!.textContent };
    });
    expect(during).toEqual({ list: true, toggle: true, save: true, gain: '8.0' });
    await expect(page.locator('#sentChip')).toBeVisible({ timeout: 30_000 });
    await expect(text(page, 'o_gain')).toHaveText('8.0');
    expect(await page.evaluate(() => [document.getElementById('library')!.inert, document.getElementById('savedToggle')!.inert])).toEqual([false, false]);
    expect(errors).toEqual([]);
  });
}

test('the format in docs/tone-file.md is what the import reads', async ({ page }) => {
  const example = readFileSync('docs/tone-file.md', 'utf8').match(/```json\n([\s\S]*?)```/)![1];
  await open(page);
  await page.click('#libBtn');
  await page.setInputFiles('#libFile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(example) });
  await expect(text(page, 'impFresh')).toHaveText('Nieuw: 2 tonen en 1 setlist');
  await expect(page.locator('#impOut')).toBeHidden();
});

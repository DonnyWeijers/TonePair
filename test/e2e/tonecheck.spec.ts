// Tone check (#14) in the page: a generated guitar-like signal stands in for the audio input (a sawtooth through a
// low-pass filter the test turns, so "less high" is a known change). Real time: each measurement takes about 10 s.
import { expect, test, type Page } from '@playwright/test';
import { open, search, text } from './fixtures.ts';

function fakeInput(): void {
  const w = window as any;
  w.__sig = { cutoff: 6000, gain: 0.3 };
  let graph: { filter: BiquadFilterNode; gain: GainNode } | null = null;
  w.__setSig = (o: { cutoff?: number; gain?: number }) => {
    Object.assign(w.__sig, o);
    if (graph) {
      graph.filter.frequency.value = w.__sig.cutoff;
      graph.gain.gain.value = w.__sig.gain;
    }
  };
  navigator.mediaDevices.getUserMedia = async () => {
    const ctx = new AudioContext();
    await ctx.resume();
    const osc = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 196 });
    const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: w.__sig.cutoff });
    const gain = new GainNode(ctx, { gain: w.__sig.gain });
    const out = new MediaStreamAudioDestinationNode(ctx);
    osc.connect(filter).connect(gain).connect(out);
    osc.start();
    graph = { filter, gain };
    return out.stream;
  };
}

test('tone check: measure, keep as reference, measure a darker tone, see what changed, delete the reference', async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(fakeInput);
  // another artist's tone saved by an older version (no guitar in the key) and a broken reference list
  const legacy = { queen: { category: 'lead', params: { gain: 6.5, bass: 4 } } };
  await page.addInitScript((l) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('artists', JSON.stringify(l));
    localStorage.setItem('toneRefs', JSON.stringify([{ artist: 'Dire Straits' }, 'x', null]));
  }, legacy);
  const errors = await open(page);
  await search(page);
  await page.click('#audBtn');
  await expect(text(page, 'audSt')).toContainText('Luistert');
  const measure = async () => {
    await page.click('#measureBtn');
    await page.locator('#measureSkip').click({ timeout: 20_000 }); // no sustained note here
    await expect(text(page, 'measureSt')).toHaveText(/Gemeten|Te weinig|stuurt over/, { timeout: 20_000 });
  };

  await measure();
  await expect(text(page, 'measureSt')).toHaveText('Gemeten (zonder uitklinken).');
  await expect(text(page, 'cmpRef')).toContainText('Nog geen referentie voor Dire Straits');
  await expect(text(page, 'cmpType')).toContainText('nog niet vastgesteld');
  await expect(text(page, 'cmpType')).not.toContainText('%');

  await page.click('#saveBtn');
  await expect(text(page, 'sendStatus')).toContainText('De toonmeting is bewaard als referentie.');
  await expect(text(page, 'refList')).toContainText('alle nummers');
  // the saved settings keep their own key and shape; the reference holds numbers only
  const stored = await page.evaluate(() => ({ artists: JSON.parse(localStorage.getItem('artists')!), refs: JSON.parse(localStorage.getItem('toneRefs')!) }));
  expect(stored.artists.queen).toEqual(legacy.queen);
  const added = Object.entries(stored.artists as Record<string, object>).filter(([k]) => k !== 'queen');
  expect(added).toHaveLength(1);
  expect(added[0][1]).toEqual({ category: expect.any(String), params: expect.any(Object) });
  expect(stored.refs).toHaveLength(1); // the broken entries are gone
  expect(Object.keys(stored.refs[0]).sort()).toEqual(['artist', 'at', 'capture', 'category', 'device', 'guitar', 'm', 'rig', 'song']);
  for (const v of Object.values(stored.refs[0].m.v)) expect(typeof v).toBe('number');

  // same tone again: no clear difference
  await measure();
  await expect(text(page, 'cmpRef')).toContainText('Geen duidelijk verschil met je referentie');

  // darker
  await page.evaluate(() => (window as any).__setSig({ cutoff: 900 }));
  await measure();
  await expect(text(page, 'cmpRef')).toContainText('Minder hoog dan je referentie');
  // the sound from before the take (analyser smoothing, input delay) must not make the two takes differ
  await expect(text(page, 'cmpRef')).not.toContainText('onzeker');
  await expect(text(page, 'cmpRef')).toContainText('Donkerder dan je referentie');
  await expect(text(page, 'cmpRef').locator('b')).toHaveText(/^Probeer eerst (Treble|Presence) een halve stap hoger/);

  // silence is refused, and the measurement before it can no longer be kept
  const refsNow = () => page.evaluate(() => JSON.parse(localStorage.getItem('toneRefs')!));
  const kept = await refsNow();
  await page.evaluate(() => (window as any).__setSig({ gain: 0 }));
  await page.click('#measureBtn');
  await expect(text(page, 'measureSt')).toContainText('Te weinig signaal', { timeout: 20_000 });
  await expect(page.locator('#measureBtn')).toBeEnabled();
  await page.click('#saveBtn');
  await expect(text(page, 'sendStatus')).toContainText('Opgeslagen');
  await expect(text(page, 'sendStatus')).not.toContainText('toonmeting');
  expect(await refsNow()).toEqual(kept);

  // measured, then the tone changed: not kept
  await page.evaluate(() => (window as any).__setSig({ gain: 0.3 }));
  await measure();
  const other = await page.locator('#cat option').evaluateAll((os, v) => (os as HTMLOptionElement[]).map((o) => o.value).find((x) => x !== v), await page.locator('#cat').inputValue());
  await page.selectOption('#cat', other!);
  await page.click('#saveBtn');
  await expect(text(page, 'sendStatus')).toContainText('niet bewaard: de toon is veranderd');
  expect(await refsNow()).toEqual(kept);

  // kept for this song, then for the whole artist while on this song: the song's own one goes, or it would still win
  await measure();
  await page.check('#refSong');
  await page.click('#saveBtn');
  await expect(text(page, 'sendStatus')).toContainText('bewaard als referentie voor dit nummer');
  expect((await refsNow()).map((r: { song: string }) => r.song).sort()).toEqual(['', 'Sultans of Swing']);
  await page.uncheck('#refSong');
  await page.click('#saveBtn');
  await expect(text(page, 'sendStatus')).toContainText('bewaard als referentie.');
  const last = await refsNow();
  expect(last.map((r: { song: string }) => r.song)).toEqual(['']);
  expect(last[0].category).toBe(other);

  await page.getByRole('button', { name: /Verwijder referentie/ }).click();
  await expect(text(page, 'refList')).toBeEmpty();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('toneRefs')!))).toEqual([]);
  expect(errors).toEqual([]);
});

// Tone match (#96): the full-screen meter against a saved reference. The reference is seeded from what the page
// hears (the diffs of a first look at an all-zero reference), so no ten-second measurement is needed.
const BAND_IDS = ['low', 'lowmid', 'mid', 'high', 'presence'];

async function matchPage(page: Page, rejectFirst = false) {
  await page.addInitScript(fakeInput);
  if (rejectFirst) {
    await page.addInitScript(() => {
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      let refused = false;
      navigator.mediaDevices.getUserMedia = async (c) => {
        if (!refused) { refused = true; throw new Error('Permission denied') }
        return real(c);
      };
    });
  }
  const errors = await open(page);
  await search(page);
  return errors;
}

/** Saves a reference for the current song with these band levels, for both ways the input can be told apart. */
async function seedRef(page: Page, bands: number[]) {
  await page.evaluate((b) => {
    const v = Object.fromEntries(['low', 'lowmid', 'mid', 'high', 'presence'].map((id, j) => [id, b[j]]));
    const base = { artist: 'Dire Straits', song: '', guitar: (document.getElementById('gtr') as HTMLSelectElement).value, device: 'manual', rig: '', category: '', at: 1, m: { v, spread: {} } };
    localStorage.setItem('toneRefs', JSON.stringify([{ ...base, capture: 'usb' }, { ...base, capture: 'mic' }]));
  }, bands);
}

/** What the page hears, in dB per band: the difference shown against an all-zero reference. */
async function heard(page: Page): Promise<number[]> {
  await seedRef(page, [0, 0, 0, 0, 0]);
  await page.click('#checkBtn');
  await expect(page.locator('#mvD0')).toContainText('dB', { timeout: 10_000 });
  const now = await Promise.all(BAND_IDS.map(async (_, j) => parseFloat((await page.locator(`#mvD${j}`).innerText()).replace('−', '-'))));
  await page.click('#mvBack');
  return now;
}

const savedTones = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('artists') || '{}') as Record<string, unknown>);

test('tone match without a saved tone says so and sends the player to the measurement', async ({ page }) => {
  const errors = await matchPage(page);
  await page.click('#checkBtn');
  await expect(page.locator('#matchView')).toBeVisible();
  await expect(text(page, 'mvMsgText')).toContainText('Er is nog geen bewaarde toon voor Dire Straits');
  await expect(page.locator('#mvMeter')).toBeHidden();
  await page.click('#mvMsgBtn');
  await expect(page.locator('#matchView')).toBeHidden();
  await expect(page.locator('#measureBtn')).toBeFocused();
  expect(errors).toEqual([]);
});

test('tone match: a refused input shows the error and Retry opens the meter', async ({ page }) => {
  const errors = await matchPage(page, true);
  await page.click('#checkBtn');
  await expect(text(page, 'mvMsgText')).toContainText('ToneMatch hoort je ingang niet: Permission denied');
  await expect(page.locator('#mvMsgBtn')).toHaveText('Opnieuw proberen');
  await page.click('#mvMsgBtn');
  // the input opens now; with no saved tone the screen goes on to say so instead of the error
  await expect(text(page, 'mvMsgText')).toContainText('Er is nog geen bewaarde toon');
  await expect(text(page, 'mvMsgText')).not.toContainText('hoort je ingang niet');
  expect(errors).toEqual([]);
});

test('tone match: matched tone is remembered from the screen, but not while a send runs', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = await matchPage(page);
  await seedRef(page, await heard(page));
  await page.click('#checkBtn');
  await expect(text(page, 'mvVs')).toContainText('Vergeleken met je bewaarde toon voor Dire Straits');
  await expect(page.locator('#mvRemember')).toBeVisible({ timeout: 15_000 });
  await expect(text(page, 'mvWord')).toHaveText('Gematcht');
  await expect(page.locator('#mvTry')).toBeHidden();

  // a send makes the knobs inert: remembering does nothing then
  await page.evaluate(() => { (document.getElementById('groups') as HTMLElement).inert = true });
  await page.locator('#mvRemember').click({ force: true });
  await expect(page.locator('#matchView')).toBeVisible();
  expect(await savedTones(page)).toEqual({});

  await page.evaluate(() => { (document.getElementById('groups') as HTMLElement).inert = false });
  await page.click('#mvRemember');
  await expect(page.locator('#matchView')).toBeHidden();
  await expect(text(page, 'sendStatus')).toContainText('Opgeslagen');
  expect(Object.keys(await savedTones(page))).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('tone match: three tries lead to the stuck exits; "again" gives three more, "save mine" keeps the tone', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await matchPage(page);
  // the saved tone has more low and presence and less mid and high than what is played
  const away = [6, -6, 6, -6, 6];
  await seedRef(page, (await heard(page)).map((v, j) => v + away[j]));
  await page.click('#checkBtn');
  const tryBtn = page.locator('#mvTryBtn');
  await expect(tryBtn).toBeVisible({ timeout: 15_000 });
  await expect(tryBtn).toContainText('Probeer eerst:');
  await expect(text(page, 'mvTryN')).toHaveText('poging 1 van 3');

  // the knob the button names moves when it is used, once per try, and not while a send runs
  const knob = async () => page.evaluate(() => JSON.stringify(Array.from(document.querySelectorAll<HTMLInputElement>('#groups input[type=range]'), (i) => i.value)));
  const before = await knob();
  await page.evaluate(() => { (document.getElementById('groups') as HTMLElement).inert = true });
  await tryBtn.click({ force: true });
  expect(await knob()).toBe(before);
  await page.evaluate(() => { (document.getElementById('groups') as HTMLElement).inert = false });

  for (const n of [1, 2, 3]) {
    await expect(text(page, 'mvTryN')).toHaveText(`poging ${n} van 3`, { timeout: 15_000 });
    await expect(tryBtn).toHaveAttribute('aria-disabled', 'false', { timeout: 15_000 });
    const was = await knob();
    await tryBtn.click();
    expect(await knob()).not.toBe(was);
  }
  await expect(page.locator('#mvStuck')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#mvTry')).toBeHidden();
  await expect(text(page, 'mvStuckT')).toContainText('na 3 pogingen');

  await page.click('#mvAgain');
  await expect(page.locator('#mvStuck')).toBeHidden();
  await expect(page.locator('#mvTry')).toBeVisible();
  await expect(text(page, 'mvTryN')).toHaveText('poging 1 van 3');
  for (let n = 0; n < 3; n++) {
    await expect(tryBtn).toHaveAttribute('aria-disabled', 'false', { timeout: 15_000 });
    await tryBtn.click();
  }
  await expect(page.locator('#mvStuck')).toBeVisible({ timeout: 15_000 });

  // the exits: keep closes without saving, save mine saves the tone, another type goes to the type chips
  await page.click('#mvKeep');
  await expect(page.locator('#matchView')).toBeHidden();
  expect(await savedTones(page)).toEqual({});
  await page.click('#checkBtn');
  await expect(page.locator('#mvStuck')).toBeHidden(); // a new check starts with three new tries
  await expect(page.locator('#mvTry')).toBeVisible({ timeout: 15_000 });
  await page.click('#mvBack');

  await page.click('#checkBtn');
  for (let n = 0; n < 3; n++) {
    await expect(tryBtn).toHaveAttribute('aria-disabled', 'false', { timeout: 15_000 });
    await tryBtn.click();
  }
  await expect(page.locator('#mvStuck')).toBeVisible({ timeout: 15_000 });
  await page.click('#mvOther');
  await expect(page.locator('#matchView')).toBeHidden();
  await expect(page.locator('#catChips .chip').first()).toBeFocused();
  expect(await savedTones(page)).toEqual({});

  await page.click('#checkBtn');
  for (let n = 0; n < 3; n++) {
    await expect(tryBtn).toHaveAttribute('aria-disabled', 'false', { timeout: 15_000 });
    await tryBtn.click();
  }
  await expect(page.locator('#mvStuck')).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => { (document.getElementById('groups') as HTMLElement).inert = true });
  await page.locator('#mvMine').click({ force: true });
  await expect(page.locator('#matchView')).toBeVisible();
  expect(await savedTones(page)).toEqual({});
  await page.evaluate(() => { (document.getElementById('groups') as HTMLElement).inert = false });
  await page.click('#mvMine');
  await expect(page.locator('#matchView')).toBeHidden();
  expect(Object.keys(await savedTones(page))).toHaveLength(1);
  expect(errors).toEqual([]);
});

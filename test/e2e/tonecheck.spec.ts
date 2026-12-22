// Tone check (#14) in the page: a generated guitar-like signal stands in for the audio input (a sawtooth through a
// low-pass filter the test turns, so "less high" is a known change). Real time: each measurement takes about 10 s.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { open, save, search, text } from './fixtures.ts';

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
    w.__stream = out.stream;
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

  await save(page);
  await expect(text(page, 'sendStatus')).toContainText('De toonmeting is bewaard als referentie.');
  await expect(text(page, 'refList')).toContainText('alle nummers');
  // the earlier version's list is left as it is; the reference holds numbers only
  const stored = await page.evaluate(() => ({ artists: JSON.parse(localStorage.getItem('artists')!), tones: JSON.parse(localStorage.getItem('tones')!), refs: JSON.parse(localStorage.getItem('toneRefs')!) }));
  expect(stored.artists).toEqual(legacy);
  expect(stored.tones).toEqual([expect.objectContaining({ scope: 'song', song: 'Sultans of Swing', artist: 'Dire Straits', guitar: 'hb', device: 'kemper', category: expect.any(String), params: expect.any(Object) })]);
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
  await save(page);
  await expect(text(page, 'sendStatus')).toContainText('Opgeslagen');
  await expect(text(page, 'sendStatus')).not.toContainText('toonmeting');
  expect(await refsNow()).toEqual(kept);

  // measured, then the tone changed: not kept
  await page.evaluate(() => (window as any).__setSig({ gain: 0.3 }));
  await measure();
  const other = await page.locator('#cat option').evaluateAll((os, v) => (os as HTMLOptionElement[]).map((o) => o.value).find((x) => x !== v), await page.locator('#cat').inputValue());
  await page.selectOption('#cat', other!);
  await save(page);
  await expect(text(page, 'sendStatus')).toContainText('niet bewaard: de toon is veranderd');
  expect(await refsNow()).toEqual(kept);

  // kept for this song, then for the whole artist while on this song: the song's own one goes, or it would still win
  await measure();
  await page.check('#refSong');
  await save(page);
  await expect(text(page, 'sendStatus')).toContainText('bewaard als referentie voor dit nummer');
  expect((await refsNow()).map((r: { song: string }) => r.song).sort()).toEqual(['', 'Sultans of Swing']);
  await page.uncheck('#refSong');
  await save(page);
  await expect(text(page, 'sendStatus')).toContainText('bewaard als referentie.');
  const last = await refsNow();
  expect(last.map((r: { song: string }) => r.song)).toEqual(['']);
  expect(last[0].category).toBe(other);

  await page.click('#listenBtn');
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
        if (!refused) { refused = true; throw new DOMException('Permission denied', 'NotAllowedError') }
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
    const base = { artist: 'Dire Straits', song: '', guitar: (document.getElementById('gtr') as HTMLSelectElement).value, device: (document.getElementById('devSel') as HTMLSelectElement).value, rig: '', category: '', at: 1, m: { v, spread: {} } };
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

const savedTones = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('tones') || '[]') as unknown[]);

test('tone check: the sustained note gives its overtones, next to the riff', async ({ page }) => {
  await page.addInitScript(fakeInput);
  await open(page);
  await search(page);
  await page.click('#audBtn');
  await expect(text(page, 'audSt')).toContainText('Luistert');
  await page.click('#measureBtn');
  await expect(text(page, 'measureSt')).toContainText('sla één noot aan', { timeout: 40_000 });
  // a pick attack, the note, and the pause after it
  for (const [gain, ms] of [[0.5, 200], [0.2, 1800], [0, 0]]) {
    await page.evaluate((g) => (window as any).__setSig({ gain: g }), gain);
    await page.waitForTimeout(ms);
  }
  await expect(text(page, 'measureSt')).toHaveText('Gemeten.', { timeout: 40_000 });
  await expect(text(page, 'cmpType')).toContainText(/boventonen \(zelfde noot\) -\d+\.\d dB/);
  await save(page);
  const m = await page.evaluate(() => JSON.parse(localStorage.getItem('toneRefs')!)[0].m);
  expect(Math.abs(m.note / 196 - 1)).toBeLessThan(0.02);
});

test('tone match without a saved tone says so and sends the player to the measurement', async ({ page }) => {
  const errors = await matchPage(page);
  await page.click('#checkBtn');
  await expect(page.locator('#matchView')).toBeVisible();
  await expect(text(page, 'mvMsgText')).toContainText('Er is nog geen bewaarde toon voor Dire Straits');
  await expect(page.locator('#mvMeter')).toBeHidden();
  await page.click('#mvMsgBtn');
  await expect(page.locator('#matchView')).toBeHidden();
  await expect(page.locator('#sheet-listen')).toBeVisible();
  await expect(page.locator('#measureBtn')).toBeFocused();
  expect(errors).toEqual([]);
});

test('tone match: a refused input shows the error and Retry opens the meter', async ({ page }) => {
  const errors = await matchPage(page, true);
  await page.click('#checkBtn');
  const retry = page.locator('#mvFail').getByRole('button', { name: 'Opnieuw proberen' });
  await expect(text(page, 'mvFail')).toContainText('TonePair hoort je gitaar niet');
  await expect(retry).toBeFocused();
  await retry.click();
  // the input opens now; with no saved tone the screen goes on to say so instead of the error
  await expect(text(page, 'mvMsgText')).toContainText('Er is nog geen bewaarde toon');
  await expect(page.locator('#mvFail')).toBeHidden();
  expect(errors).toEqual([]);
});

const inert = (page: Page, on: boolean) => page.evaluate((v) => { (document.getElementById('groups') as HTMLElement).inert = v }, on);

test('tone match: a matched tone is remembered from the screen, but not while a send runs', async ({ page }) => {
  const errors = await matchPage(page);
  await seedRef(page, await heard(page));
  await page.evaluate(() => {
    const w = window as any;
    w.__said = [];
    new MutationObserver(() => { const x = document.getElementById('mvSay')!.textContent; if (x) w.__said.push(x) }).observe(document.getElementById('mvSay')!, { childList: true });
  });
  await page.click('#checkBtn');
  await expect(text(page, 'mvVs')).toContainText('Vergeleken met je bewaarde toon voor Dire Straits');
  await expect(page.locator('#mvRemember')).toBeVisible({ timeout: 15_000 });
  await expect(text(page, 'mvWord')).toHaveText('Gematcht');
  await expect(text(page, 'mvPct')).toHaveText('100%');
  await expect(page.locator('#mvTicks i.lit')).toHaveCount(60);
  await expect(page.locator('#mvTry')).toBeHidden();
  const { violations } = await new AxeBuilder({ page }).include('#matchView').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);

  // a screen reader hears the score once, not as it moves
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as any).__said)).toEqual(['Gematcht, 100 procent.']);

  // the player stops to use the screen: the score stays, also when the input hisses (here: the same signal, 40 dB down)
  await page.evaluate(() => (window as any).__setSig({ gain: 0.003, cutoff: 9000 }));
  await page.waitForTimeout(3500);
  await expect(text(page, 'mvWord')).toHaveText('Gematcht');

  await inert(page, true); // a send makes the knobs inert
  await page.locator('#mvRemember').click({ force: true });
  await expect(page.locator('#matchView')).toBeVisible();
  expect(await savedTones(page)).toEqual([]);
  await inert(page, false);
  await page.click('#mvRemember');
  await expect(page.locator('#matchView')).toBeHidden();
  await expect(text(page, 'sendStatus')).toContainText('Opgeslagen');
  expect(await savedTones(page)).toHaveLength(1);
  // a tone that is replaced goes through the save sheet, which says so; the reference stays as it is
  const refs = await page.evaluate(() => localStorage.getItem('toneRefs'));
  await page.evaluate(() => (window as any).__setSig({ gain: 0.3, cutoff: 6000 }));
  await page.click('#measureBtn'); // a measurement that the save button of the tone check would keep
  await page.locator('#measureSkip').click({ timeout: 20_000 });
  await expect(text(page, 'measureSt')).toContainText('Gemeten', { timeout: 20_000 });
  await page.click('#checkBtn');
  await expect(page.locator('#mvRemember')).toBeVisible({ timeout: 15_000 });
  await page.click('#mvRemember');
  await expect(page.locator('#matchView')).toBeHidden();
  await expect(text(page, 'saveSongN')).toContainText('Vervangt "Sultans of Swing" van');
  await page.locator('#saveGo').click();
  await expect(page.locator('#sheet-save')).toBeHidden();
  expect(await savedTones(page)).toHaveLength(1);
  expect(await page.evaluate(() => localStorage.getItem('toneRefs'))).toBe(refs);
  expect(errors).toEqual([]);
});

test('tone match: with Solo shown it asks for the rhythm part first; an input that goes away is said', async ({ page }) => {
  const errors = await matchPage(page);
  await seedRef(page, [0, 0, 0, 0, 0]);
  await page.locator('#partChips [data-part=lead]').click();
  await page.click('#checkBtn');
  await expect(text(page, 'mvMsgText')).toContainText('Nu staat Solo aan');
  await page.click('#mvMsgBtn');
  await expect(page.locator('#partChips [data-part=rhythm]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#mvD0')).toContainText('dB', { timeout: 10_000 });
  await page.evaluate(() => (window as any).__stream.getTracks().forEach((x: MediaStreamTrack) => x.stop()));
  await expect(text(page, 'mvFail')).toContainText('De audio-ingang is weg');
  await page.locator('#mvFail').getByRole('button', { name: 'Opnieuw proberen' }).click();
  await expect(page.locator('#mvD0')).toContainText('dB', { timeout: 10_000 });
  expect(errors).toEqual([]);
});

test('tone match: a small difference is close, and the button names a small step', async ({ page }) => {
  const errors = await matchPage(page);
  // 1.5 dB more high than saved: beyond the margin of 1 dB, within twice that
  await seedRef(page, (await heard(page)).map((v, j) => (j === 3 ? v - 1.5 : v)));
  // an idle input that hisses is not playing: nothing is scored until the player starts
  await page.evaluate(() => (window as any).__setSig({ gain: 0.0025 }));
  await page.waitForTimeout(500);
  await page.click('#checkBtn');
  await page.waitForTimeout(2500);
  await expect(text(page, 'mvPct')).toHaveText('–');
  await expect(page.locator('#mvTry')).toBeHidden();
  await page.evaluate(() => (window as any).__setSig({ gain: 0.3 }));
  await expect(page.locator('#mvTryBtn')).toHaveText('Probeer eerst: Treble −0.5', { timeout: 15_000 });
  await expect(text(page, 'mvWord')).toHaveText('Bijna');
  await expect(text(page, 'mvDetail')).toHaveText('Meer hoog dan je referentie');
  expect(errors).toEqual([]);
});

test('tone match: three tries lead to the stuck exits', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await matchPage(page);
  const away = [6, -6, 6, -6, 6];
  await seedRef(page, (await heard(page)).map((v, j) => v + away[j]));
  const tryBtn = page.locator('#mvTryBtn');
  const knobs = () => page.evaluate(() => JSON.stringify(Array.from(document.querySelectorAll<HTMLInputElement>('#groups input[type=range]'), (i) => i.value)));
  const threeTries = async () => {
    for (const n of [1, 2, 3]) {
      await expect(text(page, 'mvTryN')).toHaveText(`poging ${n} van 3`, { timeout: 15_000 });
      await expect(tryBtn).toHaveAttribute('aria-disabled', 'false', { timeout: 15_000 });
      const was = await knobs();
      await tryBtn.click();
      expect(await knobs()).not.toBe(was);
    }
    await expect(page.locator('#mvStuck')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#mvTry')).toBeHidden();
  };

  await page.click('#checkBtn');
  await expect(tryBtn).toHaveText(/^Probeer eerst: \S+ [+−]1$/, { timeout: 15_000 });
  await expect(text(page, 'mvWord')).toHaveText('Nog niet');
  const before = await knobs();
  await inert(page, true); // not while a send runs
  await tryBtn.click({ force: true });
  expect(await knobs()).toBe(before);
  await inert(page, false);
  await threeTries();
  await expect(text(page, 'mvStuckT')).toContainText('na 3 pogingen');
  await expect(text(page, 'mvHint')).toContainText('ook op je apparaat'); // nothing is connected here
  await expect(page.locator('#mvState')).toBeFocused();

  await page.click('#mvAgain');
  await expect(page.locator('#mvStuck')).toBeHidden();
  await threeTries();

  await page.click('#mvKeep'); // closes without saving
  await expect(page.locator('#matchView')).toBeHidden();
  expect(await savedTones(page)).toEqual([]);

  await page.click('#checkBtn'); // a new check starts with three new tries
  await threeTries();
  await page.click('#mvOther');
  await expect(page.locator('#cat')).toBeFocused();
  expect(await savedTones(page)).toEqual([]);

  await page.click('#checkBtn');
  await threeTries();
  await page.click('#mvMine');
  await expect(page.locator('#matchView')).toBeHidden();
  expect(await savedTones(page)).toHaveLength(1);
  expect(errors).toEqual([]);
});

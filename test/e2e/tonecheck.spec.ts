// Tone check (#14) in the page: a generated guitar-like signal stands in for the audio input (a sawtooth through a
// low-pass filter the test turns, so "less high" is a known change). Real time: each measurement takes about 10 s.
import { expect, test } from '@playwright/test';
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

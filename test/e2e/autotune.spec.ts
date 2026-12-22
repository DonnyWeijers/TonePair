// Auto-tune (closed loop) against the simulated FX100: a generated signal stands in for the amp's audio, and its
// low-pass filter follows the page's Treble and Presence knobs, so turning them changes what is measured.
// Real time: each round takes about 7 s.
import { expect, test } from '@playwright/test';
import { open, save, search, text } from './fixtures.ts';

function fakeAmp(): void {
  navigator.mediaDevices.getUserMedia = async () => {
    const ctx = new AudioContext();
    await ctx.resume();
    const osc = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 196 });
    const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2000 });
    const out = new MediaStreamAudioDestinationNode(ctx);
    osc.connect(filter).connect(new GainNode(ctx, { gain: 0.3 })).connect(out);
    osc.start();
    const knob = (k: string) => Number((document.getElementById('k_' + k) as HTMLInputElement | null)?.value ?? 5);
    setInterval(() => (filter.frequency.value = 300 * 2 ** (0.3 * knob('treble') + 0.15 * knob('presence'))), 50);
    return out.stream;
  };
}

test('auto-tune: turns Treble and Presence on the device until the tone matches the reference', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(fakeAmp);
  const errors = await open(page, { fx100: {} });
  await page.selectOption('#devSel', 'fx100');
  await search(page);
  await page.click('#audBtn');
  await expect(text(page, 'audSt')).toContainText('Luistert');

  // without a reference or live control the loop does not start
  await page.click('#tuneBtn');
  await expect(text(page, 'tuneSt')).toContainText('Nog geen referentie voor Dire Straits');

  // the reference: a bright tone
  const set = (k: string, v: number) => page.locator('#k_' + k).evaluate((i, v) => { (i as HTMLInputElement).value = String(v); i.dispatchEvent(new Event('input')) }, v);
  await set('treble', 8);
  await set('presence', 6);
  await page.click('#measureBtn');
  await page.locator('#measureSkip').click({ timeout: 20_000 });
  await expect(text(page, 'measureSt')).toHaveText('Gemeten (zonder uitklinken).', { timeout: 20_000 });
  await save(page);
  await expect(text(page, 'sendStatus')).toContainText('bewaard als referentie');

  // a darker tone, then the loop
  await set('treble', 3);
  await set('presence', 3);
  await page.click('#tuneBtn');
  await expect(text(page, 'tuneSt')).toContainText('Zet eerst "Live bijsturen" aan');
  await page.click('#fxBtn');
  await expect(text(page, 'fxStatus')).toContainText('Verbonden', { timeout: 30_000 });
  await page.check('#live');
  await page.click('#tuneBtn');
  await expect(text(page, 'tuneSt')).toContainText('Ronde 1 van 10');
  await expect(text(page, 'tuneSt')).toHaveText(/past bij je referentie|Beste toon gevonden|Gestopt na/, { timeout: 120_000 });
  await expect(page.locator('#tuneLog li').first()).toContainText(/Ronde 1: \d+ %\. (Treble|Presence) 3\.0 → 4\.5\./);
  const treble = Number(await page.locator('#k_treble').inputValue());
  const presence = Number(await page.locator('#k_presence').inputValue());
  expect(treble + presence).toBeGreaterThan(8); // brighter than where it started (6)
  // the turns reached the amp's live tone
  const sets = await page.evaluate(() => (window as any).__fx.sets as { par: string }[]);
  expect(sets.some((s) => s.par === 'Treble' || s.par === 'Presence')).toBe(true);
  await expect(page.locator('#tuneBtn')).toBeEnabled();

  // another tone on the amp stops live editing: the loop stops too, turns nothing more and claims no result
  await set('treble', 3);
  await page.click('#tuneBtn');
  await expect(text(page, 'tuneSt')).toContainText('Ronde 1 van 10');
  await page.evaluate(() => (window as any).__fx.rename('Other tone'));
  await expect(text(page, 'tuneSt')).toContainText('Gestopt: "Live bijsturen" ging uit', { timeout: 30_000 });
  await expect(page.locator('#live')).not.toBeChecked();
  expect(errors).toEqual([]);
});

/** A WAV file of a guitar-like tone: a sawtooth through a one-pole low-pass, mono 16 bit. */
function wav(seconds: number, cutoff: number, rate = 48000): Buffer {
  const n = Math.round(seconds * rate);
  const out = Buffer.alloc(44 + n * 2);
  const a = 1 - Math.exp((-2 * Math.PI * cutoff) / rate);
  let y = 0;
  for (let i = 0; i < n; i++) {
    const x = ((i * 196) / rate) % 1 * 2 - 1;
    y += a * (x - y);
    out.writeInt16LE(Math.round(y * 0.95 * 32767), 44 + i * 2); // near full scale, like a mastered recording
  }
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  return out;
}

test('reference from an audio file: measured in the page, kept for the song, compared with what is played', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(fakeAmp);
  const errors = await open(page);
  await search(page);
  await page.click('#audBtn');
  await expect(text(page, 'audSt')).toContainText('Luistert');

  await expect(page.locator('#measureSave')).toBeHidden(); // nothing measured yet
  await page.setInputFiles('#refFile', { name: 'notes.txt', mimeType: 'audio/wav', buffer: Buffer.from('no sound here') });
  await expect(text(page, 'measureSt')).toHaveText('notes.txt kan niet als audio worden gelezen. Probeer MP3, WAV, AAC of M4A.');
  await page.setInputFiles('#refFile', { name: 'stem.wav', mimeType: 'audio/wav', buffer: wav(1, 2000).fill(0, 44) });
  await expect(text(page, 'measureSt')).toHaveText('In de opname is te weinig te horen om te meten.');

  await page.setInputFiles('#refFile', { name: 'stem.wav', mimeType: 'audio/wav', buffer: wav(8, 2000) });
  await expect(text(page, 'measureSt')).toHaveText('De toon van stem.wav is bewaard als referentie voor Sultans of Swing. Alleen de meetwaarden, geen geluid.', { timeout: 30_000 });
  await expect(text(page, 'refList')).toContainText('Sultans of Swing · opname uit bestand');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('toneRefs')!));
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({ capture: 'file', song: 'Sultans of Swing', guitar: '', device: '' });
  for (const v of Object.values(stored[0].m.v)) expect(typeof v).toBe('number');

  // what is played is compared with the recording, with no device and whatever the input
  await page.click('#measureBtn');
  await page.locator('#measureSkip').click({ timeout: 20_000 });
  await expect(text(page, 'measureSt')).toHaveText('Gemeten (zonder uitklinken).', { timeout: 20_000 });
  await expect(text(page, 'cmpRef')).toContainText('Referentie: Sultans of Swing · opname uit bestand');
  // kept from the sheet itself; a new measurement takes the button away until there is a result again
  await page.click('#measureSave');
  await page.locator('#saveGo').click();
  await expect(text(page, 'measureSt')).toContainText('bewaard als referentie');
  await page.click('#measureBtn');
  await expect(page.locator('#measureSave')).toBeHidden();
  expect(errors).toEqual([]);
});

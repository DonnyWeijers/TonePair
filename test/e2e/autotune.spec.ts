// Auto-tune (closed loop) against the simulated FX100: a generated signal stands in for the amp's audio, and its
// low-pass filter follows the page's Treble and Presence knobs, so turning them changes what is measured.
// Real time: each round takes about 7 s.
import { expect, test } from '@playwright/test';
import { open, search, text } from './fixtures.ts';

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
  await page.click('#saveBtn');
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
  expect(errors).toEqual([]);
});

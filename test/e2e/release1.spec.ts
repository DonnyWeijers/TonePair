// Release 1 layout and accessibility: search first on phones, a compact send bar that covers nothing, tone analysis
// behind one "Listen" entry, the knob help shown once, announced results and reduced motion.
import { expect, test } from '@playwright/test';
import { open, search, text } from './fixtures.ts';

const sizes = [{ width: 390, height: 844 }, { width: 1440, height: 900 }];

test('search comes first on a phone; the connection is one chip in the top bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { kemper: true });
  const box = await page.locator('#term').boundingBox();
  expect(box!.y + box!.height).toBeLessThan(844);
  const chip = await page.locator('#devChip').boundingBox();
  expect(chip!.y + chip!.height).toBeLessThan(70); // next to the logo, not on a row of its own
  expect(chip!.x + chip!.width).toBeLessThanOrEqual(390);
  await expect(page.locator('#midiBtn')).toBeHidden();
});

for (const size of sizes) {
  test(`the send bar covers nothing at ${size.width} px`, async ({ page }) => {
    await page.setViewportSize(size);
    await open(page, { kemper: true });
    await search(page);
    const bar = page.locator('#result .bar');
    await expect(bar).toBeVisible();
    // one row of controls: Send is the main button, Save is an icon button with a name
    await expect(page.locator('#saveBtn')).toHaveAccessibleName('Onthoud voor artiest');
    await expect(page.locator('#saveBtn')).toHaveText('');
    // the last content scrolled to the end is not under the bar
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const b = await bar.boundingBox();
    const foot = await page.locator('#privacy summary').boundingBox();
    if (b && foot) expect(foot.y >= b.y + b.height || foot.y + foot.height <= b.y).toBe(true);
    // a focused control near the end scrolls clear of the bar
    await page.locator('#term').focus();
    const sticky = await page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingBottom);
    expect(parseFloat(sticky)).toBeGreaterThanOrEqual(b!.height);
  });
}

test('the tone analysis shows one Listen button until audio is open', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => new MediaStreamAudioDestinationNode(new AudioContext()).stream;
  });
  await open(page);
  await search(page);
  await page.click('#listenBtn');
  await expect(page.locator('#audBtn')).toHaveText('Luister mee');
  await expect(page.locator('#audTools')).toBeHidden();
  await expect(page.locator('#bandT')).toBeHidden();
  await expect(page.locator('#snapBtn')).toBeHidden();
  await page.click('#audBtn');
  await expect(page.locator('#audTools')).toBeVisible();
  await expect(page.locator('#bandT tr')).not.toHaveCount(0);
});

test('the knob help shows once: gone after a knob change, also after a reload', async ({ page }) => {
  await open(page);
  await search(page);
  await expect(page.locator('#knobHint')).toBeVisible();
  await page.locator('#k_gain').focus();
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#knobHint')).toBeHidden();
  await page.reload();
  await search(page);
  await expect(page.locator('#knobHint')).toBeHidden();
});

test('the knob help can be dismissed, and a broken stored value shows it again', async ({ page }) => {
  await open(page, { storage: { knobHintSeen: 'yes' } });
  await search(page);
  await expect(page.locator('#knobHint')).toBeVisible();
  await page.click('#knobHintOk');
  await expect(page.locator('#knobHint')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('knobHintSeen'))).toBe('true');
});

test('every control reached with the Tab key has the amber focus outline', async ({ page }) => {
  await open(page, { kemper: true });
  await search(page);
  await page.locator('#term').focus();
  const seen = new Set<string>();
  for (let i = 0; i < 170; i++) {
    await page.keyboard.press('Tab');
    const style = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      // a knob is a hidden range input: its drawn dial gets the outline
      // the search box shows it on its frame
      const target = el.matches('input[type=range]') ? (el.closest('.knob')?.querySelector('.dial') as HTMLElement) : (el.closest('.search') as HTMLElement | null) ?? el;
      const o = getComputedStyle(target);
      return { id: el.id || el.tagName, outline: o.outlineStyle, colour: o.outlineColor, shown: s.display !== 'none' };
    });
    if (!style) continue;
    seen.add(style.id);
    expect(style.outline, style.id).toBe('solid');
    expect(style.colour, style.id).toBe('rgb(242, 169, 59)');
  }
  for (const id of ['goBtn', 'devChip', 'linkBtn', 'saveBtn', 'listenBtn']) expect(seen.has(id), id).toBe(true);
});

test('a long send result grows the bar and the scroll padding follows it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { kemper: true });
  await search(page);
  const padding = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom));
  const before = await padding();
  await page.evaluate(() => { document.getElementById('sendStatus')!.textContent = 'Verstuurd. '.repeat(30); });
  await expect.poll(padding).toBeGreaterThan(before + 40);
  const bar = await page.locator('#result .bar').boundingBox();
  expect(await padding()).toBeGreaterThanOrEqual(bar!.height);
});

test('results and errors are announced once, progress is not', async ({ page }) => {
  await open(page);
  await page.fill('#term', '');
  await page.click('#goBtn');
  await expect(page.locator('#announceErr')).toHaveText('Vul een nummer, artiest of Spotify-link in.');
  await expect(page.locator('#aiStatus')).not.toHaveAttribute('role', /.+/);
  await search(page);
  await expect(page.locator('#announceOk')).toContainText('Klaar');
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('nothing animates or transitions', async ({ page }) => {
    await open(page, { kemper: true });
    await search(page);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    const times = await page.evaluate(() => [...document.querySelectorAll('.led, button, input')].map((e) => getComputedStyle(e).transitionDuration));
    expect(new Set(times)).toEqual(new Set(['0s']));
  });
});

test('a Kemper input that appears after Listen is picked without a reload', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.__inputs = [{ deviceId: 'mic', kind: 'audioinput', label: 'Microphone (Realtek Audio)', groupId: '' }];
    navigator.mediaDevices.enumerateDevices = async () => w.__inputs;
    navigator.mediaDevices.getUserMedia = async (c?: MediaStreamConstraints) => {
      const id = ((c?.audio as MediaTrackConstraints)?.deviceId as ConstrainDOMStringParameters)?.exact ?? 'mic';
      const s = new MediaStreamAudioDestinationNode(new AudioContext()).stream;
      const track = s.getAudioTracks()[0];
      const settings = track.getSettings();
      track.getSettings = () => ({ ...settings, deviceId: String(id) });
      return s;
    };
  });
  await open(page);
  await search(page);
  await page.click('#audBtn');
  await expect(text(page, 'audSt')).toContainText('Realtek');
  await expect(text(page, 'audSt')).toContainText('Rig Manager');
  await page.evaluate(() => {
    const w = window as any;
    w.__inputs.push({ deviceId: 'kpa', kind: 'audioinput', label: 'Digital Audio Interface (Profiler)', groupId: '' });
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
  });
  await expect(text(page, 'audSt')).toContainText('Profiler');
  await expect(page.locator('#audSel')).toHaveValue('kpa');
  await expect(page.locator('#audSel option')).toHaveCount(2);
});

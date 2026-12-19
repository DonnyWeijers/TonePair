// Release 1 layout and accessibility: search first on phones, a compact send bar that covers nothing, tone analysis
// behind one "Listen" entry, the knob help shown once, announced results and reduced motion.
import { expect, test } from '@playwright/test';
import { open, search } from './fixtures.ts';

const sizes = [{ width: 390, height: 844 }, { width: 1440, height: 900 }];

test('search comes first on a phone, before the connection and rig cards', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { kemper: true });
  const box = await page.locator('#term').boundingBox();
  expect(box!.y + box!.height).toBeLessThan(844);
  const side = await page.locator('.side').boundingBox();
  expect(side!.y).toBeGreaterThan(box!.y);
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
    expect(parseFloat(sticky)).toBeGreaterThanOrEqual(110);
  });
}

test('the tone analysis shows one Listen entry until audio is open', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => new MediaStreamAudioDestinationNode(new AudioContext()).stream;
  });
  await open(page);
  await search(page);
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

test('every control has the amber focus outline', async ({ page }) => {
  await open(page, { kemper: true });
  await search(page);
  for (const sel of ['#goBtn', '#devSel', '#exact', '#catChips .chip', '#live', '#sendBtn', '#saveBtn', '#audBtn', '#o_gain']) {
    await page.locator(sel).first().focus({ timeout: 2000 }).catch(() => undefined);
  }
  await page.locator('#term').focus();
  await page.keyboard.press('Tab'); // keyboard focus, so :focus-visible applies
  await page.keyboard.press('Tab');
  for (let i = 0; i < 12; i++) {
    const style = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      if (!el || el === document.body || el.matches('input[type=range]')) return null;
      const s = getComputedStyle(el);
      return { outline: s.outlineStyle, width: s.outlineWidth, colour: s.outlineColor, id: el.id || el.tagName };
    });
    if (style) {
      expect(style.outline, style.id).toBe('solid');
      expect(style.colour, style.id).toBe('rgb(242, 169, 59)');
    }
    await page.keyboard.press('Tab');
  }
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

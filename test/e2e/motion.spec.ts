// Motion (#94): display only. Values and what is sent never wait for an animation, and with reduced motion
// everything is at its end state at once.
import { expect, test, type Page } from '@playwright/test';
import { open, search } from './fixtures.ts';

/** Collects the names of the CSS animations that start from now on. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __anims: string[] };
    w.__anims = [];
    document.addEventListener('animationstart', (e) => w.__anims.push((e as AnimationEvent).animationName), true);
  });
const started = (page: Page) => page.evaluate(() => (window as unknown as { __anims: string[] }).__anims);
const running = (page: Page) => page.evaluate(() => document.getAnimations().length);
const pointer = (page: Page, k: string) => page.evaluate((k) => getComputedStyle(document.querySelector(`.dial[data-k="${k}"] .ptr`)!).transform, k);

test('the motion tokens are 150, 240, 420 and 600 ms', async ({ page }) => {
  await open(page);
  const tokens = await page.evaluate(() => ['fast', 'base', 'slow', 'dial'].map((n) => getComputedStyle(document.documentElement).getPropertyValue('--t-' + n).trim()));
  expect(tokens).toEqual(['150ms', '240ms', '420ms', '600ms']);
});

test('the easing tokens match docs/ui-architecture.md section 7', async ({ page }) => {
  await open(page);
  const eases = await page.evaluate(() => ['ease', 'ease-in', 'ease-knob'].map((n) => getComputedStyle(document.documentElement).getPropertyValue('--' + n).replace(/\s/g, '')));
  expect(eases).toEqual(['cubic-bezier(.2,0,0,1)', 'cubic-bezier(.22,1,.36,1)', 'cubic-bezier(.34,1.56,.64,1)']);
});

test('a song header, the knobs and the chain lights animate in', async ({ page }) => {
  await open(page, { kemper: true });
  await watch(page);
  await search(page);
  await expect.poll(() => started(page)).toEqual(expect.arrayContaining(['cover-in', 'head-in', 'dial-ptr', 'dial-arc']));
  // the lights of the strip come up when the fine-tune section opens
  await page.locator('#fineTune > summary').click();
  await expect.poll(() => started(page)).toContain('chain-on');
});

test('a knob turns while the dials settle: its value is set at once and its own animation ends', async ({ page }) => {
  await open(page, { kemper: true });
  await search(page);
  const gain = page.locator('#k_gain');
  await gain.focus();
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#o_gain')).toHaveText('1.5');
  await expect(gain).toHaveValue('1.5');
  expect(await page.evaluate(() => document.querySelector('.dial[data-k="gain"] .ptr')!.getAnimations().length)).toBe(0);
});

test('a verified send pulses to the device chip', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, { fx100: {} });
  await page.selectOption('#devSel', 'fx100');
  await search(page);
  await page.click('#fxBtn');
  await expect(page.locator('#chipTarget')).toHaveText('Live: Mock Tone', { timeout: 30_000 });
  await watch(page);
  await page.click('#sendBtn');
  await expect(page.locator('#sendStatus')).toContainText('staan op de FX100', { timeout: 30_000 });
  await expect.poll(() => started(page)).toEqual(expect.arrayContaining(['pulse-go', 'chip-land']));
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('nothing runs and the values and states are right at once', async ({ page }) => {
    await open(page, { fx100: {} });
    await page.selectOption('#devSel', 'fx100');
    await watch(page);
    await search(page);
    expect(await running(page)).toBe(0);
    expect(await started(page)).toEqual([]);
    // the pointer of the knob is already at its value (1.4 of 10: -135 + 27 * 1.4 = -97.2 degrees)
    const m = (await pointer(page, 'gain')).match(/matrix\(([^)]+)\)/)![1].split(',').map(Number);
    expect(Math.round((Math.atan2(m[1], m[0]) * 180) / Math.PI)).toBe(-97);
    await expect(page.locator('#o_gain')).toHaveText('1.4');
    await page.locator('#k_gain').focus();
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('#o_gain')).toHaveText('1.5');
    // the value sheet is open and closed at once
    await page.click('#o_gain');
    await expect(page.locator('#editValue')).toBeVisible();
    await page.click('#cancelValue');
    await expect(page.locator('#editValue')).toBeHidden({ timeout: 100 });
    // a verified send: the chip is green and nothing moves
    await page.click('#fxBtn');
    await expect(page.locator('#chipTarget')).toHaveText('Live: Mock Tone', { timeout: 30_000 });
    await page.click('#sendBtn');
    await expect(page.locator('#sendStatus')).toContainText('staan op de FX100', { timeout: 30_000 });
    await expect(page.locator('#chipLed')).toHaveClass(/ok/);
    expect(await running(page)).toBe(0);
    expect(await started(page)).toEqual([]);
  });
});

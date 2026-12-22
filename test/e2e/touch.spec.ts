// Knobs under a finger (#29, #38): a swipe that starts anywhere on a knob scrolls the page; only after the finger was
// held still on it does a slide or a turn along the rim turn the knob. Chromium with a phone's touch screen and real touch input (CDP), so
// the browser itself decides whether to scroll. WebKit in Playwright has no touch drags; the iPhone check is in #18.
import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';
import { open, search } from './fixtures.ts';

const { defaultBrowserType: _, ...phone } = devices['Pixel 7'];
test.use(phone);

/** `quick`: the first moves that follow at once: sent together, without waiting for the page to answer each one. */
async function finger(cdp: CDPSession, points: [number, number][], holdMs = 0, quick = 0): Promise<void> {
  const at = ([x, y]: [number, number]) => [{ x, y, id: 1 }];
  const start = [cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(points[0]) })];
  for (const p of points.slice(1, quick + 1)) start.push(cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(p) }));
  await Promise.all(start);
  if (holdMs) await new Promise((r) => setTimeout(r, holdMs));
  for (const p of points.slice(quick + 1)) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(p) });
    await new Promise((r) => setTimeout(r, 16));
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** A knob in the middle of the screen: its centre, radius and value. */
async function knob(page: Page) {
  const dial = page.locator('.dial').nth(1);
  await dial.evaluate((d) => d.scrollIntoView({ block: 'center' }));
  const box = (await dial.boundingBox())!;
  const id = 'k_' + (await dial.getAttribute('data-k'));
  return {
    cx: box.x + box.width / 2, cy: box.y + box.height / 2, r: box.width / 2,
    value: () => page.locator('#' + id).inputValue().then(Number),
  };
}

const line = (x0: number, y0: number, x1: number, y1: number, n = 12): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);

test.beforeEach(async ({ page }) => {
  await open(page);
  await search(page);
});

test('a swipe up or down that starts anywhere on a knob scrolls the page and leaves the knob alone', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  // the centre, and the sides where a vertical move runs along the rim (the review found those turned the knob)
  for (const [side, dy] of [[0, -200], [0, 160], [0.5, -160], [-0.5, 160], [0.7, -160], [-0.7, 160]]) {
    const k = await knob(page);
    const before = await k.value();
    const y = await page.evaluate(() => scrollY);
    const x = k.cx + side * k.r;
    await finger(cdp, line(x, k.cy, x + 3, k.cy + dy));
    await expect.poll(() => page.evaluate(() => scrollY), `side ${side}`).not.toBe(y);
    expect(Math.sign((await page.evaluate(() => scrollY)) - y)).toBe(-Math.sign(dy));
    expect(await k.value(), `side ${side}`).toBe(before);
  }
});

test('a swipe that starts slowly, a pixel at a time, still scrolls the page', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  const k = await knob(page);
  const before = await k.value();
  const y = await page.evaluate(() => scrollY);
  const start: [number, number][] = [[k.cx, k.cy], [k.cx, k.cy - 1], [k.cx, k.cy - 2], [k.cx, k.cy - 3], [k.cx, k.cy - 6]];
  // Slow in distance, not in time: a start that takes longer than the knob's hold (300 ms) is a hold and turns the
  // knob, which a busy CI runner reached now and then, also when it only had to answer each pixel.
  await finger(cdp, [...start, ...line(k.cx, k.cy - 6, k.cx, k.cy - 200).slice(1)], 0, start.length - 1);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y);
  expect(await k.value()).toBe(before);
});

test('holding a finger still on a knob first, then sliding up, turns it and keeps the page still', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  const k = await knob(page);
  const before = await k.value();
  const y = await page.evaluate(() => scrollY);
  await finger(cdp, line(k.cx, k.cy, k.cx, k.cy - 30), 450);
  expect(await k.value()).toBeGreaterThan(before);
  expect(await page.evaluate(() => scrollY)).toBe(y);
});

test('after holding still, a turn along the rim turns the knob, also on its side where the rim runs up and down', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  const k = await knob(page);
  const y = await page.evaluate(() => scrollY);
  // on the right side of the rim, a downward move is clockwise: more
  const before = await k.value();
  await finger(cdp, line(k.cx + k.r * 0.8, k.cy - 4, k.cx + k.r * 0.8, k.cy + 10, 7), 450);
  expect(await k.value()).toBeGreaterThan(before);
  // over the top, right to left is anticlockwise: less
  const mid = await k.value();
  await finger(cdp, line(k.cx + 10, k.cy - k.r * 0.8, k.cx - 10, k.cy - k.r * 0.8, 10), 450);
  expect(await k.value()).toBeLessThan(mid);
  expect(await page.evaluate(() => scrollY)).toBe(y);
});

test('a double tap on a knob still resets it', async ({ page }) => {
  const k = await knob(page);
  const cdp = await page.context().newCDPSession(page);
  const start = await k.value();
  await finger(cdp, line(k.cx, k.cy, k.cx, k.cy - 30), 450);
  expect(await k.value()).not.toBe(start);
  await page.touchscreen.tap(k.cx, k.cy);
  await page.touchscreen.tap(k.cx, k.cy);
  await expect.poll(() => k.value()).toBe(start);
});

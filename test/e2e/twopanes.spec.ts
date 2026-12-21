// Release 3, the song header and two panes: search and songs left, the tone right, from 900 px.
import { expect, test, type Page } from '@playwright/test';
import { open } from './fixtures.ts';

const TRACKS = [
  { trackName: 'Sultans of Swing', artistName: 'Dire Straits', primaryGenreName: 'Rock', artworkUrl100: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg' },
  { trackName: 'Sultans of Swing (Live)', artistName: 'Dire Straits', primaryGenreName: 'Rock' },
];

const find = async (page: Page, art = false) => {
  if (art) {
    await page.route('https://itunes.apple.com/search**', (r) => {
      const cb = new URL(r.request().url()).searchParams.get('callback');
      return r.fulfill({ contentType: 'text/javascript', body: `${cb}(${JSON.stringify({ results: TRACKS })})` });
    });
    await page.route('https://is1-ssl.mzstatic.com/**', (r) =>
      r.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#d03030"/></svg>' }));
  }
  await page.fill('#term', 'Sultans of Swing Dire Straits');
  await page.click('#goBtn');
};
const box = async (page: Page, sel: string) => (await page.locator(sel).boundingBox())!;
const tint = (page: Page) => page.locator('#songhead').evaluate((e) => getComputedStyle(e).getPropertyValue('--tint').trim());

for (const [width, height] of [[1180, 820], [1440, 900]]) {
  test(`two panes at ${width}x${height}: search left, the tone right, the list stays when a song is picked`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, { kemper: true });
    // before a song: the empty state fills the right pane
    const hero = await box(page, '.hero');
    expect((await box(page, '#emptyState')).x).toBeGreaterThan(hero.x + hero.width);
    await find(page);
    await expect(page.locator('#cands button')).toHaveCount(2);
    await page.locator('#cands button').nth(1).click();
    await expect(page.locator('#result')).toBeVisible();
    await expect(page.locator('#song')).toHaveText('Sultans of Swing (Live) – Dire Straits');
    // both panes are on screen next to each other, and the list is still there
    await expect(page.locator('#cands button')).toHaveCount(2);
    await expect(page.locator('#cands button').nth(1)).toHaveAttribute('aria-current', 'true');
    const list = await box(page, '#cands');
    const res = await box(page, '#result');
    expect(res.x).toBeGreaterThan(list.x + list.width);
    expect(list.y).toBeLessThan(height);
    expect(res.y).toBeLessThan(height);
    // picking the other song updates the right pane
    await page.locator('#cands button').first().click();
    await expect(page.locator('#song')).toHaveText('Sultans of Swing – Dire Straits');
    await expect(page.locator('#cands button').first()).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('#cands button').nth(1)).not.toHaveAttribute('aria-current', 'true');
    await expect(page.locator('#cands button')).toHaveCount(2);
    // a second tap on the song that is on screen keeps the player's changes
    await page.locator('#k_gain').focus();
    await page.keyboard.press('ArrowUp');
    await page.locator('#cands button').first().click();
    await expect(page.locator('#o_gain')).toHaveText('1.5');
    // the tone match meter opens over the tone, in the right pane
    await page.click('#checkBtn');
    const pane = await box(page, '#result');
    const meter = await box(page, '#matchView');
    expect(Math.abs(meter.x - pane.x)).toBeLessThan(12);
    expect(Math.abs(meter.width - pane.width)).toBeLessThan(12);
    await page.click('#mvBack');
    await expect(page.locator('#matchView')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test('one column below 900 px: the tone under the search, the list gone after a pick', async ({ page }) => {
  await page.setViewportSize({ width: 899, height: 820 });
  await open(page, { kemper: true });
  await find(page);
  await page.locator('#cands button').first().click();
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#cands button')).toHaveCount(0);
  const hero = await box(page, '.hero');
  expect((await box(page, '#result')).y).toBeGreaterThan(hero.y + hero.height);
  expect((await box(page, '#result')).x).toBeLessThan(hero.x + 4);
});

test('one column: the DOM (tab and screen-reader) order is the order on screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { kemper: true });
  await find(page);
  await page.locator('#cands button').first().click();
  await expect(page.locator('#result')).toBeVisible();
  const sels = ['.hero', '#result', '.side'];
  const ys = [];
  for (const sel of sels) ys.push((await box(page, sel)).y);
  expect(ys).toEqual([...ys].sort((a, b) => a - b));
  const dom = await page.evaluate((s) => s.map((q) => document.querySelector(q)!).map((e, i, a) => (i && a[i - 1].compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : 0)), sels);
  expect(dom).toEqual([0, 1, 1]);
});

test('phone: the cover stays small and the connection comes after the tone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { kemper: true });
  await find(page);
  await page.locator('#cands button').first().click();
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#art')).toHaveCSS('width', '48px');
  await expect(page.locator('.tonetype')).toBeHidden(); // the tone type below says it already
  expect((await box(page, '.side')).y).toBeGreaterThan((await box(page, '#result')).y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('header: title, artist and tone type; amber without artwork', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, { kemper: true });
  await find(page);
  await page.locator('#cands button').first().click();
  await expect(page.locator('#songTitle')).toHaveText('Sultans of Swing');
  await expect(page.locator('#songArtist')).toHaveText('Dire Straits');
  await expect(page.locator('#toneType')).toHaveText('Clean');
  await page.selectOption('#cat', 'crunch');
  await expect(page.locator('#toneType')).toHaveText('Crunch');
  expect(await tint(page)).toBe('#f2a93b');
  expect((await box(page, '#art')).width).toBeGreaterThan(78);
});

test('header: the glow takes the colour of the cover', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, { kemper: true });
  await find(page, true);
  await page.locator('#cands button').first().click();
  await expect.poll(() => tint(page)).toMatch(/^rgb\(/);
  const [r, g, b] = (await tint(page)).match(/\d+/g)!.map(Number);
  expect(r).toBeGreaterThan(g * 2);
  expect(r).toBeGreaterThan(b * 2);
  // a song without artwork goes back to amber
  await page.locator('#cands button').nth(1).click();
  await expect.poll(() => tint(page)).toBe('#f2a93b');
});

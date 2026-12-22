// Home (#90): recent songs, example songs, a second line on the result rows, and the first run.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { open, search } from './fixtures.ts';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const recent = [
  { track: { trackName: 'Sultans of Swing', artistName: 'Dire Straits', primaryGenreName: 'Rock', artworkUrl100: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg', trackViewUrl: 'https://music.apple.com/nl/song/1' }, tags: 'rock' },
  { track: { trackName: 'Back in Black', artistName: 'AC/DC', primaryGenreName: 'Rock' }, tags: 'hard rock' },
];

test('a recent song opens in one tap, without a cover, which only the song card has, next to the Apple badge; clear-all empties the list', async ({ page }) => {
  await page.route('https://is1-ssl.mzstatic.com/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  const errors = await open(page, { storage: { recentTracks: recent } });
  const rows = page.locator('#recent .recent');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Dire Straits');
  await expect(rows.first()).toContainText('Clean');
  await expect(page.locator('#recent img')).toHaveCount(0); // Apple's terms: a cover only next to its badge
  await rows.first().locator('button').click();
  await expect(page.locator('#art a[href="https://music.apple.com/nl/song/1"] img')).toBeVisible();
  const badge = page.locator('#storeBadge a[href="https://music.apple.com/nl/song/1"] img');
  expect((await badge.boundingBox())!.height).toBeGreaterThanOrEqual(30); // Apple's smallest size
  await page.evaluate(() => (document.querySelector('#backBtn') as HTMLElement).offsetParent && (document.querySelector('#backBtn') as HTMLElement).click());
  await rows.nth(1).locator('button').click();
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#song')).toContainText('Back in Black');
  await page.locator('#clearHistory').click();
  await expect(page.locator('#history')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('recentTracks'))).toBe('[]');
  expect(errors).toEqual([]);
});

test('offline: recent songs still open, without artwork', async ({ page }) => {
  await page.route('https://is1-ssl.mzstatic.com/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await open(page, { storage: { recentTracks: recent } });
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.locator('#recent .recent img')).toHaveCount(0);
  await page.locator('#recent .recent button').first().click();
  await expect(page.locator('#song')).toContainText('Sultans of Swing');
});

test('an example chip opens a result in one tap, also offline', async ({ page }) => {
  await open(page);
  const chips = page.locator('#examples button');
  expect(await chips.count()).toBeGreaterThanOrEqual(4);
  await page.context().setOffline(true);
  await page.locator('#examples button', { hasText: 'Back in Black' }).click();
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#song')).toContainText('Back in Black');
  await expect(page.locator('#cat')).toHaveValue('crunch');
  await expect(page.locator('#recent .recent')).toHaveCount(1);
});

test('result rows have a second line with the artist and the tone type', async ({ page }) => {
  await open(page);
  await page.fill('#term', 'Sultans of Swing Dire Straits');
  await page.click('#goBtn');
  const row = page.locator('#cands button').first();
  await expect(row).toContainText('Sultans of Swing');
  await expect(row.locator('small')).toHaveText('Dire Straits · Clean');
});

test('first run: a fresh profile gets the two questions, one at a time, and the choices apply', async ({ page }) => {
  const errors = await open(page, { fresh: true });
  await expect(page.locator('#firstRun')).toBeVisible();
  await expect(page.locator('#term')).toBeHidden();
  await expect(page.locator('#firstStep')).toHaveText('Stap 1 van 2');
  await expect(page.locator('#firstRun input[name=firstDevice]')).toHaveCount(4);
  await page.locator('#firstRun label', { hasText: 'elke versterker' }).click();
  await page.locator('#firstGo').click();
  await expect(page.locator('#firstT')).toHaveText('Welke gitaar speel je?');
  await expect(page.locator('#firstT')).toBeFocused();
  // a reload halfway asks both again
  await page.reload();
  await expect(page.locator('#firstStep')).toHaveText('Stap 1 van 2');
  // the app's connection screen chooses through the device selector: the cards follow
  await page.evaluate(() => {
    const sel = document.getElementById('devSel') as HTMLSelectElement;
    sel.value = 'manual';
    sel.dispatchEvent(new Event('change'));
  });
  await expect(page.locator('#firstRun input[value=manual]')).toBeChecked();
  await page.locator('#firstGo').click();
  await page.locator('#firstRun label', { hasText: 'Single coils (vintage)' }).click();
  await page.locator('#firstGo').click();
  await expect(page.locator('#firstRun')).toBeHidden();
  await expect(page.locator('#term')).toBeFocused();
  await expect(page.locator('#devSel')).toHaveValue('manual');
  await expect(page.locator('#gtr')).toHaveValue('sc');
  await page.reload();
  await expect(page.locator('#firstRun')).toBeHidden();
  await expect(page.locator('#gtr')).toHaveValue('sc');
  await expect(page.locator('#devSel')).toHaveValue('manual');
  expect(errors).toEqual([]);
});

test('first run: skipping changes nothing and is remembered', async ({ page }) => {
  await open(page, { fresh: true });
  await page.locator('#firstSkip').click();
  await expect(page.locator('#firstRun')).toBeHidden();
  await expect(page.locator('#gtr')).toHaveValue('hb');
  expect(await page.evaluate(() => localStorage.getItem('device'))).toBeNull();
  await page.reload();
  await expect(page.locator('#firstRun')).toBeHidden();
});

for (const storage of [{ device: 'fx100' }, { gtr: 'sc' }, { artists: {} }, { recentTracks: recent }]) {
  test('a returning profile goes to home: ' + Object.keys(storage)[0], async ({ page }) => {
    await open(page, { fresh: true, storage });
    await expect(page.locator('#term')).toBeVisible();
    await expect(page.locator('#firstRun')).toBeHidden();
  });
}

test('the search still works from home', async ({ page }) => {
  await open(page);
  await search(page);
  await expect(page.locator('#recent .recent')).toHaveCount(1);
});

test('phone: a song replaces home, Back returns to the songs, and the open song keeps its changes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, { storage: { recentTracks: recent } });
  await page.locator('#recent .recent button').nth(1).click();
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('.hero')).toBeHidden();
  await expect(page.locator('#song')).toBeFocused();
  // a sheet over the tone closes with Back and leaves the tone
  await page.click('#gtrAdd');
  await page.goBack();
  await expect(page.locator('#sheet-guitar')).toBeHidden();
  await expect(page.locator('#result')).toBeVisible();
  await page.locator('#k_gain').focus();
  await page.keyboard.press('ArrowUp');
  const gain = await page.locator('#o_gain').textContent();
  await page.goBack();
  await expect(page.locator('#term')).toBeVisible();
  await expect(page.locator('#result')).toBeHidden();
  await page.locator('#recent .recent button').first().click(); // the open song: newest first
  await expect(page.locator('#o_gain')).toHaveText(gain!);
  // the same song as an example goes back to it too
  await page.goBack();
  await page.locator('#examples button', { hasText: 'Back in Black' }).click();
  await expect(page.locator('#o_gain')).toHaveText(gain!);
  // Back closes the tone match meter and stays on the tone
  await page.click('#checkBtn');
  await expect(page.locator('#matchView')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#matchView')).toBeHidden();
  await expect(page.locator('#result')).toBeVisible();
  // and so does the dialog for an exact knob value
  await page.click('#o_gain');
  await expect(page.locator('#editValue')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#editValue')).toBeHidden();
  await expect(page.locator('#result')).toBeVisible();
  // a sheet entry left ahead by Back does not confuse the button
  await page.click('#gtrAdd');
  await page.goBack();
  await page.goForward();
  await page.click('#backBtn');
  await expect(page.locator('#term')).toBeVisible();
  await page.goForward();
  await expect(page.locator('#result')).toBeVisible();
  // a reload starts at home
  await page.reload();
  await expect(page.locator('#term')).toBeVisible();
  await expect(page.locator('#result')).toBeHidden();
  expect(errors).toEqual([]);
});

test('phone: Back during a send stays on the tone, with the progress and the result', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { kemper: true });
  await page.click('#midiBtn');
  await search(page);
  await page.selectOption('#rigSel', 'current');
  await page.evaluate(() => {
    document.getElementById('sendBtn')!.click();
    history.back();
  });
  await expect(page.locator('#sendStatus')).toContainText('bevestigd');
  await expect(page.locator('#sentChip')).toBeVisible(); // the result of a verified send
  // the entry is back too: now Back leads to the songs
  await page.goBack();
  await expect(page.locator('#term')).toBeVisible();
  await expect(page.locator('#result')).toBeHidden();
});

test('from phone to wide and back: both panes show, and Back still leads to the songs', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await open(page);
  await search(page);
  await expect(page.locator('.hero')).toBeVisible();
  await expect(page.locator('#backBtn')).toBeHidden();
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(page.locator('.hero')).toBeHidden();
  await page.click('#backBtn');
  await expect(page.locator('#term')).toBeVisible();
  await expect(page.locator('#result')).toBeHidden();
});

test('examples make room for the search results', async ({ page }) => {
  await open(page);
  await expect(page.locator('#examples')).toBeVisible();
  await page.fill('#term', 'Sultans of Swing Dire Straits');
  await page.click('#goBtn');
  await expect(page.locator('#cands button')).toHaveCount(2);
  await expect(page.locator('#examples')).toBeHidden();
});

for (const width of [390, 1180]) {
  test(`accessibility at ${width} px: the first run and home`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route('https://is1-ssl.mzstatic.com/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
    const axe = async () => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map((v) => v.id + ': ' + v.nodes.map((n) => n.target.join(' ')).join(' | '));
    await open(page, { fresh: true });
    expect(await axe()).toEqual([]);
    await page.click('#firstGo');
    expect(await axe()).toEqual([]);
    await page.evaluate((r) => localStorage.setItem('recentTracks', JSON.stringify(r)), recent);
    await page.reload();
    await expect(page.locator('#recent .recent')).toHaveCount(2);
    expect(await axe()).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

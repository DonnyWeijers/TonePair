// Home (#90): recent songs with artwork, example songs, a second line on the result rows, and the first run.
import { expect, test } from '@playwright/test';
import { open, search } from './fixtures.ts';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const recent = [
  { track: { trackName: 'Sultans of Swing', artistName: 'Dire Straits', primaryGenreName: 'Rock', artworkUrl100: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg', trackViewUrl: 'https://music.apple.com/nl/song/1' }, tags: 'rock' },
  { track: { trackName: 'Back in Black', artistName: 'AC/DC', primaryGenreName: 'Rock' }, tags: 'hard rock' },
];

test('a recent song opens in one tap, with its cover linked to the store; clear-all empties the list', async ({ page }) => {
  await page.route('https://is1-ssl.mzstatic.com/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  const errors = await open(page, { storage: { recentTracks: recent } });
  const rows = page.locator('#recent .recent');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Dire Straits');
  await expect(rows.first()).toContainText('Clean');
  await expect(rows.first().locator('a[href="https://music.apple.com/nl/song/1"] img')).toHaveCount(1);
  await expect(rows.nth(1).locator('img')).toHaveCount(0); // no artwork known: no link either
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

test('first run: a fresh profile gets the two questions and the choices apply', async ({ page }) => {
  const errors = await open(page, { fresh: true });
  await expect(page.locator('#firstRun')).toBeVisible();
  await expect(page.locator('#term')).toBeHidden();
  await expect(page.locator('#firstRun input[name=firstDevice]')).toHaveCount(3);
  await page.locator('#firstRun label', { hasText: 'Single coils (vintage)' }).click();
  await page.locator('#firstRun label', { hasText: 'elke versterker' }).click();
  await page.locator('#firstGo').click();
  await expect(page.locator('#firstRun')).toBeHidden();
  await expect(page.locator('#term')).toBeVisible();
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

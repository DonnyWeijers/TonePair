// "Hear which song is playing" (#49) in the iOS app: the app's song recognition (SongListener.swift) is faked here, one
// answer per attempt.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { open } from './fixtures.ts';

const SULTANS = {
  title: 'Sultans of Swing', artist: 'Dire Straits', genre: 'Rock',
  page: 'https://music.apple.com/nl/album/1?i=2', artwork: 'https://is1-ssl.mzstatic.com/image/thumb/a/800x800bb.jpg',
};

/** `hears` false: an iPhone on iOS 16. */
async function openApp(page: Page, hears = true): Promise<string[]> {
  await page.addInitScript((hears) => {
    const w = window as any;
    w.__ops = [];
    w.webkit = {
      messageHandlers: {
        tmApp: {
          postMessage(msg: { op: string }) {
            if (msg.op === 'connection') return Promise.resolve(true);
            w.__ops.push(msg.op);
            if (msg.op === 'hear') return new Promise((resolve) => { w.__answer = resolve });
            if (msg.op === 'stopHearing') w.__answer?.({ why: 'cancelled' }); // like SongListener: every attempt gets its answer
            return Promise.resolve(true);
          },
        },
      },
    };
    w.ToneMatchApp = Object.freeze({ platform: 'ios', version: 'test', hears });
  }, hears);
  await page.route('https://is1-ssl.mzstatic.com/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>' }));
  return open(page);
}
const answer = (page: Page, a: unknown) => page.evaluate((x) => (window as any).__answer(x), a);
const ops = (page: Page): Promise<string[]> => page.evaluate(() => (window as any).__ops);

for (const size of [{ width: 390, height: 780 }, { width: 1180, height: 820 }]) {
  test(`iOS app, ${size.width} px: a song that was heard gets its tone, like a search result`, async ({ page }) => {
    await page.setViewportSize(size);
    const errors = await openApp(page);
    const sheet = page.locator('#sheet-hear');
    await page.getByRole('button', { name: 'Hoor welk nummer speelt' }).click();
    await expect(sheet.getByRole('heading')).toHaveText('Luistert…');
    await expect(sheet.getByRole('button')).toHaveText(['Annuleren']);
    await answer(page, { song: SULTANS });
    await expect(sheet.getByRole('heading')).toHaveText('Dit speelt er');
    await expect(sheet.locator('#hearSong')).toContainText('Sultans of SwingDire Straits');
    await expect(sheet.locator('#hearType')).toHaveText('Clean');
    await expect(sheet.locator('#hearArt a')).toHaveAttribute('href', SULTANS.page); // a cover links to the store and has the badge
    await expect(sheet.locator('.badge')).toHaveAttribute('href', SULTANS.page);
    await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
    expect((await new AxeBuilder({ page }).include('#sheet-hear').analyze()).violations.map((v) => v.id)).toEqual([]);

    // another song after all
    await sheet.getByRole('button', { name: 'Niet dit nummer, luister opnieuw' }).click();
    await expect(sheet.getByRole('heading')).toHaveText('Luistert…');
    await expect(sheet.locator('#hearClose')).toBeFocused();
    await answer(page, { song: SULTANS });
    await sheet.getByRole('button', { name: 'Pak deze toon' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.locator('#songTitle')).toHaveText('Sultans of Swing');
    await expect(page.locator('#songArtist')).toHaveText('Dire Straits');
    await expect(page.locator('#recent')).toContainText('Sultans of Swing');
    expect(await ops(page)).toEqual(['hear', 'hear', 'stopHearing']); // nothing was sent or searched
    if (size.width < 900) {
      await page.goBack();
      await expect(page.locator('#homeT')).toBeVisible();
      await expect(sheet).toBeHidden();
    }
    expect(errors).toEqual([]);
  });
}

test('iOS app: closing the sheet turns the microphone off, and a late answer changes nothing', async ({ page }) => {
  const errors = await openApp(page);
  const sheet = page.locator('#sheet-hear');
  for (const close of [() => page.click('#hearClose'), () => page.keyboard.press('Escape'), () => page.goBack()]) {
    await page.click('#hearBtn');
    await expect(page.locator('#hearOn')).toBeVisible();
    await close();
    await expect(sheet).toBeHidden();
    await expect.poll(async () => (await ops(page)).at(-1)).toBe('stopHearing');
  }
  await answer(page, { song: SULTANS });
  await expect(sheet).toBeHidden();
  await expect(page.locator('#result')).toBeHidden();
  expect(errors).toEqual([]);
});

test('iOS app: nothing heard, no microphone, no connection and no answer each say so, with typing as the way out', async ({ page, context }) => {
  const errors = await openApp(page);
  const sheet = page.locator('#sheet-hear');
  const again = sheet.getByRole('button', { name: 'Luister opnieuw' });
  await page.click('#hearBtn');
  await answer(page, { why: 'none' });
  await expect(sheet.getByRole('heading')).toHaveText('Geen nummer gehoord');
  await expect(again).toBeFocused();
  await again.click();
  await answer(page, { why: 'failed', detail: 'com.apple.ShazamKit 202' });
  await expect(sheet.getByRole('heading')).toHaveText('Herkennen lukt nu niet');
  await sheet.locator('summary').click();
  await expect(sheet.locator('#hearDetail')).toHaveText('com.apple.ShazamKit 202');
  await again.click();
  await answer(page, { why: 'blocked' });
  await expect(sheet.locator('#hearSteps')).toContainText('Zet Microfoon aan');
  await sheet.getByRole('button', { name: 'Open Instellingen' }).click();
  expect((await ops(page)).at(-1)).toBe('openSettings');
  await sheet.getByRole('button', { name: 'Typ de titel' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('#term')).toBeFocused();
  // offline is known before the microphone goes on
  const before = (await ops(page)).filter((x) => x === 'hear').length;
  await context.setOffline(true);
  await page.click('#hearBtn');
  await expect(sheet.getByRole('heading')).toHaveText('Je bent offline');
  expect((await ops(page)).filter((x) => x === 'hear').length).toBe(before);
  expect(errors).toEqual([]);
});

test('the button is only there in an app that can hear: not on iOS 16', async ({ page }) => {
  await openApp(page, false);
  await expect(page.locator('#hearBtn')).toBeHidden();
});

test('the button is not on the website', async ({ page }) => {
  await open(page);
  await expect(page.locator('#hearBtn')).toBeHidden();
});

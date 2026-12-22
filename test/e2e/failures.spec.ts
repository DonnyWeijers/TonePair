// The failure cards (#88, src/ui/fail.ts): search, offline, a blocked microphone and a browser that cannot send. Each
// says what happened and what still works, has one main button, and can be left another way.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { open, search, text } from './fixtures.ts';

const button = (page: Page, card: string, name: string) => page.locator(card).getByRole('button', { name, exact: true });
const main = (page: Page, card: string) => page.locator(`${card} .failacts button:not(.alt)`);

async function axe(page: Page, card: string) {
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
  const { violations } = await new AxeBuilder({ page }).include(card).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
}

/** The input is refused with this error, until the page sets __allow. */
const refuse = (page: Page, name: string) =>
  page.addInitScript((name) => {
    navigator.mediaDevices.getUserMedia = async () => {
      if (!(window as any).__allow) throw new DOMException('Permission denied', name);
      return new MediaStreamAudioDestinationNode(new AudioContext()).stream;
    };
  }, name);

test('no results: did you mean, tips, and a tone type of your own', async ({ page }) => {
  const errors = await open(page, { tracks: [] });
  let query = '';
  await page.route('https://musicbrainz.org/ws/2/recording/**', (r) => {
    query = new URL(r.request().url()).searchParams.get('query')!;
    const hit = { title: 'Sultans of Swing', 'artist-credit': [{ name: 'Dire Straits' }] };
    return r.fulfill({ json: { recordings: [hit, hit] } });
  });
  await page.fill('#term', 'sultans of swingg');
  await page.click('#goBtn');
  await expect(text(page, 'searchFail')).toContainText('Geen nummers gevonden');
  await expect(page.locator('#announceErr')).toContainText('Niets gevonden voor "sultans of swingg"');
  await expect(main(page, '#searchFail')).toHaveText('Kies zelf een toontype');
  await expect(text(page, 'aiStatus')).toHaveText('Bedoel je…');
  await expect(page.locator('#cands button')).toHaveCount(1); // the same song once
  expect(query).toContain('(recording:swingg~ OR artist:swingg~)');
  await axe(page, '#searchFail');
  await page.locator('#cands button').click();
  await expect(text(page, 'songTitle')).toHaveText('Sultans of Swing');
  await expect(page.locator('#searchFail')).toBeHidden();

  // the main button: the card for what was typed, with the tone type ready to choose
  await page.fill('#term', 'sultans of swingg');
  await page.click('#goBtn');
  await main(page, '#searchFail').click();
  await expect(text(page, 'songTitle')).toHaveText('sultans of swingg');
  await expect(page.locator('#songArtist')).toBeHidden();
  await expect(page.locator('#cat')).toBeFocused();
  await expect(page.locator('#searchFail')).toBeHidden();
  await page.waitForTimeout(1500); // the suggestions of that search come too late
  await expect(page.locator('#cands button')).toHaveCount(0);
  await expect(page.locator('#recent li')).toHaveCount(1); // not a song to list
  expect(errors).toEqual([]);
});

test('offline: recent songs still open, Try again searches once there is internet', async ({ page, context }) => {
  const errors = await open(page, { storage: { recentTracks: [{ track: { trackName: 'Little Wing', artistName: 'Jimi Hendrix', primaryGenreName: 'Rock' }, tags: '' }] } });
  await context.setOffline(true);
  await page.fill('#term', 'purple rain');
  await page.click('#goBtn');
  await expect(text(page, 'searchFail')).toContainText('Je bent offline');
  await axe(page, '#searchFail');
  await page.locator('#recent button').click();
  await expect(text(page, 'songTitle')).toHaveText('Little Wing');
  await expect(page.locator('#searchFail')).toBeHidden();

  await page.fill('#term', 'purple rain');
  await page.click('#goBtn');
  await main(page, '#searchFail').focus();
  await page.keyboard.press('Enter'); // still offline: the card stays, and so does the focus
  await expect(main(page, '#searchFail')).toBeFocused();
  await context.setOffline(false);
  await page.keyboard.press('Enter');
  await expect(page.locator('#searchFail')).toBeHidden();
  await expect(page.locator('#cands button').first()).toBeFocused();
  expect(errors).toEqual([]);
});

test('offline with a known artist typed: a tone type of your own starts from that artist', async ({ page, context }) => {
  await open(page);
  await context.setOffline(true);
  await page.fill('#term', 'Metallica');
  await page.click('#goBtn');
  await button(page, '#searchFail', 'Kies zelf een toontype').click();
  await expect(text(page, 'desc')).toContainText('Artiest-voorstel');
  await expect(text(page, 'songTitle')).toHaveText('Metallica');
});

test('search services out of reach: said as that, not as "no results"', async ({ page }) => {
  await open(page);
  await page.route('https://itunes.apple.com/search**', (r) => r.abort());
  await page.route('https://musicbrainz.org/ws/2/recording/**', (r) => r.abort());
  await page.fill('#term', 'purple rain');
  await page.click('#goBtn');
  await expect(text(page, 'searchFail')).toContainText('Zoeken lukt nu niet');
  await expect(main(page, '#searchFail')).toHaveText('Opnieuw proberen');
  await expect(button(page, '#searchFail', 'Kies zelf een toontype')).toBeVisible();
});

test('microphone blocked: the tone match says how to allow it, and can be skipped', async ({ page }) => {
  await refuse(page, 'NotAllowedError');
  const errors = await open(page);
  await search(page);
  await page.click('#checkBtn');
  await expect(text(page, 'mvFail')).toContainText('ToneMatch hoort je gitaar niet');
  await expect(page.locator('#mvFail ol li')).toHaveCount(3);
  await expect(main(page, '#mvFail')).toBeFocused();
  await expect(page.locator('#mvFail details')).not.toHaveAttribute('open'); // the browser's own message
  await axe(page, '#mvFail');
  await button(page, '#mvFail', 'Sla de check over').click();
  await expect(page.locator('#matchView')).toBeHidden();
  await expect(page.locator('#checkBtn')).toBeFocused();
  expect(errors).toEqual([]);
});

test('listen sheet: a blocked microphone takes the place of the button, until it opens', async ({ page }) => {
  await refuse(page, 'NotAllowedError');
  const errors = await open(page);
  await page.click('#listenBtn');
  await axe(page, '#sheet-listen');
  await page.click('#audBtn');
  await expect(text(page, 'audFail')).toContainText('ToneMatch hoort je gitaar niet');
  await expect(page.locator('#audBtn')).toBeHidden();
  await expect(page.locator('#ledAudio')).toHaveClass('led err');
  await expect(main(page, '#audFail')).toBeFocused();
  await page.evaluate(() => { (window as any).__allow = true });
  await main(page, '#audFail').click();
  await expect(page.locator('#audTools')).toBeVisible();
  await expect(page.locator('#audFail')).toBeHidden();
  await expect(page.locator('#audBtn')).toBeFocused();
  await expect(text(page, 'audSt')).toContainText('Luistert');
  await axe(page, '#sheet-listen');
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet-listen')).toBeHidden();
  await expect(page.locator('#listenBtn')).toBeFocused();
  expect(errors).toEqual([]);
});

test('no audio input: said as that, without the steps for a blocked microphone', async ({ page }) => {
  await refuse(page, 'NotFoundError');
  await open(page, { kemper: true });
  await page.click('#audBtn');
  await expect(text(page, 'audFail')).toContainText('Geen audio-ingang gevonden');
  await expect(text(page, 'audFail')).toContainText('USB-kabel');
  await expect(page.locator('#audFail ol')).toHaveCount(0);
  await button(page, '#audFail', 'Sla de check over').click();
  await expect(page.locator('#sheet-listen')).toBeHidden();
});

test('a browser that cannot send: by hand in one press, or copy the link', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const errors = await open(page, { storage: { device: 'fx100' }, noSerial: true });
  await search(page);
  await expect(text(page, 'noSend')).toContainText('Deze browser kan niet met de FX100 praten');
  await expect(page.locator('#checkBtn')).toHaveClass('alt'); // one main button
  await axe(page, '#noSend');
  await button(page, '#noSend', 'Kopieer de link voor Chrome').click();
  await expect(text(page, 'noSendSt')).toContainText('Link gekopieerd');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('https://tonematch.test/');
  await main(page, '#noSend').click();
  await expect(page.locator('#noSend')).toBeHidden();
  await expect(page.locator('#devSel')).toHaveValue('manual');
  await expect(page.locator('#song')).toBeFocused();
  await expect(page.locator('#checkBtn')).not.toHaveClass('alt');
  await expect(text(page, 'noSendSt')).toBeEmpty();
  expect(errors).toEqual([]);
});

test('a page without microphone access says so, without a retry that cannot help', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined }));
  const errors = await open(page);
  await page.click('#audBtn');
  await expect(text(page, 'audFail')).toContainText('Luisteren kan op deze pagina niet');
  await expect(page.locator('#audFail .failacts button')).toHaveText(['Sla de check over']);
  expect(errors).toEqual([]);
});

test('a song named after its artist keeps the artist line', async ({ page }) => {
  await open(page, { tracks: [{ trackName: 'Black Sabbath', artistName: 'Black Sabbath', primaryGenreName: 'Metal' }] });
  await page.fill('#term', 'Black Sabbath');
  await page.click('#goBtn');
  await expect(page.locator('#songArtist')).toBeVisible();
});

test('a browser that can send shows no such card', async ({ page }) => {
  await open(page, { kemper: true });
  await search(page);
  await expect(page.locator('#noSend')).toBeHidden();
});

test.describe('English', () => {
  test.use({ locale: 'en-US' });
  test('the cards in English', async ({ page, context }) => {
    await refuse(page, 'NotAllowedError');
    await open(page);
    await context.setOffline(true);
    await page.fill('#term', 'purple rain');
    await page.click('#goBtn');
    await expect(text(page, 'searchFail')).toContainText("You're offline");
    await page.click('#audBtn');
    await expect(text(page, 'audFail')).toContainText("ToneMatch can't hear your guitar");
  });
});

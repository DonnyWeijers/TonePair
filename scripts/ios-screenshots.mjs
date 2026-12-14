// App Store screenshots from the built page (dist/ToneMatch.html) in WebKit, as the app shows it: window.ToneMatchApp
// is set, the demo Stage stands in for the Kemper, and the network is mocked with a made-up song without artwork, so
// the pictures hold no album art, no real artist and no third-party logo. Sizes: iPhone 6.9" (1320 x 2868) and
// iPad 13" (2064 x 2752), Apple's required sizes. Run after `npm run build`: node scripts/ios-screenshots.mjs
import { webkit } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';

const OUT = 'ios/store/screenshots/';
const HTML = await readFile('dist/ToneMatch.html', 'utf8');
const SONGS = [
  { trackName: 'Midnight Highway', artistName: 'The Example Band', primaryGenreName: 'Rock', releaseDate: '1986-05-01T00:00:00Z' },
  { trackName: 'Midnight Highway (Live)', artistName: 'The Example Band', primaryGenreName: 'Rock', releaseDate: '1991-03-01T00:00:00Z' },
];
const DEVICES = [
  ['iphone-6.9', { width: 440, height: 956 }, 3],
  ['ipad-13', { width: 1032, height: 1376 }, 2],
];

await mkdir(OUT, { recursive: true });
const browser = await webkit.launch();
for (const [name, viewport, scale] of DEVICES) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: scale, isMobile: name.startsWith('iphone'), hasTouch: true });
  await page.addInitScript(() => {
    window.ToneMatchApp = Object.freeze({ platform: 'ios', version: 'screenshot' });
  });
  await page.route('https://tonematch.test/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: HTML }));
  await page.route('https://itunes.apple.com/search**', (r) => {
    const cb = new URL(r.request().url()).searchParams.get('callback');
    return r.fulfill({ contentType: 'text/javascript', body: `${cb}(${JSON.stringify({ results: SONGS })})` });
  });
  await page.route('https://musicbrainz.org/**', (r) => r.fulfill({ json: { artists: [{ tags: [{ name: 'rock', count: 9 }, { name: 'hard rock', count: 5 }] }] } }));
  await page.goto('https://tonematch.test/');

  // The demo Stage connected and checked.
  await page.selectOption('#devSel', 'kemper');
  await page.click('#demo'); // reloads with the simulated Stage, which then connects
  await page.locator('#outSel option', { hasText: '(demo)' }).first().waitFor({ state: 'attached' });
  await page.click('#testBtn');
  await page.locator('#midiStatus').filter({ hasText: 'Actieve rig' }).waitFor();

  // The diagnosis lists the system of the machine that takes the screenshots: closed. The current rig is picked.
  await page.locator('#diagBox').evaluate((el) => (el.open = false));
  await page.selectOption('#rigSel', 'current');
  // Scrolls an element to just below the sticky top bar.
  const show = (selector) =>
    page.evaluate((sel) => {
      const top = document.querySelector('.top').getBoundingClientRect().height;
      const el = document.querySelector(sel);
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - top - 12);
    }, selector);

  // 1. Search with its results, 2. the suggested tone, 3. the connection.
  await page.fill('#term', 'Midnight Highway');
  await page.click('#goBtn');
  await page.locator('#cands button').first().waitFor();
  await show('#searchForm');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}${name}-1-search.png` });
  await page.locator('#cands button').first().click();
  await page.locator('#result').waitFor();
  await show('#result');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}${name}-2-tone.png` });
  await page.locator('#devSel').evaluate((el) => (el.closest('section').id ||= 'connection'));
  await show('#connection');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}${name}-3-device.png` });
  await page.close();
  console.log(`${OUT}${name}-{1,2,3}-*.png`);
}
await browser.close();

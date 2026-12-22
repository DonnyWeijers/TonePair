// App Store screenshots from the built page (dist/ToneMatch.html) in WebKit, as the app shows it: window.ToneMatchApp
// is set, the first run is done, the demo Stage stands in for the Kemper, and the network is mocked with a made-up song without artwork, so
// the pictures hold no album art, no real artist and no third-party logo. Sizes: iPhone 6.9" (1320 x 2868) and
// iPad 13" (2064 x 2752), Apple's required sizes. The app's own bar above the page is not in them. Run after
// `npm run build`: node scripts/ios-screenshots.mjs [en|nl]
import { webkit } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';

// The language of the page: `node scripts/ios-screenshots.mjs nl` for Dutch (default English).
const LANGUAGE = process.argv[2] === 'nl' ? 'nl' : 'en';
const OUT = `ios/store/screenshots/${LANGUAGE}/`;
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
  await page.addInitScript(({ songs, language }) => {
    localStorage.setItem('onboarded', 'true');
    window.ToneMatchApp = Object.freeze({ platform: 'ios', version: 'screenshot', language });
    // in the app, the app fetches iTunes Search for the page
    const tmApp = { postMessage: async (m) => (m.op === 'itunes' ? JSON.stringify({ results: songs }) : 0) };
    window.webkit = { messageHandlers: { tmApp } };
  }, { songs: SONGS, language: LANGUAGE });
  await page.route('https://tonematch.test/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: HTML }));
  await page.route('https://musicbrainz.org/**', (r) => r.fulfill({ json: { artists: [{ tags: [{ name: 'rock', count: 9 }, { name: 'hard rock', count: 5 }] }] } }));
  await page.goto('https://tonematch.test/');

  // The demo Stage, connected and checked, with its current rig picked: what the app's own connection screen does.
  const native = (action) => page.evaluate((a) => window.ToneMatchNative.connection(a), action);
  await native({ op: 'device', id: 'kemper' });
  await Promise.all([page.waitForEvent('load'), native({ op: 'demo', on: true })]); // reloads with the simulated Stage
  await page.locator('#outSel option', { hasText: '(demo)' }).first().waitFor({ state: 'attached' });
  await page.locator('#rigSel option[value="current"]').waitFor({ state: 'attached' });
  await page.waitForFunction(() => window.ToneMatchNative.connection({ op: 'target', id: 'current' }));

  // 1. Search with its results.
  await page.fill('#term', 'Midnight Highway');
  await page.click('#goBtn');
  await page.locator('#cands button').first().waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}${name}-1-search.png` });
  // 2. The suggested tone.
  await page.locator('#cands button').first().click();
  await page.locator('#result').waitFor();
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(1200); // the knobs settle
  await page.screenshot({ path: `${OUT}${name}-2-tone.png` });
  // 3. Sent, and read back.
  await page.click('#sendBtn');
  await page.locator('#sentChip').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}${name}-3-sent.png` });
  await page.close();
  console.log(`${OUT}${name}-{1,2,3}-*.png`);
}
await browser.close();

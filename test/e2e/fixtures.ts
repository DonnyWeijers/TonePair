// Opens ToneMatch on a fake https origin (a secure context, like the real site) with the network mocked:
// Spotify oEmbed, iTunes Search (JSONP) and MusicBrainz. Collects page errors.
import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const HTML = readFileSync(process.env.TONEMATCH_HTML || 'dist/ToneMatch.html', 'utf8');
const mock = (name: string) => readFileSync(`test/mocks/${name}.js`, 'utf8');
const SULTANS = [
  { trackName: 'Sultans of Swing', artistName: 'Dire Straits', primaryGenreName: 'Rock' },
  { trackName: 'Sultans of Swing (Live)', artistName: 'Dire Straits', primaryGenreName: 'Rock' },
];

export interface Options {
  fx100?: Record<string, unknown> | false;
  kemper?: boolean;
  /** Remove Web Serial (Playwright's Chromium has it). */
  noSerial?: boolean;
  storage?: Record<string, unknown>;
  /** What the iTunes search returns (default: two Dire Straits songs). */
  tracks?: { trackName: string; artistName: string; primaryGenreName: string }[];
  /** A first visit: without it the profile counts as one that went through the first run already. */
  fresh?: boolean;
}

export async function open(page: Page, o: Options = {}): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const storage = o.fresh ? o.storage : { onboarded: true, ...o.storage };
  if (storage) await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)) }, storage);
  if (o.fx100 !== undefined && o.fx100 !== false) {
    await page.addInitScript((cfg) => { (window as unknown as { __fxcfg: unknown }).__fxcfg = cfg }, o.fx100);
    await page.addInitScript(mock('fx100'));
  }
  if (o.kemper) await page.addInitScript(mock('kemper'));
  if (o.noSerial) await page.addInitScript(() => { delete (Navigator.prototype as { serial?: unknown }).serial });
  await page.route('https://tonematch.test/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: HTML }));
  await page.route('https://open.spotify.com/oembed**', (r) => r.fulfill({ json: { title: 'Sultans of Swing' } }));
  await page.route('https://itunes.apple.com/search**', (r) => {
    const cb = new URL(r.request().url()).searchParams.get('callback');
    return r.fulfill({ contentType: 'text/javascript', body: `${cb}(${JSON.stringify({ results: o.tracks ?? SULTANS })})` });
  });
  await page.route('https://musicbrainz.org/ws/2/artist/**', (r) => r.fulfill({ json: { artists: [{ tags: [{ name: 'rock', count: 9 }] }] } }));
  await page.goto('https://tonematch.test/');
  return errors;
}

/** Searches "Sultans of Swing Dire Straits" and picks the first candidate (Dire Straits: tone type clean, gain 2). */
export async function search(page: Page): Promise<void> {
  // in one column the tone replaces the songs: go back to them first
  if (await page.locator('#backBtn').isVisible()) await page.click('#backBtn');
  await page.fill('#term', 'Sultans of Swing Dire Straits');
  await page.click('#goBtn');
  await page.locator('#cands button').first().click();
  await expect(page.locator('#result')).toBeVisible();
}

export const text = (page: Page, id: string) => page.locator('#' + id);

/** Opens the fine-tune section and the panel of one block of the signal chain (in, cmp, drive, amp, eq, cab, mod,
 *  dly, rev), so its switch, slot and knobs can be used. */
export async function openBlock(page: Page, id: string): Promise<void> {
  const fine = page.locator('#fineTune');
  if (!(await fine.evaluate((d: HTMLDetailsElement) => d.open))) await fine.locator('summary').click();
  await page.click('#tab_' + id);
  await expect(page.locator('#grp_' + id)).toBeVisible();
}

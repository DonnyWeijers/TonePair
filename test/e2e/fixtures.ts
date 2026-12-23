// Opens TonePair on a fake https origin (a secure context, like the real site) with the network mocked:
// Spotify oEmbed, iTunes Search (JSONP) and MusicBrainz. Collects page errors.
import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const HTML = readFileSync(process.env.TONEPAIR_HTML || 'dist/TonePair.html', 'utf8');
const mock = (name: string) => readFileSync(`test/mocks/${name}.js`, 'utf8');
const SULTANS = [
  { trackName: 'Sultans of Swing', artistName: 'Dire Straits', primaryGenreName: 'Rock' },
  { trackName: 'Sultans of Swing (Live)', artistName: 'Dire Straits', primaryGenreName: 'Rock' },
];

export interface Options {
  fx100?: Record<string, unknown> | false;
  kemper?: boolean;
  /** A MIDI interface with gear that gives no answer. */
  cc?: boolean;
  /** Remove Web Serial (Playwright's Chromium has it). */
  noSerial?: boolean;
  storage?: Record<string, unknown>;
  /** What the iTunes search returns (default: two Dire Straits songs). */
  tracks?: { trackName: string; artistName: string; primaryGenreName: string }[];
  /** A first visit: without it the profile counts as one that went through the first run already. */
  fresh?: boolean;
  /** Another address that serves the page, to open it there. */
  at?: string;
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
  if (o.cc) await page.addInitScript(mock('cc'));
  if (o.noSerial) await page.addInitScript(() => { delete (Navigator.prototype as { serial?: unknown }).serial });
  await page.route('https://tonepair.test/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: HTML }));
  if (o.at) await page.route(o.at + '**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: HTML }));
  await page.route('https://open.spotify.com/oembed**', (r) => r.fulfill({ json: { title: 'Sultans of Swing' } }));
  await page.route('https://itunes.apple.com/search**', (r) => {
    const cb = new URL(r.request().url()).searchParams.get('callback');
    return r.fulfill({ contentType: 'text/javascript', body: `${cb}(${JSON.stringify({ results: o.tracks ?? SULTANS })})` });
  });
  await page.route('https://musicbrainz.org/ws/2/artist/**', (r) => r.fulfill({ json: { artists: [{ tags: [{ name: 'rock', count: 9 }] }] } }));
  // the loose search after no results (search.ts); a test that wants suggestions routes it again
  await page.route('https://musicbrainz.org/ws/2/recording/**', (r) => r.fulfill({ json: { recordings: [] } }));
  reachControls(page);
  await page.goto(o.at ?? 'https://tonepair.test/');
  return errors;
}

/** In the app: an action of the native connection screen (ios/TonePairWeb/Sources/ConnectionView.swift). */
export const native = (page: Page, action: unknown): Promise<boolean> =>
  page.evaluate((a) => (window as any).TonePairNative.connection(a), action);

/** Searches "Sultans of Swing Dire Straits" and picks the first candidate (Dire Straits: tone type clean, gain 2). */
export async function search(page: Page): Promise<void> {
  // in one column the tone replaces the songs: go back to them first
  if (await page.locator('#backBtn').isVisible()) await page.click('#backBtn');
  await page.fill('#term', 'Sultans of Swing Dire Straits');
  await page.click('#goBtn');
  await page.locator('#cands button').first().click();
  await expect(page.locator('#result')).toBeVisible();
  // the genre lookup is done: until then an earlier tone may still be on the card, and the new one would replace a change
  await expect(page.locator('#goBtn')).toBeEnabled();
}

/** Opens the device sheet with the chip, in the app with the native screen's "More settings" (and its Advanced part), or closes it with Done. */
export async function openDevice(page: Page, advanced = false): Promise<void> {
  if (!(await page.locator('#sheet-device').evaluate((d: HTMLDialogElement) => d.open))) {
    if (await page.evaluate(() => !!window.TonePairApp)) await native(page, { op: 'more' });
    else await page.locator('#devChip').click();
  }
  await expect(page.locator('#sheet-device')).toBeVisible();
  const more = page.locator('#devAdvanced');
  if (advanced && !(await more.evaluate((d: HTMLDetailsElement) => d.open))) await more.locator(':scope > summary').click();
}
export async function closeDevice(page: Page): Promise<void> {
  await page.locator('#sheet-device [data-close]').click();
  await expect(page.locator('#sheet-device')).toBeHidden();
}

/** The connection and rig controls live in the device sheet and the tone analysis in the listen sheet, which cover the
 *  page while they are open. The page's shorthand actions (page.click('#midiBtn'), page.selectOption('#rigSel', ...)) go where a player would go first: they
 *  open the sheet for a control in it, and close it for one on the page. Locators (page.locator(...).click()) do not. */
function reachControls(page: Page): void {
  const go = async (selector: string) => {
    const at = await page.locator(selector).first().evaluate((el) => {
      const open = document.querySelector('dialog[open]');
      return { inside: !!el.closest('#sheet-device'), listen: !!el.closest('#sheet-listen'), advanced: !!el.closest('#devAdvanced') && !el.closest('#devAdvanced > summary'), open: open?.id ?? '' };
    }, undefined, { timeout: 5000 }).catch(() => null);
    if (at?.open === 'sheet-listen' && !at.listen) {
      await page.locator('#sheet-listen [data-close]').click();
      await expect(page.locator('#sheet-listen')).toBeHidden();
    }
    if (at?.listen) {
      if (at.open === 'sheet-device') await closeDevice(page);
      if (at.open !== 'sheet-listen') await page.locator('#listenBtn').click();
    } else if (at?.inside) await openDevice(page, at.advanced);
    else if (at?.open === 'sheet-device') await closeDevice(page);
  };
  for (const name of ['click', 'selectOption', 'check', 'uncheck', 'fill', 'focus'] as const) {
    const act = (page[name] as (selector: string, ...rest: unknown[]) => Promise<unknown>).bind(page);
    (page as unknown as Record<string, unknown>)[name] = async (selector: string, ...rest: unknown[]) => {
      await go(selector);
      return act(selector, ...rest);
    };
  }
}

/** Saves the tone on the card with the save sheet, for this song or for every song by the artist. */
export async function save(page: Page, scope: 'song' | 'artist' = 'song'): Promise<void> {
  await page.click('#saveBtn');
  if (await page.locator('#saveScope').isVisible()) await page.locator(scope === 'song' ? '#saveSong' : '#saveArtist').check();
  await page.locator('#saveGo').click();
  await expect(page.locator('#sheet-save')).toBeHidden();
  await expect(page.locator('#sendStatus')).toHaveText(/^(Opgeslagen|Saved)/);
}

export const text = (page: Page, id: string) => page.locator('#' + id);

/** Opens the fine-tune section and the panel of one block of the signal chain (in, cmp, drive, amp, eq, cab, mod,
 *  dly, rev), so its switch, slot and knobs can be used. */
export async function openBlock(page: Page, id: string): Promise<void> {
  if (await page.locator('#sheet-device').evaluate((d: HTMLDialogElement) => d.open)) await closeDevice(page);
  const fine = page.locator('#fineTune');
  if (!(await fine.evaluate((d: HTMLDetailsElement) => d.open))) await fine.locator('summary').click();
  await page.click('#tab_' + id);
  await expect(page.locator('#grp_' + id)).toBeVisible();
}

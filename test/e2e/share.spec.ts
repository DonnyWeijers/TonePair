// One tone as a link or QR code (#48): sharing it, and what opening such a link does.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { LibraryTone } from '../../src/tone/library.ts';
import { toneLink } from '../../src/tone/tone-link.ts';
import { open, search, text } from './fixtures.ts';

const TONE = { id: 'a', name: '', scope: 'song', artist: 'Dire Straits', song: 'Sultans of Swing', guitar: 'hb', device: 'kemper', category: 'clean', params: { gain: 1.1, bass: 4 }, at: 1766000000000 };
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('tones') || '[]') as { name: string; song: string; params: { gain: number } }[]);
const arrive = (page: Page, link: string) => page.evaluate((h) => { location.hash = h }, link.slice(link.indexOf('#')));
const axe = async (page: Page) => {
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
};
/** The link of the first tone in the list. */
async function linkOf(page: Page): Promise<string> {
  await page.click('#libBtn');
  await page.locator('.libmore').first().click();
  await page.getByRole('button', { name: 'Deel met een link' }).click();
  await expect(page.locator('#sheet-share')).toBeVisible();
  return page.inputValue('#shareLink');
}

for (const [width, height] of [[390, 844], [1180, 820], [1440, 900]]) {
  test(`a tone goes by link and arrives at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors = await open(page, { storage: { tones: [TONE] } });
    const link = await linkOf(page);
    expect(link).toContain('#t=1~s~Dire%20Straits~Sultans%20of%20Swing~hb~kemper~clean~');
    await expect(page.locator('#shareQr svg')).toBeVisible();
    await axe(page);
    await page.locator('#sheet-share [data-close]').click();

    // the same tone: nothing to save
    await arrive(page, link);
    await expect(page.locator('#sharedSame')).toBeVisible();
    expect(new URL(page.url()).hash).toBe('');
    await page.locator('#sheet-shared [data-close]').click();
    await expect(page.locator('#sheet-shared')).toBeHidden();

    // another tone for the same song: keep both
    await arrive(page, toneLink('', { ...TONE, params: { gain: 5, bass: 4 } } as LibraryTone, []));
    await expect(page.locator('#sharedKeep')).toBeVisible();
    await expect(page.locator('#sharedCore dd').first()).toHaveText('5.0');
    await axe(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.click('#sharedSave');
    await expect(text(page, 'songTitle')).toHaveText('Sultans of Swing');
    await expect(page.locator('#k_gain')).toHaveValue('5');
    expect((await stored(page)).map((x) => [x.name, x.params.gain])).toEqual([['', 1.1], ['Sultans of Swing (gedeeld)', 5]]);
    expect(errors).toEqual([]);
  });
}

test('a pasted link: a look at the tone saves nothing, and a damaged link is refused', async ({ page }) => {
  const errors = await open(page);
  const link = toneLink('https://example.org/', TONE as LibraryTone, []);
  await page.fill('#term', link.slice(0, -3));
  await page.click('#goBtn');
  await expect(text(page, 'aiStatus')).toHaveText('Deze link met een toon is niet compleet of beschadigd. Vraag de link opnieuw.');
  await page.fill('#term', 'Kijk: ' + link);
  await page.click('#goBtn');
  await expect(page.locator('#sharedKeep')).toBeHidden();
  await page.click('#sharedLook');
  await expect(text(page, 'desc')).toHaveText('Een gedeelde toon, nog niet bewaard.');
  await expect(page.locator('#k_gain')).toHaveValue('1.1');
  await expect(page.locator('#saveBtn')).not.toHaveClass(/saved/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tones') || '[]').length)).toBe(0);
  expect(errors).toEqual([]);
});

test('a link that arrives while a setlist plays leaves it playing', async ({ page }) => {
  await open(page, { storage: { device: 'manual', setlists: [{ id: 's1', name: 'Vrijdag', songs: [{ artist: 'Dire Straits', song: 'Sultans of Swing' }, { artist: 'AC/DC', song: 'Back in Black' }] }] } });
  await page.click('#setsBtn');
  await page.locator('#setList .libopen').first().click();
  await page.click('#setStart');
  await expect(text(page, 'playSong')).toHaveText('Sultans of Swing');
  await arrive(page, toneLink('https://tonematch.test/', TONE as LibraryTone, []));
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  await expect(page.locator('#play')).toBeVisible();
  await expect(page.locator('#sheet-shared')).toBeHidden();
  await page.keyboard.press('PageDown');
  await expect(text(page, 'playSong')).toHaveText('Back in Black');
});

test('a link that arrives while a dialog is open leaves the dialog, and Back still works', async ({ page }) => {
  await open(page);
  await search(page);
  await page.click('#saveBtn');
  await page.fill('#saveName', 'Repetitie');
  await arrive(page, toneLink('https://tonematch.test/', TONE as LibraryTone, []));
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  await expect(page.locator('#sheet-save')).toBeVisible();
  await expect(page.locator('#saveName')).toHaveValue('Repetitie');
  await expect(page.locator('#sheet-shared')).toBeHidden();
  await page.locator('#sheet-save [data-close]').click();
  await expect(page.locator('#sheet-save')).toBeHidden();
  await expect(page.locator('#result')).toBeVisible();
});

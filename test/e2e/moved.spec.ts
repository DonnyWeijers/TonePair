// The site's old address says that it stops and how to bring the tones along.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { open, text } from './fixtures.ts';

const TONE = { id: 'a', name: '', scope: 'song', artist: 'Dire Straits', song: 'Sultans of Swing', guitar: 'hb', device: 'kemper', category: 'clean', params: { gain: 1.1, bass: 4 }, at: 1766000000000 };
const OLD = 'https://tonematch.test/';

for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
  test(`the old address takes the tones to the new one at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors = await open(page, { at: OLD, storage: { tones: [TONE] } });
    await expect(text(page, 'movedT')).toHaveText('TonePair verhuist naar tonepair.test');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#movedExport')]);
    expect(JSON.parse(readFileSync(await file.path(), 'utf8')).tones).toHaveLength(1);
    await expect(text(page, 'movedText')).toContainText(file.suggestedFilename());
    await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
    expect((await new AxeBuilder({ page }).include('#moved').analyze()).violations).toEqual([]);

    // a link made here opens on the address that stays
    await page.click('#libBtn');
    await page.locator('.libmore').first().click();
    await page.getByRole('button', { name: 'Deel met een link' }).click();
    expect(await page.inputValue('#shareLink')).toMatch(/^https:\/\/tonepair\.test\/#/);
    await page.locator('#sheet-share [data-close]').click();

    await page.click('#movedGo');
    await expect(page).toHaveURL('https://tonepair.test/');
    await expect(text(page, 'moved')).toBeHidden();
    expect(errors).toEqual([]);
  });
}

test('without saved tones, and on a first visit, there is only the new address', async ({ page }) => {
  await open(page, { at: OLD, fresh: true });
  await expect(text(page, 'firstRun')).toBeVisible();
  await expect(text(page, 'movedGo')).toBeVisible();
  await expect(text(page, 'movedExport')).toBeHidden();
});

// iPhone and iPad (WebKit): no Web MIDI or Web Serial, so the page shows how to set the tone by hand.
import { devices, expect, test } from '@playwright/test';
import { open, search, text } from './fixtures.ts';

const overflow = (page: import('@playwright/test').Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const name of ['iPhone 15', 'iPad (gen 7) landscape']) {
  test.describe(name, () => {
    const { defaultBrowserType: _, ...device } = devices[name];
    test.use(device);
    test('layout and device messages', async ({ page }) => {
      const errors = await open(page);
      await expect(text(page, 'midiStatus')).toContainText('Op iPhone en iPad kan geen enkele browser MIDI sturen');
      await expect(text(page, 'term')).toHaveCSS('font-size', '16px'); // iOS zooms in on smaller fields
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.selectOption('#devSel', 'fx100');
      const msg = text(page, 'fxStatus');
      await expect(msg).toContainText('Op iPhone en iPad kan geen enkele browser de FX100 bedienen');
      if (name.startsWith('iPad')) await expect(msg).toContainText('Split View');
      else await expect(msg).not.toContainText('Split View');
      await search(page);
      await expect(page.locator('.dial')).toHaveCount(7);
      await expect(text(page, 'aiStatus')).toHaveText('Klaar. Pas aan waar nodig en stel deze waarden met de hand in op de FX100.');
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });
  });
}

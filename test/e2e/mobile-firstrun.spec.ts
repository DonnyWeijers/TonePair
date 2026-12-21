// First run on an iPhone (WebKit): no Web MIDI, so "no device" is the choice it starts with.
import { devices, expect, test } from '@playwright/test';
import { open } from './fixtures.ts';

const { defaultBrowserType: _, ...iphone } = devices['iPhone 15'];
test.use(iphone);

test('the two questions fit the screen, then an example opens in one tap and Back returns', async ({ page }) => {
  const errors = await open(page, { fresh: true });
  await expect(page.locator('#firstRun input[value=manual]')).toBeChecked();
  expect((await page.locator('#firstGo').boundingBox())!.y).toBeLessThan(iphone.viewport.height);
  await page.tap('#firstGo');
  await page.locator('#firstRun label', { hasText: 'P90' }).tap();
  await page.tap('#firstGo');
  await expect(page.locator('#gtr')).toHaveValue('p90');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.locator('#examples button').first().tap();
  await expect(page.locator('#result')).toBeVisible();
  await page.tap('#backBtn');
  await expect(page.locator('#recent button')).toHaveCount(1);
  expect(errors).toEqual([]);
});

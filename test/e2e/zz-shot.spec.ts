import { test } from '@playwright/test';
import { open, search } from '/workspace/test/e2e/fixtures.ts';
test('shot', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, { kemper: true });
  await search(page);
  await page.locator('#result').scrollIntoViewIfNeeded();
  await page.evaluate(() => document.getElementById('result')!.scrollIntoView());
  await page.screenshot({ path: '/tmp/opencode/shots/a.png' });
  await page.click('#fine summary');
  await page.click('#tab_dly');
  await page.screenshot({ path: '/tmp/opencode/shots/b.png', fullPage: true });
  await page.click('#gtrAdd');
  await page.waitForTimeout(600);
  await page.screenshot({ path: '/tmp/opencode/shots/c.png' });
  console.log(errors);
});

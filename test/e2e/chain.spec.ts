// The panels follow the Kemper's signal chain, and a block's slot choice moves its panel.
import { expect, test } from '@playwright/test';
import { open, search } from './fixtures.ts';

const panels = (page: import('@playwright/test').Page) =>
  page.locator('#groups .grp').evaluateAll((els) => els.map((e) => e.id.replace('grp_', '')));

test('the panels are in the Kemper order and a new slot moves the panel', async ({ page }) => {
  await open(page, { kemper: true });
  await search(page);
  expect(await panels(page)).toEqual(['in', 'drive', 'cmp', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev']);
  // drive to X: after the stack, before MOD; the select keeps the focus
  await page.selectOption('[data-s="drive"]', 'X');
  expect(await panels(page)).toEqual(['in', 'cmp', 'amp', 'eq', 'cab', 'drive', 'mod', 'dly', 'rev']);
  await expect(page.locator('[data-s="drive"]')).toBeFocused();
  // and back before the compressor
  await page.selectOption('[data-s="drive"]', 'A');
  await page.selectOption('[data-s="cmp"]', 'C');
  expect(await panels(page)).toEqual(['in', 'drive', 'cmp', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev']);
});

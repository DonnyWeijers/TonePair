// The strip follows the Kemper's signal chain, and a block's slot choice moves it in the strip.
import { expect, test } from '@playwright/test';
import { open, openBlock, search } from './fixtures.ts';

const blocks = (page: import('@playwright/test').Page) =>
  page.locator('#groups [role=tab]').evaluateAll((els) => els.map((e) => e.id.replace('tab_', '')));

test('the strip is in the Kemper order and a new slot moves the block', async ({ page }) => {
  await open(page, { kemper: true });
  await search(page);
  expect(await blocks(page)).toEqual(['in', 'drive', 'cmp', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev']);
  await openBlock(page, 'drive');
  // drive to X: after the stack, before MOD; the select keeps the focus
  await page.focus('[data-s="drive"]');
  await page.selectOption('[data-s="drive"]', 'X');
  expect(await blocks(page)).toEqual(['in', 'cmp', 'amp', 'eq', 'cab', 'drive', 'mod', 'dly', 'rev']);
  await expect(page.locator('[data-s="drive"]')).toBeFocused();
  // the arrow keys follow the new order
  await page.locator('#tab_drive').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#tab_cab')).toBeFocused();
  await openBlock(page, 'drive');
  // and back before the compressor
  await page.selectOption('[data-s="drive"]', 'A');
  await openBlock(page, 'cmp');
  await page.selectOption('[data-s="cmp"]', 'C');
  expect(await blocks(page)).toEqual(['in', 'drive', 'cmp', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev']);
});

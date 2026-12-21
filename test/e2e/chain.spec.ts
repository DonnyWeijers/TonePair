// The signal chain strip: Kemper order, and dragging a stomp picks its slot.
import { expect, test } from '@playwright/test';
import { open, search } from './fixtures.ts';

const order = (page: import('@playwright/test').Page) => page.locator('.chain .blk').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.j));

test('the chain shows the Kemper order and a dragged stomp gets the slot of its new place', async ({ page }) => {
  await open(page, { kemper: true });
  await search(page);
  expect(await order(page)).toEqual(['in', 'drive', 'cmp', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev']);
  // the panels follow the chain
  expect(await page.locator('#groups .grp').evaluateAll((els) => els.map((e) => e.id))).toEqual(
    ['in', 'drive', 'cmp', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev'].map((g) => 'grp_' + g));

  // drive to after the cabinet: slot X, compressor moves up to A
  const cab = page.locator('.blk[data-j="cab"]');
  const box = (await cab.boundingBox())!;
  await page.locator('.blk[data-j="drive"]').dragTo(cab, { targetPosition: { x: box.width - 4, y: box.height / 2 } });
  expect(await order(page)).toEqual(['in', 'cmp', 'amp', 'eq', 'cab', 'drive', 'mod', 'dly', 'rev']);
  await expect(page.locator('[data-s="drive"]')).toHaveValue('X');
  await expect(page.locator('[data-s="cmp"]')).toHaveValue('A');
  await expect(page.locator('#chainNote')).toContainText('slot X');

  // modulation cannot go before the amplifier
  await page.locator('.blk[data-j="mod"]').dragTo(page.locator('.blk[data-j="cmp"]'), { targetPosition: { x: 4, y: 10 } });
  await expect(page.locator('#chainNote')).toContainText('niet vóór de versterker');
  await expect(page.locator('[data-s="mod"]')).toHaveValue('MOD');

  // the slot choice in a panel moves the tile too
  await page.selectOption('[data-s="drive"]', 'C');
  expect(await order(page)).toEqual(['in', 'cmp', 'drive', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev']);
});

test('clicking an effect block in the chain switches it on and off', async ({ page }) => {
  await open(page, { kemper: true });
  await search(page);
  const tile = page.locator('.blk[data-j="drive"]');
  const power = page.locator('[data-g="drive"]');
  await expect(tile).toHaveAttribute('aria-pressed', 'false');
  await expect(power).not.toBeChecked();
  await tile.click();
  await expect(power).toBeChecked();
  await expect(tile).toHaveAttribute('aria-pressed', 'true');
  await expect(tile).toHaveClass(/live/);
  await expect(page.locator('#grp_drive')).toHaveClass(/live/);
  await tile.click();
  await expect(power).not.toBeChecked();
  await expect(tile).not.toHaveClass(/live/);
  // the power switch in the panel updates the tile too
  await power.click();
  await expect(tile).toHaveAttribute('aria-pressed', 'true');
  // a fixed block has no on/off: its tile is no toggle
  await expect(page.locator('.blk[data-j="amp"]')).not.toHaveAttribute('aria-pressed');
});

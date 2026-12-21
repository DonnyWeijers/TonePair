// The sheet (docs/ui-architecture.md, section 3), with its first user: add a guitar. Focus stays inside, Escape, Done,
// the backdrop and Back close it, Forward does not reopen it, and with reduced motion it appears at once.
import { expect, test, type Page } from '@playwright/test';
import { open, search } from './fixtures.ts';

const sheet = (page: Page) => page.locator('#sheet-guitar');
const depth = (page: Page) => page.evaluate(() => history.length);

test.beforeEach(async ({ page }) => {
  await open(page);
  await search(page);
});

test('sheet: focus stays inside, Escape closes it and focus returns to the opener', async ({ page }) => {
  await page.click('#gtrAdd');
  await expect(sheet(page)).toBeVisible();
  await expect(page.locator('#gtrName')).toBeFocused();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('#sheet-guitar') || document.activeElement === document.body)).toBe(true);
  }
  // the page behind cannot be reached
  expect(await page.evaluate(() => document.getElementById('sendBtn')!.matches(':focus'))).toBe(false);
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  await expect(page.locator('#gtrAdd')).toBeFocused();
});

test('sheet: Done and the backdrop close it without leaving history entries behind', async ({ page }) => {
  const start = await depth(page);
  await page.click('#gtrAdd');
  expect(await depth(page)).toBe(start + 1);
  await page.click('#sheet-guitar [data-close]');
  await expect(sheet(page)).toBeHidden();
  // the entry was gone back over: opening again reuses the place, so the list does not grow
  await page.click('#gtrAdd');
  expect(await depth(page)).toBe(start + 1);
  await page.mouse.click(10, 10); // the backdrop, above the sheet
  await expect(sheet(page)).toBeHidden();
  await page.click('#gtrAdd');
  expect(await depth(page)).toBe(start + 1);
  // two taps on Done before the history moved go back once
  await page.evaluate(() => { for (const _ of [1, 2]) document.querySelector<HTMLElement>('#sheet-guitar [data-close]')!.click() });
  await expect(sheet(page)).toBeHidden();
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => location.href)).toBe('https://tonematch.test/');
});

test('sheet: Back closes it and Forward does not reopen it', async ({ page }) => {
  await page.click('#gtrAdd');
  await expect(sheet(page)).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(sheet(page)).toBeHidden();
  await expect(page.locator('#result')).toBeVisible(); // the page stays where it was
  await page.evaluate(() => history.forward());
  await page.waitForTimeout(300);
  await expect(sheet(page)).toBeHidden();
  // and from that entry, it still opens and closes
  await page.click('#gtrAdd');
  await expect(sheet(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  await page.click('#gtrAdd');
  await page.evaluate(() => history.back());
  await expect(sheet(page)).toBeHidden();
});

test('sheet: a bottom sheet on a phone, a centred card on a wide screen, and no motion when reduced', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#gtrAdd');
  await page.waitForTimeout(600);
  let box = (await sheet(page).boundingBox())!;
  expect(box.width).toBe(390);
  expect(Math.round(box.y + box.height)).toBe(844);
  expect(box.height).toBeLessThanOrEqual(844 * 0.92 + 1);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.click('#gtrAdd');
  await page.waitForTimeout(600);
  box = (await sheet(page).boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(560);
  expect(Math.abs(box.x + box.width / 2 - 720)).toBeLessThan(2);
  await page.keyboard.press('Escape');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('#gtrAdd');
  const motion = await sheet(page).evaluate((d) => {
    const s = getComputedStyle(d);
    return { transition: s.transitionDuration, transform: s.transform, opacity: s.opacity };
  });
  expect(motion.transition.split(',').every((t) => parseFloat(t) === 0)).toBe(true);
  expect(motion).toMatchObject({ transform: 'none', opacity: '1' });
});

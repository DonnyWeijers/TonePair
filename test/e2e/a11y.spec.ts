// Automated accessibility check (axe-core) of the page with a suggestion shown, in the three device modes.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { closeDevice, open, openBlock, openDevice, search } from './fixtures.ts';

for (const device of ['kemper', 'fx100', 'helix', 'midi', 'manual']) {
  test('accessibility: ' + device, async ({ page }) => {
    await open(page, { kemper: true });
    await page.selectOption('#devSel', device);
    await search(page);
    const axe = async () => {
      // colours are measured as drawn: not while a sheet or a panel is still fading in
      await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).slice(0, 6).join(' | ')}`)).toEqual([]);
    };
    // the device sheet with everything in it open
    await openDevice(page, device === 'kemper' || device === 'fx100');
    await axe();
    await closeDevice(page);
    // the summary with the fine-tune section open, then the guitar sheet with a guitar of the player's own
    await openBlock(page, 'dly');
    await axe();
    await page.click('#gtrAdd');
    await page.click('#gtrSave');
    await page.click('#gtrEdit');
    await expect(page.locator('#gtrList .gtrrow')).toHaveCount(1);
    await axe();
  });
}

test('knobs: one named slider each, adjustable from the keyboard, with a reset in the value dialog', async ({ page }) => {
  await open(page, { kemper: true });
  await search(page);
  const sliders = page.getByRole('slider', { includeHidden: true }); // most are in closed panels
  await expect(sliders).toHaveCount(34);
  const names = await sliders.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  expect(new Set(names).size).toBe(34); // "Delay: Mix" and "Reverb: Mix" are told apart
  const gain = page.getByRole('slider', { name: 'Versterker: Gain' });
  await expect(gain).toHaveAttribute('aria-valuetext', '1.4 van 10');
  await gain.focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('PageUp');
  await expect(gain).toHaveAttribute('aria-valuetext', '3.5 van 10'); // 0.1, Shift 1, Page Up 1
  await expect(gain).toHaveValue('3.5');
  await page.keyboard.press('Home');
  await expect(page.locator('#o_gain')).toHaveText('0.0');
  await page.keyboard.press('End');
  await expect(page.locator('#o_gain')).toHaveText('10.0');
  await page.getByRole('button', { name: 'Versterker: Gain 10.0, invoeren of terugzetten' }).click();
  await page.getByRole('button', { name: 'Beginwaarde' }).click();
  await expect(page.locator('#o_gain')).toHaveText('1.4');
  await openBlock(page, 'dly');
  await expect(page.getByRole('checkbox', { name: 'Delay aan/uit' })).toHaveCount(1);
});

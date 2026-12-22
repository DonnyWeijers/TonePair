// Manual mode (#72): the player's own amp (layout and scale) and the effects chain in words.
import { expect, test } from '@playwright/test';
import { open, openBlock, search, text } from './fixtures.ts';

const AMP = { id: 'a1', name: 'Combo', eq: 'threeP', master: false, reverb: false, delay: false, scale: '0-10' };
const own = (amp: object) => ({ device: 'manual', amps: [{ ...AMP, ...amp }], amp: 'a1' });

test('an amp without Presence: only its knobs, Presence folded into Treble, and a tip for the Mid it lacks', async ({ page }) => {
  const errors = await open(page, { storage: own({ eq: 'two' }) });
  await search(page); // Dire Straits: clean, Presence 5.5 and Treble 6.5 (both +0.3 for humbuckers)
  await expect(page.locator('#amp')).toHaveCount(0);
  await expect(page.locator('.dial')).toHaveCount(3); // gain, bass, treble
  await expect(page.locator('#k_presence')).toHaveCount(0);
  await expect(page.locator('#k_mid')).toHaveCount(0);
  await expect(page.locator('#o_treble')).toHaveText('7'); // 6.8 + half of 0.8, on the amp's half steps
  await expect(page.locator('#grp_eq .rec')).toContainText('geen Mid-knop');
  await expect(page.locator('#grp_eq .rec')).toContainText('geen Presence-knop');
  await expect(page.locator('#grp_rev')).toHaveCount(0); // no built-in reverb: a pedal in the chain
  await page.selectOption('#ampSel', '');
  await expect(page.locator('.dial')).toHaveCount(9);
  await expect(page.locator('#o_treble')).toHaveText('6.8');
  expect(errors).toEqual([]);
});

test('a 0-12 scale: values as the amp shows them, typed values on that scale', async ({ page }) => {
  const errors = await open(page, { storage: own({ scale: '0-12', reverb: true }) });
  await search(page);
  await expect(page.locator('.dial')).toHaveCount(7); // gain, 4 EQ, reverb mix and time
  await expect(page.locator('#o_gain')).toHaveText('1.5'); // 1.4 of 10
  await expect(page.locator('#k_gain')).toHaveAttribute('aria-valuetext', '1.5');
  await page.focus('#k_gain');
  await page.keyboard.press('End');
  await expect(page.locator('#o_gain')).toHaveText('12');
  await page.locator('#o_gain').click();
  await expect(page.locator('#editLabel')).toHaveText('Gain (0–12)');
  await page.fill('#exact', '13');
  await page.click('#editForm button:not([type])');
  await expect.poll(() => page.locator('#exact').evaluate((e: HTMLInputElement) => e.validationMessage)).toContain('0–12');
  await page.fill('#exact', '6');
  await page.click('#editForm button:not([type])');
  await expect(page.locator('#o_gain')).toHaveText('6');
  expect(errors).toEqual([]);
});

test('clock positions', async ({ page }) => {
  await open(page, { storage: own({ scale: 'clock' }) });
  await search(page);
  await page.focus('#k_gain');
  await page.keyboard.press('Home');
  await expect(page.locator('#o_gain')).toHaveText('7 uur');
  await page.keyboard.press('End');
  await expect(page.locator('#o_gain')).toHaveText('5 uur');
  await page.keyboard.press('Home');
  await page.keyboard.press('PageUp');
  await page.keyboard.press('PageUp');
  await expect(page.locator('#o_gain')).toHaveText('9 uur');
});

test('the effects chain: drive, delay and reverb for a lead song, no drive for a clean song', async ({ page }) => {
  const errors = await open(page, { storage: own({}) }); // no built-in reverb or delay: both are pedals
  await search(page);
  const items = page.locator('#chainList li');
  await expect(page.locator('#chain')).toBeVisible();
  await expect(items).toHaveCount(2); // clean: compressor and reverb
  await expect(items.nth(0)).toContainText('Compressor');
  await expect(items.nth(1)).toContainText('Reverb');
  await expect(page.locator('#chain')).not.toContainText('Drive');
  await page.selectOption('#cat', 'lead');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText('Drive / boost');
  await expect(items.nth(0)).toContainText('Voor de versterker');
  await expect(items.nth(0)).toContainText('Drive laag (9 uur)'); // 2 of 10
  await expect(items.nth(1)).toContainText('Delay');
  await expect(items.nth(1)).toContainText('effectenloopje');
  await expect(items.nth(2)).toContainText('Reverb');
  await page.selectOption('#cat', 'edge');
  await expect(items).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('the effects chain: reverb and delay built into the amp are on the amp, not in the chain', async ({ page }) => {
  await open(page, { storage: own({ reverb: true, delay: true }) });
  await search(page);
  await page.selectOption('#cat', 'lead');
  await expect(page.locator('#chainList li')).toHaveCount(1);
  await expect(page.locator('#chain')).not.toContainText('Reverb');
  await openBlock(page, 'rev');
  await openBlock(page, 'dly');
  await page.selectOption('#cat', 'edge'); // only reverb is on, and the amp has it
  await expect(page.locator('#chain')).toBeHidden();
});

test('no chain with a device that sets the effects itself', async ({ page }) => {
  await open(page, { kemper: true });
  await search(page);
  await expect(page.locator('#chain')).toBeHidden();
  await expect(page.locator('#ampBox')).toBeHidden();
});

test('my amps: add, set the layout, choose, keep and remove', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)) }, { device: 'manual', amps: [{ id: 'bad id' }, 'x', { ...AMP, eq: 'nope', scale: 'wrong' }], amp: 'a1' });
  await page.reload();
  page.on('dialog', (d) => d.accept());
  await search(page);
  await expect(page.locator('#ampSel option')).toHaveCount(2); // a broken entry is ignored, the other one is cleaned
  await expect(page.locator('#ampSel')).toHaveValue('a1');
  await expect(page.locator('.dial')).toHaveCount(5); // cleaned to Presence and 0-10: gain and 4 EQ
  await page.locator('#myAmps summary').click();
  await page.click('#ampAdd');
  await expect(page.locator('#ampSel')).toHaveValue('a2');
  await expect(page.locator('#ampList .amprow')).toHaveCount(2);
  await page.getByRole('combobox', { name: 'Toonregeling van Mijn versterker 2' }).selectOption('tone');
  await expect(page.locator('.dial')).toHaveCount(2); // gain and Tone
  await expect(page.locator('#grp_eq .rec')).toContainText('mix van Treble');
  await page.getByRole('checkbox', { name: 'Mijn versterker 2: Volume en Master' }).check();
  await expect(page.locator('#o_gain')).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Versterker: Volume' })).toHaveCount(1);
  await expect(page.locator('#grp_amp .rec')).toContainText('Master');
  await page.reload();
  await page.selectOption('#devSel', 'manual');
  await expect(page.locator('#ampSel')).toHaveValue('a2');
  await search(page);
  await page.locator('#myAmps summary').click();
  await page.getByRole('button', { name: 'Verwijder Mijn versterker 2' }).click();
  await expect(page.locator('#ampSel')).toHaveValue('');
  await expect(page.locator('#ampSel option')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('a tone for an amp is remembered as it was set, and the values follow the device', async ({ page }) => {
  await open(page, { storage: own({ eq: 'tone' }), kemper: true });
  await page.selectOption('#devSel', 'manual');
  await search(page);
  await expect(page.locator('#o_tone')).toHaveText('6.5'); // 0.6 * 6.8 + 0.4 * 5.8, rounded to the half
  await openBlock(page, 'eq');
  await page.focus('#k_tone');
  await page.keyboard.press('End');
  await page.click('#saveBtn');
  await page.selectOption('#cat', 'crunch');
  await search(page);
  await expect(page.locator('#o_tone')).toHaveText('10');
  await page.selectOption('#devSel', 'kemper'); // the Kemper has the knobs itself: back to its own values
  await expect(page.locator('#o_treble')).toHaveText('6.8');
  await expect(page.locator('#o_presence')).toHaveText('5.8');
});

test('English: the chain and the amp texts', async ({ browser }) => {
  const page = await (await browser.newContext({ locale: 'en-US' })).newPage();
  await open(page, { storage: own({ eq: 'two', scale: 'clock' }) });
  await search(page);
  await page.selectOption('#cat', 'lead');
  await expect(text(page, 'chainTitle')).toHaveText('Effects chain');
  await expect(page.locator('#chainList li').first()).toContainText('Before the amp');
  await expect(page.locator('#chainList li').first()).toContainText("Drive low (9 o'clock)");
  await expect(page.locator('#grp_eq .rec')).toContainText('no Mid knob');
  await page.focus('#k_gain');
  await page.keyboard.press('Home');
  await expect(page.locator('#o_gain')).toHaveText("7 o'clock");
});

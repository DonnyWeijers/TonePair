// Other gear over MIDI (#47): the player's own numbers, one way, and never "verified".
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { closeDevice, open, openDevice, search, text } from './fixtures.ts';

const got = (page: Page) => page.evaluate(() => (window as any).__cc.got as number[][]);
const T = (id: string, artist: string, song: string, gain: number) => ({
  id, name: '', scope: 'song', artist, song, guitar: 'hb', device: 'midi', category: 'clean', params: { gain }, at: 1766000000000, genre: 'Rock',
});
const seed = {
  device: 'midi',
  midiCc: { name: 'My modeler', channel: 3, cc: { gain: 70, bass: 71 } },
  tones: [T('a', 'Dire Straits', 'Sultans of Swing', 1), T('b', 'AC/DC', 'Back in Black', 5)],
  setlists: [{ id: 's1', name: 'Vrijdag', songs: [{ artist: 'Dire Straits', song: 'Sultans of Swing', tone: 'a' }, { artist: 'AC/DC', song: 'Back in Black', tone: 'b' }] }],
};

for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
  test(`other gear at ${width}x${height}: set up, test a knob, send, and it says "not checked"`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors = await open(page, { cc: true });
    await page.selectOption('#devSel', 'midi');
    await page.click('#ccBtn');
    await expect(page.locator('#ccOut option')).toHaveText(['USB MIDI Interface']); // the Kemper is not offered
    expect(await page.evaluate(() => (window as any).__cc.asked)).toEqual([null]); // no SysEx
    await expect(page.locator('#cct_gain')).toBeDisabled();
    await page.fill('#ccName', 'My modeler');
    await page.fill('#ccCh', '3');
    await page.fill('#cc_gain', '70');
    await page.fill('#cc_bass', '70');
    await page.keyboard.press('Tab');
    await expect(page.locator('#ccSt')).toContainText('hoort al bij een andere knop');
    await page.fill('#cc_bass', '101');
    await page.keyboard.press('Tab');
    await expect(page.locator('#ccSt')).toContainText('kan niet voor een knop');
    await page.fill('#ccCh', '17');
    await page.keyboard.press('Tab');
    await expect(page.locator('#ccSt')).toContainText('1 tot en met 16');
    await expect(page.locator('#ccCh')).toHaveValue('3');
    await expect(page.locator('#cc_bass')).toHaveValue('');
    await page.fill('#cc_bass', '71');
    await page.keyboard.press('Tab');
    await page.click('#cct_gain');
    expect(await got(page)).toEqual([[0xb2, 70, 64]]);
    await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await closeDevice(page);

    await search(page);
    await expect(page.locator('#sendBtn')).toHaveText('Stuur naar My modeler');
    await page.click('#sendBtn');
    await expect(text(page, 'sendStatus')).toContainText('Verstuurd, niet gecontroleerd. Aantal knoppen naar My modeler: 2.');
    await expect(text(page, 'sendStatus')).toContainText('Zelf instellen: ');
    await expect(page.locator('#sendBtn')).toHaveText('Stuur opnieuw');
    await expect(page.locator('#announceOk')).toContainText('niet gecontroleerd');
    expect((await got(page)).slice(1).map((m) => m.slice(0, 2))).toEqual([[0xb2, 70], [0xb2, 71]]);
    expect(await page.evaluate(() => (window as any).__cc.kemper)).toEqual([]);

    // a problem report says what happened, without the names
    await page.locator('[data-report]').last().click();
    await expect(page.locator('#repText')).toContainText('2 verstuurd, het apparaat geeft geen antwoord');
    await expect(page.locator('#repText')).toContainText('gain: CC 70');
    await expect(page.locator('#repText')).not.toContainText(/My modeler|USB MIDI Interface/);
    await page.locator('#sheet-report [data-close]').click();

    await page.focus('#k_gain'); // the gear no longer has what is on the card
    await page.keyboard.press('PageUp');
    await expect(text(page, 'sendStatus')).not.toContainText('Aantal knoppen');
    await page.evaluate(() => (window as any).__cc.away());
    await expect(page.locator('#linkBtn')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('other gear: "Send as I go" asks with its own words, sends each song and goes off when the output goes', async ({ page }) => {
  const errors = await open(page, { cc: true, storage: seed });
  await page.click('#ccBtn');
  await closeDevice(page);
  await page.click('#setsBtn');
  await page.locator('#setList .libopen').first().click();
  await page.click('#setStart');
  await page.locator('#playAuto').click();
  await expect(page.locator('#playAskN')).toContainText('geeft geen antwoord');
  await page.click('#playYes');
  await expect(page.locator('#playAuto')).toBeChecked();
  await expect(text(page, 'playAutoN')).toContainText('zonder controle');
  const before = (await got(page)).length;
  await page.keyboard.press('PageDown');
  await expect.poll(async () => (await got(page)).slice(before)[0]).toEqual([0xb2, 70, 64]);
  await expect(page.locator('#play')).toContainText('niet gecontroleerd');
  await expect(page.locator('#playAuto')).toBeChecked();
  await page.evaluate(() => (window as any).__cc.away());
  await expect(page.locator('#playAuto')).not.toBeChecked();
  expect(errors).toEqual([]);
});

test('other gear: turning a knob with "Adjust live" sends that knob only', async ({ page }) => {
  await open(page, { cc: true, storage: seed });
  await page.click('#ccBtn');
  await openDevice(page);
  await closeDevice(page);
  await search(page);
  await page.locator('#live').check({ force: true });
  const before = (await got(page)).length;
  await page.focus('#k_gain');
  await page.keyboard.press('PageUp');
  await expect.poll(async () => (await got(page)).slice(before).map((m) => m[1])).toEqual([70]);
  await page.focus('#k_treble');
  await page.keyboard.press('PageUp');
  await page.waitForTimeout(100);
  expect((await got(page)).slice(before).length).toBe(1);
});

test('other gear: an output that goes away is never replaced by another one', async ({ page }) => {
  await open(page, { cc: true, storage: seed });
  await page.click('#ccBtn');
  await page.evaluate(() => { (window as any).__cc.second(); (window as any).__cc.twin(); });
  await expect(page.locator('#ccOut')).toHaveValue('o1');
  await closeDevice(page);
  await search(page);
  await page.click('#sendBtn');
  await expect(text(page, 'sendStatus')).toContainText('niet gecontroleerd');
  const before = (await got(page)).length;
  await page.evaluate(() => (window as any).__cc.away());
  await expect(page.locator('#linkBtn')).toBeVisible();
  await expect(text(page, 'sendStatus')).not.toContainText('Aantal knoppen');
  await expect(page.locator('#ccOut')).toHaveValue('');
  await expect(text(page, 'ccStatus')).toContainText('USB MIDI Interface is niet aangesloten');
  await page.evaluate(() => (window as any).__cc.back());
  await expect(page.locator('#ccOut')).toHaveValue('o1');
  await page.click('#sendBtn');
  await expect.poll(async () => (await got(page)).length).toBe(before + 2);
  expect(await page.evaluate(() => (window as any).__cc.other)).toEqual([]);
});

test('other gear: live, a block that is off stays off, and switched on it gets all its knobs', async ({ page }) => {
  await open(page, { cc: true, storage: { ...seed, midiCc: { name: '', channel: 1, cc: { rev_mix: 91, rev_time: 92 } } } });
  await page.click('#ccBtn');
  await closeDevice(page);
  await search(page);
  await page.locator('#live').check({ force: true });
  await page.locator('#fineTune summary').first().click();
  const sw = page.locator('.pwr input[data-g=rev]');
  await sw.evaluate((x: HTMLInputElement) => { if (x.checked) x.click(); });
  await page.waitForTimeout(80);
  const before = (await got(page)).length;
  expect((await got(page)).at(-1)).toEqual([0xb0, 91, 0]);
  await page.locator('#k_rev_mix').dispatchEvent('keydown', { key: 'PageUp' });
  await page.waitForTimeout(80);
  expect((await got(page)).length).toBe(before);
  await sw.evaluate((x: HTMLInputElement) => x.click());
  await expect.poll(async () => (await got(page)).slice(before).map((m) => m[1]).sort()).toEqual([91, 92]);
});

test('other gear: "Fill in the numbers" goes to the table', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { cc: true, storage: { device: 'midi' } });
  await page.click('#ccBtn');
  await closeDevice(page);
  await search(page);
  await expect(page.locator('#linkBtn')).toHaveText('Vul de nummers in');
  await page.locator('#linkBtn').click();
  await expect(page.locator('#ccName')).toBeFocused();
});

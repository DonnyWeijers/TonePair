// The result card (#84): the summary first (tone type, guitar, core knobs, Send), the fine-tune section with the
// signal chain strip second, and the guitar selector with its sheet. Chromium, simulated Kemper and FX100.
import { expect, test, type Page } from '@playwright/test';
import { open, openBlock, search, text } from './fixtures.ts';

const nrpn = (page: number, num: number, v: number) => {
  const x = Math.round((v / 10) * 16383);
  return [[0xb0, 99, page], [0xb0, 98, num], [0xb0, 6, x >> 7], [0xb0, 38, x & 127]];
};
const sent = (page: Page) => page.evaluate(() => (window as any).__kemper.sent as number[][]);
const fx = (page: Page) => page.evaluate(() => (window as any).__fx as { sets: { par: string; v?: number }[] });
const tabs = (page: Page) => page.locator('#groups [role=tab]');
const ALL = ['gate', 'clean_sens', 'dist_sens', 'cmp_int', 'cmp_att', 'drv_drive', 'drv_tone', 'drv_vol', 'gain', 'definition', 'clarity',
  'power_sagging', 'compressor', 'bass', 'mid', 'treble', 'presence', 'cab_vol', 'cab_hi', 'cab_lo', 'cab_char', 'mod_rate', 'mod_depth',
  'mod_fb', 'mod_mix', 'dly_mix', 'dly_fb', 'dly_lo', 'dly_hi', 'dly_mod', 'rev_mix', 'rev_time', 'rev_damp', 'rev_pre'];

test('summary and Send fit in about one screen on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, { kemper: true, storage: { knobHintSeen: true } });
  await search(page);
  // the core: the five amp knobs, with the fine-tune section closed
  await expect(page.locator('.core .kl')).toHaveText(['Gain', 'Bass', 'Mid', 'Treble', 'Presence']);
  await expect(page.locator('#fineTune')).not.toHaveAttribute('open');
  await expect(page.locator('#grp_amp')).toBeHidden();
  const { span, header } = await page.evaluate(() => ({
    span: document.querySelector('.core')!.getBoundingClientRect().bottom - document.getElementById('result')!.getBoundingClientRect().top,
    header: document.querySelector('.top')!.getBoundingClientRect().height,
  }));
  expect(span + header).toBeLessThanOrEqual(844);
  await page.locator('.core').scrollIntoViewIfNeeded();
  await expect(page.locator('#linkBtn')).toBeInViewport(); // the main button: Connect, as nothing is connected
  expect(errors).toEqual([]);
});

test('signal chain: blocks in signal order with their state in the name, arrow keys between them, one panel at a time', async ({ page }) => {
  const errors = await open(page, { kemper: true });
  await search(page); // Dire Straits: clean, compressor and reverb on
  await expect(tabs(page)).toHaveText(['Ingang', 'Drive', 'Comp', 'Amp', 'EQ', 'Cab', 'Mod', 'Delay', 'Galm']);
  expect(await tabs(page).evaluateAll((ts) => ts.map((t) => t.getAttribute('aria-label')))).toEqual([
    'Ingang, aan', 'Drive, uit', 'Comp, aan', 'Amp, aan', 'EQ, aan', 'Cab, aan', 'Mod, uit', 'Delay, uit', 'Galm, aan',
  ]);
  await page.locator('#fineTune summary').click();
  const shown = page.locator('#groups [role=tabpanel]:visible');
  await expect(shown).toHaveCount(1);
  await expect(shown).toHaveId('grp_amp');
  // one Tab stop; the arrows, Home and End move and open
  await page.locator('#tab_amp').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#tab_eq')).toBeFocused();
  await expect(page.locator('#tab_eq')).toHaveAttribute('aria-selected', 'true');
  await expect(shown).toHaveId('grp_eq');
  await page.keyboard.press('End');
  await expect(page.locator('#tab_rev')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#tab_in')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(shown).toHaveId('grp_rev');
  expect(await tabs(page).evaluateAll((ts) => ts.filter((t) => t.tabIndex === 0).length)).toBe(1);
  // the LED follows the block's switch
  await openBlock(page, 'drive');
  await page.locator('[data-g="drive"]').check();
  await expect(page.locator('#tab_drive')).toHaveAttribute('aria-label', 'Drive, aan');
  await expect(page.locator('#tab_drive')).toHaveAttribute('title', 'Drive / boost');
  await expect(page.locator('#tab_drive .led')).toHaveClass(/\bon\b/);
  // EQ's knobs are all in the summary: its panel says so, and a click goes to them
  await page.click('#tab_eq');
  await expect(page.locator('#grp_eq')).toContainText('Deze knoppen staan hierboven bij De kern.');
  await expect(page.locator('#k_bass')).toBeFocused();
  // a new suggestion keeps the section open on the same block
  await page.selectOption('#cat', 'lead');
  await expect(shown).toHaveId('grp_eq');
  await expect(page.locator('#tab_dly')).toHaveAttribute('aria-label', 'Delay, aan');
  expect(errors).toEqual([]);
});

test('Kemper: every knob is reachable and sends the value the page shows', async ({ page }) => {
  const errors = await open(page, { kemper: true });
  await page.click('#midiBtn');
  await search(page);
  await page.selectOption('#rigSel', 'current');
  // each knob is on the page once and can be seen: the core, or one block's panel
  const seen = new Set(await page.locator('.core .dial').evaluateAll((ds) => ds.map((d) => (d as HTMLElement).dataset.k)));
  for (const id of ['in', 'cmp', 'drive', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev']) {
    await openBlock(page, id);
    for (const k of await page.locator(`#grp_${id} .dial`).evaluateAll((ds) => ds.map((d) => (d as HTMLElement).dataset.k))) seen.add(k);
  }
  expect([...seen].sort()).toEqual([...ALL].sort());
  await expect(page.locator('.dial')).toHaveCount(ALL.length);
  // one knob turned in every panel, with the keyboard, then sent: what goes out is what the page shows
  const turned: [block: string, key: string, page: number, num: number][] = [
    ['in', 'gate', 9, 3], ['cmp', 'cmp_att', 51, 19], ['drive', 'drv_tone', 50, 17], ['amp', 'definition', 10, 6],
    ['cab', 'cab_char', 12, 6], ['mod', 'mod_rate', 58, 20], ['dly', 'dly_fb', 60, 93], ['rev', 'rev_time', 75, 6],
  ];
  for (const [block, key] of turned) {
    await openBlock(page, block);
    await page.focus('#k_' + key);
    await page.keyboard.press('PageUp');
  }
  await page.focus('#k_treble');
  await page.keyboard.press('PageDown');
  const before = (await sent(page)).length;
  await page.click('#sendBtn');
  await expect(text(page, 'sendStatus')).toContainText('bevestigd');
  const out = JSON.stringify((await sent(page)).slice(before));
  for (const [, key, pg, num] of [...turned, ['eq', 'treble', 11, 6] as const]) {
    const shown = Number(await text(page, 'o_' + key).textContent());
    expect(out, key).toContain(JSON.stringify(nrpn(pg, num, shown)).slice(1, -1));
  }
  expect(errors).toEqual([]);
});

test('FX100: the knobs in the summary and the panels send the values the page shows', async ({ page }) => {
  const errors = await open(page, { fx100: {} });
  await page.selectOption('#devSel', 'fx100');
  await search(page);
  await page.click('#fxBtn');
  await expect(text(page, 'fxStatus')).toHaveText(/^Verbonden/, { timeout: 30_000 });
  await expect(tabs(page)).toHaveText(['Amp', 'EQ', 'Delay', 'Galm']);
  await expect(page.locator('.core .kl')).toHaveText(['Drive', 'Bass', 'Mid', 'Treble', 'Presence']);
  await openBlock(page, 'dly');
  await page.locator('[data-g="dly"]').check();
  await page.focus('#k_dly_mix');
  await page.keyboard.press('PageUp');
  await openBlock(page, 'rev');
  await page.focus('#k_rev_mix');
  await page.keyboard.press('PageUp');
  await page.focus('#k_mid');
  await page.keyboard.press('PageUp');
  const before = (await fx(page)).sets.length;
  await page.click('#sendBtn');
  await expect(text(page, 'sendStatus')).toContainText('instellingen staan op de FX100', { timeout: 30_000 });
  const sets = (await fx(page)).sets.slice(before);
  for (const [k, par] of [['dly_mix', 'FX2Mix'], ['rev_mix', 'FX4Mix'], ['mid', 'Mid'], ['gain', 'Drive']]) {
    const v = sets.filter((s) => s.par === par).at(-1)?.v as number;
    expect((v * 10).toFixed(1), k).toBe(await text(page, 'o_' + k).textContent());
  }
  expect(errors).toEqual([]);
});

/** Starts a send and reports, in the same task, which tone controls can still be used. */
const usableDuringSend = (page: Page) => page.evaluate(() => {
  document.getElementById('sendBtn')!.click(); // the send locks before its first wait
  const ids = ['backBtn', 'k_gain', 'o_gain', 'k_rev_mix', 'tab_amp', 'tab_rev', 'catPrev', 'catNext', 'cat', 'gtr', 'gtrAdd', 'gtrEdit'];
  const els = [...ids.map((id) => document.getElementById(id)), document.querySelector('#fineTune summary'), document.querySelector('[data-g="rev"]')];
  return els.filter((el) => el && !el.closest('[inert]') && !(el as HTMLButtonElement).disabled).map((el) => el!.id || el!.tagName);
});

test('a send locks the summary, the strip, the panels, the tone type and the guitar: Kemper', async ({ page }) => {
  const errors = await open(page, { kemper: true, storage: { guitars: [{ id: 'g1', name: 'Goudtop', base: 'hb', trim: 0 }] } });
  await page.click('#midiBtn');
  await search(page);
  await page.selectOption('#rigSel', 'current');
  await openBlock(page, 'rev');
  expect(await usableDuringSend(page)).toEqual([]);
  await expect(text(page, 'sendStatus')).toContainText('bevestigd');
  await expect(page.locator('#groups')).not.toHaveAttribute('inert');
  await page.click('#catNext'); // usable again
  await expect(page.locator('#cat')).toHaveValue('edge');
  expect(errors).toEqual([]);
});

test('a send locks the summary, the strip, the panels, the tone type and the guitar: FX100', async ({ page }) => {
  const errors = await open(page, { fx100: {}, storage: { guitars: [{ id: 'g1', name: 'Goudtop', base: 'hb', trim: 0 }] } });
  await page.selectOption('#devSel', 'fx100');
  await search(page);
  await page.click('#fxBtn');
  await expect(text(page, 'fxStatus')).toHaveText(/^Verbonden/, { timeout: 30_000 });
  await openBlock(page, 'rev');
  expect(await usableDuringSend(page)).toEqual([]);
  await expect(text(page, 'sendStatus')).toContainText('instellingen staan op de FX100', { timeout: 30_000 });
  await page.click('#gtrAdd'); // usable again
  await expect(page.locator('#sheet-guitar')).toBeVisible();
  expect(errors).toEqual([]);
});

test('guitar selector: own guitars first, add one in the sheet, choose it, and the tip follows', async ({ page }) => {
  const errors = await open(page);
  await search(page);
  await expect(page.locator('#gtr optgroup')).toHaveCount(0); // no own guitars yet: only the pickup types
  await expect(page.locator('#gtrEdit')).toBeHidden();
  await page.click('#gtrAdd');
  await expect(page.locator('#sheet-guitar')).toBeVisible();
  await expect(page.locator('#gtrName')).toBeFocused();
  await expect(page.locator('#gtrName')).toHaveAttribute('placeholder', 'Mijn gitaar 1');
  await expect(page.locator('#gtrBase')).toHaveValue('hb'); // the pickup type chosen now
  await page.fill('#gtrName', 'Mijn strat');
  await page.selectOption('#gtrBase', 'sc');
  await page.keyboard.press('Enter');
  await expect(page.locator('#sheet-guitar')).toBeHidden();
  await expect(page.locator('#gtr option:checked')).toHaveText('Mijn strat');
  await expect(text(page, 'gtrNote')).toContainText('Mijn strat:');
  await expect(text(page, 'o_gain')).toHaveText('2.9'); // single coils: clean 2.0 + 0.9
  expect(await page.locator('#gtr optgroup').evaluateAll((gs) => gs.map((g) => [g.getAttribute('label'), g.children.length]))).toEqual([['Mijn gitaren', 1], ['Typen elementen', 7]]);
  await page.selectOption('#gtr', 'hb');
  await expect(text(page, 'gtrNote')).toContainText('Humbuckers:');
  await page.selectOption('#gtr', { label: 'Mijn strat' });
  await expect(text(page, 'gtrNote')).toContainText('Mijn strat:');
  await expect(page.locator('#gtrEdit')).toBeVisible();
  // the form in the sheet starts from the guitar chosen now, also through Edit
  await page.click('#gtrEdit');
  await expect(page.locator('#gtrBase')).toHaveValue('sc');
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => JSON.parse(localStorage.guitars))).toEqual([{ id: 'g1', name: 'Mijn strat', base: 'sc', trim: 0 }]);
  expect(errors).toEqual([]);
});

test('tone type: previous and next step through the list and stop at its ends', async ({ page }) => {
  const errors = await open(page);
  await search(page);
  await expect(page.locator('#cat')).toHaveValue('clean');
  await expect(page.locator('#catPrev')).toBeDisabled();
  await page.click('#catNext');
  await expect(page.locator('#cat')).toHaveValue('edge');
  await expect(page.locator('#catPrev')).toBeEnabled();
  await page.selectOption('#cat', 'high_gain');
  await expect(page.locator('#catNext')).toBeDisabled();
  await page.click('#catPrev');
  await expect(page.locator('#cat')).toHaveValue('lead');
  await expect(text(page, 'o_gain')).toHaveText('6.9'); // lead 7.5, humbuckers -0.6
  expect(errors).toEqual([]);
});

test('no device: the summary shows the values to set by hand, and the strip only the blocks it has', async ({ page }) => {
  const errors = await open(page);
  await page.selectOption('#devSel', 'manual');
  await search(page);
  await expect(page.locator('.core .kl')).toHaveText(['Gain', 'Bass', 'Mid', 'Treble', 'Presence']);
  for (const v of await page.locator('.core .value').allTextContents()) expect(v).toMatch(/^\d{1,2}\.\d$/);
  await expect(text(page, 'o_gain')).toHaveText('1.4');
  await expect(tabs(page)).toHaveText(['Amp', 'EQ', 'Delay', 'Galm']);
  // by hand the section starts open: the advice for the amp and the other values are in it; closing it is kept
  await expect(page.locator('#grp_amp .rec')).toBeVisible();
  await page.locator('#fineTune summary').click();
  await page.selectOption('#cat', 'crunch');
  await expect(page.locator('#grp_amp')).toBeHidden();
  await page.selectOption('#cat', 'clean');
  await page.locator('#fineTune summary').click();
  await page.click('#tab_amp'); // the amp's one knob is in the summary
  await expect(page.locator('#k_gain')).toBeFocused();
  await openBlock(page, 'rev');
  await expect(page.locator('#grp_rev .kl')).toHaveText(['Mix', 'Time']);
  expect(errors).toEqual([]);
});

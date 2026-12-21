// The FX100 path against the simulated amp (Chromium).
import { expect, test, type Page } from '@playwright/test';
import { open, openBlock, search, text } from './fixtures.ts';

type Mock = { cmds: string[]; sets: { blk: string; par: string; v?: number; err?: string }[]; forbidden: string[]; bad: number; hostCtrErr: number; iap: string[] };
const fx = (page: Page) => page.evaluate(() => (window as any).__fx as Mock);

async function connect(page: Page) {
  await page.selectOption('#devSel', 'fx100');
  await page.click('#fxBtn');
}

test('connect, send, live changes, keep-alive, disconnect and reconnect', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await open(page, { fx100: {} });
  await page.selectOption('#devSel', 'fx100');
  await expect(page.locator('body')).toHaveClass(/dev-fx100/);
  await expect(text(page, 'brandSub')).toHaveText('voor Line 6 AMPLIFi FX100');
  await expect(text(page, 'pillMidiT')).toHaveText('Bluetooth');
  await expect(text(page, 'sendBtn')).toHaveText('Stuur naar FX100');
  await search(page);
  await expect(page.locator('.dial')).toHaveCount(7);
  await page.click('#sendBtn');
  await expect(text(page, 'sendStatus')).toHaveText('Verbind eerst de FX100 (Stap 1, Verbind via Bluetooth).');
  await page.click('#fxBtn');
  await expect(text(page, 'fxStatus')).toHaveText('Verbonden. Wijzigingen gaan naar de live toon van de FX100.', { timeout: 30_000 });
  await expect(text(page, 'fxInfo')).toContainText('Firmware 2.60.0 · live toon "Mock Tone"');
  await expect(text(page, 'rigPillT')).toHaveText('Live: Mock Tone');
  await page.click('#sendBtn');
  await expect(text(page, 'sendStatus')).toContainText('9 van 9 instellingen staan op de FX100 (teruggelezen).', { timeout: 30_000 });
  expect((await fx(page)).sets).toContainEqual({ blk: 'Amp', par: 'Drive', v: 0.14 });
  await page.check('#live');
  await page.focus('#k_gain');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp');
  await expect.poll(async () => (await fx(page)).sets.filter((s) => s.par === 'Drive').at(-1)?.v).toBe(0.18);
  await openBlock(page, 'dly');
  const dly = page.locator('[data-g="dly"]');
  const was = await dly.isChecked();
  await dly.click();
  await expect.poll(async () => (await fx(page)).sets.filter((s) => s.par === 'FX2Enable').at(-1)?.v).toBe(was ? 0 : 1);
  await page.waitForTimeout(12_000); // idle: heartbeats must keep the link up
  await expect(text(page, 'fxStatus')).toHaveText(/^Verbonden/);
  const m = await fx(page);
  expect([m.forbidden, m.bad, m.hostCtrErr]).toEqual([[], 0, 0]);
  await page.click('#fxBtn');
  await expect(text(page, 'fxStatus')).toHaveText('Verbinding verbroken.');
  expect((await fx(page)).iap.at(-1)).toBe('IAP x STOP');
  await page.click('#fxBtn');
  await expect(text(page, 'fxStatus')).toHaveText(/^Verbonden/, { timeout: 30_000 });
  await page.selectOption('#devSel', 'kemper');
  await expect(page.locator('.dial')).toHaveCount(34);
  expect(errors).toEqual([]);
});

test('FX100 by hand: every knob value and switch the page shows is what the connected version sends', async ({ page }) => {
  // #29: the App Store app shows the same knobs (mobile-app.spec) for the player to copy; here the same page sends them
  const errors = await open(page, { fx100: {} });
  await page.selectOption('#devSel', 'fx100');
  await search(page);
  await page.click('#fxBtn');
  await expect(text(page, 'fxStatus')).toHaveText(/^Verbonden/, { timeout: 30_000 });
  const SENT: Record<string, string> = { gain: 'Drive', bass: 'Bass', mid: 'Mid', treble: 'Treble', presence: 'Presence', dly_mix: 'FX2Mix', rev_mix: 'FX4Mix' };
  const SWITCH: Record<string, string> = { dly: 'FX2Enable', rev: 'FX4Enable' };
  const check = async () => {
    const before = (await fx(page)).sets.length;
    await page.click('#sendBtn');
    await expect(text(page, 'sendStatus')).toContainText('instellingen staan op de FX100', { timeout: 30_000 });
    const sets = (await fx(page)).sets.slice(before);
    const last = (par: string) => sets.filter((x) => x.par === par).at(-1)?.v;
    for (const [k, par] of Object.entries(SENT)) {
      const shown = await text(page, 'o_' + k).textContent();
      expect(((last(par) as number) * 10).toFixed(1), `${k} (${par})`).toBe(shown);
    }
    for (const [g, par] of Object.entries(SWITCH)) {
      expect(last(par), `${g} (${par})`).toBe((await page.locator(`[data-g="${g}"]`).isChecked()) ? 1 : 0);
    }
  };
  await check();
  // another guitar and the delay on: other values, still the same on screen and on the amp
  const other = await page.locator('#gtr option').evaluateAll((os, v) => (os as HTMLOptionElement[]).map((o) => o.value).find((x) => x && x !== v), await page.locator('#gtr').inputValue());
  await page.selectOption('#gtr', other!);
  await openBlock(page, 'dly');
  await page.locator('[data-g="dly"]').check();
  await check();
  expect(errors).toEqual([]);
});

test('real FX100 tone "Acoustic beauty"": delay in FX3, chorus in FX2 untouched, Drive as Gain', async ({ page }) => {
  const errors = await open(page, { fx100: { real: true } });
  await connect(page);
  await expect(text(page, 'fxStatus')).toHaveText(/^Verbonden/, { timeout: 30_000 });
  await expect(text(page, 'fxLog')).toContainText('Amp-parameters (Line6SuperClean): Bass 0.59, Mid 0.47, Treble 0.46, Gain 0.06');
  await search(page);
  await page.click('#sendBtn');
  await expect(text(page, 'sendStatus')).toContainText('9 van 9 instellingen staan op de FX100 (teruggelezen). Alleen de live toon', { timeout: 30_000 });
  expect((await fx(page)).cmds).not.toContain('ed 8');
  const pars = (await fx(page)).sets.map((s) => s.par);
  expect(pars).toEqual(expect.arrayContaining(['Gain', 'FX3Enable', 'FX3Mix', 'FX4Enable', 'FX4Mix']));
  expect(pars.filter((p) => p.startsWith('FX2'))).toEqual([]);
  expect(errors).toEqual([]);
});

for (const [name, cfg, status, log] of [
  ['old firmware', { fw: 0x01000300 }, 'Firmware 1.0.3 is te oud', 'Firmware 1.0.3'],
  ['chooser cancelled', { cancel: true }, 'Geen apparaat gekozen', 'Mislukt: Geen apparaat gekozen'],
  ['port will not open', { openFail: true }, 'ging niet open', "Openen mislukt: NetworkError: Failed to execute 'open'"],
  ['no answer', { silent: true }, 'De FX100 antwoordt niet. Controleer', 'Ontvangen: niets.'],
  ['not an AMPLIFi', { junk: true }, 'geen antwoord van een AMPLIFi', '| AT OK..'],
] as const) {
  test('connect fails: ' + name, async ({ page }) => {
    const errors = await open(page, { fx100: cfg });
    await connect(page);
    await expect(text(page, 'fxStatus')).toContainText(status, { timeout: 20_000 });
    await expect(text(page, 'fxStatus')).toHaveClass(/err/);
    await expect(text(page, 'fxLog')).toContainText(log);
    await expect(text(page, 'fxBtn')).toHaveText('Verbind via Bluetooth');
    await expect(text(page, 'fxBtn')).toBeEnabled();
    expect(errors).toEqual([]);
  });
}

test('browser without Web Serial', async ({ page }) => {
  await open(page, { storage: { device: 'fx100' }, noSerial: true });
  await expect(page.locator('body')).toHaveClass(/nomidi/);
  await expect(text(page, 'fxStatus')).toContainText('Deze browser kan geen Bluetooth-seriële verbinding openen');
  for (const id of ['fxBtn', 'sendBtn', 'live']) await expect(text(page, id)).toBeDisabled();
});

test('opt in to a live amp change, check the new model before writing, then return to clean', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = await open(page, { fx100: { real: true } });
  await connect(page);
  await expect(text(page, 'fxStatus')).toHaveText(/^Verbonden/, { timeout: 30_000 });
  await search(page);
  for (const [cat, target, param] of [['high_gain', 'TreadplateDual', 'Drive'], ['clean', 'Line6SuperClean', 'Gain']]) {
    await page.selectOption('#cat', cat);
    await expect(text(page, 'fxPreview')).toContainText(target);
    await expect(page.locator('#fxChangeAmp')).not.toBeChecked();
    const before = (await fx(page)).sets.length;
    await page.check('#fxChangeAmp');
    await page.click('#sendBtn');
    await expect(text(page, 'sendStatus')).toContainText('Model bevestigd: ' + target, { timeout: 10_000 });
    await expect(text(page, 'sendStatus')).toHaveClass(/ok/);
    const m = await fx(page);
    expect(m.cmds.slice(m.cmds.lastIndexOf('ed 8'), m.cmds.lastIndexOf('ed 8') + 3)).toEqual(['ed 8', 'lib 11', 'ed 10']);
    expect(m.sets.slice(before).some((it) => it.par === param)).toBe(true);
    expect(m.forbidden).toEqual([]);
  }
  expect(errors).toEqual([]);
});

for (const mode of ['rejectModel', 'ignoreModel', 'noModels']) {
  test('amp model safety: ' + mode, async ({ page }) => {
    await open(page, { fx100: { real: true, [mode]: true } });
    await connect(page);
    await expect(text(page, 'fxStatus')).toHaveText(/^Verbonden/, { timeout: 30_000 });
    await search(page);
    await page.selectOption('#cat', 'high_gain');
    if (mode === 'noModels') {
      await expect(page.locator('#fxChangeAmp')).toBeDisabled();
      expect((await fx(page)).cmds).not.toContain('ed 8');
    } else {
      await page.check('#fxChangeAmp');
      await page.click('#sendBtn');
      await expect(text(page, 'sendStatus')).toContainText('Mislukt:', { timeout: 10_000 });
      expect((await fx(page)).sets).toEqual([]);
    }
  });
}

for (const [mode, writes, status] of [
  ['retryBass', 2, '✓ Klopt na herhaling'],
  ['wrongBass', 2, '✗ Wijkt af na herhaling'],
  ['refuseBass', 1, 'Schrijfopdracht niet bevestigd'],
] as const) {
  test('FX100 read-back: ' + mode, async ({ page }) => {
    const errors = await open(page, { fx100: { real: true, [mode]: true } });
    await connect(page);
    await expect(text(page, 'fxStatus')).toHaveText(/^Verbonden/, { timeout: 30_000 });
    await search(page);
    await page.click('#sendBtn');
    await expect(page.locator('#checkRows tr').filter({ hasText: 'Bass' })).toContainText(status, { timeout: 15_000 });
    const m = await fx(page);
    expect(m.sets.filter(it => it.par === 'Bass')).toHaveLength(writes);
    expect(m.sets).toHaveLength(8 + writes);
    expect(m.cmds).not.toContain('ed 8');
    expect(m.forbidden).toEqual([]);
    expect(errors).toEqual([]);
  });
}

for (const event of [true, false]) {
  test('FX100 detects manual edits via ' + (event ? 'events' : 'a read-only check'), async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, { fx100: { real: true } });
    await connect(page);
    await expect(text(page, 'fxStatus')).toHaveText(/^Verbonden/, { timeout: 30_000 });
    await search(page);
    await page.click('#sendBtn');
    await expect(text(page, 'sendStatus')).toContainText('9 van 9', { timeout: 10_000 });
    await page.check('#live');
    await page.evaluate(notify => (window as any).__fx.turnBass(notify), event);
    await expect(text(page, 'sendStatus')).toContainText('Live bijsturen staat uit', { timeout: event ? 3000 : 15_000 });
    await expect(page.locator('#live')).not.toBeChecked();
    await expect(page.locator('#verificationReport')).toBeHidden();
    expect((await fx(page)).sets).toHaveLength(9);
  });
}

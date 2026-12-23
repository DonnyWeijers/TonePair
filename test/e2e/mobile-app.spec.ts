// The page inside the iOS app (WebKit): Web MIDI comes from the app's shim (ios/TonePairWeb/Resources/midi-shim.js),
// whose native side is faked here and forwards to the simulated Kemper (test/mocks/kemper.js).
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { native, open, openBlock, search, text } from './fixtures.ts';

const SHIM = readFileSync('ios/TonePairWeb/Resources/midi-shim.js', 'utf8');

// Stands in for PageBridge + MIDIBridge (Swift): ports by id, whole messages both ways as in the app.
function fakeApp(): void {
  const w = window as any;
  const sim = navigator.requestMIDIAccess(); // the simulated Kemper's own MIDIAccess
  delete (navigator as any).requestMIDIAccess; // WebKit has no Web MIDI: only the shim provides it
  // the same in a local run with Chromium, which has both of its own
  delete (Navigator.prototype as any).requestMIDIAccess;
  delete (Navigator.prototype as any).serial;
  const b64 = (d: Uint8Array) => btoa(String.fromCharCode(...d));
  const list = (m: ReadonlyMap<string, MIDIPort>) => [...m.values()].map((p) => ({ id: p.id, name: p.name, manufacturer: '' }));
  w.__appMidi = { sent: 0, refused: new Set<string>() };
  w.webkit = {
    messageHandlers: {
      tmApp: {
        async postMessage(msg: { op: string; term?: string }) {
          if (msg.op === 'itunes') {
            // like PageBridge: the app fetches iTunes Search and hands over the text
            w.__appSearch = msg.term;
            const results = [
              { trackName: 'Sultans of Swing', artistName: 'Dire Straits', primaryGenreName: 'Rock' },
              { trackName: 'Sultans of Swing (Live)', artistName: 'Dire Straits', primaryGenreName: 'Rock' },
            ];
            return JSON.stringify({ resultCount: 2, results });
          }
          if (msg.op === 'connection') {
            // like PageBridge: the native connection screen takes the page's state
            (w.__conn ||= []).push((msg as any).state);
            return true;
          }
          if (msg.op === 'openConnection') {
            w.__opened = (w.__opened || 0) + 1; // like PageBridge: the native sheet opens
            return true;
          }
          if (msg.op === 'openSettings') {
            w.__settings = (w.__settings || 0) + 1;
            return true;
          }
          if (msg.op === 'awake') {
            (w.__awake ||= []).push((msg as any).on); // like PageBridge: the idle timer
            return true;
          }
          if (msg.op === 'readLog') return { version: '1.0.0', system: 'iPhone, iOS 26.1', lines: ['14:02:11  MIDI: uitgangen Kemper-poort, ingangen Kemper-poort'] };
          if (msg.op !== 'copy') throw new Error('unknown op ' + msg.op);
          w.__copied = (msg as any).text; // like PageBridge: the pasteboard
          return true;
        },
      },
      tmMidi: {
        async postMessage(msg: { op: string; id?: string; data?: number[] }) {
          const a = await sim;
          if (msg.op === 'start') {
            w.__appMidi.refused.clear(); // like MIDIBridge.resumeAll: a new page starts clean
            if (w.__appMidi.none) return { inputs: [], outputs: [] }; // nothing plugged in
            if (w.__appMidi.outOnly) return { inputs: [], outputs: list(a.outputs) }; // an output, but nothing comes back
            a.inputs.forEach((p: any) => (p.onmidimessage = (ev: { data: Uint8Array }) => w.__tmMidiIn(p.id, b64(ev.data))));
            return { inputs: list(a.inputs), outputs: list(a.outputs) };
          }
          if (msg.op === 'send') {
            const m = w.__appMidi;
            m.sent++;
            // like MIDIBridge.send: nothing more to an output after a refusal, until the page resumes it
            if (m.refused.has(msg.id)) throw new Error('HeldError: niet verstuurd naar ' + msg.id + ': een eerder bericht werd geweigerd.');
            const refuse = (m.failAt && m.sent >= m.failAt) || (m.failSelector && msg.data![1] === 99 && --m.failSelector === 0);
            if (refuse) {
              m.refused.add(msg.id);
              throw new Error('InvalidStateError: MIDI versturen mislukt (CoreMIDI -10830).');
            }
            a.outputs.get(msg.id!)!.send(new Uint8Array(msg.data!));
            return true;
          }
          if (msg.op === 'resume') {
            w.__appMidi.refused.delete(msg.id);
            return true;
          }
          throw new Error('unknown op ' + msg.op);
        },
      },
    },
  };
  w.TonePairApp = Object.freeze({ platform: 'ios', version: 'test' });
}

test('iOS app: Kemper through the app MIDI bridge, and app connection tips', async ({ page }) => {
  await page.addInitScript(readFileSync('test/mocks/kemper.js', 'utf8'));
  await page.addInitScript(fakeApp);
  await page.addInitScript(SHIM);
  const hosts = new Set<string>();
  page.on('request', (r) => { if (/^https?:/.test(r.url())) hosts.add(new URL(r.url()).host) });
  const errors = await open(page);

  await expect(text(page, 'midiStatus')).toContainText('Sluit de Kemper met een USB-kabel aan op de iPhone of iPad');
  await expect(text(page, 'fxNote')).toContainText('Instellingen > Bluetooth');
  await expect(page.getByText('Op beginscherm en offline')).toBeHidden(); // web only
  expect(await native(page, { op: 'connect' })).toBe(true);
  await expect(text(page, 'midiStatus')).toHaveText('Verbonden. Kies nu je rig. De MIDI-poorten staan onder Geavanceerd.');
  await page.click('#testBtn');
  await expect(text(page, 'midiStatus')).toContainText('Verbinding in twee richtingen werkt. Actieve rig: "Clean Rig"');
  await search(page);
  // the search went through the app, not as a script from iTunes in the page
  expect(await page.evaluate(() => (window as any).__appSearch)).toBe('Sultans of Swing Dire Straits');
  expect(hosts.has('itunes.apple.com')).toBe(false);
  await page.selectOption('#rigSel', 'current');
  await page.click('#sendBtn');
  await expect(text(page, 'sendStatus')).toContainText('40/40 bevestigd');
  expect(await page.evaluate(() => (window as any).__appMidi.sent)).toBeGreaterThan(150);
  // a problem report: with the app's own log and version, copied through the app, shared with its share sheet
  await page.evaluate(() => {
    Object.assign(navigator, {
      canShare: () => true,
      share: async (d: { files: File[] }) => { (window as any).__shared = [d.files[0].name, await d.files[0].text()] },
    });
  });
  await page.locator('.foot [data-report]').click();
  const report = text(page, 'repText');
  await expect(report).toContainText('iPhone/iPad-app 1.0.0 · iPhone, iOS 26.1');
  await expect(report).toContainText('App-log (1 regels)\n  14:02:11  MIDI: uitgangen Kemper-poort');
  await expect(report).toContainText(/Laatst gestuurd om [\d:]+ \(Kemper\): 40 van 40 bevestigd/);
  await expect(report).not.toContainText('Clean Rig');
  await page.locator('#repCopy').click();
  await expect(text(page, 'repSt')).toHaveText('Gekopieerd.');
  expect(await page.evaluate(() => (window as any).__copied)).toBe(await report.textContent());
  await expect(page.locator('#repGo')).toHaveText('Deel het verslag…');
  await page.locator('#repGo').click();
  await expect.poll(() => page.evaluate(() => (window as any).__shared)).toEqual(['tonepair-verslag.txt', await report.textContent()]);
  expect(errors).toEqual([]);
});

test('iOS app: playing a setlist keeps the screen on through the app, and ending it lets go', async ({ page }) => {
  await page.addInitScript(readFileSync('test/mocks/kemper.js', 'utf8'));
  await page.addInitScript(fakeApp);
  await page.addInitScript(SHIM);
  const errors = await open(page, { storage: { setlists: [{ id: 's1', name: 'Vrijdag', songs: [{ artist: 'Metallica', song: 'Enter Sandman', genre: 'Metal' }] }] } });
  await page.click('#setsBtn');
  await page.locator('#setList .libopen').click();
  await page.click('#setStart');
  await expect(text(page, 'playSong')).toHaveText('Enter Sandman');
  expect(await page.evaluate(() => (window as any).__awake)).toEqual([true]);
  await page.locator('#playClose, #playEnd').filter({ visible: true }).click();
  await expect(page.locator('#play')).toBeHidden();
  expect(await page.evaluate(() => (window as any).__awake)).toEqual([true, false]);
  expect(errors).toEqual([]);
});

test('iOS app: the Kemper status and diagnosis give no browser advice', async ({ page }) => {
  // #29: "herstart Chrome" and "naar Chrome" do not apply in the app, and since #65 they also show in the native sheet
  await page.addInitScript(readFileSync('test/mocks/kemper.js', 'utf8'));
  await page.addInitScript(fakeApp);
  await page.addInitScript(SHIM);
  // nothing plugged in on the first load; after the reload an output only, so nothing can come back
  await page.addInitScript(() => {
    const m = (window as any).__appMidi;
    m.none = sessionStorage.getItem('plugged') !== '1';
    m.outOnly = !m.none;
  });
  const errors = await open(page);
  expect(await native(page, { op: 'connect' })).toBe(true);
  await expect(text(page, 'midiStatus')).toContainText('ziet geen enkel MIDI-apparaat');
  await expect(text(page, 'midiStatus')).toContainText('open de app opnieuw');
  await expect(text(page, 'midiStatus')).not.toContainText(/Chrome|Edge|browser/i);
  await page.evaluate(() => sessionStorage.setItem('plugged', '1'));
  await page.reload();
  expect(await native(page, { op: 'connect' })).toBe(true);
  await expect(text(page, 'midiStatus')).toHaveText('Verbonden. Kies nu je rig. De MIDI-poorten staan onder Geavanceerd.');
  await page.click('#testBtn');
  await expect(text(page, 'diag')).toContainText('Geen Kemper-poort zichtbaar');
  await expect(text(page, 'diag')).toContainText('CHECKLIST'); // the checklist that line points to
  await expect(text(page, 'diag')).toContainText('Sluit daarna TonePair helemaal af en open de app opnieuw');
  await expect(text(page, 'diag')).not.toContainText(/Chrome|Edge|Windows|systeemvak/);
  expect(errors).toEqual([]);
});

test('iOS app: a send that CoreMIDI refuses stops the send with the reason', async ({ page }) => {
  await page.addInitScript(readFileSync('test/mocks/kemper.js', 'utf8'));
  await page.addInitScript(fakeApp);
  await page.addInitScript(SHIM);
  await open(page);
  expect(await native(page, { op: 'connect' })).toBe(true);
  await page.click('#testBtn');
  await expect(text(page, 'midiStatus')).toContainText('Actieve rig: "Clean Rig"');
  await search(page);
  await page.selectOption('#rigSel', 'current');
  await page.evaluate(() => ((window as any).__appMidi.failAt = (window as any).__appMidi.sent + 20));
  await page.click('#sendBtn');
  await expect(text(page, 'sendStatus')).toContainText('kwam niet aan: MIDI versturen mislukt (CoreMIDI -10830).');
  await expect(text(page, 'sendStatus')).not.toContainText('40/40 bevestigd');
});

test('iOS app: one refused NRPN selector stops the send, the rest of that change is not sent, and a new send works', async ({ page }) => {
  await page.addInitScript(readFileSync('test/mocks/kemper.js', 'utf8'));
  await page.addInitScript(fakeApp);
  await page.addInitScript(SHIM);
  const errors = await open(page);
  expect(await native(page, { op: 'connect' })).toBe(true);
  await page.click('#testBtn');
  await expect(text(page, 'midiStatus')).toContainText('Actieve rig: "Clean Rig"');
  await search(page);
  await page.selectOption('#rigSel', 'current');
  const before = await page.evaluate(() => (window as any).__kemper.sent.length);
  await page.evaluate(() => ((window as any).__appMidi.failSelector = 5)); // only the fifth parameter selector fails
  await page.click('#sendBtn');
  await expect(text(page, 'sendStatus')).toContainText('kwam niet aan: MIDI versturen mislukt (CoreMIDI -10830).');
  // what reached the Stage are whole NRPN changes: selector, number, value high, value low
  const cc = await page.evaluate((n) => ((window as any).__kemper.sent as number[][]).slice(n).filter((d) => (d[0] & 0xf0) === 0xb0).map((d) => d[1]), before);
  expect(cc.length % 4).toBe(0);
  for (let i = 0; i < cc.length; i += 4) expect(cc.slice(i, i + 4)).toEqual([99, 98, 6, 38]);
  await page.click('#sendBtn'); // the page saw the refusal: the output is resumed
  await expect(text(page, 'sendStatus')).toContainText('40/40 bevestigd');
  expect(errors).toEqual([]);
});

test('iOS app: an output held for a refusal this page never saw is resumed after one failed attempt', async ({ page }) => {
  await page.addInitScript(readFileSync('test/mocks/kemper.js', 'utf8'));
  await page.addInitScript(fakeApp);
  await page.addInitScript(SHIM);
  const errors = await open(page);
  expect(await native(page, { op: 'connect' })).toBe(true);
  await expect(text(page, 'midiStatus')).toHaveText('Verbonden. Kies nu je rig. De MIDI-poorten staan onder Geavanceerd.');
  // the app still holds this output from before (a port that went away and came back with the same id)
  await page.evaluate(() => (window as any).__appMidi.refused.add('out1'));
  await page.click('#testBtn');
  await expect(page.locator('#testBtn')).toBeEnabled({ timeout: 15_000 });
  await page.click('#testBtn');
  await expect(text(page, 'midiStatus')).toContainText('Actieve rig: "Clean Rig"', { timeout: 15_000 });
  expect(errors).toEqual([]);
});

// Only the search bridge: the App Store build has no FX100 link and WebKit has no Web Serial.
function fakeSearchApp(): void {
  const w = window as any;
  delete (Navigator.prototype as any).serial; // Chromium has it
  w.webkit = {
    messageHandlers: {
      tmApp: {
        async postMessage(msg: { op: string }) {
          if (msg.op !== 'itunes') throw new Error('unknown op ' + msg.op);
          const results = [
            { trackName: 'Sultans of Swing', artistName: 'Dire Straits', primaryGenreName: 'Rock' },
            { trackName: 'Sultans of Swing (Live)', artistName: 'Dire Straits', primaryGenreName: 'Rock' },
          ];
          return JSON.stringify({ resultCount: 2, results });
        },
      },
    },
  };
  w.TonePairApp = Object.freeze({ platform: 'ios', version: 'test' });
}

test('iOS app: the first run offers the FX100 by hand without its link, and over Bluetooth with it', async ({ page, context }) => {
  await page.addInitScript(fakeSearchApp);
  const errors = await open(page, { fresh: true });
  const line = (p: typeof page) => p.locator('#deviceCards label', { hasText: 'FX100' }).locator('span');
  await expect(line(page)).toHaveText('Toont de waarden om met de hand in te stellen.');
  // the sideload app has the link
  const sideload = await context.newPage();
  await sideload.addInitScript(fakeSearchApp);
  errors.push(...await open(sideload, { fresh: true, fx100: {} }));
  await expect(line(sideload)).toHaveText('Bluetooth. Past de live toon aan.');
  expect(errors).toEqual([]);
});

test('iOS app: FX100 by hand shows the values and tips, no connection controls and no promise of control', async ({ page }) => {
  // #29, #61
  await page.addInitScript(fakeSearchApp);
  const errors = await open(page);
  expect(await page.evaluate(() => 'serial' in navigator)).toBe(false);
  expect(await native(page, { op: 'device', id: 'fx100' })).toBe(true);
  await expect(text(page, 'fxStatus')).toContainText('Deze versie van de app maakt geen verbinding met de FX100');
  await search(page);
  // the knobs the FX100 has, with values to copy and a tip per block
  const knobs = page.locator('#groups .knob');
  await expect(knobs).toHaveCount(7);
  for (const label of ['Drive', 'Bass', 'Mid', 'Treble', 'Presence']) await expect(page.locator('#groups .kl', { hasText: label }).first()).toBeVisible();
  const shown = await page.locator('#groups .value').allTextContents();
  expect(shown).toHaveLength(7);
  for (const v of shown) expect(v).toMatch(/^\d{1,2}\.\d$/);
  await expect(page.locator('#grp_amp .rec')).toBeVisible();
  await expect(page.locator('#grp_amp .rec')).toContainText('Kies op de FX100 een');
  await openBlock(page, 'dly');
  await expect(page.locator('#grp_dly .rec, #grp_rev .rec').first()).toBeVisible();
  // nothing to connect, read or send
  for (const id of ['fxBtn', 'fxReadBtn', 'sendBtn', 'live', 'fxChangeAmp', 'midiBtn']) await expect(page.locator('#' + id)).toBeHidden();
  await expect(page.locator('#fxLog')).toBeHidden();
  // no visible text that says the app controls, connects to or sends to the FX100
  const visible = await page.evaluate(() => document.body.innerText);
  expect(visible).not.toMatch(/Stuur naar|Verbind via|Lees toon|Live bijsturen|TonePair past .* aan|zet .* op de live toon/i);
  expect(visible).not.toMatch(/Chrome|Edge \d|of Edge|Web Serial/); // browser advice ("Edge of breakup" is a tone type)
  expect(errors).toEqual([]);
});

test('iOS app: the native connection screen gets the page state and acts through the page', async ({ page }) => {
  // #29, guideline 4.2: device choice, status, connect and the demo are native (ConnectionView.swift)
  await page.addInitScript(readFileSync('test/mocks/kemper.js', 'utf8'));
  await page.addInitScript(fakeApp);
  await page.addInitScript(SHIM);
  const errors = await open(page);
  type State = { device: string; devices: { id: string }[]; status: string; kind: string; connect: string | null; target: string; demo: { on: boolean; available: boolean } };
  const state = () => page.evaluate(() => (window as any).__conn.at(-1)) as Promise<State>;
  const act = (a: unknown) => native(page, a);
  await expect.poll(async () => (await state())?.device).toBe('kemper');
  let s = await state();
  expect(s.devices.map((d) => d.id)).toEqual(['kemper', 'fx100', 'helix', 'midi', 'manual']);
  expect(s.connect).toBe('Verbind MIDI');
  expect(s.status).toContain('Sluit de Kemper met een USB-kabel aan');
  expect(s.demo).toEqual({ on: false, available: true });

  expect(await act({ op: 'connect' })).toBe(true);
  await expect.poll(async () => (await state()).status).toBe('Verbonden. Kies nu je rig. De MIDI-poorten staan onder Geavanceerd.');
  expect((await state()).kind).toBe('ok');

  // another device: the page's own choice changes with it, and the state follows
  expect(await act({ op: 'device', id: 'fx100' })).toBe(true);
  await expect(page.locator('#devSel')).toHaveValue('fx100');
  await expect.poll(async () => (await state()).device).toBe('fx100');
  s = await state();
  expect(s.status).toContain('Deze versie van de app maakt geen verbinding met de FX100');
  expect(s.connect).toBeNull(); // nothing to connect in the App Store app
  expect(s.demo.available).toBe(false);
  expect(await act({ op: 'connect' })).toBe(false);
  expect(await act({ op: 'device', id: 'nonsense' })).toBe(false);
  expect(await act({ op: 'demo', on: true })).toBe(false); // the demo is a Kemper

  expect(await act({ op: 'device', id: 'manual' })).toBe(true);
  await expect.poll(async () => (await state()).device).toBe('manual');

  // the demo: the page reloads into the simulated Stage and reports it connected
  expect(await act({ op: 'device', id: 'kemper' })).toBe(true);
  await expect.poll(async () => (await state()).demo.available).toBe(true);
  await Promise.all([page.waitForEvent('load'), act({ op: 'demo', on: true })]);
  await expect.poll(async () => (await state())?.demo?.on).toBe(true);
  await expect.poll(async () => (await state()).kind).toBe('ok');
  // the simulation is only a Kemper: no "Demo" next to another device
  expect(await act({ op: 'device', id: 'manual' })).toBe(true);
  await expect.poll(async () => { const s = await state(); return [s.device, s.demo.on]; }).toEqual(['manual', false]);
  expect(errors).toEqual([]);
});

test('iOS app: the native screen gets the steps, help and rigs, and a running send refuses a device, rig or demo change', async ({ page }) => {
  await page.addInitScript(readFileSync('test/mocks/kemper.js', 'utf8'));
  await page.addInitScript(fakeApp);
  await page.addInitScript(SHIM);
  const errors = await open(page, { storage: { rigs: [{ perf: 0, slot: 3, name: 'Rig P1-3' }] } });
  const state = () => page.evaluate(() => (window as any).__conn.at(-1));
  const act = (a: unknown) => native(page, a);
  await expect.poll(async () => (await state())?.link).toBe('off');
  const s = await state();
  expect(s.steps).toHaveLength(3);
  expect(JSON.stringify([s.steps, s.help])).not.toMatch(/Chrome|Edge|browser|computer/);
  expect(s.targets.map((x: { id: string }) => x.id)).toEqual(['current', '0:3']);
  await expect(page.locator('#sheet-device')).toBeHidden(); // all of this with the page's own sheet closed
  // a rig chosen before connecting reaches the native picker too
  expect(await act({ op: 'target', id: 'current' })).toBe(true);
  await expect.poll(async () => (await state()).targetId).toBe('current');
  await page.evaluate(() => { const r = document.getElementById('rigSel') as HTMLSelectElement; r.value = ''; r.dispatchEvent(new Event('change')) });
  await expect.poll(async () => (await state()).targetId).toBe('');
  expect(await act({ op: 'connect' })).toBe(true);
  await expect.poll(async () => (await state()).link).toBe('target');
  expect(await act({ op: 'target', id: '9:9' })).toBe(false);
  expect(await act({ op: 'target', id: '0:3' })).toBe(true);
  await expect.poll(async () => { const x = await state(); return [x.link, x.targetId]; }).toEqual(['ready', '0:3']);
  await search(page);
  await page.click('#sendBtn');
  expect(await act({ op: 'target', id: 'current' })).toBe(false);
  expect(await act({ op: 'device', id: 'manual' })).toBe(false);
  expect(await act({ op: 'demo', on: true })).toBe(false);
  expect(await act({ op: 'connect' })).toBe(false);
  await expect(text(page, 'sendStatus')).toContainText('40/40 bevestigd', { timeout: 15_000 });
  await expect(page.locator('#rigSel')).toHaveValue('0:3');
  expect(errors).toEqual([]);
});

for (const size of [{ width: 390, height: 780 }, { width: 1180, height: 760 }]) {
  test(`iOS app, ${size.width} px: one place to connect: the page hides its chip, asks for the native screen and keeps the rig tools and Advanced`, async ({ page }) => {
    // #127, docs/ui-architecture.md section 4
    await page.setViewportSize(size);
    await page.addInitScript(readFileSync('test/mocks/kemper.js', 'utf8'));
    await page.addInitScript(fakeApp);
    await page.addInitScript(SHIM);
    const errors = await open(page);
    const state = () => page.evaluate(() => (window as any).__conn.at(-1));
    const opened = () => page.evaluate(() => (window as any).__opened || 0);
    const sheet = page.locator('#sheet-device');
    await expect(page.locator('#devChip')).toBeHidden();
    await expect(page.locator('#emptySteps')).toContainText('in de balk bovenaan');
    await search(page);

    // Connect in the action bar opens the native screen, not the page's sheet
    await page.locator('#linkBtn').click();
    await expect.poll(opened).toBe(1);
    await expect(sheet).toBeHidden();
    expect(await native(page, { op: 'connect' })).toBe(true);

    // Choose a rig opens the page's sheet, with the rig, its tools and Advanced only
    await expect.poll(async () => (await state()).link).toBe('target');
    await page.locator('#linkBtn').click();
    await expect(sheet).toBeVisible();
    expect(await opened()).toBe(1);
    for (const id of ['devSel', 'midiBtn', 'fxBtn', 'devSteps', 'devHelp', 'demoPart']) await expect(page.locator('#' + id), id).toBeHidden();
    for (const id of ['midiStatus', 'rigSel', 'matchBtn', 'devAdvanced']) await expect(page.locator('#' + id), id).toBeVisible();
    await sheet.locator('#rigSel').selectOption('current');
    await sheet.locator('[data-close]').click();
    await expect(sheet).toBeHidden();
    await expect.poll(async () => { const s = await state(); return [s.link, s.targetId, s.busy, s.more]; }).toEqual(['ready', 'current', false, true]);

    // "More settings" of the native screen
    expect(await native(page, { op: 'more' })).toBe(true);
    await expect(sheet).toBeVisible();
    await sheet.locator('#devAdvanced > summary').click();
    await sheet.locator('#testBtn').click();
    await expect(page.locator('#midiStatus')).toContainText('Actieve rig: "Clean Rig"'); // the result shows where Diagnose is
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    // the native bar stays above the tone match: its settings open and close over it, and the check goes on
    await page.locator('#checkBtn').click();
    await expect(page.locator('#matchView')).toBeVisible();
    expect(await native(page, { op: 'more' })).toBe(true);
    await expect(sheet).toBeVisible();
    await sheet.locator('[data-close]').click();
    await expect(sheet).toBeHidden();
    await expect(page.locator('#matchView')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#matchView')).toBeHidden();

    // no device: nothing more to set, so no empty sheet
    expect(await native(page, { op: 'device', id: 'manual' })).toBe(true);
    await expect.poll(async () => (await state()).more).toBe(false);
    expect(await native(page, { op: 'more' })).toBe(false);
    await expect(sheet).toBeHidden();
    expect(errors).toEqual([]);
  });
}

test('iOS app in English: a refused MIDI message gives an English reason', async ({ page }) => {
  await page.addInitScript(readFileSync('test/mocks/kemper.js', 'utf8'));
  await page.addInitScript(fakeApp);
  await page.addInitScript(() => { (window as any).TonePairApp = Object.freeze({ platform: 'ios', version: 'test', language: 'en' }) });
  await page.addInitScript(SHIM);
  await open(page);
  expect(await native(page, { op: 'connect' })).toBe(true);
  await page.click('#testBtn');
  await expect(text(page, 'midiStatus')).toContainText('"Clean Rig"');
  await search(page);
  await page.selectOption('#rigSel', 'current');
  await page.evaluate(() => ((window as any).__appMidi.failAt = (window as any).__appMidi.sent + 20));
  await page.click('#sendBtn');
  await expect(text(page, 'sendStatus')).toContainText('An earlier MIDI message did not arrive: ');
});

test('iOS app: a blocked microphone opens Settings, a failed search names the connection, and the FX100 is set by hand', async ({ page }) => {
  await page.addInitScript(readFileSync('test/mocks/kemper.js', 'utf8'));
  await page.addInitScript(fakeApp);
  await page.addInitScript(SHIM);
  await page.addInitScript(() => {
    // WebKit without a secure context or a device has none of its own
    const media = navigator.mediaDevices ?? new EventTarget();
    (media as any).getUserMedia = async () => { throw new DOMException('denied', 'NotAllowedError') };
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: media });
  });
  const errors = await open(page);
  await search(page);
  await page.click('#checkBtn');
  const mic = page.locator('#mvFail');
  await expect(mic).toContainText('Zet Microfoon aan');
  await mic.getByRole('button', { name: 'Open Instellingen' }).click();
  expect(await page.evaluate(() => (window as any).__settings)).toBe(1);
  await mic.getByRole('button', { name: 'Sla de check over' }).click();
  await expect(page.locator('#matchView')).toBeHidden();

  // the App Store build has no link to the FX100: no browser advice, no link to copy
  expect(await native(page, { op: 'device', id: 'fx100' })).toBe(true);
  const card = page.locator('#noSend');
  await expect(card).toContainText('Deze app kan niet met de FX100 praten');
  await expect(card).not.toContainText('Chrome');
  await expect(card.locator('.failacts button')).toHaveCount(1);
  await card.getByRole('button', { name: 'Stel de knoppen met de hand in' }).click();
  await expect(card).toBeHidden();

  // the app's own fetch and MusicBrainz both fail
  await page.evaluate(() => { (window as any).webkit.messageHandlers.tmApp.postMessage = async () => { throw new Error('Error: niet bereikbaar') } });
  await page.route('https://musicbrainz.org/ws/2/recording/**', (r) => r.abort());
  await page.fill('#term', 'purple rain');
  await page.click('#goBtn');
  await expect(text(page, 'searchFail')).toContainText('Controleer je internetverbinding');
  expect(errors).toEqual([]);
});

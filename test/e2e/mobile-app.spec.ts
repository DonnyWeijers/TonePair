// The page inside the iOS app (WebKit): Web MIDI comes from the app's shim (ios/ToneMatch/Resources/midi-shim.js),
// whose native side is faked here and forwards to the simulated Kemper (test/mocks/kemper.js).
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { open, search, text } from './fixtures.ts';

const SHIM = readFileSync('ios/ToneMatch/Resources/midi-shim.js', 'utf8');

// Stands in for PageBridge + MIDIBridge (Swift): ports by id, whole messages both ways as in the app.
function fakeApp(): void {
  const w = window as any;
  const sim = navigator.requestMIDIAccess(); // the simulated Kemper's own MIDIAccess
  delete (navigator as any).requestMIDIAccess; // WebKit has no Web MIDI: only the shim provides it
  const b64 = (d: Uint8Array) => btoa(String.fromCharCode(...d));
  const list = (m: ReadonlyMap<string, MIDIPort>) => [...m.values()].map((p) => ({ id: p.id, name: p.name, manufacturer: '' }));
  w.__appMidi = { sent: 0 };
  w.__appLog = 0;
  w.webkit = {
    messageHandlers: {
      tmApp: {
        async postMessage(msg: { op: string }) {
          if (msg.op !== 'copyLog') throw new Error('unknown op ' + msg.op);
          w.__appLog++;
          return 12;
        },
      },
      tmMidi: {
        async postMessage(msg: { op: string; id?: string; data?: number[] }) {
          const a = await sim;
          if (msg.op === 'start') {
            a.inputs.forEach((p: any) => (p.onmidimessage = (ev: { data: Uint8Array }) => w.__tmMidiIn(p.id, b64(ev.data))));
            return { inputs: list(a.inputs), outputs: list(a.outputs) };
          }
          if (msg.op === 'send') {
            w.__appMidi.sent++;
            if (w.__appMidi.failAt && w.__appMidi.sent >= w.__appMidi.failAt) {
              throw new Error('InvalidStateError: MIDI versturen mislukt (CoreMIDI -10830).');
            }
            a.outputs.get(msg.id!)!.send(new Uint8Array(msg.data!));
            return true;
          }
          throw new Error('unknown op ' + msg.op);
        },
      },
    },
  };
  w.ToneMatchApp = Object.freeze({ platform: 'ios', version: 'test' });
}

test('iOS app: Kemper through the app MIDI bridge, and app connection tips', async ({ page }) => {
  await page.addInitScript(readFileSync('test/mocks/kemper.js', 'utf8'));
  await page.addInitScript(fakeApp);
  await page.addInitScript(SHIM);
  const errors = await open(page);

  await expect(text(page, 'midiStatus')).toContainText('Sluit de Stage met een USB-kabel aan op de iPhone of iPad');
  await expect(text(page, 'fxNote')).toContainText('Instellingen > Bluetooth');
  await expect(page.getByText('Op beginscherm en offline')).toBeHidden(); // web only
  await page.click('#midiBtn');
  await expect(text(page, 'midiStatus')).toHaveText('Verbonden. Kies de Kemper-uitgang.');
  await page.click('#testBtn');
  await expect(text(page, 'midiStatus')).toContainText('Verbinding in twee richtingen werkt. Actieve rig: "Clean Rig"');
  await search(page);
  await page.selectOption('#rigSel', 'current');
  await page.click('#sendBtn');
  await expect(text(page, 'sendStatus')).toContainText('39/39 bevestigd');
  expect(await page.evaluate(() => (window as any).__appMidi.sent)).toBeGreaterThan(150);
  await page.click('#appLogBtn');
  await expect(page.locator('#appLogStatus')).toHaveText('Gekopieerd (12 regels). Plak het in je foutmelding.');
  expect(await page.evaluate(() => (window as any).__appLog)).toBe(1);
  expect(errors).toEqual([]);
});

test('iOS app: a send that CoreMIDI refuses stops the send with the reason', async ({ page }) => {
  await page.addInitScript(readFileSync('test/mocks/kemper.js', 'utf8'));
  await page.addInitScript(fakeApp);
  await page.addInitScript(SHIM);
  await open(page);
  await page.click('#midiBtn');
  await page.click('#testBtn');
  await expect(text(page, 'midiStatus')).toContainText('Actieve rig: "Clean Rig"');
  await search(page);
  await page.selectOption('#rigSel', 'current');
  await page.evaluate(() => ((window as any).__appMidi.failAt = (window as any).__appMidi.sent + 20));
  await page.click('#sendBtn');
  await expect(text(page, 'sendStatus')).toContainText('kwam niet aan: MIDI versturen mislukt (CoreMIDI -10830).');
  await expect(text(page, 'sendStatus')).not.toContainText('39/39 bevestigd');
});

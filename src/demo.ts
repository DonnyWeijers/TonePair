// Demo device: a simulated Kemper Profiler Stage behind navigator.requestMIDIAccess, so the whole flow (connect,
// diagnosis, rig scan, send with read-back, live changes) can be tried without hardware, in any browser and in the
// iOS app. Nothing leaves the page. The simulation answers the same messages the app sends to a real Stage:
// NRPN and SysEx parameter changes, single parameter requests ($41), the rig name request ($43) and rig selection
// (CC47 performance, CC50-54 slot).

import { $, $in, demoActive, setDemo, setStatus } from './lib/dom.ts';
import { dev } from './devices/index.ts';
import { applyDevice } from './ui/shell.ts';
import { t } from './i18n/index.ts';

const NAME = 'Kemper Profiler Stage (demo)';
const RIGS = ['Demo Twin Clean', 'Demo AC15 Edge', 'Demo Plexi Crunch', 'Demo JCM800 Drive', 'Demo Recto Lead'];
/** Middle of the 14-bit range: what a parameter reads before it was set. */
const MID = 8192;

interface SimPort {
  id: string;
  type: 'input' | 'output';
  name: string;
  manufacturer: string;
  state: 'connected';
  connection: 'open';
  onmidimessage: ((e: { data: Uint8Array }) => void) | null;
  open(): Promise<void>;
  send?(data: ArrayLike<number>): void;
}

/** A MIDIAccess with one simulated Stage. */
function simulatedStage(later: (run: () => void) => void = (run) => setTimeout(run, 5)) {
  const port = (id: string, type: 'input' | 'output'): SimPort => ({
    id, type, name: NAME, manufacturer: 'ToneMatch demo', state: 'connected', connection: 'open', onmidimessage: null,
    async open() {},
  });
  const input = port('demo-in', 'input');
  const output = port('demo-out', 'output');
  let values = new Map<number, number>();
  let perf = 0;
  let slot = 1;
  let page = 0;
  let number = 0;
  let high = 0;
  const rig = (): string => (perf === 0 ? RIGS[slot - 1] : `Demo rig P${perf + 1}-${slot}`);
  const reply = (bytes: number[]): void => later(() => input.onmidimessage?.({ data: Uint8Array.from(bytes) }));
  output.send = (data) => {
    const d = Array.from(data);
    if ((d[0] & 0xf0) === 0xb0) {
      if (d[1] === 99) page = d[2];
      else if (d[1] === 98) number = d[2];
      else if (d[1] === 6) high = d[2];
      else if (d[1] === 38) values.set(page * 128 + number, high * 128 + d[2]);
      else if (d[1] === 47) perf = d[2];
      else if (d[1] >= 50 && d[1] <= 54 && d[2] > 0) {
        slot = d[1] - 49;
        values = new Map(); // another rig has its own settings
      }
      return;
    }
    if (d[0] !== 0xf0 || d[1] !== 0 || d[2] !== 0x20 || d[3] !== 0x33) return;
    if (d[6] === 0x01 && d.length === 13) values.set(d[8] * 128 + d[9], d[10] * 128 + d[11]);
    if (d[6] === 0x41 && d.length === 11) {
      const v = values.get(d[8] * 128 + d[9]) ?? MID;
      reply([0xf0, 0, 0x20, 0x33, d[4], d[5], 0x01, 0, d[8], d[9], v >> 7, v & 127, 0xf7]);
    }
    if (d[6] === 0x43) reply([0xf0, 0, 0x20, 0x33, d[4], d[5], 0x03, ...d.slice(7, -1), ...[...rig()].map((c) => c.charCodeAt(0)), 0, 0xf7]);
  };
  return {
    inputs: new Map([[input.id, input]]),
    outputs: new Map([[output.id, output]]),
    sysexEnabled: true,
    onstatechange: null,
  };
}

export function initDemo(): void {
  const box = $in('demo');
  const on = demoActive();
  box.checked = on;
  // Both ways start from a fresh page: no real MIDI access, scan or send of before can go on behind the demo,
  // and nothing of the simulation is left after it.
  box.onchange = () => {
    // the reload would drop a running send or scan without a word
    if (dev().busy()) {
      box.checked = on;
      setStatus('midiStatus', t('demo.busy'), 'err');
      return;
    }
    if (!setDemo(box.checked)) {
      box.checked = false;
      setStatus('midiStatus', t('demo.cannot'), 'err');
      return;
    }
    location.reload();
  };
  if (!on) return;
  const stage = simulatedStage();
  try {
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => stage });
  } catch {
    setDemo(false);
    box.checked = false;
    setStatus('midiStatus', t('demo.cannot'), 'err');
    return;
  }
  document.body.classList.add('demo');
  applyDevice();
  $('midiBtn').click();
}

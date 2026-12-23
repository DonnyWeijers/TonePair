// Demo device: a simulated Kemper Profiler Stage behind navigator.requestMIDIAccess, so the whole flow (connect,
// diagnosis, rig scan, send with read-back, live changes) can be tried without hardware, in any browser and in the
// iOS app. Nothing leaves the page. The simulation is in devices/kemper-demo.ts.

import { $, $in, demoActive, setDemo, setStatus } from './lib/dom.ts';
import { simulatedStage } from './devices/kemper-demo.ts';
import { dev } from './ui/devices/index.ts';
import { applyDevice } from './ui/shell.ts';
import { t } from './i18n/index.ts';

export function initDemo(): void {
  const box = $in('demo');
  const on = demoActive();
  box.checked = on;
  // Both ways start from a fresh page: no real MIDI access, scan or send of before can go on behind the demo,
  // and nothing of the simulation is left after it.
  box.onchange = () => {
    // the reload would drop a running send or scan (the switch is off then: renderChip)
    if (dev().busy()) {
      box.checked = on;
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

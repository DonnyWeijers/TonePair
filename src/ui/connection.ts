// The connection as one state for the chip and the device sheet (chip.ts), and the choice of a device from elsewhere on the page.

import { $, $in, $sel } from '../lib/dom.ts';
import { dev, DEVICES } from './devices/index.ts';
import type { Link, Step } from '../devices/device.ts';

export interface ConnectionState {
  /** How far the connection is. */
  link: Link;
  /** Whether the device's status line reads as fine ('ok'), wrong ('err') or neutral (''). */
  kind: 'ok' | 'err' | '';
  steps: Step[];
  /** What to check when the device does not show up. */
  help: string[];
  /** The rig or tone the page sends to, as on the device chip. */
  target: string;
  /** The simulated Stage is on: it is a Kemper, so with another device chosen nothing is simulated. */
  demo: boolean;
}

export function connectionState(): ConnectionState {
  const d = dev();
  const status = $(d.statusId).classList;
  return {
    link: d.link(),
    kind: status.contains('ok') ? 'ok' : status.contains('err') ? 'err' : '',
    steps: d.steps(),
    help: d.help(),
    target: d.targetLabel(),
    demo: d.id === 'kemper' && $in('demo').checked,
  };
}

/** Chooses a device through the page's own list; false when it cannot be changed now. */
export function chooseDevice(id: string): boolean {
  if (!Object.hasOwn(DEVICES, id) || $sel('devSel').disabled || dev().busy()) return false;
  if ($sel('devSel').value !== id) {
    $sel('devSel').value = id;
    $sel('devSel').dispatchEvent(new Event('change'));
  }
  return true;
}

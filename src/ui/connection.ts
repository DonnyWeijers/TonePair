// The connection as one state with two renderers: the chip and the device sheet of the page (chip.ts), and the iOS
// app's native bar and sheet (native.ts, ios/TonePairWeb/Sources/ConnectionView.swift). Actions go through the page's
// own controls, so the device code and its safety checks are the same everywhere.

import { $, $btn, $in, $sel } from '../lib/dom.ts';
import { dev, DEVICES } from './devices/index.ts';
import type { Link, Step } from '../devices/device.ts';
import { openSheet } from './sheet.ts';

/** What the connection screens show. Sent to the app as { op: 'connection', state } whenever it changes. */
export interface ConnectionState {
  device: string;
  devices: { id: string; name: string }[];
  /** How far the connection is. */
  link: Link;
  /** The device's status line, and whether it reads as fine ('ok'), wrong ('err') or neutral (''). */
  status: string;
  kind: 'ok' | 'err' | '';
  /** The page's connect button for this device while it can be pressed, else null (nothing to connect). */
  connect: string | null;
  steps: Step[];
  /** What to check when the device does not show up. */
  help: string[];
  /** The rig or tone the page sends to, as on the device chip. */
  target: string;
  targetReady: boolean;
  /** Rigs to choose from (empty when the device has none) and the chosen one. */
  targets: { id: string; label: string }[];
  targetId: string;
  /** A send, scan or read runs: the device, the rig and the demo cannot be changed now. */
  busy: boolean;
  /** The page's own sheet has more for this device (rig tools, Advanced). */
  more: boolean;
  /** The simulated Stage (Kemper only): whether it is on, and whether it may be switched now. */
  demo: { on: boolean; available: boolean };
}

/** Choose a device, press connect, choose a rig, switch the demo on or off; `more` opens the page's own device sheet. */
export type ConnectionAction =
  | { op: 'device'; id: string }
  | { op: 'connect' }
  | { op: 'target'; id: string }
  | { op: 'demo'; on: boolean }
  | { op: 'more' };

/** The controls sit in a closed sheet, so whether one is drawn says nothing: a disabled one, and any while the
 *  device is busy, cannot be used. */
const usable = (el: HTMLInputElement | HTMLButtonElement): boolean => !el.disabled && !dev().busy();

function connectButton(): HTMLButtonElement | null {
  const id = ({ kemper: 'midiBtn', fx100: 'fxBtn', midi: 'ccBtn' } as Record<string, string>)[dev().id];
  const b = id ? $btn(id) : null;
  return b && usable(b) ? b : null;
}

export function connectionState(): ConnectionState {
  const d = dev();
  const status = $(d.statusId);
  const demo = $in('demo');
  return {
    device: d.id,
    devices: Object.values(DEVICES).map((x) => ({ id: x.id, name: x.name })),
    link: d.link(),
    status: (status.textContent || '').trim(),
    kind: status.classList.contains('ok') ? 'ok' : status.classList.contains('err') ? 'err' : '',
    connect: connectButton()?.textContent?.trim() || null,
    steps: d.steps(),
    help: d.help(),
    target: d.targetLabel(),
    targetReady: d.targetReady(),
    targets: d.targets(),
    targetId: d.target(),
    busy: d.busy(),
    more: d.canSend() && !d.preset,
    // the simulation is a Kemper: with another device chosen, nothing is simulated
    demo: { on: d.id === 'kemper' && demo.checked, available: d.id === 'kemper' && usable(demo) },
  };
}

/** Does what was asked through the page's own controls; false when the page cannot do it now. */
export function connectionAction(a: ConnectionAction): boolean {
  if (a.op === 'device') {
    if (!Object.hasOwn(DEVICES, a.id) || $sel('devSel').disabled || dev().busy()) return false;
    if ($sel('devSel').value !== a.id) {
      $sel('devSel').value = a.id;
      $sel('devSel').dispatchEvent(new Event('change'));
    }
    return true;
  }
  if (a.op === 'connect') {
    const b = connectButton();
    b?.click();
    return !!b;
  }
  if (a.op === 'target') return dev().chooseTarget(a.id);
  if (a.op === 'demo') {
    const box = $in('demo');
    if (box.checked === a.on) return true;
    if (dev().id !== 'kemper' || !usable(box)) return false;
    box.click(); // the page reloads into or out of the demo
    return true;
  }
  if (a.op === 'more') {
    if (!dev().canSend() || dev().preset) return false; // the sheet would be empty
    openSheet('device', 'target');
    return true;
  }
  return false;
}

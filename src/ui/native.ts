// The iOS app's native connection screen (#29, App Review guideline 4.2): device choice, connection status, connect
// and the demo in SwiftUI (ios/ToneMatch/Sources/ConnectionView.swift), next to the page. The page stays in charge:
// it reports what it shows to the app, and the app's actions go through the page's own controls, so the device
// code and its safety checks are the same as on the web.

import { $, $btn, $in, $sel } from '../lib/dom.ts';
import { APP } from '../lib/env.ts';
import { dev, DEVICES } from '../devices/index.ts';

/** What the app's connection screen shows. Sent to the app as { op: 'connection', state } whenever it changes. */
export interface ConnectionState {
  device: string;
  devices: { id: string; name: string }[];
  /** The device's status line, and whether it reads as fine ('ok'), wrong ('err') or neutral (''). */
  status: string;
  kind: 'ok' | 'err' | '';
  /** The page's connect button for this device while it can be pressed, else null (nothing to connect). */
  connect: string | null;
  /** The rig or tone the page sends to, as in its top bar. */
  target: string;
  targetReady: boolean;
  /** The simulated Stage (Kemper only): whether it is on, and whether the app may offer it now. */
  demo: { on: boolean; available: boolean };
}

/** An app action: choose a device, press connect, switch the demo on or off. */
export type ConnectionAction = { op: 'device'; id: string } | { op: 'connect' } | { op: 'demo'; on: boolean };

const shown = (el: HTMLElement): boolean => el.getClientRects().length > 0 && !el.closest('[hidden], [inert]');
const usable = (el: HTMLInputElement | HTMLButtonElement): boolean => shown(el) && !el.disabled;

function connectButton(): HTMLButtonElement | null {
  const id = ({ kemper: 'midiBtn', fx100: 'fxBtn' } as Record<string, string>)[dev().id];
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
    status: (status.textContent || '').trim(),
    kind: status.classList.contains('ok') ? 'ok' : status.classList.contains('err') ? 'err' : '',
    connect: connectButton()?.textContent?.trim() || null,
    target: d.targetLabel(),
    targetReady: d.targetReady(),
    demo: { on: demo.checked, available: d.id === 'kemper' && usable(demo) },
  };
}

/** Does what the app asked through the page's own controls; false when the page cannot do it now. */
export function connectionAction(a: ConnectionAction): boolean {
  if (a.op === 'device') {
    if (!Object.hasOwn(DEVICES, a.id) || $sel('devSel').disabled) return false;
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
  if (a.op === 'demo') {
    const box = $in('demo');
    if (box.checked === a.on) return true;
    if (dev().id !== 'kemper' || !usable(box)) return false;
    box.click(); // the page reloads into or out of the demo
    return true;
  }
  return false;
}

export function initNative(): void {
  const native = window.webkit?.messageHandlers?.tmApp;
  if (!APP || !native) return;
  let last = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const post = () => {
    timer = undefined;
    const state = connectionState();
    const json = JSON.stringify(state);
    if (json === last) return;
    last = json;
    native.postMessage({ op: 'connection', state }).catch(() => {}); // an older app does not know this message
  };
  // the page changes often (the spectrum, every knob move): read its state at most every 150 ms
  const soon = () => { timer ??= setTimeout(post, 150) };
  new MutationObserver(soon).observe(document.body, {
    subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'disabled', 'inert'],
  });
  window.ToneMatchNative = Object.freeze({ connection: (a: ConnectionAction) => connectionAction(a) });
  post();
}

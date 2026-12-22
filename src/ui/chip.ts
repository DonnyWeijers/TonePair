// The device chip in the top bar and the parts of the device sheet that follow the connection: its state in words, the
// numbered steps and the help. It renders connectionState(); the controls in the sheet belong to the device modules.

import { $, $in } from '../lib/dom.ts';
import { APP } from '../lib/env.ts';
import { t, type Key } from '../i18n/index.ts';
import { dev } from './devices/index.ts';
import { connectionState } from './connection.ts';
import { openSheet } from './sheet.ts';

/** Opens the place to connect a device; `at` is the part to show ('target': choose a rig). In the iOS app connecting is
 *  in the app's own sheet; the rig and its tools are in the page's sheet too. */
export function openDevice(at?: 'target'): void {
  const native = window.webkit?.messageHandlers?.tmApp;
  if (APP && native && !at) {
    native.postMessage({ op: 'openConnection' }).catch(() => {});
    return;
  }
  openSheet('device', at);
}

const STATE: Record<string, Key> = { none: 'conn.state.none', off: 'conn.state.off', target: 'conn.state.target', ready: 'conn.state.ready' };
const SPOKEN: Partial<Record<string, Key>> = { target: 'chip.pick', ready: 'chip.on' };

/** Only writes what changed: the page's MutationObserver asks for a render on every change. */
const put = <T extends object, K extends keyof T>(el: T, p: K, v: T[K]): void => {
  if (el[p] !== v) el[p] = v;
};

let listed = '';

export function renderChip(): void {
  const d = dev();
  const s = connectionState();
  const wrong = s.kind === 'err' && d.errorLed();
  const led = 'led' + (wrong ? ' err' : s.link === 'ready' ? ' ok' : s.link === 'target' ? ' on' : '');
  put($('chipLed'), 'className', led);
  put($('sheetLed'), 'className', led);
  put($('chipName'), 'textContent', d.pill);
  // connected: the rig or tone; else that there is no connection. "By hand" needs nothing after it.
  const target = s.link === 'target' || s.link === 'ready' ? s.target : d.canSend() ? t('chip.off') : d.id === 'manual' || d.preset ? '' : t('chip.none');
  put($('chipTarget'), 'textContent', target);
  put($('chipSep'), 'hidden', !target);
  // the lamp in words; without a connection the chip's own text already says so
  const spoken = wrong ? 'chip.error' : SPOKEN[s.link];
  const choose = !wrong && s.link === 'target' && d.chooseText;
  put($('chipState'), 'textContent', spoken ? ', ' + (choose ? `${t('chip.on')}, ${choose}` : t(spoken)) : '');
  put($in('demo'), 'disabled', d.busy()); // it reloads the page
  put($('sheetState'), 'textContent', choose && !d.busy() ? `${t('conn.state.ready')}. ${choose}` : t(d.busy() ? 'conn.state.busy' : STATE[s.link]));

  // connected: the steps are done, Connect steps back and the demo is no longer the way in
  const linked = s.link === 'target' || s.link === 'ready';
  for (const id of ['midiBtn', 'fxBtn', 'ccBtn']) $(id).classList.toggle('alt', linked);
  put($('demoPart'), 'hidden', linked && !s.demo.on);

  // the steps: done up to the one that is asked for now; no steps where nothing can be connected
  const steps = s.link === 'none' ? [] : s.steps;
  const now = s.link === 'ready' ? steps.length : s.link === 'target' ? steps.length - 1 : 0;
  const key = JSON.stringify([steps, now, s.help, s.link === 'none']);
  if (key === listed) return;
  listed = key;
  $('devSteps').replaceChildren(...steps.map((x, i) => {
    const li = document.createElement('li');
    li.className = i < now ? 'done' : i === now ? 'now' : '';
    if (i === now) li.setAttribute('aria-current', 'step');
    const title = document.createElement('b');
    title.textContent = x.title;
    const body = document.createElement('span');
    body.textContent = x.body;
    li.append(title, body);
    return li;
  }));
  $('devSteps').hidden = now >= steps.length;
  $('devHelp').hidden = s.link === 'none' || !s.help.length;
  $('devHelpList').replaceChildren(...s.help.map((x) => {
    const li = document.createElement('li');
    li.textContent = x;
    return li;
  }));
}

export function initChip(): void {
  $('devChip').onclick = () => openDevice();
}

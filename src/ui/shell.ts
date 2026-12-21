// Device choice, the top bar lamps and the version in the footer.

import { $, $btn, $in, $sel } from '../lib/dom.ts';
import { APP } from '../lib/env.ts';
import { t } from '../i18n/index.ts';
import { chooseDevice, dev, DEVICES, noteText, readyText } from '../devices/index.ts';
import { app } from '../state.ts';
import { buildKnobs } from './knobs.ts';
import { paintPart } from './part.ts';

/** Status texts as the page has them before a device says why it cannot send: put back when it can again. */
const idle: Record<string, string> = {};
const shown: Record<string, string> = {};
/** Whether the values on the page are shaped for the player's own amp (a device's `fold`). */
let shaped = false;

/** Applies the chosen device. Also called when what the browser can do changed (the demo device). */
export function applyDevice(): void {
  const d = dev();
  const b = document.body;
  b.classList.toggle('dev-fx100', d.id === 'fx100');
  b.classList.toggle('dev-kemper', d.id !== 'fx100');
  b.classList.toggle('dev-manual', d.id === 'manual');
  $sel('devSel').value = d.id;
  $('brandSub').textContent = t('brand.for', { name: d.name });
  $('pillMidiT').textContent = d.pill;
  $('sendBtn').textContent = d.sendLabel;
  const ok = d.canSend();
  b.classList.toggle('nomidi', !ok);
  $btn('sendBtn').disabled = !ok;
  $in('live').disabled = !ok;
  for (const x of Object.values(DEVICES)) x.buttons(ok);
  const status = $(d.statusId);
  idle[d.statusId] ??= status.textContent || '';
  if (!ok) {
    status.className = 'status';
    status.textContent = shown[d.statusId] = d.noSendText();
  } else if (status.textContent === shown[d.statusId]) status.textContent = idle[d.statusId];
  const adapts = !!d.adapts?.();
  if (app.cur && !$('result').hidden) {
    // shaped values are worked out again when the device (and so the shaping) changes; others only get new knobs
    if (adapts || shaped) document.dispatchEvent(new Event('tonematch:refill'));
    else buildKnobs();
    paintPart();
    $('fx').textContent = noteText();
    $('aiStatus').textContent = readyText();
  }
  shaped = adapts;
  syncTop();
}

/** Only writes what changed (the MutationObserver would otherwise trigger itself). */
function syncTop(): void {
  const set = <T extends object, K extends keyof T>(el: T, p: K, v: T[K]) => {
    if (el[p] !== v) el[p] = v;
  };
  const d = dev();
  const m = $(d.statusId).className;
  const a = $('audSt').className;
  set($('ledMidi'), 'className', 'led' + (m.includes('ok') ? ' ok' : m.includes('err') && d.errorLed() ? ' err' : ''));
  set($('ledAudio'), 'className', 'led' + (a.includes('ok') ? ' ok' : a.includes('err') ? ' err' : ''));
  set($('rigPillT'), 'textContent', d.targetLabel());
  set($('ledRig'), 'className', 'led' + (d.targetReady() ? ' on' : ''));
  set($('emptyState'), 'hidden', !$('result').hidden);
}

export function initShell(): void {
  $('sendBtn').onclick = () => dev().send();
  $('devSel').onchange = async () => {
    for (const x of Object.values(DEVICES)) await x.release();
    chooseDevice($sel('devSel').value);
    applyDevice();
  };
  applyDevice();

  // Version from <meta name="version">, the same as the git tag
  const v = document.querySelector<HTMLMetaElement>('meta[name="version"]')?.content || '';
  const a = $<HTMLAnchorElement>('ver');
  a.textContent = 'ToneMatch ' + (v ? 'v' + v : t('foot.noVersion'));
  a.href = 'https://github.com/DonnyWeijers/tonematch/' + (v ? 'releases/tag/v' + v : 'releases');
  a.title = t('foot.releaseNotes');

  // In the app: no home-screen tips or offline download (web-only); the native log (devices, MIDI ports) to the pasteboard, for a bug report.
  document.documentElement.classList.toggle('in-app', APP);
  const native = window.webkit?.messageHandlers?.tmApp;
  if (APP && native) {
    $('appLogRow').hidden = false;
    $('appLogBtn').onclick = async () => {
      try {
        const n = await native.postMessage({ op: 'copyLog' });
        $('appLogStatus').textContent = t('appLog.copied', { n: String(n) });
      } catch (e) {
        $('appLogStatus').textContent = t('appLog.failed', { error: (e as Error).message });
      }
    };
  }

  // The send bar grows with a long result on a phone: what it covers is kept clear when the page scrolls to a focused control.
  const bar = document.querySelector('#result .bar');
  if (bar && typeof ResizeObserver !== 'undefined')
    new ResizeObserver(() => document.documentElement.style.setProperty('--bar-h', Math.ceil(bar.getBoundingClientRect().height) + 'px')).observe(bar);

  new MutationObserver(syncTop).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  document.addEventListener('tonematch:top', syncTop);
  $('rigSel').addEventListener('change', syncTop);
  syncTop();
}

// Device choice, the top bar lamps and the version in the footer.

import { $, $btn, $in, $sel } from '../lib/dom.ts';
import { chooseDevice, dev, DEVICES, readyText } from '../devices/index.ts';
import { app } from '../state.ts';
import { buildKnobs } from './knobs.ts';

function applyDevice(): void {
  const d = dev();
  const b = document.body;
  b.classList.toggle('dev-fx100', d.id === 'fx100');
  b.classList.toggle('dev-kemper', d.id !== 'fx100');
  $sel('devSel').value = d.id;
  $('brandSub').textContent = 'voor ' + d.name;
  $('pillMidiT').textContent = d.pill;
  $('sendBtn').textContent = d.sendLabel;
  const ok = d.canSend();
  b.classList.toggle('nomidi', !ok);
  $btn('sendBtn').disabled = !ok;
  $in('live').disabled = !ok;
  for (const x of Object.values(DEVICES)) x.buttons(ok);
  if (!ok) $(d.statusId).textContent = d.noSendText();
  if (app.cur && !$('result').hidden) {
    buildKnobs();
    $('fx').textContent = d.noteText();
    $('aiStatus').textContent = readyText();
  }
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
  a.textContent = 'ToneMatch ' + (v ? 'v' + v : '(versie onbekend)');
  a.href = 'https://github.com/DonnyWeijers/tonematch/' + (v ? 'releases/tag/v' + v : 'releases');
  a.title = 'Release-notities op GitHub';

  new MutationObserver(syncTop).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  document.addEventListener('tonematch:top', syncTop);
  $('rigSel').addEventListener('change', syncTop);
  syncTop();
}

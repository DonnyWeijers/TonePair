// The action bar under the tone: one main button that follows the connection and the last send (action.ts), the chip with
// the result of the send, which opens the check table, and what is left to do after a send that did not finish.
//
// Every button has one job. A send starts only from a button that says "Send", through Device.send() or
// Device.sendOld(), which check the rig or read the live tone first.

import { $, $btn, $sel } from '../lib/dom.ts';
import { t } from '../i18n/index.ts';
import { dev } from './devices/index.ts';
import { actionState, mainOf } from './action.ts';
import { openDevice } from './chip.ts';
import { app, fxType, vals } from '../state.ts';
import { sameSound } from '../tone/library.ts';
import type { SavedTone } from '../tone/suggest.ts';
import { keepType } from './result.ts';
import { closeSheet, openedSheet, openSheet } from './sheet.ts';
import { hasReport, keepResult, lastSend } from './verification.ts';

/** Only writes what changed: the page's MutationObserver asks for a render on every change. */
export const put = <T extends object, K extends keyof T>(el: T, p: K, v: T[K]): void => {
  if (el[p] !== v) el[p] = v;
};

export function renderBar(): void {
  const d = dev();
  // a preset file needs no connection: the button is always there to press
  const link = d.preset ? 'ready' : d.link();
  const sent = lastSend();
  const state = actionState(link, sent);
  const { op, label } = mainOf(state, link, sent.kind === 'unconfirmed' && sent.kept);
  const sends = op === 'send' || op === 'wait';
  const links = op === 'connect' || op === 'target';
  const bar = $('actionBar');
  if (bar.dataset.state !== state) bar.dataset.state = state;

  // before the buttons change: a button that goes away under the focus hands it to the new main button
  const main = $(sends ? 'sendBtn' : links ? 'linkBtn' : 'checkBtn');
  const focused = document.activeElement;
  put($('sendBtn'), 'textContent', sends && label ? t(label) : d.sendLabel);
  put($('sendBtn'), 'hidden', !sends);
  if (links && label) put($('linkBtn'), 'textContent', (op === 'target' && d.chooseText) || t(label));
  put($('linkBtn'), 'hidden', !links);
  // a browser that cannot send: the main button is the one on that card (fail.ts)
  $('checkBtn').classList.toggle('alt', op !== 'check' || !$('noSend').hidden);

  // what the read-back said
  put($('sentChip'), 'hidden', !hasReport());
  if (sent.kind === 'verified' || sent.kind === 'unconfirmed') {
    const total = sent.kind === 'verified' ? sent.ok : sent.total;
    put($('sentT'), 'textContent', t(sent.kind === 'verified' ? 'bar.verified' : 'bar.partly', { ok: sent.ok, total }) +
      (sent.skipped ? t('bar.skipped', { n: sent.skipped }) : ''));
    put($('sentLed'), 'className', 'led ' + (sent.kind === 'verified' ? 'ok' : 'on'));
  } else if (openedSheet() === 'check') closeSheet(); // the check was of the tone before a change
  put($('keepBtn'), 'hidden', !(state === 'unconfirmed' && op === 'send'));

  put($('lostNote'), 'hidden', state !== 'lost');
  if (sent.kind === 'stopped') put($('lostNote'), 'textContent', lostText());
  put($('undoBtn'), 'hidden', !(state === 'lost' && d.canSendOld?.()));

  if (focused instanceof HTMLElement && focused.hidden && bar.contains(focused)) main.focus({ preventScroll: true });
}

/** How much of a send that stopped partway went out. */
export function lostText(): string {
  const sent = lastSend();
  return sent.kind === 'stopped' && sent.written ? t('bar.lost', { n: sent.written, total: sent.total }) : '';
}

/** The device and its target, to notice that it is another one. */
export const targetNow = (): string => [dev().id, dev().targetKey?.() ?? dev().targetLabel()].join('|');

/** The tone that was sent last, and to which target: what the device plays until the next send. */
let heard: { target: string; title: string; tone: SavedTone } | undefined;
const cardTone = (): SavedTone => ({ category: $sel('cat').value, params: { ...vals }, types: { ...fxType } });

/** What the device plays as far as the page knows: the song sent last, and whether that is the tone on the card.
 *  Undefined after a send that stopped or a change on the device, and for another target. */
export function onDevice(): { title: string; same: boolean } | undefined {
  if (heard?.target !== targetNow()) return undefined;
  return { title: heard.title, same: sameSound(heard.tone, cardTone()) };
}

/** Whether the send ran: false when the device refused it before it started. */
async function send(path: () => Promise<void> | undefined): Promise<boolean> {
  const before = lastSend();
  const tone = cardTone();
  const title = app.cur?.song ?? '';
  // disabling the button for the send drops the focus
  const had = $('actionBar').contains(document.activeElement);
  await path();
  const status = $('sendStatus');
  const sent = lastSend();
  const ran = sent !== before;
  if (ran && (sent.kind === 'verified' || sent.kind === 'unconfirmed' || sent.kind === 'unchecked')) heard = { target: targetNow(), title, tone };
  else if (ran && sent.kind === 'stopped') heard = undefined; // also with nothing written: it may be another rig
  // a failed send leaves no report; a preset file has none, its status says whether it was made
  if (hasReport() || sent.kind === 'unchecked' || (dev().preset && status.classList.contains('ok'))) keepType();
  $('checkSum').textContent = status.textContent;
  // a verified send is the chip; its full text is in the check sheet, until something else is said here
  if (lastSend().kind === 'verified' && status.classList.contains('ok')) status.classList.add('sent');
  if (had && document.activeElement === document.body)
    ['sendBtn', 'linkBtn', 'checkBtn'].map($btn).find((b) => !b.hidden && !b.disabled)?.focus({ preventScroll: true });
  return ran;
}

/** The one send of a tone, for the action bar and for the playing view: Device.send(), which checks the target first.
 *  `only`: the target the player agreed to (Device.send). The event says whether it ran. */
export async function sendTone(only?: string): Promise<void> {
  const ran = await send(() => dev().send(only));
  document.dispatchEvent(new CustomEvent('tonematch:sent', { detail: ran }));
}

export function initBar(): void {
  $('sendBtn').onclick = () => void sendTone();
  document.addEventListener('tonematch:device', () => { heard = undefined; });
  $('undoBtn').onclick = () => void send(() => dev().sendOld?.());
  $('linkBtn').onclick = () => openDevice(dev().link() === 'target' ? 'target' : undefined);
  $('keepBtn').onclick = keepResult;
  $('sentChip').onclick = () => openSheet('check');
  // sending the same tone once more, such as after another rig was chosen on the Stage itself
  $('againBtn').onclick = () => {
    closeSheet();
    if (!$btn('sendBtn').disabled) void sendTone();
  };
}

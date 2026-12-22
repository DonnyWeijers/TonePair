// Playing a setlist: one song at a time in large type, with Previous and Next for a foot or a page-turner pedal.
//
// Next and Previous only show the tone. "Send as I go" makes them send it too, and then they say Send. It is off when a
// setlist starts, asks before it goes on, naming the target, and goes off by itself as soon as anything is not as it
// was (autoOff in action.ts). Every send is sendTone(), the same as the action bar's: Device.send(), which checks the
// rig or reads the live tone first and reads the values back.

import { $, $btn, $in, $sel, announce } from '../lib/dom.ts';
import { keepAwake } from '../lib/awake.ts';
import { t, type Key } from '../i18n/index.ts';
import type { DeviceChange } from '../devices/device.ts';
import { dev } from './devices/index.ts';
import { vals } from '../state.ts';
import { CATS, isCategory } from '../tone/data.ts';
import { CORE } from '../tone/chain.ts';
import { cardSong, toneOf, type Setlist } from '../tone/setlist.ts';
import { actionState, autoOff, mainOf, type AutoOff } from './action.ts';
import { lostText, onDevice, put, sendTone, targetNow } from './bar.ts';
import { openDevice } from './chip.ts';
import { fmt } from './knobs.ts';
import { el } from './list.ts';
import { goBack } from './nav.ts';
import { playSong, sending } from './result.ts';
import { tones } from './saved.ts';
import { songFacts, songTitle } from './setlists.ts';
import { openSheet } from './sheet.ts';
import { hasReport, lastSend } from './verification.ts';
import { playing, show } from './view.ts';

interface Playing {
  set: Setlist;
  at: number;
  /** The songs that were sent and read back completely. */
  sent: Set<number>;
  /** The guitar that was chosen at the start, for the songs without a saved tone. */
  guitar: string;
  /** Id of the device the song on the card was loaded for. */
  device: string;
  /** "Send as I go": the target it was turned on for, or undefined while it is off. */
  armed?: string;
  /** The target the question names, while it is open. */
  asked?: string;
  /** Why it went off, or cannot go on. */
  note: string;
  /** The device's own words for a send that did not get as far as a result. */
  failed: string;
}

let now: Playing | undefined;

const OFF: Record<AutoOff, Key> = { link: 'play.off.link', target: 'play.off.target', unconfirmed: 'play.off.unconfirmed', stopped: 'play.off.stopped', end: 'play.off.end' };

/** Whether this device can be sent to from here at all: not one that is set by hand or with a file. */
const sends = (): boolean => dev().canSend() && !dev().preset && dev().link() !== 'none';

/** A send runs, or the device is busy with something else: nothing may change what is on the card. */
const locked = (): boolean => sending() || lastSend().kind === 'sending' || dev().busy();

/** Turns "Send as I go" off when something is not as it was when it was turned on. `ran`: right after a send, whether it
 *  ran. True when it is off. */
function checkAuto(ran?: boolean): boolean {
  if (!now || now.armed === undefined) return true;
  // while the device is busy its target can be between two names; a send checks it by itself
  const target = dev().busy() ? now.armed : targetNow();
  const why = autoOff({ playing: playing(), link: dev().link(), armed: now.armed, target, sent: ran === false ? { kind: 'idle' } : lastSend(), ended: ran !== undefined });
  if (!why) return false;
  turnOff(why);
  return true;
}

function turnOff(why: AutoOff): void {
  if (now?.armed === undefined) return;
  now.armed = undefined;
  now.note = t(OFF[why]);
  announce([t('play.autoOff'), now.note].join(' '), true);
}

/** The device said that something is not as it was. A value turned on the device itself is the player's own doing. */
function deviceChange(what: DeviceChange): void {
  if (!now) return;
  now.asked = undefined;
  if (what !== 'other') turnOff(what);
  renderPlay();
}

/** Puts the song on the card. Nothing is sent. */
function load(at: number, say = true): void {
  if (!now) return;
  now.at = at;
  now.failed = '';
  now.asked = undefined;
  const song = now.set.songs[at];
  const tone = toneOf(song, tones(), now.guitar, dev().id);
  playSong(cardSong(song), tone, tone?.guitar ?? now.guitar);
  if (say) announce([t('play.pos', { n: at + 1, total: now.set.songs.length }), songTitle(song)].join(': '));
}

/** Previous and Next, from the buttons and the keys. A press while a send runs does nothing, also not later. */
async function step(by: -1 | 1): Promise<void> {
  if (!now || !playing() || locked() || !now.set.songs[now.at + by]) return;
  const auto = !checkAuto();
  load(now.at + by);
  // the new song can have changed the target (the automatic rig choice)
  if (auto && !checkAuto()) await sendNow();
  else renderPlay();
}

/** Next or Previous from outside the page (shortcuts.ts), with what came of it in words. */
export async function stepTo(by: -1 | 1): Promise<{ ok: boolean; text: string }> {
  if (!now || !playing()) return { ok: false, text: t('short.noSet') };
  if (locked()) return { ok: false, text: t('short.busy') };
  if (!now.set.songs[now.at + by]) return { ok: false, text: t(by > 0 ? 'short.last' : 'short.first') };
  const armed = now.armed !== undefined;
  await step(by);
  if (!now) return { ok: false, text: t('short.noSet') };
  const song = [songTitle(now.set.songs[now.at]), t('play.pos', { n: now.at + 1, total: now.set.songs.length })].join('. ') + '.';
  if (!armed) return { ok: true, text: song + ' ' + t('short.notSent') };
  const kind = lastSend().kind;
  const ok = (kind === 'verified' || kind === 'unchecked') && !now.failed;
  return { ok, text: [song, ok ? t(kind === 'unchecked' ? 'short.sentOnly' : 'short.sent', { target: dev().targetLabel() }) : now.failed || lostText() || now.note || t('short.unconfirmed')].join(' ') };
}

async function sendNow(): Promise<void> {
  if (!now || locked()) return;
  now.failed = '';
  now.asked = undefined;
  const had = document.activeElement?.id;
  await sendTone(now.armed === undefined ? undefined : dev().targetKey?.());
  // the send made the view inert, which drops the focus
  if (now && had && document.activeElement === document.body) {
    const back = [had, 'playNext', 'playPrev'].map((id) => document.getElementById(id)).find((x) => x && !x.hidden && !(x as HTMLButtonElement).disabled && $('play').contains(x));
    back?.focus({ preventScroll: true });
  }
}

/** After every send, also one from the check sheet. */
function sent(ran: boolean): void {
  if (!now) return;
  const kind = lastSend().kind;
  if (ran && (kind === 'verified' || kind === 'unchecked')) now.sent.add(now.at);
  now.failed = ran && (hasReport() || kind === 'unchecked') ? '' : ($('sendStatus').textContent ?? '');
  checkAuto(ran);
  renderPlay();
}

function core(): void {
  const groups = Object.values(dev().groups());
  const box = $('playCore');
  const cells = CORE.flatMap((k) => {
    const label = groups.find((g) => k in g.p)?.p[k][1];
    return label ? [[label, fmt(vals[k])]] : [];
  });
  const key = JSON.stringify(cells);
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.replaceChildren(...cells.map(([label, value]) => {
    const cell = el('div');
    cell.append(el('dt', '', label), el('dd', '', value));
    return cell;
  }));
}

/** What the device plays, or what became of the send. */
function status(state: string): { text: string; kind: '' | 'ok' | 'err' } {
  if (!now) return { text: '', kind: '' };
  const s = lastSend();
  const device = dev().sendTo;
  if (state === 'sending') return { text: $('sendStatus').textContent ?? '', kind: '' };
  if (state === 'lost') return { text: [now.failed, lostText()].filter(Boolean).join(' '), kind: 'err' };
  if (now.failed) return { text: now.failed, kind: 'err' };
  if (state === 'off') return { text: t('play.notLinked'), kind: '' };
  if (state === 'target') return { text: dev().chooseText ?? t('play.noTarget'), kind: '' };
  if (s.kind === 'verified') return { text: t('play.sent', { target: dev().targetLabel(), n: s.ok }) + (s.skipped ? t('bar.skipped', { n: s.skipped }) : ''), kind: 'ok' };
  if (s.kind === 'unchecked') return { text: $('sendStatus').textContent ?? '', kind: '' };
  if (s.kind === 'unconfirmed') return { text: t('bar.partly', { ok: s.ok, total: s.total }), kind: 'err' };
  const heard = onDevice();
  if (!heard) return { text: t('play.notSent'), kind: '' };
  return { text: t(heard.same ? 'play.already' : 'play.notSentStill', { device, song: heard.title }), kind: '' };
}

/** Follows the connection and the sends, like the action bar: called on every change of the page (shell.ts), so it only
 *  writes what is different. */
export function renderPlay(): void {
  if (!now || !playing()) return;
  checkAuto();
  if (now.device !== dev().id) {
    // another device: its own saved tone, and nothing was sent to it yet
    now.device = dev().id;
    now.sent.clear();
    load(now.at, false);
  }
  const { set, at } = now;
  const song = set.songs[at];
  const last = set.songs[at + 1] === undefined;
  put($('playPos'), 'textContent', t('play.pos', { n: at + 1, total: set.songs.length }));
  put($('playSong'), 'textContent', songTitle(song));
  put($('playArtist'), 'textContent', song.song ? song.artist : '');
  const type = $sel('cat').value;
  put($('playType'), 'textContent', isCategory(type) ? CATS[type] : '');
  core();

  const can = sends();
  const auto = now.armed !== undefined;
  const link = dev().link();
  const state = actionState(link, lastSend());
  const { op, label } = mainOf(state, link);
  const says = can ? status(state) : { text: t('play.byHand', { device: dev().short }), kind: '' as const };
  put($('playSt'), 'textContent', says.text);
  put($('playSt'), 'className', 'playst' + (says.kind ? ' ' + says.kind : ''));
  put($('playCheck'), 'hidden', !can || !hasReport());
  put($('playSend'), 'hidden', !can || op === 'check');
  put($('playSend'), 'textContent', label ? t(label) : dev().sendLabel);

  put($('playAutoRow'), 'hidden', !can);
  put($in('playAuto'), 'checked', auto);
  put($in('playAuto'), 'disabled', !auto && link !== 'ready');
  put($('playAutoN'), 'textContent', auto ? t(dev().unchecked ? 'play.autoOnOnly' : 'play.autoOn', { target: dev().targetLabel() }) : now.note || t('play.autoNote'));
  put($('playAsk'), 'hidden', now.asked === undefined);

  const next = set.songs[at + 1];
  const focused = document.activeElement; // a button that goes off at the end of the list hands the focus to the other
  put($btn('playPrev'), 'disabled', !at);
  put($('playPrevT'), 'textContent', t(auto ? 'play.sendPrev' : 'play.prev'));
  put($btn('playNext'), 'disabled', last);
  put($('playNext'), 'className', 'step' + (auto && !last ? '' : ' alt'));
  put($('playNextT'), 'textContent', t(last ? 'play.last' : auto ? 'play.sendNext' : 'play.next'));
  put($('playNextN'), 'textContent', last ? t('play.lastNote') : songTitle(next));

  if (last && at && focused === $('playNext')) $('playPrev').focus({ preventScroll: true });
  if (!at && !last && focused === $('playPrev')) $('playNext').focus({ preventScroll: true });

  [...$('playRows').children].forEach((li, n) => {
    const here = n === at;
    if (li.classList.contains('on') !== here) li.classList.toggle('on', here);
    if (li.hasAttribute('aria-current') !== here) li.toggleAttribute('aria-current', here);
    put(li.lastElementChild as HTMLElement, 'textContent', here ? t('play.now') : now!.sent.has(n) ? '✓' : '');
    const label = !here && now!.sent.has(n) ? t('play.wasSent') : '';
    if ((li.lastElementChild!.getAttribute('aria-label') ?? '') !== label) {
      if (label) {
        li.lastElementChild!.setAttribute('role', 'img');
        li.lastElementChild!.setAttribute('aria-label', label);
      } else {
        li.lastElementChild!.removeAttribute('role');
        li.lastElementChild!.removeAttribute('aria-label');
      }
    }
  });
}

/** Starts a setlist at its first song. */
export function play(set: Setlist): void {
  if (locked() || !set.songs.length) return;
  now = { set, at: 0, sent: new Set(), guitar: $sel('gtr').value, device: dev().id, failed: '', note: '' };
  $('playT').textContent = $('playListT').textContent = set.name;
  show('setlist');
  load(0);
  $('playRows').replaceChildren(...set.songs.map((x, n) => {
    const li = el('li', 'librow');
    const text = el('div', 'rowtext');
    text.append(el('b', '', songTitle(x)), songFacts(x));
    li.append(el('span', 'num', String(n + 1)), text, el('span', 'mark'));
    return li;
  }));
  keepAwake(true);
  renderPlay();
}

/** The view is left, by End, Back or a swipe. */
function ended(): void {
  checkAuto();
  const guitar = now?.guitar;
  now = undefined;
  keepAwake(false);
  // a saved tone chose its own guitar: back to the player's, and the card with it
  if (guitar !== undefined && $sel('gtr').value !== guitar) {
    $sel('gtr').value = guitar;
    $('gtr').dispatchEvent(new Event('change'));
  }
}

/** Turning the switch on only asks; the answer turns it on. */
function toggle(): void {
  if (!now || locked()) return renderPlay();
  now.note = '';
  if (now.armed !== undefined) now.armed = undefined;
  else if (now.asked !== undefined) now.asked = undefined;
  else if (dev().targetFixed?.() === false) {
    // the active rig changes with a footswitch, and the page would not know
    now.note = t('play.needsRig');
    announce(now.note, true);
  } else {
    now.asked = targetNow();
    $('playAskN').textContent = t(dev().unchecked ? 'play.askNoteOnly' : 'play.askNote');
    $('playAskT').textContent = t('play.ask', { target: dev().targetLabel() });
  }
  $in('playAuto').checked = now.armed !== undefined;
  renderPlay();
  if (now.asked !== undefined) $('playYes').focus();
}

function answer(yes: boolean): void {
  if (!now || now.asked === undefined) return;
  const armed = now.asked;
  now.asked = undefined;
  if (yes) {
    now.armed = armed;
    checkAuto();
  }
  renderPlay();
  $('playAuto').focus();
}

/** The keys of a page-turner pedal. Not while a dialog is open or a text is typed. */
function key(e: KeyboardEvent): void {
  if (!now || !playing() || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || document.querySelector('dialog[open]')) return;
  const by = e.key === 'ArrowRight' || e.key === 'PageDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'PageUp' ? -1 : 0;
  const target = e.target as HTMLElement;
  if (!by || target.isContentEditable || target.matches?.('textarea, select, input:not([type=checkbox])')) return;
  e.preventDefault(); // Page Down would scroll
  if (!e.repeat) void step(by);
}

export function initPlay(): void {
  $('playPrev').onclick = () => void step(-1);
  $('playNext').onclick = () => void step(1);
  $('playSend').onclick = () => {
    const link = dev().link();
    const { op } = mainOf(actionState(link, lastSend()), link);
    if (op === 'send') void sendNow();
    else if (op === 'connect' || op === 'target') openDevice(op === 'target' ? 'target' : undefined);
  };
  $('playCheck').onclick = () => openSheet('check');
  $('playAuto').onchange = toggle;
  $('playYes').onclick = () => answer(true);
  $('playNo').onclick = () => answer(false);
  $('playAsk').onkeydown = (e) => { if (e.key === 'Escape') answer(false); };
  $('playEnd').onclick = $('playClose').onclick = () => { if (!goBack()) show('set'); };
  document.addEventListener('keydown', key);
  // holding Enter presses a button again and again: one press is one song
  $('play').addEventListener('keydown', (e) => { if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(); });
  document.addEventListener('tonematch:device', (e) => deviceChange((e as CustomEvent<DeviceChange>).detail));
  document.addEventListener('tonematch:ended', ended);
  document.addEventListener('tonematch:sent', (e) => sent((e as CustomEvent<boolean>).detail));
  // the progress of a send, in the device's own words
  new MutationObserver(renderPlay).observe($('sendStatus'), { childList: true, characterData: true, subtree: true });
}

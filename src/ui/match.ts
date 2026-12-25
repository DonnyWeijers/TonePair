// The tone match (#96): a meter that compares what is played now with the player's saved tone (a
// reference from the tone check). A ring of 60 ticks fills to the score, five meters show each band against the saved
// tone, and one button names the knob to try first. The comparison, the score and the choice of knob are those of the
// tone check and the auto-tune (compare(), score(), firstTurn()). Only measurements are kept, never sound.
//
// It is a modal dialog (the browser gives it focus handling, Escape and the inert page behind it): full screen in one
// column, over the tone in the right pane from 900 px (#91, style.css).

import { $, $btn, $in, $sel, esc } from '../lib/dom.ts';
import { t, type Key } from '../i18n/index.ts';
import { dev } from './devices/index.ts';
import { app, vals } from '../state.ts';
import { BANDS, compare, findRef, liveMeasurement, SILENT_DB, take, type FrameStats, type Row, type ToneRef } from '../tone/measure.ts';
import { CATS, isCategory } from '../tone/data.ts';
import { typeRef } from '../tone/type-ranges.ts';
import { score, type Score } from '../tone/score.ts';
import { firstTurn, TUNE_KNOBS, type Turn } from '../tone/tune.ts';
import { type AudioFail, conditions, describe, inputOpen, knobName, listen, REFUSED, refs, watchFrames } from '../audio.ts';
import { audioFailure, failMain, showFailure } from './fail.ts';
import { setKnob } from './knobs.ts';
import { pickupNow } from './result.ts';
import { activePart, switchPart } from './part.ts';
import { saveMatched } from './save-sheet.ts';
import { openSheet } from './sheet.ts';

const TICKS = 60;
/** The score is taken over this much playing. */
const WINDOW_MS = 3000;
/** Sound this far (dB) below the loudest heard is the input's hiss or the room, not playing. */
const QUIET_DB = 25;
/** Before anything is played there is no loudest yet: then this far above the pause of the saved tone (dBFS), or above
 *  a usual idle input when that has none. */
const ABOVE_NOISE_DB = 10;
const USUAL_NOISE = -65;
/** After a knob change the device needs a moment, and the analyser still holds the sound from before. */
const SETTLE_MS = 800;
/** The score is settled when it stayed within STEADY_PCT, at one level, for this much playing. */
const STEADY_MS = 1500;
const STEADY_PCT = 6;
const TRIES = 3;
/** The dB difference that fills half a band meter, and that half in pixels. */
const METER_DB = 6;
const METER_PX = 30;
type Level = Score['level'];
const ICON: Record<Level, string> = { far: 'M6 6l12 12M18 6L6 18', close: 'M4 14c2.5-4 5.5-4 8 0s5.5 4 8 0', matched: 'M5 12.5l4.5 4.5L19 7' };

let ref: ToneRef | null = null;
/** The reference is the tone type: there is no saved tone that fits. */
let byType = false;
/** Time spent playing: it stands still in silence, so the score stays when the player stops to use the screen. */
let played = 0;
let loudest = -Infinity;
let lastFrame = 0;
let frames: { at: number; f: FrameStats }[] = [];
let history: { at: number; s: Score }[] = [];
let now: { s: Score; rows: Row[] } | null = null;
let clipping = false;
/** What the last settled score says to do. The buttons follow this, not the moving score, so they hold still. */
let verdict: { s: Score; turn: Turn | null } | null = null;
/** The turn on the button; it stays there, unusable, while the new sound is measured. */
let turn: Turn | null = null;
/** The last turn made here: the player makes it on the device too when that does not follow the knobs. */
let made: Turn | null = null;
let tries = 0;
let skipUntil = 0;
let lastUpdate = 0;

const dialog = (): HTMLDialogElement => $<HTMLDialogElement>('matchView');
/** A running send makes the knobs inert: nothing that changes the tone is done meanwhile. */
const locked = (): boolean => $('groups').closest('[inert]') !== null;
const follows = (): boolean => dev().id !== 'manual' && $in('live').checked && dev().targetReady();
const byHand = (x: Turn): string => t('match.byHand', { knob: knobName(x.knob), value: x.to.toFixed(1) });
const signed = (n: number, digits = 1): string => {
  const abs = Math.abs(n).toFixed(digits);
  return (Number(abs) === 0 ? '' : n > 0 ? '+' : '−') + abs;
};

/** Forgets what was heard: a new sound follows. */
function reset(): void {
  frames = [];
  history = [];
  now = verdict = null;
  clipping = false;
}

function onFrame(f: FrameStats): void {
  const dt = Math.min(100, f.t - lastFrame);
  lastFrame = f.t;
  if (!ref) return;
  if (!inputOpen()) {
    watchFrames(null);
    return blocked({ why: 'lost' });
  }
  const noise = ref.capture === 'file' ? undefined : ref.m.v.noise;
  if (20 * Math.log10(f.rms + 1e-9) > (noise ?? USUAL_NOISE) + ABOVE_NOISE_DB) loudest = Math.max(loudest, f.level);
  if (f.t >= skipUntil && loudest > -Infinity && f.level > Math.max(SILENT_DB, loudest - QUIET_DB)) {
    played += dt;
    frames.push({ at: played, f });
  }
  if (f.t - lastUpdate < 100) return;
  lastUpdate = f.t;
  frames = frames.filter((x) => played - x.at < WINDOW_MS && x.f.level > loudest - QUIET_DB);
  const live = take(frames.map((x) => x.f));
  clipping = !live.ok && live.reason === 'clipping';
  if (live.ok) {
    const rows = compare(liveMeasurement(live.m), ref.m);
    const s = score(rows) as Score; // a reference always has the five bands
    now = { s, rows };
    if (history.at(-1)?.at !== played) history.push({ at: played, s });
    settle();
  } else {
    now = null;
    history = [];
  }
  render();
}

function settle(): void {
  if (!now) return;
  const from = history.findLastIndex((h) => played - h.at >= STEADY_MS);
  if (from < 0) return;
  history = history.slice(from);
  const { s, rows } = now;
  const pcts = history.map((h) => h.s.percent);
  if (history.some((h) => h.s.level !== s.level) || Math.max(...pcts) - Math.min(...pcts) > STEADY_PCT) return;
  // the score is said when it settles, and again only when it settles at another level
  if (verdict?.s.level !== s.level) say(t('match.say', { state: t(`match.state.${s.level}` as Key), pct: s.percent }));
  const knobs = Object.values(dev().groups()).flatMap((g) => Object.keys(g.p)).filter((k) => k in TUNE_KNOBS && k in vals);
  const step = s.level === 'far' ? 1 : 0.5;
  // the named knob stays while it still helps, so the button does not change under the player's finger
  const held = verdict?.s.level === s.level ? verdict.turn : null;
  const helps = held && firstTurn(rows, vals, { [held.knob]: step });
  verdict = {
    s,
    turn: s.level === 'matched' ? null
      : helps && helps.to === held.to ? held
      : firstTurn(rows, vals, Object.fromEntries(knobs.map((k) => [k, step]))),
  };
  turn = verdict.turn;
}

function say(text: string): void {
  const el = $('mvSay');
  el.textContent = '';
  setTimeout(() => { el.textContent = text }, 60);
}

function set(id: string, text: string): void {
  const el = $(id);
  if (el.textContent !== text) el.textContent = text;
}

/** The difference furthest beyond its margin, in words. */
function worst(rows: Row[]): string {
  const r = rows.reduce((a, b) => (Math.abs(b.diff) / b.tol > Math.abs(a.diff) / a.tol ? b : a));
  return t(`advice.${r.metric}.${r.diff > 0 ? 'more' : 'less'}` as Key);
}

function render(): void {
  const s = now?.s;
  const state = s?.level ?? 'wait';
  dialog().dataset.state = state;
  const lit = s ? Math.floor((s.percent / 100) * TICKS) : 0;
  $('mvTicks').querySelectorAll('i').forEach((tick, i) => tick.classList.toggle('lit', i < lit));
  set('mvPct', s ? s.percent + '%' : '–');
  set('mvWord', t(`match.state.${state}` as Key));
  $('mvIcon').parentElement!.toggleAttribute('hidden', !s);
  $('mvIcon').setAttribute('d', s ? ICON[s.level] : '');
  set('mvDetail', clipping ? t(REFUSED.clipping) : !now ? t('match.play') : s?.level === 'matched' ? t(byType ? 'match.detail.type' : 'match.detail.matched') : worst(now.rows));
  BANDS.forEach(([id], j) => {
    const r = now?.rows.find((x) => x.metric === id);
    const px = r ? Math.max(3, Math.min(METER_PX, Math.round((Math.abs(r.diff) / METER_DB) * METER_PX))) : 0;
    const meter = $('mvBands').children[j] as HTMLElement;
    const bar = meter.querySelector<HTMLElement>('.bar2')!;
    bar.style.height = px + 'px';
    bar.style.top = (r && r.diff >= 0 ? 33 - px : 33) + 'px';
    meter.classList.toggle('off', !!r?.clear);
    set(`mvD${j}`, r ? `${signed(r.diff)} dB` : '–');
    set(`mvW${j}`, r ? t(!r.clear ? 'match.onTarget' : r.diff > 0 ? 'match.over' : 'match.under') : '');
  });
  renderActions();
}

function renderActions(): void {
  const matched = verdict?.s.level === 'matched';
  const stuck = !!verdict && !matched && (tries >= TRIES || !verdict.turn);
  const focused = document.activeElement;
  const hadFocus = !!focused && $('mvAct').contains(focused);
  const wasStuck = !$('mvStuck').hidden;
  const busy = String(locked());
  $('mvTry').hidden = !turn || stuck || matched;
  if (turn) {
    const delta = Math.round((turn.to - turn.from) * 10) / 10;
    set('mvTryBtn', t('match.try', { change: `${knobName(turn.knob)} ${signed(delta, Number.isInteger(delta) ? 0 : 1)}` }));
    set('mvTryN', t('match.tryN', { n: Math.min(tries + 1, TRIES) }));
    // aria-disabled, not disabled: the button keeps focus while the new sound is measured
    $('mvTryBtn').setAttribute('aria-disabled', String(!verdict?.turn || locked()));
  }
  $('mvHint').hidden = !made || follows();
  if (made) set('mvHint', byHand(made));
  $('mvRemember').hidden = !matched;
  $('mvRemember').setAttribute('aria-disabled', busy);
  $('mvMine').setAttribute('aria-disabled', busy);
  $('mvStuck').hidden = !stuck;
  $('mvAgain').hidden = !verdict?.turn;
  if (stuck && verdict) set('mvStuckT', t(verdict.turn ? 'match.stuck' : 'match.noKnob', { pct: verdict.s.percent }));
  if (stuck && !wasStuck) say($('mvStuckT').textContent!);
  // the button went away under the player's finger or focus: to the result, not to a button a second Enter would press
  if (hadFocus && focused.closest('[hidden]')) $('mvState').focus({ preventScroll: true });
}

function tryIt(): void {
  if (!verdict?.turn || locked()) return;
  made = verdict.turn;
  setKnob(made.knob, made.to);
  if (!follows()) say(byHand(made));
  tries++;
  skipUntil = performance.now() + SETTLE_MS;
  reset();
  render();
}

/** Closes the screen; `then` runs once the page behind it can take focus. */
function leave(then?: () => void): void {
  dialog().close();
  then?.();
}

function message(text: string, button: string, action: () => void): void {
  $('mvMeter').hidden = true;
  $('mvMsg').hidden = false;
  $('mvLive').hidden = true;
  set('mvMsgText', text);
  set('mvMsgBtn', button);
  $btn('mvMsgBtn').onclick = action;
  $btn('mvMsgBtn').focus({ preventScroll: true });
  say(text);
}

function blocked(e: AudioFail): void {
  $('mvMeter').hidden = true;
  $('mvLive').hidden = true;
  showFailure($('mvFail'), audioFailure(e, () => void begin(), () => leave()));
  failMain($('mvFail'))?.focus({ preventScroll: true });
}

/** Starts listening and comparing; also the retry after a refused input. */
async function begin(): Promise<void> {
  $('mvMsg').hidden = $('mvFail').hidden = true;
  $('mvMeter').hidden = false;
  $('mvLive').hidden = true;
  ref = null;
  turn = made = null;
  tries = 0;
  loudest = -Infinity;
  set('mvVs', '');
  reset();
  render();
  $('mvState').focus({ preventScroll: true }); // the button pressed may be gone
  if (activePart() !== 'rhythm') {
    // the saved tone, and what Remember saves, is the rhythm part
    return message(t('match.solo'), t('match.toRhythm'), () => {
      if (locked()) return;
      switchPart('rhythm');
      void begin();
    });
  }
  const fail = await listen();
  if (!dialog().open) return;
  if (fail) return blocked(fail);
  const saved = findRef(refs(), conditions()).ref;
  ref = saved ?? typeRef(conditions(), pickupNow());
  byType = !saved;
  if (!ref) {
    return message(t('match.noRef', { artist: app.cur?.artist ?? '' }), t('match.measure'), () => leave(() => openSheet('listen', 'measure')));
  }
  $('mvLive').hidden = false;
  set('mvVs', saved ? t('match.vs', { artist: app.cur?.artist ?? '', ref: describe(saved) }) : t('match.vsType', { type: $('mvType').textContent ?? '' }));
  set('mvLegend', t(byType ? 'match.legendType' : 'match.legend'));
  watchFrames(onFrame);
}

export function initMatch(): void {
  $('mvTicks').innerHTML = Array.from({ length: TICKS }, (_, i) => `<i style="--i:${i}"></i>`).join('');
  $('mvBands').innerHTML = BANDS.map(([id], j) =>
    `<div class="mvband"><div class="meter" aria-hidden="true"><span class="line"></span><span class="bar2"></span></div><span>${esc(t(`band.${id}` as Key))}</span><b id="mvD${j}"></b><small id="mvW${j}"></small></div>`).join('');
  $('checkBtn').onclick = () => {
    const cur = app.cur;
    if (!cur) return;
    set('mvSong', cur.song);
    const cat = $sel('cat').value;
    set('mvType', isCategory(cat) ? CATS[cat] : '');
    dialog().showModal();
    void begin();
  };
  dialog().addEventListener('close', () => {
    watchFrames(null);
    reset();
  });
  $('mvBack').onclick = () => leave();
  $('mvTryBtn').onclick = tryIt;
  // a new tone is saved at once, one that replaces another in the save sheet; the reference of the tone check stays as it is
  const remember = () => {
    if (locked()) return;
    leave(saveMatched);
  };
  $('mvRemember').onclick = $('mvMine').onclick = remember;
  $('mvKeep').onclick = () => leave();
  $('mvOther').onclick = () => leave(() => $sel('cat').focus());
  $('mvAgain').onclick = () => {
    tries = 0;
    render();
    $btn('mvTryBtn').focus();
  };
}

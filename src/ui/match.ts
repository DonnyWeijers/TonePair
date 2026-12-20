// The tone match (#96): a full-screen meter that compares what is played now with the player's saved tone (a
// reference from the tone check). A ring of 60 ticks fills to the score, five meters show each band against the saved
// tone, and one button names the knob to try first. Only band levels are used, never sound.
//
// Not a router view yet: until the views of #90 and the two panes of #91 exist, it is a full-screen modal dialog on
// every screen (the browser gives it focus handling, Escape and the inert page behind it).

import { $, $btn, $sel, esc } from '../lib/dom.ts';
import { t, type Key } from '../i18n/index.ts';
import { dev } from '../devices/index.ts';
import { app, vals } from '../state.ts';
import { BANDS, BAND_FLOOR_DB, findRef, type ToneRef } from '../tone/measure.ts';
import { CATS, isCategory } from '../tone/data.ts';
import { GOAL, matchScore, tryFirst, type MatchScore, type MatchState } from '../tone/score.ts';
import { conditions, describe, listen, refs, watchBands } from '../audio.ts';
import { setKnob } from './knobs.ts';
import { saveTone } from './result.ts';

const TICKS = 60;
/** Frames the score is taken over (about a second of playing), and the least that counts as playing. */
const WINDOW = 60;
const MIN_FRAMES = 20;
/** Frames older than this are not playing any more. */
const STALE_MS = 4000;
/** After a knob change the analyser still holds the sound from before. */
const SETTLE_MS = 600;
/** The score is settled when it stayed within STEADY_PCT, in one state, for this long. */
const STEADY_MS = 1500;
const STEADY_PCT = 3;
const TRIES = 3;
const ICON: Record<MatchState, string> = { far: 'M6 6l12 12M18 6L6 18', close: 'M4 14c2.5-4 5.5-4 8 0s5.5 4 8 0', matched: 'M5 12.5l4.5 4.5L19 7' };

type Plan = { knob: string; delta: number };
type Result = MatchScore & { settled: boolean };

let ref: ToneRef | null = null;
let frames: { at: number; s: number[] }[] = [];
let history: { at: number; pct: number; state: MatchState }[] = [];
let result: Result | null = null;
let plan: Plan | null = null;
let tries = 0;
let skipUntil = 0;
let lastUpdate = 0;
let announced: MatchState | null = null;

const dialog = (): HTMLDialogElement => $<HTMLDialogElement>('matchView');
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
/** A running send makes the knobs inert: nothing that changes the tone is done meanwhile. */
const locked = (): boolean => $('groups').closest('[inert]') !== null;
const knobLabel = (k: string): string => Object.values(dev().groups()).find((g) => k in g.p)?.p[k][1] ?? k;
const knobValue = (k: string): number | undefined => (Object.values(dev().groups()).some((g) => k in g.p) ? vals[k] : undefined);
const signed = (n: number, digits = 1): string => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(digits);

function reset(): void {
  frames = [];
  history = [];
  result = null;
  announced = null;
}

function onFrame(shares: number[] | null): void {
  const now = performance.now();
  if (shares && now >= skipUntil) frames.push({ at: now, s: shares });
  frames = frames.filter((f) => now - f.at < STALE_MS).slice(-WINDOW);
  if (now - lastUpdate < 100) return;
  lastUpdate = now;
  if (!ref) return;
  if (frames.length < MIN_FRAMES) {
    result = null;
    history = [];
  } else {
    const bands = BANDS.map((_, j) => Math.max(BAND_FLOOR_DB, 10 * Math.log10(mean(frames.map((f) => f.s[j])) + 1e-12)));
    const s = matchScore(bands, ref.m);
    history = [...history.filter((h) => now - h.at <= STEADY_MS), { at: now, pct: s.pct, state: s.state }];
    const pcts = history.map((h) => h.pct);
    const settled = history.length >= 14 && history.every((h) => h.state === s.state) && Math.max(...pcts) - Math.min(...pcts) <= STEADY_PCT;
    result = { ...s, settled };
    if (settled && announced !== s.state) say(s);
  }
  render();
}

/** The score is said once, when it settles (and again when it settles in another state), never as it moves. */
function say(s: MatchScore): void {
  announced = s.state;
  const el = $('mvSay');
  el.textContent = '';
  setTimeout(() => { el.textContent = t('match.say', { state: t(`match.state.${s.state}` as Key), pct: s.pct }) }, 60);
}

function set(id: string, text: string): void {
  const el = $(id);
  if (el.textContent !== text) el.textContent = text;
}

function render(): void {
  const r = result;
  const state = r?.state ?? 'wait';
  dialog().dataset.state = state;
  const lit = r ? Math.round((r.pct / 100) * TICKS) : 0;
  $('mvTicks').querySelectorAll('i').forEach((tick, i) => tick.classList.toggle('lit', i < lit));
  set('mvPct', r ? r.pct + '%' : '–');
  set('mvWord', t(`match.state.${state}` as Key));
  $('mvIcon').setAttribute('d', r ? ICON[r.state] : '');
  let detail = t('match.play');
  if (r?.state === 'matched') detail = t('match.detail.matched');
  else if (r) {
    const j = r.diffs.reduce((w, d, i) => (Math.abs(d) / r.tol[i] > Math.abs(r.diffs[w]) / r.tol[w] ? i : w), 0);
    detail = t(`advice.${BANDS[j][0]}.${r.diffs[j] > 0 ? 'more' : 'less'}` as Key);
  }
  set('mvDetail', detail);
  BANDS.forEach(([id], j) => {
    const d = r?.diffs[j];
    const off = d != null && r != null && Math.abs(d) > r.tol[j];
    const px = d == null ? 0 : Math.max(3, Math.min(30, Math.round((Math.abs(d) / 6) * 30)));
    const meter = $('mvBands').children[j] as HTMLElement;
    const bar = meter.querySelector<HTMLElement>('.bar2')!;
    bar.style.height = px + 'px';
    bar.style.top = (d != null && d >= 0 ? 33 - px : 33) + 'px';
    meter.classList.toggle('off', off);
    set(`mvD${j}`, d == null ? '–' : `${signed(d)} dB`);
    set(`mvW${j}`, d == null ? '' : t(off ? (d > 0 ? 'match.over' : 'match.under') : 'match.onTarget'));
  });

  const stuck = tries >= TRIES && !!r?.settled && r.state !== 'matched';
  if (r) plan = r.state === 'matched' ? null : tryFirst(r, knobValue);
  const busy = locked();
  $('mvTry').hidden = !plan || stuck || r?.state === 'matched';
  if (plan) {
    const change = `${knobLabel(plan.knob)} ${signed(plan.delta, Number.isInteger(plan.delta) ? 0 : 1)}`;
    set('mvTryBtn', t('match.try', { change }));
    set('mvTryN', t('match.tryN', { n: Math.min(tries + 1, TRIES) }));
    // aria-disabled, not disabled: the button keeps focus while the new sound is measured
    $('mvTryBtn').setAttribute('aria-disabled', String(!r || busy));
  }
  $('mvRemember').hidden = !(r?.state === 'matched' && r.settled);
  $('mvRemember').setAttribute('aria-disabled', String(busy));
  $('mvStuck').hidden = !stuck;
  if (stuck && r) set('mvStuckT', t('match.stuck', { pct: r.pct }));
}

function tryIt(): void {
  if (!plan || !result || locked()) return;
  setKnob(plan.knob, vals[plan.knob] + plan.delta);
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
  set('mvMsgText', text);
  set('mvMsgBtn', button);
  $btn('mvMsgBtn').onclick = action;
}

async function start(): Promise<void> {
  const error = await listen();
  if (!dialog().open) return;
  if (error) return message(t('match.blocked', { error }), t('match.retry'), () => void begin());
  const found = findRef(refs(), conditions());
  if (!found.ref) {
    const text = t('match.noRef', { artist: app.cur?.artist ?? '' });
    return message(text, t('match.measure'), () => leave(() => {
      $('audBtn').scrollIntoView({ block: 'center' });
      $('measureBtn').focus({ preventScroll: true });
    }));
  }
  ref = found.ref;
  set('mvVs', t('match.vs', { artist: app.cur?.artist ?? '', ref: describe(found.ref) }));
  watchBands(onFrame);
}

/** Starts listening and comparing; also the retry after a refused input. */
async function begin(): Promise<void> {
  $('mvMsg').hidden = true;
  $('mvMeter').hidden = false;
  ref = null;
  reset();
  render();
  await start();
}

export function initMatch(): void {
  $('mvTicks').innerHTML = Array.from({ length: TICKS }, (_, i) => `<i style="--i:${i}"${i === Math.round(TICKS * GOAL / 100) ? ' class="goal"' : ''}></i>`).join('');
  $('mvGoal').textContent = t('match.goal', { n: GOAL });
  $('mvBands').innerHTML = BANDS.map(([id], j) =>
    `<div class="mvband"><div class="meter" aria-hidden="true"><span class="line"></span><span class="bar2"></span></div><span>${esc(t(`band.${id}` as Key))}</span><b id="mvD${j}"></b><small id="mvW${j}"></small></div>`).join('');
  $('checkBtn').onclick = () => {
    const cur = app.cur;
    if (!cur) return;
    tries = 0;
    plan = null;
    set('mvSong', cur.song);
    const cat = $sel('cat').value;
    set('mvType', isCategory(cat) ? CATS[cat] : '');
    const img = $('art').querySelector('img');
    $('mvArt').replaceChildren(...(img ? [Object.assign(new Image(), { src: img.src, alt: '', referrerPolicy: 'no-referrer' })] : []));
    dialog().showModal();
    void begin();
  };
  dialog().addEventListener('close', () => {
    watchBands(null);
    reset();
  });
  $('mvBack').onclick = () => leave();
  $('mvTryBtn').onclick = tryIt;
  // the same tone as "Remember for artist" saves; the reference of the tone check stays as it is
  const remember = () => {
    if (locked()) return;
    saveTone();
    leave();
  };
  $('mvRemember').onclick = $('mvMine').onclick = remember;
  $('mvKeep').onclick = () => leave();
  $('mvOther').onclick = () => leave(() => $('catChips').querySelector<HTMLElement>('.chip.on, .chip')?.focus());
  $('mvAgain').onclick = () => {
    tries = 0;
    render();
  };
}

// "Check my tone" in the native app: the match meter, the measurement that a tone is kept with, a recording as the
// reference, and the loop that turns the tone knobs. The page's side of this is src/ui/match.ts and src/audio.ts; what is
// measured, compared and turned is decided in src/tone/. The app listens and gives frames (measure.ts, FrameStats), never sound.

import { date, t, type Key } from '../i18n/index.ts';
import { waitFor } from '../lib/time.ts';
import { noteError } from '../lib/errors.ts';
import type { DeviceId } from '../devices/device.ts';
import {
  advice, BAND_FLOOR_DB, BANDS, captureOf, cleanRefs, compare, findRef, fromRecording, liveMeasurement, measurement, SILENT_DB, sustain, take, unsteady,
  withoutRef, withRef, type FrameStats, type Measurement, type Metric, type Row, type ToneRef,
} from '../tone/measure.ts';
import { score, type Score } from '../tone/score.ts';
import { firstTurn, MAX_ROUNDS, startTune, tuneStep, TUNE_KNOBS, type Knobs, type Turn } from '../tone/tune.ts';
import { typeRef } from '../tone/type-ranges.ts';
import type { Context, Kind } from './context.ts';
import { typeName } from './names.ts';

// The meter, as src/ui/match.ts explains each of these.
const WINDOW_MS = 3000;
const QUIET_DB = 25;
const ABOVE_NOISE_DB = 10;
const USUAL_NOISE = -65;
const SETTLE_MS = 800;
const STEADY_MS = 1500;
const STEADY_PCT = 6;
const TRIES = 3;
/** The difference that fills half a band meter. */
const METER_DB = 6;
// The measurement and the loop, as src/audio.ts explains them.
const RIFF_MS = 4000;
const SUSTAIN_MS = 6000;
const TAKE_SETTLE_MS = 400;
const TUNE_TAKE_MS = 3000;

const REFUSED = { silence: 'check.silence', clipping: 'check.clipping' } as const;
const BAND_IDS = new Set<Metric>(BANDS.map(([id]) => id));
const UNIT: Partial<Record<Metric, string>> = { centroid: 'Hz', decay: 'ms', noise: 'dBFS' };
const percent = (m: Metric): boolean => m === 'centroid' || m === 'decay';
const format = (m: Metric, v: number): string =>
  (BAND_IDS.has(m) && v <= BAND_FLOOR_DB ? `≤ ${BAND_FLOOR_DB}` : percent(m) ? String(Math.round(v)) : v.toFixed(1)) + ' ' + (UNIT[m] ?? 'dB');
const signed = (n: number, digits = 1): string => {
  const abs = Math.abs(n).toFixed(digits);
  return (Number(abs) === 0 ? '' : n > 0 ? '+' : '−') + abs;
};

/** A frame as the app gives it: how long ago it was heard, in place of its time. */
export type Heard = Omit<FrameStats, 't'> & { ago: number };
export type Why = 'blocked' | 'none' | 'busy' | 'lost' | 'other';
type Conditions = Omit<ToneRef, 'at' | 'm'>;

export type Check = ReturnType<typeof createCheck>;

export function createCheck(c: Context) {
  let open = false;
  let listening = false;
  /** Counts the openings, so an answer that comes after the screen closed is not used. */
  let visit = 0;
  /** The name of the input the app listens to. */
  let input = '';
  let fail: { why: Why; detail?: string } | null = null;

  // the meter
  let ref: ToneRef | null = null;
  /** The reference is the tone type: there is no saved tone that fits. */
  let byType = false;
  let played = 0;
  let loudest = -Infinity;
  let lastFrame = 0;
  let lastUpdate = 0;
  let frames: { at: number; f: FrameStats }[] = [];
  let history: { at: number; s: Score }[] = [];
  let now: { s: Score; rows: Row[] } | null = null;
  let clipping = false;
  let verdict: { s: Score; turn: Turn | null } | null = null;
  let turn: Turn | null = null;
  let made: Turn | null = null;
  let tries = 0;
  let skipUntil = 0;

  // the measurement and the loop
  let recording: FrameStats[] | null = null;
  let running: 'measure' | 'tune' | null = null;
  let skip: (() => void) | null = null;
  let stopped = false;
  let status: { text: string; kind: Kind } = { text: '', kind: '' };
  let turns: string[] = [];
  let last: { m: Measurement; ctx: Conditions; tone: string } | null = null;

  const refs = (): ToneRef[] => cleanRefs(c.store.get('toneRefs', []));
  function conditions(): Conditions {
    const d = c.dev();
    const cur = c.card.song();
    return {
      artist: cur?.artist ?? '', song: cur?.song ?? '', guitar: c.card.guitar(), device: d.id, capture: captureOf(input, d.audioMatch),
      rig: d.targetReady() ? d.targetLabel() : '', category: c.card.category(),
    };
  }
  /** Everything that makes the tone: a measurement is only kept while this is still what was measured. */
  const toneKey = (): string => JSON.stringify([conditions(), c.vals, c.on]);
  /** What the tone on the card belongs to: a measurement or a loop that runs is only about this. */
  const about = (): string => {
    const { capture: _, ...rest } = conditions();
    return JSON.stringify([rest, c.card.part()]);
  };
  const knobName = (k: string): string => Object.values(c.dev().groups()).find((g) => g.p[k])?.p[k][1] ?? k;
  const knobs = (): string[] => Object.values(c.dev().groups()).flatMap((g) => Object.keys(g.p)).filter((k) => k in TUNE_KNOBS && k in c.vals);
  const follows = (): boolean => c.dev().id !== 'manual' && c.live && c.dev().targetReady();
  const deviceShort = (id: string): string => c.devices.list().some((d) => d.id === id) ? c.devices.get(id as DeviceId).short : id;
  const describe = (r: ToneRef): string => [
    r.song || t('ref.allSongs'),
    ...(r.capture === 'file' ? [t('ref.file')] : [c.card.guitarName(r.guitar) || t('ref.otherGuitar'), deviceShort(r.device), t(r.capture === 'usb' ? 'ref.usb' : 'ref.mic')]),
    date(r.at),
  ].join(' · ');
  const say = (text: string, kind: Kind = ''): void => {
    status = { text, kind };
    c.touch();
  };

  // ---------- listening ----------

  /** Waits, but not after the player stopped it. */
  const pause = (ms: number): Promise<void> => new Promise<void>((done) => {
    if (stopped) return done();
    const timer = setTimeout(done, ms);
    skip = () => { clearTimeout(timer); done(); };
  }).then(() => { skip = null; });

  function reset(): void {
    frames = [];
    history = [];
    now = verdict = null;
    clipping = false;
  }

  /** The meter from the start, against the reference that fits now. */
  function begin(): void {
    turn = made = null;
    tries = 0;
    loudest = -Infinity;
    reset();
    const saved = listening ? findRef(refs(), conditions()).ref : undefined;
    ref = saved ?? (listening ? typeRef(conditions(), c.card.pickup()) : null);
    byType = !!ref && !saved;
    c.touch();
  }

  async function listen(): Promise<void> {
    const mine = visit;
    fail = null;
    listening = false;
    c.touch();
    const answer: { input: string } | { why: Why; detail?: string } = await (c.host.listen?.(c.dev().audioMatch.source) ?? Promise.resolve({ why: 'none' as const })).catch((e: Error) => ({ why: 'other' as const, detail: e.message }));
    if (mine !== visit || !open) return;
    if ('why' in answer) lost(answer.why, answer.detail);
    else {
      listening = true;
      input = answer.input;
      begin();
    }
  }

  function lost(why: Why, detail?: string): void {
    listening = false;
    stopped = true;
    skip?.();
    fail = { why, detail };
    if (detail) noteError(`Audio: ${why} ${detail}`);
    begin();
  }

  function heard(batch: Heard[]): void {
    if (!open || !listening) return;
    const at = Date.now();
    for (const { ago, ...f } of batch) one({ ...f, t: at - ago });
  }

  function one(f: FrameStats): void {
    recording?.push(f);
    const dt = Math.min(100, f.t - lastFrame);
    lastFrame = f.t;
    if (!ref || running || c.card.part() !== 'rhythm') return;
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
      settle(s, rows);
    } else {
      now = null;
      history = [];
    }
    c.touch();
  }

  /** The buttons follow the score once it holds still, not the moving score. */
  function settle(s: Score, rows: Row[]): void {
    const from = history.findLastIndex((h) => played - h.at >= STEADY_MS);
    if (from < 0) return;
    history = history.slice(from);
    const all = history.map((h) => h.s.percent);
    if (history.some((h) => h.s.level !== s.level) || Math.max(...all) - Math.min(...all) > STEADY_PCT) return;
    const step = s.level === 'far' ? 1 : 0.5;
    // the named knob stays while it still helps, so the button does not change under the player's finger
    const held = verdict?.s.level === s.level ? verdict.turn : null;
    const helps = held && firstTurn(rows, c.vals, { [held.knob]: step });
    turn = s.level === 'matched' ? null
      : helps && helps.to === held.to ? held
      : firstTurn(rows, c.vals, Object.fromEntries(knobs().map((k) => [k, step])));
    verdict = { s, turn };
  }

  function tryIt(): void {
    if (!verdict?.turn || running) return;
    made = verdict.turn;
    c.card.knob(made.knob, made.to);
    tries++;
    skipUntil = Date.now() + SETTLE_MS;
    reset();
    c.touch();
  }

  // ---------- measuring ----------

  /** Records for `ms`, without the first `settle` of it; null when the player skipped it or the input went away. */
  async function record(ms: number, settle = 0, skippable = false): Promise<FrameStats[] | null> {
    recording = [];
    const from = Date.now() + settle;
    let skipped = false;
    await new Promise<void>((done) => {
      const timer = setTimeout(done, ms + settle);
      skip = () => { skipped = true; clearTimeout(timer); done(); };
      if (skippable) c.touch();
    });
    skip = null;
    const heardNow = recording.filter((f) => f.t >= from);
    recording = null;
    return skipped ? null : heardNow;
  }

  let canSkip = false;
  async function measure(): Promise<void> {
    if (!listening || running) return;
    const mine = visit;
    const ctx = conditions();
    const tone = toneKey();
    running = 'measure';
    last = null;
    turns = [];
    stopped = false;
    /** One riff; undefined when it is refused or the input is gone. */
    const riff = async (text: Key) => {
      say(t(text));
      const x = take((await record(RIFF_MS, TAKE_SETTLE_MS)) ?? []);
      if (stopped || mine !== visit || tone !== toneKey()) return undefined;
      if (!x.ok) say(t(REFUSED[x.reason]), 'err');
      return x.ok ? x.m : undefined;
    };
    try {
      const a = await riff('check.riff1');
      if (!a) return;
      say(t('check.ready2'));
      await pause(1500);
      const b = !stopped && (await riff('check.riff2'));
      if (!b) return;
      say(t('check.mute'));
      await pause(2000);
      if (stopped) return;
      canSkip = true;
      say(t('check.note'));
      const tail = await record(SUSTAIN_MS, 0, true);
      canSkip = false;
      if (stopped || mine !== visit || tone !== toneKey()) return;
      last = { m: measurement(a, b, tail ? sustain(tail) : null), ctx, tone };
      say(t(tail ? 'check.done' : 'check.doneNoDecay'), 'ok');
    } finally {
      canSkip = false;
      if (!last && status.kind !== 'err') say(''); // stopped: its last instruction no longer counts
      ended(mine);
    }
  }

  /** The measurement or the loop is over: the meter starts again, unless the screen was closed meanwhile. */
  function ended(mine: number): void {
    running = null;
    if (mine !== visit && !open) return c.touch();
    begin();
  }

  /** Keeps the last measurement with the tone that was just saved, for the song or for all songs of the artist. Answers
   *  with what to say about it. */
  function saved(forSong: boolean): string {
    const cur = c.card.song();
    if (!last || !cur || last.ctx.artist !== cur.artist || last.ctx.song !== cur.song) return '';
    const { m, ctx, tone } = last;
    if (tone !== toneKey()) return t('ref.notSavedChanged');
    if (unsteady(m)) return t('ref.notSavedUnsteady');
    const next: ToneRef = { ...ctx, song: forSong ? ctx.song : '', at: Date.now(), m };
    let list = withRef(refs(), next);
    if (!next.song) list = withoutRef(list, { ...next, song: ctx.song }); // it would still win from the new one
    c.store.set('toneRefs', list);
    last = null;
    begin();
    return t(next.song ? 'ref.savedSong' : 'ref.saved');
  }

  /** A recording of the tone the player wants, measured by the app: its frames become the reference for this song. */
  function fromFile(name: string, artist: string, song: string, batch: Heard[] | null): boolean {
    const cur = c.card.song();
    const no = (text: string): boolean => {
      say(text, 'err');
      return false;
    };
    // reading the file took a moment: another song can be on the card since
    if (!cur || cur.artist !== artist || cur.song !== song) return no(t('check.noSong'));
    if (!batch) return no(t('file.unreadable', { name }));
    const r = fromRecording(batch.map(({ ago, ...f }) => ({ ...f, t: -ago })));
    if (!r.ok) return no(t(r.reason === 'silence' ? 'file.silence' : 'file.clipping'));
    c.store.set('toneRefs', withRef(refs(), {
      artist: cur.artist, song: cur.song, guitar: '', device: '', capture: 'file', rig: '', category: '', at: Date.now(), m: r.m,
    }));
    say(t('file.saved', { name, song: cur.song }), 'ok');
    begin();
    return true;
  }

  // ---------- the loop ----------

  const canTune = (): boolean => c.live && c.dev().targetReady();
  /** Waits until the device has the last turn, so that the next take measures it, or until `over`. */
  const landed = async (over: () => boolean): Promise<boolean> => (
    (await waitFor(() => over() || !canTune() || !c.dev().livePending(), 8000)) && canTune());
  function setKnobs(to: Knobs): void {
    for (const [k, v] of Object.entries(to)) if (c.vals[k] !== v) c.card.knob(k, v);
  }

  async function tune(): Promise<void> {
    if (!listening || running) return;
    const ctx = conditions();
    const goal = findRef(refs(), ctx).ref;
    const keys = knobs();
    const no = !ctx.artist ? t('tune.noSong') : !goal ? t('tune.noRef', { artist: ctx.artist }) : c.dev().unchecked ? t('cc.noTune')
      : c.dev().id === 'manual' || !canTune() ? t('tune.noLive') : !keys.length ? t('tune.noKnobs') : '';
    if (no || !goal) return say(no, 'err');
    const mine = visit;
    const what = about();
    /** The screen was closed: nobody reads a result any more, and the app must not stay locked for it. */
    const closed = (): boolean => mine !== visit;
    /** Whether the knobs are still this loop's to turn: the same song, guitar, part, device and rig, on the device too. */
    const ours = (): boolean => canTune() && about() === what;
    running = 'tune';
    stopped = false;
    turns = [];
    let state = startTune(keys);
    // the knobs here are no longer the device's: turn nothing more and claim no result
    const gone = (): void => say(t('tune.lostLive'), 'err');
    try {
      for (let n = 1; ; n++) {
        say(t('tune.round', { n, max: MAX_ROUNDS }));
        if (!(await landed(() => stopped)) || !ours()) return gone();
        await pause(SETTLE_MS);
        if (stopped) break;
        const at: Knobs = Object.fromEntries(keys.map((k) => [k, c.vals[k]]));
        const a = take((await record(TUNE_TAKE_MS, TAKE_SETTLE_MS)) ?? []);
        const b = a.ok && !stopped ? take((await record(TUNE_TAKE_MS)) ?? []) : a;
        if (!ours()) return gone();
        if (stopped) break;
        if (!a.ok || !b.ok) {
          if (state.best) setKnobs(state.best.knobs);
          if (!(await landed(closed))) return gone();
          return say(t(REFUSED[(!a.ok ? a : (b as { reason: 'silence' | 'clipping' })).reason]), 'err');
        }
        const out = tuneStep(state, at, compare(measurement(a.m, b.m), goal.m));
        if (!out) return;
        state = out.state;
        const { next } = out;
        if (next.kind === 'done') {
          setKnobs(next.knobs);
          if (!(await landed(closed))) return gone();
          return say(t(`tune.${next.why}`, { score: next.percent, max: MAX_ROUNDS }), next.why === 'rounds' ? '' : 'ok');
        }
        turns = [...turns, t('tune.turn', { n, score: next.percent, knob: knobName(next.knob), from: next.from.toFixed(1), to: next.to.toFixed(1) })];
        setKnobs(next.knobs);
      }
      // stopped: back to the best tone measured
      if (!ours()) return gone();
      if (state.best) setKnobs(state.best.knobs);
      const set = await landed(closed);
      if (closed()) return;
      say(t(set ? 'tune.stopped' : 'tune.lostLive'), set ? '' : 'err');
    } finally {
      ended(mine);
    }
  }

  // ---------- the view ----------

  const worst = (rows: Row[]): string => {
    const r = rows.reduce((a, b) => (Math.abs(b.diff) / b.tol > Math.abs(a.diff) / a.tol ? b : a));
    return t(`advice.${r.metric}.${r.diff > 0 ? 'more' : 'less'}` as Key);
  };

  function meter() {
    const s = now?.s;
    const matched = verdict?.s.level === 'matched';
    const stuck = !!verdict && !matched && (tries >= TRIES || !verdict.turn);
    const delta = turn ? Math.round((turn.to - turn.from) * 10) / 10 : 0;
    return {
      state: s?.level ?? 'wait', percent: s?.percent ?? null, word: t(`match.state.${s?.level ?? 'wait'}` as Key),
      detail: clipping ? t(REFUSED.clipping) : !now ? t('match.play') : s?.level === 'matched' ? t(byType ? 'match.detail.type' : 'match.detail.matched') : worst(now.rows),
      legend: t(byType ? 'match.legendType' : 'match.legend'),
      vs: ref && byType ? t('match.vsType', { type: typeName(ref.category) }) : ref ? t('match.vs', { artist: c.card.song()?.artist ?? '', ref: describe(ref) }) : '',
      bands: BANDS.map(([id]) => {
        const r = now?.rows.find((x) => x.metric === id);
        return {
          name: t(`band.${id}` as Key), value: r ? `${signed(r.diff)} dB` : '–', fill: r ? Math.max(-1, Math.min(1, r.diff / METER_DB)) : 0,
          off: !!r?.clear, note: r ? t(!r.clear ? 'match.onTarget' : r.diff > 0 ? 'match.over' : 'match.under') : '',
        };
      }),
      settled: verdict?.s.level ?? '', said: verdict ? t('match.say', { state: t(`match.state.${verdict.s.level}` as Key), pct: verdict.s.percent }) : '',
      try: turn && !stuck && !matched
        ? { label: t('match.try', { change: `${knobName(turn.knob)} ${signed(delta, Number.isInteger(delta) ? 0 : 1)}` }), note: t('match.tryN', { n: Math.min(tries + 1, TRIES) }), ready: !!verdict?.turn }
        : null,
      hint: made && !follows() ? t('match.byHand', { knob: knobName(made.knob), value: c.card.fmt(made.to) }) : '',
      matched, stuck: stuck ? t(verdict!.turn ? 'match.stuck' : 'match.noKnob', { pct: verdict!.s.percent }) : '', again: stuck && !!verdict!.turn,
    };
  }

  function result() {
    const cur = c.card.song();
    if (!last || !cur || last.ctx.artist !== cur.artist || last.ctx.song !== cur.song) return null;
    const { m, ctx } = last;
    const notes = unsteady(m) ? [t('check.unsteady')] : [];
    const found = findRef(refs(), ctx);
    let lines: string[] = [];
    let first = '';
    let rows: { name: string; ref: string; now: string; diff: string; clear: boolean }[] = [];
    if (!found.ref) {
      notes.push(t('app.noRef', { artist: ctx.artist }));
      if (found.other.length) notes.push(t(found.other.length === 1 ? 'check.otherOne' : 'check.otherMany', { n: found.other.length, list: found.other.map(describe).join('; ') }));
    } else {
      const all = compare(m, found.ref.m);
      const words = advice(all);
      notes.push(t('check.ref', { ref: describe(found.ref) }));
      if (found.changed.length) notes.push(t('check.changed', { list: found.changed.join(', ') }));
      lines = words.lines;
      first = words.tryFirst ?? '';
      rows = all.map((r) => ({
        name: t(`metric.${r.metric}` as Key), ref: format(r.metric, r.ref), now: format(r.metric, r.now), diff: signed(r.diff) + (percent(r.metric) ? ' %' : ' dB'), clear: r.clear,
      }));
    }
    return { notes, lines, first, rows };
  }

  function failure() {
    if (!fail) return null;
    const { why, detail } = fail;
    const d = c.dev();
    if (why === 'blocked') {
      return { settings: true, title: t('fail.mic.title'), text: t('fail.mic.text'), steps: [t('fail.mic.app1'), t('fail.mic.app2'), t('fail.mic.app3')], detail: '' };
    }
    return {
      settings: false, steps: [] as string[], detail: detail ?? '',
      title: t(why === 'none' ? 'fail.input.none' : why === 'lost' ? 'fail.input.lost' : 'fail.input.busy'),
      text: t(why === 'busy' ? 'fail.input.busyText' : why === 'other' ? 'fail.input.otherText' : d.id === 'manual' ? 'fail.input.plugAny' : 'fail.input.plug', { device: d.short }),
    };
  }

  return {
    tuning: (): boolean => running === 'tune',
    heard, lost, saved, fromFile, tune, measure, tryIt,
    /** Another input: the reference it is compared with can be another one. */
    inputChanged(name: string): void {
      if (input === name) return;
      input = name;
      // two inputs sound different: what was heard so far can't be compared with what comes
      if (running) this.halt();
      else begin();
    },
    async start(): Promise<void> {
      if (!c.card.song()) return;
      visit++;
      open = true;
      say('');
      turns = [];
      await listen();
    },
    /** The screen closes: the microphone goes off, and a running loop goes back to its best tone. */
    stop(): void {
      if (!open) return;
      open = listening = false;
      visit++;
      stopped = true;
      skip?.();
      ref = null;
      fail = null;
      reset();
      c.host.stopListening?.();
      c.touch();
    },
    /** Stops the measurement or the loop, not the listening. */
    halt(): void {
      stopped = true;
      skip?.();
    },
    skip(): void {
      if (canSkip) skip?.();
    },
    retry: listen,
    again(): void {
      tries = 0;
      c.touch();
    },
    toRhythm(): void {
      c.card.switchPart('rhythm');
      begin();
    },
    removeRef(at: number): void {
      const all = refs();
      const gone = all.find((r) => r.at === at);
      if (gone) c.store.set('toneRefs', withoutRef(all, gone));
      begin();
    },
    view() {
      const cur = c.card.song();
      if (!open || !cur) return null;
      const mine = refs().filter((r) => r.artist.toLowerCase() === cur.artist.toLowerCase());
      return {
        artist: cur.artist, song: cur.song, type: typeName(c.card.category()), input, listening, running: running ?? '', canSkip, status, turns, fail: failure(),
        solo: c.card.part() !== 'rhythm', reference: !!ref, byType, noRef: t('match.noRef', { artist: cur.artist }),
        meter: meter(), result: result(), canTune: !!ref && !byType && follows() && !c.dev().unchecked,
        refs: mine.map((r) => ({ id: r.at, name: describe(r) })),
      };
    },
  };
}

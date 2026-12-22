// Tone check (#14): what a played riff measures like, compared with a reference the player saved and with the tone
// type. Only derived measurements, never audio. No DOM, so it can be tested with synthesized signals.
//
// Each measurement is two takes of the same riff (their difference is how much playing varies) and, when the player
// does it, a sustained note followed by a pause (decay and noise floor). A difference counts only when it is larger
// than that variation and than a fixed minimum per measure; anything smaller is reported as "no clear difference".

import { t, type Key } from '../i18n/index.ts';

/** The five relative bands of the tone analysis: id, from, to (Hz). The page names each band and the knob that moves
 *  it most with band.<id> and bandKnob.<id> (src/i18n). */
export type BandId = 'low' | 'lowmid' | 'mid' | 'high' | 'presence';
export const BANDS: [id: BandId, lo: number, hi: number][] = [
  ['low', 80, 250],
  ['lowmid', 250, 700],
  ['mid', 700, 2000],
  ['high', 2000, 5000],
  ['presence', 5000, 10000],
];
const LO = 80;
const HI = 10000;
/** Below this a frame is silence (total power in dB, as the analyser reports it). */
export const SILENT_DB = -70;
/**
 * A band's share is held at this floor (dB below the whole): with almost nothing in it, its level in dB is noise
 * (in Chrome one take read -51 dB and the next -92 dB for the same tone), and a knob there changes nothing audible.
 */
export const BAND_FLOOR_DB = -40;
/** A sample this close to full scale means the input clipped. */
const CLIP = 0.99;

/** One analyser frame: total level (dB), power per band, spectral centroid (Hz), RMS and peak of the samples. */
export interface FrameStats {
  t: number;
  level: number;
  bands: number[];
  centroid: number;
  rms: number;
  peak: number;
  /** One ringing note in this frame; null for silence, a chord, noise. */
  note: Note | null;
}

/** A single note: its pitch (Hz) and the share of its power above the fourth overtone, in dB of the whole. */
export interface Note {
  f0: number;
  upper: number;
}

/** The least share of overtones told apart: below it a note is simply clean, and hiss would count as overtones. */
const UPPER_FLOOR_DB = -28;

/** Pitches looked for: a little under the low D of a dropped tuning up to the 17th fret of the high E. */
const NOTE_LO = 70;
const NOTE_HI = 900;

/**
 * The single note in a spectrum of power per bin. The pitch is the highest one whose first six multiples hold nearly
 * all the power any pitch can claim (half the pitch would claim the same lines, twice the pitch misses every other).
 * No note when those lines hold too little of the power below the fifth multiple: a chord or noise.
 */
export function noteIn(power: ArrayLike<number>, binHz: number): Note | null {
  const sum = (from: number, to: number): number => {
    let s = 0;
    for (let k = Math.max(1, Math.ceil(from / binHz)); k <= to / binHz && k < power.length; k++) s += power[k];
    return s;
  };
  const line = (f: number): number => sum(f - 2 * binHz, f + 2 * binHz);
  const lines = (f: number, n: number): number => {
    let s = 0;
    for (let h = 1; h <= n; h++) s += line(f * h);
    return s;
  };
  // lines closer together than their own width can't be told apart
  const from = Math.max(NOTE_LO, 6 * binHz);
  let best = 0;
  for (let f = from; f <= NOTE_HI; f += binHz / 2) best = Math.max(best, lines(f, 6));
  if (best <= 0) return null;
  let f0 = 0;
  let claimed = 0;
  for (let f = NOTE_HI; f >= from; f -= binHz / 2) {
    const s = lines(f, 6);
    if (s >= best * 0.9) {
      if (s <= claimed) break; // past the top of this peak
      claimed = s;
      f0 = f;
    } else if (f0) break;
  }
  const low = sum(f0 / 2, f0 * 4.5);
  if (lines(f0, 4) < low * 0.7) return null;
  // the pitch between the bins, from the middle of its first line that has power
  let weight = 0;
  let mid = 0;
  for (let h = 1; h <= 4; h++) {
    for (let k = Math.ceil((f0 * h) / binHz - 2); k <= (f0 * h) / binHz + 2 && k < power.length; k++) {
      weight += power[k];
      mid += (power[k] * k * binHz) / h;
    }
  }
  const all = sum(f0 / 2, HI);
  return { f0: weight > 0 ? mid / weight : f0, upper: Math.max(UPPER_FLOOR_DB, 10 * Math.log10(sum(f0 * 4.5, HI) / all + 1e-12)) };
}

/** From an analyser frame: `db` the spectrum in dB per bin (bins `binHz` apart) and `time` the samples. */
export function frameStats(t: number, db: ArrayLike<number>, binHz: number, time: ArrayLike<number>): FrameStats {
  const bands = BANDS.map(() => 0);
  const power = Float64Array.from(db, (v) => (Number.isFinite(v) ? 10 ** (v / 10) : 0));
  let total = 0;
  let mag = 0;
  let weighted = 0;
  for (let k = Math.ceil(LO / binHz); k <= Math.floor(HI / binHz) && k < db.length; k++) {
    const p = power[k];
    const f = k * binHz;
    total += p;
    mag += Math.sqrt(p);
    weighted += Math.sqrt(p) * f; // the usual spectral centroid: weighted by magnitude, not power
    const j = BANDS.findIndex(([, a, b]) => f >= a && f < b);
    if (j >= 0) bands[j] += p;
  }
  let sq = 0;
  let peak = 0;
  for (let i = 0; i < time.length; i++) {
    sq += time[i] * time[i];
    peak = Math.max(peak, Math.abs(time[i]));
  }
  const level = 10 * Math.log10(total + 1e-20);
  return {
    t,
    level,
    bands,
    centroid: mag > 0 ? weighted / mag : 0,
    rms: Math.sqrt(sq / (time.length || 1)),
    peak,
    note: level > SILENT_DB ? noteIn(power, binHz) : null,
  };
}

/** The measures of one take (riff). Bands are each band's share of the total in dB, so loudness does not count. */
export interface TakeMetrics {
  bands: number[];
  centroid: number;
  crest: number;
  level: number;
}
export type Take = { ok: true; m: TakeMetrics } | { ok: false; reason: 'silence' | 'clipping' };

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/** One take from its frames: refused when there is too little signal, or when the input clipped. */
export function take(frames: FrameStats[]): Take {
  const loud = frames.filter((f) => f.level > SILENT_DB && f.rms > 1e-4);
  if (loud.length < 20) return { ok: false, reason: 'silence' };
  if (loud.filter((f) => f.peak >= CLIP).length > loud.length * 0.02) return { ok: false, reason: 'clipping' };
  const share = BANDS.map((_, j) => mean(loud.map((f) => f.bands[j] / (f.bands.reduce((a, b) => a + b, 0) || 1))));
  return {
    ok: true,
    m: {
      bands: share.map((s) => Math.max(BAND_FLOOR_DB, 10 * Math.log10(s + 1e-12))),
      centroid: mean(loud.map((f) => f.centroid)),
      crest: median(loud.map((f) => 20 * Math.log10(f.peak / f.rms))),
      level: mean(loud.map((f) => f.level)),
    },
  };
}

/** What a sustained note and the pause after it show; null for what the recording does not. */
export interface Sustain {
  /** How long the note takes to drop 20 dB (ms). */
  decay: number | null;
  /** The level of the pause (dBFS). */
  noise: number | null;
  /** The note, from 0.3 to 1 s after the pick: the pick itself is gone, and a clean note has lost its first overtones
   *  while a distorted one keeps them. Null when the pause is not quiet: then the hiss would count as overtones. */
  note: Note | null;
}

/** From a sustained note followed by a pause. */
export function sustain(frames: FrameStats[]): Sustain | null {
  const lv = frames.map((f) => 20 * Math.log10(f.rms + 1e-9));
  if (frames.length < 20) return null;
  const half = Math.ceil(lv.length / 2);
  const loudest = (from: number, to: number): number => {
    let p = from;
    for (let i = from; i < to; i++) if (lv[i] > lv[p]) p = i;
    return p;
  };
  // The note's peak is the loudest frame after the last attack in the first half: the end of the riff may still ring
  // when the recording starts, and the player may strike again. An attack: 10 dB up from the low after a 20 dB drop.
  let p = loudest(0, half);
  for (;;) {
    let i = p + 1;
    while (i < half && lv[i] > lv[p] - 20) i++;
    let low = i;
    let rise = -1;
    for (let j = i; j < half; j++) {
      if (lv[j] < lv[low]) low = j;
      else if (lv[j] >= lv[low] + 10) {
        rise = j;
        break;
      }
    }
    if (rise < 0) break;
    let end = rise;
    while (end < lv.length && frames[end].t - frames[rise].t <= 300) end++;
    p = loudest(rise, end);
  }
  if (lv[p] < -60) return null; // no note
  const drop = lv.findIndex((v, i) => i > p && v <= lv[p] - 20);
  const tail = lv.slice(Math.floor(lv.length * 0.8));
  const quiet = median(tail);
  const noise = quiet <= lv[p] - 35 ? quiet : null;
  return {
    decay: drop < 0 ? null : frames[drop].t - frames[p].t,
    noise,
    note: noise == null ? null : steadyNote(frames.filter((f) => f.t >= frames[p].t + 300 && f.t <= frames[p].t + 1000)),
  };
}

/** The note the frames agree on: null when a third of them hear none or another pitch. */
function steadyNote(frames: FrameStats[]): Note | null {
  const heard = frames.flatMap((f) => f.note ?? []);
  if (heard.length < 5) return null;
  const f0 = median(heard.map((n) => n.f0));
  const same = heard.filter((n) => Math.abs(n.f0 / f0 - 1) < 0.03);
  return same.length >= (frames.length * 2) / 3 ? { f0, upper: median(same.map((n) => n.upper)) } : null;
}

export const METRICS = ['low', 'lowmid', 'mid', 'high', 'presence', 'centroid', 'crest', 'decay', 'noise', 'harmonics'] as const;
export type Metric = (typeof METRICS)[number];
type Values = Partial<Record<Metric, number>>;

/** A measurement: the mean of two takes, how far they were apart, and decay, noise and overtones when measured. */
export interface Measurement {
  v: Values;
  spread: Values;
  /** Pitch (Hz) of the note the overtones were measured on. */
  note?: number;
}

/** Two takes further apart than this: the player did not repeat the riff closely enough to compare. */
const UNSTEADY: Values = { low: 3, lowmid: 3, mid: 3, high: 3, presence: 3, centroid: 15, crest: 3 };

export function measurement(a: TakeMetrics, b: TakeMetrics, s?: Partial<Sustain> | null): Measurement {
  const v: Values = {};
  const spread: Values = {};
  METRICS.slice(0, 5).forEach((m, j) => {
    v[m] = (a.bands[j] + b.bands[j]) / 2;
    spread[m] = Math.abs(a.bands[j] - b.bands[j]);
  });
  v.centroid = (a.centroid + b.centroid) / 2;
  spread.centroid = (Math.abs(a.centroid - b.centroid) / v.centroid) * 100; // per cent
  v.crest = (a.crest + b.crest) / 2;
  spread.crest = Math.abs(a.crest - b.crest);
  if (s?.decay != null) v.decay = s.decay;
  if (s?.noise != null) v.noise = s.noise;
  if (!s?.note) return { v, spread };
  v.harmonics = s.note.upper;
  return { v, spread, note: s.note.f0 };
}

/** What is played now, for the live meter: one take. It has no second take, so only the reference's variation counts. */
export function liveMeasurement(a: TakeMetrics): Measurement {
  const v: Values = { centroid: a.centroid, crest: a.crest };
  METRICS.slice(0, 5).forEach((m, j) => { v[m] = a.bands[j] });
  return { v, spread: {} };
}

/** Whether the two takes were too far apart for a reliable comparison. */
export const unsteady = (m: Measurement): boolean =>
  Object.entries(UNSTEADY).some(([k, max]) => (m.spread[k as Metric] ?? 0) > (max as number));

/**
 * Smallest difference that counts, whatever the takes did: bands, crest, noise and overtones in dB, centroid and decay in %.
 * Decay, noise and overtones come from one note and one silence, with no second take to show how much they vary: how a note
 * dies away depends on the pick attack, the string and how it is stopped. So only a large difference counts.
 */
const MIN: Record<Metric, number> = { low: 1, lowmid: 1, mid: 1, high: 1, presence: 1, centroid: 5, crest: 1, decay: 50, noise: 6, harmonics: 6 };
const PERCENT = new Set<Metric>(['centroid', 'decay']);

export interface Row {
  metric: Metric;
  now: number;
  ref: number;
  /** Now minus reference: dB, or per cent of the reference for centroid and decay. */
  diff: number;
  /** How large a difference has to be to count. */
  tol: number;
  clear: boolean;
}

/** Whether both measured the overtones of the same note, give or take a semitone: a higher note has fewer that the
 *  speaker lets through, whatever the tone. */
const sameNote = (a: Measurement, b: Measurement): boolean =>
  a.note != null && b.note != null && Math.abs(12 * Math.log2(a.note / b.note)) < 1.1;

export function compare(now: Measurement, ref: Measurement): Row[] {
  return METRICS.flatMap((m) => {
    const a = now.v[m];
    const b = ref.v[m];
    if (a == null || b == null || (m === 'harmonics' && !sameNote(now, ref))) return [];
    const diff = PERCENT.has(m) ? ((a - b) / Math.abs(b || 1)) * 100 : a - b;
    const tol = Math.max(MIN[m], (now.spread[m] ?? 0) + (ref.spread[m] ?? 0));
    return [{ metric: m, now: a, ref: b, diff, tol, clear: Math.abs(diff) > tol }];
  });
}

/** advice.<metric>.more / .less in the catalogues: a clear difference in words. */
const say = (m: Metric, more: boolean): string => t(`advice.${m}.${more ? 'more' : 'less'}` as Key);
const KNOB: Partial<Record<Metric, string>> = { low: 'Bass', lowmid: 'Mid', mid: 'Mid', high: 'Treble', presence: 'Presence' };

/** In words: each clear difference, and one adjustment to try before measuring again (a band knob only: one
 *  measure is not enough to tell gain or compression settings). */
export function advice(rows: Row[]): { lines: string[]; tryFirst: string | null } {
  const clear = rows.filter((r) => r.clear);
  if (!clear.length) {
    return { lines: [t('advice.none')], tryFirst: null };
  }
  const lines = clear.map((r) => say(r.metric, r.diff > 0) + ` (${r.diff > 0 ? '+' : ''}${r.diff.toFixed(1)}${PERCENT.has(r.metric) ? ' %' : ' dB'}).`);
  const band = clear.filter((r) => KNOB[r.metric]).sort((a, b) => Math.abs(b.diff) / b.tol - Math.abs(a.diff) / a.tol)[0];
  const tryFirst = band
    ? t(band.diff > 0 ? 'advice.tryLower' : 'advice.tryHigher', { knob: KNOB[band.metric] as string })
    : null;
  return { lines, tryFirst };
}

// ---------- References ----------

/** How the sound reached the page: the device's own USB audio, a microphone (or any other input), or an audio file
 *  the player chose (a recording of the tone they want, such as an isolated guitar track). */
export type Capture = 'usb' | 'mic' | 'file';

/** Names of inputs that are a microphone: built in, a headset, a webcam. */
const MIC = /micro|\bmic\b|built-?in|ingebouwd|airpods|headset|webcam|camera/i;

/**
 * How the sound reaches the page. With a connected device: its own USB audio, or else a microphone. Without a
 * connection (no device, or a preset file) `own` matches any input, so the input's name decides: a microphone, or else
 * a line or USB input.
 */
export function captureOf(label: string, own: RegExp): Capture {
  if (own.source === '.') return MIC.test(label) ? 'mic' : 'usb';
  return own.test(label) ? 'usb' : 'mic';
}

export interface ToneRef {
  artist: string;
  /** Empty: for the artist; else only for this song. */
  song: string;
  guitar: string;
  device: string;
  capture: Capture;
  /** The rig or live tone the device had, when the page knew it. */
  rig: string;
  category: string;
  at: number;
  m: Measurement;
}

/** The conditions a reference must share with a new measurement to be compared at all. A recording from a file was
 *  made with another guitar and chain anyway: it is the target, whatever the player plays it with. */
export const sameKind = (a: Pick<ToneRef, 'guitar' | 'device' | 'capture'>, b: Pick<ToneRef, 'guitar' | 'device' | 'capture'>): boolean =>
  a.capture === 'file' || b.capture === 'file' || (a.guitar === b.guitar && a.device === b.device && a.capture === b.capture);

const refId = (r: ToneRef): string => [r.artist.toLowerCase(), r.song.toLowerCase(), r.guitar, r.device, r.capture].join('|');

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
function cleanValues(raw: unknown): Values | null {
  if (!raw || typeof raw !== 'object') return null;
  const out: Values = {};
  for (const m of METRICS) {
    const x = (raw as Record<string, unknown>)[m];
    if (num(x)) out[m] = x;
  }
  return out;
}

/** References from storage: anything that is not a complete reference is left out. */
export function cleanRefs(raw: unknown): ToneRef[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r: Record<string, unknown>) => {
    if (!r || typeof r !== 'object') return [];
    const s = (k: string) => (typeof r[k] === 'string' ? (r[k] as string) : null);
    const m = r.m as Record<string, unknown> | undefined;
    const v = cleanValues(m?.v);
    const spread = cleanValues(m?.spread);
    const capture = s('capture');
    if (capture !== 'usb' && capture !== 'mic' && capture !== 'file') return [];
    if (!s('artist') || s('guitar') == null || (!s('device') && capture !== 'file') || !v || !spread || !num(r.at)) return [];
    if (!METRICS.slice(0, 5).every((k) => num(v[k]))) return [];
    return [{
      artist: s('artist') as string, song: s('song') ?? '', guitar: s('guitar') as string, device: s('device') ?? '',
      capture, rig: s('rig') ?? '', category: s('category') ?? '', at: r.at as number, m: { v, spread, ...(num(m?.note) && m.note > 0 ? { note: m.note } : {}) },
    }];
  });
}

/** Adds a reference, replacing the one for the same artist, song, guitar, device and capture. */
export function withRef(refs: ToneRef[], ref: ToneRef): ToneRef[] {
  return [...refs.filter((r) => refId(r) !== refId(ref)), ref].slice(-200);
}

export const withoutRef = (refs: ToneRef[], ref: ToneRef): ToneRef[] => refs.filter((r) => refId(r) !== refId(ref));

export interface Found {
  /** The reference to compare with: a recording chosen for this song, else this song's, else the artist's, with the
   *  same guitar, device and capture. */
  ref?: ToneRef;
  /** Conditions that changed since the reference: rig and tone type. */
  changed: string[];
  /** References of this artist that cannot be compared: another guitar, device or capture. */
  other: ToneRef[];
}

export function findRef(refs: ToneRef[], now: Omit<ToneRef, 'at' | 'm'>): Found {
  const mine = refs.filter((r) => r.artist.toLowerCase() === now.artist.toLowerCase());
  const fits = mine.filter((r) => sameKind(r, now) && (r.song === '' || r.song.toLowerCase() === now.song.toLowerCase()));
  const ref = fits.find((r) => r.song !== '' && r.capture === 'file') ?? fits.find((r) => r.song !== '') ?? fits.find((r) => r.song === '');
  const changed: string[] = [];
  if (ref && ref.rig && now.rig && ref.rig !== now.rig) changed.push(t('ref.changedRig', { then: ref.rig, now: now.rig }));
  if (ref && ref.category && now.category && ref.category !== now.category) changed.push(t('ref.changedType'));
  return { ref, changed, other: mine.filter((r) => !sameKind(r, now)) };
}

/**
 * A reference from a recording: its frames split in two halves, measured as the two takes of a riff (their
 * difference is how much the recording varies). Null with the reason when a half is silent or clipped.
 */
export function fromRecording(frames: FrameStats[]): { ok: true; m: Measurement } | { ok: false; reason: 'silence' | 'clipping' } {
  const half = Math.floor(frames.length / 2);
  const a = take(frames.slice(0, half));
  const b = take(frames.slice(half));
  if (!a.ok) return a;
  if (!b.ok) return b;
  return { ok: true, m: measurement(a.m, b.m) };
}

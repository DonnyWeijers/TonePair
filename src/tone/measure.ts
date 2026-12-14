// Tone check (#14): what a played riff measures like, compared with a reference the player saved and with the tone
// type. Only derived measurements, never audio. No DOM, so it can be tested with synthesized signals.
//
// Each measurement is two takes of the same riff (their difference is how much playing varies) and, when the player
// does it, a sustained note followed by a pause (decay and noise floor). A difference counts only when it is larger
// than that variation and than a fixed minimum per measure; anything smaller is reported as "no clear difference".

/** The five relative bands of the tone analysis: name, from, to (Hz), the knob that moves it most. */
export const BANDS: [name: string, lo: number, hi: number, knob: string][] = [
  ['Laag', 80, 250, 'Bass'],
  ['Laag-mid', 250, 700, 'Mid (laag)'],
  ['Mid', 700, 2000, 'Mid'],
  ['Hoog', 2000, 5000, 'Treble'],
  ['Presence / lucht', 5000, 10000, 'Presence'],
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
}

/** From an analyser frame: `db` the spectrum in dB per bin (bins `binHz` apart) and `time` the samples. */
export function frameStats(t: number, db: ArrayLike<number>, binHz: number, time: ArrayLike<number>): FrameStats {
  const bands = BANDS.map(() => 0);
  let total = 0;
  let mag = 0;
  let weighted = 0;
  for (let k = Math.ceil(LO / binHz); k <= Math.floor(HI / binHz) && k < db.length; k++) {
    const p = Number.isFinite(db[k]) ? 10 ** (db[k] / 10) : 0;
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
  return {
    t,
    level: 10 * Math.log10(total + 1e-20),
    bands,
    centroid: mag > 0 ? weighted / mag : 0,
    rms: Math.sqrt(sq / (time.length || 1)),
    peak,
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

/** From a sustained note followed by a pause: how long the note takes to drop 20 dB (ms) and the level of the pause
 *  (dBFS). Either is null when the recording does not show it (the note never dropped that far, no quiet pause). */
export function sustain(frames: FrameStats[]): { decay: number | null; noise: number | null } | null {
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
  return { decay: drop < 0 ? null : frames[drop].t - frames[p].t, noise: quiet <= lv[p] - 35 ? quiet : null };
}

export const METRICS = ['low', 'lowmid', 'mid', 'high', 'presence', 'centroid', 'crest', 'decay', 'noise'] as const;
export type Metric = (typeof METRICS)[number];
type Values = Partial<Record<Metric, number>>;

/** A measurement: the mean of two takes, how far they were apart, and decay and noise when measured. */
export interface Measurement {
  v: Values;
  spread: Values;
}

/** Two takes further apart than this: the player did not repeat the riff closely enough to compare. */
const UNSTEADY: Values = { low: 3, lowmid: 3, mid: 3, high: 3, presence: 3, centroid: 15, crest: 3 };

export function measurement(a: TakeMetrics, b: TakeMetrics, s?: { decay: number | null; noise: number | null } | null): Measurement {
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
  return { v, spread };
}

/** Whether the two takes were too far apart for a reliable comparison. */
export const unsteady = (m: Measurement): boolean =>
  Object.entries(UNSTEADY).some(([k, max]) => (m.spread[k as Metric] ?? 0) > (max as number));

/**
 * Smallest difference that counts, whatever the takes did: bands, crest and noise in dB, centroid and decay in %.
 * Decay and noise come from one note and one silence, with no second take to show how much they vary: how a note
 * dies away depends on the pick attack, the string and how it is stopped. So only a large difference counts.
 */
const MIN: Record<Metric, number> = { low: 1, lowmid: 1, mid: 1, high: 1, presence: 1, centroid: 5, crest: 1, decay: 50, noise: 6 };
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

export function compare(now: Measurement, ref: Measurement): Row[] {
  return METRICS.flatMap((m) => {
    const a = now.v[m];
    const b = ref.v[m];
    if (a == null || b == null) return [];
    const diff = PERCENT.has(m) ? ((a - b) / Math.abs(b || 1)) * 100 : a - b;
    const tol = Math.max(MIN[m], (now.spread[m] ?? 0) + (ref.spread[m] ?? 0));
    return [{ metric: m, now: a, ref: b, diff, tol, clear: Math.abs(diff) > tol }];
  });
}

const SAY: Record<Metric, [more: string, less: string]> = {
  low: ['Meer laag dan je referentie', 'Minder laag dan je referentie'],
  lowmid: ['Meer laag-mid dan je referentie', 'Minder laag-mid dan je referentie'],
  mid: ['Meer mid dan je referentie', 'Minder mid dan je referentie'],
  high: ['Meer hoog dan je referentie', 'Minder hoog dan je referentie'],
  presence: ['Meer lucht (presence) dan je referentie', 'Minder lucht (presence) dan je referentie'],
  centroid: ['Helderder dan je referentie', 'Donkerder dan je referentie'],
  crest: ['Meer pieken boven het gemiddelde dan je referentie (minder compressie of vervorming)', 'Minder pieken boven het gemiddelde dan je referentie (meer compressie of vervorming)'],
  decay: ['Klinkt langer uit dan je referentie', 'Klinkt korter uit dan je referentie'],
  noise: ['Meer ruis in de stilte dan bij je referentie', 'Minder ruis in de stilte dan bij je referentie'],
};
const KNOB: Partial<Record<Metric, string>> = { low: 'Bass', lowmid: 'Mid', mid: 'Mid', high: 'Treble', presence: 'Presence' };

/** In words: each clear difference, and one adjustment to try before measuring again (a band knob only: one
 *  measure is not enough to tell gain or compression settings). */
export function advice(rows: Row[]): { lines: string[]; tryFirst: string | null } {
  const clear = rows.filter((r) => r.clear);
  if (!clear.length) {
    return { lines: ['Geen duidelijk verschil met je referentie: alles valt binnen wat je spel van opname tot opname verschilt.'], tryFirst: null };
  }
  const lines = clear.map((r) => SAY[r.metric][r.diff > 0 ? 0 : 1] + ` (${r.diff > 0 ? '+' : ''}${r.diff.toFixed(1)}${PERCENT.has(r.metric) ? ' %' : ' dB'}).`);
  const band = clear.filter((r) => KNOB[r.metric]).sort((a, b) => Math.abs(b.diff) / b.tol - Math.abs(a.diff) / a.tol)[0];
  const tryFirst = band
    ? `Probeer eerst ${KNOB[band.metric]} een halve stap ${band.diff > 0 ? 'lager' : 'hoger'} en meet opnieuw.`
    : null;
  return { lines, tryFirst };
}

// ---------- References ----------

/** How the sound reached the page: the device's own USB audio, or a microphone (or any other input). */
export type Capture = 'usb' | 'mic';

/** Names of inputs that are a microphone: built in, a headset, a webcam. */
const MIC = /micro|\bmic\b|built-?in|ingebouwd|airpods|headset|webcam|camera/i;

/**
 * How the sound reaches the page. With a connected device: its own USB audio, or else a microphone. With no device
 * ("Geen apparaat" matches any input) the input's name decides: a microphone, or else a line or USB input.
 */
export function captureOf(label: string, device: string, own: RegExp): Capture {
  if (device === 'manual') return MIC.test(label) ? 'mic' : 'usb';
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

/** The conditions a reference must share with a new measurement to be compared at all. */
export const sameKind = (a: Pick<ToneRef, 'guitar' | 'device' | 'capture'>, b: Pick<ToneRef, 'guitar' | 'device' | 'capture'>): boolean =>
  a.guitar === b.guitar && a.device === b.device && a.capture === b.capture;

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
    if (!s('artist') || s('guitar') == null || !s('device') || (capture !== 'usb' && capture !== 'mic') || !v || !spread || !num(r.at)) return [];
    if (!METRICS.slice(0, 5).every((k) => num(v[k]))) return [];
    return [{
      artist: s('artist') as string, song: s('song') ?? '', guitar: s('guitar') as string, device: s('device') as string,
      capture, rig: s('rig') ?? '', category: s('category') ?? '', at: r.at as number, m: { v, spread },
    }];
  });
}

/** Adds a reference, replacing the one for the same artist, song, guitar, device and capture. */
export function withRef(refs: ToneRef[], ref: ToneRef): ToneRef[] {
  return [...refs.filter((r) => refId(r) !== refId(ref)), ref].slice(-200);
}

export const withoutRef = (refs: ToneRef[], ref: ToneRef): ToneRef[] => refs.filter((r) => refId(r) !== refId(ref));

export interface Found {
  /** The reference to compare with: this song's, else the artist's, with the same guitar, device and capture. */
  ref?: ToneRef;
  /** Conditions that changed since the reference: rig and tone type. */
  changed: string[];
  /** References of this artist that cannot be compared: another guitar, device or capture. */
  other: ToneRef[];
}

export function findRef(refs: ToneRef[], now: Omit<ToneRef, 'at' | 'm'>): Found {
  const mine = refs.filter((r) => r.artist.toLowerCase() === now.artist.toLowerCase());
  const fits = mine.filter((r) => sameKind(r, now) && (r.song === '' || r.song.toLowerCase() === now.song.toLowerCase()));
  const ref = fits.find((r) => r.song !== '') ?? fits.find((r) => r.song === '');
  const changed: string[] = [];
  if (ref && ref.rig && now.rig && ref.rig !== now.rig) changed.push(`rig of toon: toen "${ref.rig}", nu "${now.rig}"`);
  if (ref && ref.category && now.category && ref.category !== now.category) changed.push('toontype');
  return { ref, changed, other: mine.filter((r) => !sameKind(r, now)) };
}

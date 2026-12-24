// What each tone type measures like (#14), from labelled takes, and whether that is good enough to judge by. No files, no page:
// scripts/calibrate.ts reads the recordings.
//
// A range is a middle and a spread per measure. A take gets the tone type whose ranges fit it best. Whether that works is only
// tested on rigs the ranges were not made from: takes of one rig are alike, so leaving out single takes would flatter the result.

import { METRICS, type Metric } from '../src/tone/measure.ts';
import { CATS, type Category } from '../src/tone/data.ts';

export const DEVICES = ['kemper', 'fx100'] as const;
export type Device = (typeof DEVICES)[number];
export type Input = 'usb' | 'mic';
export const TYPES = Object.keys(CATS) as Category[];

export interface Sample {
  type: Category;
  device: Device;
  input: Input;
  rig: string;
  v: Partial<Record<Metric, number>>;
}
export type Range = [middle: number, spread: number];
export type Ranges = Record<Category, Partial<Record<Metric, Range>>>;

/** The rigs each tone type needs per device: with one left out, the other three still make a range. */
export const RIGS = 2;
/** Of the takes of rigs the ranges have not seen: this share has to get the right tone type, over all and per type. */
export const RIGHT = 0.8;
export const RIGHT_PER_TYPE = 0.6;

/** Not the noise floor: that is the input and the room, not the tone type. */
const USED = METRICS.filter((m) => m !== 'noise');
/** Heard and timed in proportions: twice as bright, half as long. */
const LOG = new Set<Metric>(['centroid', 'decay']);
/** The least spread: a few alike rigs must not make a range narrower than one player repeats a riff. */
const LEAST: Record<Metric, number> = {
  low: 1, lowmid: 1, mid: 1, high: 1, presence: 1, centroid: Math.log(1.05), crest: 1, decay: Math.log(1.5), noise: 6, harmonics: 3,
};

const scaled = (m: Metric, x: number): number => (LOG.has(m) ? Math.log(Math.max(x, 1)) : x);
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const rigOf = (s: Sample): string => `${s.device}|${s.rig.toLowerCase()}`;

function groups<T>(items: T[], key: (item: T) => string): T[][] {
  const out = new Map<string, T[]>();
  for (const item of items) out.set(key(item), [...(out.get(key(item)) ?? []), item]);
  return [...out.values()];
}

/** The range of one measure: every rig counts once, however many takes it has. Null with fewer than two rigs. */
function range(m: Metric, samples: Sample[]): Range | null {
  const rigs = groups(samples.filter((s) => s.v[m] != null), rigOf).map((g) => g.map((s) => scaled(m, s.v[m] as number)));
  if (rigs.length < 2) return null;
  const middles = rigs.map(mean);
  const middle = mean(middles);
  const between = middles.reduce((a, x) => a + (x - middle) ** 2, 0) / (middles.length - 1);
  const within = mean(rigs.map((r, i) => mean(r.map((x) => (x - middles[i]) ** 2))));
  return [middle, Math.max(LEAST[m], Math.sqrt(between + within))];
}

export function fit(samples: Sample[]): Ranges {
  return Object.fromEntries(TYPES.map((type) => {
    const mine = samples.filter((s) => s.type === type);
    return [type, Object.fromEntries(USED.flatMap((m) => {
      const r = range(m, mine);
      return r ? [[m, r]] : [];
    }))];
  })) as Ranges;
}

/** The tone type that fits best, over the measures that the take and every type have. Null when there are none. */
export function judge(v: Sample['v'], ranges: Ranges): Category | null {
  const shared = USED.filter((m) => v[m] != null && TYPES.every((type) => ranges[type][m]));
  if (!shared.length) return null;
  const off = (type: Category): number => shared.reduce((sum, m) => {
    const [middle, spread] = ranges[type][m] as Range;
    return sum + ((scaled(m, v[m] as number) - middle) / spread) ** 2 / 2 + Math.log(spread);
  }, 0);
  return TYPES.reduce((best, type) => (off(type) < off(best) ? type : best));
}

export interface Verdict {
  /** What is still to be recorded: rigs per tone type and device. */
  missing: { type: Category; device: Device; rigs: number }[];
  /** Per tone type: how often a take of an unseen rig got each tone type. */
  heard: Partial<Record<Category, Partial<Record<Category, number>>>>;
  /** The share of right answers; null when nothing could be judged. */
  right: number | null;
  /** Tone types that were right too rarely. */
  weak: Category[];
  ready: boolean;
}

/** Tests the ranges of one input on rigs they were not made from. */
export function validate(samples: Sample[]): Verdict {
  const missing = TYPES.flatMap((type) => DEVICES.flatMap((device) => {
    const have = groups(samples.filter((s) => s.type === type && s.device === device), rigOf).length;
    return have < RIGS ? [{ type, device, rigs: RIGS - have }] : [];
  }));
  const heard: Verdict['heard'] = {};
  let [right, all] = [0, 0];
  for (const left of groups(samples, rigOf)) {
    const ranges = fit(samples.filter((s) => rigOf(s) !== rigOf(left[0])));
    for (const s of left) {
      const type = judge(s.v, ranges);
      if (!type) continue;
      const row = (heard[s.type] ??= {});
      row[type] = (row[type] ?? 0) + 1;
      all++;
      if (type === s.type) right++;
    }
  }
  const weak = TYPES.filter((type) => {
    const row = heard[type];
    return row && (row[type] ?? 0) / Object.values(row).reduce((a, b) => a + b, 0) < RIGHT_PER_TYPE;
  });
  const share = all ? right / all : null;
  return { missing, heard, right: share, weak, ready: !missing.length && !weak.length && share != null && share >= RIGHT };
}

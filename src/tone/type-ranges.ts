// The tone match without a saved tone (#14): what a tone type measures like becomes the reference. The numbers come from the
// owner's recordings (scripts/calibrate.ts writes type-ranges.json); while that file is empty there is no such reference.

import { CATS, isCategory, type Guitar } from './data.ts';
import { METRICS, type Capture, type Metric, type ToneRef } from './measure.ts';
import data from './type-ranges.json' with { type: 'json' };

/** The middle and the spread of one measure; for the brightness and the decay of their natural logarithm. */
export type Range = [middle: number, spread: number];
export type Ranges = Record<keyof typeof CATS, Partial<Record<Metric, Range>>>;
/** Per input: the ranges, and the pickups they were recorded with. They hold for no other kind. */
export type TypeRanges = Partial<Record<Capture, { pickup: Guitar['pickup']; types: Ranges }>>;
export const TYPE_RANGES = data as unknown as TypeRanges;

/** Heard and timed in proportions: twice as bright, half as long. */
export const LOG = new Set<Metric>(['centroid', 'decay']);
/** How far from the middle still counts as the tone type, in spreads. A first choice, not measured. */
const WITHIN = 1.5;
/** The live meter hears no single note, so only the measures of a riff. */
const HEARD = METRICS.slice(0, 7);
const BAND_COUNT = 5;

/** The tone type as a reference, or null without ranges for this input and these pickups. */
export function typeRef(now: Omit<ToneRef, 'at' | 'm'>, pickup: Guitar['pickup'], all = TYPE_RANGES): ToneRef | null {
  const set = all[now.capture];
  if (!set || set.pickup !== pickup || !isCategory(now.category)) return null;
  const ranges = set.types[now.category];
  if (!HEARD.slice(0, BAND_COUNT).every((m) => ranges[m])) return null;
  const m: ToneRef['m'] = { v: {}, spread: {} };
  for (const k of HEARD) {
    const r = ranges[k];
    if (!r) continue;
    const wide = r[1] * WITHIN;
    m.v[k] = LOG.has(k) ? Math.exp(r[0]) : r[0];
    m.spread[k] = LOG.has(k) ? (Math.exp(wide) - 1) * 100 : wide; // compare() takes per cent there
  }
  return { ...now, song: '', at: 0, m };
}

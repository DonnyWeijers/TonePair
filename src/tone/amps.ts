// The user's own amps for "no device" (manual mode): a layout of the controls the amp has and the scale of its knobs.
// The tone is worked out for the full set of knobs; the fold rules move what the amp lacks into what it has, and the
// effects chain lists the blocks a tone type asks for. Stored locally. No DOM, so it can be unit-tested.

import { t, type Key } from '../i18n/index.ts';
import { CHAIN } from './chain.ts';
import { REC, type Settings } from './data.ts';
import { G, type Group } from './params.ts';

/** 3-band EQ with Presence, 3-band EQ, Bass/Treble only, or a single Tone knob. */
export const EQS = ['threeP', 'three', 'two', 'tone'] as const;
export type Eq = (typeof EQS)[number];
/** 0-10, 1-10 and 0-12 are numbers on the knob; clock is positions: 0 is 7 o'clock, 10 is 5 o'clock. */
export const SCALES = ['0-10', '1-10', '0-12', 'clock'] as const;
export type Scale = (typeof SCALES)[number];

/** What an amp has: no brand names, only controls. */
export interface Layout {
  eq: Eq;
  /** Volume and Master: the gain is the Volume and Master sets the level. */
  master: boolean;
  /** Reverb and delay built into the amp (shown on the amp, not as pedals). */
  reverb: boolean;
  delay: boolean;
}

export interface OwnAmp extends Layout {
  id: string;
  name: string;
  scale: Scale;
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim().slice(0, 40) : '');
const flag = (v: unknown): boolean => v === true;
const isEq = (v: unknown): v is Eq => EQS.includes(v as Eq);
const isScale = (v: unknown): v is Scale => SCALES.includes(v as Scale);

/** The stored list, kept only as far as it is valid: an entry without a usable id goes, a wrong field gets its default. */
export function cleanAmps(raw: unknown): OwnAmp[] {
  const out: OwnAmp[] = [];
  for (const a of Array.isArray(raw) ? raw : []) {
    const { id, name, eq, master, reverb, delay, scale } = (a ?? {}) as Record<string, unknown>;
    if (typeof id !== 'string' || !/^[a-z0-9]{1,16}$/.test(id) || out.some((x) => x.id === id)) continue;
    out.push({
      id,
      name: text(name) || t('amp.default'),
      eq: isEq(eq) ? eq : 'threeP',
      master: flag(master),
      reverb: flag(reverb),
      delay: flag(delay),
      scale: isScale(scale) ? scale : '0-10',
    });
  }
  return out;
}

/** A new amp with an id that is not in use. */
export function addAmp(own: OwnAmp[]): OwnAmp[] {
  let n = own.length + 1;
  while (own.some((a) => a.id === 'a' + n)) n++;
  return [...own, { id: 'a' + n, name: t('amp.mine', { n }), eq: 'threeP', master: false, reverb: false, delay: false, scale: '0-10' }];
}

/** Without an own amp: the knobs nearly every amp has, with reverb and delay. */
export const GENERIC: Layout = { eq: 'threeP', master: false, reverb: true, delay: true };

const clamp10 = (x: number): number => Math.min(10, Math.max(0, x));
const half = (x: number): number => Math.round(x * 2) / 2;

/** Moves what the amp lacks into what it has. `saved`: a remembered tone, already as the player set it on this kind of
 *  amp: only the Tone knob is worked out when it is missing. */
export function foldInto(v: Settings, layout: Layout, saved?: Settings): void {
  if (layout.eq === 'tone') v.tone = clamp10(saved?.tone ?? 0.6 * v.treble + 0.4 * v.presence);
  else if (!saved && (layout.eq === 'three' || layout.eq === 'two')) v.treble = clamp10(v.treble + 0.5 * (v.presence - 5));
}

/** Keys of the tips that say what the fold rules did, or what the amp has to do without. */
export function foldTips(v: Settings, layout: Layout): Key[] {
  const tips: Key[] = [];
  if (layout.eq === 'two' || layout.eq === 'tone') tips.push(v.mid >= 5.5 ? 'amp.tip.midUp' : v.mid <= 4.5 ? 'amp.tip.midDown' : 'amp.tip.midFlat');
  if (layout.eq === 'tone') tips.push('amp.tip.tone');
  else if (layout.eq !== 'threeP' && Math.abs(v.presence - 5) >= 0.5) tips.push('amp.tip.presence');
  if (layout.master) tips.push('amp.tip.master');
  return tips;
}

/** The knob groups of an amp: only its controls. Reverb and delay built into the amp are groups of the amp. */
export function groupsFor(layout: Layout): Record<string, Group> {
  const pick = (g: string, keys: string[]): Group => ({ ...G[g], p: Object.fromEntries(keys.map((k) => [k, G[g].p[k]])) });
  const eq: Record<Eq, Record<string, [number, string, number]>> = {
    threeP: { bass: G.eq.p.bass, mid: G.eq.p.mid, treble: G.eq.p.treble, presence: G.eq.p.presence },
    three: { bass: G.eq.p.bass, mid: G.eq.p.mid, treble: G.eq.p.treble },
    two: { bass: G.eq.p.bass, treble: G.eq.p.treble },
    tone: { tone: [0, 'Tone', 5] },
  };
  const amp = pick('amp', ['gain']);
  if (layout.master) amp.p = { gain: [G.amp.p.gain[0], 'Volume', G.amp.p.gain[2]] };
  return {
    amp,
    eq: { ...G.eq, p: eq[layout.eq] },
    ...(layout.delay ? { dly: pick('dly', ['dly_mix', 'dly_fb']) } : {}),
    ...(layout.reverb ? { rev: pick('rev', ['rev_mix', 'rev_time']) } : {}),
  };
}

const RANGE: Record<Exclude<Scale, 'clock'>, [number, number]> = { '0-10': [0, 10], '1-10': [1, 10], '0-12': [0, 12] };

/** A value (0-10) on a numeric scale of an amp, to half a unit and kept inside the range. */
export function toScale(v: number, scale: Exclude<Scale, 'clock'>): number {
  const [lo, hi] = RANGE[scale];
  return Math.min(hi, Math.max(lo, half(lo + (clamp10(v) / 10) * (hi - lo))));
}

/** A number on an amp's scale back to 0-10. */
export const fromScale = (x: number, scale: Exclude<Scale, 'clock'>): number => ((x - RANGE[scale][0]) / (RANGE[scale][1] - RANGE[scale][0])) * 10;

/** Clock position of a value (0-10), to the half hour: 0 is 7 o'clock, 5 is 12 and 10 is 5 o'clock. */
export function clock(v: number): number {
  const h = 7 + half(clamp10(v));
  return h >= 13 ? h - 12 : h;
}

const hours = (h: number): string => (Number.isInteger(h) ? String(h) : Math.floor(h) + ':30');

/** A value as the amp shows it: a number on its scale or an hour; without an amp, 0-10 with one decimal. */
export const showValue = (v: number, scale?: Scale): string =>
  !scale ? v.toFixed(1) : scale === 'clock' ? hours(clock(v)) : String(toScale(v, scale));

/** A value typed on an amp's scale, as 0-10; undefined when it is not on the scale. */
export function parseShown(raw: string, scale?: Scale): number | undefined {
  const s = raw.trim().replace(',', '.');
  if (scale === 'clock') {
    const m = /^(\d{1,2})(?:[:.](30|5))?$/.exec(s);
    if (!m) return undefined;
    const h = +m[1] + (m[2] ? 0.5 : 0);
    const v = h >= 7 ? h - 7 : h + 5;
    return h >= 1 && h <= 12.5 && v <= 10 ? v : undefined;
  }
  if (!/^\d+(?:\.\d)?$/.test(s)) return undefined;
  const [lo, hi] = RANGE[scale ?? '0-10'];
  return +s >= lo && +s <= hi ? fromScale(+s, scale ?? '0-10') : undefined;
}

/** A knob value in words: 0 barely, 1 low, 2 medium, 3 high. */
export const level = (v: number): 0 | 1 | 2 | 3 => (v < 1.5 ? 0 : v < 3.5 ? 1 : v < 6.5 ? 2 : 3);

/** One block of the effects chain: where it goes and its main values (knob key and 0-10 value). */
export interface ChainItem {
  id: string;
  where: 'before' | 'loop';
  values: [key: string, value: number][];
}

const BEFORE = ['in', 'cmp', 'drive'];
const MAIN: Record<string, string[]> = {
  cmp: ['cmp_int'],
  drive: ['drv_drive', 'drv_tone', 'drv_vol'],
  mod: ['mod_rate', 'mod_depth', 'mod_mix'],
  dly: ['dly_mix', 'dly_fb'],
  rev: ['rev_mix', 'rev_time'],
};

/** The blocks a tone type turns on, in signal order. Reverb and delay that the amp has built in are not pedals. */
export function effectsChain(category: string, layout: Layout, v: Settings): ChainItem[] {
  const on = Object.hasOwn(REC, category) ? REC[category as keyof typeof REC].on : [];
  return CHAIN.filter((id) => on.includes(id) && !(id === 'rev' && layout.reverb) && !(id === 'dly' && layout.delay)).map((id) => ({
    id,
    where: BEFORE.includes(id) ? 'before' : 'loop',
    values: (MAIN[id] ?? []).map((k): [string, number] => [k, v[k] ?? G[id].p[k][2]]),
  }));
}

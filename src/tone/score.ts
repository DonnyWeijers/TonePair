// Tone match score: how close the tone is to a saved reference. No DOM, no texts.
// The #96 screen uses matchScore() and tryFirst(); the auto-tune (tune.ts) uses score().

import { BANDS, type Measurement, type Row } from './measure.ts';

/** From this score, and with every band inside its tolerance, the tone is matched. */
export const GOAL = 90;
/** From this score the tone is close. */
const CLOSE = 70;
/** A band this many dB off counts as fully off. */
const FAR_DB = 6;
/** Smallest difference that counts, in dB (the same as the tone check's). */
const MIN_TOL = 1.5;

export type MatchState = 'far' | 'close' | 'matched';

export interface MatchScore {
  pct: number;
  state: MatchState;
  /** Now minus saved, per band in dB. */
  diffs: number[];
  /** How far a band may be off: the variation between the two takes of the saved measurement, at least MIN_TOL. */
  tol: number[];
}

/** `now`: the share of each band in dB, as in a measurement (see take() in measure.ts). */
export function matchScore(now: number[], ref: Measurement): MatchScore {
  const diffs = BANDS.map(([id], j) => now[j] - (ref.v[id] as number));
  const tol = BANDS.map(([id]) => Math.max(MIN_TOL, ref.spread[id] ?? 0));
  const raw = Math.round(100 * (1 - diffs.reduce((s, d) => s + Math.min(Math.abs(d), FAR_DB) / FAR_DB, 0) / diffs.length));
  const matched = raw >= GOAL && diffs.every((d, j) => Math.abs(d) <= tol[j]);
  const pct = matched ? raw : Math.min(raw, GOAL - 1);
  return { pct, state: matched ? 'matched' : pct >= CLOSE ? 'close' : 'far', diffs, tol };
}

/** The knob that moves each band most. */
const KNOB = ['bass', 'mid', 'mid', 'treble', 'presence'];

/**
 * One knob change to try first: the band furthest outside its tolerance, a step of 1 when it is 3 dB or more off and
 * else half a step. `value` gives a knob's value, or undefined when the device has no such knob; a knob that cannot
 * move that way is skipped.
 */
export function tryFirst(s: MatchScore, value: (knob: string) => number | undefined): { knob: string; delta: number } | null {
  const order = s.diffs
    .map((d, j) => ({ d, j, over: Math.abs(d) / s.tol[j] }))
    .filter((b) => b.over > 1)
    .sort((a, b) => b.over - a.over);
  for (const { d, j } of order) {
    const v = value(KNOB[j]);
    if (v === undefined) continue;
    const delta = (d > 0 ? -1 : 1) * (Math.abs(d) >= 3 ? 1 : 0.5);
    const to = Math.min(10, Math.max(0, v + delta));
    if (to !== v) return { knob: KNOB[j], delta: Math.round((to - v) * 10) / 10 };
  }
  return null;
}

// Tone match score (#95): how close a measurement is to a reference, from the rows of `compare()`.

export interface Score {
  /** 0 to 100: a difference within its margin scores full, none of it at three times the margin. */
  percent: number;
  /** matched: no clear difference. close: none beyond twice its margin. far: the rest. */
  level: 'matched' | 'close' | 'far';
}

/** The score of the rows, or null when there is nothing to compare. */
export function score(rows: Row[]): Score | null {
  if (!rows.length) return null;
  const over = rows.map((r) => Math.abs(r.diff) / r.tol);
  const worst = Math.max(...over);
  const mean = over.reduce((a, e) => a + Math.min(1, Math.max(0, (3 - e) / 2)), 0) / rows.length;
  return { percent: Math.round(mean * 100), level: worst <= 1 ? 'matched' : worst <= 2 ? 'close' : 'far' };
}

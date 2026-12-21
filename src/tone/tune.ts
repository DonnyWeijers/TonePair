// Auto-tune: the closed loop of the tone match. Measure, compare with the reference, turn one tone knob, measure again,
// keep the turn when the match got better and take it back (with a smaller step) when it did not, until the tone
// matches or no knob can still help. No DOM, no texts: the page does the measuring and the writing (src/audio.ts).
//
// Only the four tone knobs are turned: each moves one part of the spectrum that the measurement sees. Gain,
// compression and effects change several measures at once, so one round cannot tell which way to turn them.

import type { Metric, Row } from './measure.ts';
import { score } from './score.ts';

/** The knobs the loop may turn, and the measures (bands) each one moves. */
export const TUNE_KNOBS: Record<string, Metric[]> = {
  bass: ['low'],
  mid: ['lowmid', 'mid'],
  treble: ['high'],
  presence: ['presence'],
};
/** The first turn of a knob (ToneMatch scale 0-10). */
export const FIRST_STEP = 1.5;
/** A knob whose step has been halved below this has nothing left to give. */
export const MIN_STEP = 0.25;
/** The loop stops after this many measurements, whatever the score. */
export const MAX_ROUNDS = 10;

export type Knobs = Record<string, number>;

export interface Tune {
  /** The best tone measured so far: its knobs, score and rows. */
  best: { knobs: Knobs; percent: number; error: number; rows: Row[] } | null;
  /** The next turn per knob. */
  step: Knobs;
  /** The knob that was turned before the last measurement. */
  turned: string | null;
  round: number;
}

export type Next =
  /** Set these knobs (the best tone with one knob turned) and measure again. */
  | { kind: 'set'; knobs: Knobs; knob: string; from: number; to: number; percent: number }
  /** Stop and keep these knobs: the best tone measured. */
  | { kind: 'done'; knobs: Knobs; percent: number; why: 'matched' | 'converged' | 'rounds' };

/** A new loop over these knobs (the ones the device has). */
export function startTune(knobs: string[]): Tune {
  return { best: null, step: Object.fromEntries(knobs.filter((k) => k in TUNE_KNOBS).map((k) => [k, FIRST_STEP])), turned: null, round: 0 };
}

const round1 = (v: number): number => Math.round(Math.min(10, Math.max(0, v)) * 10) / 10;

export interface Turn { knob: string; from: number; to: number }

/**
 * The knob to turn first: the one of the band furthest off, in margins, among the knobs that can still turn that way.
 * `step` gives the turn per knob; a knob without one, or with one below MIN_STEP, stays where it is.
 */
export function firstTurn(rows: Row[], knobs: Knobs, step: Knobs): Turn | null {
  let turn: Turn | null = null;
  let worst = 1; // a difference within its margin does not count
  for (const [knob, metrics] of Object.entries(TUNE_KNOBS)) {
    if (!(knob in step) || step[knob] < MIN_STEP) continue;
    for (const r of rows) {
      if (!metrics.includes(r.metric) || !r.clear) continue;
      const off = Math.abs(r.diff) / r.tol;
      const from = knobs[knob];
      const to = round1(from + (r.diff > 0 ? -1 : 1) * step[knob]);
      if (off > worst && to !== from) {
        worst = off;
        turn = { knob, from, to };
      }
    }
  }
  return turn;
}

/**
 * One round: `rows` compares the tone of `knobs` (the values the device had while it was measured) with the reference.
 * Returns the loop's new state and what to do next. Returns null when there is nothing to compare.
 */
export function tuneStep(state: Tune, knobs: Knobs, rows: Row[]): { state: Tune; next: Next } | null {
  const s = score(rows);
  if (!s) return null;
  const step = { ...state.step };
  let best = state.best;
  const error = distance(rows);
  if (!best || error < best.error) {
    best = { knobs: pick(knobs, step), percent: s.percent, error, rows };
  } else if (state.turned) {
    // no better: back to the best tone, and a smaller turn of this knob next time
    step[state.turned] /= 2;
  }
  const round = state.round + 1;
  const done = (why: 'matched' | 'converged' | 'rounds') => ({
    state: { best, step, turned: null, round },
    next: { kind: 'done', knobs: best.knobs, percent: best.percent, why } as Next,
  });
  if (s.level === 'matched') return done('matched'); // then also the best: it scores 100
  if (round >= MAX_ROUNDS) return done('rounds');

  const turn = firstTurn(best.rows, best.knobs, step);
  if (!turn) return done('converged');
  return {
    state: { best, step, turned: turn.knob, round },
    next: { kind: 'set', knobs: { ...best.knobs, [turn.knob]: turn.to }, ...turn, percent: s.percent },
  };
}

/**
 * How far the rows are from the reference, for deciding whether a turn helped: each difference beyond its margin, in
 * margins, summed. Unlike the score it keeps falling while a band that is far off comes closer.
 */
export const distance = (rows: Row[]): number => rows.reduce((a, r) => a + Math.max(0, Math.abs(r.diff) / r.tol - 1), 0);

const pick = (knobs: Knobs, keys: Knobs): Knobs => Object.fromEntries(Object.keys(keys).map((k) => [k, knobs[k]]));

// Tone match score (#95): how close a measurement is to a reference, from the rows of `compare()`. No DOM, no texts.
import type { Row } from './measure.ts';

export interface Score {
  /** 0 to 100: a difference within its margin scores full, none of it at three times the margin. 100 is only for matched. */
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
  if (worst <= 1) return { percent: 100, level: 'matched' };
  // a rounded 99.6 % still has a difference beyond its margin
  return { percent: Math.min(99, Math.round(mean * 100)), level: worst <= 2 ? 'close' : 'far' };
}

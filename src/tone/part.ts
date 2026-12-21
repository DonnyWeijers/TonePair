// Parts of a song: the rhythm part is the suggested tone, the lead part (solo) is derived from it by a fixed rule.
// No DOM, so it can be unit-tested.

import type { Category, Settings } from './data.ts';

export type Part = 'rhythm' | 'lead';

const within = (v: number): number => Math.round(Math.min(10, Math.max(0, v)) * 10) / 10;

/**
 * The lead part of a rhythm part: more gain (less where the tone is a lead or high gain already), more mid so the
 * solo cuts through, the delay on with at least a modest mix, and the drive block on for crunch and below. Everything
 * else stays as it is. `rhythm` holds a value for every knob; the arguments are not changed.
 */
export function leadPart(category: Category, rhythm: Settings, rhythmOn: Record<string, boolean>): { params: Settings; on: Record<string, boolean> } {
  const high = category === 'lead' || category === 'high_gain';
  const params = { ...rhythm };
  params.gain = within(rhythm.gain + (high ? 0.5 : 1));
  params.mid = within(rhythm.mid + (category === 'lead' ? 0.5 : 1));
  params.dly_mix = within(Math.max(rhythm.dly_mix, category === 'high_gain' ? 2 : 2.5));
  const on: Record<string, boolean> = { ...rhythmOn, dly: true };
  if (category === 'clean' || category === 'edge' || category === 'crunch') on.drive = true;
  return { params, on };
}

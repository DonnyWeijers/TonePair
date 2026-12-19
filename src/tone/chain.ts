// The signal chain: the knob groups in the order the guitar's signal passes them, and which of them are on. One list
// for the result card's strip, the order of the knob panels and manual mode's chain in words. No DOM.

import { isCategory, REC } from './data.ts';
import { G, type Group } from './params.ts';

/** A block is a knob group: the ids are the keys of G in params.ts. */
export type BlockId = 'in' | 'cmp' | 'drive' | 'amp' | 'eq' | 'cab' | 'mod' | 'dly' | 'rev';

/** Guitar to speaker. */
export const CHAIN: readonly BlockId[] = ['in', 'cmp', 'drive', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev'];

/** The summary's knobs, in order. */
export const CORE: readonly string[] = ['gain', 'bass', 'mid', 'treble', 'presence'];

/** The blocks this device has, in signal order. */
export const chainOf = (groups: Record<string, Group>): BlockId[] => CHAIN.filter((id) => Object.hasOwn(groups, id));

/** Which effect blocks a tone type switches on, for every group with a switch. */
export function onFor(category: string): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const g in G) out[g] = isCategory(category) && REC[category].on.includes(g);
  return out;
}

/** A block with a switch is on when it is switched on; the others are always on. */
export const blockOn = (group: Group, id: string, on: Record<string, boolean>): boolean => !group.fx || !!on[id];

/** The knobs of a block that are not in the summary: what its panel shows. */
export const panelKeys = (group: Group): string[] => Object.keys(group.p).filter((k) => !CORE.includes(k));

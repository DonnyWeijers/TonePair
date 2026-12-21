// The signal chain: the blocks of the tone in the order the signal passes them. A block is a knob group, so the ids
// are the keys of G in params.ts. The summary, the strip of blocks and the order of the panels all read this list.

import type { Group } from './params.ts';

export type BlockId = 'in' | 'cmp' | 'drive' | 'amp' | 'eq' | 'cab' | 'mod' | 'dly' | 'rev';
/** Guitar to speaker: gate, compressor, drive, amp, EQ, cabinet, modulation, delay, reverb. */
export const CHAIN: readonly BlockId[] = ['in', 'cmp', 'drive', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev'];
/** The summary's knobs, in order. */
export const CORE: readonly string[] = ['gain', 'bass', 'mid', 'treble', 'presence'];

/** The blocks this device has, in signal order. */
export const chainOf = (groups: Record<string, Group>): BlockId[] => CHAIN.filter((id) => id in groups);

/** The core knobs this device has. */
export const coreOf = (groups: Record<string, Group>): string[] => CORE.filter((k) => Object.values(groups).some((g) => k in g.p));

/** The knobs a block's panel shows: all but the core knobs, which are in the summary. */
export const panelKnobs = (group: Group): string[] => Object.keys(group.p).filter((k) => !CORE.includes(k));

/** The blocks that are on, in signal order. A block without a switch is always on. */
export const blocksOn = (groups: Record<string, Group>, on: Record<string, boolean>): BlockId[] =>
  chainOf(groups).filter((id) => !groups[id].fx || on[id]);

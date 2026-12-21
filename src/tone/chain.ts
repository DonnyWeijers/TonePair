// The signal chain as the Kemper runs it: Input, stomps A-D, the stack (amplifier, EQ, cabinet), then X, MOD, delay
// and reverb. A block with a slot sits where its slot puts it. Also which blocks are on, and the core knobs. No DOM.

import { isCategory, REC } from './data.ts';
import { G, type Group, type SlotName } from './params.ts';

export interface ChainBlock {
  key: string;
  /** The block's chosen slot; undefined for a block with a fixed place. */
  slot?: SlotName;
  /** Effect block (has an on/off switch). A fixed block without it belongs to the input or the stack. */
  fx?: boolean;
}

const PRE: readonly SlotName[] = ['A', 'B', 'C', 'D'];
const POST: readonly SlotName[] = ['X', 'MOD'];

/** The blocks in signal order. Stomps in A-D go after the first fixed block (Input), X and MOD after the stack. */
export function chainOrder(blocks: readonly ChainBlock[]): string[] {
  const fixed = blocks.filter((b) => !b.slot);
  const pre = blocks.filter((b) => b.slot && PRE.includes(b.slot)).sort((a, b) => PRE.indexOf(a.slot!) - PRE.indexOf(b.slot!));
  const post = blocks.filter((b) => b.slot && POST.includes(b.slot)).sort((a, b) => POST.indexOf(a.slot!) - POST.indexOf(b.slot!));
  if (!pre.length && !post.length) return blocks.map((b) => b.key);
  let stackEnd = -1;
  fixed.forEach((b, i) => { if (!b.fx) stackEnd = i; });
  const out: string[] = [];
  fixed.forEach((b, i) => {
    out.push(b.key);
    if (i === 0) out.push(...pre.map((x) => x.key));
    if (i === stackEnd) out.push(...post.map((x) => x.key));
  });
  return out;
}

/** A block is a knob group: the ids are the keys of G in params.ts. */
export type BlockId = 'in' | 'cmp' | 'drive' | 'amp' | 'eq' | 'cab' | 'mod' | 'dly' | 'rev';

/** Guitar to speaker, for a device without slots; chainOrder() moves the blocks that have one. */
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

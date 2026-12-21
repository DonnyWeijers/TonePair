// The signal chain as the Kemper runs it: Input, stomps A-D, the stack (amplifier, EQ, cabinet), then X, MOD, delay
// and reverb. A block with a slot sits where its slot puts it.

import type { SlotName } from './params.ts';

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

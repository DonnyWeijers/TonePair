// The signal chain as the Kemper runs it, and what moving a block in it means: Input, stomps A-D, the stack
// (amplifier, EQ, cabinet), then X, MOD, delay and reverb. Only blocks with a slot can move; moving one picks its slot.

import type { SlotName } from './params.ts';

export interface ChainBlock {
  key: string;
  /** The block's chosen slot; undefined for a block with a fixed place. */
  slot?: SlotName;
  /** Effect block (has an on/off switch). A fixed block without it belongs to the input or the stack. */
  fx?: boolean;
  /** Slots this block may use, in order of preference (default A-D and X). */
  slots?: readonly SlotName[];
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

export type Placement = { ok: true; slots: Record<string, SlotName> } | { ok: false; reason: 'pre' | 'post' };

/**
 * The slots that follow from a new order of the chain (as chainOrder gives it, with one block moved). A movable block
 * before the first block of the stack (`stack`) gets A, B, C or D in turn; one after it gets X, then MOD.
 * 'pre': a block that may not sit before the stack, or more than four there. 'post': more than X and MOD can hold.
 */
export function placeSlots(order: readonly string[], blocks: readonly ChainBlock[], stack: string): Placement {
  const by = new Map(blocks.map((b) => [b.key, b]));
  const at = order.indexOf(stack);
  const movable = order.filter((k) => by.get(k)?.slot);
  const pre = movable.filter((k) => order.indexOf(k) < at);
  const post = movable.filter((k) => order.indexOf(k) > at);
  const may = (k: string, s: SlotName) => (by.get(k)?.slots ?? [...PRE, 'X']).includes(s);
  if (pre.length > PRE.length || pre.some((k) => !may(k, 'A'))) return { ok: false, reason: 'pre' };
  const slots: Record<string, SlotName> = {};
  pre.forEach((k, i) => { slots[k] = PRE[i]; });
  // After the stack: X comes before MOD. A block that can only use X takes it; one that may use MOD takes MOD when X
  // is taken, or keeps MOD when it had it.
  const onlyX = post.filter((k) => !may(k, 'MOD'));
  const modOk = post.filter((k) => may(k, 'MOD'));
  if (onlyX.length > 1 || post.length > 2) return { ok: false, reason: 'post' };
  for (const k of onlyX) slots[k] = 'X';
  for (const k of modOk) slots[k] = onlyX.length || by.get(k)?.slot === 'MOD' || modOk.length > 1 ? 'MOD' : 'X';
  if (modOk.length === 2) slots[modOk[0]] = 'X';
  return { ok: true, slots };
}

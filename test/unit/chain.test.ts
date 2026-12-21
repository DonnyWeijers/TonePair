import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chainOrder, type ChainBlock } from '../../src/tone/chain.ts';

// The Kemper's blocks as the app lists them: fixed input and stack, three stomps with a slot, delay and reverb.
const kemper = (drive = 'A', cmp = 'B', mod = 'MOD'): ChainBlock[] => [
  { key: 'in' }, { key: 'amp' }, { key: 'eq' }, { key: 'cab' },
  { key: 'drive', slot: drive as 'A', fx: true }, { key: 'cmp', slot: cmp as 'B', fx: true },
  { key: 'mod', slot: mod as 'MOD', fx: true },
  { key: 'dly', fx: true }, { key: 'rev', fx: true },
];

test('chain order: stomps in A-D after the input, X and MOD after the stack, in slot order', () => {
  assert.deepEqual(chainOrder(kemper()), ['in', 'drive', 'cmp', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev']);
  assert.deepEqual(chainOrder(kemper('C', 'A')), ['in', 'cmp', 'drive', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev']);
  assert.deepEqual(chainOrder(kemper('X', 'B', 'MOD')), ['in', 'cmp', 'amp', 'eq', 'cab', 'drive', 'mod', 'dly', 'rev']);
  // a device without slots keeps its own order
  assert.deepEqual(chainOrder([{ key: 'amp' }, { key: 'dly', fx: true }]), ['amp', 'dly']);
});

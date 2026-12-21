import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chainOrder, placeSlots, type ChainBlock } from '../../src/tone/chain.ts';

// The Kemper's blocks as the app lists them: fixed input and stack, three movable stomps, delay and reverb.
const kemper = (drive = 'A', cmp = 'B', mod = 'MOD'): ChainBlock[] => [
  { key: 'in' }, { key: 'amp' }, { key: 'eq' }, { key: 'cab' },
  { key: 'drive', slot: drive as 'A', fx: true }, { key: 'cmp', slot: cmp as 'B', fx: true },
  { key: 'mod', slot: mod as 'MOD', fx: true, slots: ['MOD', 'X'] },
  { key: 'dly', fx: true }, { key: 'rev', fx: true },
];

test('chain order: stomps in A-D after the input, X and MOD after the stack, in slot order', () => {
  assert.deepEqual(chainOrder(kemper()), ['in', 'drive', 'cmp', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev']);
  assert.deepEqual(chainOrder(kemper('C', 'A')), ['in', 'cmp', 'drive', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev']);
  assert.deepEqual(chainOrder(kemper('X', 'B', 'MOD')), ['in', 'cmp', 'amp', 'eq', 'cab', 'drive', 'mod', 'dly', 'rev']);
  // a device without slots keeps its own order
  assert.deepEqual(chainOrder([{ key: 'amp' }, { key: 'dly', fx: true }]), ['amp', 'dly']);
});

test('moving a block picks its slot from its place', () => {
  const b = kemper('A', 'X');
  // compressor from after the stack to before the drive: A, drive moves up to B
  assert.deepEqual(placeSlots(['in', 'cmp', 'drive', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev'], b, 'amp'), { ok: true, slots: { cmp: 'A', drive: 'B', mod: 'MOD' } });
  // drive after the stack takes X; modulation keeps MOD
  assert.deepEqual(placeSlots(['in', 'cmp', 'amp', 'eq', 'cab', 'drive', 'mod', 'dly', 'rev'], kemper(), 'amp'), { ok: true, slots: { cmp: 'A', drive: 'X', mod: 'MOD' } });
  // modulation alone after the stack keeps its slot; it moves to MOD when X is taken
  assert.deepEqual(placeSlots(['in', 'drive', 'cmp', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev'], kemper('A', 'B', 'X'), 'amp'), { ok: true, slots: { drive: 'A', cmp: 'B', mod: 'X' } });
  assert.deepEqual(placeSlots(['in', 'drive', 'amp', 'eq', 'cab', 'mod', 'cmp', 'dly', 'rev'], kemper('A', 'B', 'X'), 'amp'), { ok: true, slots: { drive: 'A', cmp: 'X', mod: 'MOD' } });
});

test('a place the Kemper has no slot for is refused', () => {
  // modulation cannot use A-D
  assert.deepEqual(placeSlots(['in', 'mod', 'drive', 'cmp', 'amp', 'eq', 'cab', 'dly', 'rev'], kemper(), 'amp'), { ok: false, reason: 'pre' });
  // drive and compressor both after the stack: only one X
  assert.deepEqual(placeSlots(['in', 'amp', 'eq', 'cab', 'drive', 'cmp', 'mod', 'dly', 'rev'], kemper(), 'amp'), { ok: false, reason: 'post' });
});

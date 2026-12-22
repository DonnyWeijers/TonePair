import assert from 'node:assert/strict';
import { test } from 'node:test';
import { manual } from '../../src/ui/devices/manual.ts';
import { blockOn, CHAIN, chainOf, chainOrder, CORE, onFor, panelKeys, type ChainBlock } from '../../src/tone/chain.ts';
import { CATS, REC } from '../../src/tone/data.ts';
import { G } from '../../src/tone/params.ts';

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

test('chain: every knob group once, guitar to speaker', () => {
  assert.deepEqual([...CHAIN].sort(), Object.keys(G).sort()); // a new group cannot be left out of the strip
  assert.equal(new Set(CHAIN).size, CHAIN.length);
  assert.deepEqual(CHAIN, ['in', 'cmp', 'drive', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev']);
  // the Kemper has every block, in signal order whatever the key order of its groups
  assert.deepEqual(chainOf(G), CHAIN);
  assert.deepEqual(chainOf({ rev: G.rev, amp: G.amp, eq: G.eq, dly: G.dly }), ['amp', 'eq', 'dly', 'rev']);
  // no device: only the blocks it has
  assert.deepEqual(chainOf(manual.groups()), ['amp', 'eq', 'dly', 'rev']);
});

test('chain: the core knobs exist and are in the summary only; a panel shows the rest', () => {
  for (const k of CORE) assert.equal(Object.values(G).filter((g) => Object.hasOwn(g.p, k)).length, 1, k);
  assert.deepEqual(panelKeys(G.amp), ['definition', 'clarity', 'power_sagging', 'compressor']);
  assert.deepEqual(panelKeys(G.eq), []); // all in the summary: the EQ panel shows its tip and points to them
  assert.deepEqual(panelKeys(manual.groups().amp), []);
  assert.deepEqual(panelKeys(G.rev), ['rev_mix', 'rev_time', 'rev_damp', 'rev_pre']);
});

test('chain: blocks on per tone type', () => {
  const lit = (c: string) => CHAIN.filter((id) => blockOn(G[id], id, onFor(c)));
  const always = ['in', 'amp', 'eq', 'cab']; // no switch: always on
  assert.deepEqual(lit('clean'), ['in', 'cmp', 'amp', 'eq', 'cab', 'rev']);
  assert.deepEqual(lit('lead'), ['in', 'drive', 'amp', 'eq', 'cab', 'dly', 'rev']);
  assert.deepEqual(lit('high_gain'), ['in', 'cmp', 'drive', 'amp', 'eq', 'cab']);
  for (const c of Object.keys(CATS) as (keyof typeof CATS)[]) {
    assert.deepEqual(lit(c), CHAIN.filter((id) => always.includes(id) || REC[c].on.includes(id)), c);
  }
  // an unknown tone type switches every effect block off
  assert.deepEqual(lit('nonsense'), always);
  // a switch the player turned on counts
  assert.equal(blockOn(G.mod, 'mod', { ...onFor('clean'), mod: true }), true);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATS, REC } from '../../src/tone/data.ts';
import { blocksOn, CHAIN, chainOf, CORE, coreOf, panelKnobs } from '../../src/tone/chain.ts';
import { G } from '../../src/tone/params.ts';
import { cleanGuitars, guitarList } from '../../src/tone/guitars.ts';

test('chain: every group is a block once, in signal order', () => {
  assert.deepEqual([...CHAIN].sort(), Object.keys(G).sort());
  assert.deepEqual(CHAIN, ['in', 'cmp', 'drive', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev']);
});

test('chain: a device shows the blocks it has, in signal order whatever its own order', () => {
  const some = { rev: G.rev, amp: G.amp, dly: G.dly, eq: G.eq };
  assert.deepEqual(chainOf(some), ['amp', 'eq', 'dly', 'rev']);
  assert.deepEqual(chainOf({}), []);
});

test('chain: the core knobs are in the summary, a block panel keeps the others', () => {
  assert.deepEqual(CORE, ['gain', 'bass', 'mid', 'treble', 'presence']);
  assert.deepEqual(coreOf(G), ['gain', 'bass', 'mid', 'treble', 'presence']);
  assert.deepEqual(coreOf({ amp: { ...G.amp, p: { definition: G.amp.p.definition } } }), []);
  assert.deepEqual(panelKnobs(G.amp), ['definition', 'clarity', 'power_sagging', 'compressor']);
  assert.deepEqual(panelKnobs(G.eq), []);
  // every knob is in exactly one place
  const placed = [...coreOf(G), ...chainOf(G).flatMap((id) => panelKnobs(G[id]))];
  assert.deepEqual(placed.sort(), Object.values(G).flatMap((g) => Object.keys(g.p)).sort());
});

test('chain: blocks on per tone type; blocks without a switch are always on', () => {
  const on = (c: keyof typeof CATS) => blocksOn(G, Object.fromEntries(Object.keys(G).map((g) => [g, REC[c].on.includes(g)])));
  assert.deepEqual(on('clean'), ['in', 'cmp', 'amp', 'eq', 'cab', 'rev']);
  assert.deepEqual(on('crunch'), ['in', 'amp', 'eq', 'cab', 'rev']);
  assert.deepEqual(on('lead'), ['in', 'drive', 'amp', 'eq', 'cab', 'dly', 'rev']);
  assert.deepEqual(on('high_gain'), ['in', 'cmp', 'drive', 'amp', 'eq', 'cab']);
  for (const c of Object.keys(CATS) as (keyof typeof CATS)[]) for (const id of ['in', 'amp', 'eq', 'cab']) assert.ok(on(c).includes(id), c + id);
});

test('guitars saved by earlier versions load and are listed first', () => {
  // version 14 stored { id, name, base, trim }; a missing or odd trim and a long name were repaired on load
  const stored = [
    { id: 'g1', name: 'Goudtop', base: 'hb', trim: 1 },
    { id: 'lp', name: 'Mijn gitaar met humbuckers', base: 'hb', trim: 0 },
    { id: 'g2', name: '  Oud  ', base: 'sc', trim: 7 },
    { id: 'hb', name: 'clashes with a pickup type', base: 'hb', trim: 0 },
    { id: 'g3', name: 'No such pickup', base: 'nope', trim: 0 },
  ];
  const own = cleanGuitars(stored);
  assert.deepEqual(own.map((g) => [g.id, g.name, g.trim]), [['g1', 'Goudtop', 1], ['lp', 'Mijn gitaar met humbuckers', 0], ['g2', 'Oud', 0]]);
  const list = guitarList(own);
  assert.deepEqual(list.slice(0, 3).map(([id]) => id), ['g1', 'lp', 'g2']);
  assert.equal(list.length, 3 + 7);
});

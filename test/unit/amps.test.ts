// Own amps (#72): layouts, the fold rules, the scales, the clock and the effects chain. Pure logic, no DOM.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addAmp, cleanAmps, clock, effectsChain, foldInto, foldTips, fromScale, groupsFor, level, parseShown, showValue, toScale, type Layout } from '../../src/tone/amps.ts';
import { t } from '../../src/i18n/index.ts';
import { CHAIN } from '../../src/tone/chain.ts';
import { CATS, REC, type Category } from '../../src/tone/data.ts';
import { G } from '../../src/tone/params.ts';
import { cleanSaved } from '../../src/tone/suggest.ts';

const three: Layout = { eq: 'three', master: false, reverb: false, delay: false };
const keys = (g: Record<string, { p: object }>, id: string) => Object.keys(g[id].p);

test('chain: the shared list holds every group once', () => {
  assert.deepEqual([...CHAIN].sort(), Object.keys(G).sort());
});

test('fold: a missing Presence moves half its change to Treble', () => {
  const v = { treble: 5, presence: 7 };
  foldInto(v, three);
  assert.equal(v.treble, 6);
  const low = { treble: 5, presence: 3 };
  foldInto(low, { ...three, eq: 'two' });
  assert.equal(low.treble, 4);
  const top = { treble: 9.8, presence: 10 };
  foldInto(top, three);
  assert.equal(top.treble, 10); // kept within 0-10
  const keep = { treble: 5, presence: 7 };
  foldInto(keep, { ...three, eq: 'threeP' });
  assert.equal(keep.treble, 5); // an amp with Presence keeps it
  const saved = { treble: 6, presence: 7 };
  foldInto(saved, three, { treble: 6 });
  assert.equal(saved.treble, 6); // a remembered tone was folded when it was saved
});

test('fold: a single Tone knob is 60% Treble and 40% Presence, or what was remembered', () => {
  const v: Record<string, number> = { treble: 5, presence: 7.5 };
  foldInto(v, { ...three, eq: 'tone' });
  assert.equal(v.tone, 6);
  foldInto(v, { ...three, eq: 'tone' }, { tone: 2 });
  assert.equal(v.tone, 2);
  assert.equal(v.treble, 5); // the other values stay for a device that has them
});

test('fold: a missing Mid becomes a tip', () => {
  assert.deepEqual(foldTips({ mid: 6.5, treble: 5, presence: 5 }, { ...three, eq: 'two' }), ['amp.tip.midUp']);
  assert.deepEqual(foldTips({ mid: 4.5, treble: 5, presence: 5 }, { ...three, eq: 'two' }), ['amp.tip.midDown']);
  assert.deepEqual(foldTips({ mid: 5, treble: 5, presence: 5 }, { ...three, eq: 'two' }), ['amp.tip.midFlat']);
  assert.deepEqual(foldTips({ mid: 6.5, treble: 5, presence: 5 }, { ...three, eq: 'tone' }), ['amp.tip.midUp', 'amp.tip.tone']);
  assert.deepEqual(foldTips({ mid: 6.5, treble: 5, presence: 7 }, { ...three, eq: 'three' }), ['amp.tip.presence']);
  assert.deepEqual(foldTips({ mid: 6.5, treble: 5, presence: 5.2 }, three), []); // no change to explain
  assert.deepEqual(foldTips({ mid: 6.5, treble: 5, presence: 7 }, { ...three, eq: 'threeP' }), []);
  assert.deepEqual(foldTips({}, { ...three, master: true }), ['amp.tip.master']);
});

test('groups: only the controls of the layout', () => {
  const g = groupsFor({ eq: 'threeP', master: false, reverb: true, delay: true });
  assert.deepEqual(Object.keys(g), ['amp', 'eq', 'dly', 'rev']);
  assert.deepEqual(keys(g, 'eq'), ['bass', 'mid', 'treble', 'presence']);
  assert.deepEqual(keys(g, 'rev'), ['rev_mix', 'rev_time']);
  const small = groupsFor(three);
  assert.deepEqual(Object.keys(small), ['amp', 'eq']);
  assert.deepEqual(keys(small, 'eq'), ['bass', 'mid', 'treble']);
  assert.deepEqual(keys(groupsFor({ ...three, eq: 'two' }), 'eq'), ['bass', 'treble']);
  assert.deepEqual(keys(groupsFor({ ...three, eq: 'tone' }), 'eq'), ['tone']);
  assert.equal(groupsFor(three).amp.p.gain[1], 'Gain');
  assert.equal(groupsFor({ ...three, master: true }).amp.p.gain[1], 'Volume');
});

test('scales: to the amp, rounded to half a unit and kept inside the range', () => {
  assert.equal(toScale(0, '0-10'), 0);
  assert.equal(toScale(10, '0-10'), 10);
  assert.equal(toScale(6.3, '0-10'), 6.5);
  assert.equal(toScale(6.2, '0-10'), 6);
  assert.equal(toScale(0.2, '0-10'), 0);
  assert.equal(toScale(9.8, '0-10'), 10);
  assert.equal(toScale(0, '1-10'), 1);
  assert.equal(toScale(0.2, '1-10'), 1); // 1.18 rounds down to the first mark
  assert.equal(toScale(10, '1-10'), 10);
  assert.equal(toScale(5, '1-10'), 5.5);
  assert.equal(toScale(0, '0-12'), 0);
  assert.equal(toScale(10, '0-12'), 12);
  assert.equal(toScale(9.9, '0-12'), 12);
  assert.equal(toScale(5, '0-12'), 6);
  assert.equal(toScale(5.4, '0-12'), 6.5);
});

test('scales: back to 0-10, and what a typed value means', () => {
  assert.equal(fromScale(12, '0-12'), 10);
  assert.equal(fromScale(6, '0-12'), 5);
  assert.equal(fromScale(1, '1-10'), 0);
  assert.equal(fromScale(10, '1-10'), 10);
  assert.equal(parseShown('7,5', '0-12'), 6.25);
  assert.equal(parseShown('13', '0-12'), undefined);
  assert.equal(parseShown('0', '1-10'), undefined);
  assert.equal(parseShown('10', '1-10'), 10);
  assert.equal(parseShown('6.55', '0-10'), undefined);
  assert.equal(parseShown('6.5'), 6.5); // no amp chosen: 0-10 with one decimal
  assert.equal(parseShown('11'), undefined);
  assert.equal(parseShown('abc', '0-10'), undefined);
  assert.equal(parseShown('7', 'clock'), 0);
  assert.equal(parseShown('12', 'clock'), 5);
  assert.equal(parseShown('9:30', 'clock'), 2.5);
  assert.equal(parseShown('5', 'clock'), 10);
  assert.equal(parseShown('6', 'clock'), undefined); // the gap under the knob
  assert.equal(parseShown('13', 'clock'), undefined);
});

test('clock: 0 is 7 o\'clock, 5 is 12, 10 is 5 o\'clock, in half hours', () => {
  assert.equal(clock(0), 7);
  assert.equal(clock(2), 9);
  assert.equal(clock(5), 12);
  assert.equal(clock(5.5), 12.5);
  assert.equal(clock(6), 1);
  assert.equal(clock(10), 5);
  assert.equal(clock(-1), 7); // outside the range is kept to the ends
  assert.equal(clock(11), 5);
  assert.equal(showValue(5, 'clock'), '12');
  assert.equal(showValue(2.5, 'clock'), '9:30');
  assert.equal(showValue(5.5, '0-12'), '6.5');
  assert.equal(showValue(6, '0-12'), '7');
  assert.equal(showValue(6.34), '6.3');
});

test('effects chain: signal order and the blocks of every tone type', () => {
  const ids = (c: string, l = three) => effectsChain(c, l, {}).map((e) => e.id);
  assert.deepEqual(ids('clean'), ['cmp', 'rev']);
  assert.deepEqual(ids('edge'), ['rev']);
  assert.deepEqual(ids('crunch'), ['rev']);
  assert.deepEqual(ids('rhythm_drive'), ['cmp', 'rev']);
  assert.deepEqual(ids('lead'), ['drive', 'dly', 'rev']);
  assert.deepEqual(ids('high_gain'), ['cmp', 'drive']); // compressor before drive, whatever the order in REC
  for (const c of Object.keys(CATS) as Category[]) {
    const order = ids(c).map((id) => CHAIN.indexOf(id as (typeof CHAIN)[number]));
    assert.deepEqual(order, [...order].sort((a, b) => a - b), c);
    assert.deepEqual([...ids(c)].sort(), [...REC[c].on].sort(), c);
  }
  assert.deepEqual(ids('unknown'), []); // nothing when no block is on
});

test('effects chain: before the amp or in the loop, main values, built-in effects left out', () => {
  const lead = effectsChain('lead', three, { drv_drive: 2, drv_tone: 5, drv_vol: 5, dly_mix: 2.5, dly_fb: 4, rev_mix: 2, rev_time: 4 });
  assert.deepEqual(lead.map((e) => e.where), ['before', 'loop', 'loop']);
  assert.deepEqual(lead[0].values, [['drv_drive', 2], ['drv_tone', 5], ['drv_vol', 5]]);
  assert.deepEqual(lead[2].values, [['rev_mix', 2], ['rev_time', 4]]);
  const built = effectsChain('lead', { ...three, reverb: true }, {});
  assert.deepEqual(built.map((e) => e.id), ['drive', 'dly']); // the reverb is on the amp
  assert.deepEqual(effectsChain('lead', { ...three, reverb: true, delay: true }, {}).map((e) => e.id), ['drive']);
  assert.deepEqual(effectsChain('clean', { ...three, reverb: true }, {}).map((e) => e.id), ['cmp']);
  assert.deepEqual(effectsChain('edge', { ...three, reverb: true }, {}), []);
});

test('own amps: a broken stored list is cleaned or ignored', () => {
  assert.deepEqual(cleanAmps('x'), []);
  assert.deepEqual(cleanAmps(null), []);
  assert.deepEqual(cleanAmps([null, 3, 'a', {}, { id: '' }, { id: 'A B' }, { id: 'x'.repeat(17) }]), []);
  const [a, b, ...rest] = cleanAmps([
    { id: 'a1', name: '  Combo  ', eq: 'tone', master: true, reverb: true, delay: false, scale: 'clock' },
    { id: 'b2', name: 5, eq: 'nope', master: 'yes', reverb: 1, scale: '0-99', extra: 1 },
    { id: 'a1', name: 'double' },
  ]);
  assert.deepEqual(a, { id: 'a1', name: 'Combo', eq: 'tone', master: true, reverb: true, delay: false, scale: 'clock' });
  assert.deepEqual(b, { id: 'b2', name: t('amp.default'), eq: 'threeP', master: false, reverb: false, delay: false, scale: '0-10' });
  assert.deepEqual(rest, []);
  assert.equal(cleanAmps([{ id: 'n', name: 'x'.repeat(80) }])[0].name.length, 40);
});

test('own amps: a new amp gets a free id', () => {
  const one = addAmp([]);
  assert.equal(one.length, 1);
  assert.deepEqual(cleanAmps(one), one);
  const two = addAmp(one);
  assert.notEqual(two[0].id, two[1].id);
});

test('effects chain: values in words', () => {
  assert.deepEqual([0, 1.4, 1.5, 3.4, 3.5, 6.4, 6.5, 10].map(level), [0, 0, 1, 1, 2, 2, 3, 3]);
});

test('a remembered tone keeps the Tone knob of an amp that has one', () => {
  assert.equal(cleanSaved({ category: 'clean', params: { tone: 12, gain: 3 } })?.params.tone, 10);
});

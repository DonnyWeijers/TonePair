import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATS, PRESET, REC, type Category } from '../../src/tone/data.ts';
import { G } from '../../src/tone/params.ts';
import { leadPart } from '../../src/tone/part.ts';
import { cleanSaved, knobValues, suggest } from '../../src/tone/suggest.ts';

const cats = Object.keys(CATS) as Category[];
const rhythmOf = (c: Category) => ({ params: knobValues(PRESET[c], {}), on: Object.fromEntries(Object.keys(G).map((g) => [g, REC[c].on.includes(g)])) });

test('lead part: more gain and mid, delay on, drive on for crunch and below, every value within 0-10', () => {
  for (const c of cats) {
    const { params, on } = rhythmOf(c);
    const lead = leadPart(c, params, on);
    assert.ok(lead.params.gain > params.gain || params.gain === 10, c);
    assert.ok(lead.params.mid > params.mid, c);
    assert.ok(lead.params.dly_mix >= 2, c);
    assert.equal(lead.on.dly, true, c);
    if (['clean', 'edge', 'crunch'].includes(c)) assert.equal(lead.on.drive, true, c);
    else assert.equal(lead.on.drive, on.drive, c);
    for (const [k, v] of Object.entries(lead.params)) assert.ok(v >= 0 && v <= 10, `${c} ${k}=${v}`);
    assert.equal(Object.keys(lead.params).length, 34, c);
  }
});

test('lead part: the rhythm part is left alone, other values and blocks stay, a value at the top stays within range', () => {
  const { params, on } = rhythmOf('crunch');
  const before = JSON.stringify([params, on]);
  const lead = leadPart('crunch', params, on);
  assert.equal(JSON.stringify([params, on]), before);
  for (const k of ['bass', 'treble', 'presence', 'rev_mix', 'compressor']) assert.equal(lead.params[k], params[k], k);
  assert.equal(lead.on.rev, true);
  const hot = leadPart('high_gain', { ...rhythmOf('high_gain').params, gain: 10, mid: 9.8, dly_mix: 9 }, rhythmOf('high_gain').on);
  assert.deepEqual([hot.params.gain, hot.params.mid, hot.params.dly_mix], [10, 10, 9]);
});

test('lead part: high gain stays high gain with more mid and some delay', () => {
  const { params, on } = rhythmOf('high_gain');
  const lead = leadPart('high_gain', params, on);
  assert.ok(lead.params.gain >= params.gain && lead.params.gain - params.gain <= 1);
  assert.ok(lead.params.mid - params.mid >= 0.5);
  assert.ok(lead.params.dly_mix > 0 && lead.params.dly_mix <= 3);
});

test('earlier versions: a remembered tone and a per-song tone type still give a rhythm part and a valid lead part', () => {
  const old = cleanSaved({ category: 'edge', params: { gain: 4, mid: 5.5, bass: 12 } });
  assert.ok(old);
  const s = suggest({ song: 'x', artist: 'X', genre: 'pop' }, old);
  assert.deepEqual([s.category, s.saved, s.params.gain], ['edge', true, 4]);
  const params = knobValues(s.params, {});
  const lead = leadPart('edge', params, { rev: true });
  assert.ok(lead.params.gain > 4 && lead.params.bass === 10);
  const own = suggest({ song: 'x', artist: 'X', genre: 'pop' }, undefined, 'high_gain');
  assert.deepEqual([own.category, own.params.gain], ['high_gain', PRESET.high_gain.gain]);
});

// Tone match score: live band levels against a saved measurement (#96), and the score of compare() rows (#95).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, measurement, type Measurement } from '../../src/tone/measure.ts';
import { GOAL, matchScore, score, tryFirst } from '../../src/tone/score.ts';
import { takeOf, type Sound } from './audio-fixtures.ts';

const ref = (bands: number[], spread = 0.2): Measurement => ({
  v: { low: bands[0], lowmid: bands[1], mid: bands[2], high: bands[3], presence: bands[4] },
  spread: { low: spread, lowmid: spread, mid: spread, high: spread, presence: spread },
});
const saved = [-10, -8, -9, -14, -22];
const off = (d: number[]) => saved.map((v, i) => v + d[i]);

test('score: the same tone is 100 and matched', () => {
  const s = matchScore(saved, ref(saved));
  assert.equal(s.pct, 100);
  assert.equal(s.state, 'matched');
});

test('score: three states from how far the bands are', () => {
  const far = matchScore(off([3.5, 1.2, -1.4, -4.2, -3.1]), ref(saved));
  assert.equal(far.state, 'far');
  assert.ok(far.pct < 70, String(far.pct));
  const close = matchScore(off([0.4, -0.3, 0.6, 2.4, 1.1]), ref(saved));
  assert.equal(close.state, 'close');
  assert.ok(close.pct >= 70 && close.pct < GOAL, String(close.pct));
  assert.equal(matchScore(off([0.3, -0.2, 0.4, 0.5, -0.3]), ref(saved)).state, 'matched');
});

test('score: one band outside your own variation is not matched, and never reads above the goal', () => {
  const s = matchScore(off([0, 0, 0, 2, 0]), ref(saved));
  assert.equal(s.state, 'close');
  assert.ok(s.pct < GOAL);
  // a reference whose takes differed by 2.5 dB tolerates that much
  assert.equal(matchScore(off([0, 0, 0, 2, 0]), ref(saved, 2.5)).state, 'matched');
});

test('try first: the band furthest outside its tolerance, as a step of its knob', () => {
  const s = matchScore(off([0.2, 0, 0, 3.4, -2]), ref(saved));
  assert.deepEqual(tryFirst(s, () => 5), { knob: 'treble', delta: -1 });
  const low = matchScore(off([0, 0, 0, 0, -2]), ref(saved));
  assert.deepEqual(tryFirst(low, () => 5), { knob: 'presence', delta: 0.5 });
});

test('try first: skips a knob the device lacks or that cannot move, and says nothing when matched', () => {
  const s = matchScore(off([0, 0, 0, 3.4, -2]), ref(saved));
  assert.deepEqual(tryFirst(s, (k) => (k === 'treble' ? undefined : 5)), { knob: 'presence', delta: 0.5 });
  assert.deepEqual(tryFirst(s, (k) => (k === 'treble' ? 0 : 5)), { knob: 'presence', delta: 0.5 });
  assert.deepEqual(tryFirst(s, (k) => (k === 'treble' ? 9.8 : 10)), { knob: 'treble', delta: -1 });
  assert.equal(tryFirst(s, () => undefined), null);
  assert.equal(tryFirst(matchScore(saved, ref(saved)), () => 5), null);
});

// Tone match score (#95) on the synthesized riffs of the tone check tests.

const measure = (o: Sound, seeds = [1, 2]) => measurement(takeOf({ ...o, seed: seeds[0] }), takeOf({ ...o, seed: seeds[1] }));
const base = measure({ gain: 0.2 });
// the gain stays low enough for the bass not to clip
const scoreOf = (o: Sound) => score(compare(measure({ gain: 0.2, ...o }, [3, 4]), base));

test('score: the same riff played again is a full match', () => {
  assert.deepEqual(scoreOf({}), { percent: 100, level: 'matched' });
});

test('score: the more bass is added, the lower the score', () => {
  const s = [0.2, 0.5, 1, 4].map((bass) => scoreOf({ bass, gain: bass > 2 ? 0.1 : 0.2 }));
  const p = s.map((x) => x?.percent ?? NaN);
  assert.ok(p[0] > p[1] && p[1] > p[2] && p[2] > p[3], JSON.stringify(s));
});

test('score: a little too much bass is close, a lot is far; neither is a match', () => {
  assert.equal(scoreOf({ bass: 0.2 })?.level, 'close');
  assert.equal(scoreOf({ bass: 1 })?.level, 'far');
});

test('score: with nothing to compare there is no score', () => {
  assert.equal(score([]), null);
});

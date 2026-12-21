// Tone match score (#95) on the synthesized riffs of the tone check tests.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, liveMeasurement, measurement } from '../../src/tone/measure.ts';
import { score } from '../../src/tone/score.ts';
import { takeOf, type Sound } from './audio-fixtures.ts';

const measure = (o: Sound, seeds = [1, 2]) => measurement(takeOf({ ...o, seed: seeds[0] }), takeOf({ ...o, seed: seeds[1] }));
const ref = measure({ gain: 0.2 });
// the gain stays low enough for the bass not to clip
const scoreOf = (o: Sound) => score(compare(measure({ gain: 0.2, ...o }, [3, 4]), ref));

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

test('score: the live meter scores one take as the tone check does, and only a full match reads 100', () => {
  const live = (o: Sound) => score(compare(liveMeasurement(takeOf({ gain: 0.2, ...o, seed: 5 })), ref));
  assert.deepEqual(live({}), { percent: 100, level: 'matched' });
  assert.equal(live({ bass: 1 })?.level, 'far');
  const row = { metric: 'low', now: 0, ref: 0, tol: 1, clear: true } as const;
  assert.deepEqual(score([{ ...row, diff: 1.004 }]), { percent: 99, level: 'close' });
});

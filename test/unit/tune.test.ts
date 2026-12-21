// Auto-tune (closed loop): a simulated amp whose tone knobs move the measured bands, and a reference made with other
// knob settings. The loop must find knobs that match, and keep the best tone when a turn makes it worse.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, type Measurement } from '../../src/tone/measure.ts';
import { firstTurn, MAX_ROUNDS, startTune, tuneStep, type Knobs, type Next } from '../../src/tone/tune.ts';

/** dB per knob step in the bands each knob moves (a real EQ also spills into the next band a little). */
function amp(k: Knobs, noise = 0): Measurement {
  const v = {
    low: -8 + 1.2 * (k.bass - 5) + 0.3 * (k.mid - 5) + noise,
    lowmid: -5 + 0.9 * (k.mid - 5) + 0.3 * (k.bass - 5),
    mid: -6 + 1.1 * (k.mid - 5) - noise,
    high: -12 + 1.3 * (k.treble - 5) + 0.3 * (k.presence - 5),
    presence: -20 + 1.5 * (k.presence - 5) + 0.3 * (k.treble - 5),
    centroid: 1200,
    crest: 12,
  };
  const spread = { low: 0.5, lowmid: 0.5, mid: 0.5, high: 0.5, presence: 0.5, centroid: 2, crest: 0.5 };
  return { v, spread };
}

/** Runs the loop like the page does: set the knobs, measure, step. */
function run(start: Knobs, ref: Measurement, measure = (k: Knobs, _i: number) => amp(k)): { last: Next; rounds: number } {
  let state = startTune(Object.keys(start));
  let knobs = start;
  for (let i = 0; ; i++) {
    const out = tuneStep(state, knobs, compare(measure(knobs, i), ref));
    assert.ok(out);
    state = out.state;
    if (out.next.kind === 'done') return { last: out.next, rounds: state.round };
    knobs = out.next.knobs;
  }
}

const mid5: Knobs = { bass: 5, mid: 5, treble: 5, presence: 5 };

test('tune: turns the knobs until the tone matches the reference', () => {
  const ref = amp({ bass: 7, mid: 4, treble: 3.5, presence: 6 });
  const { last } = run(mid5, ref);
  assert.equal(last.kind, 'done');
  assert.equal(last.percent, 100, JSON.stringify(last));
  assert.ok(last.kind === 'done' && last.why === 'matched');
  assert.ok(Math.abs(last.knobs.bass - 7) <= 1, JSON.stringify(last.knobs));
});

test('tune: a tone that already matches is left as it is', () => {
  const out = tuneStep(startTune(Object.keys(mid5)), mid5, compare(amp(mid5), amp(mid5)));
  assert.deepEqual(out?.next, { kind: 'done', knobs: mid5, percent: 100, why: 'matched' });
});

test('tune: a turn that makes it worse is taken back, and that knob turns half as far next time', () => {
  const ref = amp({ ...mid5, bass: 8 });
  let state = startTune(Object.keys(mid5));
  const first = tuneStep(state, mid5, compare(amp(mid5), ref));
  assert.ok(first?.next.kind === 'set' && first.next.knob === 'bass' && first.next.to === 6.5);
  state = first.state;
  // the room (or the player) made this round sound worse than the turn should have
  const worse = tuneStep(state, first.next.knobs, compare(amp(first.next.knobs, -6), ref));
  assert.ok(worse?.next.kind === 'set');
  assert.equal(worse.next.from, 5, 'from the best tone, not the rejected one');
  assert.equal(worse.next.to, 5.8);
  assert.equal(worse.state.best?.knobs.bass, 5);
});

test('tune: stops after the last round with the best tone it measured', () => {
  const ref = amp({ bass: 9, mid: 1, treble: 9, presence: 1 });
  // every other measurement is off: the loop cannot settle, so it runs out of rounds
  const { last, rounds } = run(mid5, ref, (k, i) => amp(k, i % 2 ? 5 : 0));
  assert.equal(rounds, MAX_ROUNDS);
  assert.ok(last.kind === 'done');
});

test('tune: only knobs the device has are turned, and never past 0 or 10', () => {
  const ref = amp({ bass: 10, mid: 5, treble: 5, presence: 5 });
  const start = { bass: 9.5, mid: 5 };
  const { last } = run(start, ref, (k) => amp({ ...mid5, ...k, bass: Math.min(k.bass, 10) }));
  assert.deepEqual(Object.keys(last.knobs).sort(), ['bass', 'mid']);
  assert.ok(last.knobs.bass <= 10);
});

test('first turn: the band furthest beyond its margin; a knob that is missing or at its end is skipped', () => {
  const row = (metric: 'high' | 'presence' | 'crest', diff: number) => ({ metric, now: 0, ref: 0, diff, tol: 1, clear: Math.abs(diff) > 1 });
  const rows = [row('high', 3.4), row('presence', -2), row('crest', 9)];
  const step = { treble: 1, presence: 1 };
  assert.deepEqual(firstTurn(rows, { treble: 5, presence: 5 }, step), { knob: 'treble', from: 5, to: 4 });
  assert.deepEqual(firstTurn(rows, { treble: 0, presence: 5 }, step), { knob: 'presence', from: 5, to: 6 });
  assert.deepEqual(firstTurn(rows, { treble: 5, presence: 5 }, { presence: 1 }), { knob: 'presence', from: 5, to: 6 });
  assert.equal(firstTurn([row('high', 0.9)], { treble: 5 }, step), null);
});

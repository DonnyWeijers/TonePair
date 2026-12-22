import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ccMessage, ccOutput, ccPlan, cleanCc, createCc, okCc, type CcMap } from '../../src/devices/midi-cc.ts';
import type { Group } from '../../src/tone/params.ts';

const groups = {
  amp: { t: 'Amp', p: { gain: [0, 'Gain', 5], bass: [1, 'Bass', 5] } },
  rev: { t: 'Reverb', fx: 1, p: { rev_mix: [3, 'Mix', 2], rev_time: [6, 'Time', 4] } },
} as unknown as Record<string, Group>;

function port() {
  const got: number[][] = [];
  const p = { id: 'a', name: 'Interface', state: 'connected', send: (m: number[]) => { got.push(m); } };
  return { got, p, output: () => p as unknown as MIDIOutput };
}

test('cc: only numbers that are a knob, and never another kind of message', () => {
  for (const n of [0, 6, 32, 38, 96, 101, 120, 123, 127, 128, -1, 1.5, '7', NaN, undefined]) assert.equal(okCc(n), false, String(n));
  for (const n of [1, 7, 70, 119]) assert.equal(okCc(n), true);
  assert.deepEqual(ccMessage(1, 70, 10), [0xb0, 70, 127]);
  assert.deepEqual(ccMessage(16, 70, 0), [0xbf, 70, 0]);
  assert.deepEqual(ccMessage(2, 70, 99), [0xb1, 70, 127]);
  assert.equal(ccOutput({ name: 'Profiler Stage' }), false);
  assert.equal(ccOutput({ name: 'KEMPER Player' }), false);
  assert.equal(ccOutput({ name: 'USB MIDI' }), true);
});

test('cc: stored settings that are not valid are dropped', () => {
  const knobs = ['gain', 'bass'];
  assert.deepEqual(cleanCc(null, knobs), { name: '', channel: 1, cc: {} });
  assert.deepEqual(cleanCc({ name: ' My amp ', channel: 17, cc: { gain: 70, bass: 70, other: 71 } }, knobs), { name: 'My amp', channel: 1, cc: { gain: 70 } });
  assert.deepEqual(cleanCc({ channel: 3, cc: { gain: 123, bass: 20 } }, knobs), { name: '', channel: 3, cc: { bass: 20 } });
});

test('cc: a knob without a number is left to do by hand, a block that is off gets its mix at 0', () => {
  const map: CcMap = { name: '', channel: 1, cc: { gain: 70, rev_mix: 91, rev_time: 92 } };
  const vals = { gain: 6, bass: 4, rev_mix: 3, rev_time: 5 };
  const off = ccPlan(map, groups, vals, { rev: false });
  assert.deepEqual(off.send.map((x) => [x.knob, x.value]), [['gain', 6], ['rev_mix', 0]]);
  assert.deepEqual(off.hand.map((x) => [x.label, x.value]), [['Bass', 4]]);
  assert.deepEqual(ccPlan(map, groups, vals, { rev: true }).send.map((x) => [x.knob, x.value]), [['gain', 6], ['rev_mix', 3], ['rev_time', 5]]);
});

test('cc: sends in order, and stops when the output goes or a setting changes', async () => {
  let map: CcMap = { name: '', channel: 2, cc: { gain: 70, bass: 71 } };
  const { got, p, output } = port();
  const cc = createCc({ map: () => map, output });
  const turns = [{ knob: 'gain', label: 'Gain', value: 10 }, { knob: 'bass', label: 'Bass', value: 0 }];
  assert.deepEqual(await cc.send(turns), { sent: 2 });
  assert.deepEqual(got, [[0xb1, 70, 127], [0xb1, 71, 0]]);
  assert.equal(cc.busy, false);

  const run = cc.send(turns);
  assert.equal(cc.busy, true);
  p.state = 'disconnected';
  const cut = await run;
  assert.equal(cut.sent, 1);
  assert.ok(cut.failed);
  assert.equal(got.length, 3);

  p.state = 'connected';
  const again = cc.send(turns);
  map = { ...map, channel: 5 };
  assert.equal((await again).sent, 1);
  assert.equal(got.length, 4);

  p.name = 'Profiler Stage'; // never to a Kemper
  assert.equal((await cc.send(turns)).sent, 0);
  assert.equal(got.length, 4);
});

test('cc: live turns send the last value of a knob', async () => {
  const { got, output } = port();
  const cc = createCc({ map: () => ({ name: '', channel: 1, cc: { gain: 70 } }), output });
  for (const v of [1, 2, 5]) cc.live('gain', v, assert.fail);
  cc.live('bass', 5, assert.fail); // has no number
  assert.equal(cc.pending(), true);
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(got, [[0xb0, 70, 64]]);
  assert.equal(cc.pending(), false);
});

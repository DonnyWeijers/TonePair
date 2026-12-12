import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fxSame, fxValue, type PlanItem } from '../../src/devices/amplifi/plan.ts';
import { sameSettings, verifyTone } from '../../src/devices/amplifi/verify.ts';
import type { Tone } from '../../src/devices/amplifi/records.ts';

const bass: PlanItem = { block: 'Amp', param: 'Bass', kind: 'f', v: 0.5, label: 'Bass' };
const tone = (f: number, flow = 'Clean'): Tone => ({
  name: 'Test', blocks: [{ symbol: 'Amp', flow, params: { BassState: { type: 3, f } } }],
});

test('FX100: keep the existing tolerance and reject missing or malformed read-back', () => {
  assert.ok(fxSame(tone(0.505), bass));
  assert.ok(!fxSame(tone(0.507), bass));
  for (const bad of [NaN, -0.01, 2]) assert.equal(fxValue(tone(bad), bass), null);
  assert.equal(fxValue(tone(0), bass), 0);
  assert.equal(fxValue(tone(0), { ...bass, kind: 'b' }), null);
  assert.ok(!sameSettings(tone(0.5), tone(0.9), [bass]));
  assert.ok(!sameSettings(tone(0.5), tone(0.5, 'High gain'), [bass]));
});

test('FX100: read again before retry, only retry a stable mismatch once', async () => {
  async function check(reads: Tone[], refused = false) {
    let count = 0;
    const answer = await verifyTone(tone(0), [bass], new Set(refused ? [bass] : []),
      async () => { assert.ok(reads.length); return reads.shift()!; },
      async () => { count++; return true; });
    return [count, answer.retried.size, fxSame(answer.back, bass)];
  }
  assert.deepEqual(await check([tone(0.1), tone(0.1), tone(0.5)]), [1, 1, true]);
  assert.deepEqual(await check([tone(0.1), tone(0.1), tone(0.1)]), [1, 1, false]);
  assert.deepEqual(await check([tone(0.2), tone(0.5)]), [0, 0, true]);
  assert.deepEqual(await check([tone(0.1)], true), [0, 0, false]);
  assert.deepEqual(await check([tone(NaN)]), [0, 0, false]);
  await assert.rejects(check([tone(0.1), tone(0.2)]), /gewijzigd/);
  await assert.rejects(check([tone(0.1), tone(0.1, 'Other')]), /model/);
});

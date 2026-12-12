import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parameter, query, settings, to14, verify } from '../../src/devices/kemper-check.ts';
import { G, SLOT } from '../../src/tone/params.ts';

const gain = { label: 'Gain', page: 10, num: 4, expected: 8192 };
test('Kemper: 34 controls plus five switches including the special reverb address', () => {
  const values = Object.fromEntries(Object.values(G).flatMap(d => Object.keys(d.p).map(k => [k, 5])));
  const plan = settings(g => G[g].pg ?? SLOT[G[g].slot!], values, { rev: true });
  assert.equal(plan.length, 39);
  assert.equal(new Set(plan.map(i => i.page * 128 + i.num)).size, 39);
  assert.equal(plan.find(i => i.page === 75 && i.num === 2)?.expected, 1);
  assert.equal(plan.find(i => i.page === 60 && i.num === 3)?.expected, 0);
  assert.throws(() => settings(g => G[g].pg ?? 50, values, {}));
});

test('Kemper: single parameter frames, valid zero, bounds and malformed replies', () => {
  assert.deepEqual(query(gain), [240, 0, 32, 51, 2, 127, 65, 0, 10, 4, 247]);
  assert.deepEqual([-1, 0, 5, 10, 11].map(to14), [0, 0, 8192, 16383, 16383]);
  assert.throws(() => to14(NaN));
  const frame = new Uint8Array([240, 0, 32, 51, 2, 1, 1, 0, 10, 4, 0, 0, 247]);
  assert.equal(parameter(frame)?.value, 0);
  assert.equal(parameter(frame.slice(0, 12)), null);
  for (const index of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
    const bad = frame.slice();
    bad[index] = 255;
    assert.equal(parameter(bad), null);
  }
});

test('Kemper: one retry only for a stable mismatch with a verified target', async () => {
  async function check(values: (number | null)[], canRetry = true) {
    let writes = 0;
    const result = await verify(gain, {
      read: async () => { assert.ok(values.length); return values.shift()!; },
      retry: async () => { writes++; }, canRetry,
    });
    return [result.actual, writes];
  }
  assert.deepEqual(await check([null]), [null, 0]);
  assert.deepEqual(await check([12, null]), [null, 0]);
  assert.deepEqual(await check([12, 8192]), [8192, 0]);
  assert.deepEqual(await check([12, 12, 8192]), [8192, 1]);
  assert.deepEqual(await check([12, 12, 12]), [12, 1]);
  assert.deepEqual(await check([12], false), [12, 0]);
  await assert.rejects(check([12, 13]));
});

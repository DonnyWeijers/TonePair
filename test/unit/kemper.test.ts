import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parameter, query, settings, to14, verify } from '../../src/devices/kemper-check.ts';
import { G, SLOT, typeName } from '../../src/tone/params.ts';
import { REC, type Category } from '../../src/tone/data.ts';
import { matchRigs, scoreRig } from '../../src/tone/rigs.ts';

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

test('Kemper: effect types go first, on the slot of their block, and only known types', () => {
  const values = Object.fromEntries(Object.values(G).flatMap(d => Object.keys(d.p).map(k => [k, 5])));
  const pageOf = (g: string) => G[g].pg ?? SLOT[G[g].slot!];
  const plan = settings(pageOf, values, { drive: true }, { drive: 33, cmp: 0, mod: 81 });
  assert.equal(plan.length, 41);
  assert.deepEqual(plan.slice(0, 2).map(i => [i.page, i.num, i.expected]), [[50, 0, 33], [58, 0, 81]]);
  assert.match(plan[0].label, /Green Scream/);
  assert.throws(() => settings(pageOf, values, {}, { drive: 49 }), /Onbekend effecttype/); // a compressor is no drive
  assert.throws(() => settings(pageOf, values, {}, { dly: 33 }), /Onbekend effecttype/); // delay has a fixed page
});

test('Kemper: every suggested effect type is offered for its block', () => {
  for (const r of Object.values(REC)) {
    for (const [g, id] of Object.entries(r.types ?? {})) assert.ok(typeName(g, id), g + ' ' + id);
  }
});

test('rig choice: the rig whose name fits the tone type wins, ties keep the list order', () => {
  const names = ['Twin Clean', 'Plexi Crunch', 'JCM-800 Drive', 'Recto Lead', 'Mesa Rectifier Metal', 'My Song'];
  const best = (cat: Category) => names[matchRigs(names, cat)[0].index];
  assert.equal(best('clean'), 'Twin Clean');
  assert.equal(best('crunch'), 'Plexi Crunch');
  assert.equal(best('rhythm_drive'), 'JCM-800 Drive');
  assert.equal(best('lead'), 'Recto Lead');
  assert.equal(best('high_gain'), 'Mesa Rectifier Metal');
  assert.deepEqual(scoreRig('JC-120 Jazz', 'clean').words, ['jc120', 'jc']);
  assert.deepEqual(matchRigs(['My Song', 'Bass DI'], 'crunch'), []);
  assert.deepEqual(scoreRig('Super Lead', 'crunch').words, ['super lead']);
  assert.deepEqual(scoreRig('HighGain', 'high_gain').words, ['highgain']);
  assert.deepEqual(matchRigs(['Plexi A', 'Plexi B'], 'crunch').map(m => m.index), [0, 1]);
});

// The Kemper engine (src/devices/kemper-stage.ts) without a page, against the simulated Stage of the browser tests: a
// send with read-back, what makes it stop, live writes and the scan.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInThisContext } from 'node:vm';
import type { Setting } from '../../src/devices/kemper-check.ts';
import { createStage, type NameMethod, type Rig, type Route, type StageHost } from '../../src/devices/kemper-stage.ts';
import { sleep, waitFor } from '../../src/lib/time.ts';

interface Mock {
  sent: number[][]; mode?: string; product?: number; rig: string; echo?: boolean; silent?: boolean; mute?: boolean; nameBy?: string; active?: string; channel?: number; nameDelay?: number; say(bytes: number[]): void;
  unplug(): void; plug(): void; foot(slot: number, reported: boolean): void;
  trace: { k: string; rig?: string; pg?: number; num?: number; v?: number }[];
}
const MOCK = readFileSync(new URL('../mocks/kemper.js', import.meta.url), 'utf8');
const PLAN: Setting[] = [
  { page: 10, num: 4, label: 'Gain', expected: 8192 },
  { page: 11, num: 4, label: 'Bass', expected: 4096 },
  { page: 11, num: 5, label: 'Mid', expected: 0 },
];

async function setup(route: Partial<Route> = {}, kept: { rigs?: Rig[]; nameMethod?: NameMethod } = {}) {
  Object.assign(globalThis, { window: globalThis });
  runInThisContext(MOCK);
  const kemper = (globalThis as unknown as { __kemper: Mock }).__kemper;
  const page = {
    route: { device: 'kemper', rig: 'current', input: 'in1', output: 'out1', channel: 1, proto: 'nrpn', ...route } as Route,
    live: false, status: '', scan: '', started: 0, told: [] as string[], monitor: [] as string[],
    report: null as Parameters<StageHost['sendReport']>[0] | null, stopped: null as [number, number] | null,
  };
  const stage = createStage({
    route: () => ({ ...page.route }),
    useInput: (id) => { page.route.input = id },
    tellChange: (what) => { page.told.push(what) },
    live: () => page.live, stopLive: () => { page.live = false },
    sendStatus: (text) => { page.status = text }, scanStatus: (text) => { page.scan = text },
    changed() {}, monitor: (line) => { page.monitor.push(line) }, clearReport() { page.report = null },
    sendStarted: () => { page.started++ }, sendReport: (r) => { page.report = r }, sendStopped: (...n) => { page.stopped = n },
  }, { rigs: [], nameMethod: { key: 'rig43', h: 0 }, ...kept });
  stage.access = await navigator.requestMIDIAccess!({ sysex: true });
  stage.access.onstatechange = () => stage.portsChanged({ input: page.route.input, output: page.route.output });
  stage.portsChanged({ input: '', output: '' });
  const writes = () => kemper.trace.filter((e) => e.k === 'write');
  return { stage, page, kemper, writes };
}

test('Kemper engine: a send writes every setting once to the checked rig and reads each one back', async () => {
  for (const proto of ['nrpn', 'sysex']) {
    const { stage, page, writes } = await setup({ proto });
    await stage.send(PLAN);
    assert.equal(page.report?.target, 'Clean Rig');
    assert.deepEqual(page.report?.results.map((r) => [r.label, r.actual, r.retried]), [['Gain', 8192, false], ['Bass', 4096, false], ['Mid', 0, false]]);
    assert.deepEqual(writes().map((w) => [w.rig, w.pg, w.num, w.v]), PLAN.map((p) => ['Clean Rig', p.page, p.num, p.expected]));
    assert.deepEqual([page.started, page.stopped, stage.busy, stage.armed], [1, null, false, true]);
  }
});

test('Kemper engine: another model, which only knows product type 0, is found and then written and read with it', async () => {
  const { stage, page, kemper, writes } = await setup({ proto: 'sysex' });
  kemper.product = 0;
  await stage.send(PLAN);
  assert.deepEqual([writes().length, page.report], [0, null]); // unknown model: nothing is written
  const { hit } = await stage.probeNames(() => {});
  assert.deepEqual([hit?.key, hit?.h, hit?.name], ['rig43', 1, 'Clean Rig']);
  stage.nameMethod = { key: hit!.key, h: hit!.h };
  await stage.send(PLAN);
  assert.deepEqual(page.report?.results.map((r) => r.actual), [8192, 4096, 0]);
  assert.equal(writes().length, PLAN.length);
});

test('Kemper engine: a value that did not take is sent once more; one that never takes is reported as it is', async () => {
  const again = await setup();
  again.kemper.mode = 'retry';
  await again.stage.send(PLAN);
  assert.deepEqual(again.page.report?.results.map((r) => [r.actual, r.retried]), [[8192, true], [4096, false], [0, false]]);
  assert.equal(again.writes().length, 4);
  const never = await setup();
  never.kemper.mode = 'wrong';
  await never.stage.send(PLAN);
  assert.deepEqual(never.page.report?.results[0].actual, 42);
  assert.equal(never.writes().length, 4);
});

test('Kemper engine: nothing is written without a rig, without an answer, or when another rig is active', async () => {
  const none = await setup({ rig: '' });
  await none.stage.send(PLAN);
  const mute = await setup();
  mute.kemper.silent = true;
  await mute.stage.send(PLAN);
  const other = await setup({ rig: '0:3' }, { rigs: [{ perf: 0, slot: 3, name: 'My Rig' }] }); // slot 3 now holds "Rig P1-3"
  await other.stage.send(PLAN);
  assert.match(other.page.status, /Rig P1-3/);
  for (const { stage, page, writes } of [none, mute, other]) {
    assert.deepEqual([writes(), page.report, page.stopped, stage.armed, stage.busy], [[], null, [0, 3], false, false]);
    assert.notEqual(page.status, '');
  }
});

const PLAN_LONG: Setting[] = Array.from({ length: 100 }, (_, i) => ({ page: 11, num: i + 1, label: 'P' + i, expected: i }));
for (const [what, act] of [
  ['the cable is pulled', (s) => s.kemper.unplug()],
  ['the cable is pulled and put back', (s) => { s.kemper.unplug(); s.kemper.plug() }],
  ['a footswitch chooses another rig', (s) => s.kemper.foot(4, true)],
  ['the player chooses another rig on the page', (s) => { s.page.route.rig = '0:1' }],
] as [string, (s: Awaited<ReturnType<typeof setup>>) => void][]) {
  test(`Kemper engine: a send stops when ${what}, and says how much went out`, async () => {
    const s = await setup();
    const sending = s.stage.send(PLAN_LONG);
    await waitFor(() => s.writes().length >= 3, 3000);
    act(s);
    await sending;
    assert.equal(s.page.report, null);
    assert.ok(s.page.stopped![0] >= 3 && s.page.stopped![0] < 100, String(s.page.stopped));
    assert.deepEqual([s.page.stopped![1], s.stage.armed, s.stage.busy], [100, false, false]);
    const out = s.writes().length;
    await sleep(100);
    assert.equal(s.writes().length, out);
  });
}

test('Kemper engine: a rig changed without a message is found at the check after the writes', async () => {
  const s = await setup();
  const sending = s.stage.send(PLAN_LONG);
  await waitFor(() => s.writes().length >= 3, 3000);
  s.kemper.foot(4, false);
  await sending;
  assert.equal(s.page.report, null);
  assert.deepEqual(s.page.stopped, [100, 100]);
  assert.equal(s.kemper.sent.filter((d) => d[0] === 0xf0 && d[6] === 0x41).length, 0, 'no setting of the other rig is read back');
});

test('Kemper engine: a live write after a while asks the rig name again, and stops on another rig', async () => {
  const s = await setup();
  await s.stage.prepareTarget();
  s.page.live = true;
  s.kemper.foot(4, false); // without a message
  await sleep(2100); // the check before is too old by now
  s.stage.liveWrite(10, 4, 50);
  await waitFor(() => !s.page.live, 3000);
  assert.deepEqual([s.page.live, s.stage.armed, s.writes().length], [false, false, 0]);
});

test('Kemper engine: live writes are paced, end with the last value, and stop on another rig', async () => {
  const s = await setup();
  await s.stage.prepareTarget();
  s.page.live = true;
  for (let v = 0; v <= 50; v++) { s.stage.liveWrite(10, 4, v); await sleep(2) }
  await waitFor(() => !s.stage.livePending, 1000);
  assert.ok(s.writes().length <= 6, String(s.writes().length));
  assert.equal(s.writes().at(-1)?.v, 50);
  s.kemper.foot(2, true);
  await waitFor(() => !s.page.live, 1000);
  assert.deepEqual([s.page.live, s.stage.armed], [false, false]);
  assert.equal(s.page.told.at(-1), 'target');
  s.kemper.unplug();
  await sleep(20);
  assert.equal(s.page.told.at(-1), 'link');
  s.kemper.plug();
  const n = s.writes().length;
  s.stage.liveWrite(10, 4, 99);
  await sleep(100);
  assert.equal(s.writes().length, n);
});

test('Kemper engine: a scan reads the names in order, can be stopped, and gives the error that ended it', async () => {
  const s = await setup();
  const seen: string[] = [];
  const done = s.stage.scan(0, 0, (r) => { seen.push(r.name); if (r.slot === 2) s.stage.stopScan() });
  assert.equal(await done, null);
  assert.deepEqual(seen, ['Rig P1-1', 'Rig P1-2']);
  assert.deepEqual(s.stage.rigs.map((r) => r.slot), [1, 2]);
  s.kemper.silent = true;
  assert.ok((await s.stage.scan(0, 0, () => {})) instanceof Error);
});

test('Kemper engine: a scan finds the way another model answers, and goes on with it', async () => {
  const s = await setup();
  s.kemper.product = 0;
  assert.equal(await s.stage.scan(0, 0, () => {}), null);
  assert.deepEqual(s.stage.rigs.map((r) => r.name), [1, 2, 3, 4, 5].map((n) => 'Rig P1-' + n));
  assert.deepEqual(s.stage.nameMethod, { key: 'rig43', h: 1 });
});

test('Kemper engine: a late answer to an earlier question does not change the way a scan asks', async () => {
  const s = await setup();
  Object.assign(s.kemper, { product: 2, nameDelay: 1100 });
  assert.ok((await s.stage.scan(0, 0, () => {})) instanceof Error);
  assert.deepEqual(s.stage.nameMethod, { key: 'rig43', h: 0 });
});

test('Kemper engine: one missed answer does not end a scan', async () => {
  const s = await setup();
  const done = s.stage.scan(0, 0, (r) => {
    if (r.slot !== 2) return;
    s.kemper.silent = true;
    setTimeout(() => { s.kemper.silent = false }, 1700); // the question about slot 3 gets no answer, the next one does
  });
  assert.equal(await done, null);
  assert.deepEqual(s.stage.rigs.map((r) => r.name), [1, 2, 3, 4, 5].map((n) => 'Rig P1-' + n));
});

test('Kemper engine: a scan without a name says whether anything came back, and keeps the way to ask', async () => {
  const mute = await setup();
  mute.kemper.mute = true;
  assert.match((await mute.stage.scan(0, 0, () => {}))!.message, /Er komt niets terug van de Kemper|Nothing comes back/);
  const noName = await setup();
  noName.kemper.silent = true;
  const done = noName.stage.scan(0, 0, () => {});
  noName.kemper.say([0xb0, 47, 0]);
  assert.match((await done)!.message, /Er komt wel MIDI binnen|MIDI does come in/);
  for (const { stage } of [mute, noName]) assert.deepEqual([stage.nameMethod, stage.rigs], [{ key: 'rig43', h: 0 }, []]);
});

test('Kemper engine: without rig names, a chosen rig that is active already is loaded when the Stage reported it before', async () => {
  const s = await setup({ rig: '0:2' }, { nameMethod: { key: 'pos' } });
  Object.assign(s.kemper, { nameBy: 'none', echo: true, active: '0:2' });
  await assert.rejects(s.stage.prepareTarget()); // never reported on this connection
  s.kemper.foot(1, true);
  await sleep(20);
  for (let i = 0; i < 3; i++) await s.stage.prepareTarget(); // the load reports the slot, the next two do not
  await s.stage.send(PLAN);
  assert.equal(s.writes().length, PLAN.length);
  assert.equal(s.stage.armed, true);
  s.kemper.foot(4, true);
  await sleep(20);
  await s.stage.prepareTarget(); // back to slot 2, reported again
  s.kemper.echo = false;
  await assert.rejects(s.stage.prepareTarget()); // UI to MIDI off: what was reported before proves nothing now
});

test('Kemper engine: connecting twice does not handle every message twice', async () => {
  const s = await setup();
  const old = s.stage.access!;
  const ports = new Map([...old.inputs].map(([id, p]) => [id, { ...p, onmidimessage: null }]));
  s.stage.access = { ...old, inputs: ports } as unknown as MIDIAccess;
  assert.deepEqual([...old.inputs.values()].map((p) => p.onmidimessage), [null, null]);
});

test('Kemper engine: the MIDI monitor shows what was sent and what came back', async () => {
  const s = await setup();
  await s.stage.send(PLAN);
  assert.ok(s.page.monitor.includes('[→ Kemper Profiler Stage MIDI] b0 63 0a'));
  assert.ok(s.page.monitor.includes('[Kemper Profiler Stage MIDI] f0 00 20 33 02 01 01 00 0a 04 40 00 f7'));
});

test('Kemper engine: a scan that gets no name names the MIDI channel, when the Stage reports on another one than 1', async () => {
  const s = await setup();
  Object.assign(s.kemper, { echo: true, channel: 2 });
  assert.match((await s.stage.scan(0, 0, () => {}))!.message, /MIDI-kanaal 2|MIDI channel 2/);
  const one = await setup();
  Object.assign(one.kemper, { echo: true, silent: true });
  assert.doesNotMatch((await one.stage.scan(0, 0, () => {}))!.message, /MIDI-kanaal|MIDI channel/);
});

test('Kemper engine: a rig that cannot be checked by name names the MIDI channel too, and nothing is written', async () => {
  const s = await setup({ rig: '0:2' }, { rigs: [{ perf: 0, slot: 2, name: 'Rig P1-2' }] });
  Object.assign(s.kemper, { echo: true, channel: 2 });
  await assert.rejects(s.stage.prepareTarget(), /MIDI-kanaal 2|MIDI channel 2/);
  await s.stage.send(PLAN);
  assert.equal(s.writes().length, 0);
});

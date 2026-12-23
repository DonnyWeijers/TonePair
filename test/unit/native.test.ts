// The logic of the native app (src/native/) without an app: actions in, views out, against the simulated devices.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, mock, test } from 'node:test';
import { runInThisContext } from 'node:vm';
import { sleep, waitFor } from '../../src/lib/time.ts';
import { createCore } from '../../src/native/core.ts';
import type { Host } from '../../src/native/context.ts';

const g = globalThis as Record<string, unknown>;
const read = (file: string): string => readFileSync(new URL('../mocks/' + file, import.meta.url), 'utf8');

/** A core with stored values, an empty network and, when asked for, a simulated device. */
function start(stored: Record<string, unknown> = {}, host: Partial<Host> = {}) {
  const data = new Map(Object.entries(stored).map(([k, v]) => [k, JSON.stringify(v)]));
  const files: { name: string; text: string }[] = [];
  const views: Record<string, any> = {};
  g.window = { TonePairApp: {}, webkit: { messageHandlers: { tmApp: { postMessage: async () => '{"results":[]}' } } } };
  mock.method(globalThis, 'fetch', async () => new Response('{}'));
  const core = createCore({
    read: (k) => data.get(k) ?? null,
    write: (k, v) => void (v === null ? data.delete(k) : data.set(k, v)),
    show: (section, json) => { views[section] = JSON.parse(json); },
    online: () => true,
    file: async (name, text) => void files.push({ name, text }),
    version: '1', app: '2', system: 'iOS', ...host,
  }, 'en');
  const boot = core.start();
  const act = core.act as (name: string, args?: Record<string, unknown>) => Promise<unknown>;
  return { core, act, views, files, boot, stored: (k: string) => JSON.parse(data.get(k) ?? 'null') };
}
afterEach(() => { mock.restoreAll(); });

interface Stage { rig: string; echo?: boolean; trace: { k: string; rig?: string }[]; unplug(): void; foot(slot: number, reported: boolean): void }
/** A core connected to the simulated Stage, with a rig chosen and a song on the card. */
async function withStage(stored: Record<string, unknown> = {}, rig = '0:1') {
  g.window = g;
  runInThisContext(read('kemper.js'));
  const stage = g.__kemper as Stage & { names?: Record<string, string> };
  const midi = navigator.requestMIDIAccess!.bind(navigator);
  const s = start({ device: 'kemper', rigs: [{ perf: 0, slot: 1, name: 'Rig P1-1' }, { perf: 0, slot: 2, name: 'Rig P1-2' }], ...stored }, { midi });
  await s.act('connect');
  if (rig) await s.act('target', { id: rig });
  await s.act('pickExample', { n: 0 });
  return { ...s, stage };
}
const writes = (stage: Stage) => stage.trace.filter((x) => x.k === 'write');

test('native core: a first visit, then a song by hand; the knobs, the lead part and the way back', async () => {
  const { act, views, boot } = start();
  assert.equal(boot.first, true);
  assert.equal(views.device.id, 'manual');
  assert.ok(!views.tone);
  await act('pickExample', { n: 0 });
  const { core, title } = views.tone;
  assert.ok(title);
  assert.equal(core.length, 5);
  await act('knob', { key: core[0].key, value: 9.94 });
  assert.equal(views.tone.core[0].value, 9.9);
  assert.equal(await act('typed', { key: core[0].key, text: 'loud' }), false);
  await act('resetKnob', { key: core[0].key });
  assert.equal(views.tone.core[0].value, core[0].value);
  await act('part', { part: 'lead' });
  assert.equal(views.tone.part, 'lead');
  assert.notDeepEqual(views.tone.core, core);
  await act('part', { part: 'rhythm' });
  assert.deepEqual(views.tone.core, core);
});

test('native core: a send to the Kemper checks the rig by name, reads everything back and locks the tone meanwhile', async () => {
  const { act, views, stage } = await withStage();
  assert.equal(views.bar.op, 'send');
  const sending = act('send');
  assert.equal(views.bar.state, 'sending');
  assert.equal(act('knob', { key: 'gain', value: 1 }), null);
  assert.equal(act('device', { id: 'manual' }), null);
  const gain = views.tone.core[0].value;
  await sending;
  assert.equal(views.bar.state, 'verified', views.bar.status.text);
  assert.equal(views.tone.core[0].value, gain);
  assert.ok(writes(stage).length > 30 && writes(stage).every((w) => w.rig === 'Rig P1-1'));
  assert.ok(views.bar.report.rows.every((r: { state: string }) => r.state === 'match'));
  await act('knob', { key: 'gain', value: 1 }); // the read-back says nothing about this tone
  assert.deepEqual([views.bar.state, views.bar.report], ['ready', null]);
});

test('native core: another rig than the chosen one gets nothing', async () => {
  const { act, views, stage } = await withStage({ rigs: [{ perf: 0, slot: 1, name: 'Something else' }] });
  await act('send');
  assert.equal(writes(stage).length, 0);
  assert.equal(views.bar.state, 'ready');
  assert.equal(views.bar.status.kind, 'err');
});

test('native core: live changes only go to a checked rig, and stop when the rig changes', async () => {
  const { act, views, stage } = await withStage();
  await act('live', { on: true });
  await act('knob', { key: 'gain', value: 2 });
  await sleep(120);
  assert.equal(writes(stage).length, 0);
  await act('send');
  const sent = writes(stage).length;
  await act('knob', { key: 'gain', value: 3 });
  await waitFor(() => writes(stage).length === sent + 1, 2000);
  assert.equal(writes(stage).length, sent + 1);
  stage.foot(2, true);
  await sleep(50);
  assert.equal(views.tone.live, false);
  await act('knob', { key: 'gain', value: 4 });
  await sleep(120);
  assert.equal(writes(stage).length, sent + 1);
});

test('native core: the demo connects, scans and sends without a device, and leaves the real settings alone', async () => {
  const { act, views, stored } = start({ device: 'kemper', rigs: [] }, { midi: async () => { throw new Error('no'); } });
  await act('demo', { on: true });
  assert.deepEqual([views.device.demo, views.device.link], [true, 'target']);
  await act('scan', { from: 1, to: 1 });
  assert.equal(views.device.targets.length, 6);
  assert.deepEqual(stored('rigs'), []);
  await act('pickExample', { n: 0 });
  await act('target', { id: '0:3' });
  await act('send');
  assert.equal(views.bar.state, 'verified', views.bar.status.text);
  await act('demo', { on: false });
  assert.deepEqual([views.device.demo, views.device.link, views.device.targets.length], [false, 'off', 0]);
});

test('native core: a send to the FX100 changes only the live tone, and its readout is confirmed', async () => {
  Object.assign(globalThis, { window: globalThis, __fxcfg: { garbage: false } });
  runInThisContext(read('fx100.js'));
  const amp = g.__fx as { sets: unknown[]; forbidden: unknown[] };
  // the session's longest waits outlive this test: they need not keep the process open
  const later = globalThis.setTimeout;
  mock.method(globalThis, 'setTimeout', (run: () => void, ms?: number) => ((h) => ((ms ?? 0) < 10000 ? h : h.unref()))(later(run, ms)));
  const { act, views } = start({ device: 'fx100' }, { serial: navigator.serial });
  await act('pickExample', { n: 0 });
  assert.equal(views.bar.op, 'connect');
  await act('connect');
  assert.equal(views.device.link, 'ready', views.device.status.text);
  await act('send');
  assert.ok(['verified', 'unconfirmed'].includes(views.bar.state), views.bar.status.text);
  assert.ok(amp.sets.length > 0);
  assert.deepEqual(amp.forbidden, []);
  await act('connect'); // disconnects
  assert.equal(views.device.link, 'off');
});

test('native core: other MIDI gear gets the numbers of the player and is never called verified; a Kemper is no output', async () => {
  const sent: number[][] = [];
  const port = (id: string, name: string) => ({ id, name, state: 'connected', type: 'output', send: (d: number[]) => sent.push([...d]) });
  const access = { inputs: new Map(), outputs: new Map([['k', port('k', 'Profiler Stage')], ['a', port('a', 'Amp')]]), onstatechange: null };
  const { act, views } = start({ device: 'midi' }, { midi: async () => access as unknown as MIDIAccess });
  await act('connect');
  assert.deepEqual(views.device.midi.outputs, [{ id: 'a', name: 'Amp' }]);
  await act('ccNumber', { key: 'gain', number: '6' });
  assert.equal(views.device.midi.field.kind, 'err');
  await act('ccNumber', { key: 'gain', number: '20' });
  await act('pickExample', { n: 0 });
  await act('send');
  assert.equal(views.bar.state, 'unchecked');
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].slice(0, 2), [0xb0, 20]);
});

test('native core: saving, renaming, removing with undo, and the saved tone comes back with its song', async () => {
  const { act, views, stored } = start({ onboarded: true });
  await act('pickExample', { n: 0 });
  await act('knob', { key: 'gain', value: 1.5 });
  await act('save', { scope: 'song', name: 'Mine' });
  assert.equal(views.tone.saved, true);
  assert.equal(stored('tones')[0].params.gain, 1.5);
  const { id } = stored('tones')[0];
  await act('rename', { id, name: 'Yours' });
  assert.equal(views.library.groups[0].tones[0].title, 'Yours');
  await act('pickExample', { n: 1 });
  await act('pickExample', { n: 0 });
  assert.deepEqual([views.tone.mine, views.tone.core[0].value], [true, 1.5]);
  await act('remove', { id });
  assert.deepEqual([stored('tones'), views.said.undo, views.tone.mine], [[], true, false]);
  await act('undo');
  assert.deepEqual([stored('tones').length, views.tone.mine], [1, true]);
});

test('native core: a tone goes over as a link and as a file, and nothing is saved before the player says so', async () => {
  const from = start();
  await from.act('pickExample', { n: 0 });
  await from.act('knob', { key: 'gain', value: 2.5 });
  await from.act('save', { scope: 'song' });
  const { id } = from.stored('tones')[0];
  const share = from.act('share', { id }) as unknown as { link: string; code: string[] };
  assert.ok(share.code.length > 20 && share.code.every((r) => r.length === share.code.length));
  await from.act('exportAll');

  const to = start();
  await to.act('search', { text: share.link });
  assert.ok(to.views.asks.link.name);
  assert.equal(to.stored('tones'), null);
  await to.act('lookAtLink');
  assert.deepEqual([to.views.tone.core[0].value, to.views.tone.mine, to.stored('tones')], [2.5, false, null]);
  await to.act('openLink', { text: share.link });
  await to.act('saveLink', { both: true });
  assert.deepEqual([to.stored('tones').length, to.views.tone.mine], [1, true]);

  const file = start();
  await file.act('readFile', from.files[0] as unknown as Record<string, unknown>);
  assert.ok(file.views.asks.file.go);
  await file.act('runImport');
  assert.equal(file.stored('tones')[0].params.gain, 2.5);
});

test('native core: "Send as I go" asks first, sends with Next, and goes off when the rig changes', async () => {
  const { act, views, stage } = await withStage();
  await act('save', { scope: 'song' });
  await act('newSet', { name: 'Gig', tone: views.library.groups[0].tones[0].id });
  const { id } = views.setlists[0];
  await act('addSong', { id, recent: 0 });
  await act('addSong', { id, recent: 0 });
  await act('play', { id });
  await act('playStep', { by: 1 });
  assert.deepEqual([views.play.at, writes(stage).length], [1, 0]); // off: Next only shows
  await act('playAuto', { on: true });
  assert.deepEqual([views.play.auto, !!views.play.ask], [false, true]);
  await act('playAnswer', { yes: true });
  await act('playStep', { by: 1 });
  assert.deepEqual([views.play.at, views.play.auto, views.play.songs[2].sent], [2, true, true]);
  stage.foot(2, true);
  await sleep(50);
  assert.equal(views.play.auto, false);
  await act('playEnd');
  assert.equal(views.play, null);
});

test('native core: a shortcut sends a saved tone by its name, or says why not', async () => {
  const { act } = await withStage();
  await act('save', { scope: 'song', name: 'Opener' });
  assert.equal((await act('shortcut', { what: 'send', name: 'Nothing like it' }) as { ok: boolean }).ok, false);
  assert.equal((await act('shortcut', { what: 'send', name: 'opener', sheet: true }) as { ok: boolean }).ok, false);
  const done = await act('shortcut', { what: 'send', name: 'opener' }) as { ok: boolean; text: string };
  assert.ok(done.ok, done.text);
});

test('native core: a search that finds nothing says so, and the report has no names of rigs', async () => {
  const { act, views } = await withStage();
  await act('search', { text: 'zzz' });
  assert.equal(views.find.failed.why, 'none');
  await act('ownType');
  assert.deepEqual([views.tone.title, views.tone.artist], ['zzz', '']);
  await act('send');
  const report = act('report', { what: 'It broke' }) as unknown as string;
  assert.match(report, /It broke/);
  assert.doesNotMatch(report, /Rig P1-1/);
});

test('native core: while a setlist plays, no link or saved tone replaces its tone', async () => {
  const { act, views } = await withStage();
  await act('save', { scope: 'artist' });
  const id = views.library.groups[0].tones[0].id;
  const { link } = act('share', { id }) as unknown as { link: string };
  await act('newSet', { name: 'Gig', tone: id });
  await act('play', { id: views.setlists[0].id });
  const { title } = views.tone;
  await act('openLink', { text: link });
  assert.equal(views.asks.link, null);
  assert.equal(await act('open', { id }), false);
  assert.equal(views.tone.title, title);
});

test('native core: the Kemper still hears that it was unplugged after other gear used the ports', async () => {
  const { act, views, stage } = await withStage();
  await act('device', { id: 'midi' });
  await act('connect');
  await act('device', { id: 'kemper' });
  assert.equal(views.device.link, 'ready');
  stage.unplug();
  await sleep(50);
  assert.equal(views.device.link, 'off');
});

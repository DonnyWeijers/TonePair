// The logic of the native app (src/native/) without an app: actions in, views out, against the simulated devices.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, mock, test } from 'node:test';
import { runInThisContext } from 'node:vm';
import { sleep, waitFor } from '../../src/lib/time.ts';
import { CATS } from '../../src/tone/data.ts';
import { TYPE_RANGES } from '../../src/tone/type-ranges.ts';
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
async function withStage(stored: Record<string, unknown> = {}, rig = '0:1', host: Partial<Host> = {}) {
  g.window = g;
  runInThisContext(read('kemper.js'));
  const stage = g.__kemper as Stage & { names?: Record<string, string> };
  const midi = navigator.requestMIDIAccess!.bind(navigator);
  const s = start({ device: 'kemper', rigs: [{ perf: 0, slot: 1, name: 'Rig P1-1' }, { perf: 0, slot: 2, name: 'Rig P1-2' }], ...stored }, { midi, ...host });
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

/** The search answers with these songs, after a moment when `ms` is given. */
function searchFinds(results: unknown[], ms = 0) {
  const asked: string[] = [];
  (g.window as any).webkit.messageHandlers.tmApp.postMessage = async (m: { term?: string }) => {
    asked.push(m.term ?? '');
    if (ms) await sleep(ms);
    return JSON.stringify({ results });
  };
  return asked;
}

test('native core: the song that plays in Apple Music opens with the genre and cover of the search, and nothing is sent', async () => {
  const { act, views, stored } = start();
  const cover = 'https://is1-ssl.mzstatic.com/a.jpg';
  const asked = searchFinds([
    { trackName: 'Sultans of Swing (Live)', artistName: 'Dire Straits', primaryGenreName: 'Pop' },
    { trackName: 'Sultans of Swing', artistName: 'Dire Straits', primaryGenreName: 'Rock', artworkUrl100: cover, releaseDate: '1978-10-07' },
  ]);
  assert.equal(await act('pickPlaying', { title: 'Sultans Of Swing', artist: 'Dire Straits' }), true);
  assert.equal(views.tone.title, 'Sultans of Swing');
  assert.equal(stored('recentTracks')[0].track.artworkUrl100, cover);
  assert.equal(stored('recentTracks')[0].track.year, 1978);
  assert.equal(views.find.busy, false);
  await act('pickPlaying', { title: 'Sultans of Swing', artist: 'Dire Straits' }); // known by now
  assert.equal(asked.length, 1);
  // not in the search: its own name still gives a tone
  assert.equal(await act('pickPlaying', { title: 'Our demo', artist: 'Us' }), true);
  assert.equal(views.tone.title, 'Our demo');
  assert.equal(await act('pickPlaying', { title: 'No artist', artist: '' }), false);
  assert.equal(views.tone.title, 'Our demo');
});

test('native core: a song picked while the one from Apple Music is looked up wins; an empty search field does not stop it', async () => {
  const { act, views } = start();
  searchFinds([], 20);
  const late = act('pickPlaying', { title: 'Our demo', artist: 'Us' });
  await act('pickExample', { n: 0 });
  const { title } = views.tone;
  assert.equal(await late, false);
  assert.equal(views.tone.title, title);
  assert.equal(views.find.busy, false);
  const again = act('pickPlaying', { title: 'Our demo', artist: 'Us' });
  act('clearSearch');
  assert.equal(await again, true);
  assert.equal(views.tone.title, 'Our demo');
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

const riffOf = (views: Record<string, any>) => ({ name: 'riff.wav', artist: views.check.artist, song: views.check.song });
/** Frames of a riff: the share of each band, as the app gives them. `ms` of them, 20 ms apart. */
const riff = (bands: number[], ms = 4000, peak = 0.5) => Array.from({ length: ms / 20 }, (_, i) => (
  { ago: ms - i * 20, level: -20, bands, centroid: 900, rms: 0.1, peak, note: null }));

test('native core: without a saved tone the tone match compares with the tone type, once that has ranges', async () => {
  const { core, act, views } = await withStageInput(() => {});
  const range = { low: [-7, 1], lowmid: [-5.2, 1], mid: [-5.2, 1], high: [-10, 1], presence: [-10, 1] };
  TYPE_RANGES.usb = { pickup: 'hb', types: Object.fromEntries(Object.keys(CATS).map((c) => [c, range])) as never };
  try {
    await act('checkStart');
    assert.equal(views.check.reference, true);
    assert.equal(views.check.byType, true);
    assert.equal(views.check.canTune, false);
    assert.ok(views.check.meter.vs.includes(views.check.type), views.check.meter.vs);
    core.context.check.heard(riff([2, 3, 3, 1, 1]));
    await sleep(5);
    assert.equal(views.check.meter.percent, 100);
    // a recording of the song comes first
    act('checkFile', { ...riffOf(views), frames: riff([2, 3, 3, 1, 1], 8000) });
    await sleep(5);
    assert.equal(views.check.byType, false);
    await act('checkStop');
  } finally {
    delete TYPE_RANGES.usb;
  }
});

test('native core: the tone match shows the score against a recording, names a knob and says when it matches', async () => {
  let stops = 0;
  const { core, act, views, stored } = await withStageInput(() => { stops++; });
  assert.ok(!views.check);
  await act('checkStart');
  assert.equal(views.check.input, 'Kemper USB');
  assert.equal(views.check.reference, false);
  assert.equal(act('checkFile', { ...riffOf(views), frames: null }) as unknown, false);
  assert.equal(views.check.status.kind, 'err');
  assert.equal(act('checkFile', { ...riffOf(views), frames: riff([2, 3, 3, 1, 1], 8000) }) as unknown, true);
  assert.equal(stored('toneRefs')[0].capture, 'file');
  const { heard } = core.context.check;
  heard(riff([6, 3, 3, 1, 1]));
  await sleep(5);
  assert.equal(views.check.meter.state, 'far');
  assert.match(views.check.meter.try.label, /Bass −1/);
  const bass = core.context.vals.bass;
  await act('checkTry');
  assert.equal(core.context.vals.bass, Math.round((bass - 1) * 10) / 10);
  assert.equal(views.check.meter.state, 'wait');
  assert.equal(views.check.meter.try.ready, false);
  assert.match(views.check.meter.hint, /Bass/); // "Adjust live" is off
  mock.timers.enable({ apis: ['Date'], now: Date.now() + 10_000 });
  heard(riff([2, 3, 3, 1, 1]));
  mock.timers.reset();
  await sleep(5);
  assert.equal(views.check.meter.percent, 100);
  assert.equal(views.check.meter.matched, true);
  core.context.check.lost('lost');
  await sleep(5);
  assert.ok(views.check.fail.title);
  await act('checkStop');
  assert.ok(!views.check);
  assert.equal(stops, 1);
});

test('native core: a measurement is kept with the tone that is saved, unless the tone changed since', async () => {
  const { core, act, views, stored } = await withStageInput();
  await act('checkStart');
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e12 });
  const pass = async (ms: number) => { mock.timers.tick(ms); for (let i = 0; i < 20; i++) await Promise.resolve(); };
  const measuring = act('checkMeasure');
  for (const wait of [1500, 2000]) {
    mock.timers.tick(4399);
    core.context.check.heard(riff([2, 3, 3, 1, 1], 3900));
    await pass(1);
    await pass(wait);
  }
  mock.timers.tick(1);
  assert.equal(views.check.canSkip, true);
  await act('checkSkip');
  await measuring;
  mock.timers.reset();
  assert.ok(views.check.result.notes[0]);
  await act('knob', { key: 'gain', value: 1 });
  await act('save', { scope: 'song' });
  assert.equal(stored('toneRefs'), null);
  assert.match(views.said.text, /has changed/);
  await act('undo');
  await act('resetKnob', { key: 'gain' });
  await act('save', { scope: 'song' });
  assert.equal(stored('toneRefs').length, 1);
  assert.ok(stored('toneRefs')[0].song);
  await act('checkStop');
});

test('native core: the loop turns a knob on the Kemper, keeps the best tone and stops without its live edit', { timeout: 60_000 }, async () => {
  const { core, act, views, stage } = await withStageInput();
  await act('checkStart');
  act('checkFile', { ...riffOf(views), frames: riff([2, 3, 3, 1, 1], 8000) });
  await act('checkTune');
  assert.equal(views.check.status.kind, 'err'); // "Adjust live" is off
  await act('live', { on: true });
  await act('send'); // checks the rig
  const before = core.context.vals.bass;
  const player = setInterval(() => {
    // the bass knob moves the low band; one step lower is on target
    const low = core.context.vals.bass <= before - 1.5 ? 2 : 6;
    core.context.check.heard(riff([low, 3, 3, 1, 1], 100));
  }, 100);
  try {
    await act('checkTune');
  } finally {
    clearInterval(player);
  }
  assert.equal(views.check.status.kind, 'ok', views.check.status.text);
  assert.equal(core.context.vals.bass, Math.round((before - 1.5) * 10) / 10);
  assert.equal(views.check.turns.length, 1);
  assert.ok(writes(stage).length > 0);
  await act('checkStop');
});

test('native core: a stopped loop says that its best tone is set only when the device took it', { timeout: 60_000 }, async () => {
  const { core, act, views, stage } = await withStageInput();
  await act('checkStart');
  act('checkFile', { ...riffOf(views), frames: riff([2, 3, 3, 1, 1], 8000) });
  await act('live', { on: true });
  await act('send');
  const player = setInterval(() => core.context.check.heard(riff([6, 3, 3, 1, 1], 100)), 100);
  try {
    const { bass } = core.context.vals;
    const tuning = act('checkTune');
    assert.ok(await waitFor(() => core.context.vals.bass !== bass, 12_000));
    await sleep(2500); // so long after the last change, the next one asks for the name of the rig again
    stage.foot(2, false);
    const sent = writes(stage).length;
    act('checkHalt');
    await tuning;
    assert.equal(writes(stage).length, sent, 'nothing goes to the other rig');
    assert.equal(views.check.status.kind, 'err', views.check.status.text);
  } finally {
    clearInterval(player);
    await act('checkStop');
  }
});

test('native core: closing the screen ends the loop at once, and never turns the knobs of another song', async () => {
  const { core, act, views } = await withStageInput();
  await act('checkStart');
  act('checkFile', { ...riffOf(views), frames: riff([2, 3, 3, 1, 1], 8000) });
  await act('live', { on: true });
  await act('send');
  const tuning = act('checkTune');
  assert.equal(act('send') as unknown, null); // nothing else changes the tone meanwhile
  const player = setInterval(() => core.context.check.heard(riff([6, 3, 3, 1, 1], 100)), 100);
  const bass = core.context.vals.bass;
  assert.ok(await waitFor(() => core.context.vals.bass !== bass, 12_000));
  clearInterval(player);
  await sleep(2500); // the last knobs now wait for the name of the rig, and a closed screen does not
  await act('checkStop');
  await sleep(0);
  assert.equal(core.context.check.tuning(), false);
  await tuning;
  assert.equal(core.context.vals.bass, bass); // back to the best tone that was measured
  await act('pickExample', { n: 1 });
  const other = { ...core.context.vals };
  await sleep(1200);
  assert.deepEqual({ ...core.context.vals }, other);
  assert.equal(await act('checkFile', { name: 'late.wav', artist: 'Someone', song: 'Else', frames: riff([2, 3, 3, 1, 1], 8000) }), false);
});

async function withStageInput(stopListening = () => {}) {
  const s = await withStage();
  s.core.context.host.listen = async () => ({ input: 'Kemper USB' });
  s.core.context.host.stopListening = stopListening;
  return s;
}

test('widgets: the knobs of the tone that was open last are those of its screen, also after a restart and on an amp of your own', async () => {
  const first = start();
  assert.equal(first.views.widgets.tone, null);
  assert.equal(await first.act('openLast'), false);
  const same = (views: Record<string, any>) => {
    assert.deepEqual(views.widgets.tone.knobs.map((k: any) => [k.label, k.value, k.text]), views.tone.core.map((k: any) => [k.label, k.value, k.text]));
    assert.deepEqual([views.widgets.tone.title, views.widgets.tone.type], [views.tone.title, views.tone.type.name]);
  };
  for (const n of [0, 1, 2]) {
    await first.act('pickExample', { n });
    same(first.views);
  }
  await first.act('type', { id: 'high_gain' });
  await first.act('part', { part: 'lead' });
  await first.act('knob', { key: 'gain', value: 1.4 });
  same(first.views);
  const left = first.views.widgets.tone;
  assert.deepEqual([left.knobs[0].text, left.knobs[0].said], ['1.4', '1.4 of 10']);
  const saved = first.stored('lastTone');

  const again = start({ lastTone: saved });
  assert.ok(!again.views.tone); // nothing is opened by itself
  assert.deepEqual(again.views.widgets.tone, left);
  assert.equal(await again.act('openLast'), true);
  assert.deepEqual(again.views.widgets.tone, left);
  assert.equal(again.views.tone.part, 'lead');
  same(again.views);

  const amp = start({ lastTone: saved });
  await amp.act('addAmp');
  const { id } = amp.views.device.amps.mine[0];
  await amp.act('editAmp', { id, to: { eq: 'two', scale: 'clock' } });
  same(amp.views);
  assert.ok(amp.views.widgets.tone.knobs.length < left.knobs.length);
  assert.equal(amp.views.widgets.tone.knobs[0].said, amp.views.widgets.tone.knobs[0].text);

  for (const bad of [{}, 'x', { song: 1 }, { song: { song: 'a', artist: 'b' }, vals: { gain: 99 }, part: 'x', category: 'y' }]) {
    const odd = start({ lastTone: bad });
    await odd.act('openLast');
    assert.ok(!odd.views.tone || odd.views.tone.core.every((k: any) => k.value <= 10));
  }
});

test('widgets: somebody else\'s tone from a link does not take the place of the tone that was open last', async () => {
  const other = start();
  await other.act('pickExample', { n: 0 });
  await other.act('save', { scope: 'song' });
  const { link } = (await other.act('share', { id: other.views.library.groups[0].tones[0].id })) as { link: string };
  const s = start();
  await s.act('pickExample', { n: 1 });
  const mine = s.views.widgets.tone;
  await s.act('openLink', { text: link });
  await s.act('lookAtLink');
  assert.notEqual(s.views.tone.title, mine.title);
  assert.deepEqual(s.views.widgets.tone, mine);
});

test('widgets: a setlist follows every change, and shows the song, the next one and only results the device gave', async () => {
  const { act, views, stage, stored } = await withStage();
  assert.deepEqual([views.widgets.setlists, views.widgets.playing], [[], null]);
  await act('save', { scope: 'song' });
  const id = (await act('newSet', { name: 'Gig' })) as string;
  await act('addSong', { id, tone: views.library.groups[0].tones[0].id });
  await act('pickExample', { n: 1 });
  await act('addSong', { id, recent: 0 });
  await act('renameSet', { id, name: 'Friday' });
  let [set] = views.widgets.setlists;
  assert.deepEqual([set.id, set.name, set.count, set.songs.length], [id, 'Friday', '2 songs', 2]);
  assert.ok(set.songs.every((s: { title: string; type: string }) => s.title && s.type));
  await act('moveSong', { id, from: 0, to: 1 });
  assert.equal(views.widgets.setlists[0].songs[1].title, set.songs[0].title);
  await act('moveSong', { id, from: 0, to: 1 });
  [set] = views.widgets.setlists;

  await act('play', { id });
  assert.deepEqual([stored('lastSet'), views.widgets.last], [id, id]);
  const { playing } = views.widgets;
  assert.deepEqual([playing.id, playing.n, playing.total, playing.title, playing.next, playing.result.text], [id, 1, 2, set.songs[0].title, set.songs[1].title, '']);
  assert.equal(playing.type, set.songs[0].type);
  const sending = act('playSend');
  assert.deepEqual(views.widgets.playing.result, { kind: '', text: 'Sending…' });
  await sending;
  assert.deepEqual(views.widgets.playing.result, { kind: 'ok', text: 'Sent and verified' });
  await act('playStep', { by: 1 }); // the result was of the song before
  assert.deepEqual([views.widgets.playing.n, views.widgets.playing.next, views.widgets.playing.result.text], [2, '', '']);
  (stage as unknown as { mode: string }).mode = 'wrong'; // the Stage keeps another value
  await act('playSend');
  assert.notEqual(views.widgets.playing.result.kind, 'ok');
  assert.equal(views.widgets.playing.result.kind, 'err');
  await act('playEnd');
  assert.equal(views.widgets.playing, null);
  await act('removeSet', { id });
  assert.deepEqual(views.widgets.setlists, []);
});

/** A Kemper with a rig, and a setlist of three songs that plays. */
async function withRemote(stored = {}) {
  const s = await withStage(stored);
  const id = (await s.act('newSet', { name: 'Gig' })) as string;
  for (const n of [0, 1, 2]) {
    await s.act('pickExample', { n });
    await s.act('addSong', { id, recent: 0 });
  }
  assert.equal(s.views.remote, null);
  await s.act('play', { id });
  const press = (what: string, at: number, more = {}) => {
    const { title, auto } = s.views.remote; // what the Watch shows, unless the test says otherwise
    return s.act('remote', { what, id, at, title, auto, ...more }) as unknown as { ok: boolean; text: string };
  };
  /** Until the press is done: the Watch gets its answer before that. */
  const settled = async () => {
    for (let n = 0; n < 500 && (n === 0 || s.views.remote.busy); n++) await new Promise((done) => setTimeout(done, 10));
  };
  return { ...s, id, press, settled };
}

test('remote: Next shows, Send sends through the checked send, and a press for another song does nothing', async () => {
  const { views, stage, act, id, press, settled } = await withRemote();
  const first = views.remote;
  assert.deepEqual([first.at, first.songs.length, first.position, first.auto, first.can, first.busy, first.link], [0, 3, 'Song 1 of 3', false, true, false, 'ready']);
  assert.equal(first.title, first.songs[0]);

  assert.equal(press('previous', 0).ok, false);
  assert.equal(press('dance', 0).ok, false);
  assert.equal(press('next', 0, { sheet: true }).ok, false); // the player is in the middle of something
  assert.equal(views.remote.at, 0);
  assert.equal(press('next', 0).ok, true);
  await settled();
  assert.deepEqual([views.remote.at, views.play.at, writes(stage).length], [1, 1, 0]);

  // the same press again, late or twice: the Watch still showed the first song
  for (const what of ['next', 'previous', 'send']) assert.equal(press(what, 0).ok, false);
  assert.equal(press('send', 1, { id: 'other' }).ok, false);
  await settled();
  assert.deepEqual([views.remote.at, writes(stage).length], [1, 0]);

  assert.deepEqual(press('send', 1), { ok: true, text: '' });
  assert.deepEqual([views.remote.busy, views.remote.can, views.remote.result.kind], [true, false, '']);
  for (const what of ['next', 'previous', 'send']) assert.equal(press(what, 1).ok, false);
  await settled();
  assert.deepEqual([views.remote.at, views.remote.result.kind, views.remote.can], [1, 'ok', true]);
  assert.ok(writes(stage).length > 30 && writes(stage).every((w) => w.rig === 'Rig P1-1'));

  const sent = writes(stage).length;
  await act('playEnd');
  assert.equal(views.remote, null);
  assert.equal((act('remote', { what: 'send', id, at: 1 }) as unknown as { ok: boolean }).ok, false);
  await new Promise((done) => setTimeout(done, 50));
  assert.equal(writes(stage).length, sent);
});

test('remote: with Send as I go on Next sends too; it cannot be turned on from the Watch, and a send that is not confirmed ends it', async () => {
  const { views, stage, act, press, settled } = await withRemote();
  await act('playAuto', { on: true });
  assert.equal(views.remote.auto, false); // only asked
  await act('playAnswer', { yes: true });
  assert.deepEqual([views.remote.auto, views.remote.can], [true, false]);
  assert.equal(press('send', 0).ok, false);
  assert.equal(press('next', 0).ok, true);
  await settled();
  assert.deepEqual([views.remote.at, views.remote.result.kind, views.remote.auto], [1, 'ok', true]);
  (stage as unknown as { mode: string }).mode = 'wrong';
  assert.equal(press('next', 1).ok, true);
  await settled();
  assert.deepEqual([views.remote.at, views.remote.result.kind, views.remote.auto, views.remote.can], [2, 'err', false, true]);
  assert.equal(press('next', 2).ok, false);
});

test('remote: a button does only what it said, for the song it showed', async () => {
  const { views, stage, act, press, settled } = await withRemote();
  await act('playAuto', { on: true });
  await act('playAnswer', { yes: true });
  assert.equal(press('next', 0, { auto: false }).ok, false); // it said Next, not Next + send
  assert.equal(press('next', 0, { title: 'Another song' }).ok, false); // the setlist was changed and started again
  await settled();
  assert.deepEqual([views.remote.at, writes(stage).length], [0, 0]);
});

test('remote: every send that ends is counted', async () => {
  const { views, stage, press, settled } = await withRemote();
  const { ended } = views.remote;
  assert.equal(press('send', 0).ok, true);
  await settled();
  assert.equal(views.remote.ended, ended + 1);
  (stage as unknown as { names: object }).names = { '0:1': 'Another' }; // refused before anything is written
  const sent = writes(stage).length;
  assert.equal(press('send', 0).ok, true);
  await settled();
  assert.deepEqual([views.remote.ended, writes(stage).length, views.remote.result.kind], [ended + 2, sent, 'err']);
});

test('remote: Next + send says so when the next song has another rig, and nothing is sent', async () => {
  const rigs = [{ perf: 0, slot: 1, name: 'Clean' }, { perf: 0, slot: 2, name: 'Breakup' }];
  const { views, stage, act, press, settled } = await withRemote({ rigs });
  await act('kemper', { what: 'autoRig', value: 'true' });
  await act('playAuto', { on: true });
  await act('playAnswer', { yes: true });
  assert.deepEqual([views.remote.auto, views.remote.note], [true, '']);
  const answer = press('next', 0);
  assert.equal(answer.ok, false);
  assert.notEqual(answer.text, '');
  await settled();
  assert.deepEqual([views.remote.at, views.remote.auto, views.remote.note, writes(stage).length], [1, false, answer.text, 0]);
});

test('remote: without a device it only steps', async () => {
  const { act, views } = start();
  await act('pickExample', { n: 0 });
  const id = (await act('newSet', { name: 'Gig' })) as string;
  for (let n = 0; n < 2; n++) await act('addSong', { id, recent: 0 });
  await act('play', { id });
  assert.deepEqual([views.remote.link, views.remote.can], ['none', false]);
  assert.equal((act('remote', { what: 'send', id, at: 0, title: views.remote.title, auto: false }) as unknown as { ok: boolean }).ok, false);
  assert.equal((act('remote', { what: 'next', id, at: 0, title: views.remote.title, auto: false }) as unknown as { ok: boolean }).ok, true);
  assert.equal(views.remote.at, 1);
});

test('widgets: the last tone comes back as it was: with the guitar chosen now, both parts, and the suggestion as a suggestion', async () => {
  const first = start();
  await first.act('pickExample', { n: 0 });
  await first.act('knob', { key: 'gain', value: 9.1 });
  await first.act('part', { part: 'lead' });
  await first.act('knob', { key: 'gain', value: 7.7 });
  const both = start({ lastTone: first.stored('lastTone') });
  await both.act('openLast');
  const gain = () => both.views.tone.core[0].value;
  assert.deepEqual([both.views.tone.part, gain()], ['lead', 7.7]);
  await both.act('part', { part: 'rhythm' });
  assert.equal(gain(), 9.1);
  await both.act('part', { part: 'lead' });
  assert.equal(gain(), 7.7);

  await first.act('part', { part: 'rhythm' });
  await first.act('save', { scope: 'song' });
  const [saved] = first.stored('tones') as { guitar: string }[];
  assert.equal(first.views.tone.mine, true);
  await first.act('toggleSaved');
  assert.notEqual(first.views.tone.core[0].value, 9.1);
  const again = start({ tones: [saved], lastTone: first.stored('lastTone') });
  await again.act('openLast');
  assert.deepEqual([again.views.tone.mine, again.views.tone.core[0].value], [false, first.views.tone.core[0].value]);
  await again.act('toggleSaved');
  assert.deepEqual([again.views.tone.mine, again.views.tone.core[0].value], [true, 9.1]);

  const guitar = saved.guitar === 'sc' ? 'hb' : 'sc';
  await first.act('toggleSaved');
  const other = start({ tones: [saved], lastTone: first.stored('lastTone'), gtr: guitar });
  await other.act('device', { id: 'helix' }); // opens it too
  await other.act('openLast');
  assert.deepEqual([other.views.tone.guitar.id, other.stored('gtr'), other.views.tone.mine], [guitar, guitar, false]);
});

test('widgets: a song in a setlist follows the tone type that was sent for it', async () => {
  const { act, views } = await withStage();
  const id = (await act('newSet', { name: 'Gig' })) as string;
  await act('addSong', { id, recent: 0 });
  const before = views.widgets.setlists[0].songs[0].type;
  await act('type', { id: 'high_gain' });
  await act('send');
  assert.equal(views.bar.state, 'verified');
  assert.notEqual(views.widgets.setlists[0].songs[0].type, before);
  assert.equal(views.widgets.setlists[0].songs[0].type, views.tone.type.name);
});

// ---------- iCloud ----------

/** iCloud's store on one device; `other` is what another device writes there. */
function cloudStore(first: Record<string, string> = {}) {
  let data = { ...first };
  const cloud = {
    read: () => ({ ...data }),
    write: (to: Record<string, string | null>) => { for (const [k, v] of Object.entries(to)) if (v === null) delete data[k]; else data[k] = v; },
    signedIn: () => false,
  };
  return { cloud, get data() { return data; }, set data(to) { data = to; } };
}
const savedTone = (id: string, song: string, more = {}) =>
  ({ id, name: '', scope: 'song', artist: 'Band', song, guitar: 'hb', device: 'manual', category: 'crunch', params: { gain: 5 }, at: 1000, ...more });
const entry = (v: Record<string, unknown>, at: number) => JSON.stringify({ at, v });

test('native core: iCloud is off until the player turns it on, and a build without it has no switch', async () => {
  assert.equal(start().views.cloud.state, 'none');
  const icloud = cloudStore();
  const { act, core, views } = start({ tones: [savedTone('t1', 'A')] }, { cloud: icloud.cloud });
  assert.equal(views.cloud.state, 'off');
  act('rename', { id: 't1', name: 'Mine' });
  act('cloudChanged', { why: 'server' });
  core.tick();
  assert.deepEqual(icloud.data, {});
  // an empty store can still be loading: nothing goes out before that is clear
  mock.timers.enable({ apis: ['Date'], now: 1e12 });
  act('cloud', { on: true });
  core.tick();
  assert.equal(views.cloud.state, 'wait');
  assert.deepEqual(icloud.data, {});
  mock.timers.tick(10_001);
  core.tick();
  act('said'); // the views
  assert.match(icloud.data['tone.t1'], /"name":"Mine"/);
  assert.equal(views.cloud.state, 'wait'); // written, but iCloud has not said a word
  assert.equal(views.cloud.problem.settings, true);
  act('cloudChanged', { why: 'server' });
  assert.equal(views.cloud.state, 'on');
  assert.equal(views.cloud.problem, null);
  act('rename', { id: 't1', name: 'Other' });
  core.tick();
  assert.match(icloud.data['tone.t1'], /"name":"Other"/);
  act('remove', { id: 't1' });
  core.tick();
  assert.equal(icloud.data['tone.t1'], undefined);
  act('undo');
  core.tick();
  assert.match(icloud.data['tone.t1'], /"name":"Other"/);
  act('cloud', { on: false });
  act('remove', { id: 't1' });
  core.tick();
  assert.ok(icloud.data['tone.t1']);
});

test('native core: tones on both sides are joined only after a yes, which says what there will be', () => {
  const there: Record<string, string> = {
    'tone.c1': entry(savedTone('', 'A', { params: { gain: 9 }, at: 2000 }), 2000),
    'tone.c2': entry(savedTone('', 'C'), 1000),
    'set.s1': entry({ name: 'Gig', songs: [{ artist: 'Band', song: 'A', tone: 'c1' }] }, 1),
  };
  const icloud = cloudStore(there);
  const { act, views, stored } = start({ tones: [savedTone('t1', 'A'), savedTone('t2', 'B')] }, { cloud: icloud.cloud });
  act('cloud', { on: true });
  assert.deepEqual(views.cloud.join.counts.map((x: { n: number }) => x.n), [2, 2, 3]);
  assert.match(views.cloud.join.text, /1 tone in both/);
  act('cloudJoin', { yes: false });
  assert.equal(views.cloud.state, 'off');
  assert.equal(views.cloud.join, null);
  assert.equal(stored('tones').length, 2);
  assert.deepEqual(icloud.data, there);
  act('cloud', { on: true });
  act('cloudJoin', { yes: true });
  assert.equal(views.cloud.state, 'on');
  assert.deepEqual(stored('tones').map((x: { id: string; song: string }) => [x.id, x.song]), [['t1', 'A'], ['t2', 'B'], ['c2', 'C']]);
  assert.equal(stored('tones')[0].params.gain, 9);
  assert.equal(stored('setlists')[0].songs[0].tone, 't1');
  assert.ok(icloud.data['tone.t2']);
});

test('native core: changes from iCloud wait while a setlist plays or a file is open, and never reach the amp', async () => {
  const icloud = cloudStore({ 'tone.c1': entry(savedTone('', 'A', { device: 'kemper' }), 1000) });
  const s = await withStage({ cloud: { mode: 'on', met: true, known: {} } }, '0:1', { cloud: icloud.cloud });
  const { act, core, views, stage, stored } = s;
  core.tick();
  assert.equal(stored('tones').length, 1);
  await act('open', { id: 'c1' });
  await act('live', { on: true });
  act('newSet', { name: 'Gig', tone: 'c1' });
  const before = stage.trace.filter((x) => x.k === 'write').length;
  const gain = () => stored('tones')[0].params.gain;
  await act('play', { id: views.setlists[0].id });
  icloud.data = { ...icloud.data, 'tone.c1': entry(savedTone('', 'A', { device: 'kemper', params: { gain: 8 } }), 9e12) };
  act('cloudChanged', { why: 'server' });
  assert.equal(gain(), 5);
  act('playEnd');
  act('readFile', { name: 'x', text: JSON.stringify({ format: 'guitar-tones', version: 1, tones: [] }) });
  core.tick();
  assert.equal(gain(), 5);
  act('cancelImport');
  core.tick();
  assert.equal(gain(), 8);
  await sleep(300);
  assert.equal(stage.trace.filter((x) => x.k === 'write').length, before);
});

test('native core: a tone on the card follows iCloud, unless the player turned a knob; a guitar removed elsewhere is not chosen any more', async () => {
  const icloud = cloudStore({
    'guitar.g9': entry({ name: 'Les Paul', base: 'hb', trim: 0 }, 1),
    'tone.c1': entry(savedTone('', 'A', { guitar: 'g9' }), 1000),
  });
  const { act, core, views, stored } = start({ cloud: { mode: 'on', met: true, known: {} } }, { cloud: icloud.cloud });
  core.tick();
  await act('open', { id: 'c1' });
  const gain = () => views.tone.core.find((x: { key: string }) => x.key === 'gain').value;
  const change = (to: number, at: number) => {
    icloud.data = { ...icloud.data, 'tone.c1': entry(savedTone('', 'A', { guitar: 'g9', params: { gain: to } }), at) };
    act('cloudChanged', { why: 'server' });
  };
  assert.equal(stored('gtr'), 'g9');
  change(7, 2000);
  assert.equal(gain(), 7);
  act('knob', { key: 'gain', value: 3 });
  change(6, 3000);
  assert.equal(gain(), 3);
  assert.equal(stored('tones')[0].params.gain, 6);
  icloud.data = { gone: JSON.stringify({ 'guitar.g9': 4000, 'tone.c1': 4000 }) };
  act('cloudChanged', { why: 'server' });
  assert.deepEqual([stored('tones'), stored('guitars')], [[], []]);
  assert.notEqual(stored('gtr'), 'g9');
});

test('native core: another Apple account turns the sync off; an empty store and a restart keep every tone', () => {
  const icloud = cloudStore();
  const tones = [savedTone('t1', 'A'), savedTone('t2', 'B')];
  const first = start({ tones, cloud: { mode: 'on', met: true, known: {} } }, { cloud: icloud.cloud });
  first.act('cloudChanged', { why: 'server' });
  assert.equal(Object.keys(icloud.data).length, 2);
  // a list that could not be stored is behind the notes at the next start: the tone comes back
  const again = start({ tones: tones.slice(1), cloud: first.stored('cloud') }, { cloud: icloud.cloud });
  again.core.tick();
  assert.equal(again.stored('tones').length, 2);
  icloud.data = { 'tone.x': entry(savedTone('', 'Somebody else'), 1) };
  again.act('cloudChanged', { why: 'account' });
  again.core.tick();
  assert.equal(again.views.cloud.state, 'off');
  assert.match(again.views.said.text, /account/);
  assert.equal(again.stored('tones').length, 2);
  assert.equal(Object.keys(icloud.data).length, 1);
});

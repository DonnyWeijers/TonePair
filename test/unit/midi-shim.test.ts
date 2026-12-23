// The app's Web MIDI (midi-shim.js) between the logic of the native app and a stand-in for its CoreMIDI bridge
// (MIDIBridge.swift), with the simulated Stage behind that: what happens when CoreMIDI refuses a message.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, mock, test } from 'node:test';
import { runInThisContext } from 'node:vm';
import { createCore } from '../../src/native/core.ts';

const g = globalThis as Record<string, any>;
const read = (file: string): string => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
const SHIM = read('ios/TonePairWeb/Resources/midi-shim.js');

interface Bridge { sent: number; failAt?: number; failSelector?: number; refused: Set<string> }

async function start() {
  g.window = g;
  runInThisContext(read('test/mocks/kemper.js'));
  const sim = await navigator.requestMIDIAccess!({ sysex: true });
  delete (navigator as any).requestMIDIAccess;
  delete g.Navigator.prototype.requestMIDIAccess;
  const app: Bridge = { sent: 0, refused: new Set() };
  const list = (m: ReadonlyMap<string, MIDIPort>) => [...m.values()].map((p) => ({ id: p.id, name: p.name }));
  g.TonePairApp = { language: 'en' };
  g.webkit = { messageHandlers: {
    tmApp: { postMessage: async () => '{"results":[]}' },
    tmMidi: { postMessage: async (msg: { op: string; id: string; data: number[] }) => {
      if (msg.op === 'start') {
        app.refused.clear();
        sim.inputs.forEach((p: any) => { p.onmidimessage = (e: { data: Uint8Array }) => g.__tmMidiIn(p.id, btoa(String.fromCharCode(...e.data))); });
        return { inputs: list(sim.inputs), outputs: list(sim.outputs) };
      }
      if (msg.op === 'resume') return app.refused.delete(msg.id);
      app.sent++;
      // like MIDIBridge.send: nothing more to an output after a refusal, until it is resumed
      if (app.refused.has(msg.id)) throw new Error('HeldError: held');
      if (app.failAt && app.sent >= app.failAt || app.failSelector && msg.data[1] === 99 && --app.failSelector === 0) {
        app.refused.add(msg.id);
        throw new Error('InvalidStateError: CoreMIDI -10830');
      }
      sim.outputs.get(msg.id)!.send(new Uint8Array(msg.data));
      return true;
    } },
  } };
  runInThisContext(SHIM);
  mock.method(globalThis, 'fetch', async () => new Response('{}'));
  mock.method(console, 'warn', () => {});
  const data = new Map([['device', '"kemper"'], ['rigs', JSON.stringify([{ perf: 0, slot: 1, name: 'Rig P1-1' }])]]);
  const views: Record<string, any> = {};
  const core = createCore({
    read: (k) => data.get(k) ?? null, write: (k, v) => void (v === null ? data.delete(k) : data.set(k, v)),
    show: (section, json) => { views[section] = JSON.parse(json); },
    midi: (options) => navigator.requestMIDIAccess!(options),
    online: () => true, file: async () => {}, version: '1', app: '2', system: 'iOS',
  }, 'en');
  core.start();
  const act = core.act as (name: string, args?: Record<string, unknown>) => Promise<unknown>;
  await act('connect');
  await act('target', { id: '0:1' });
  await act('pickExample', { n: 0 });
  return { act, views, app, stage: g.__kemper as { sent: number[][] } };
}
afterEach(() => {
  mock.restoreAll();
  for (const k of ['TonePairApp', 'webkit', '__tmMidiPorts', '__tmMidiIn']) delete g[k];
});

test('MIDI shim: a send that CoreMIDI refuses stops with the reason', async () => {
  const { act, views, app } = await start();
  app.failAt = app.sent + 40;
  await act('send');
  assert.equal(views.bar.state, 'lost');
  assert.match(views.bar.status.text, /did not arrive: CoreMIDI -10830/);
});

test('MIDI shim: one refused selector stops the send, the Stage only gets whole changes, and a new send works', async () => {
  const { act, views, app, stage } = await start();
  const before = stage.sent.length;
  app.failSelector = 5; // only the fifth parameter selector fails
  await act('send');
  assert.match(views.bar.status.text, /CoreMIDI -10830/);
  // an NRPN change is four messages: selector, number, value high, value low
  const cc = stage.sent.slice(before).filter((d) => (d[0] & 0xf0) === 0xb0).map((d) => d[1]).filter((n) => [99, 98, 6, 38].includes(n));
  assert.ok(cc.length >= 16);
  assert.equal(cc.length % 4, 0);
  for (let i = 0; i < cc.length; i += 4) assert.deepEqual(cc.slice(i, i + 4), [99, 98, 6, 38]);
  await act('send'); // the refusal was seen: the output is resumed
  assert.equal(views.bar.state, 'verified', views.bar.status.text);
});

test('MIDI shim: an output held for a refusal nobody saw is resumed after one failed attempt', async () => {
  const { act, views, app } = await start();
  app.refused.add('out1'); // from before: a port that went away and came back with the same id
  await act('send');
  assert.notEqual(views.bar.state, 'verified');
  await act('send');
  assert.equal(views.bar.state, 'verified', views.bar.status.text);
});

// The native app's script as the app runs it (scripts/build-app.mjs), in a context with nothing but the language itself:
// so with its own timers and streams (platform.ts) and the shims, up to the bytes that Bridge.swift hands to an amp.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { createContext, runInContext } from 'node:vm';
import { build } from 'esbuild';
import { sleep, waitFor } from '../../src/lib/time.ts';

let script = '';
before(async () => {
  const { outputFiles } = await build({
    bundle: true, minify: true, format: 'iife', target: 'safari18', charset: 'utf8', write: false, entryPoints: ['src/native/app.ts'],
  });
  script = outputFiles[0]!.text;
});

type Message = Record<string, any>;
interface Link { ask: (message: Message) => Promise<unknown>; stop?: () => void }
type Call = (name: string, ...args: (string | undefined)[]) => string | undefined;

const running: (() => void)[] = [];
after(() => running.forEach((stop) => stop()));

/** A simulated amp in a browser-like context of its own, so it shares nothing with the script. */
function simulator(file: string, config: object = {}): Message {
  class Navigator {}
  const page: Message = {
    navigator: new Navigator(), Navigator, setTimeout, clearTimeout, setInterval, clearInterval, performance, console,
    TextEncoder, TextDecoder, ReadableStream, WritableStream, DOMException, Event, EventTarget, __fxcfg: config,
  };
  page.window = page;
  runInContext(readFileSync(new URL('../mocks/' + file, import.meta.url), 'utf8'), createContext(page));
  return page;
}

/** Starts the script on `link`, the app's side of one amp. Answers come later, as they do from Swift. */
function start(channel: 'midi' | 'serial', stored: object, connect: (call: Call) => Link) {
  const views: Record<string, any> = {};
  const answers = new Map<string, (value: unknown) => void>();
  const data = new Map(Object.entries({ onboarded: true, ...stored }).map(([key, value]) => [key, JSON.stringify(value)]));
  const context: Message = createContext({});
  const call: Call = (name, ...args) => context.TonePair(name, ...args);
  const link = connect(call);
  context.__native = (op: string, a = '', b?: string | null) => {
    if (op === 'config') return JSON.stringify({ version: '0', app: '0', system: 'iOS', language: 'en', hears: false, fx100: true });
    if (op === 'read') return data.get(a);
    if (op === 'online') return 'yes';
    if (op === 'write') void (b == null ? data.delete(a) : data.set(a, b));
    if (op === 'show') views[a] = JSON.parse(b!);
    if (op === 'timer') {
      const timer = setTimeout(() => call('fire', a), Number(b));
      if (Number(b) >= 10_000) timer.unref(); // a limit that is not reached must not keep the test open
    }
    if (op === 'answer') answers.get(a)?.(b == null ? null : JSON.parse(b));
    if (op === 'ask') {
      const asked = JSON.parse(b!) as { channel: string; message: Message };
      const answer = asked.channel === channel ? link.ask(asked.message) : Promise.reject(new Error('Not in this test'));
      answer.then(
        (value) => setImmediate(() => call('reply', a, 'ok', JSON.stringify(value))),
        (e: Error) => setImmediate(() => call('reply', a, 'error', e.message)));
    }
    return undefined;
  };
  runInContext(script, context);
  call('start');
  const tick = setInterval(() => call('tick'), 1000);
  running.push(() => { clearInterval(tick); link.stop?.(); });
  let count = 0;
  const act = (name: string, args: object = {}): Promise<unknown> => new Promise((done) => {
    const id = String(++count);
    answers.set(id, done);
    const now = call('act', name, JSON.stringify(args), id);
    if (now !== undefined) done(JSON.parse(now));
  });
  return { act, call, views };
}

const base64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64');

function fx100(amp: Message) {
  let port: any, reader: any, writer: any;
  let open = false;
  let call: Call;
  const receive = async (from: any) => {
    for (;;) {
      const { value, done } = await from.read();
      if (done) return;
      const bytes = base64(value);
      setImmediate(() => { if (open) call('serialRx', bytes); });
    }
  };
  const stop = () => { open = false; };
  return {
    lose: () => { stop(); call('serialClosed'); },
    connect: (to: Call): Link => {
      call = to;
      return {
        stop,
        ask: async (m) => {
          if (m.op === 'request') port = await amp.navigator.serial.requestPort({});
          if (m.op === 'open') {
            await port.open({ baudRate: 115200 });
            writer = port.writable.getWriter();
            reader = port.readable.getReader();
            open = true;
            void receive(reader);
          }
          if (m.op === 'write') {
            if (!open) throw new Error('NetworkError: gone');
            await writer.write(new Uint8Array(Buffer.from(m.data, 'base64')));
          }
          if (m.op === 'close') {
            stop();
            await reader.cancel();
            reader.releaseLock();
            writer.releaseLock();
            await port.close();
          }
          return true;
        },
      };
    },
  };
}

test('native script: the FX100 gets a whole tone through the app\'s streams, and a link that goes away says so', { timeout: 60_000 }, async () => {
  const amp = simulator('fx100.js', { real: true });
  const link = fx100(amp);
  const { act, views } = start('serial', { device: 'fx100' }, link.connect);
  await act('pickExample', { n: 0 });
  await act('connect');
  assert.equal(views.device.link, 'ready');
  await act('send');
  assert.equal(views.bar.state, 'verified', views.bar.status.text);
  assert.ok(amp.__fx.sets.length > 0);
  assert.deepEqual([...amp.__fx.forbidden], []);
  assert.deepEqual([amp.__fx.bad, amp.__fx.hostCtrErr], [0, 0], 'whole frames, counted right');

  const sent = act('send');
  await sleep(30);
  link.lose();
  await sent;
  await waitFor(() => views.device.link === 'off', 5000);
  assert.notEqual(views.bar.state, 'verified');
});

test('native script: an FX100 that takes 2 s to give its tone gets a send, and the log says how long each read took', { timeout: 60_000 }, async () => {
  // the owner's FX100 on an iPad, 2026-12-24: every send ended in "answered too slowly" before the first write
  const amp = simulator('fx100.js', { real: true, slowRead: 2000, stall: { par: 'Bass', ms: 1700 } });
  const { act, views } = start('serial', { device: 'fx100' }, fx100(amp).connect);
  await act('pickExample', { n: 0 });
  await act('connect');
  await act('send');
  assert.equal(views.bar.state, 'verified', views.bar.status.text);
  assert.equal(amp.__fx.cmds.filter((it: string) => it === 'lib 11').length, 4, 'after connecting, before the send, after the slow answer and at the end');
  amp.__fx.event('Bass', 0.2);
  amp.__fx.event('Bass', 0.2);
  amp.__fx.say(9, 'Mine');
  await sleep(300);
  const report = String(await act('report', { lines: [] }));
  assert.equal(report.match(/From the FX100 itself: editor, type 4, 16 bytes: Amp\.Bass = 0\.200/g)?.length, 1);
  assert.match(report, /From the FX100 itself: editor, type 9, 8 bytes: 01 00 00 00 \(text\)/);
  assert.match(report, /Live tone read in 2\d{3} ms \(first bytes after 2\d{3} ms, \d{3,} bytes\)/);
  assert.equal(report.match(/Edited since it was chosen: 00 00 00 00/g)?.length, 3, 'after connecting, before the writes and after them');
  assert.match(report, /Amp\.\w+ = 0\.\d+: ok \(\d+ ms\)/);
});

test('native script: when the FX100 does not connect, the app says what to do on an iPhone or iPad', { timeout: 60_000 }, async () => {
  for (const [refused, message] of [['request', 'NotFoundError: No FX100 found.'], ['open', 'NetworkError: Close AMPLIFi Remote.']] as const) {
    const { act, views } = start('serial', { device: 'fx100' }, () => ({
      ask: async (m) => { if (m.op === refused) throw new Error(message); return true; },
    }));
    await act('connect');
    assert.equal(views.device.link, 'off');
    assert.equal(views.device.status.text, message.replace(/^\w+: /, ''));
  }
  // the link opens, but no byte comes back
  const { act, views } = start('serial', { device: 'fx100' }, () => ({ ask: async () => true }));
  await act('connect');
  assert.match(views.device.status.text, /does not answer/);
  assert.doesNotMatch(views.device.status.text, /Chrome|browser|computer|list/);
});

test('native script: the Kemper gets a tone through the app\'s MIDI, and a refused message ends the send', { timeout: 60_000 }, async () => {
  const amp = simulator('kemper.js');
  const access = await amp.navigator.requestMIDIAccess();
  let left = Infinity;
  const ports = () => {
    const list = (of: Map<string, any>) => [...of.values()].filter((p) => p.state === 'connected').map((p) => ({ id: p.id, name: p.name, manufacturer: '' }));
    return { inputs: list(access.inputs), outputs: list(access.outputs) };
  };
  const { act, views } = start('midi', { device: 'kemper', rigs: [{ perf: 0, slot: 2, name: 'Rig P1-2' }] }, (call) => ({
    ask: async (m) => {
      if (m.op === 'start') {
        access.inputs.forEach((p: any) => {
          p.onmidimessage = (e: { data: Uint8Array }) => { const bytes = base64(e.data); setImmediate(() => call('midiIn', p.id, bytes)); };
        });
        return ports();
      }
      if (m.op === 'send') {
        if (--left < 0) throw new Error('InvalidStateError: CoreMIDI -1');
        access.outputs.get(m.id).send(new Uint8Array(m.data));
      }
      return true;
    },
  }));
  await act('pickExample', { n: 0 });
  await act('connect');
  await act('target', { id: '0:2' });
  await act('send');
  assert.equal(views.bar.state, 'verified', views.bar.status.text);

  left = 10;
  await act('send');
  assert.notEqual(views.bar.state, 'verified');
  assert.ok(views.bar.status.text);
});

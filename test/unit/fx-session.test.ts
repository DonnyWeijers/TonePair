// The FX100 session (src/devices/amplifi/session.ts) against the simulated amp of the browser tests, in Node: what it
// does when the counters wrap, the amp stops confirming, or a stream ends or breaks.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInThisContext } from 'node:vm';
import { AF } from '../../src/devices/amplifi/constants.ts';
import { bspParse, RsmcDecoder, splitBsp } from '../../src/devices/amplifi/frames.ts';
import { Amplifi } from '../../src/devices/amplifi/session.ts';
import { waitFor } from '../../src/lib/dom.ts';

interface Mock { sets: { par: string; v?: number }[]; log: string[]; open: boolean; forbidden: string[]; closeEditor(): void; garble(): void }
const MOCK = readFileSync(new URL('../mocks/fx100.js', import.meta.url), 'utf8');

/** A connected session with a new simulated amp. `frames` collects every RSMC frame with data the session sends. */
async function connected(cfg: Record<string, unknown> = {}) {
  Object.assign(globalThis, { window: globalThis, __fxcfg: { garbage: false, ...cfg } });
  runInThisContext(MOCK);
  const amp = (globalThis as unknown as { __fx: Mock }).__fx;
  const port = await navigator.serial!.requestPort({});
  const frames: { seq: number; p: Uint8Array }[] = [];
  const dec = new RsmcDecoder();
  const writer = port.writable!.getWriter();
  Object.assign(port, { writable: new WritableStream<Uint8Array>({ write(c) { frames.push(...dec.push(c).filter((f) => f.p.length)); return writer.write(c) } }) });
  let status = '';
  let failed = false;
  const fx = new Amplifi({
    log() {}, ui() {}, event() {}, touched() {}, serial: () => navigator.serial, noSerialText: () => '', inApp: false, browserNotes: () => [],
    status: (text, kind) => { status = text; failed = kind === 'err' }, statusIsError: () => failed,
  });
  await fx.connect();
  return { fx, amp, frames, status: () => status, gone: () => waitFor(() => failed && fx.port === null, 15000) };
}

test('FX100 session: the frame counter wraps from 255 to 0 and every change still arrives once', async () => {
  const { fx, amp, frames } = await connected({ startSeq: 250, startRx: 250 });
  for (let i = 0; i <= 10; i++) assert.equal(await fx.setParam('Amp', 'Treble', 'f', i / 10), true);
  assert.deepEqual(amp.sets.map((s) => s.v), [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]);
  const seqs = frames.map((f) => f.seq);
  assert.ok(seqs.includes(255) && seqs.includes(0));
  assert.ok(seqs.every((s, i) => i === 0 || s === ((seqs[i - 1] + 1) & 255)), seqs.join(' '));
  assert.deepEqual(amp.log, []);
  await fx.disconnect();
});

test('FX100 session: an amp that confirms nothing gets no more than the window, then the link is given up', async () => {
  const { fx, amp, frames, status, gone } = await connected();
  const before = frames.length;
  amp.open = false; // it still takes the bytes, but never answers again
  const change = fx.setParam('Amp', 'Bass', 'f', 0.1);
  assert.equal(await gone(), true);
  assert.equal(await change, false);
  assert.match(status(), /bevestigt niets meer/);
  assert.ok(frames.length - before <= AF.WIN - 1, String(frames.length - before));
  assert.equal(fx.ready, false);
});

for (const [what, act] of [['closes', 'closeEditor'], ['breaks', 'garble']] as const) {
  test(`FX100 session: when the editor stream ${what}, the link ends and no change goes out any more`, async () => {
    const { fx, amp, frames, status, gone } = await connected();
    amp[act]();
    await new Promise((r) => setTimeout(r, 100));
    const before = frames.length;
    assert.equal(await fx.setParam('Amp', 'Bass', 'f', 0.1), false);
    assert.equal(await gone(), true);
    assert.match(status(), /sloot de verbinding/);
    assert.deepEqual(amp.sets, []);
    // after the end only the other stream's heartbeat may still have gone out
    const late = frames.slice(before).flatMap((f) => splitBsp(f.p)).filter((b) => bspParse(b)?.aux === AF.ED);
    assert.deepEqual(late, []);
    assert.equal(await fx.setParam('Amp', 'Bass', 'f', 0.1), false);
  });
}

test('FX100 session: a setting or model outside the allowed list never leaves', async () => {
  const { fx, amp } = await connected();
  assert.equal(await fx.setParam('Amp', 'Volume', 'f', 0.5), false);
  await assert.rejects(fx.loadAmp('Chorus'));
  assert.deepEqual([amp.sets, amp.forbidden], [[], []]);
  await fx.disconnect();
});

test('FX100 session: an amp model that may not leave any more is not sent, and the tone stays known', async () => {
  const { fx, amp } = await connected();
  const model = 'Line6SuperClean';
  const cmds = (amp as unknown as { cmds: string[] }).cmds;
  await assert.rejects(fx.loadAmp(model, () => false));
  assert.ok(!cmds.includes('ed 8'));
  assert.ok(fx.tone);
  assert.ok(await fx.loadAmp(model, () => true));
  assert.ok(cmds.includes('ed 8'));
  await fx.disconnect();
});

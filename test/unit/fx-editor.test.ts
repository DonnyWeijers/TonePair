import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEditor, type EditorSession, type Sent } from '../../src/devices/amplifi/editor.ts';
import { EditedSign } from '../../src/devices/amplifi/edited.ts';
import type { Param, Tone } from '../../src/devices/amplifi/records.ts';
import type { SetItem } from '../../src/devices/amplifi/session.ts';
import { sleep, waitFor } from '../../src/lib/time.ts';

const f = (v: number): Param => ({ type: 3, f: v });
const lead = (): Tone => ({
  name: 'Lead',
  blocks: [
    { symbol: 'Amp', flow: 'PlexiLeadBrt', params: { Drive: f(0.1), Bass: f(0.1), Mid: f(0.1), Treble: f(0.1), Presence: f(0.1) } },
    { symbol: 'FX4', flow: 'L6Plate', params: {} },
    { symbol: 'GuitarProc', flow: null, params: { FX4Enable: { type: 1, i: 0 }, FX4Mix: f(0.1) } },
  ],
});
/** What TonePair can set on that tone: five amp knobs, and the reverb's switch and mix. */
const ITEMS = 7;

/** An editor with a fake FX100 that holds `amp`, and what it wrote and told the page. */
function setup() {
  const amp = { tone: lead(), edited: false };
  const writes: string[] = [];
  const log: string[] = [];
  const reports: Sent[] = [];
  const page = {
    live: false,
    values: { gain: 5, bass: 5, mid: 5, treble: 5, presence: 5, dly_mix: 3, rev_mix: 2 } as Record<string, number>,
    target: undefined as string | undefined,
  };
  /** To bend one step: before a write leaves, and the answer to it. */
  const loads: string[] = [];
  const bend = { load: async (): Promise<void> => {}, state: async (): Promise<string | null> => (amp.edited ? 'yes' : 'no'), write: async (_n: number): Promise<boolean> => true, read: async (): Promise<void> => {} };
  const apply = (block: string, param: string, v: number | boolean) => {
    writes.push(`${block}.${param}=${v}`);
    amp.edited = true;
    const params = amp.tone.blocks.find((b) => b.symbol === block)!.params;
    params[param] = typeof v === 'boolean' ? { type: 1, i: Number(v) } : f(v);
  };
  const snapshot = async () => {
    await bend.read();
    return structuredClone(amp.tone);
  };
  const fx = {
    ready: true,
    tone: lead() as Tone | null,
    changing: false,
    liveCheck: (_it: SetItem): boolean => false,
    liveDone: (_it: SetItem, _sent: boolean, _ok: boolean): void => {},
    snapshot,
    readLive: async () => (fx.tone = await snapshot()),
    loadAmp: async (model: string, ready?: () => boolean) => {
      await bend.load();
      if (ready && !ready()) throw new Error('not sent');
      loads.push(model);
      amp.tone.blocks[0].flow = model;
      return (fx.tone = await snapshot());
    },
    setParam: async (block: string, param: string, _kind: 'b' | 'f', v: number | boolean, ready?: () => boolean) => {
      if (ready && !ready()) return false;
      const ok = await bend.write(writes.length + 1);
      apply(block, param, v);
      return ok;
    },
    queue: (it: SetItem) => { if (fx.liveCheck(it)) { apply(it.block, it.param, it.v); fx.liveDone(it, true, true); } },
    cancelLive: () => {},
    edited: new EditedSign(),
    askState: async () => {
      const answer = await bend.state();
      if (answer !== null) fx.edited.saw(answer);
      return answer;
    },
  };
  const editor = createEditor(fx as unknown as EditorSession, {
    values: () => page.values,
    enabled: () => ({ amp: true, eq: true, dly: true, rev: true }),
    ampTarget: () => page.target,
    live: () => page.live,
    stopLive: () => { page.live = false; },
    status: (text, kind) => { if (kind) log.push(`${kind}: ${text}`); },
    interrupted: (message, whole) => { page.live = false; log.push((whole ? 'whole: ' : 'interrupted: ') + message); },
    changed: () => {},
    tellChange: (what) => log.push('changed: ' + what),
    otherTone: () => log.push('live tone: ' + fx.tone?.name),
    clearReport: () => editor?.stopMonitor(), // as the report on the page does
    sendStarted: () => log.push('started'),
    sendReport: (sent) => { reports.push(sent); },
    sendStopped: (written, total) => log.push(`stopped ${written}/${total}`),
    sendReset: () => log.push('reset'),
  });
  return { amp, writes, loads, log, reports, page, bend, fx, editor };
}

test('send: every setting goes out, is read back and reported', async () => {
  const s = setup();
  const sent = s.editor.send();
  assert.equal(s.editor.sending(), true, 'busy from the call on');
  await sent;
  s.editor.stopMonitor();
  assert.equal(s.editor.sending(), false);
  assert.equal(s.writes.length, ITEMS);
  assert.deepEqual([s.reports.length, s.reports[0].plan.length, s.reports[0].wrong], [1, ITEMS, []]);
  assert.equal(s.reports[0].skip.length, 1, 'no delay in this tone');
});

test('send: nothing starts without a connection or during another change', async () => {
  const s = setup();
  s.fx.changing = true;
  await s.editor.send();
  s.fx.changing = false;
  s.fx.ready = false;
  await s.editor.send();
  assert.equal(s.writes.length, 0);
  assert.equal(s.log.filter((l) => l.startsWith('err')).length, 2);
  assert.ok(!s.log.includes('started'));
});

test('send: another tone chosen halfway stops it, and that tone never gets the old values', async () => {
  const s = setup();
  s.bend.write = async (n) => {
    if (n === 3) await sleep(1600); // slow enough that the next write needs a new check
    if (n === 3) s.amp.tone.name = 'Other';
    return true;
  };
  await s.editor.send();
  assert.equal(s.writes.length, 3);
  assert.ok(s.log.includes(`stopped 3/${ITEMS}`), s.log.join('\n'));
  assert.equal(s.reports.length, 0);
  s.bend.write = async () => true;
  assert.equal(s.editor.canSendOld(), true);
  await s.editor.sendOld();
  assert.equal(s.writes.length, 3, 'nothing written to the other tone');
});

test('send: an FX100 that needs more than 1.5 s for a read gets the tone, and is read again when a write waited', async () => {
  const s = setup();
  let reads = 0;
  s.bend.read = async () => { reads++; await sleep(1700); };
  s.bend.write = async (n) => { if (n === 3) await sleep(1600); return true; };
  await s.editor.send();
  s.editor.stopMonitor();
  assert.deepEqual([s.writes.length, s.reports.length, s.reports[0]?.wrong], [ITEMS, 1, []], s.log.join('\n'));
  assert.equal(reads, 3, 'before the send, after the slow write and at the end');
});

test('send: another tone chosen during a slow read of the check stops it', async () => {
  const s = setup();
  let reads = 0;
  s.bend.read = async () => { await sleep(1700); if (++reads === 2) s.amp.tone.name = 'Other'; };
  s.bend.write = async (n) => { if (n === 3) await sleep(1600); return true; };
  await s.editor.send();
  assert.equal(s.writes.length, 3);
  assert.equal(s.reports.length, 0);
});

test('send: a tone that changes behind a slow read is found by the read-back, never reported as sent', async () => {
  const s = setup();
  s.bend.write = async (n) => { if (n === 1) s.amp.tone.name = 'Other'; return true; };
  await s.editor.send();
  assert.equal(s.reports.length, 0);
  assert.ok(s.log.includes(`stopped ${ITEMS}/${ITEMS}`), s.log.join('\n'));
});

test('send: a read of more than 5 s confirms nothing, so nothing is written', async () => {
  const s = setup();
  s.bend.read = () => sleep(5200);
  await s.editor.send();
  assert.equal(s.writes.length, 0);
  assert.ok(s.log.includes(`stopped 0/${ITEMS}`), s.log.join('\n'));
});

test('send: with the tone the player agreed to, another live tone stops it before the first write', async () => {
  const s = setup();
  const agreed = s.editor.targetKey();
  await s.editor.send(agreed);
  s.editor.stopMonitor();
  assert.equal(s.writes.length, ITEMS);
  s.amp.tone.name = 'Other';
  await s.editor.send(agreed);
  assert.equal(s.writes.length, ITEMS);
  assert.ok(s.log.includes('stopped 0/0'), s.log.join('\n'));
});

test('send: after a stop the old values go back, also after a second try that stops', async () => {
  const s = setup();
  s.bend.write = async (n) => {
    if (n === 3 || n === 5) s.editor.stopSend();
    return true;
  };
  await s.editor.send();
  assert.equal(s.writes.length, 3);
  await s.editor.send(); // reads a half new tone: not the old one
  assert.equal(s.writes.length, 5);
  s.bend.write = async () => true;
  await s.editor.sendOld();
  assert.deepEqual(s.amp.tone, lead());
  assert.ok(s.log.includes('reset'));
  assert.equal(s.editor.canSendOld(), false);
});

test('send: a new amp model is loaded first, and then there is no old tone to go back to', async () => {
  const s = setup();
  s.page.target = 'Line6SuperClean';
  s.bend.write = async (n) => {
    if (n === 2) s.editor.stopSend();
    return true;
  };
  await s.editor.send();
  assert.equal(s.amp.tone.blocks[0].flow, 'Line6SuperClean');
  assert.ok(s.log.includes(`stopped 3/${ITEMS + 1}`), s.log.join('\n'));
  assert.equal(s.editor.canSendOld(), false);
});

test('send: another tone chosen around the switch of the amp model gets none of the settings', async () => {
  const s = setup();
  s.page.target = 'Line6SuperClean';
  s.bend.load = async () => { s.amp.tone.name = 'Other'; };
  await s.editor.send();
  assert.deepEqual([s.writes, s.reports.length], [[], 0]);
  assert.ok(s.log.includes(`stopped 1/${ITEMS + 1}`), s.log.join('\n'));
});

test('send: the amp model is only switched right after a read, also behind a slow one', async () => {
  const s = setup();
  s.page.target = 'Line6SuperClean';
  let reads = 0;
  s.bend.read = async () => { if (++reads === 1) await sleep(5200); else s.amp.tone.name = 'Other'; };
  await s.editor.send(); // the first read took too long to count, and the next finds another tone
  assert.deepEqual([s.loads, s.writes, reads], [[], [], 2]);
  const late = setup();
  late.page.target = 'Line6SuperClean';
  late.bend.load = () => sleep(1600); // it waited in the session
  await late.editor.send();
  assert.deepEqual([late.loads, late.writes], [[], []]);
  assert.ok(late.log.includes(`stopped 0/${ITEMS + 1}`), late.log.join('\n'));
});

test('send: the old tone goes back on an FX100 with slow reads too', async () => {
  const s = setup();
  s.bend.read = () => sleep(1700);
  s.bend.write = async (n) => { if (n === 3) s.editor.stopSend(); return true; };
  await s.editor.send();
  s.bend.write = async () => true;
  await s.editor.sendOld();
  assert.deepEqual(s.amp.tone, lead());
});

test('live: a knob goes out only after the tone was read again', async () => {
  const s = setup();
  s.page.live = true;
  s.page.values.bass = 7;
  s.editor.knob('bass');
  assert.equal(s.writes.length, 0);
  assert.ok(await waitFor(() => s.writes.length === 1, 500));
  assert.deepEqual(s.writes, ['Amp.Bass=0.7']);
  s.editor.event('Amp', 'Bass', 0.7); // its echo
  assert.equal(s.page.live, true);
  s.editor.event('Amp', 'Bass', 0.2); // turned on the FX100
  assert.equal(s.page.live, false);
});

test('live: another tone on the FX100 stops it before anything is written', async () => {
  const s = setup();
  s.page.live = true;
  s.amp.tone.name = 'Other';
  s.editor.knob('bass');
  assert.ok(await waitFor(() => !s.page.live, 500));
  assert.equal(s.writes.length, 0);
  assert.deepEqual(s.log.slice(-2), ['changed: target', 'live tone: Other']);
  assert.equal(s.editor.liveSwitched(true), false, 'the tone must be read first');
  await s.editor.reread();
  assert.equal(s.editor.liveSwitched(true), true);
});

test('live: switched off while the tone is read, nothing goes out', async () => {
  const s = setup();
  s.page.live = true;
  s.bend.read = async () => {
    s.page.live = false;
    s.editor.liveSwitched(false);
  };
  s.editor.knob('bass');
  await waitFor(() => !s.editor.livePending(), 500);
  assert.equal(s.writes.length, 0);
});

test('live: a failed read, and an idle check that finds another tone, stop it', async () => {
  const s = setup();
  s.page.live = true;
  s.bend.read = async () => { throw new Error('gone'); };
  s.editor.knob('bass');
  assert.ok(await waitFor(() => !s.page.live, 500));
  s.bend.read = async () => {};
  await s.editor.reread();
  s.page.live = true;
  s.amp.tone.name = 'Other';
  s.editor.guardTick();
  assert.ok(await waitFor(() => !s.page.live, 500));
  assert.equal(s.writes.length, 0);
});

/** A send on an FX100 with reads of 1.6 s that was chosen fresh, with live editing on after it. By default a tone before
 *  it was sent to as well, so the FX100 has shown what choosing another one does. */
async function slowLive(before: (s: ReturnType<typeof setup>) => void = (s) => { s.fx.edited.learn('no', 'yes', 'yes', 'Tone before'); }) {
  const s = setup();
  s.bend.read = () => sleep(1600);
  await s.fx.askState(); // at connecting
  before(s);
  await s.editor.send();
  s.editor.stopMonitor();
  assert.equal(s.reports.length, 1, s.log.join('\n'));
  s.page.live = true;
  s.writes.length = 0;
  return s;
}
const turn = (s: ReturnType<typeof setup>, v: number) => { s.page.values.bass = v; s.editor.knob('bass'); };

test('live with slow reads: goes on after a send, without a read for each change', async () => {
  const s = await slowLive();
  let reads = 0;
  s.bend.read = async () => { reads++; await sleep(1600); };
  turn(s, 7);
  assert.ok(await waitFor(() => s.writes.length === 1, 500));
  await sleep(1700);
  turn(s, 8);
  assert.ok(await waitFor(() => s.writes.length === 2, 500));
  assert.deepEqual([s.writes, reads, s.page.live], [['Amp.Bass=0.7', 'Amp.Bass=0.8'], 0, true]);
});

test('live with slow reads: another tone, or a tone saved on the FX100, gets nothing', async () => {
  for (const name of ['Other', 'Lead']) {
    const s = await slowLive();
    s.amp.edited = false;
    s.amp.tone.name = name;
    turn(s, 7);
    assert.ok(await waitFor(() => !s.page.live, 4000));
    assert.deepEqual(s.writes, []);
  }
});

test('live with slow reads: a tone chosen while the FX100 answers is seen, also when it was edited there', async () => {
  const s = await slowLive();
  s.editor.event('Amp', 'Volume', 0.3); // not a setting of TonePair: the tone has to be read again
  s.bend.read = async () => { await sleep(1600); };
  s.amp.tone.name = 'Other';
  turn(s, 7);
  assert.ok(await waitFor(() => !s.page.live, 4000));
  assert.deepEqual(s.writes, []);
});

test('live with slow reads: off when the answer says nothing certain', async () => {
  const cases: [string, (s: ReturnType<typeof setup>) => void][] = [
    ['always the same answer', (s) => { s.bend.state = async () => 'no'; }],
    ['no answer', (s) => { s.bend.state = async () => null; }],
    ['another answer each time', (s) => { let n = 0; s.bend.state = async () => String(n++); }],
    ['no answer different from edited yet', (s) => { s.fx.edited.reset(); s.amp.edited = true; }],
    ['nothing changed by the send', (s) => { for (const [k, p] of Object.entries({ Drive: 0.5, Bass: 0.5, Mid: 0.5, Treble: 0.5, Presence: 0.5 })) s.amp.tone.blocks[0].params[k] = f(p); Object.assign(s.amp.tone.blocks[2].params, { FX4Enable: { type: 1, i: 1 }, FX4Mix: f(0.2) }); }],
  ];
  await Promise.all(cases.map(async ([what, before]) => {
    const s = await slowLive(before);
    turn(s, 7);
    assert.ok(await waitFor(() => !s.page.live, 4000), what);
    assert.deepEqual(s.writes, [], what);
    assert.match(s.log.join('\n'), /whole: /, what);
  }));
});

test('live with slow reads: a late word, or a read of more than 5 s, confirms nothing', async () => {
  const s = await slowLive();
  s.bend.state = async () => { await sleep(1600); return 'yes'; };
  turn(s, 7);
  assert.ok(await waitFor(() => !s.page.live, 6000));
  assert.deepEqual(s.writes, []);
  const long = await slowLive();
  long.editor.event('Amp', 'Volume', 0.3);
  long.bend.read = () => sleep(5200);
  turn(long, 7);
  assert.ok(await waitFor(() => !long.page.live, 7000));
  assert.deepEqual(long.writes, []);
});

test('live with slow reads: every change asks the FX100 first, a setting behind a slow reply too, and nothing goes out twice', async () => {
  const s = await slowLive();
  let asked = 0;
  s.bend.state = async () => { asked++; return s.amp.edited ? 'yes' : 'no'; };
  turn(s, 7);
  assert.ok(await waitFor(() => s.writes.length === 1, 500));
  turn(s, 8);
  assert.ok(await waitFor(() => s.writes.length === 2, 500));
  assert.equal(asked, 2);
  s.writes.length = 0;
  let line = Promise.resolve();
  s.fx.queue = (it) => { // one at a time, with a slow reply to each
    line = line.then(async () => {
      if (!s.fx.liveCheck(it)) return;
      s.writes.push(`${it.block}.${it.param}=${it.v}`);
      await sleep(700);
      s.fx.liveDone(it, true, true);
    });
  };
  s.page.values.rev_mix = 7;
  s.editor.knob('rev_mix'); // two settings
  await sleep(2500);
  assert.equal(new Set(s.writes).size, s.writes.length, s.writes.join());
  assert.equal(s.writes.length, 2);
  assert.ok(asked >= 4);
});

test('live with slow reads: a tone chosen and edited on the FX100 is seen, whenever its message comes', async () => {
  const other = (s: ReturnType<typeof setup>, event: () => void) => { s.amp.tone.name = 'Other'; s.amp.edited = true; event(); };
  const cases: [string, (s: ReturnType<typeof setup>) => Promise<void> | void][] = [
    ['during the read', async (s) => {
      s.editor.touched();
      s.bend.read = async () => { await sleep(1600); };
      const read = s.fx.snapshot;
      let first = true;
      s.fx.snapshot = async () => { // the answer holds the tone from when it was asked
        const was = structuredClone(s.amp.tone);
        await read();
        if (!first) return structuredClone(s.amp.tone);
        first = false;
        return was;
      };
      turn(s, 7);
      await sleep(800);
      other(s, () => s.editor.event('Amp', 'Volume', 0.3));
    }],
    ['while live editing was off', (s) => {
      s.page.live = false;
      other(s, () => s.editor.event('Amp', 'Volume', 0.3));
      s.page.live = true;
      turn(s, 7);
    }],
    ['during the word', (s) => {
      s.bend.state = async () => { await sleep(100); return 'yes'; };
      turn(s, 7);
      setTimeout(() => other(s, () => s.editor.event('Amp', 'Volume', 0.3)), 50);
    }],
    ['with a value TonePair expects', async (s) => {
      await sleep(3100); // no echo of the send any more
      const v = s.amp.tone.blocks[0].params.Mid.f as number;
      other(s, () => s.editor.event('Amp', 'Mid', v));
      turn(s, 7);
    }],
    ['as a message TonePair does not know', (s) => { other(s, () => s.editor.touched()); turn(s, 7); }],
  ];
  await Promise.all(cases.map(async ([what, act]) => {
    const s = await slowLive();
    await act(s);
    assert.ok(await waitFor(() => !s.page.live, 9000), what);
    assert.deepEqual(s.writes, [], what);
  }));
});

test('live with reads of 1.3 s: each check reads the tone, as before', async () => {
  const s = setup();
  s.bend.read = () => sleep(1300);
  await s.fx.askState();
  await s.editor.send();
  s.editor.stopMonitor();
  s.page.live = true;
  s.writes.length = 0;
  s.amp.tone.name = 'Other';
  await sleep(1600);
  turn(s, 7);
  assert.ok(await waitFor(() => !s.page.live, 3000));
  assert.deepEqual(s.writes, []);
});

test('live with slow reads: a tone already edited at connecting works after another one was chosen and sent to', async () => {
  const s = await slowLive((s) => { s.fx.edited.reset(); s.amp.edited = true; });
  turn(s, 7);
  assert.ok(await waitFor(() => !s.page.live, 4000));
  assert.match(s.log.join('\n'), /Kies een andere toon|Choose another tone/);
  s.amp.edited = false;
  s.amp.tone.name = 'Other';
  s.amp.tone.blocks[0].params.Bass = f(0.1);
  await s.editor.send();
  s.editor.stopMonitor();
  s.page.live = true;
  s.writes.length = 0;
  turn(s, 8);
  assert.ok(await waitFor(() => s.writes.length === 1, 500));
});

test('live with slow reads: a pedal that keeps moving on the FX100 does not switch it off while no knob is turned', async () => {
  const s = await slowLive();
  const pedal = setInterval(() => s.editor.event('Amp', 'Volume', Math.random()), 200);
  s.fx.edited.saw('no');
  await sleep(5200);
  s.editor.guardTick();
  await sleep(5200);
  s.editor.guardTick();
  await sleep(1800);
  assert.equal(s.page.live, true, s.log.join('\n'));
  clearInterval(pedal);
  turn(s, 7);
  assert.ok(await waitFor(() => s.writes.length === 1, 3000));
});

test('live with slow reads: off until this FX100 showed that another tone changes its answer', async () => {
  const s = await slowLive(() => {}); // two answers seen, but none for another tone
  turn(s, 7);
  assert.ok(await waitFor(() => !s.page.live, 4000));
  assert.deepEqual(s.writes, []);
  assert.equal(s.fx.edited.known, false);
});

test('the word of a slow FX100: known only after two sends where it went from something else to the same answer', () => {
  type Send = [string | null, string | null, string | null, string];
  const known = (...sends: Send[]) => {
    const e = new EditedSign();
    for (const [before, first, second, tone] of sends) {
      for (const x of [before, first, second]) if (x !== null) e.saw(x);
      e.learn(before, first, second, tone);
    }
    return e.known;
  };
  assert.equal(known(['0', '1', '1', 'A'], ['0', '1', '1', 'B']), true);
  assert.equal(known(['1', '1', '1', 'A'], ['0', '1', '1', 'B']), true, 'edited at connecting');
  assert.equal(known(['0', '1', '1', 'A']), false, 'one tone');
  assert.equal(known(['0', '1', '1', 'A'], ['0', '1', '1', 'A']), false, 'the same tone again');
  assert.equal(known(['0', '1', '1', 'A'], ['1', '1', '1', 'B']), false, 'stays edited');
  assert.equal(known(['0', '0', '0', 'A'], ['1', '1', '1', 'B'], ['0', '0', '0', 'C']), false, 'only edits on the amp count');
  assert.equal(known(['0', '1', '1', 'A'], [null, '1', '1', 'B']), false, 'no answer');
  assert.equal(known(['0', '1', '1', 'A'], ['2', '1', '1', 'B']), false, 'a third answer');
  assert.equal(known(['0', '1', '1', 'A'], ['0', '1', '0', 'B'], ['0', '1', '1', 'C']), false, 'changes without a reason');
});

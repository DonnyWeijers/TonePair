// Simulated Kemper Profiler Stage behind a fake navigator.requestMIDIAccess. It answers rig name ($43) and single-parameter ($41) requests
// and switches rigs on CC47 (performance) + CC50-54 (slot); K.names gives rigs a name by "perf:slot". Everything sent is recorded in window.__kemper.sent.
// A rig change on the Stage itself without any message: set window.__kemper.rig.
// Rig-name replies: K.nameDelay (ms), K.silent (no reply), K.otherName (the second input answers with this name).
// K.nameBy: 'slot' or 'perf', a Stage that answers the slot or performance name question ($47) instead of the rig name.
// K.nameBy = 'none': no name; text of another address comes in instead, as a real Stage sends by itself.
// K.product: the only product type this model answers and takes in SysEx (0: an older Profiler). Without it: every type.
// K.channel: the MIDI Global Channel (1 to 16). On another one than 1 a real Kemper changes rig but takes no SysEx.
// K.mute: the Stage sends nothing back at all.
// K.say(bytes): a message from the Stage. K.failSend: the output refuses every message. K.asked/K.answered: times.
// K.trace: what the Stage saw and said, for the stress test (Date.now() times): rig-name replies on in1 (asked and
// answered), parameter writes with the rig they landed on, rig selections, refused messages, unplug/plug, and rig
// changes on the Stage itself (K.foot).
(() => {
  const K = (window.__kemper = { sent: [], rig: 'Clean Rig', perf: 0, asked: [], answered: [], trace: [] });
  const log = (e) => K.trace.push({ t: Date.now(), ...e });
  const port = (id, type) => ({ id, type, name: 'Kemper Profiler Stage MIDI', state: 'connected', connection: 'open', async open() {} });
  const input = port('in1', 'input');
  input.onmidimessage = null;
  const reply = (bytes, ms = 5, after) =>
    setTimeout(() => {
      if (input.state !== 'connected' || K.mute) return; // an unplugged or muted Stage says nothing
      after?.();
      input.onmidimessage && input.onmidimessage({ data: new Uint8Array(bytes) });
    }, ms);
  const cc = () => 0xb0 | ((K.channel || 1) - 1);
  K.say = (bytes) => reply(bytes);
  const output = port('out1', 'output');
  // Track NRPN and SysEx separately from the app. Faults affect just Amp.Gain.
  const values = new Map();
  let page, number, high, gainWrites = 0;
  let typeWrites = 0;
  function set(pg, num, value) {
    if (num === 0 && pg === 51 && K.mode === 'type') {
      // the first type write fails, and a new type loads the defaults of its effect
      if (++typeWrites === 1) value = 1;
      for (const n of [3, 18, 19]) values.set(pg * 128 + n, 5);
    }
    if (pg === 10 && num === 4) {
      gainWrites++;
      if ((K.mode === 'retry' && gainWrites === 1) || K.mode === 'wrong' || K.mode === 'rig') value = 42;
    }
    values.set(pg * 128 + num, value);
  }
  const frame = (pg, num, value) => [240, 0, 32, 51, K.product ?? 2, 1, 1, 0, pg, num, value >> 7, value & 127, 247];
  K.turn = () => reply(frame(10, 4, 17));
  // A footswitch on the Stage: another rig, reported over MIDI (UI to MIDI on) or not at all.
  K.foot = (slot, reported) => {
    K.rig = `Rig P${K.perf + 1}-${slot}`;
    K.active = `${K.perf}:${slot}`;
    log({ k: 'foot', rig: K.rig, reported });
    if (reported) { reply([cc(), 47, K.perf], 5, () => log({ k: 'reported' })); reply([cc(), 49 + slot, 1]) }
  };
  // The USB cable is pulled and put back: both ports go, nothing arrives and the output refuses every message.
  const plugged = (state) => {
    input.state = output.state = state;
    log({ k: state === 'connected' ? 'plug' : 'unplug' });
    access.onstatechange?.({ port: input });
    access.onstatechange?.({ port: output });
  };
  K.unplug = () => plugged('disconnected');
  // As in Chrome: a port that goes away is not in the list any more. K.second() adds another output next to the Stage.
  K.second = () => { const o = port('out2', 'output'); o.name = 'Audio interface'; o.send = (d) => (K.sentOther ||= []).push([...d]); access.outputs.set('out2', o); access.onstatechange?.({ port: o }) };
  K.away = () => { input.state = output.state = 'disconnected'; access.inputs.delete('in1'); access.outputs.delete('out1'); access.onstatechange?.({ port: output }) };
  K.return = () => { input.state = output.state = 'connected'; access.inputs.set('in1', input); access.outputs.set('out1', output); access.onstatechange?.({ port: output }) };
  K.plug = () => plugged('connected');
  const other = port('in2', 'input');
  other.name = 'Other MIDI device';
  output.send = (d) => {
    if (K.failSend || output.state !== 'connected') { log({ k: 'refused' }); throw new DOMException('MIDI-uitgang weigert', 'InvalidStateError') }
    K.sent.push([...d]);
    if ((d[0] & 0xf0) === 0xb0) {
      if (d[1] === 99) page = d[2];
      if (d[1] === 98) number = d[2];
      if (d[1] === 6) high = d[2];
      if (d[1] === 38) { set(page, number, high * 128 + d[2]); log({ k: 'write', rig: K.rig, pg: page, num: number, v: high * 128 + d[2] }) }
    }
    if (d[0] === 240 && K.channel > 1) return;
    if (d[0] === 240 && K.product !== undefined && d[4] !== K.product) return;
    if (d[0] === 240 && d[6] === 1) { set(d[8], d[9], d[10] * 128 + d[11]); log({ k: 'write', rig: K.rig, pg: d[8], num: d[9], v: d[10] * 128 + d[11] }) }
    if (d[0] === 240 && d[6] === 65 && d.length === 11) {
      const [pg, num] = d.slice(8, 10);
      if (pg === 10 && num === 4) {
        if (K.mode === 'rig') K.rig = 'Different rig';
        if (K.mode === 'disconnect') input.state = 'disconnected';
        if (K.mode === 'timeout') {
          other.onmidimessage?.({ data: new Uint8Array(frame(pg, num, 42)) });
          reply(frame(99, num, 42));
          return;
        }
      }
      const value = values.get(pg * 128 + num);
      if (value !== undefined) reply(frame(pg, num, value));
    }

    if (K.nameBy === 'none' && d[0] === 0xf0 && d[6] === 0x43) reply([0xf0, 0, 0x20, 0x33, 0, 0, 3, 0, 0, 0, 0x30, 0, 0xf7]);
    const nameAsked = { slot: [0x47, 0, 0, 0, 0, 0, 1], perf: [0x47, 0, 0, 0, 1, 0, 0] }[K.nameBy] || [0x43, 0, 0, 1];
    if (d[0] === 0xf0 && K.nameBy !== 'none' && nameAsked.every((b, i) => d[6 + i] === b)) {
      const answer = (name) => [0xf0, 0, 0x20, 0x33, d[4], d[5], d[6] & 0x0f, ...d.slice(7, -1), ...[...name].map((c) => c.charCodeAt(0)), 0, 0xf7];
      K.asked.push(performance.now());
      const otherName = K.otherName;
      if (otherName) setTimeout(() => other.onmidimessage?.({ data: new Uint8Array(answer(otherName)) }), 5);
      // the protocol has no request ids; the trace numbers the questions so a test can tell which one an answer is for
      const name = K.rig, asked = Date.now(), id = (K.asks = (K.asks || 0) + 1);
      log({ k: 'ask', id });
      if (!K.silent) reply(answer(name), K.nameDelay || 5, () => { K.answered.push(performance.now()); log({ k: 'reply', name, asked, id }) });
    }
    // K.ignoreSelect: the Stage does not switch. K.echo: UI to MIDI on, with the messages of a real Stage: the
    // preselected performance, 127 when that is dealt with, and then the slot, but only when it was not active already.
    if ((d[0] & 0xf0) === 0xb0 && d[1] === 47 && !K.ignoreSelect) { K.perf = d[2]; if (K.echo) reply([cc(), 47, d[2]]) }
    if ((d[0] & 0xf0) === 0xb0 && d[1] >= 50 && d[1] <= 54) log({ k: 'select' });
    if ((d[0] & 0xf0) === 0xb0 && d[1] >= 50 && d[1] <= 54 && !K.ignoreSelect) {
      K.rig = (K.names || {})[`${K.perf}:${d[1] - 49}`] || `Rig P${K.perf + 1}-${d[1] - 49}`;
      const active = `${K.perf}:${d[1] - 49}`;
      if (K.echo) {
        reply([0xf0, 0, 0x20, 0x33, 0, 0, 1, 0, 0, 47, 0, 127, 0xf7]);
        reply([cc(), 47, 127]);
        if (active !== K.active) { reply([cc(), 47, K.perf]); reply([cc(), d[1], 1]) }
      }
      K.active = active;
    }
    // K.echoSlotOnly: the Stage stays where it is and reports only a slot, without its performance
    if ((d[0] & 0xf0) === 0xb0 && d[1] >= 50 && d[1] <= 54 && K.echoSlotOnly) reply([cc(), d[1], 1]);
  };
  K.other = other;
  const access = { inputs: new Map([['in1', input], ['in2', other]]), outputs: new Map([['out1', output]]), sysexEnabled: true, onstatechange: null };
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => access });
})();

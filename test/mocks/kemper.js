// Simulated Kemper Profiler Stage behind a fake navigator.requestMIDIAccess. It answers rig name ($43) and single-parameter ($41) requests
// and switches rigs on CC47 (performance) + CC50-54 (slot); K.names gives rigs a name by "perf:slot". Everything sent is recorded in window.__kemper.sent.
(() => {
  const K = (window.__kemper = { sent: [], rig: 'Clean Rig', perf: 0 });
  const port = (id, type) => ({ id, type, name: 'Kemper Profiler Stage MIDI', state: 'connected', connection: 'open', async open() {} });
  const input = port('in1', 'input');
  input.onmidimessage = null;
  const reply = (bytes) => setTimeout(() => input.onmidimessage && input.onmidimessage({ data: new Uint8Array(bytes) }), 5);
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
  const frame = (pg, num, value) => [240, 0, 32, 51, 2, 1, 1, 0, pg, num, value >> 7, value & 127, 247];
  K.turn = () => reply(frame(10, 4, 17));
  const other = port('in2', 'input');
  other.name = 'Other MIDI device';
  output.send = (d) => {
    K.sent.push([...d]);
    if ((d[0] & 0xf0) === 0xb0) {
      if (d[1] === 99) page = d[2];
      if (d[1] === 98) number = d[2];
      if (d[1] === 6) high = d[2];
      if (d[1] === 38) set(page, number, high * 128 + d[2]);
    }
    if (d[0] === 240 && d[6] === 1) set(d[8], d[9], d[10] * 128 + d[11]);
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

    if (d[0] === 0xf0 && d[6] === 0x43) reply([0xf0, 0, 0x20, 0x33, d[4], d[5], 0x03, ...d.slice(7, -1), ...[...K.rig].map((c) => c.charCodeAt(0)), 0, 0xf7]);
    if ((d[0] & 0xf0) === 0xb0 && d[1] === 47) K.perf = d[2];
    if ((d[0] & 0xf0) === 0xb0 && d[1] >= 50 && d[1] <= 54) K.rig = (K.names || {})[`${K.perf}:${d[1] - 49}`] || `Rig P${K.perf + 1}-${d[1] - 49}`;
  };
  K.other = other;
  const access = { inputs: new Map([['in1', input], ['in2', other]]), outputs: new Map([['out1', output]]), sysexEnabled: true, onstatechange: null };
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => access });
})();

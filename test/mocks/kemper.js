// Simulated Kemper Profiler Stage behind a fake navigator.requestMIDIAccess. It answers the rig name request ($43)
// and switches rigs on CC47 (performance) + CC50-54 (slot). Everything sent is recorded in window.__kemper.sent.
(() => {
  const K = (window.__kemper = { sent: [], rig: 'Clean Rig', perf: 0 });
  const port = (id, type) => ({ id, type, name: 'Kemper Profiler Stage MIDI', state: 'connected', connection: 'open', async open() {} });
  const input = port('in1', 'input');
  input.onmidimessage = null;
  const reply = (bytes) => setTimeout(() => input.onmidimessage && input.onmidimessage({ data: new Uint8Array(bytes) }), 5);
  const output = port('out1', 'output');
  output.send = (d) => {
    K.sent.push([...d]);
    if (d[0] === 0xf0 && d[6] === 0x43) reply([0xf0, 0, 0x20, 0x33, d[4], d[5], 0x03, ...d.slice(7, -1), ...[...K.rig].map((c) => c.charCodeAt(0)), 0, 0xf7]);
    if ((d[0] & 0xf0) === 0xb0 && d[1] === 47) K.perf = d[2];
    if ((d[0] & 0xf0) === 0xb0 && d[1] >= 50 && d[1] <= 54) K.rig = `Rig P${K.perf + 1}-${d[1] - 49}`;
  };
  const access = { inputs: new Map([['in1', input]]), outputs: new Map([['out1', output]]), sysexEnabled: true, onstatechange: null };
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => access });
})();

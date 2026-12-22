// Simulated MIDI interface with other gear behind it: takes messages and answers nothing. A Kemper is connected too.
(() => {
  const C = (window.__cc = { got: [], kemper: [], asked: [] });
  const port = (id, name, to) => ({ id, name, type: 'output', state: 'connected', connection: 'closed', send: (d) => to.push([...d]) });
  const other = port('o2', 'Other synth', (C.other = []));
  const mine = port('o1', 'USB MIDI Interface', C.got);
  const access = { inputs: new Map(), outputs: new Map([['k1', port('k1', 'Profiler Stage', C.kemper)], ['o1', mine]]), onstatechange: null };
  C.away = () => { mine.state = 'disconnected'; access.outputs.delete('o1'); access.onstatechange?.({ port: mine }); };
  C.second = () => { access.outputs.set('o2', other); access.onstatechange?.({ port: other }); };
  // another interface with the same name
  C.twin = () => { const p = port('o9', 'USB MIDI Interface', C.other); access.outputs.set('o9', p); access.onstatechange?.({ port: p }); };
  C.back = () => { mine.state = 'connected'; access.outputs.set('o1', mine); access.onstatechange?.({ port: mine }); };
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async (o) => { C.asked.push(o ?? null); return access; } });
})();

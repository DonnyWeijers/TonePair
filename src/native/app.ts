// The script the native app runs in JavaScriptCore (ios/Packages/TonePairCore): `TonePair(op, a, b, c)`, texts in and a
// text or nothing out. scripts/build-app.mjs bundles it to dist/core.js.

import { ask, config, fire, native, reply } from './platform.ts';
// CoreMIDI as Web MIDI and the FX100 link as Web Serial: the same shims as the app with the web view.
import '../../ios/TonePairWeb/Resources/midi-shim.js';
import '../../ios/TonePairWeb/Resources/serial-shim.js';
import type { Host } from './context.ts';
import type { Heard, Why } from './check.ts';
import { createCore } from './core.ts';

const core = createCore({
  read: (key) => native('read', key) ?? null,
  write: (key, json) => void native('write', key, json),
  show: (section, json) => void native('show', section, json),
  midi: (options) => navigator.requestMIDIAccess!(options),
  get serial() { return navigator.serial; },
  online: () => native('online') !== '',
  listen: (own) => ask('app', { op: 'listen', own }) as ReturnType<NonNullable<Host['listen']>>,
  stopListening: () => void ask('app', { op: 'stopListening' }).catch(() => {}),
  ...(config.cloud ? {
    cloud: {
      read: () => JSON.parse(native('cloudRead') ?? '{}') as Record<string, string>,
      write: (changes: Record<string, string | null>) => void native('cloudWrite', JSON.stringify(changes)),
      signedIn: () => native('cloudUser') === 'yes',
    },
  } : {}),
  file: async (name, text) => void (await ask('app', { op: 'file', name, text })),
  version: config.version, app: config.app, system: config.system,
}, config.language);

const json = (v: unknown): string => JSON.stringify(v ?? null) ?? 'null';
const page = globalThis as unknown as Record<string, ((...a: unknown[]) => void) | undefined>;

const OPS: Record<string, (a: string, b: string, c: string) => string | undefined | void> = {
  start: () => json(core.start()),
  /** An action: its answer as JSON, or nothing when it comes later as `answer` with this number. */
  act: (name, args, call) => {
    const answer = core.act(name, JSON.parse(args) as Record<string, unknown>);
    if (!(answer instanceof Promise)) return json(answer);
    answer.then((v) => native('answer', call, json(v)), (e: Error) => {
      native('log', `${name}: ${e.message}`);
      native('answer', call, 'null');
    });
    return undefined;
  },
  tick: () => core.tick(),
  /** What the open sound input heard, and what happened to it. */
  frames: (list) => core.context.check.heard(JSON.parse(list) as Heard[]),
  input: (name) => core.context.check.inputChanged(name),
  inputLost: (why, detail) => core.context.check.lost(why as Why, detail),
  fire: (id) => fire(+id),
  reply: (id, ok, text) => reply(+id, ok === 'ok', text),
  midiPorts: (ports) => page.__tmMidiPorts?.(JSON.parse(ports)),
  midiIn: (id, data) => page.__tmMidiIn?.(id, data),
  serialRx: (data) => page.__tmSerialRx?.(data),
  serialClosed: () => page.__tmSerialClosed?.(),
};
(globalThis as Record<string, unknown>).TonePair = (op: string, a = '', b = '', c = '') => OPS[op](a, b, c);

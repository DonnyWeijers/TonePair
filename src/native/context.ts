// What the parts of the native app's core share: the storage, the status lines, the values of the tone and the parts
// themselves. There is no page here: the app (ios/TonePair) draws the views the core gives it (views.ts).

import { noteError } from '../lib/errors.ts';
import type { Settings } from '../tone/data.ts';
import type { Device } from '../devices/device.ts';
import type { Card } from './card.ts';
import type { Check, Why } from './check.ts';
import type { Cloud } from './cloud.ts';
import type { Devices } from './devices.ts';
import type { Find } from './find.ts';
import type { Library } from './library.ts';
import type { Play } from './play.ts';
import type { Send } from './send.ts';
import type { Setlists } from './setlists.ts';

/** What the app gives the core. */
export interface Host {
  /** A stored value as JSON text, or null. */
  read(key: string): string | null;
  /** Stores a value; null removes it. */
  write(key: string, json: string | null): void;
  /** A view that changed, as JSON text. */
  show(section: string, json: string): void;
  /** CoreMIDI as Web MIDI; missing where the app has none. */
  midi?: (options?: MIDIOptions) => Promise<MIDIAccess>;
  /** The FX100 link as Web Serial; missing in the App Store app. */
  serial?: Navigator['serial'];
  /** False when the app knows that there is no connection to the internet. */
  online(): boolean;
  /** Opens the sound input for the tone check: the one whose name fits `own` when there is one. The frames come through
   *  `check.heard()`. Answers with the name of the input, or why it did not open. */
  listen?(own: string): Promise<{ input: string } | { why: Why; detail?: string }>;
  stopListening?(): void;
  /** iCloud's key-value store, texts by key; missing in a build without it. */
  cloud?: {
    read(): Record<string, string>;
    /** Null removes a value. */
    write(changes: Record<string, string | null>): void;
    /** iOS names an account. When it does not, there can still be one. */
    signedIn(): boolean;
  };
  /** Hands a file to the share sheet. */
  file(name: string, text: string): Promise<void>;
  version: string;
  /** The app's version and the system, for a problem report. */
  app: string;
  system: string;
}

export type Kind = '' | 'ok' | 'err';
export interface Status { text: string; kind: Kind }
export type StatusId = 'send' | 'midi' | 'scan' | 'fx' | 'fxRead' | 'cc' | 'ccField' | 'find';

/** Settings of one physical device: the demo keeps its own copy in memory, so it never replaces the real ones. */
const DEVICE_KEYS = new Set(['rigs', 'nameMethod', 'slots', 'ch', 'proto']);

/** The stored values, with the names and shapes the website uses (docs/native-app.md, section 5). */
export function createStore(host: Pick<Host, 'read' | 'write'>) {
  const demo = new Map<string, string>();
  let inDemo = false;
  return {
    get demo() { return inDemo; },
    set demo(on: boolean) {
      inDemo = on;
      demo.clear();
    },
    get<T>(key: string, fallback: T): T {
      try {
        const text = inDemo && DEVICE_KEYS.has(key) ? demo.get(key) ?? null : host.read(key);
        return (JSON.parse(text as string) as T | null) ?? fallback;
      } catch {
        return fallback;
      }
    },
    set(key: string, value: unknown): void {
      const text = JSON.stringify(value);
      if (inDemo && DEVICE_KEYS.has(key)) demo.set(key, text);
      else host.write(key, text);
    },
  };
}
export type Store = ReturnType<typeof createStore>;

/** The one line that says what was done, with its undo. */
export interface Said { id: number; text: string; undo: boolean }

export interface Context {
  host: Host;
  store: Store;
  vals: Settings;
  on: Record<string, boolean>;
  fxType: Record<string, number>;
  /** Blocks whose effect type the player chose: a suggestion never replaces it. */
  fxChosen: Record<string, boolean>;
  /** "Adjust live". */
  live: boolean;
  statuses: Record<StatusId, Status>;
  status(id: StatusId, text: string, kind?: Kind): void;
  said: Said | null;
  say(text: string, undo?: () => void): void;
  undo(): void;
  /** Something changed: the views are worked out again. `lists`: the saved tones, the setlists or their names too. */
  touch(lists?: boolean): void;
  dev(): Device;
  card: Card;
  devices: Devices;
  send: Send;
  find: Find;
  library: Library;
  setlists: Setlists;
  play: Play;
  check: Check;
  cloud: Cloud;
}

const IDS: StatusId[] = ['send', 'midi', 'scan', 'fx', 'fxRead', 'cc', 'ccField', 'find'];

/** The shared part; core.ts adds the parts to it. */
export function createContext(host: Host, touch: Context['touch']): Context {
  let undo: (() => void) | undefined;
  let count = 0;
  const c = {
    host, store: createStore(host), touch,
    vals: {}, on: {}, fxType: {}, fxChosen: {}, live: false,
    statuses: Object.fromEntries(IDS.map((id) => [id, { text: '', kind: '' }])),
    status(id: StatusId, text: string, kind: Kind = '') {
      c.statuses[id] = { text, kind };
      if (kind === 'err' && text) noteError(text);
      touch();
    },
    said: null,
    say(text: string, back?: () => void) {
      undo = back;
      c.said = { id: ++count, text, undo: !!back };
      touch();
    },
    undo() {
      const back = undo;
      undo = undefined;
      c.said = null;
      back?.();
      touch();
    },
    dev: () => c.devices.current(),
  } as unknown as Context;
  return c;
}

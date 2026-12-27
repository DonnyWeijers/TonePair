// What a browser has and JavaScriptCore on its own has not, only as far as the core and the device engines use it. The
// app gives one function, `__native(op, a, b)`; everything else is built here. Imported before anything else (app.ts).

import type { Lang } from '../i18n/index.ts';

/** Asks the app something. Texts in, a text or nothing out. */
export type Native = (op: string, a?: string, b?: string | null) => string | undefined;

const g = globalThis as unknown as Record<string, unknown> & { __native: Native };
export const native: Native = g.__native;

/** From the app, before the script runs. `hears`: it can hear which song is playing; `cloud`: it has iCloud. */
export interface Config { version: string; app: string; system: string; language: Lang; hears: boolean; fx100: boolean; cloud: boolean }
export const config = JSON.parse(native('config') ?? '{}') as Config;

const define = (name: string, value: unknown): void => { if (g[name] === undefined) g[name] = value; };

// ---------- timers ----------

let count = 0;
const timers = new Map<number, { run: () => void; every: number | null }>();
const add = (run: () => void, ms: number, every: boolean): number => {
  timers.set(++count, { run, every: every ? ms : null });
  native('timer', String(count), String(ms));
  return count;
};
const drop = (id: number): void => void timers.delete(id);
define('setTimeout', (run: () => void, ms = 0) => add(run, ms, false));
define('setInterval', (run: () => void, ms = 0) => add(run, ms, true));
define('clearTimeout', drop);
define('clearInterval', drop);

/** The app's clock reached a timer. A cleared one does nothing. */
export function fire(id: number): void {
  const timer = timers.get(id);
  if (!timer) return;
  if (timer.every === null) timers.delete(id);
  else native('timer', String(id), String(timer.every));
  timer.run();
}

// ---------- questions to the app that take time ----------

const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

/** The app's answer comes later through `reply`. */
export const ask = (channel: string, message: unknown): Promise<unknown> => new Promise((resolve, reject) => {
  waiting.set(++count, { resolve, reject });
  native('ask', String(count), JSON.stringify({ channel, message }));
});
export function reply(id: number, ok: boolean, text: string): void {
  const w = waiting.get(id);
  waiting.delete(id);
  if (ok) w?.resolve(JSON.parse(text));
  else w?.reject(new Error(text));
}

// ---------- events ----------

class Event {
  readonly type: string;
  constructor(type: string) { this.type = type; }
}
class EventTarget {
  private on = new Map<string, Set<(e: Event) => void>>();
  addEventListener(type: string, run: (e: Event) => void): void {
    this.on.set(type, (this.on.get(type) ?? new Set()).add(run));
  }
  removeEventListener(type: string, run: (e: Event) => void): void { this.on.get(type)?.delete(run); }
  dispatchEvent(e: Event): boolean {
    for (const run of [...(this.on.get(e.type) ?? [])]) run(e);
    return true;
  }
}
define('Event', Event);
define('EventTarget', EventTarget);
define('DOMException', class extends Error {
  constructor(message = '', name = 'Error') {
    super(message);
    this.name = name;
  }
});

// ---------- bytes and text ----------

define('TextEncoder', class {
  encode(text = ''): Uint8Array {
    const s = unescape(encodeURIComponent(text.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '\ufffd')));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  }
});
define('TextDecoder', class {
  private label: string;
  constructor(label = 'utf-8') { this.label = label; }
  decode(bytes: Uint8Array = new Uint8Array()): string {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x2000) s += String.fromCharCode(...bytes.subarray(i, i + 0x2000));
    if (this.label === 'latin1') return s;
    try {
      return decodeURIComponent(escape(s));
    } catch {
      return s; // not UTF-8
    }
  }
});
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
define('btoa', (s: string): string => {
  let out = '';
  for (let i = 0; i < s.length; i += 3) {
    const n = (s.charCodeAt(i) << 16) | ((s.charCodeAt(i + 1) || 0) << 8) | (s.charCodeAt(i + 2) || 0);
    out += B64[n >> 18] + B64[(n >> 12) & 63] + (i + 1 < s.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < s.length ? B64[n & 63] : '=');
  }
  return out;
});
define('atob', (s: string): string => {
  let out = '';
  let bits = 0;
  let n = 0;
  for (const c of s.replace(/[=\s]/g, '')) {
    const v = B64.indexOf(c);
    if (v < 0) throw new Error('Not base64');
    n = ((n << 6) | v) & 0xffffff;
    bits += 6;
    if (bits >= 8) out += String.fromCharCode((n >> (bits -= 8)) & 255);
  }
  return out;
});
/** Plain values, lists, maps, sets and byte arrays: what the engines copy. */
const copy = (v: unknown): unknown => {
  if (typeof v !== 'object' || v === null) return v;
  if (Array.isArray(v)) return v.map(copy);
  if (v instanceof Map) return new Map([...v].map(([k, x]) => [copy(k), copy(x)]));
  if (v instanceof Set) return new Set([...v].map(copy));
  if (ArrayBuffer.isView(v)) return (v as Uint8Array).slice();
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)]));
};
define('structuredClone', copy);

// ---------- streams: one reader and one writer, which is what the FX100 session uses ----------

define('ReadableStream', class {
  private chunks: unknown[] = [];
  private ended = false;
  private wake: ((r: { value?: unknown; done: boolean }) => void) | undefined;
  private source: { start?(c: unknown): void; cancel?(): void };
  constructor(source: { start?(c: unknown): void; cancel?(): void }) {
    this.source = source;
    source.start?.({
      enqueue: (value: unknown) => {
        if (this.ended) throw new Error('The stream is closed');
        if (this.wake) this.give({ value, done: false });
        else this.chunks.push(value);
      },
      close: () => {
        this.ended = true;
        if (this.wake) this.give({ done: true });
      },
    });
  }
  private give(r: { value?: unknown; done: boolean }): void {
    const { wake } = this;
    this.wake = undefined;
    wake?.(r);
  }
  getReader() {
    return {
      read: () => new Promise((resolve) => {
        if (this.chunks.length) resolve({ value: this.chunks.shift(), done: false });
        else if (this.ended) resolve({ done: true });
        else this.wake = resolve;
      }),
      cancel: async () => {
        this.ended = true;
        this.chunks = [];
        this.give({ done: true });
        this.source.cancel?.();
      },
      releaseLock: () => {},
    };
  }
});
define('WritableStream', class {
  /** Writes go one by one; after a failed one the stream takes nothing more. */
  private last: Promise<unknown> = Promise.resolve();
  private sink: { write(chunk: unknown): unknown };
  constructor(sink: { write(chunk: unknown): unknown }) { this.sink = sink; }
  getWriter() {
    return {
      write: (chunk: unknown) => {
        const next = this.last.then(() => this.sink.write(chunk));
        this.last = next;
        next.catch(() => {});
        return next.then(() => {});
      },
      releaseLock: () => {},
    };
  }
});

// ---------- the browser's own names ----------

const log = (...a: unknown[]): void => void native('log', a.map(String).join(' '));
g.console = { log, info: log, debug: log, warn: log, error: log };
define('performance', { now: () => Date.now() });
define('fetch', async (url: string) => {
  const r = (await ask('app', { op: 'fetch', url })) as { status: number; text: string };
  return { ok: r.status >= 200 && r.status < 300, status: r.status, text: async () => r.text, json: async () => JSON.parse(r.text) as unknown };
});
class Navigator {}
define('Navigator', Navigator);
define('navigator', new Navigator());
g.window = g;
g.TonePairApp = Object.freeze({ platform: 'ios', version: config.version, language: config.language, hears: config.hears });
const handler = (channel: string) => ({ postMessage: (message: unknown) => ask(channel, message) });
g.webkit = { messageHandlers: { tmApp: handler('app'), tmMidi: handler('midi'), ...(config.fx100 ? { tmSerial: handler('serial') } : {}) } };

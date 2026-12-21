// Small DOM and timing helpers shared by every module.

export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
export const $in = (id: string): HTMLInputElement => $<HTMLInputElement>(id);
export const $sel = (id: string): HTMLSelectElement => $<HTMLSelectElement>(id);
export const $btn = (id: string): HTMLButtonElement => $<HTMLButtonElement>(id);

export type StatusKind = '' | 'ok' | 'err';

/** Says a result or an error to a screen reader, once: the status lines on the page are not live regions themselves,
 *  because they also show progress and would repeat every step. Empty first, so the same text can be said again.
 *  An open dialog makes the rest of the page inert, live regions included: then the region moves into it. */
export function announce(text: string, urgent = false): void {
  const el = document.getElementById(urgent ? 'announceErr' : 'announceOk');
  if (!el) return;
  el.textContent = '';
  const home = [...document.querySelectorAll('dialog[open]')].pop() ?? document.body;
  if (el.parentElement !== home) home.append(el);
  if (text) setTimeout(() => { el.textContent = text }, 60);
}

/** Sets a `.status` line: its text and its colour class. A result (ok) or an error is also announced. */
export function setStatus(id: string, text: string, kind: StatusKind = ''): void {
  const el = $(id);
  el.textContent = text;
  el.className = 'status' + (kind ? ' ' + kind : '');
  if (kind && text) announce(text, kind === 'err');
}

/** The demo device is on in this tab (kept for reloads, gone when the tab closes). */
const DEMO = 'tm-demo';
/** Settings of one physical device: the demo keeps its own copy, so it never replaces the real ones. */
const DEVICE_KEYS = new Set(['rigs', 'nameMethod', 'slots', 'ch', 'proto']);

export function demoActive(): boolean {
  try {
    return sessionStorage.getItem(DEMO) === '1';
  } catch {
    return false;
  }
}

/** Turns the demo on or off for this tab; false when the browser keeps no session storage. Off drops its settings. */
export function setDemo(on: boolean): boolean {
  try {
    if (on) sessionStorage.setItem(DEMO, '1');
    else {
      sessionStorage.removeItem(DEMO);
      for (const key of DEVICE_KEYS) sessionStorage.removeItem('demo:' + key);
    }
    return true;
  } catch {
    return false;
  }
}

/** Whether this page started in the demo. Storage follows that until the page is gone: switching the demo off
 *  reloads, and a scan that ends before the reload must not write the simulated rigs into the real settings. */
const demoPage = demoActive();

const place = (key: string): [Storage, string] =>
  DEVICE_KEYS.has(key) && demoPage ? [sessionStorage, 'demo:' + key] : [localStorage, key];

/** localStorage with JSON values; never throws (private mode, full storage). Device settings of the demo stay in the tab. */
export const store = {
  get<T>(key: string, fallback: T): T {
    try {
      const [area, name] = place(key);
      return (JSON.parse(area.getItem(name) as string) as T | null) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown): void {
    try {
      const [area, name] = place(key);
      area.setItem(name, JSON.stringify(value));
    } catch {
      /* storage unavailable: the setting is simply not remembered */
    }
  },
};

export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Polls `fn` every 20 ms; false when it is still false after `ms`. */
export async function waitFor(fn: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) return false;
    await sleep(20);
  }
  return true;
}

const ENTITY: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escapes a name from a device, the network or the user for use in HTML text or in a quoted attribute. */
export const esc = (text: string): string => String(text).replace(/[&<>"']/g, (c) => ENTITY[c]);

/** Asks the top bar to refresh its lamps (state that is not visible as a class or `hidden` change). */
export const notifyTop = (): void => {
  document.dispatchEvent(new Event('tonematch:top'));
};

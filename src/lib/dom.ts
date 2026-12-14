// Small DOM and timing helpers shared by every module.

export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
export const $in = (id: string): HTMLInputElement => $<HTMLInputElement>(id);
export const $sel = (id: string): HTMLSelectElement => $<HTMLSelectElement>(id);
export const $btn = (id: string): HTMLButtonElement => $<HTMLButtonElement>(id);

export type StatusKind = '' | 'ok' | 'err';

/** Sets a `.status` line: its text and its colour class. */
export function setStatus(id: string, text: string, kind: StatusKind = ''): void {
  const el = $(id);
  el.textContent = text;
  el.className = 'status' + (kind ? ' ' + kind : '');
}

/** localStorage with JSON values; never throws (private mode, full storage). */
export const store = {
  get<T>(key: string, fallback: T): T {
    try {
      return (JSON.parse(localStorage.getItem(key) as string) as T | null) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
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

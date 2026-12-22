// What the send paths report: a send that started, its read-back as a table, or that it stopped partway. The action bar
// (bar.ts) shows it. Every send that calls sendStarted() ends in one showReport(), sendStopped() or sendRestored().

import { $, announce, notifyTop, setStatus } from '../lib/dom.ts';
import { t } from '../i18n/index.ts';
import type { DeviceChange } from '../devices/device.ts';
import type { LastSend } from '../report.ts';
import { verdict, type Sent } from './action.ts';
import { sendPulse } from './motion.ts';

export interface CheckRow {
  label: string;
  expected: string;
  actual: string | null;
  matches: boolean;
  retried?: boolean;
  /** Not sent on purpose: named, but not counted against the result. */
  skipped?: boolean;
  note?: string;
}

export const hasReport = (): boolean => !$('verificationReport').hidden;

const device = (): string => $<HTMLSelectElement>('devSel').value;

/** How the last send ended: kept for a problem report when a turned knob clears the check. */
let ended: LastSend | null = null;
export const lastEnded = (): LastSend | null => ended;

let sent: Sent = { kind: 'idle' };
export const lastSend = (): Sent => sent;
const set = (next: Sent): void => {
  sent = next;
  notifyTop();
};

/** The device modules say so as soon as they notice: what the page knew about the device is not true any more. */
export const tellChange = (what: DeviceChange): void => {
  document.dispatchEvent(new CustomEvent('tonematch:device', { detail: what }));
};

/** The send that stopped partway before the one that runs now: still true when that one writes nothing. */
let partway: Sent | null = null;

/** A send really starts: after the path's early returns and its own clearReport(). */
export function sendStarted(): void {
  partway = sent.kind === 'stopped' && sent.written > 0 ? sent : null;
  set({ kind: 'sending' });
}

/** A started send ended without a read-back, after the path's own clean-up and message. `written` counts every write
 *  that went out, confirmed or not: with some written the device may be part old, part new. */
export function sendStopped(written: number, total: number): void {
  // nothing written after a send that stopped partway: that one still says what is on the device
  if (written || !partway) ended = { at: Date.now(), device: device(), ok: written, total, open: [], stopped: true };
  set(!written && partway ? partway : { kind: 'stopped', written, total });
  // the path's message was announced just now; said again with what it means for the device
  if (written) announce([$('sendStatus').textContent, t('bar.lost', { n: written, total })].join(' '), true);
}

/** Everything went out to a device that gives no answer: there is nothing to compare. */
export function sendOnly(n: number): void {
  ended = { at: Date.now(), device: device(), ok: n, total: n, open: [], unchecked: true };
  set({ kind: 'unchecked', n });
}

/** Forgets the last send: the device was let go. */
export const sendReset = (): void => set({ kind: 'idle' });

/** The device has its old tone back. */
export function sendRestored(): void {
  if (ended) ended.restored = true;
  sendReset();
}

/** "Keep as it is" after a send that was not confirmed completely. */
export function keepResult(): void {
  if (sent.kind === 'unconfirmed') set({ ...sent, kept: true });
}

let onClear: (() => void) | undefined;

export function clearReport(): void {
  onClear?.();
  onClear = undefined;
  if (hasReport() || sent.kind === 'unchecked') setStatus('sendStatus', '');
  $('verificationReport').hidden = true;
  $('checkRows').replaceChildren();
  // a send that runs or stopped partway is not a check: a change on the page does not undo it
  if (sent.kind === 'verified' || sent.kind === 'unconfirmed' || sent.kind === 'unchecked') sendReset();
}

export function showReport(rows: CheckRow[], explanation: string, cleanup?: () => void): void {
  onClear?.();
  onClear = cleanup;
  const body = $('checkRows');
  body.replaceChildren();
  $('checkNote').textContent = explanation;
  for (const r of rows) {
    const row = document.createElement('tr');
    row.className = r.actual === null ? 'unknown' : r.matches ? 'match' : 'mismatch';
    const status = r.actual === null ? t('verify.unconfirmed') : r.matches ? t('verify.match') : t('verify.mismatch');
    const detail = r.note ?? status + (r.retried ? ' ' + t('verify.retried') : '');
    for (const value of [r.label, r.expected, r.actual ?? '—', detail]) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    }
    body.append(row);
  }
  $('verificationReport').hidden = false;
  const { ok, total, skipped } = verdict(rows);
  ended = { at: Date.now(), device: device(), ok, total, open: rows.filter((r) => !r.skipped && !r.matches).map((r) => r.label) };
  if (ok < total || !total) return set({ kind: 'unconfirmed', ok, total, skipped, kept: false });
  sendPulse(); // from the send button, which makes way for the result
  set({ kind: 'verified', ok, skipped });
}

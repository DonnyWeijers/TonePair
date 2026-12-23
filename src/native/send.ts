// The one send of a tone and what is known about it: the read-back, a send that stopped partway, and what the device
// plays. The page's side of this is src/ui/verification.ts and src/ui/bar.ts; the decisions are in src/ui/action.ts.

import { t } from '../i18n/index.ts';
import type { DeviceChange } from '../devices/device.ts';
import type { LastSend } from '../report.ts';
import { sameSound } from '../tone/library.ts';
import type { SavedTone } from '../tone/suggest.ts';
import { actionState, mainOf, verdict, type Sent } from '../ui/action.ts';
import type { Context } from './context.ts';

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

export type Send = ReturnType<typeof createSend>;

export function createSend(c: Context) {
  let sent: Sent = { kind: 'idle' };
  let ended: LastSend | null = null;
  let report: { rows: CheckRow[]; note: string } | null = null;
  let onClear: (() => void) | undefined;
  /** The send that stopped partway before the one that runs now: still true when that one writes nothing. */
  let partway: Sent | null = null;
  /** How far the read-back is. */
  let progress: { n: number; total: number } | null = null;
  /** The tone that was sent last, and to which target: what the device plays until the next send. */
  let heard: { target: string; title: string; tone: SavedTone } | undefined;
  /** The text of the last result, for the check sheet. */
  let summary = '';
  const listeners: ((what: DeviceChange) => void)[] = [];

  const set = (next: Sent): void => {
    sent = next;
    c.touch();
  };
  const reset = (): void => set({ kind: 'idle' });

  function clearReport(): void {
    onClear?.();
    onClear = undefined;
    if (report || sent.kind === 'unchecked') c.status('send', '');
    report = null;
    // a send that runs or stopped partway is not a check: a change here does not undo it
    if (sent.kind === 'verified' || sent.kind === 'unconfirmed' || sent.kind === 'unchecked') reset();
  }

  const target = (): string => [c.dev().id, c.dev().targetKey?.() ?? c.dev().targetLabel()].join('|');
  const cardTone = (): SavedTone => ({ category: c.card.category(), params: { ...c.vals }, types: { ...c.fxType } });
  const lost = (): string => (sent.kind === 'stopped' && sent.written ? t('bar.lost', { n: sent.written, total: sent.total }) : '');

  /** Whether the send ran: false when the device refused it before it started. */
  async function run(path: () => Promise<void> | undefined): Promise<boolean> {
    const before = sent;
    const tone = cardTone();
    const title = c.card.song()?.song ?? '';
    await path();
    const ran = sent !== before;
    if (ran && (sent.kind === 'verified' || sent.kind === 'unconfirmed' || sent.kind === 'unchecked')) heard = { target: target(), title, tone };
    else if (ran && sent.kind === 'stopped') heard = undefined; // also with nothing written: it may be another rig
    // a failed send leaves no report; a preset file has none, its status says whether it was made
    if (report || sent.kind === 'unchecked' || (c.dev().preset && c.statuses.send.kind === 'ok')) c.card.keepType();
    summary = c.statuses.send.text;
    progress = null;
    c.touch();
    return ran;
  }

  return {
    get sent() { return sent; },
    get ended() { return ended; },
    get hasReport() { return !!report; },
    lost, target, reset, clearReport,
    onChange(f: (what: DeviceChange) => void) { listeners.push(f); },

    // ---------- what the devices report ----------
    /** What was known about the device is not true any more. */
    tellChange(what: DeviceChange): void {
      heard = undefined;
      for (const f of listeners) f(what);
      c.touch();
    },
    started(): void {
      partway = sent.kind === 'stopped' && sent.written > 0 ? sent : null;
      progress = null;
      set({ kind: 'sending' });
    },
    progress(n: number, total: number): void {
      progress = { n, total };
      c.touch();
    },
    /** `written` counts every write that went out, confirmed or not: with some written the device may be part old, part new. */
    stopped(written: number, total: number): void {
      // nothing written after a send that stopped partway: that one still says what is on the device
      if (written || !partway) ended = { at: Date.now(), device: c.dev().id, ok: written, total, open: [], stopped: true };
      set(!written && partway ? partway : { kind: 'stopped', written, total });
    },
    /** Everything went out to a device that gives no answer: there is nothing to compare. */
    only(n: number): void {
      ended = { at: Date.now(), device: c.dev().id, ok: n, total: n, open: [], unchecked: true };
      set({ kind: 'unchecked', n });
    },
    /** The device has its old tone back. */
    restored(): void {
      if (ended) ended.restored = true;
      reset();
    },
    showReport(rows: CheckRow[], note: string, cleanup?: () => void): void {
      onClear?.();
      onClear = cleanup;
      report = { rows, note };
      const { ok, total, skipped } = verdict(rows);
      ended = { at: Date.now(), device: c.dev().id, ok, total, open: rows.filter((r) => !r.skipped && !r.matches).map((r) => r.label) };
      set(ok < total || !total ? { kind: 'unconfirmed', ok, total, skipped, kept: false } : { kind: 'verified', ok, skipped });
    },

    // ---------- what the player does ----------
    /** The one send of a tone: Device.send(), which checks the target first. `only`: the target the player agreed to. */
    async tone(only?: string): Promise<boolean> {
      const ran = await run(() => c.dev().send(only));
      c.play.sent(ran);
      return ran;
    },
    old: (): Promise<boolean> => run(() => c.dev().sendOld?.()),
    /** "Keep as it is" after a send that was not confirmed completely. */
    keep(): void {
      if (sent.kind === 'unconfirmed') set({ ...sent, kept: true });
    },
    /** What the device plays as far as the app knows, and whether that is the tone on the card. */
    onDevice(): { title: string; same: boolean } | undefined {
      return heard?.target === target() ? { title: heard.title, same: sameSound(heard.tone, cardTone()) } : undefined;
    },
    /** A send, a scan or a read runs, or the tuning loop: nothing else changes the tone then. */
    busy: (): boolean => sent.kind === 'sending' || c.dev().busy() || c.check.tuning(),

    view() {
      const d = c.dev();
      const link = d.preset ? 'ready' : d.link(); // a preset file needs no connection
      const state = actionState(link, sent);
      const { op, label } = mainOf(state, link, sent.kind === 'unconfirmed' && sent.kept);
      const total = sent.kind === 'verified' ? sent.ok : sent.kind === 'unconfirmed' ? sent.total : 0;
      const target = d.targetLabel();
      return {
        state, op,
        main: op === 'check' ? t('match.btn')
          : op === 'target' ? d.chooseText || t('bar.chooseRig')
          : op === 'wait' && progress ? t('bar.progress', { n: progress.n, total: progress.total })
          : label ? t(label) : d.id === 'kemper' && target ? t('bar.sendTo', { target }) : d.sendLabel,
        progress: op === 'wait' && progress ? progress.n / progress.total : null,
        chip: sent.kind === 'verified' || sent.kind === 'unconfirmed'
          ? {
              ok: sent.kind === 'verified',
              text: t(sent.kind === 'verified' ? 'bar.verified' : 'bar.partly', { ok: sent.ok, total }) + (sent.skipped ? t('bar.skipped', { n: sent.skipped }) : ''),
            }
          : null,
        canKeep: state === 'unconfirmed' && op === 'send',
        canUndo: state === 'lost' && !!d.canSendOld?.(),
        lost: state === 'lost' ? lost() : '',
        status: c.statuses.send,
        report: report && {
          summary, note: report.note,
          rows: report.rows.map((r) => ({
            label: r.label, expected: r.expected, actual: r.actual ?? '—',
            state: r.skipped ? 'skipped' : r.actual === null ? 'unknown' : r.matches ? 'match' : 'mismatch',
            detail: r.note ?? t(r.actual === null ? 'verify.unconfirmed' : r.matches ? 'verify.match' : 'verify.mismatch') + (r.retried ? ' ' + t('verify.retried') : ''),
          })),
        },
      };
    },
  };
}

// The action bar's logic, without the DOM (docs/ui-architecture.md section 5): what the device reports (`Link`) and
// what the send paths report (`Sent`) decide the state, and the state decides the one main button.

import type { Key } from '../i18n/index.ts';

/** Reported by the device (`Device.link()`). */
export type Link =
  | 'none' // no device chosen, or this browser cannot send
  | 'off' // not connected
  | 'target' // connected, but no target (rig) chosen yet
  | 'ready';

/** Reported by the send paths (src/ui/verification.ts). */
export type Sent =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'verified'; ok: number; skipped: number }
  | { kind: 'unconfirmed'; ok: number; total: number; kept: boolean }
  | { kind: 'stopped'; written: number; total: number };

export type ActionState = 'none' | 'off' | 'target' | 'ready' | 'sending' | 'verified' | 'unconfirmed' | 'lost';

export function actionState(link: Link, sent: Sent): ActionState {
  if (sent.kind === 'sending') return 'sending';
  if (sent.kind === 'stopped' && sent.written > 0) return 'lost';
  if (link !== 'ready') return link;
  if (sent.kind === 'verified') return 'verified';
  if (sent.kind === 'unconfirmed') return 'unconfirmed';
  return 'ready';
}

/** What the main button does: send (always through `Device.send()`), listen, connect, choose a target, nothing. */
export type Op = 'send' | 'listen' | 'connect' | 'target' | 'none';

/** `send` as a label is the device's own text ("Send to rig"). */
export function mainOf(state: ActionState, link: Link, kept: boolean): { label: Key | 'send'; op: Op } {
  switch (state) {
    case 'off': return { label: 'bar.connect', op: 'connect' };
    case 'target': return { label: 'bar.chooseRig', op: 'target' };
    case 'ready': return { label: 'send', op: 'send' };
    case 'sending': return { label: 'bar.sending', op: 'none' };
    case 'unconfirmed': return kept ? { label: 'bar.check', op: 'listen' } : { label: 'bar.sendAgain', op: 'send' };
    case 'lost':
      return link === 'ready' ? { label: 'bar.sendAgain', op: 'send' }
        : link === 'target' ? mainOf('target', link, kept)
        : link === 'off' ? mainOf('off', link, kept)
        : mainOf('none', link, kept);
    default: return { label: 'bar.check', op: 'listen' }; // none, verified
  }
}

/** The read-back of a send: skipped rows are named, not counted. */
export function verdict(rows: { matches: boolean; skipped?: boolean }[]): { ok: number; total: number; skipped: number } {
  const sent = rows.filter((r) => !r.skipped);
  return { ok: sent.filter((r) => r.matches).length, total: sent.length, skipped: rows.length - sent.length };
}

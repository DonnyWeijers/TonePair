// The action bar's logic, without the DOM (docs/ui-architecture.md section 5): what the device reports (`Link`) and
// what the send paths report (`Sent`) decide the state, and the state decides the one main button.

import type { Link } from '../devices/device.ts';
import type { Key } from '../i18n/index.ts';

/** Reported by the send paths (src/ui/verification.ts). */
export type Sent =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'verified'; ok: number; skipped: number }
  | { kind: 'unconfirmed'; ok: number; total: number; skipped: number; kept: boolean }
  | { kind: 'unchecked'; n: number } // all of it went out, to a device that gives no answer
  | { kind: 'stopped'; written: number; total: number }; // a started send ended without a read-back

export type ActionState = 'none' | 'off' | 'target' | 'ready' | 'sending' | 'verified' | 'unconfirmed' | 'unchecked' | 'lost';

/** The first row that applies. */
export function actionState(link: Link, sent: Sent): ActionState {
  if (sent.kind === 'sending') return 'sending';
  if (sent.kind === 'stopped' && sent.written > 0) return 'lost';
  if (link !== 'ready') return link;
  if (sent.kind === 'verified' || sent.kind === 'unconfirmed' || sent.kind === 'unchecked') return sent.kind;
  return 'ready';
}

/** What the main button does: send (always through `Device.send()`), check the tone, open the device sheet to connect
 *  or to choose a target, or nothing while a send runs. */
export type Op = 'send' | 'check' | 'connect' | 'target' | 'wait';

/** The main button; `label` is null where the button keeps its own text ("Send to rig", "Check my tone"). */
export function mainOf(state: ActionState, link: Link, kept = false): { op: Op; label: Key | null } {
  switch (state) {
    case 'off': return { op: 'connect', label: 'bar.connect' };
    case 'target': return { op: 'target', label: 'bar.chooseRig' };
    case 'ready': return { op: 'send', label: null };
    case 'sending': return { op: 'wait', label: 'bar.sending' };
    case 'unconfirmed': return kept ? { op: 'check', label: null } : { op: 'send', label: 'bar.sendAgain' };
    case 'unchecked': return { op: 'send', label: 'bar.sendAgain' };
    case 'lost':
      // part of the tone may be on the device: send again, after what the link still needs. Never by itself.
      return link === 'ready' ? { op: 'send', label: 'bar.sendAgain' } : mainOf(link === 'target' ? 'target' : 'off', link);
    default: return { op: 'check', label: null }; // none, verified
  }
}

/** The read-back of a send: rows the device skipped on purpose are named, not counted. */
export function verdict(rows: { matches: boolean; skipped?: boolean }[]): { ok: number; total: number; skipped: number } {
  const sent = rows.filter((r) => !r.skipped);
  return { ok: sent.filter((r) => r.matches).length, total: sent.length, skipped: rows.length - sent.length };
}

/** Why "Send as I go" (play.ts) turns itself off. */
export type AutoOff = 'link' | 'target' | 'unconfirmed' | 'stopped' | 'end';

/** What decides whether "Send as I go" may stay on: `armed` and `target` identify the target it was turned on for and
 *  the one now; `ended` is true right after a send, which has to have ended verified. What an earlier send left behind
 *  does not count. */
export interface AutoCheck {
  playing: boolean;
  link: Link;
  armed: string;
  target: string;
  sent: Sent;
  ended?: boolean;
}

/** The first reason that applies; null while it may stay on. */
export function autoOff(c: AutoCheck): AutoOff | null {
  if (!c.playing) return 'end';
  if (c.link !== 'ready') return c.link === 'target' ? 'target' : 'link';
  if (c.target !== c.armed) return 'target';
  if (!c.ended || c.sent.kind === 'verified' || c.sent.kind === 'unchecked') return null;
  return c.sent.kind === 'unconfirmed' ? 'unconfirmed' : 'stopped'; // stopped, or refused before it started
}

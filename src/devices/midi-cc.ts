// Any amp or modeler that listens to MIDI control changes: which knob is which controller number is the player's own
// setting, from the manual of the gear. One way only: nothing answers, so a send is never "verified". It sends control
// changes for the knobs the player gave a number, and nothing else: no SysEx, no program or bank change. The Kemper is
// not offered as an output, because there control changes load rigs and its own device module checks what it does.

import { t } from '../i18n/index.ts';
import { sleep } from '../lib/time.ts';
import type { Settings } from '../tone/data.ts';
import type { Group } from '../tone/params.ts';

export interface CcMap {
  /** What the player calls the gear. */
  name: string;
  /** 1 to 16. */
  channel: number;
  /** Controller number per knob; a knob that is not in it is set by hand. */
  cc: Record<string, number>;
}

/** Numbers that are a knob on some gear. Not: bank select (0, 32), data entry and parameter numbers (6, 38, 96-101),
 *  which change the meaning of other messages, and the channel mode messages (120-127), such as all sound off. */
export const okCc = (n: unknown): n is number =>
  Number.isInteger(n) && (n as number) > 0 && (n as number) < 120 && ![6, 32, 38, 96, 97, 98, 99, 100, 101].includes(n as number);

/** The stored settings, kept only as far as they are valid. */
export function cleanCc(raw: unknown, knobs: readonly string[]): CcMap {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const cc = (r.cc && typeof r.cc === 'object' ? r.cc : {}) as Record<string, unknown>;
  const out: CcMap = { name: typeof r.name === 'string' ? r.name.trim().slice(0, 30) : '', channel: 1, cc: {} };
  if (Number.isInteger(r.channel) && (r.channel as number) >= 1 && (r.channel as number) <= 16) out.channel = r.channel as number;
  for (const k of knobs) {
    const n = Object.hasOwn(cc, k) ? cc[k] : undefined;
    if (okCc(n) && !Object.values(out.cc).includes(n)) out.cc[k] = n; // two knobs on one number would overwrite each other
  }
  return out;
}

export interface Turn {
  knob: string;
  label: string;
  /** 0 to 10. */
  value: number;
}

/** What a send does: the turns that go out, and what is left to set by hand. A block that is off gets its mix at 0. */
export function ccPlan(map: CcMap, groups: Record<string, Group>, vals: Settings, on: Record<string, boolean>): { send: Turn[]; hand: Turn[] } {
  const send: Turn[] = [];
  const hand: Turn[] = [];
  for (const [g, group] of Object.entries(groups)) {
    const off = !!group.fx && !on[g];
    for (const [knob, [, label]] of Object.entries(group.p)) {
      if (off && !knob.endsWith('_mix')) continue;
      (knob in map.cc ? send : hand).push({ knob, label: group.fx ? `${group.t} ${label}` : label, value: off ? 0 : vals[knob] });
    }
  }
  return { send, hand };
}

export const ccMessage = (channel: number, cc: number, value: number): number[] =>
  [0xb0 | (channel - 1), cc, Math.round((Math.min(10, Math.max(0, value)) / 10) * 127)];

/** An output this device may use. */
export const ccOutput = (p: { name?: string | null }): boolean => !/kemper|profiler/i.test(p.name ?? '');

/** Milliseconds between two messages: old gear drops what comes faster. */
const PACE = 8;

export function createCc(host: { map: () => CcMap; output: () => MIDIOutput | undefined }) {
  let busy = false;

  /** One control change to the chosen output. */
  function out(turn: { knob: string; value: number }): void {
    const { cc, channel } = host.map();
    const port = host.output();
    if (!port || port.state !== 'connected' || !ccOutput(port)) throw new Error(t('cc.gone'));
    if (!okCc(cc[turn.knob])) return;
    port.send(ccMessage(channel, cc[turn.knob], turn.value));
  }

  /** Sends the turns in order and says how many went out; `failed` is why it stopped. Another output, channel or number
   *  chosen meanwhile stops it too. */
  async function send(turns: Turn[]): Promise<{ sent: number; failed?: string }> {
    const setup = (): string => JSON.stringify([host.map(), host.output()?.id]);
    const chosen = setup();
    let sent = 0;
    busy = true;
    try {
      for (const turn of turns) {
        if (host.output() && setup() !== chosen) throw new Error(t('cc.changed'));
        out(turn);
        sent++;
        await sleep(PACE);
      }
      return { sent };
    } catch (e) {
      return { sent, failed: (e as Error).message };
    } finally {
      busy = false;
    }
  }

  // live turns: the last value of each knob, one message per PACE and no knob more often than every 30 ms
  const waiting = new Map<string, number>();
  let running = false;
  async function drain(failed: (why: string) => void): Promise<void> {
    running = true;
    try {
      await sleep(30);
      while (waiting.size) {
        for (const knob of [...waiting.keys()]) {
          const value = waiting.get(knob);
          if (value === undefined) continue; // dropped meanwhile
          out({ knob, value });
          waiting.delete(knob);
          await sleep(PACE);
        }
        if (waiting.size) await sleep(30);
      }
    } catch (e) {
      waiting.clear();
      failed((e as Error).message);
    } finally {
      running = false;
    }
  }
  function live(knob: string, value: number, failed: (why: string) => void): void {
    waiting.set(knob, value);
    if (!running) void drain(failed);
  }

  /** Forgets the turns that did not go out yet. */
  const drop = (): void => waiting.clear();

  return { get busy() { return busy; }, out, send, live, drop, pending: () => waiting.size > 0 };
}

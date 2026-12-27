// Editing the live tone of the FX100: a full send with read-back, live knob changes behind a guard, and the watch on the
// tone after a send. No page here: what the player set and what the player hears goes through EditorHost, so this runs
// in the unit tests against a fake session. ui/devices/fx100.ts is the page side.
// Safety: a setting is only written while the tone it was planned against is confirmed less than CONFIRM_MS ago. Live
// changes count that from when the read was asked, a full send from when its answer came (READ_MAX_MS). Where a read takes
// longer than CONFIRM_MS, each live change also needs the FX100's word, asked less than WORD_MS ago, that the tone is still
// the edited one (edited.ts), and no sign since that read that the FX100 was touched. What stays open there, until the next
// read (at most SLOW_KEEP_MS plus its own time): another tone that also counts as edited gets the changes. That happens when
// it is chosen between the word and the write, which then edits it, or when it is edited without a message from the FX100.

import { t } from '../../i18n/index.ts';
import { sleep } from '../../lib/time.ts';
import type { DeviceChange } from '../device.ts';
import { fxBlock, fxEqual, fxPlan, fxSame, fxValue, type PlanItem } from './plan.ts';
import type { Tone } from './records.ts';
import type { Amplifi, SetItem } from './session.ts';
import { sameSettings, sameTarget, verifyTone } from './verify.ts';

/** What a finished send found when it read the tone back. */
export interface Sent {
  /** The amp model it switched to. */
  target: string | undefined;
  plan: PlanItem[];
  now: Tone;
  /** Labels of the settings with another value than was sent. */
  wrong: string[];
  /** Writes the FX100 did not confirm. */
  refused: Set<PlanItem>;
  retried: Set<PlanItem>;
  /** Settings this tone has no place for. */
  skip: string[];
}

/** The page around the FX100. */
export interface EditorHost {
  /** The knobs and the groups that are on. */
  values(): Parameters<typeof fxPlan>[1];
  enabled(): Parameters<typeof fxPlan>[2];
  /** The amp model to switch to, when the player asked for that. */
  ampTarget(): string | undefined;
  /** "Adjust live" is on. */
  live(): boolean;
  stopLive(): void;
  status(text: string, kind?: '' | 'ok' | 'err'): void;
  /** Live editing or the watch stopped, because of `message`. `whole`: it already says so and what to do next. */
  interrupted(message: string, whole?: boolean): void;
  /** The busy state changed. */
  changed(): void;
  /** What was known about the FX100 is not true any more. */
  tellChange(what: DeviceChange): void;
  /** Another tone is live on the FX100 and `tone` of the session is that one now. */
  otherTone(): void;
  /** Takes the last read-back off the page. */
  clearReport(): void;
  /** A send started; it ends in one of the three below. */
  sendStarted(): void;
  sendReport(sent: Sent): void;
  /** `written` counts every write that went out, confirmed or not. */
  sendStopped(written: number, total: number): void;
  /** The old tone is back. */
  sendReset(): void;
}

/** What the editor uses of the session. */
export type EditorSession = Pick<Amplifi,
  'ready' | 'tone' | 'changing' | 'liveCheck' | 'liveDone' | 'snapshot' | 'readLive' | 'loadAmp' | 'setParam' | 'queue' | 'cancelLive' | 'askState' | 'edited'>;

export function createEditor(fx: EditorSession, host: EditorHost) {
  let sending = false;
  let interrupted = false;
  let active: PlanItem[] = [];
  let monitored: { tone: Tone; plan: PlanItem[] } | null = null;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;

  function stopMonitor(): void {
    clearTimeout(pollTimer);
    monitored = null;
  }

  function interrupt(message: string, what: DeviceChange = 'other', whole = false): void {
    interrupted = true;
    liveGen++;
    fx.cancelLive();
    host.clearReport();
    host.interrupted(message, whole);
    host.tellChange(what);
  }

  /** A parameter event from the FX100. */
  function event(block: string, param: string, value: number | boolean): void {
    const name = param.replace(/State$/, '');
    // also when live editing is off, and with the value the setting should have: it may be another tone's
    const own = (sentLive.get(block + '.' + name) ?? []).some((x) => Date.now() - x.at < ECHO_MS && fxEqual(x.v, value));
    if (!own) touches++;
    const item = (monitored?.plan ?? active).find(it => it.block === block && it.param === name);
    if (item) {
      const expected = monitored ? fxValue(monitored.tone, item) : item.v;
      if (!fxEqual(expected, value)) interrupt(t('fx.changedOn', { label: item.label }));
      return;
    }
    liveEvent(block, name, value);
  }

  // Live editing guard (#39). Outside a full send, live knob changes are planned against a tone that is confirmed by
  // reading it again: before a write when the last confirmation is older than CONFIRM_MS, and every IDLE_MS while
  // nothing happens. Another tone name, block model or FX layout (a delay moved to another slot) stops live editing
  // before anything is written. A parameter event for a setting TonePair writes, with a value it did not send, stops
  // it too. While a full send runs, its own checks apply and the guard sends nothing.
  const CONFIRM_MS = 1500;
  const IDLE_MS = 5000;
  /** The longest read that counts in a full send. A real FX100 on an iPad takes more than CONFIRM_MS for one, so counted
   *  from the question no write could ever leave. The read-back at the end still finds a tone that changed meanwhile. */
  const READ_MAX_MS = 5000;
  /** Reads from this time on make a send also learn how the FX100 says that its tone was edited. */
  const SLOW_MS = 1000;
  /** The longest a slow read counts for live changes; the tone's edited state is asked again for each of them. */
  const SLOW_KEEP_MS = 8000;
  /** How long that word counts. Short: a write that lands on another tone makes that one the edited tone. */
  const WORD_MS = 500;
  /** `at`: when the last confirmation was asked. `readAt`: when the tone was read; behind a `slow` read that is when its
   *  answer came. */
  let guard: { tone: Tone; at: number; readAt: number; slow: boolean; mark: number } | null = null;
  /** How often the FX100 sent something that is not the echo of a write. `mark` in the guard is this count from before its
   *  read: when it went up, the FX100 was touched since, and its word that the tone is edited says nothing. */
  let touches = 0;
  let confirming = false;
  /** A live check had to wait longer than CONFIRM_MS once: every send learns the word from then on. */
  let slowLive = false;
  let reading: { gen: number; live: boolean; result: Promise<{ tone: Tone; asked: number; mark: number }> } | null = null;
  const heldKeys = new Set<string>();
  /** Values sent live in the last ECHO_MS per "block.param", newest last: an event echoing one of them is
   *  TonePair's own change. */
  const ECHO_MS = 3000;
  const sentLive = new Map<string, { v: number | boolean; at: number }[]>();
  /** The value TonePair last sent live per "block.param": what the FX100 should hold now. */
  const lastLive = new Map<string, number | boolean>();
  /** The knob a queued live change came from, to hold it again when it is no longer confirmed when its turn comes. */
  const liveKnobOf = new Map<string, string>();
  /** Knobs held again for one of their settings: the others that just went out are not sent once more. */
  const requeued = new Set<string>();

  /** A manual "Lees toon" is running: the live guard waits for the tone it reads. */
  let rereading = false;
  const liveOn = (): boolean => host.live() && !sending && !interrupted && !rereading && fx.ready;
  /** Live-editing generation: every change is planned in one, and goes out only while it is still current. A new
   *  read of the tone, an interruption, live off and a send each start a new one, also for a change already inside
   *  the session waiting for a late reply. */
  let liveGen = 0;

  function resetGuard(): void {
    liveGen++;
    guard = null;
    heldKeys.clear();
    sentLive.clear();
    lastLive.clear();
    liveKnobOf.clear();
    requeued.clear();
    fx.cancelLive();
  }

  /** The value the FX100 held before each change in flight, to restore when the FX100 refuses it. */
  const prevLive = new Map<string, number | boolean | undefined>();

  /** Called as a change leaves: only from then on is its echo TonePair's own. */
  function sent(it: PlanItem | SetItem): void {
    const key = it.block + '.' + it.param;
    const now = Date.now();
    const list = (sentLive.get(key) ?? []).filter((x) => now - x.at < ECHO_MS);
    list.push({ v: it.v, at: now });
    sentLive.set(key, list);
  }

  function remember(it: SetItem): void {
    const key = it.block + '.' + it.param;
    sent(it);
    prevLive.set(key, lastLive.get(key));
    lastLive.set(key, it.v);
    host.tellChange('other'); // it does not play the tone that was sent any more
  }

  /** A live change the FX100 refused or did not confirm is not what it holds. */
  function liveDone(it: SetItem, sent: boolean, ok: boolean): void {
    if (!sent || ok || it.gen !== liveGen) return;
    const key = it.block + '.' + it.param;
    sentLive.set(key, (sentLive.get(key) ?? []).filter((x) => x.v !== it.v));
    if (lastLive.get(key) === it.v) {
      const prev = prevLive.get(key);
      if (prev === undefined) lastLive.delete(key);
      else lastLive.set(key, prev);
    }
  }

  /** Right before a queued live change goes out: the tone must still be the one confirmed less than CONFIRM_MS ago.
   *  If the confirmation is older (a slow answer held the queue), the change is held and confirmed again first. */
  function stillConfirmed(it: SetItem): boolean {
    if (it.gen !== liveGen || !liveOn() || !guard) return false;
    if (guard.slow ? guard.mark === touches && Date.now() - guard.at <= WORD_MS : Date.now() - guard.at <= CONFIRM_MS) {
      remember(it);
      return true;
    }
    const knob = liveKnobOf.get(it.block + '.' + it.param);
    if (knob) {
      heldKeys.add(knob);
      requeued.add(knob);
      setTimeout(() => void flushLive(), 0);
    }
    return false;
  }

  function liveEvent(block: string, param: string, value: number | boolean): void {
    const base = guard?.tone ?? fx.tone;
    if (!liveOn() || !base) return;
    const item = fxPlan(base, host.values(), host.enabled()).plan.find((it) => it.block === block && it.param === param);
    if (!item) return;
    const key = block + '.' + param;
    const now = Date.now();
    // own changes: what was sent in the last few seconds (events can lag), and the value the FX100 should hold now
    const recent = (sentLive.get(key) ?? []).filter((x) => now - x.at < ECHO_MS).map((x) => x.v);
    const known = [...recent, lastLive.has(key) ? (lastLive.get(key) as number | boolean) : fxValue(base, item)];
    if (!known.some((v) => fxEqual(v, value))) interrupt(t('fx.changedOn', { label: item.label }));
  }

  /** Reads the live tone, or waits for the read that already runs for live editing. */
  function readTone(): Promise<{ tone: Tone; asked: number; mark: number }> {
    if (reading?.gen === liveGen && reading.live) return reading.result;
    const asked = Date.now();
    const mark = touches;
    const result = fx.snapshot().then((tone) => ({ tone, asked, mark }));
    const done = (): void => { if (reading?.result === result) reading = null; };
    result.then(done, done);
    reading = { gen: liveGen, live: liveOn(), result };
    return result;
  }

  /** Reads the live tone and compares it with the one the knobs were planned against. The confirmation counts from
   *  when the read was asked: the amp may have taken the tone long before its answer arrived. `idle`: no change waits for
   *  it, so a FX100 that is being played with needs no answer now. */
  async function confirmTone(idle = false): Promise<boolean> {
    const base = guard?.tone ?? fx.tone;
    if (!base) return false;
    confirming = true;
    const gen = liveGen;
    try {
      let touched = false;
      for (let tries = 0; tries < 3; tries++) {
        const { tone: now, asked, mark } = await readTone();
        if (!liveOn() || gen !== liveGen) return false;
        if (!sameTarget(base, now)) {
          fx.tone = now;
          interrupt(t('fx.live.otherTone'), 'target');
          logState();
          host.otherTone();
          return false;
        }
        const took = Date.now() - asked;
        touched = false;
        if (took > READ_MAX_MS) break;
        if (took <= CONFIRM_MS) {
          guard = { tone: now, at: asked, readAt: asked, slow: false, mark };
          return true;
        }
        // the tone can have changed since the FX100 took it: it has to say that it did not
        slowLive = true;
        guard = { tone: now, at: 0, readAt: Date.now(), slow: true, mark };
        const word = await stillEdited();
        if (word === 'yes') return true;
        if (word === 'stop') return false;
        if (word === 'late') break;
        if (word === 'no') {
          interrupt(t(fx.edited.tried && !fx.edited.known ? 'fx.live.unsure' : 'fx.live.sendFirst'), 'other', true);
          return false;
        }
        touched = true; // read again, unless nothing waits for it
        if (idle && !heldKeys.size) return false;
      }
      interrupt(t(touched ? 'fx.live.touched' : 'fx.live.tooSlow'));
      return false;
    } catch {
      if (liveOn()) interrupt(t('fx.live.rereadFailed'));
      return false;
    } finally {
      confirming = false;
    }
  }

  /** Asks the FX100 if the live tone is still the edited one, and counts that as a confirmation of the guard's tone.
   *  'stop': live editing ended or started anew meanwhile. 'again': the FX100 was touched, so the tone has to be read. */
  async function stillEdited(): Promise<'yes' | 'no' | 'late' | 'stop' | 'again'> {
    const gen = liveGen;
    if (guard?.mark !== touches) return 'again';
    if (!fx.edited.known) return 'no';
    const asked = Date.now();
    const answer = await fx.askState();
    if (!liveOn() || gen !== liveGen || !guard) return 'stop';
    if (guard.mark !== touches) return 'again';
    if (!fx.edited.is(answer)) return 'no';
    if (Date.now() - asked > WORD_MS) return 'late';
    guard.at = asked;
    return 'yes';
  }

  /** Confirms the tone for a live change: with the quick question when a slow read is recent enough, else by reading. */
  async function confirm(): Promise<boolean> {
    if (guard?.slow && Date.now() - guard.readAt <= SLOW_KEEP_MS) {
      confirming = true;
      try {
        const word = await stillEdited();
        if (word === 'yes' || word === 'stop') return word === 'yes';
      } catch {
        // the read below finds out why
      } finally {
        confirming = false;
      }
    }
    return confirmTone();
  }

  async function flushLive(): Promise<void> {
    if (confirming) return; // the running confirmation sends the held keys
    if (!guard || guard.slow || Date.now() - guard.at > CONFIRM_MS) {
      if (!(await confirm())) {
        heldKeys.clear();
        return;
      }
    }
    if (!liveOn() || !guard) {
      heldKeys.clear();
      return;
    }
    for (const key of heldKeys) {
      for (const it of fxPlan(guard.tone, host.values(), host.enabled(), key).plan) {
        const name = it.block + '.' + it.param;
        const last = sentLive.get(name)?.at(-1);
        if (requeued.has(key) && last && last.v === it.v && lastLive.get(name) === it.v && Date.now() - last.at < ECHO_MS) continue;
        liveKnobOf.set(name, key);
        fx.queue({ ...it, gen: liveGen });
      }
    }
    heldKeys.clear();
    requeued.clear();
  }

  /** Idle check while live editing is on; nothing while a send, a confirmation or a live write is busy, or while the
   *  full-send monitor runs (it reads the tone itself). */
  function guardTick(): void {
    if (!liveOn() || monitored || confirming || fx.changing) return;
    if (guard && Date.now() - guard.readAt < IDLE_MS) return;
    void confirmTone(true).then((ok) => {
      // knob changes made while this check ran were held for it
      if (!heldKeys.size) return;
      if (ok) void flushLive();
      else heldKeys.clear();
    });
  }

  // Firmware may omit parameter events. Only poll while the last full-send report is current.
  async function monitor(): Promise<void> {
    const snapshot = monitored;
    if (!snapshot || !fx.ready) return;
    try {
      const { tone: current, asked, mark } = await readTone();
      if (monitored !== snapshot) return;
      if (!sameSettings(snapshot.tone, current, snapshot.plan)) {
        const other = !sameTarget(snapshot.tone, current);
        if (other) fx.tone = current; // the page names the tone that is live now
        interrupt(t('fx.toneChanged'), other ? 'target' : 'other');
        logState();
        if (other) host.otherTone();
        return;
      }
      if (guard?.slow && Date.now() - asked <= READ_MAX_MS) guard = { ...guard, tone: current, readAt: Date.now(), mark };
      pollTimer = setTimeout(monitor, 8000);
    } catch {
      if (monitored === snapshot) interrupt(t('fx.recheckFailed'));
    }
  }

  /** For the log, and to see the FX100's other answer: a failure changes nothing here. */
  const logState = (): void => { void fx.askState(true).catch(() => {}); };

  function ensureActive(): void {
    if (interrupted || !fx.ready) throw new Error(t('fx.checkInterrupted'));
  }

  /** Sends one knob (live), after the guard has confirmed the tone. */
  function knob(key: string): void {
    if (!liveOn() || !fx.tone) return;
    heldKeys.add(key);
    void flushLive();
  }

  /** The live tone by its name and layout, which is what sameTarget() compares. */
  const toneKey = (tone: Tone | null | undefined): string => (tone ? [tone.name, ...tone.blocks.map((b) => b.symbol + ':' + b.flow)].join('|') : '');

  /** The tone as it was read before a send, and what that send and any repeat after it changed: to send back when a send
   *  stops partway. Not kept once the amp model was switched, because that also replaces settings TonePair does not send. */
  let old: { tone: Tone; items: Map<string, PlanItem> } | null = null;
  /** A send stopped partway and none was finished since: the tone read now may be part new, so it is never the old one. */
  let mixed = false;

  /** Sends the tone on the page, or with `back` the values from before a send that stopped partway. Up to the
   *  first read it runs at once: right after the call `sending()` tells whether it started. `only`: the targetKey() the
   *  player agreed to, another live tone stops it. */
  async function send(back: typeof old = null, only?: string): Promise<void> {
    if (!fx.ready) {
      host.status(t('fx.connectFirst'), 'err');
      return;
    }
    if (sending) return;
    if (fx.changing) {
      host.status(t('fx.waitChange'), 'err');
      return;
    }
    host.clearReport();
    host.sendStarted();
    interrupted = false;
    resetGuard();
    const target = back ? undefined : host.ampTarget();
    const original = fxBlock(fx.tone, 'Amp');
    const values = { ...host.values() };
    const enabled = { ...host.enabled() };
    sending = true;
    host.changed();
    const written = new Set<PlanItem | 'amp'>();
    let total = 0;
    try {
      host.status(t('fx.readingLive'));
      // When the last answer with the tone came: each write leaves less than CONFIRM_MS after one that took no longer
      // than READ_MAX_MS. A write that waited longer (a late reply to an earlier write) reads the tone again first.
      let fresh = 0;
      let slow = slowLive;
      const answered = (asked: number): boolean => {
        const now = Date.now();
        const inTime = now - asked <= READ_MAX_MS;
        fresh = inTime ? now : 0;
        slow ||= now - asked > SLOW_MS;
        return inTime;
      };
      let asked = Date.now();
      let tone = await fx.readLive();
      answered(asked);
      // what it says of a tone that TonePair did not edit yet
      const before = slow ? await fx.askState(true).catch(() => null) : null;
      ensureActive();
      const ready = () => !interrupted && fx.ready && Date.now() - fresh <= CONFIRM_MS;
      const refresh = async () => {
        const asked = Date.now();
        const now = await fx.snapshot();
        ensureActive();
        if (!sameTarget(tone, now)) {
          fx.tone = now;
          throw new Error(t('fx.send.otherTone'));
        }
        if (!answered(asked)) throw new Error(t('fx.live.tooSlow'));
      };
      if (only !== undefined && toneKey(tone) !== only) throw new Error(t('fx.send.otherTone'));
      if (back && !sameTarget(back.tone, tone)) throw new Error(t('fx.send.otherTone'));
      // after a send that stopped partway the values from before it stay the old ones, but only for that same tone
      if (!back && !mixed) old = { tone: structuredClone(tone), items: new Map() };
      else if (!back && old && !sameTarget(old.tone, tone)) old = null;
      if (target && fxBlock(tone, 'Amp') !== target) {
        if (fxBlock(tone, 'Amp') !== original) throw new Error(t('fx.ampChanged'));
        host.status(t('fx.switchingAmp', { target }));
        total = 1 + fxPlan(tone, values, enabled).plan.length; // the new model may have a setting more or less
        if (!ready()) await refresh();
        asked = Date.now();
        const next = await fx.loadAmp(target, () => {
          if (!ready()) return false;
          old = null;
          written.add('amp');
          return true;
        });
        ensureActive();
        // only the amp may be another one now: else the player chose another tone on the FX100 meanwhile
        const rest = (it: Tone): Tone => ({ ...it, blocks: it.blocks.filter((b) => b.symbol !== 'Amp') });
        if (!sameTarget(rest(tone), rest(next))) throw new Error(t('fx.send.otherTone'));
        tone = next;
        answered(asked);
      }
      const { plan, skip } = back
        ? { plan: [...back.items.values()].map(it => ({ ...it, v: fxValue(back.tone, it)! })), skip: [] }
        : fxPlan(tone, values, enabled);
      total = plan.length + written.size;
      // only what the old tone has a readable value for can go back
      if (!back) for (const it of plan) if (old && fxValue(old.tone, it) !== null) old.items.set(it.block + '.' + it.param, it);
      if (!plan.length) {
        throw new Error(t('fx.nothingToSend'));
      }
      active = plan;
      const refused = new Set<PlanItem>();
      const write = async (it: PlanItem) => {
        ensureActive();
        if (!ready()) await refresh();
        let held = false;
        const leaves = () => {
          if (!ready()) return !(held = true);
          written.add(it);
          sent(it);
          return true;
        };
        let ok = await fx.setParam(it.block, it.param, it.kind, it.v, leaves);
        if (held) {
          // it waited too long to leave: confirm the tone again, then once more
          ensureActive();
          await refresh();
          held = false;
          ok = await fx.setParam(it.block, it.param, it.kind, it.v, leaves);
          if (held) throw new Error(t('fx.send.tooSlow'));
        }
        ensureActive();
        return ok;
      };
      for (const [i, it] of plan.entries()) {
        host.status(t('fx.sending', { i: i + 1, n: plan.length, label: it.label }));
        if (!(await write(it))) refused.add(it);
      }
      host.status(t('fx.readingBack'));
      // Live changes need this where a read is slow. Asked right after the writes, when the tone surely is edited.
      const first = slow ? await fx.askState(true).catch(() => null) : null;
      ensureActive();
      let readAt = 0;
      let took = 0;
      let mark = touches;
      const { back: now, retried } = await verifyTone(tone, plan, refused, async () => {
        await sleep(300);
        ensureActive();
        readAt = Date.now();
        mark = touches;
        const tone = await fx.readLive();
        took = Date.now() - readAt;
        ensureActive();
        answered(readAt);
        return tone;
      }, write);
      if (slow) {
        const second = await fx.askState().catch(() => null);
        const changed = written.has('amp') || plan.some((it) => !fxEqual(fxValue(tone, it), fxValue(now, it)));
        fx.edited.tried = true;
        if (changed) fx.edited.learn(before, first, second, now.name);
      }
      ensureActive();
      const wrong = plan.filter(it => !fxSame(now, it)).map(it => it.label);
      if (back) {
        if (wrong.length) throw new Error(t('fx.notConfirmed', { list: wrong.join(', ') }));
        old = null;
        mixed = false;
        host.sendReset();
        host.status(t('fx.oldBack', { n: plan.length }), 'ok');
        return;
      }
      mixed = false;
      host.sendReport({ target, plan, now, wrong, refused, retried, skip });
      monitored = { tone: now, plan };
      // from when the last read was asked, as in confirmTone
      const late = took > CONFIRM_MS;
      guard = { tone: now, at: readAt, readAt: late ? fresh : readAt, slow: late, mark };
      if (!slow) logState();
      pollTimer = setTimeout(monitor, 8000);
    } catch (e) {
      interrupted = true;
      host.stopLive();
      host.status(t('fx.failed', { error: (e as Error).message }), 'err');
      if (written.size) mixed = true;
      host.sendStopped(written.size, total);
    } finally {
      active = [];
      sending = false;
    }
  }

  /** Reads the tone on the FX100 again, after live editing stopped or another tone was chosen on it. */
  async function reread(): Promise<void> {
    // no live confirmation or change while the new tone is read: they belong to the tone before it
    rereading = true;
    host.changed();
    resetGuard();
    try {
      await fx.readLive();
      connected();
      host.status(t('fx.reread'), 'ok');
      logState();
    } catch (e) {
      interrupt((e as Error).message);
    } finally {
      rereading = false;
    }
  }

  /** The tone was read anew: live editing may start. */
  function connected(): void {
    interrupted = false;
    resetGuard();
  }

  fx.liveCheck = stillConfirmed;
  fx.liveDone = liveDone;

  return {
    event,
    /** The FX100 sent something by itself that is no setting. */
    touched: () => { touches++; },
    /** To call every second: checks the tone while live editing is on and nothing happens. */
    guardTick,
    send: (only?: string) => send(null, only),
    targetKey: () => toneKey(fx.tone),
    sendOld: async () => { if (old) await send(old); },
    canSendOld: () => !!old?.items.size && fx.ready && !sending,
    forgetOld: () => { old = null; },
    reread,
    connected,
    knob,
    /** Live editing was switched on or off. False: it may not go on before the tone is read again. */
    liveSwitched: (on: boolean): boolean => {
      const refused = on && interrupted;
      if (!on || refused) resetGuard();
      return !refused;
    },
    /** The knobs changed or another device was chosen: a send that runs stops. */
    stopSend: () => { if (sending) interrupted = true; },
    sending: () => sending,
    busy: () => sending || rereading || fx.changing,
    livePending: () => confirming || heldKeys.size > 0 || fx.changing,
    /** The report of the last send is still watched. */
    monitoring: () => !!monitored,
    stopMonitor,
  };
}

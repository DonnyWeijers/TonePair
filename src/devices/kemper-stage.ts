// The Kemper Profiler Stage over MIDI: rig names and position, the check of the active rig, a send with read-back, live
// writes and the rig scan. No page here: what the player chose and what the player hears goes through StageHost, so
// this runs in the unit tests against a fake transport. ui/devices/kemper.ts is the page side.
// Safety: a parameter is only written to the rig the player chose, after a check by its name that it is the active one.

import { t, type Key } from '../i18n/index.ts';
import { sleep, waitFor } from '../lib/time.ts';
import { TYPE_PARAM } from '../tone/params.ts';
import type { DeviceChange } from './device.ts';
import { HEADERS, parameter, query, verify, type Result, type Setting } from './kemper-check.ts';

export interface Rig {
  perf: number;
  slot: number;
  name: string;
}

/** What the player has chosen now. `rig`: '' for none, 'current', or "performance:slot". */
export interface Route {
  device: string;
  rig: string;
  input: string;
  output: string;
  /** MIDI channel, 1 to 16. */
  channel: number;
  proto: string;
}

/** The page around the Stage. */
export interface StageHost {
  route(): Route;
  /** Chooses the input that answered. */
  useInput(id: string): void;
  /** "Adjust live" is on. */
  live(): boolean;
  stopLive(): void;
  sendStatus(text: string, kind?: '' | 'ok' | 'err'): void;
  scanStatus(text: string, kind?: '' | 'ok' | 'err'): void;
  /** The connection, target or busy state changed. */
  changed(): void;
  /** What was known about the Stage is not true any more. */
  tellChange(what: DeviceChange): void;
  /** A message for the MIDI monitor; one that was sent has an arrow before the port name. */
  monitor(line: string): void;
  /** Takes the last read-back off the page. */
  clearReport(): void;
  /** A send started; it ends in one of the two below. */
  sendStarted(): void;
  /** How many of the settings are being read back. */
  progress?(n: number, total: number): void;
  sendReport(done: { target: string; via: string; results: Result[] }): void;
  /** `written` counts every write that went out, confirmed or not. */
  sendStopped(written: number, total: number): void;
}

/** key 'pos' = recognise the rig by its position (performance/slot) */
export type NameMethod = { key: string; h?: number };

/** What the diagnosis heard. */
export interface Probe {
  hit: { key: string; h: number; name: string } | null;
  /** SysEx messages as hex. */
  raw: string[];
  /** Messages per input id. */
  seen: Record<string, number>;
  sendError: string;
}

// Ways to ask the active rig's name. Not every Stage/OS answers every question; the diagnosis finds the one that works.
export const NAMEQ: Record<string, { t: Key; b: number[] }> = {
  rig43: { t: 'kemper.q.rig43', b: [0x43, 0, 0, 1] },
  slot47: { t: 'kemper.q.slot47', b: [0x47, 0, 0, 0, 0, 0, 1] },
  perf47: { t: 'kemper.q.perf47', b: [0x47, 0, 0, 0, 1, 0, 0] },
};
const buildReq = (key: string, h: number): number[] => [0xf0, 0, 0x20, 0x33, ...(HEADERS[h] ?? HEADERS[0]), ...NAMEQ[key].b, 0xf7];

export const hex2 = (d: ArrayLike<number>): string => Array.from(d, (b) => b.toString(16).padStart(2, '0')).join(' ');

export type Stage = ReturnType<typeof createStage>;

/** `kept`: the rigs and the way to read names from an earlier visit. */
export function createStage(host: StageHost, kept: { rigs: Rig[]; nameMethod: NameMethod }) {
  let access: MIDIAccess | null = null;
  /** True after the chosen rig was loaded and checked: only then do live changes go out. */
  let armed = false;
  /** Rig changes the Stage reported on the selected input (program change, CC47, CC50-54), counted whether or not a
   *  rig is armed: a rig check whose question was out while one came in proves nothing. */
  let rigChanges = 0;
  /** Counts chosen MIDI ports that went away or were replaced: a rig question asked before one of these is void. */
  let linkBreaks = 0;
  /** The rig this app selected last, and until when the Stage's report of it (UI to MIDI) is its echo, not a change. */
  let echo: { perf: number; slot: number; until: number } | null = null;
  const ECHO_MS = 2500;
  async function selectRig(perf: number, slot: number): Promise<void> {
    const c = 0xb0 | chn();
    echo = { perf, slot, until: Date.now() + ECHO_MS };
    out([c, 47, perf]);
    await sleep(80);
    out([c, 49 + slot, 1]);
  }

  /** Messages per input during a diagnosis. */
  let seen: Record<string, number> = {};
  /** Messages on all inputs since the start. */
  let received = 0;
  let sysHook: ((d: Uint8Array, port: MIDIInput) => void) | null = null;
  let rawLog: string[] | null = null;
  let lastSendErr = '';

  // Listens on ALL inputs: whichever input you choose, the Kemper's answer gets in, and the app then selects the input
  // that answered.
  function listen(): void {
    access?.inputs.forEach((p) => {
      p.onmidimessage = (m) => onMsg(p, m);
    });
  }

  function onMsg(p: MIDIInput, m: MIDIMessageEvent): void {
    const d = m.data;
    if (!d) return;
    if (d[0] === 0xfe || d[0] === 0xf8) return; // ignore active sensing and MIDI clock
    seen[p.id] = (seen[p.id] || 0) + 1;
    received++;
    const sel = p.id === host.route().input;
    if (sel) trackPos(d);
    if (rawLog && d[0] === 0xf0) rawLog.push(hex2(d));
    if (d[0] === 0xf0 && sysHook && (!pinned || p === pinned)) sysHook(d, p);
    if (sel && armed && (!pinned || p === pinned)) {
      const reply = parameter(d);
      if (reply) {
        const key = address(reply.page, reply.num);
        if (waiting && waiting.item.page === reply.page && waiting.item.num === reply.num) {
          observed.set(key, reply.value);
          waiting.finish(reply.value);
        } else if (observed.has(key) && observed.get(key) !== reply.value) {
          warnChanged(t('kemper.settingChanged'));
          host.tellChange('other');
        }
      }
    }
    const cc = (d[0] & 0xf0) === 0xb0;
    // CC47 with 127: no performance is preselected (any more), which is not a rig change
    const rigCC = cc && ((d[1] === 47 && d[2] !== 127) || (d[1] >= 50 && d[1] <= 54 && d[2] > 0));
    // the Stage reporting the rig this app just selected (same performance, same slot) is its echo, not a change
    const own = !!echo && Date.now() < echo.until && cc &&
      ((d[1] === 47 && d[2] === echo.perf) || (d[1] >= 50 && d[1] <= 54 && d[1] - 49 === echo.slot));
    if (sel && ((d[0] & 0xf0) === 0xc0 || (rigCC && !own))) {
      rigChanges++;
      if (!busy) host.tellChange('target'); // a scan or a send that runs deals with it itself
      if (armed) {
        warnChanged(t('kemper.rigChanged'));
        host.scanStatus(t('kemper.rigSwitched'), 'err');
      }
    }
    host.monitor('[' + p.name + '] ' + hex2(d));
  }

  function out(data: number[]): void {
    const p = access && access.outputs.get(host.route().output);
    if (!p) throw new Error(t('kemper.noOutput'));
    if (sending && (p !== pinnedOut || p.state !== 'connected' || pinned?.state !== 'connected')) {
      throw new Error(t('kemper.connChanged'));
    }
    p.send(data);
    host.monitor('[→ ' + p.name + '] ' + hex2(data));
  }

  const chn = (): number => Math.min(15, Math.max(0, host.route().channel - 1));
  function write(page: number, num: number, x: number): void {
    const hi = x >> 7;
    const lo = x & 127;
    if (host.route().proto === 'sysex') out([0xf0, 0x00, 0x20, 0x33, ...header(), 0x01, 0x00, page, num, hi, lo, 0xf7]);
    else {
      const c = 0xb0 | chn();
      out([c, 99, page]);
      out([c, 98, num]);
      out([c, 6, hi]);
      out([c, 38, lo]);
    }
  }

  let rigs: Rig[] = kept.rigs;
  let scanning = false;
  let nameMethod: NameMethod = kept.nameMethod;
  /** The header this Kemper answered the name question with: settings are written and read with the same one. */
  const header = (): readonly [number, number] => HEADERS[nameMethod.h ?? 0] ?? HEADERS[0];

  /** After a rig check got no answer in time, its reply may still come: replies carry no request id, so for this
   *  long nothing answers the next rig check, and a late reply is dropped. */
  const LATE_REPLY_MS = 3000;
  let checkQuietUntil = 0;
  const swallow = (): void => {};
  /** When the last rig question left and how many rig changes had been reported then: a confirmation counts from
   *  when it was asked (the Stage may have answered from an older state), and only if no change came in and the link
   *  held meanwhile. */
  let asked = { at: 0, changes: 0, breaks: 0 };

  /** Reply: the same address back, function code without the 4 (43 -> 03, 47 -> 07). `check`: a rig check, which
   *  must never take the late answer to an earlier one. */
  async function askString(req: number[], ms = 900, check = false): Promise<{ text: string; port: MIDIInput } | null> {
    const fn = req[6] & 0x0f;
    const addr = req.slice(7, req.length - 1);
    if (check && checkQuietUntil > Date.now()) await sleep(checkQuietUntil - Date.now());
    return new Promise((resolve) => {
      // a timeout or failure clears only this request's handler, never one a later request installed
      const t = setTimeout(() => {
        if (sysHook === hook) sysHook = null;
        // any question may still be answered late, also a diagnosis probe: the next rig check waits it out
        checkQuietUntil = Date.now() + LATE_REPLY_MS;
        if (!sysHook) sysHook = swallow;
        setTimeout(() => { if (sysHook === swallow) sysHook = null; }, LATE_REPLY_MS);
        resolve(null);
      }, ms);
      const hook = (d: Uint8Array, p: MIDIInput): void => {
        if (d[1] === 0 && d[2] === 0x20 && d[3] === 0x33 && d[6] === fn && addr.every((b, k) => d[7 + k] === b)) {
          clearTimeout(t);
          sysHook = null;
          const st = 7 + addr.length;
          const e = d.indexOf(0, st);
          resolve({ text: String.fromCharCode(...d.slice(st, e < 0 ? d.length - 1 : e)), port: p });
        }
      };
      sysHook = hook;
      asked = { at: Date.now(), changes: rigChanges, breaks: linkBreaks };
      try {
        out(req);
      } catch (e) {
        const err = e as Error;
        lastSendErr = err.name + ': ' + err.message;
        clearTimeout(t);
        if (sysHook === hook) sysHook = null;
        resolve(null);
      }
    });
  }

  // Position from what the Stage reports itself: CC47 = performance (may only be a preselect), CC50-54 = slot loaded
  let prePerf: number | null = null;
  let posFrom = '';
  /** The Stage reported that a preselected performance was dealt with (CC47 with 127). */
  let preselectDone = false;
  let act: { perf: number | null; slot: number | null } = { perf: null, slot: null };
  const posLabel = (pf: number, sl: number): string => `Performance ${pf + 1}, slot ${sl}`;
  /** The Stage reported a rig change by itself at least once (UI to MIDI is on). */
  let sawRigMsg = false;
  /** The channel (1 to 16) the Stage reported a performance or slot on: its MIDI Global Channel. */
  let ownChannel = 0;
  /** What to say when no question is answered. On another global channel than 1, a Kemper still changes rig but takes no
   *  SysEx: https://forum.kemper-amps.com/forum/thread/54567-kemper-reagiert-nicht-mehr-auf-midi-rohdaten-hex-code/ */
  const channelHint = (): string => (ownChannel > 1 ? t('kemper.channelHint', { channel: ownChannel }) : '');
  function trackPos(d: Uint8Array): void {
    if ((d[0] & 0xf0) !== 0xb0) return;
    if (d[1] === 47 || (d[1] >= 50 && d[1] <= 54)) ownChannel = (d[0] & 0x0f) + 1;
    if (d[1] === 47 && d[2] === 127) preselectDone = true;
    if (d[1] === 47 && d[2] < 125) prePerf = d[2];
    if (d[1] >= 50 && d[1] <= 54 && d[2] > 0 && prePerf != null) {
      act = { perf: prePerf, slot: d[1] - 49 };
      sawRigMsg = true;
      host.changed();
    }
  }

  /** The rig TonePair last confirmed, when, and how (shown to the user). Live writes re-check it (#40). */
  let confirmed: { name: string; at: number; level: string; input: MIDIInput | undefined; output: string } | null = null;
  /** Position and performance-name checks cannot tell the slot from the name: they need the Stage's own slot message. */
  const needsSlotMessage = (): boolean => nameMethod.key === 'pos' || nameMethod.key === 'perf47';

  /** How the active rig is confirmed, in words. */
  function confirmLevel(name: string, current: boolean): string {
    if (nameMethod.key === 'pos') return t('kemper.level.pos');
    if (nameMethod.key === 'perf47') return t(current ? 'kemper.level.perfOnly' : 'kemper.level.perfSlot');
    const how = t(nameMethod.key === 'slot47' ? 'kemper.level.slot' : 'kemper.level.rig');
    return rigs.filter((r) => r.name === name).length > 1 ? t('kemper.level.duplicate', { how }) : how;
  }

  async function getRigName(): Promise<string | null> {
    if (nameMethod.key === 'pos') {
      asked = { at: Date.now(), changes: rigChanges, breaks: linkBreaks };
      return act.perf != null ? posLabel(act.perf, act.slot as number) : null;
    }
    const r = await askString(buildReq(nameMethod.key, nameMethod.h ?? 0), 900, true);
    // a scan takes the input that answers; a pinned check (load, live, send) never changes the chosen input
    if (r && r.port && !pinned && r.port.id !== host.route().input) host.useInput(r.port.id);
    if (r && rigChanges !== asked.changes) throw new Error(t('kemper.rigChangedDuringCheck'));
    if (r && linkBreaks !== asked.breaks) throw new Error(t('kemper.linkBroken'));
    return r ? r.text : null;
  }

  /** Loads the rig you chose and checks it by its name. */
  async function prepareTarget(): Promise<string> {
    const v = host.route().rig;
    if (!v) throw new Error(t('kemper.pickFirst'));
    if (!access || !access.inputs.size) {
      throw new Error(
        t('kemper.noInput'),
      );
    }
    armed = false;
    // The rig list stays usable while a rig loads: a rig, port or channel chosen meanwhile is not the one checked here.
    const choice = (): string => JSON.stringify(host.route());
    const chosen = choice();
    // only the selected input may confirm the rig: another device answering with the same name proves nothing
    const input = access.inputs.get(host.route().input);
    if (!input) throw new Error(t('kemper.pickInput'));
    let want: string | null | undefined = null;
    if (v !== 'current') {
      const [pf, sl] = v.split(':').map(Number);
      want = rigs.find((r) => r.perf === pf && r.slot === sl)?.name;
      // The position must come from the Stage itself: forget what it said before (also a performance it announced
      // without a slot), then select.
      const before = act;
      if (needsSlotMessage()) {
        act = { perf: null, slot: null };
        prePerf = null;
        preselectDone = false;
      }
      await selectRig(pf, sl);
      await sleep(700);
      if (needsSlotMessage()) {
        // A real Stage reports no slot when the chosen one is active already: only the performance, and then that the
        // preselection is over. That counts when the slot it reported last on this input is the chosen one.
        const stayed = (): boolean => act.slot === null && prePerf === pf && preselectDone && before.perf === pf && before.slot === sl;
        await waitFor(() => act.slot !== null || stayed(), 1000);
        if (stayed()) act = before;
      }
      if (needsSlotMessage() && (act.perf !== pf || act.slot !== sl)) {
        throw new Error(
          t('kemper.noSlotMessage', { pos: posLabel(pf, sl) }),
        );
      }
      if (nameMethod.key === 'pos') want = posLabel(pf, sl);
    }
    const was = pinned;
    pinned = input;
    let n: string | null;
    try {
      n = await getRigName();
    } finally {
      pinned = was;
    }
    if (n == null && nameMethod.key === 'pos') {
      throw new Error(
        t('kemper.unknownRig'),
      );
    }
    if (n == null) {
      throw new Error([t('kemper.noReplyRig'), channelHint()].filter(Boolean).join(' '));
    }
    if (want != null && n !== want) throw new Error(t('kemper.wrongRig', { active: n, wanted: want }));
    if (choice() !== chosen) {
      throw new Error(t('kemper.changedWhileLoading'));
    }
    if (needsSlotMessage() && v !== 'current' && (act.perf !== +v.split(':')[0] || act.slot !== +v.split(':')[1])) {
      throw new Error(t('kemper.otherPosition'));
    }
    confirmed = {
      name: n, at: asked.at, level: confirmLevel(n, v === 'current'),
      input, output: host.route().output,
    };
    armed = true;
    return n;
  }

  // Live writes (#40): the Stage only reports a rig change with UI to MIDI on, so a footswitch change could otherwise
  // go unnoticed. A live write waits until the active rig was confirmed less than CONFIRM_MS ago; if not, the rig name
  // is asked first, on the input the rig was confirmed on, and another name or no answer stops live editing. Writes
  // that arrive meanwhile are held, the newest value per parameter. With the position or performance-name methods the
  // app cannot ask the Stage which slot is active, so live editing is not offered there.
  // Writes also go out at most every LIVE_GAP_MS, the newest value per parameter (#29): a knob drag gives a value per
  // pixel, and a write for each would flood the Stage's MIDI input. The last value of a drag always goes out.
  const CONFIRM_MS = 2000;
  const LIVE_GAP_MS = 40;
  const heldWrites = new Map<number, { page: number; num: number; x: number }>();
  let confirmingLive = false;
  let lastLiveFlush = 0;
  let liveTimer: ReturnType<typeof setTimeout> | undefined;

  function liveWrite(page: number, num: number, x: number): void {
    if (!armed || busy || !host.live()) return;
    if (needsSlotMessage()) {
      host.stopLive();
      heldWrites.clear();
      host.sendStatus(t('kemper.liveNeedsName'), 'err');
      return;
    }
    heldWrites.set(address(page, num), { page, num, x });
    if (liveTimer) return; // the next flush takes the newest value
    flushAt(lastLiveFlush + LIVE_GAP_MS);
  }

  function flushAt(at: number): void {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => {
      liveTimer = undefined;
      void flushLiveWrites();
    }, Math.max(0, at - Date.now()));
  }

  async function flushLiveWrites(): Promise<void> {
    if (confirmingLive) return; // the running check sends the held writes
    if (!heldWrites.size) return;
    if (!confirmed || Date.now() - confirmed.at > CONFIRM_MS) {
      confirmingLive = true;
      let ok = false;
      try {
        ok = await reconfirm();
      } finally {
        confirmingLive = false;
      }
      if (!ok) {
        heldWrites.clear();
        return;
      }
    }
    // live editing may have been switched off, or a send or scan started, while the Stage answered
    if (!armed || busy || !host.live()) {
      heldWrites.clear();
      return;
    }
    const writes = [...heldWrites.values()];
    heldWrites.clear();
    lastLiveFlush = Date.now();
    // a new effect type loads that effect's defaults: the other settings of its slot wait TYPE_MS for the next flush,
    // which checks the rig again if needed
    const typed = new Set(writes.filter((w) => w.num === TYPE_PARAM).map((w) => w.page));
    try {
      for (const w of writes) {
        if (typed.has(w.page) && w.num !== TYPE_PARAM) heldWrites.set(address(w.page, w.num), w);
        else write(w.page, w.num, w.x);
      }
    } catch (e) {
      heldWrites.clear();
      warnChanged(t('kemper.liveStopped', { error: (e as Error).message }));
      return;
    }
    host.tellChange('other'); // it does not play the tone that was sent any more
    if (heldWrites.size) flushAt(lastLiveFlush + TYPE_MS);
  }

  async function reconfirm(): Promise<boolean> {
    const c = confirmed;
    if (!c) return false;
    // only the Stage the rig was confirmed on may answer, on the same output
    if (!c.input || c.input.state !== 'connected' || host.route().output !== c.output) {
      warnChanged(t('kemper.linkChanged'));
      return false;
    }
    pinned = c.input;
    let n: string | null;
    try {
      n = await getRigName();
    } catch (e) {
      warnChanged((e as Error).message);
      return false;
    } finally {
      if (!sending) pinned = undefined;
    }
    if (!armed || busy) return false;
    if (n !== c.name) {
      warnChanged(n == null ? t('kemper.checkNoAnswer') : t('kemper.nowRig', { active: n, wanted: c.name }));
      return false;
    }
    c.at = asked.at;
    return true;
  }

  /** A send, scan, diagnosis or rig choice starts only when a live rig check is done: they share one reply handler.
   *  False if it is still running after 3 s: then the action does not start. */
  const liveCheckDone = (): Promise<boolean> => waitFor(() => !confirmingLive, 3000);

  let busy = false;
  let sending = false;
  /** A new effect type loads that effect's defaults: the Stage needs this long before its parameters follow. */
  const TYPE_MS = 150;
  let pinned: MIDIInput | undefined;
  let pinnedOut: MIDIOutput | undefined;
  let waiting: { item: Setting; finish: (value: number) => void } | undefined;
  const observed = new Map<number, number>();
  const address = (page: number, num: number) => page * 128 + num;

  /** Forgets what was written and read back, and its report on the page. */
  function clearCheck(): void {
    observed.clear();
    host.clearReport();
    if (!sending) host.sendStatus('');
  }

  function warnChanged(message: string): void {
    armed = false;
    host.stopLive();
    clearCheck();
    host.sendStatus(t('kemper.checkAgain', { message }), 'err');
    host.changed();
  }

  function readValue(item: Setting): Promise<number | null> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        waiting = undefined;
        resolve(null);
      }, 350);
      waiting = { item, finish(value) {
        clearTimeout(timer);
        waiting = undefined;
        resolve(value);
      }};
      try {
        out(query(item, header()));
      } catch (e) {
        clearTimeout(timer);
        waiting = undefined;
        reject(e);
      }
    });
  }

  /** Writes the plan to the chosen rig and reads every setting back. The rig is loaded and checked by name first, and
   *  checked again after the writes and at the end; anything else that changes meanwhile stops it. */
  async function send(plan: Setting[]): Promise<void> {
    if (busy) return;
    busy = sending = true;
    host.changed();
    armed = false;
    heldWrites.clear();
    clearCheck();
    host.sendStarted();
    // the target and ports of the click: taken before waiting, since a port change can still move the (locked) port
    // choices while the send waits for a running live check
    const original = JSON.stringify(host.route());
    const output = access?.outputs.get(host.route().output);
    const input = access?.inputs.get(host.route().input);
    let written = 0;
    try {
      if (!(await liveCheckDone())) throw new Error(t('kemper.checkBusy'));
      pinnedOut = output;
      pinned = input;
      if (!output || !input) throw new Error(t('kemper.pickPorts'));
      const guard = () => {
        if (!armed || original !== JSON.stringify(host.route()) || access?.inputs.get(host.route().input) !== input ||
            access?.outputs.get(host.route().output) !== output || input.state !== 'connected' || output.state !== 'connected') {
          throw new Error(t('kemper.stopped'));
        }
      };
      if (input.state !== 'connected' || output.state !== 'connected') throw new Error(t('kemper.noConn'));
      host.sendStatus(t('kemper.checking'));
      const target = await prepareTarget();
      if (!target.trim()) throw new Error(t('kemper.emptyName'));
      const checkRig = async () => {
        guard();
        const name = await getRigName();
        guard();
        if (name !== target) throw new Error(t('kemper.rigLost'));
        if (confirmed) confirmed.at = asked.at;
      };
      for (const item of plan) {
        guard();
        observed.set(address(item.page, item.num), item.expected);
        written++;
        write(item.page, item.num, item.expected);
        await sleep(item.num === TYPE_PARAM ? TYPE_MS : 15);
      }
      await checkRig();
      const results: Result[] = [];
      const read = async (item: Setting) => {
        guard();
        if (!access?.sysexEnabled) return null;
        const value = await readValue(item);
        guard();
        return value;
      };
      const retry = async (item: Setting) => {
        await checkRig();
        guard();
        observed.set(address(item.page, item.num), item.expected);
        write(item.page, item.num, item.expected);
        if (item.num !== TYPE_PARAM) {
          await sleep(50);
          return;
        }
        // the type loaded its defaults again: send the other settings of its slot once more
        await sleep(TYPE_MS);
        for (const x of plan) {
          if (x.page !== item.page || x.num === TYPE_PARAM) continue;
          guard();
          write(x.page, x.num, x.expected);
          await sleep(15);
        }
      };
      for (const item of plan) {
        host.progress?.(results.length + 1, plan.length);
        host.sendStatus(t('kemper.readBack', { i: results.length + 1, n: plan.length, label: item.label }));
        const r = await verify(item, { read, retry, canRetry: nameMethod.key === 'rig43' || nameMethod.key === 'slot47' });
        if (r.actual === null) observed.delete(address(r.page, r.num));
        else observed.set(address(r.page, r.num), r.actual);
        results.push(r);
      }
      await checkRig();
      host.sendReport({ target, via: confirmed?.level ?? '', results });
    } catch (e) {
      warnChanged((e as Error).message);
      host.sendStopped(written, plan.length);
    } finally {
      pinned = undefined;
      pinnedOut = undefined;
      sending = busy = false;
    }
  }

  /** The page filled its port choices again, after `was` was chosen: what is still known about the Stage over them. */
  function portsChanged(was: { input: string; output: string }): void {
    if (!access) return;
    const now = host.route();
    // what the Stage said about its position belongs to that input while it stays connected
    const cur = access.inputs.get(now.input);
    if (!cur || cur.state !== 'connected' || cur.id !== posFrom) forgetPosition(cur?.state === 'connected' ? cur.id : '');
    // a chosen port that went away or was replaced: whatever was asked over it is no longer known to be answered by it
    const gone = (id: string, ports: MIDIInputMap | MIDIOutputMap): boolean => !!id && ports.get(id)?.state !== 'connected';
    if (gone(was.input, access.inputs) || gone(was.output, access.outputs) || (was.input && was.input !== now.input) || (was.output && was.output !== now.output)) {
      linkBreaks++;
      host.tellChange('link');
    }
    if (armed && (was.input !== now.input || was.output !== now.output ||
        access.inputs.get(was.input)?.state !== 'connected' || access.outputs.get(was.output)?.state !== 'connected')) warnChanged(t('kemper.portChanged'));
    listen();
  }

  /** The position the Stage reported counts for one input only. */
  function forgetPosition(input: string): void {
    act = { perf: null, slot: null };
    prePerf = null;
    ownChannel = 0;
    posFrom = input;
  }

  /** No answer to the first name question of a scan: tries the other product types and the slot name, and keeps the one
   *  that is answered, with the name. Not the performance name: that is the same for all five slots. */
  async function findNameMethod(): Promise<string | null> {
    const before = nameMethod;
    for (const key of ['rig43', 'slot47']) {
      for (const h of HEADERS.keys()) {
        if (!scanning) return null;
        if (key === before.key && h === (before.h ?? 0)) continue; // asked twice already
        if (!(await askString(buildReq(key, h), 1000))) continue;
        // it can be the late answer to an earlier question, which looks the same: ask again when it is quiet
        nameMethod = { key, h };
        const name = await getRigName();
        if (name != null) return name;
        nameMethod = before;
      }
    }
    return null;
  }

  /** Selects every rig of these performances (0-based) and asks its name. Returns the error that ended it, or null.
   *  It may change `nameMethod`, when the Kemper only answers another question. */
  async function scan(from: number, to: number, found: (rig: Rig) => void): Promise<Error | null> {
    armed = false;
    scanning = true;
    rigs = [];
    const heard = received;
    try {
      for (let pf = from; pf <= to && scanning; pf++) {
        for (let sl = 1; sl <= 5 && scanning; sl++) {
          await selectRig(pf, sl);
          await sleep(450);
          let n = await getRigName();
          if (n != null && rigs.length && n === rigs[rigs.length - 1].name) {
            await sleep(400);
            n = await getRigName();
          }
          // one answer can get lost or come late: ask once more, and on the first rig also in the other ways
          if (n == null && scanning) n = await getRigName();
          if (n == null && scanning && !rigs.length) {
            host.scanStatus(t('kemper.scanOtherWays'));
            n = await findNameMethod();
          }
          if (n == null && !scanning) break; // stopped meanwhile
          if (n == null) throw new Error(received === heard ? t('kemper.scanNothingBack') : [t('kemper.scanNoReply'), channelHint()].filter(Boolean).join(' '));
          const rig = { perf: pf, slot: sl, name: n };
          rigs.push(rig);
          found(rig);
        }
      }
      return null;
    } catch (e) {
      return e as Error;
    } finally {
      scanning = false;
    }
  }

  /** The rigs of these performances by number, for a Stage whose names can't be read. */
  function listByPosition(from: number, to: number): void {
    rigs = [];
    for (let pf = from; pf <= to; pf++) for (let sl = 1; sl <= 5; sl++) rigs.push({ perf: pf, slot: sl, name: posLabel(pf, sl) });
  }

  /** For the diagnosis: asks the active rig's name in every known way until one is answered. `tried` hears each try. */
  async function probeNames(tried: (key: string, header: number[], answer: { text: string; port: MIDIInput } | null) => void): Promise<Probe> {
    listen();
    lastSendErr = '';
    seen = {};
    rawLog = [];
    let hit: Probe['hit'] = null;
    outer: for (const key of Object.keys(NAMEQ)) {
      for (const h of HEADERS.keys()) {
        const a = await askString(buildReq(key, h), 1000);
        tried(key, [...HEADERS[h]], a);
        if (a) {
          host.useInput(a.port.id);
          hit = { key, h, name: a.text };
          break outer;
        }
      }
    }
    const raw = rawLog;
    rawLog = null;
    return { hit, raw, seen, sendError: lastSendErr };
  }

  return {
    get access() { return access; },
    set access(a: MIDIAccess | null) {
      // a second "connect" gives new port objects for the same ports: the old ones must not report everything twice
      if (access && access !== a) {
        access.onstatechange = null;
        access.inputs.forEach((p) => { p.onmidimessage = null; });
      }
      access = a;
    },
    get rigs() { return rigs; },
    get nameMethod() { return nameMethod; },
    set nameMethod(m: NameMethod) { nameMethod = m; },
    /** The chosen rig was loaded and checked, and nothing changed since. */
    get armed() { return armed; },
    disarm() { armed = false; },
    /** A send, scan, diagnosis or rig choice runs; the page sets it around its own actions. */
    get busy() { return busy; },
    set busy(b: boolean) { busy = b; },
    get sending() { return sending; },
    stopScan() { scanning = false; },
    /** The Stage reported a rig change by itself at least once (UI to MIDI is on). */
    get sawRigMsg() { return sawRigMsg; },
    /** How the rig was confirmed last, in words. */
    get via() { return confirmed?.level ?? ''; },
    /** Live changes that wait for a rig check or their turn. */
    get livePending() { return confirmingLive || heldWrites.size > 0; },
    dropLive() { heldWrites.clear(); },
    needsSlotMessage, channelHint, liveCheckDone, liveWrite, prepareTarget, send, clearCheck, portsChanged, forgetPosition, scan, listByPosition, probeNames,
  };
}

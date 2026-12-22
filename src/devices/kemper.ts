// Kemper Profiler Stage over Web MIDI: ports, NRPN/SysEx parameter writes, rig names, rig scan and diagnosis.
// ToneMatch only writes to the rig you chose, after checking by its name that it is the active rig.

import { t, type Key } from '../i18n/index.ts';
import { $, $btn, $in, $sel, esc, notifyTop, setStatus, sleep, store, waitFor } from '../lib/dom.ts';
import { parameter, query, settings, slotError, to14, verify, type Result, type Setting } from './kemper-check.ts';
import { clearReport, hasReport, sendReset, sendStarted, sendStopped, showReport, tellChange } from '../ui/verification.ts';
import { APP, IOS } from '../lib/env.ts';
import { app, fxType, on, vals } from '../state.ts';
import { CATS, isCategory, type Category } from '../tone/data.ts';
import { G, SLOT, TYPE_PARAM, type SlotName } from '../tone/params.ts';
import { matchRigs } from '../tone/rigs.ts';
import type { Device } from './device.ts';

// No Web MIDI: iPhone/iPad (Safari has none, and every browser on iOS uses Safari), Firefox without permission.
// Searching, the suggested tone, "Remember for artist" and the tone analysis still work; only sending does not.
const noMidi = (): string => t(IOS ? 'kemper.noMidiIos' : 'kemper.noMidi');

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
let sysHook: ((d: Uint8Array, port: MIDIInput) => void) | null = null;
let rawLog: string[] | null = null;
let lastSendErr = '';

/** Effect slot chosen per movable group (drive, cmp, mod). */
const SC: Record<string, SlotName> = store.get('slots', { drive: 'A', cmp: 'B', mod: 'MOD' });
export const slotOf = (g: string): SlotName | undefined => SC[g] || G[g].slot;
export function setSlot(g: string, slot: SlotName): void {
  SC[g] = slot;
  store.set('slots', SC);
}
const pageOf = (g: string): number => G[g].pg || SLOT[slotOf(g) as SlotName];

const hex2 = (d: ArrayLike<number>): string => Array.from(d, (b) => b.toString(16).padStart(2, '0')).join(' ');

function fillPorts(): void {
  if (!access) return;
  // keep the earlier choice (statechange also fires when a port is opened)
  const po = $sel('outSel').value;
  const pi = $sel('inSel').value;
  const o = [...access.outputs.values()];
  const i = [...access.inputs.values()];
  setStatus(
    'midiStatus',
    o.length
      ? t('kemper.ports', { outs: o.map((p) => p.name).join(', '), ins: i.map((p) => p.name).join(', ') || t('common.none') })
      : t(APP ? 'kemper.noPortsApp' : 'kemper.noPorts'),
    o.length ? 'ok' : 'err',
  );
  $('outSel').innerHTML = o.map((p) => `<option value="${esc(p.id)}">${esc(p.name || '?')}</option>`).join('') || `<option value="">${t('common.none')}</option>`;
  $('inSel').innerHTML = `<option value="">${t('common.none')}</option>` + i.map((p) => `<option value="${esc(p.id)}">${esc(p.name || '?')}</option>`).join('');
  const k = o.find((p) => /kemper|profiler/i.test(p.name ?? ''));
  if (o.some((p) => p.id === po)) $sel('outSel').value = po;
  else if (k) $sel('outSel').value = k.id;
  const ki = i.find((p) => /kemper|profiler/i.test(p.name ?? ''));
  if (pi && i.some((p) => p.id === pi)) $sel('inSel').value = pi;
  else if (ki) $sel('inSel').value = ki.id;
  else if (i.length === 1) $sel('inSel').value = i[0].id;
  // what the Stage said about its position belongs to that input while it stays connected
  const cur = access.inputs.get($sel('inSel').value);
  if (!cur || cur.state !== 'connected' || cur.id !== posFrom) {
    act = { perf: null, slot: null };
    prePerf = null;
    posFrom = cur?.state === 'connected' ? cur.id : '';
  }
  // a chosen port that went away or was replaced: whatever was asked over it is no longer known to be answered by it
  const gone = (id: string, ports: MIDIInputMap | MIDIOutputMap): boolean => !!id && ports.get(id)?.state !== 'connected';
  if (gone(pi, access.inputs) || gone(po, access.outputs) || (pi && pi !== $sel('inSel').value) || (po && po !== $sel('outSel').value)) {
    linkBreaks++;
    tellChange('link');
  }
  if (armed && (pi !== $sel('inSel').value || po !== $sel('outSel').value ||
      access.inputs.get(pi)?.state !== 'connected' || access.outputs.get(po)?.state !== 'connected')) warnChanged(t('kemper.portChanged'));
  listen();
}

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
  const sel = p.id === $sel('inSel').value;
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
        tellChange('other');
      }
    }
  }
  const cc = (d[0] & 0xf0) === 0xb0;
  const rigCC = cc && (d[1] === 47 || (d[1] >= 50 && d[1] <= 54 && d[2] > 0));
  // the Stage reporting the rig this app just selected (same performance, same slot) is its echo, not a change
  const own = !!echo && Date.now() < echo.until && cc &&
    ((d[1] === 47 && d[2] === echo.perf) || (d[1] >= 50 && d[1] <= 54 && d[1] - 49 === echo.slot));
  if (sel && ((d[0] & 0xf0) === 0xc0 || (rigCC && !own))) {
    rigChanges++;
    if (!busy) tellChange('target'); // a scan or a send that runs deals with it itself
    if (armed) {
      warnChanged(t('kemper.rigChanged'));
      setStatus('scanSt', t('kemper.rigSwitched'), 'err');
    }
  }
  $('mon').textContent = ('[' + p.name + '] ' + hex2(d) + '\n' + $('mon').textContent)
    .split('\n')
    .slice(0, 60)
    .join('\n');
}

function out(data: number[]): void {
  const p = access && access.outputs.get($sel('outSel').value);
  if (!p) throw new Error(t('kemper.noOutput'));
  if (sending && (p !== pinnedOut || p.state !== 'connected' || pinned?.state !== 'connected')) {
    throw new Error(t('kemper.connChanged'));
  }
  p.send(data);
}

const chn = (): number => Math.min(15, Math.max(0, (+$in('ch').value || 1) - 1));
function write(page: number, num: number, x: number): void {
  const hi = x >> 7;
  const lo = x & 127;
  if ($sel('proto').value === 'sysex') out([0xf0, 0x00, 0x20, 0x33, 0x02, 0x7f, 0x01, 0x00, page, num, hi, lo, 0xf7]);
  else {
    const c = 0xb0 | chn();
    out([c, 99, page]);
    out([c, 98, num]);
    out([c, 6, hi]);
    out([c, 38, lo]);
  }
}

// ---------- Rigs ----------

interface Rig {
  perf: number;
  slot: number;
  name: string;
}
let rigs: Rig[] = store.get('rigs', []);
let scanning = false;

// Ways to ask the active rig's name. Not every Stage/OS answers every question; the diagnosis finds the one that works.
const NAMEQ: Record<string, { t: Key; b: number[] }> = {
  rig43: { t: 'kemper.q.rig43', b: [0x43, 0, 0, 1] },
  slot47: { t: 'kemper.q.slot47', b: [0x47, 0, 0, 0, 0, 0, 1] },
  perf47: { t: 'kemper.q.perf47', b: [0x47, 0, 0, 0, 1, 0, 0] },
};
const HDR = [
  [2, 0x7f],
  [0, 0],
];
/** key 'pos' = recognise the rig by its position (performance/slot) */
type NameMethod = { key: string; h?: number };
let nameMethod: NameMethod = store.get('nameMethod', { key: 'rig43', h: 0 });
const buildReq = (key: string, h: number): number[] => [0xf0, 0, 0x20, 0x33, ...HDR[h], ...NAMEQ[key].b, 0xf7];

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
let act: { perf: number | null; slot: number | null } = { perf: null, slot: null };
const posLabel = (pf: number, sl: number): string => `Performance ${pf + 1}, slot ${sl}`;
/** The Stage reported a rig change by itself at least once (UI to MIDI is on). */
let sawRigMsg = false;
function trackPos(d: Uint8Array): void {
  if ((d[0] & 0xf0) !== 0xb0) return;
  if (d[1] === 47 && d[2] < 125) prePerf = d[2];
  if (d[1] >= 50 && d[1] <= 54 && d[2] > 0 && prePerf != null) {
    act = { perf: prePerf, slot: d[1] - 49 };
    sawRigMsg = true;
    notifyTop();
  }
}

/** The rig ToneMatch last confirmed, when, and how (shown to the user). Live writes re-check it (#40). */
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
  if (r && r.port && !pinned && r.port.id !== $sel('inSel').value) $sel('inSel').value = r.port.id;
  if (r && rigChanges !== asked.changes) throw new Error(t('kemper.rigChangedDuringCheck'));
  if (r && linkBreaks !== asked.breaks) throw new Error(t('kemper.linkBroken'));
  return r ? r.text : null;
}

/** Loads the rig you chose and checks it by its name. */
async function prepareTarget(): Promise<string> {
  const v = $sel('rigSel').value;
  if (!v) throw new Error(t('kemper.pickFirst'));
  if (!access || !access.inputs.size) {
    throw new Error(
      t('kemper.noInput'),
    );
  }
  armed = false;
  // The rig list stays usable while a rig loads: a rig, port or channel chosen meanwhile is not the one checked here.
  const choice = (): string => ['rigSel', 'inSel', 'outSel', 'ch', 'proto'].map((id) => $in(id).value).join('|');
  const chosen = choice();
  // only the selected input may confirm the rig: another device answering with the same name proves nothing
  const input = access.inputs.get($sel('inSel').value);
  if (!input) throw new Error(t('kemper.pickInput'));
  let want: string | null | undefined = null;
  if (v !== 'current') {
    const [pf, sl] = v.split(':').map(Number);
    want = rigs.find((r) => r.perf === pf && r.slot === sl)?.name;
    // The position must come from the Stage itself: forget what it said before (also a performance it announced
    // without a slot), then select.
    if (needsSlotMessage()) {
      act = { perf: null, slot: null };
      prePerf = null;
    }
    await selectRig(pf, sl);
    await sleep(700);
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
    throw new Error(
      t('kemper.noReplyRig'),
    );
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
    input, output: $sel('outSel').value,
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
  if (!armed || busy || !$in('live').checked) return;
  if (needsSlotMessage()) {
    $in('live').checked = false;
    heldWrites.clear();
    setStatus('sendStatus', t('kemper.liveNeedsName'), 'err');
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
  if (!armed || busy || !$in('live').checked) {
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
  tellChange('other'); // it does not play the tone that was sent any more
  if (heldWrites.size) flushAt(lastLiveFlush + TYPE_MS);
}

async function reconfirm(): Promise<boolean> {
  const c = confirmed;
  if (!c) return false;
  // only the Stage the rig was confirmed on may answer, on the same output
  if (!c.input || c.input.state !== 'connected' || $sel('outSel').value !== c.output) {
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

function invalidateCheck(): void {
  if (sending) armed = false;
  if (hasReport()) clearCheck();
}

function clearCheck(): void {
  observed.clear();
  clearReport();
  if (!sending) setStatus('sendStatus', '');
}

function warnChanged(message: string): void {
  armed = false;
  $in('live').checked = false;
  clearCheck();
  setStatus('sendStatus', t('kemper.checkAgain', { message }), 'err');
  notifyTop();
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
      out(query(item));
    } catch (e) {
      clearTimeout(timer);
      waiting = undefined;
      reject(e);
    }
  });
}

function showResults(results: Result[], target: string): void {
  const ok = results.filter(r => r.actual === r.expected).length;
  const unknown = results.filter(r => r.actual === null).length;
  const wrong = results.length - ok - unknown;
  const retries = results.filter(r => r.retried).length;
  showReport(results.map(r => ({
    label: r.label, expected: String(r.expected), actual: r.actual === null ? null : String(r.actual),
    matches: r.actual === r.expected, retried: r.retried,
  })), t('kemper.rawNote'));
  setStatus('sendStatus', [
    t('kemper.sent', { rig: target, via: confirmed?.level ?? '', ok, total: results.length }),
    wrong ? t('kemper.differs', { n: wrong }) : '',
    unknown ? t('kemper.unconfirmed', { n: unknown }) : '',
    retries ? t('dev.retried', { n: retries }) : '',
    t('kemper.saveOnStage'),
  ].filter(Boolean).join(' '),
    wrong ? 'err' : unknown ? '' : 'ok');
}

async function sendAll(): Promise<void> {
  if (busy) return;
  busy = sending = true;
  notifyTop();
  armed = false;
  heldWrites.clear();
  clearCheck();
  sendStarted();
  const controls = ['devSel', 'rigSel', 'inSel', 'outSel', 'proto', 'ch', 'sendBtn', 'midiBtn', 'testBtn', 'scanBtn', 'selBtn', 'cat', 'gtr', 'live', 'saveBtn', 'matchBtn', 'autoRig'];
  const restore = controls.map(id => {
    const input = $in(id);
    const was = input.disabled;
    input.disabled = true;
    return () => { input.disabled = was; };
  });
  const locked = [$('backBtn'), $('groups'), $('catChips'), $('partChips'), $('gtrChips'), $('goBtn').closest('section')!, $('library'), $('play'), $('savedToggle'), $('rigList')];
  for (const element of locked) element.inert = true;
  // the target, ports and tone of the click: taken before waiting, since a port change can still move the
  // (locked) port choices while the send waits for a running live check
  const route = () => ['devSel', 'rigSel', 'inSel', 'outSel', 'proto', 'ch'].map(id => $in(id).value).join('|');
  const original = route();
  const output = access?.outputs.get($sel('outSel').value);
  const input = access?.inputs.get($sel('inSel').value);
  let plan: Setting[] = [];
  let written = 0;
  try {
    plan = settings(pageOf, vals, on, fxType); // refuses two blocks in one slot
    if (!(await liveCheckDone())) throw new Error(t('kemper.checkBusy'));
    pinnedOut = output;
    pinned = input;
    if (!output || !input) throw new Error(t('kemper.pickPorts'));
    const guard = () => {
      if (!armed || original !== route() || access?.inputs.get($sel('inSel').value) !== input ||
          access?.outputs.get($sel('outSel').value) !== output || input.state !== 'connected' || output.state !== 'connected') {
        throw new Error(t('kemper.stopped'));
      }
    };
    if (input.state !== 'connected' || output.state !== 'connected') throw new Error(t('kemper.noConn'));
    setStatus('sendStatus', t('kemper.checking'));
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
      setStatus('sendStatus', t('kemper.readBack', { i: results.length + 1, n: plan.length, label: item.label }));
      const r = await verify(item, { read, retry, canRetry: nameMethod.key === 'rig43' || nameMethod.key === 'slot47' });
      if (r.actual === null) observed.delete(address(r.page, r.num));
      else observed.set(address(r.page, r.num), r.actual);
      results.push(r);
    }
    await checkRig();
    showResults(results, target);
  } catch (e) {
    warnChanged((e as Error).message);
    sendStopped(written, plan.length);
  } finally {
    pinned = undefined;
    pinnedOut = undefined;
    sending = busy = false;
    for (const element of locked) element.inert = false;
    for (const reset of restore) reset();
    pickPending();
    notifyTop();
  }
}

/** Amps that fit a tone type, as said in the advice, for when no rig name fits. */
const AMP_HINT: Record<Category, Key> = {
  clean: 'kemper.amps.clean',
  edge: 'kemper.amps.edge',
  crunch: 'kemper.amps.crunch',
  rhythm_drive: 'kemper.amps.rhythm_drive',
  lead: 'kemper.amps.lead',
  high_gain: 'kemper.amps.high_gain',
};

/** Song and tone type the rig was last chosen for, and whether the user chose the rig themselves for it. */
let pickedFor = '';
let handPicked = false;
/** A suggestion or scan came in while the Stage was busy: choose the rig when it is free again. */
let pending = false;

function pickPending(): void {
  if (!pending) return;
  pending = false;
  autoPick();
}

function autoPick(): void {
  if (!$in('autoRig').checked || handPicked) return;
  if (busy) pending = true;
  else pickRig(false);
}

/** Fills the rig choice. With "Kies automatisch" on, the rig whose name fits the tone type best is chosen (not loaded).
 *  A rig the user chose stays until another song or tone type. */
export function fillRigSel(): void {
  const prev = $sel('rigSel').value;
  $('rigSel').innerHTML =
    `<option value="">${t('kemper.pickRig')}</option><option value="current">${t('kemper.currentRig')}</option>` +
    rigs.map((x) => `<option value="${x.perf}:${x.slot}">${esc(x.name)} (P${x.perf + 1}-${x.slot})</option>`).join('');
  if ([...$sel('rigSel').options].some((o) => o.value === prev)) $sel('rigSel').value = prev;
  const key = JSON.stringify([app.cur?.artist, app.cur?.song, $sel('cat').value]);
  if (key !== pickedFor) {
    pickedFor = key;
    handPicked = false;
  }
  autoPick();
}

/** Chooses the scanned rig whose name fits the current tone type best. Loading and the name check stay with
 *  "Laad gekozen rig" and "Stuur naar rig" (prepareTarget). */
function pickRig(asked: boolean): void {
  const cat = $sel('cat').value;
  if (!isCategory(cat) || $('result').hidden) {
    if (asked) setStatus('scanSt', t('kemper.searchFirst'), 'err');
    return;
  }
  if (!rigs.length) {
    if (asked) setStatus('scanSt', t('kemper.scanFirst'), 'err');
    return;
  }
  const best = matchRigs(rigs.map((r) => r.name), cat);
  if (!best.length) {
    const none = t('kemper.noMatch', { type: CATS[cat], hint: t(AMP_HINT[cat]) });
    setStatus('scanSt', none, asked ? 'err' : '');
    // chosen along with a suggestion: say it on the page too, the rig card is in the closed device sheet
    if (!asked && !$('sendStatus').textContent) setStatus('sendStatus', none);
    return;
  }
  const r = rigs[best[0].index];
  const value = r.perf + ':' + r.slot;
  const others = best.slice(1, 3).map((m) => '"' + rigs[m.index].name + '"');
  if ($sel('rigSel').value !== value) {
    $sel('rigSel').value = value;
    armed = false;
    invalidateCheck();
    notifyTop();
  }
  setStatus('scanSt', [
    t('kemper.matched', { type: CATS[cat], rig: r.name, words: best[0].words.join(', ') }),
    others.length ? t('kemper.alsoPossible', { list: others.join(', ') }) : '',
    t('kemper.loadOrSend'),
  ].filter(Boolean).join(' '), 'ok');
}

function renderRigs(): void {
  $('rigCount').textContent = rigs.length ? t('kemper.rigsSaved', { n: rigs.length }) : t('rig.notScanned');
  $('rigList').innerHTML = rigs
    .map(
      (x) =>
        `<div class="rigrow"><span style="width:54px">P${x.perf + 1}-${x.slot}</span><span style="flex:1">${esc(x.name)}</span><button class="alt" data-p="${x.perf}:${x.slot}">${t('kemper.choose')}</button></div>`,
    )
    .join('');
  $('rigList')
    .querySelectorAll<HTMLButtonElement>('[data-p]')
    .forEach((b) => {
      b.onclick = () => {
        $sel('rigSel').value = b.dataset.p as string;
        handPicked = true;
        armed = false;
        invalidateCheck();
        setStatus(
          'scanSt',
          t('kemper.chosen', { rig: (b.parentNode as HTMLElement).children[1].textContent ?? '' }),
        );
      };
    });
  fillRigSel();
}

async function scan(): Promise<void> {
  if (scanning) {
    scanning = false;
    return;
  }
  const st = 'scanSt';
  if (!access || !access.inputs.size) {
    setStatus(
      st,
      t('kemper.connectFirst'),
      'err',
    );
    return;
  }
  const from = Math.max(0, +$in('pFrom').value - 1);
  const to = Math.max(from, +$in('pTo').value - 1);
  if (nameMethod.key === 'pos') {
    rigs = [];
    for (let pf = from; pf <= to; pf++) for (let sl = 1; sl <= 5; sl++) rigs.push({ perf: pf, slot: sl, name: posLabel(pf, sl) });
    store.set('rigs', rigs);
    renderRigs();
    pending = false; // rigs without names: nothing to match
    setStatus(st, t('kemper.byNumber'), 'ok');
    return;
  }
  armed = false;
  scanning = true;
  let failed = false;
  rigs = [];
  $(st).className = 'status';
  $('scanBtn').textContent = t('kemper.stopScan');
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
        if (n == null) throw new Error(t('kemper.scanNoReply'));
        rigs.push({ perf: pf, slot: sl, name: n });
        $(st).textContent = `Performance ${pf + 1}, slot ${sl}: ${n}`;
      }
    }
    $(st).className = 'status ok';
  } catch (e) {
    failed = true;
    setStatus(st, (e as Error).message, 'err');
  }
  scanning = false;
  $('scanBtn').textContent = t('rig.scan');
  store.set('rigs', rigs);
  renderRigs();
  if (failed) pending = false; // keep the error on the page
}

// ---------- Diagnosis: walks through every possible cause and says what is wrong ----------


/** What to check when the Stage gives no answer or no port: shown by the diagnosis. */
function checklist(add: (ok: boolean | null, text: string) => void): void {
  add(null, t(APP ? 'diag.directionTestApp' : 'diag.directionTest'));
  add(null, t(APP ? 'diag.checklistApp' : 'diag.checklist'));
}

async function diagnose(): Promise<void> {
  const st = 'midiStatus';
  const L: string[] = [];
  const add = (ok: boolean | null, t: string) => {
    L.push((ok === true ? '✔ ' : ok === false ? '✖ ' : '• ') + t);
    $('diag').textContent = L.join('\n');
  };
  ($('diagBox') as HTMLDetailsElement).open = true;
  $btn('testBtn').disabled = true;
  setStatus(st, t('diag.running'));
  try {
    if (!window.isSecureContext) {
      add(false, t('diag.insecure'));
    }
    if (window.top !== window) {
      add(null, t('diag.iframe'));
    }
    if (!navigator.requestMIDIAccess) {
      add(false, noMidi());
      return;
    }
    try {
      const p = await navigator.permissions.query({ name: 'midi', sysex: true } as PermissionDescriptor);
      add(
        p.state === 'granted' ? true : p.state === 'denied' ? false : null,
        t('diag.sysexPermission', { state: p.state }) + (p.state === 'denied' ? ' ' + t('diag.sysexDenied') : ''),
      );
    } catch {
      /* permission query not supported */
    }
    if (!access) {
      try {
        access = await navigator.requestMIDIAccess({ sysex: true });
        access.onstatechange = fillPorts;
        fillPorts();
      } catch (e) {
        add(false, t('diag.accessDenied', { error: (e as Error).message }));
        return;
      }
    }
    const a = access;
    const o = [...a.outputs.values()];
    const i = [...a.inputs.values()];
    add(o.length > 0, t('diag.outputs', { list: o.map((p) => p.name).join(', ') || t('common.none') }));
    add(i.length > 0, t('diag.inputs', { list: i.map((p) => p.name).join(', ') || t('common.none') }));
    if (!o.length || !i.length) {
      add(false, t('diag.noPort'));
      checklist(add);
      return;
    }
    if (!o.some((p) => /kemper|profiler/i.test(p.name ?? ''))) {
      add(null, t('diag.noKemperName'));
    }
    add(
      null,
      t('diag.system') + ' ' +
        (navigator.userAgentData?.platform || navigator.platform) +
        ', ' +
        (navigator.userAgentData?.brands
          ?.map((b) => b.brand + ' ' + b.version)
          .filter((x) => !/Not/.test(x))
          .join(', ') || navigator.userAgent.slice(0, 60)),
    );
    for (const port of [...o, ...i] as MIDIPort[]) {
      const kind = t(port.type === 'output' ? 'diag.kindOut' : 'diag.kindIn');
      try {
        await port.open();
        add(port.connection === 'open', t('diag.portOpen', { port: String(port.name), kind, connection: port.connection, state: port.state }));
      } catch (e) {
        const err = e as Error;
        add(false, t('diag.portFailed', { port: String(port.name), kind, name: err.name, message: err.message }));
      }
    }
    listen();
    lastSendErr = '';
    add(a.sysexEnabled !== false, t('diag.sysexInConn', { state: a.sysexEnabled ? t('common.on') : t('diag.sysexOff') }));
    seen = {};
    let hit: { key: string; h: number; n: string } | null = null;
    rawLog = [];
    outer: for (const key of Object.keys(NAMEQ)) {
      for (const h of [0, 1]) {
        const r = await askString(buildReq(key, h), 1000);
        add(r != null, `${t('diag.nameTry', { query: t(NAMEQ[key].t), header: hex2(HDR[h]), result: r ? t('diag.answered', { text: r.text, port: r.port.name ?? '' }) : t('common.noAnswer') })}`);
        if (r) {
          $sel('inSel').value = r.port.id;
          hit = { key, h, n: r.text };
          break outer;
        }
      }
    }
    const raw = rawLog;
    rawLog = null;
    add(null, t('diag.sysexSeen', { list: raw.length ? '\n    ' + raw.slice(0, 12).join('\n    ') : t('common.none') }));
    if (lastSendErr) add(false, t('diag.sendError', { error: lastSendErr }));
    const other = Object.entries(seen)
      .map(([id, c]) => `${a.inputs.get(id)?.name || id}: ${c}`)
      .join(', ');
    add(null, t('diag.received', { list: other || t('diag.noMessage') }));
    if (hit) {
      nameMethod = { key: hit.key, h: hit.h };
      store.set('nameMethod', nameMethod);
      setStatus(st, t('diag.bothWays', { rig: hit.n, via: t(NAMEQ[hit.key].t) }), 'ok');
      add(sawRigMsg || null, t(sawRigMsg ? 'diag.rigMsgs' : 'diag.noRigMsgs'));
      return;
    }
    // the fallback needs the Stage to send something back; with nothing at all it would only fail later
    if (other) {
      nameMethod = { key: 'pos' };
      store.set('nameMethod', nameMethod);
      add(true, t('diag.fallback'));
      setStatus(st, t('diag.fallbackStatus'), 'ok');
      return;
    }
    setStatus(st, t('diag.nothingBack'), 'err');
    checklist(add);
  } catch (e) {
    setStatus(st, (e as Error).message, 'err');
  } finally {
    $btn('testBtn').disabled = false;
  }
}

export const kemper: Device = {
  id: 'kemper',
  name: 'Kemper Profiler Stage',
  short: 'Stage',
  sendTo: 'Kemper',
  get blurb() { return t('dev.kemper.blurb'); },
  pill: 'Kemper',
  get sendLabel() { return t('send.rig'); },
  statusId: 'midiStatus',
  audioMatch: /kemper|profiler/i,
  get audioHint() { return t('kemper.audioHint'); },
  canSend: () => !!navigator.requestMIDIAccess,
  link: () => {
    if (!navigator.requestMIDIAccess) return 'none';
    if (access?.outputs.get($sel('outSel').value)?.state !== 'connected') return 'off';
    return $sel('rigSel').value ? 'ready' : 'target';
  },
  steps: () => [
    { title: t('kemper.step1'), body: t(APP ? 'kemper.step1App' : 'kemper.step1b') },
    { title: t('kemper.step2'), body: t(APP ? 'kemper.step2App' : 'kemper.step2b') },
    { title: t('kemper.step3'), body: t('kemper.step3b') },
  ],
  help: () => [
    ...(APP ? [] : [t('kemper.help1')]), t('kemper.help2'), ...(APP ? [] : [t('kemper.help3')]),
    t(APP ? 'kemper.help4App' : 'kemper.help4'), t('kemper.help5'),
  ],
  targets: () => [...$sel('rigSel').options].filter((o) => o.value).map((o) => ({ id: o.value, label: o.textContent ?? '' })),
  target: () => $sel('rigSel').value,
  // with the rig's name: a scan can find another rig in the same slot
  targetKey: () => [...['rigSel', 'outSel', 'inSel', 'ch', 'proto'].map((id) => $in(id).value), kemper.targetLabel()].join('|'),
  targetFixed: () => $sel('rigSel').value !== 'current',
  chooseTarget: (id) => {
    const rig = $sel('rigSel');
    if (busy || rig.disabled || !id || ![...rig.options].some((o) => o.value === id)) return false;
    if (rig.value !== id) {
      rig.value = id;
      rig.dispatchEvent(new Event('change'));
    }
    return true;
  },
  busy: () => busy,
  noSendText: noMidi,
  noteText: () =>
    t('kemper.note'),
  fxTypes: true,
  liveType: (g) => {
    if (!armed || busy || !fxType[g]) return;
    const page = pageOf(g);
    // a type replaces the whole effect in the slot, so never in the slot of another block
    if (Object.keys(G).some((x) => x !== g && pageOf(x) === page)) {
      setStatus('sendStatus', slotError(), 'err');
      return;
    }
    // the new type starts from its own defaults: this block's knobs and switch go again, TYPE_MS after the type
    // (flushLiveWrites); like every live write, only after the rig check
    try {
      liveWrite(page, TYPE_PARAM, fxType[g]);
      for (const [k, [num]] of Object.entries(G[g].p)) liveWrite(page, num, to14(vals[k]));
      liveWrite(page, G[g].sw || 3, on[g] ? 1 : 0);
    } catch {
      /* not a valid value: nothing is sent */
    }
  },
  groups: () => G,
  get raiseText() { return t('part.raise.kemper'); },
  recText: (_g, t) => t,
  send: sendAll,
  invalidateCheck,
  liveKnob: (g, k) => {
    if (!armed || busy) return;
    try {
      liveWrite(pageOf(g), G[g].p[k][0], to14(vals[k]));
    } catch {
      /* not a valid value: nothing is sent */
    }
  },
  livePending: () => confirmingLive || heldWrites.size > 0,
  liveSwitch: (g, isOn) => {
    if (!armed || busy) return;
    liveWrite(pageOf(g), G[g].sw || 3, isOn ? 1 : 0);
  },
  onLiveToggle: () => {
    if (!$in('live').checked) {
      heldWrites.clear();
      return;
    }
    if (needsSlotMessage()) {
      $in('live').checked = false;
      setStatus('sendStatus', t('kemper.liveNeedsName'), 'err');
      return;
    }
    if (!armed) {
      setStatus('sendStatus', t('kemper.liveNeedsRig'), 'err');
    }
  },
  targetLabel: () => {
    const o = $sel('rigSel').selectedOptions[0];
    return o && o.value ? (o.textContent ?? '') : t('top.noRig');
  },
  targetReady: () => armed,
  errorLed: () => !!access,
  buttons: (ok) => {
    for (const id of ['midiBtn', 'testBtn', 'scanBtn', 'selBtn']) $btn(id).disabled = !ok;
  },
  release: async () => { armed = false; invalidateCheck(); sendReset(); },
};

// Diagnosis, scan, rig selection and read-back share one SysEx reply handler.
function exclusive(action: () => Promise<void>): () => Promise<void> {
  return async () => {
    if (busy) {
      if (action === scan && scanning) scanning = false;
      return;
    }
    busy = true;
    notifyTop();
    armed = false;
    heldWrites.clear();
    invalidateCheck();
    $btn('sendBtn').disabled = true;
    $sel('devSel').disabled = true;
    try {
      if (!(await liveCheckDone())) {
        setStatus('midiStatus', t('kemper.checkBusy'), 'err');
        return;
      }
      await action();
    } finally {
      busy = false;
      tellChange('other'); // another rig may be loaded now
      $btn('sendBtn').disabled = !kemper.canSend();
      $sel('devSel').disabled = false;
      pickPending();
      notifyTop();
    }
  };
}

export function initKemper(): void {
  if (APP) {
    setStatus(
      'midiStatus',
      t('kemper.notConnectedApp'),
    );
  }
  for (const id of ['rigSel', 'inSel', 'outSel', 'ch', 'proto']) {
    $(id).addEventListener('change', () => { armed = false; invalidateCheck(); });
  }
  $('inSel').addEventListener('change', () => { act = { perf: null, slot: null }; prePerf = null; posFrom = $sel('inSel').value; });
  $('rigSel').addEventListener('change', () => { handPicked = true; });
  $('midiBtn').onclick = exclusive(async () => {
    setStatus('midiStatus', t(APP ? 'kemper.lookingApp' : 'kemper.looking'));
    try {
      access = await navigator.requestMIDIAccess({ sysex: true });
      access.onstatechange = fillPorts;
      fillPorts();
      // with no output, fillPorts' own status says what to check: "Verbonden" would hide it
      if (access.outputs.size) setStatus('midiStatus', t('kemper.connected'), 'ok');
    } catch (e) {
      setStatus('midiStatus', t('kemper.midiDenied', { error: (e as Error).message }), 'err');
    }
  });
  $('selBtn').onclick = exclusive(async () => {
    try {
      const n = await prepareTarget();
      setStatus('scanSt', t('kemper.loaded', { rig: n, via: confirmed?.level ?? '' }), 'ok');
    } catch (e) {
      setStatus('scanSt', (e as Error).message, 'err');
    }
  });
  $in('ch').value = String(store.get('ch', 1));
  $sel('proto').value = store.get('proto', 'nrpn');
  $('ch').onchange = () => store.set('ch', +$in('ch').value);
  $('proto').onchange = () => store.set('proto', $sel('proto').value);
  $('scanBtn').onclick = exclusive(scan);
  $in('autoRig').checked = store.get('autoRig', false);
  const choose = () => {
    if (busy) return;
    handPicked = false;
    pickRig(true);
  };
  $('autoRig').onchange = () => {
    store.set('autoRig', $in('autoRig').checked);
    if ($in('autoRig').checked) choose();
  };
  $('matchBtn').onclick = choose;
  renderRigs();
  $('testBtn').onclick = exclusive(diagnose);
}

// Line 6 AMPLIFi FX100 on the page: the Bluetooth log, the connection card, sending and live changes.

import { t } from '../../i18n/index.ts';
import { $, $btn, $in, $sel, notifyTop, setStatus, sleep } from '../../lib/dom.ts';
import { APP, FIREFOX, IOS, IPAD } from '../../lib/env.ts';
import { on, vals } from '../../state.ts';
import { G, type Group } from '../../tone/params.ts';
import type { Device } from '../device.ts';
import { fmtVer } from './bytes.ts';
import { clearReport, sendReset, sendStarted, sendStopped, showReport, tellChange, type CheckRow, type DeviceChange } from '../../ui/verification.ts';
import { sameSettings, sameTarget, verifyTone } from './verify.ts';
import type { Tone } from './records.ts';
import { fxBlock, fxPlan, fxSame, fxValue, fxEqual, type PlanItem } from './plan.ts';
import { suggestedAmp } from './models.ts';
import { Amplifi, type SetItem } from './session.ts';

const logLines: string[] = [];

function fxLog(text: string): void {
  logLines.push(new Date().toLocaleTimeString('nl-NL') + '  ' + text);
  if (logLines.length > 400) logLines.shift();
  $('fxLog').textContent = logLines.join('\n');
}

const fxSet = (text: string, kind: '' | 'ok' | 'err' = ''): void => setStatus('fxStatus', text, kind);

function noSendText(): string {
  // The app without the FX100 link (the App Store build): the values are set by hand.
  if (APP) {
    return t('fx.noSendApp');
  }
  if (IOS) {
    return [t('fx.noSendIos'), t(IPAD ? 'fx.tipIpad' : 'fx.tipIphone'), t('fx.orComputer')].join(' ');
  }
  return t('fx.noSend');
}

export const FX = new Amplifi({
  log: fxLog,
  status: fxSet,
  statusIsError: () => /err/.test($('fxStatus').className),
  ui: fxUi,
  event: fxEvent,
  noSerialText: noSendText,
  browserNotes: () =>
    FIREFOX
      ? [
          t('fx.firefox'),
        ]
      : [],
});

let sending = false;
let interrupted = false;
let active: PlanItem[] = [];
let monitored: { tone: Tone; plan: PlanItem[] } | null = null;
let pollTimer: ReturnType<typeof setTimeout> | undefined;

function stopMonitor(): void {
  clearTimeout(pollTimer);
  monitored = null;
}

function changed(message: string, what: DeviceChange = 'other'): void {
  interrupted = true;
  liveGen++;
  FX.cancelLive();
  clearReport();
  $in('live').checked = false;
  $in('fxChangeAmp').checked = false;
  previewAmp();
  fxLog(message);
  setStatus('sendStatus', t('fx.liveOff', { message }), 'err');
  tellChange(what);
}

function fxEvent(block: string, param: string, value: number | boolean): void {
  const name = param.replace(/State$/, '');
  const item = (monitored?.plan ?? active).find(it => it.block === block && it.param === name);
  if (item) {
    const expected = monitored ? fxValue(monitored.tone, item) : item.v;
    if (!fxEqual(expected, value)) changed(t('fx.changedOn', { label: item.label }));
    return;
  }
  liveEvent(block, name, value);
}

// Live editing guard (#39). Outside a full send, live knob changes are planned against a tone that is confirmed by
// reading it again: before a write when the last confirmation is older than CONFIRM_MS, and every IDLE_MS while
// nothing happens. Another tone name, block model or FX layout (a delay moved to another slot) stops live editing
// before anything is written. A parameter event for a setting ToneMatch writes, with a value it did not send, stops
// it too. While a full send runs, its own checks apply and the guard sends nothing.
const CONFIRM_MS = 1500;
const IDLE_MS = 5000;
let guard: { tone: Tone; at: number } | null = null;
let confirming = false;
const heldKeys = new Set<string>();
/** Values sent live in the last ECHO_MS per "block.param", newest last: an event echoing one of them is
 *  ToneMatch's own change. */
const ECHO_MS = 3000;
const sentLive = new Map<string, { v: number | boolean; at: number }[]>();
/** The value ToneMatch last sent live per "block.param": what the FX100 should hold now. */
const lastLive = new Map<string, number | boolean>();
/** The knob a queued live change came from, to hold it again when it is no longer confirmed when its turn comes. */
const liveKnobOf = new Map<string, string>();

/** A manual "Lees toon" is running: the live guard waits for the tone it reads. */
let rereading = false;
const liveOn = (): boolean => $in('live').checked && !sending && !interrupted && !rereading && FX.ready;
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
  FX.cancelLive();
}

/** The value the FX100 held before each change in flight, to restore when the FX100 refuses it. */
const prevLive = new Map<string, number | boolean | undefined>();

/** Called as a live change leaves: only from then on is its echo ToneMatch's own. */
function remember(it: SetItem): void {
  const key = it.block + '.' + it.param;
  const now = Date.now();
  const list = (sentLive.get(key) ?? []).filter((x) => now - x.at < ECHO_MS);
  list.push({ v: it.v, at: now });
  sentLive.set(key, list);
  prevLive.set(key, lastLive.get(key));
  lastLive.set(key, it.v);
  tellChange('other'); // it does not play the tone that was sent any more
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
  if (Date.now() - guard.at <= CONFIRM_MS) {
    remember(it);
    return true;
  }
  const knob = liveKnobOf.get(it.block + '.' + it.param);
  if (knob) {
    heldKeys.add(knob);
    setTimeout(() => void flushLive(), 0);
  }
  return false;
}

function liveEvent(block: string, param: string, value: number | boolean): void {
  const base = guard?.tone ?? FX.tone;
  if (!liveOn() || !base) return;
  const item = fxPlan(base, vals, on).plan.find((it) => it.block === block && it.param === param);
  if (!item) return;
  const key = block + '.' + param;
  const now = Date.now();
  // own changes: what was sent in the last few seconds (events can lag), and the value the FX100 should hold now
  const recent = (sentLive.get(key) ?? []).filter((x) => now - x.at < ECHO_MS).map((x) => x.v);
  const known = [...recent, lastLive.has(key) ? (lastLive.get(key) as number | boolean) : fxValue(base, item)];
  if (!known.some((v) => fxEqual(v, value))) changed(t('fx.changedOn', { label: item.label }));
}

/** Reads the live tone and compares it with the one the knobs were planned against. The confirmation counts from
 *  when the read was asked: the amp may have taken the tone long before its answer arrived. */
async function confirmTone(): Promise<boolean> {
  const base = guard?.tone ?? FX.tone;
  if (!base) return false;
  confirming = true;
  const gen = liveGen;
  try {
    const asked = Date.now();
    const now = await FX.snapshot();
    if (!liveOn() || gen !== liveGen) return false;
    if (!sameTarget(base, now)) {
      FX.tone = now;
      changed(t('fx.live.otherTone'), 'target');
      fxUi();
      return false;
    }
    if (Date.now() - asked > CONFIRM_MS) {
      changed(t('fx.live.tooSlow'));
      return false;
    }
    guard = { tone: now, at: asked };
    return true;
  } catch {
    if (liveOn()) changed(t('fx.live.rereadFailed'));
    return false;
  } finally {
    confirming = false;
  }
}

async function flushLive(): Promise<void> {
  if (confirming) return; // the running confirmation sends the held keys
  if (!guard || Date.now() - guard.at > CONFIRM_MS) {
    if (!(await confirmTone())) {
      heldKeys.clear();
      return;
    }
  }
  if (!liveOn() || !guard) {
    heldKeys.clear();
    return;
  }
  for (const key of heldKeys) {
    for (const it of fxPlan(guard.tone, vals, on, key).plan) {
      liveKnobOf.set(it.block + '.' + it.param, key);
      FX.queue({ ...it, gen: liveGen });
    }
  }
  heldKeys.clear();
}

/** Idle check while live editing is on; nothing while a send, a confirmation or a live write is busy, or while the
 *  full-send monitor runs (it reads the tone itself). */
function guardTick(): void {
  if (!liveOn() || monitored || confirming || FX.changing) return;
  if (guard && Date.now() - guard.at < IDLE_MS) return;
  void confirmTone().then((ok) => {
    // knob changes made while this check ran were held for it
    if (!heldKeys.size) return;
    if (ok) void flushLive();
    else heldKeys.clear();
  });
}

// Firmware may omit parameter events. Only poll while the last full-send report is current.
async function monitor(): Promise<void> {
  const snapshot = monitored;
  if (!snapshot || !FX.ready) return;
  try {
    const current = await FX.snapshot();
    if (monitored !== snapshot) return;
    if (!sameSettings(snapshot.tone, current, snapshot.plan)) {
      const other = !sameTarget(snapshot.tone, current);
      if (other) FX.tone = current; // the page names the tone that is live now
      changed(t('fx.toneChanged'), other ? 'target' : 'other');
      if (other) fxUi();
      return;
    }
    pollTimer = setTimeout(monitor, 8000);
  } catch {
    if (monitored === snapshot) changed(t('fx.recheckFailed'));
  }
}

function ensureActive(): void {
  if (interrupted || !FX.ready) throw new Error(t('fx.checkInterrupted'));
}

function display(v: number | boolean | null): string | null {
  return v === null ? null : typeof v === 'boolean' ? (v ? t('fx.on') : t('fx.off')) : v.toFixed(3);
}

export function previewAmp(reset = false): void {
  const change = $in('fxChangeAmp');
  const current = fxBlock(FX.tone, 'Amp');
  const target = FX.ready && current !== '–' ? suggestedAmp($sel('cat').value, FX.ids) : undefined;
  change.disabled = !target || current === target || sending;
  if (reset || !target || current === target) change.checked = false;
  $('fxPreview').textContent = !FX.ready ? t('fx.previewConnect')
    : !target ? t('fx.previewNone', { current })
    : current === target ? t('fx.previewCurrent', { current })
    : change.checked ? t('fx.previewSwitch', { current, target })
    : t('fx.previewKeep', { current, target });
}

let linked = false;

function fxUi(): void {
  const lost = linked && !FX.ready;
  linked = FX.ready;
  if (lost) tellChange('link');
  if (!FX.ready && monitored) clearReport();
  if (!FX.ready) $('fxReadSt').textContent = '';
  previewAmp();
  $('fxBtn').textContent = FX.port ? t('fx.disconnect') : t('conn.bt');
  $btn('fxReadBtn').disabled = sending || !FX.ready;
  const tone = FX.tone;
  $('fxInfo').textContent = FX.ready
    ? `Firmware ${fmtVer(FX.fw)}` +
      (tone
        ? t('fx.info', { name: tone.name || t('fx.unnamed'), amp: fxBlock(tone, 'Amp'), fx: ['FX1', 'FX2', 'FX3', 'FX4'].map((s) => fxBlock(tone, s)).join(', ') })
        : '')
    : '';
  if (FX.ready && !/err/.test($('fxStatus').className)) fxSet(t('fx.connected'), 'ok');
  notifyTop();
}

/** Sends one knob (live), after the guard has confirmed the tone. */
function fxLive(key: string): void {
  if (!liveOn() || !FX.tone) return;
  heldKeys.add(key);
  void flushLive();
}

/** The tone as it was read before a send, and what that send and any repeat after it changed: to send back when a send
 *  stops partway. Not kept once the amp model was switched, because that also replaces settings ToneMatch does not send. */
let old: { tone: Tone; items: Map<string, PlanItem> } | null = null;
/** A send stopped partway and none was finished since: the tone read now may be part new, so it is never the old one. */
let mixed = false;

/** The live tone by its name and layout, which is what sameTarget() compares. */
const toneKey = (tone: Tone | null | undefined): string => (tone ? [tone.name, ...tone.blocks.map((b) => b.symbol + ':' + b.flow)].join('|') : '');

/** Sends the tone on the page, or with `back` the values from before a send that stopped partway. */
async function fxSend(back: typeof old = null, only?: string): Promise<void> {
  const st = 'sendStatus';
  if (!FX.ready) {
    setStatus(st, t('fx.connectFirst'), 'err');
    return;
  }
  if (sending) return;
  if (FX.changing) {
    setStatus(st, t('fx.waitChange'), 'err');
    return;
  }
  clearReport();
  sendStarted();
  interrupted = false;
  resetGuard();
  const locked = [$('backBtn'), $('groups'), $('catChips'), $('partChips'), $('gtrChips'), $('goBtn').closest('section')!, $('library'), $('play'), $('savedToggle')];
  for (const element of locked) element.inert = true;
  for (const id of ['cat', 'gtr', 'live', 'saveBtn']) $in(id).disabled = true;
  const target = !back && $in('fxChangeAmp').checked ? suggestedAmp($sel('cat').value, FX.ids) : undefined;
  const original = fxBlock(FX.tone, 'Amp');
  const values = { ...vals };
  const enabled = { ...on };
  sending = true;
  notifyTop();
  $btn('sendBtn').disabled = true;
  $sel('devSel').disabled = true;
  $btn('fxBtn').disabled = true;
  $btn('fxReadBtn').disabled = true;
  $in('fxChangeAmp').disabled = true;
  $(st).className = 'status';
  const written = new Set<PlanItem | 'amp'>();
  let total = 0;
  try {
    $(st).textContent = t('fx.readingLive');
    // When the tone was last read, as in confirmTone: each write needs a read asked less than CONFIRM_MS before it
    // leaves. A write that waited longer (a late reply to an earlier write, a slow link) reads the tone again first.
    let fresh = Date.now();
    let tone = await FX.readLive();
    if (only !== undefined && toneKey(tone) !== only) throw new Error(t('fx.send.otherTone'));
    if (back && !sameTarget(back.tone, tone)) throw new Error(t('fx.send.otherTone'));
    // after a send that stopped partway the values from before it stay the old ones, but only for that same tone
    if (!back && !mixed) old = { tone: structuredClone(tone), items: new Map() };
    else if (!back && old && !sameTarget(old.tone, tone)) old = null;
    if (target && fxBlock(tone, 'Amp') !== target) {
      if (fxBlock(tone, 'Amp') !== original) throw new Error(t('fx.ampChanged'));
      $(st).textContent = t('fx.switchingAmp', { target });
      fresh = Date.now();
      old = null;
      written.add('amp');
      total = 1 + fxPlan(tone, values, enabled).plan.length; // the new model may have a setting more or less
      tone = await FX.loadAmp(target);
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
    const ready = () => !interrupted && FX.ready && Date.now() - fresh <= CONFIRM_MS;
    const refresh = async () => {
      const asked = Date.now();
      const now = await FX.snapshot();
      ensureActive();
      if (!sameTarget(tone, now)) {
        FX.tone = now;
        throw new Error(t('fx.send.otherTone'));
      }
      if (Date.now() - asked > CONFIRM_MS) throw new Error(t('fx.live.tooSlow'));
      fresh = asked;
    };
    const send = async (it: PlanItem) => {
      ensureActive();
      if (!ready()) await refresh();
      let held = false;
      const leaves = () => {
        if (!ready()) return !(held = true);
        written.add(it);
        return true;
      };
      let ok = await FX.setParam(it.block, it.param, it.kind, it.v, leaves);
      if (held) {
        // it waited too long to leave: confirm the tone again, then once more
        ensureActive();
        await refresh();
        held = false;
        ok = await FX.setParam(it.block, it.param, it.kind, it.v, leaves);
        if (held) throw new Error(t('fx.send.tooSlow'));
      }
      ensureActive();
      return ok;
    };
    for (const [i, it] of plan.entries()) {
      $(st).textContent = t('fx.sending', { i: i + 1, n: plan.length, label: it.label });
      if (!(await send(it))) refused.add(it);
    }
    $(st).textContent = t('fx.readingBack');
    let readAt = 0;
    const { back: now, retried } = await verifyTone(tone, plan, refused, async () => {
      await sleep(300);
      ensureActive();
      readAt = Date.now();
      const tone = await FX.readLive();
      ensureActive();
      fresh = readAt;
      return tone;
    }, send);
    ensureActive();
    const wrong = plan.filter(it => !fxSame(now, it)).map(it => it.label);
    if (back) {
      if (wrong.length) throw new Error(t('fx.notConfirmed', { list: wrong.join(', ') }));
      old = null;
      mixed = false;
      sendReset();
      setStatus(st, t('fx.oldBack', { n: plan.length }), 'ok');
      return;
    }
    const rows: CheckRow[] = plan.map(it => ({
      label: it.label, expected: display(it.v)!, actual: display(fxValue(now, it)),
      matches: fxSame(now, it), retried: retried.has(it),
      note: refused.has(it) ? t('fx.writeUnconfirmed') : undefined,
    }));
    if (target) rows.unshift({ label: t('fx.ampModel'), expected: target, actual: fxBlock(now, 'Amp'), matches: true });
    for (const label of skip) rows.push({ label, expected: '—', actual: null, matches: false, skipped: true, note: t('fx.skipped') });
    mixed = false;
    showReport(rows, t('fx.rawNote'), stopMonitor);
    monitored = { tone: now, plan };
    guard = { tone: now, at: readAt }; // from when the last read was asked, as in confirmTone
    pollTimer = setTimeout(monitor, 8000);
    setStatus(
      st,
      [
        target ? t('fx.modelConfirmed', { target }) : '',
        t('fx.confirmed', { ok: plan.length - wrong.length, total: plan.length }),
        wrong.length ? t('fx.notConfirmed', { list: wrong.join(', ') }) : '',
        retried.size ? t('dev.retried', { n: retried.size }) : '',
        refused.size ? t('fx.writeRefused', { list: [...refused].map(it => it.label).join(', ') }) : '',
        skip.length ? t('fx.skippedList', { list: skip.join(', ') }) : '',
        t('fx.liveOnly'),
      ].filter(Boolean).join(' '),
      wrong.length || refused.size ? 'err' : 'ok',
    );
  } catch (e) {
    interrupted = true;
    $in('live').checked = false;
    setStatus(st, t('fx.failed', { error: (e as Error).message }), 'err');
    if (written.size) mixed = true;
    sendStopped(written.size, total);
  } finally {
    active = [];
    sending = false;
    for (const element of locked) element.inert = false;
    for (const id of ['cat', 'gtr', 'live', 'saveBtn']) $in(id).disabled = false;
    $sel('devSel').disabled = false;
    fx100.buttons(fx100.canSend());
    previewAmp(true);
    notifyTop();
    $btn('sendBtn').disabled = !fx100.canSend();
  }
}

// The FX100 only has these ToneMatch knobs (Definition, Clarity, cab, drive and modulation blocks do not exist there)
const FXKEEP: Record<string, string[]> = { amp: ['gain'], eq: ['bass', 'mid', 'treble', 'presence'], dly: ['dly_mix'], rev: ['rev_mix'] };
const fxGroups = (): Record<string, Group> => Object.fromEntries(
  Object.entries(FXKEEP).map(([g, keys]) => [
    g,
    {
      ...G[g],
      t: g === 'amp' ? t('fx.group.amp') : g === 'dly' ? 'Delay (FX1-3)' : g === 'rev' ? 'Reverb (FX4)' : G[g].t,
      p: Object.fromEntries(keys.map((k) => [k, k === 'gain' ? [G[g].p[k][0], 'Drive', G[g].p[k][2]] : G[g].p[k]])),
    } as Group,
  ]),
);

export const fx100: Device = {
  id: 'fx100',
  name: 'Line 6 AMPLIFi FX100',
  short: 'FX100',
  sendTo: 'FX100',
  get blurb() { return t('dev.fx100.blurb'); },
  pill: 'FX100',
  get sendLabel() { return t('fx.send'); },
  statusId: 'fxStatus',
  audioMatch: /amplifi|fx ?100|line ?6/i,
  get audioHint() { return t('fx.audioHint'); },
  canSend: () => !!navigator.serial,
  link: () => (!navigator.serial ? 'none' : FX.ready ? 'ready' : 'off'),
  steps: () => [
    { title: t('fx.step1'), body: t('fx.step1b') },
    { title: t('fx.step2'), body: t(APP ? 'fx.step2App' : 'fx.step2b') },
    { title: t('fx.step3'), body: t('fx.step3b') },
  ],
  help: () => [...(APP ? [] : [t('fx.help1')]), t('fx.help2'), t('fx.help3'), t('fx.help4')],
  targets: () => [],
  target: () => '',
  targetKey: () => toneKey(FX.tone),
  chooseTarget: () => false,
  busy: () => sending || rereading || FX.changing,
  noSendText,
  noteText: () =>
    t('fx.note'),
  groups: fxGroups,
  get raiseText() { return t('part.raise.fx100'); },
  recText: (g, text) =>
    g === 'amp'
      ? text.replace(new RegExp('^' + t('tip.ampLead')), t('tip.fxLead')).replace(new RegExp(t('tip.profile'), 'g'), t('tip.fxModel'))
      : text,
  send: (only) => fxSend(null, only),
  sendOld: async () => { if (old) await fxSend(old); },
  canSendOld: () => !!old?.items.size && FX.ready && !sending,
  invalidateCheck: () => {
    if (sending) interrupted = true;
    if (monitored) clearReport();
  },
  liveKnob: (_g, key) => fxLive(key),
  livePending: () => confirming || heldKeys.size > 0 || FX.changing,
  liveSwitch: (g) => fxLive(g === 'dly' ? 'dly_mix' : 'rev_mix'),
  onLiveToggle: () => {
    if (interrupted && $in('live').checked) {
      $in('live').checked = false;
      setStatus('sendStatus', t('fx.readFirst'), 'err');
    }
    if (!$in('live').checked) resetGuard();
  },
  targetLabel: () => (FX.tone ? t('fx.targetLive', { name: FX.tone.name || t('fx.unnamed') }) : t('fx.noTone')),
  targetReady: () => FX.ready,
  errorLed: () => true,
  buttons: (ok) => {
    $btn('fxBtn').disabled = !ok;
    $btn('fxReadBtn').disabled = !(ok && FX.ready);
  },
  release: async () => {
    if (monitored) clearReport();
    old = null;
    sendReset();
    if (FX.port) await FX.disconnect();
  },
};

export function initFx100(): void {
  if (APP) {
    $('fxNote').textContent =
      t('fx.noteApp');
  }
  $in('fxChangeAmp').onchange = () => previewAmp();
  FX.liveCheck = stillConfirmed;
  FX.liveDone = liveDone;
  FX.liveIdle = notifyTop;
  setInterval(guardTick, 1000);
  $('fxBtn').onclick = async () => {
    if (FX.port) {
      await FX.disconnect();
      return;
    }
    $btn('fxBtn').disabled = true;
    try {
      await FX.connect();
      interrupted = false;
      resetGuard();
    } catch (e) {
      const msg = (e as Error).message;
      fxLog(t('fx.failed', { error: msg }));
      fxSet(msg, 'err');
      await FX.disconnect();
    } finally {
      $btn('fxBtn').disabled = !fx100.canSend();
      fxUi();
    }
  };
  $('fxReadBtn').onclick = async () => {
    if (sending || !FX.ready) return;
    clearReport();
    setStatus('fxReadSt', '');
    $btn('fxReadBtn').disabled = true;
    $btn('sendBtn').disabled = true;
    // no live confirmation or change while the new tone is read: they belong to the tone before it
    rereading = true;
    notifyTop();
    resetGuard();
    try {
      await FX.readLive();
      interrupted = false;
      resetGuard();
      setStatus('sendStatus', t('fx.reread'), 'ok');
    } catch (e) {
      changed((e as Error).message);
    } finally {
      rereading = false;
      $btn('fxReadBtn').disabled = !FX.ready;
      $btn('sendBtn').disabled = !fx100.canSend();
      // the same result next to the button, in the device sheet
      $('fxReadSt').textContent = $('sendStatus').textContent;
      $('fxReadSt').className = $('sendStatus').className;
      notifyTop();
    }
  };
}

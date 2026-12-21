// Line 6 AMPLIFi FX100 on the page: the Bluetooth log, the connection card, sending and live changes.

import { t } from '../../i18n/index.ts';
import { $, $btn, $in, $sel, notifyTop, setStatus, sleep } from '../../lib/dom.ts';
import { APP, FIREFOX, IOS, IPAD } from '../../lib/env.ts';
import { on, vals } from '../../state.ts';
import { G, type Group } from '../../tone/params.ts';
import type { Device } from '../device.ts';
import { fmtVer } from './bytes.ts';
import { clearReport, showReport, type CheckRow } from '../../ui/verification.ts';
import { sameSettings, verifyTone } from './verify.ts';
import type { Tone } from './records.ts';
import { fxBlock, fxPlan, fxSame, fxValue, fxEqual, type PlanItem } from './plan.ts';
import { suggestedAmp } from './models.ts';
import { Amplifi } from './session.ts';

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

function changed(message: string): void {
  interrupted = true;
  clearReport();
  $in('live').checked = false;
  $in('fxChangeAmp').checked = false;
  previewAmp();
  fxLog(message);
  setStatus('sendStatus', t('fx.liveOff', { message }), 'err');
}

function fxEvent(block: string, param: string, value: number | boolean): void {
  const item = (monitored?.plan ?? active).find(it => it.block === block && it.param === param.replace(/State$/, ''));
  if (!item) return;
  const expected = monitored ? fxValue(monitored.tone, item) : item.v;
  if (!fxEqual(expected, value)) changed(t('fx.changedOn', { label: item.label }));
}

// Firmware may omit parameter events. Only poll while the last full-send report is current.
async function monitor(): Promise<void> {
  const snapshot = monitored;
  if (!snapshot || !FX.ready) return;
  try {
    const current = await FX.snapshot();
    if (monitored !== snapshot) return;
    if (!sameSettings(snapshot.tone, current, snapshot.plan)) {
      changed(t('fx.toneChanged'));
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

function fxUi(): void {
  if (!FX.ready && monitored) clearReport();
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

/** Sends one knob (live). */
function fxLive(key: string): void {
  if (!sending && !interrupted && FX.ready && FX.tone) for (const it of fxPlan(FX.tone, vals, on, key).plan) FX.queue(it);
}

async function fxSend(): Promise<void> {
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
  interrupted = false;
  const locked = [$('groups'), $('catChips'), $('partChips'), $('gtrChips'), $('goBtn').closest('section')!];
  for (const element of locked) element.inert = true;
  for (const id of ['cat', 'gtr', 'live', 'saveBtn']) $in(id).disabled = true;
  const target = $in('fxChangeAmp').checked ? suggestedAmp($sel('cat').value, FX.ids) : undefined;
  const original = fxBlock(FX.tone, 'Amp');
  const values = { ...vals };
  const enabled = { ...on };
  sending = true;
  $btn('sendBtn').disabled = true;
  $sel('devSel').disabled = true;
  $btn('fxBtn').disabled = true;
  $btn('fxReadBtn').disabled = true;
  $in('fxChangeAmp').disabled = true;
  $(st).className = 'status';
  try {
    $(st).textContent = t('fx.readingLive');
    let tone = await FX.readLive();
    if (target && fxBlock(tone, 'Amp') !== target) {
      if (fxBlock(tone, 'Amp') !== original) throw new Error(t('fx.ampChanged'));
      $(st).textContent = t('fx.switchingAmp', { target });
      tone = await FX.loadAmp(target);
    }
    const { plan, skip } = fxPlan(tone, values, enabled);
    if (!plan.length) {
      throw new Error(t('fx.nothingToSend'));
    }
    active = plan;
    const refused = new Set<PlanItem>();
    const send = async (it: PlanItem) => {
      ensureActive();
      const ok = await FX.setParam(it.block, it.param, it.kind, it.v);
      ensureActive();
      return ok;
    };
    for (const [i, it] of plan.entries()) {
      $(st).textContent = t('fx.sending', { i: i + 1, n: plan.length, label: it.label });
      if (!(await send(it))) refused.add(it);
    }
    $(st).textContent = t('fx.readingBack');
    const { back, retried } = await verifyTone(tone, plan, refused, async () => {
      await sleep(300);
      ensureActive();
      const tone = await FX.readLive();
      ensureActive();
      return tone;
    }, send);
    ensureActive();
    const wrong = plan.filter(it => !fxSame(back, it)).map(it => it.label);
    const rows: CheckRow[] = plan.map(it => ({
      label: it.label, expected: display(it.v)!, actual: display(fxValue(back, it)),
      matches: fxSame(back, it), retried: retried.has(it),
      note: refused.has(it) ? t('fx.writeUnconfirmed') : undefined,
    }));
    if (target) rows.unshift({ label: t('fx.ampModel'), expected: target, actual: fxBlock(back, 'Amp'), matches: true });
    for (const label of skip) rows.push({ label, expected: '—', actual: null, matches: false, note: t('fx.skipped') });
    showReport(rows, t('fx.rawNote'), stopMonitor);
    monitored = { tone: back, plan };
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
  } finally {
    active = [];
    sending = false;
    for (const element of locked) element.inert = false;
    for (const id of ['cat', 'gtr', 'live', 'saveBtn']) $in(id).disabled = false;
    $sel('devSel').disabled = false;
    fx100.buttons(fx100.canSend());
    previewAmp(true);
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
  pill: 'Bluetooth',
  get sendLabel() { return t('fx.send'); },
  statusId: 'fxStatus',
  audioMatch: /amplifi|fx ?100|line ?6/i,
  get audioHint() { return t('fx.audioHint'); },
  canSend: () => !!navigator.serial,
  noSendText,
  noteText: () =>
    t('fx.note'),
  groups: fxGroups,
  get raiseText() { return t('part.raise.fx100'); },
  recText: (g, text) =>
    g === 'amp'
      ? text.replace(new RegExp('^' + t('tip.ampLead')), t('tip.fxLead')).replace(new RegExp(t('tip.profile'), 'g'), t('tip.fxModel'))
      : text,
  send: fxSend,
  invalidateCheck: () => {
    if (sending) interrupted = true;
    if (monitored) clearReport();
  },
  liveKnob: (_g, key) => fxLive(key),
  liveSwitch: (g) => fxLive(g === 'dly' ? 'dly_mix' : 'rev_mix'),
  onLiveToggle: () => {
    if (interrupted && $in('live').checked) {
      $in('live').checked = false;
      setStatus('sendStatus', t('fx.readFirst'), 'err');
    }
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
    if (FX.port) await FX.disconnect();
  },
};

export function initFx100(): void {
  if (APP) {
    $('fxNote').textContent =
      t('fx.noteApp');
  }
  $in('fxChangeAmp').onchange = () => previewAmp();
  $('fxBtn').onclick = async () => {
    if (FX.port) {
      await FX.disconnect();
      return;
    }
    $btn('fxBtn').disabled = true;
    try {
      await FX.connect();
      interrupted = false;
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
    $btn('fxReadBtn').disabled = true;
    $btn('sendBtn').disabled = true;
    try {
      await FX.readLive();
      interrupted = false;
      setStatus('sendStatus', t('fx.reread'), 'ok');
    } catch (e) {
      changed((e as Error).message);
    } finally {
      $btn('fxReadBtn').disabled = !FX.ready;
      $btn('sendBtn').disabled = !fx100.canSend();
    }
  };
}

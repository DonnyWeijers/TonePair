// Line 6 AMPLIFi FX100 on the page: the Bluetooth log, the connection card, sending and live changes.

import { t } from '../../i18n/index.ts';
import { $, $btn, $in, $sel, notifyTop, setStatus } from '../../lib/dom.ts';
import { APP, FIREFOX, IOS, IPAD } from '../../lib/env.ts';
import { on, vals } from '../../state.ts';
import { G, type Group } from '../../tone/params.ts';
import type { Device } from '../../devices/device.ts';
import { fmtVer } from '../../devices/amplifi/bytes.ts';
import { clearReport, sendReset, sendRestored, sendStarted, sendStopped, showReport, tellChange, type CheckRow } from '../verification.ts';
import { createEditor, type Sent } from '../../devices/amplifi/editor.ts';
import { fxBlock, fxSame, fxValue } from '../../devices/amplifi/plan.ts';
import { suggestedAmp } from '../../devices/amplifi/models.ts';
import { Amplifi } from '../../devices/amplifi/session.ts';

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
  event: (block, param, value) => editor.event(block, param, value),
  touched: () => editor.touched(),
  serial: () => navigator.serial,
  noSerialText: noSendText,
  inApp: APP,
  browserNotes: () =>
    FIREFOX
      ? [
          t('fx.firefox'),
        ]
      : [],
});

const editor = createEditor(FX, {
  values: () => vals,
  enabled: () => on,
  ampTarget: () => ($in('fxChangeAmp').checked ? suggestedAmp($sel('cat').value, FX.ids) : undefined),
  live: () => $in('live').checked,
  stopLive: () => { $in('live').checked = false; },
  status: (text, kind) => setStatus('sendStatus', text, kind),
  interrupted: (message, whole) => {
    $in('live').checked = false;
    $in('fxChangeAmp').checked = false;
    previewAmp();
    fxLog(message);
    setStatus('sendStatus', whole ? message : t('fx.liveOff', { message }), 'err');
  },
  changed: notifyTop,
  tellChange,
  otherTone: () => fxUi(),
  clearReport,
  sendStarted,
  sendReport,
  sendStopped,
  sendReset: sendRestored,
});

function display(v: number | boolean | null): string | null {
  return v === null ? null : typeof v === 'boolean' ? (v ? t('fx.on') : t('fx.off')) : v.toFixed(3);
}

export function previewAmp(reset = false): void {
  const change = $in('fxChangeAmp');
  const current = fxBlock(FX.tone, 'Amp');
  const target = FX.ready && current !== '–' ? suggestedAmp($sel('cat').value, FX.ids) : undefined;
  change.disabled = !target || current === target || editor.sending();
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
  if (!FX.ready && editor.monitoring()) clearReport();
  if (!FX.ready) $('fxReadSt').textContent = '';
  previewAmp();
  $('fxBtn').textContent = FX.port ? t('fx.disconnect') : t('conn.bt');
  $btn('fxReadBtn').disabled = editor.sending() || !FX.ready;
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

/** Shows what a send read back. */
function sendReport({ target, plan, now, wrong, refused, retried, skip }: Sent): void {
  const rows: CheckRow[] = plan.map(it => ({
    label: it.label, expected: display(it.v)!, actual: display(fxValue(now, it)),
    matches: fxSame(now, it), retried: retried.has(it),
    note: refused.has(it) ? t('fx.writeUnconfirmed') : undefined,
  }));
  if (target) rows.unshift({ label: t('fx.ampModel'), expected: target, actual: fxBlock(now, 'Amp'), matches: true });
  for (const label of skip) rows.push({ label, expected: '—', actual: null, matches: false, skipped: true, note: t('fx.skipped') });
  showReport(rows, t('fx.rawNote'), editor.stopMonitor);
  setStatus(
    'sendStatus',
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
}

/** Sends the tone on the page, or the values from before a send that stopped partway, with the controls locked. */
async function fxSend(run: () => Promise<void>): Promise<void> {
  if (editor.sending()) return;
  const sent = run();
  if (!editor.sending()) return; // it said why it did not start
  const locked = [$('backBtn'), $('groups'), $('catChips'), $('partChips'), $('gtrChips'), $('goBtn').closest('section')!, $('library'), $('play'), $('savedToggle')];
  for (const element of locked) element.inert = true;
  for (const id of ['cat', 'gtr', 'live', 'saveBtn']) $in(id).disabled = true;
  $btn('sendBtn').disabled = true;
  $sel('devSel').disabled = true;
  $btn('fxBtn').disabled = true;
  $btn('fxReadBtn').disabled = true;
  $in('fxChangeAmp').disabled = true;
  try {
    await sent;
  } finally {
    for (const element of locked) element.inert = false;
    for (const id of ['cat', 'gtr', 'live', 'saveBtn']) $in(id).disabled = false;
    $sel('devSel').disabled = false;
    fx100.buttons(fx100.canSend());
    previewAmp(true);
    notifyTop();
    $btn('sendBtn').disabled = !fx100.canSend();
  }
}

// The FX100 only has these TonePair knobs (Definition, Clarity, cab, drive and modulation blocks do not exist there)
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
  // the App Store build has no link to the FX100
  get blurb() { return t(APP && !navigator.serial ? 'dev.fx100.blurbApp' : 'dev.fx100.blurb'); },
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
  targetKey: editor.targetKey,
  chooseTarget: () => false,
  busy: editor.busy,
  log: () => [{ title: t('conn.btLog'), lines: logLines }],
  noSendText,
  noteText: () =>
    t('fx.note'),
  groups: fxGroups,
  get raiseText() { return t('part.raise.fx100'); },
  recText: (g, text) =>
    g === 'amp'
      ? text.replace(new RegExp('^' + t('tip.ampLead')), t('tip.fxLead')).replace(new RegExp(t('tip.profile'), 'g'), t('tip.fxModel'))
      : text,
  send: (only) => fxSend(() => editor.send(only)),
  sendOld: () => fxSend(editor.sendOld),
  canSendOld: editor.canSendOld,
  invalidateCheck: () => {
    editor.stopSend();
    if (editor.monitoring()) clearReport();
  },
  liveKnob: (_g, key) => editor.knob(key),
  livePending: editor.livePending,
  liveSwitch: (g) => editor.knob(g === 'dly' ? 'dly_mix' : 'rev_mix'),
  onLiveToggle: () => {
    if (editor.liveSwitched($in('live').checked)) return;
    $in('live').checked = false;
    setStatus('sendStatus', t('fx.readFirst'), 'err');
  },
  targetLabel: () => (FX.tone ? t('fx.targetLive', { name: FX.tone.name || t('fx.unnamed') }) : t('fx.noTone')),
  targetReady: () => FX.ready,
  errorLed: () => true,
  buttons: (ok) => {
    $btn('fxBtn').disabled = !ok;
    $btn('fxReadBtn').disabled = !(ok && FX.ready);
  },
  release: async () => {
    if (editor.monitoring()) clearReport();
    editor.forgetOld();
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
  FX.liveIdle = notifyTop;
  setInterval(editor.guardTick, 1000);
  $('fxBtn').onclick = async () => {
    if (FX.port) {
      await FX.disconnect();
      return;
    }
    $btn('fxBtn').disabled = true;
    try {
      await FX.connect();
      editor.connected();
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
    if (editor.sending() || !FX.ready) return;
    clearReport();
    setStatus('fxReadSt', '');
    $btn('fxReadBtn').disabled = true;
    $btn('sendBtn').disabled = true;
    try {
      await editor.reread();
    } finally {
      $btn('fxReadBtn').disabled = !FX.ready;
      $btn('sendBtn').disabled = !fx100.canSend();
      // the same result next to the button, in the device sheet
      $('fxReadSt').textContent = $('sendStatus').textContent;
      $('fxReadSt').className = $('sendStatus').className;
      notifyTop();
    }
  };
}

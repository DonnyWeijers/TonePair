// The FX100 in the native app: only in the app that is installed outside the App Store, which has the Bluetooth link.
// src/devices/amplifi/ holds the protocol, the plan and the guard of the live tone; the page's side of this is
// src/ui/devices/fx100.ts.

import { t } from '../i18n/index.ts';
import type { Device } from '../devices/device.ts';
import { fmtVer } from '../devices/amplifi/bytes.ts';
import { createEditor, type Sent } from '../devices/amplifi/editor.ts';
import { suggestedAmp } from '../devices/amplifi/models.ts';
import { fxBlock, fxSame, fxValue } from '../devices/amplifi/plan.ts';
import { Amplifi } from '../devices/amplifi/session.ts';
import { G, type Group } from '../tone/params.ts';
import type { Context } from './context.ts';
import type { CheckRow } from './send.ts';

/** The FX100 only has these knobs. */
const KEEP: Record<string, string[]> = { amp: ['gain'], eq: ['bass', 'mid', 'treble', 'presence'], dly: ['dly_mix'], rev: ['rev_mix'] };
const groups = (): Record<string, Group> => Object.fromEntries(Object.entries(KEEP).map(([g, keys]) => [g, {
  ...G[g],
  t: g === 'amp' ? t('fx.group.amp') : g === 'dly' ? 'Delay (FX1-3)' : g === 'rev' ? 'Reverb (FX4)' : G[g].t,
  p: Object.fromEntries(keys.map((k) => [k, k === 'gain' ? [G[g].p[k][0], 'Drive', G[g].p[k][2]] : G[g].p[k]])),
} as Group]));

const display = (v: number | boolean | null): string | null =>
  (v === null ? null : typeof v === 'boolean' ? t(v ? 'fx.on' : 'fx.off') : v.toFixed(3));

export type Fx100 = ReturnType<typeof createFx100>;

export function createFx100(c: Context) {
  const lines: string[] = [];
  /** Switch the amp model with the next send: the player asks for it each time. */
  let changeAmp = false;
  let linked = false;
  let connecting = false;

  const log = (text: string): void => {
    lines.push(new Date().toTimeString().slice(0, 8) + '  ' + text);
    if (lines.length > 400) lines.shift();
  };
  const status = (text: string, kind: '' | 'ok' | 'err' = ''): void => c.status('fx', text, kind);
  const noSendText = (): string => t('fx.noSendApp');

  function refresh(): void {
    const lost = linked && !fx.ready;
    linked = fx.ready;
    if (lost) c.send.tellChange('link');
    if (!fx.ready && editor.monitoring()) c.send.clearReport();
    if (!fx.ready) c.status('fxRead', '');
    if (!ampChoice()) changeAmp = false;
    if (fx.ready && c.statuses.fx.kind !== 'err') status(t('fx.connected'), 'ok');
    c.touch();
  }

  const fx = new Amplifi({
    log, status,
    statusIsError: () => c.statuses.fx.kind === 'err',
    ui: () => refresh(),
    event: (block, param, value) => editor.event(block, param, value),
    touched: () => editor.touched(),
    serial: () => c.host.serial,
    noSerialText: noSendText,
    inApp: true,
    browserNotes: () => [],
  });

  const current = (): string => fxBlock(fx.tone, 'Amp');
  /** The amp model a send can switch to; undefined when there is none, or when it is the one that is live. */
  const ampChoice = (): string | undefined => {
    const target = fx.ready && current() !== '–' ? suggestedAmp(c.card.category(), fx.ids) : undefined;
    return target === current() ? undefined : target;
  };

  const editor = createEditor(fx, {
    values: () => c.vals,
    enabled: () => c.on,
    ampTarget: () => (changeAmp ? suggestedAmp(c.card.category(), fx.ids) : undefined),
    live: () => c.live,
    stopLive: () => { c.live = false; },
    status: (text, kind) => c.status('send', text, kind),
    interrupted: (message, whole) => {
      c.live = false;
      changeAmp = false;
      log(message);
      c.status('send', whole ? message : t('fx.liveOff', { message }), 'err');
    },
    changed: () => c.touch(),
    tellChange: (what) => c.send.tellChange(what),
    otherTone: refresh,
    clearReport: () => c.send.clearReport(),
    sendStarted: () => c.send.started(),
    sendReport,
    sendStopped: (written, total) => c.send.stopped(written, total),
    sendReset: () => c.send.restored(),
  });
  fx.liveIdle = () => c.touch();

  /** Shows what a send read back. */
  function sendReport({ target, plan, now, wrong, refused, retried, skip }: Sent): void {
    const rows: CheckRow[] = plan.map((it) => ({
      label: it.label, expected: display(it.v)!, actual: display(fxValue(now, it)),
      matches: fxSame(now, it), retried: retried.has(it), note: refused.has(it) ? t('fx.writeUnconfirmed') : undefined,
    }));
    if (target) rows.unshift({ label: t('fx.ampModel'), expected: target, actual: fxBlock(now, 'Amp'), matches: true });
    for (const label of skip) rows.push({ label, expected: '—', actual: null, matches: false, skipped: true, note: t('fx.skipped') });
    c.send.showReport(rows, t('fx.rawNote'), editor.stopMonitor);
    c.status('send', [
      target ? t('fx.modelConfirmed', { target }) : '',
      t('fx.confirmed', { ok: plan.length - wrong.length, total: plan.length }),
      wrong.length ? t('fx.notConfirmed', { list: wrong.join(', ') }) : '',
      retried.size ? t('dev.retried', { n: retried.size }) : '',
      refused.size ? t('fx.writeRefused', { list: [...refused].map((it) => it.label).join(', ') }) : '',
      skip.length ? t('fx.skippedList', { list: skip.join(', ') }) : '',
      t('fx.liveOnly'),
    ].filter(Boolean).join(' '), wrong.length || refused.size ? 'err' : 'ok');
  }

  async function send(run: () => Promise<void>): Promise<void> {
    if (editor.sending()) return;
    try {
      await run();
    } finally {
      changeAmp = false;
      c.touch();
    }
  }

  const name = (): string => fx.tone?.name || t('fx.unnamed');
  const device: Device = {
    id: 'fx100',
    name: 'Line 6 AMPLIFi FX100',
    short: 'FX100',
    sendTo: 'FX100',
    get blurb() { return t(c.host.serial ? 'dev.fx100.blurb' : 'dev.fx100.blurbApp'); },
    pill: 'FX100',
    get sendLabel() { return t('fx.send'); },
    statusId: 'fx',
    audioMatch: /amplifi|fx ?100|line ?6/i,
    get audioHint() { return t('fx.audioHint'); },
    canSend: () => !!c.host.serial,
    link: () => (!c.host.serial ? 'none' : fx.ready ? 'ready' : 'off'),
    steps: () => [
      { title: t('fx.step1'), body: t('fx.step1b') },
      { title: t('fx.step2'), body: t('fx.step2App') },
      { title: t('fx.step3'), body: t('fx.step3b') },
    ],
    help: () => [t('fx.help2'), t('fx.help3'), t('app.fxLog')],
    targets: () => [],
    target: () => '',
    targetKey: editor.targetKey,
    chooseTarget: () => false,
    busy: () => connecting || editor.busy(),
    log: () => [{ title: t('conn.btLog'), lines }],
    noSendText,
    noteText: () => t('fx.note'),
    groups,
    get raiseText() { return t('part.raise.fx100'); },
    recText: (g, text) => (g === 'amp'
      ? text.replace(new RegExp('^' + t('tip.ampLead')), t('tip.fxLead')).replace(new RegExp(t('tip.profile'), 'g'), t('tip.fxModel'))
      : text),
    send: (only) => send(() => editor.send(only)),
    sendOld: () => send(editor.sendOld),
    canSendOld: editor.canSendOld,
    invalidateCheck: () => {
      editor.stopSend();
      if (editor.monitoring()) c.send.clearReport();
    },
    liveKnob: (_g, key) => editor.knob(key),
    livePending: editor.livePending,
    liveSwitch: (g) => editor.knob(g === 'dly' ? 'dly_mix' : 'rev_mix'),
    onLiveToggle: () => {
      if (editor.liveSwitched(c.live)) return;
      c.live = false;
      c.status('send', t('fx.readFirst'), 'err');
    },
    targetLabel: () => (fx.tone ? t('fx.targetLive', { name: name() }) : t('fx.noTone')),
    targetReady: () => fx.ready,
    errorLed: () => true,
    buttons: () => {},
    release: async () => {
      if (editor.monitoring()) c.send.clearReport();
      editor.forgetOld();
      c.send.reset();
      if (fx.port) await fx.disconnect();
    },
  };

  return {
    device,
    /** Once a second: the guard of the live tone looks if something has to be read. */
    tick: editor.guardTick,
    get connecting() { return connecting; },
    get linked() { return !!fx.port; },
    async connect(): Promise<void> {
      if (connecting) return;
      if (fx.port) {
        await fx.disconnect();
        return refresh();
      }
      connecting = true;
      c.touch();
      try {
        await fx.connect();
        editor.connected();
      } catch (e) {
        const message = (e as Error).message;
        log(t('fx.failed', { error: message }));
        status(message, 'err');
        await fx.disconnect();
      } finally {
        connecting = false;
        refresh();
      }
    },
    async read(): Promise<void> {
      if (editor.sending() || !fx.ready) return;
      c.send.clearReport();
      c.status('fxRead', '');
      try {
        await editor.reread();
      } finally {
        c.status('fxRead', c.statuses.send.text, c.statuses.send.kind);
      }
    },
    setAmp(isOn: boolean): void {
      changeAmp = isOn && !!ampChoice();
      c.touch();
    },
    toneChanged(): void { changeAmp = false; },
    view() {
      const target = ampChoice();
      return {
        info: fx.ready
          ? `Firmware ${fmtVer(fx.fw)}` + (fx.tone ? t('fx.info', { name: name(), amp: current(), fx: ['FX1', 'FX2', 'FX3', 'FX4'].map((s) => fxBlock(fx.tone, s)).join(', ') }) : '')
          : '',
        ready: fx.ready, read: c.statuses.fxRead, canChangeAmp: !!target, changeAmp,
        amp: !fx.ready ? t('fx.previewConnect')
          : !suggestedAmp(c.card.category(), fx.ids) ? t('fx.previewNone', { current: current() })
          : !target ? t('fx.previewCurrent', { current: current() })
          : t(changeAmp ? 'fx.previewSwitch' : 'fx.previewKeep', { current: current(), target }),
        log: [...lines].reverse().slice(0, 120).join('\n'),
      };
    },
  };
}

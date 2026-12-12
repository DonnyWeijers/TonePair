// Line 6 AMPLIFi FX100 on the page: the Bluetooth log, the connection card, sending and live changes.

import { $, $btn, $in, $sel, notifyTop, setStatus, sleep } from '../../lib/dom.ts';
import { FIREFOX, IOS, IPAD } from '../../lib/env.ts';
import { on, vals } from '../../state.ts';
import { G, type Group } from '../../tone/params.ts';
import type { Device } from '../device.ts';
import { fmtVer } from './bytes.ts';
import { fxBlock, fxPlan, fxSame } from './plan.ts';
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
  if (IOS) {
    return (
      'Op iPhone en iPad kan geen enkele browser de FX100 bedienen: de browser kan geen Bluetooth-seriële verbinding openen (elke browser op iOS gebruikt de motor van Safari), en de FX100 praat daar alleen met apps. Zoeken, de voorgestelde toon en de toonanalyse werken wel. ' +
      (IPAD
        ? 'Tip: zet de AMPLIFi Remote-app in Split View naast ToneMatch en neem de waarden over (Drive, EQ, mix van delay en reverb; ToneMatch 0-10 = de knopstand in de app). '
        : 'Tip: neem de waarden over in de AMPLIFi Remote-app (Drive, EQ, mix van delay en reverb). ') +
      'Of stuur de toon vanaf een computer met Chrome of Edge.'
    );
  }
  return 'Deze browser kan geen Bluetooth-seriële verbinding openen (Web Serial). Gebruik Chrome of Edge 117 of nieuwer op een computer; zoeken en de voorgestelde toon werken hier wel.';
}

export const FX = new Amplifi({
  log: fxLog,
  status: fxSet,
  statusIsError: () => /err/.test($('fxStatus').className),
  ui: fxUi,
  noSerialText: noSendText,
  browserNotes: () =>
    FIREFOX
      ? [
          'Firefox: Bluetooth via Web Serial is in Firefox niet getest en Firefox toont alle seriële poorten. Werkt het niet, gebruik dan Chrome of Edge.',
        ]
      : [],
});

let sending = false;

export function previewAmp(reset = false): void {
  const change = $in('fxChangeAmp');
  const current = fxBlock(FX.tone, 'Amp');
  const target = FX.ready && current !== '–' ? suggestedAmp($sel('cat').value, FX.ids) : undefined;
  change.disabled = !target || current === target || sending;
  if (reset || !target || current === target) change.checked = false;
  $('fxPreview').textContent = !FX.ready ? 'Verbind de FX100 om het model te zien.'
    : !target ? 'Geen passend model gevonden. Behoud ' + current + '.'
    : current === target ? 'Huidig model: ' + current + '. Geen wissel nodig.'
    : change.checked ? 'Bij sturen: ' + current + ' → ' + target + '. Zet het volume eerst laag.'
    : 'Behoud ' + current + '. Voorstel: ' + target + '.';
}

function fxUi(): void {
  previewAmp();
  $('fxBtn').textContent = FX.port ? 'Verbreek' : 'Verbind via Bluetooth';
  $btn('fxReadBtn').disabled = sending || !FX.ready;
  const t = FX.tone;
  $('fxInfo').textContent = FX.ready
    ? `Firmware ${fmtVer(FX.fw)}` +
      (t
        ? ` · live toon "${t.name || 'naamloos'}" · Amp ${fxBlock(t, 'Amp')} · FX1-4: ${['FX1', 'FX2', 'FX3', 'FX4'].map((s) => fxBlock(t, s)).join(', ')}`
        : '')
    : '';
  if (FX.ready && !/err/.test($('fxStatus').className)) fxSet('Verbonden. Wijzigingen gaan naar de live toon van de FX100.', 'ok');
  notifyTop();
}

/** Sends one knob (live). */
function fxLive(key: string): void {
  if (!sending && FX.ready && FX.tone) for (const it of fxPlan(FX.tone, vals, on, key).plan) FX.queue(it);
}

async function fxSend(): Promise<void> {
  const st = 'sendStatus';
  if (!FX.ready) {
    setStatus(st, 'Verbind eerst de FX100 (Stap 1, Verbind via Bluetooth).', 'err');
    return;
  }
  if (sending) return;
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
    $(st).textContent = 'Live toon lezen…';
    let t = await FX.readLive();
    if (target && fxBlock(t, 'Amp') !== target) {
      if (fxBlock(t, 'Amp') !== original) throw new Error('De versterker is gewijzigd. Controleer het voorstel opnieuw.');
      $(st).textContent = 'Versterker wisselen naar ' + target + '…';
      t = await FX.loadAmp(target);
    }
    const { plan, skip } = fxPlan(t, values, enabled);
    if (!plan.length) {
      throw new Error('niets te sturen: de live toon heeft geen Amp-, delay- of reverbinstellingen die ToneMatch herkent.');
    }
    const refused: string[] = [];
    for (const [i, it] of plan.entries()) {
      $(st).textContent = `Sturen ${i + 1}/${plan.length}: ${it.label}…`;
      if (!(await FX.setParam(it.block, it.param, it.kind, it.v))) refused.push(it.label);
    }
    $(st).textContent = 'Teruglezen ter controle…';
    await sleep(300);
    const back = await FX.readLive();
    if (target && fxBlock(back, 'Amp') !== target) throw new Error('Versterkermodel niet bevestigd: ' + target);
    const wrong = plan.filter((it) => !fxSame(back, it)).map((it) => it.label);
    setStatus(
      st,
      (target ? 'Model bevestigd: ' + target + '. ' : '') +
      `${plan.length - wrong.length} van ${plan.length} instellingen staan op de FX100 (teruggelezen).` +
        (wrong.length ? ' Niet bevestigd: ' + wrong.join(', ') + '.' : '') +
        (refused.length ? ' Geweigerd: ' + refused.join(', ') + '.' : '') +
        (skip.length ? ' Overgeslagen: ' + skip.join(', ') + '.' : '') +
        ' Alleen de live toon is veranderd: opslaan doe je op de FX100.',
      wrong.length ? 'err' : 'ok',
    );
  } catch (e) {
    setStatus(st, 'Mislukt: ' + (e as Error).message, 'err');
  }
  sending = false;
  $sel('devSel').disabled = false;
  fx100.buttons(fx100.canSend());
  previewAmp(true);
  $btn('sendBtn').disabled = !fx100.canSend();
}

// The FX100 only has these ToneMatch knobs (Definition, Clarity, cab, drive and modulation blocks do not exist there)
const FXKEEP: Record<string, string[]> = { amp: ['gain'], eq: ['bass', 'mid', 'treble', 'presence'], dly: ['dly_mix'], rev: ['rev_mix'] };
const FXT: Record<string, string> = { amp: 'Versterker (Amp)', dly: 'Delay (FX1-3)', rev: 'Reverb (FX4)' };
const FXG: Record<string, Group> = Object.fromEntries(
  Object.entries(FXKEEP).map(([g, keys]) => [
    g,
    {
      ...G[g],
      t: FXT[g] || G[g].t,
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
  sendLabel: 'Stuur naar FX100',
  statusId: 'fxStatus',
  audioMatch: /amplifi|fx ?100|line ?6/i,
  audioHint: 'Dit lijkt niet de FX100: kies de AMPLIFi FX100 in de lijst (USB-kabel).',
  canSend: () => !!navigator.serial,
  noSendText,
  noteText: () =>
    'Het versterkermodel blijft standaard gelijk. Kies cab en effecten zelf op de FX100. ToneMatch zet Drive, de EQ en de mix en aan/uit van de delay (een delay- of echomodel in FX1-3) en de reverb (FX4) op de live toon, en leest die daarna terug ter controle. Opslaan doe je op de FX100 zelf.',
  groups: () => FXG,
  recText: (g, t) => (g === 'amp' ? t.replace(/^Zoek een /, 'Kies op de FX100 een ').replace(/profiel/g, 'versterkermodel') : t),
  send: fxSend,
  liveKnob: (_g, key) => fxLive(key),
  liveSwitch: (g) => fxLive(g === 'dly' ? 'dly_mix' : 'rev_mix'),
  onLiveToggle: () => {},
  targetLabel: () => (FX.tone ? 'Live: ' + (FX.tone.name || 'naamloos') : 'Geen toon gelezen'),
  targetReady: () => FX.ready,
  errorLed: () => true,
  buttons: (ok) => {
    $btn('fxBtn').disabled = !ok;
    $btn('fxReadBtn').disabled = !(ok && FX.ready);
  },
  release: async () => {
    if (FX.port) await FX.disconnect();
  },
};

export function initFx100(): void {
  $in('fxChangeAmp').onchange = () => previewAmp();
  $('fxBtn').onclick = async () => {
    if (FX.port) {
      await FX.disconnect();
      return;
    }
    $btn('fxBtn').disabled = true;
    try {
      await FX.connect();
    } catch (e) {
      const msg = (e as Error).message;
      fxLog('Mislukt: ' + msg);
      fxSet(msg, 'err');
      await FX.disconnect();
    } finally {
      $btn('fxBtn').disabled = !fx100.canSend();
      fxUi();
    }
  };
  $('fxReadBtn').onclick = () => {
    FX.readLive().catch((e: Error) => fxSet(e.message, 'err'));
  };
}

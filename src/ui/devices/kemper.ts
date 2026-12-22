// Kemper Profiler Stage over Web MIDI, the page side: port choices, rig list, buttons, statuses and the diagnosis.
// kemper-stage.ts talks to the Stage: it only writes to the rig you chose, after checking by its name that it is active.

import { t, type Key } from '../../i18n/index.ts';
import { $, $btn, $in, $sel, esc, notifyTop, setStatus, store } from '../../lib/dom.ts';
import { settings, slotError, to14, type Result, type Setting } from '../../devices/kemper-check.ts';
import { createStage, hex2, NAMEQ } from '../../devices/kemper-stage.ts';
import { clearReport, hasReport, sendReset, sendStarted, sendStopped, showReport, tellChange } from '../verification.ts';
import { APP, IOS } from '../../lib/env.ts';
import { hide } from '../../lib/private.ts';
import { app, fxType, on, vals } from '../../state.ts';
import { CATS, isCategory, type Category } from '../../tone/data.ts';
import { G, SLOT, TYPE_PARAM, type SlotName } from '../../tone/params.ts';
import { matchRigs } from '../../tone/rigs.ts';
import type { Device } from '../../devices/device.ts';

// No Web MIDI: iPhone/iPad (Safari has none, and every browser on iOS uses Safari), Firefox without permission.
// Searching, the suggested tone, "Remember for artist" and the tone analysis still work; only sending does not.
const noMidi = (): string => t(IOS ? 'kemper.noMidiIos' : 'kemper.noMidi');

/** The Stage, with the page around it. */
const stage = createStage({
  route: () => ({
    device: $sel('devSel').value, rig: $sel('rigSel').value, input: $sel('inSel').value, output: $sel('outSel').value,
    channel: +$in('ch').value || 1, proto: $sel('proto').value,
  }),
  useInput: (id) => { $sel('inSel').value = id; },
  live: () => $in('live').checked,
  stopLive: () => { $in('live').checked = false; },
  sendStatus: (text, kind) => setStatus('sendStatus', text, kind),
  scanStatus: (text, kind) => setStatus('scanSt', text, kind),
  changed: notifyTop,
  tellChange,
  monitor: (line) => {
    $('mon').textContent = (line + '\n' + $('mon').textContent).split('\n').slice(0, 60).join('\n');
  },
  clearReport, sendStarted, sendReport: showResults, sendStopped,
}, { rigs: store.get('rigs', []), nameMethod: store.get('nameMethod', { key: 'rig43', h: 0 }) });

/** Effect slot chosen per movable group (drive, cmp, mod). */
const SC: Record<string, SlotName> = store.get('slots', { drive: 'A', cmp: 'B', mod: 'MOD' });
export const slotOf = (g: string): SlotName | undefined => SC[g] || G[g].slot;
export function setSlot(g: string, slot: SlotName): void {
  SC[g] = slot;
  store.set('slots', SC);
}
const pageOf = (g: string): number => G[g].pg || SLOT[slotOf(g) as SlotName];

function fillPorts(): void {
  const { access } = stage;
  if (!access) return;
  // keep the earlier choice (statechange also fires when a port is opened)
  const po = $sel('outSel').value;
  const pi = $sel('inSel').value;
  const o = [...access.outputs.values()];
  const i = [...access.inputs.values()];
  for (const p of [...o, ...i]) hide('port', p.name ?? '');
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
  stage.portsChanged({ input: pi, output: po });
}

function invalidateCheck(): void {
  if (stage.sending) stage.disarm();
  if (hasReport()) stage.clearCheck();
}

function showResults({ target, via, results }: { target: string; via: string; results: Result[] }): void {
  const ok = results.filter(r => r.actual === r.expected).length;
  const unknown = results.filter(r => r.actual === null).length;
  const wrong = results.length - ok - unknown;
  const retries = results.filter(r => r.retried).length;
  showReport(results.map(r => ({
    label: r.label, expected: String(r.expected), actual: r.actual === null ? null : String(r.actual),
    matches: r.actual === r.expected, retried: r.retried,
  })), t('kemper.rawNote'));
  setStatus('sendStatus', [
    t('kemper.sent', { rig: target, via, ok, total: results.length }),
    wrong ? t('kemper.differs', { n: wrong }) : '',
    unknown ? t('kemper.unconfirmed', { n: unknown }) : '',
    retries ? t('dev.retried', { n: retries }) : '',
    t('kemper.saveOnStage'),
  ].filter(Boolean).join(' '),
    wrong ? 'err' : unknown ? '' : 'ok');
}

async function sendAll(): Promise<void> {
  if (stage.busy) return;
  let plan: Setting[];
  try {
    plan = settings(pageOf, vals, on, fxType);
  } catch (e) {
    // two blocks in one slot, or no valid value: said before anything is locked or sent
    stage.clearCheck();
    setStatus('sendStatus', (e as Error).message, 'err');
    return;
  }
  // up to its first wait, before anything goes out, this runs at once: it takes the target and ports of the click
  const sent = stage.send(plan);
  const controls = ['devSel', 'rigSel', 'inSel', 'outSel', 'proto', 'ch', 'sendBtn', 'midiBtn', 'testBtn', 'scanBtn', 'selBtn', 'cat', 'gtr', 'live', 'saveBtn', 'matchBtn', 'autoRig'];
  const restore = controls.map(id => {
    const input = $in(id);
    const was = input.disabled;
    input.disabled = true;
    return () => { input.disabled = was; };
  });
  const locked = [$('backBtn'), $('groups'), $('catChips'), $('partChips'), $('gtrChips'), $('goBtn').closest('section')!, $('library'), $('play'), $('savedToggle'), $('rigList')];
  for (const element of locked) element.inert = true;
  try {
    await sent;
  } finally {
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
  if (stage.busy) pending = true;
  else pickRig(false);
}

/** Fills the rig choice. With "Kies automatisch" on, the rig whose name fits the tone type best is chosen (not loaded).
 *  A rig the user chose stays until another song or tone type. */
export function fillRigSel(): void {
  const prev = $sel('rigSel').value;
  $('rigSel').innerHTML =
    `<option value="">${t('kemper.pickRig')}</option><option value="current">${t('kemper.currentRig')}</option>` +
    stage.rigs.map((x) => `<option value="${x.perf}:${x.slot}">${esc(x.name)} (P${x.perf + 1}-${x.slot})</option>`).join('');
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
  if (!stage.rigs.length) {
    if (asked) setStatus('scanSt', t('kemper.scanFirst'), 'err');
    return;
  }
  const best = matchRigs(stage.rigs.map((r) => r.name), cat);
  if (!best.length) {
    const none = t('kemper.noMatch', { type: CATS[cat], hint: t(AMP_HINT[cat]) });
    setStatus('scanSt', none, asked ? 'err' : '');
    // chosen along with a suggestion: say it on the page too, the rig card is in the closed device sheet
    if (!asked && !$('sendStatus').textContent) setStatus('sendStatus', none);
    return;
  }
  const r = stage.rigs[best[0].index];
  const value = r.perf + ':' + r.slot;
  const others = best.slice(1, 3).map((m) => '"' + stage.rigs[m.index].name + '"');
  if ($sel('rigSel').value !== value) {
    $sel('rigSel').value = value;
    stage.disarm();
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
  $('rigCount').textContent = stage.rigs.length ? t('kemper.rigsSaved', { n: stage.rigs.length }) : t('rig.notScanned');
  $('rigList').innerHTML = stage.rigs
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
        stage.disarm();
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
  const st = 'scanSt';
  if (!stage.access?.inputs.size) {
    setStatus(
      st,
      t('kemper.connectFirst'),
      'err',
    );
    return;
  }
  const from = Math.max(0, +$in('pFrom').value - 1);
  const to = Math.max(from, +$in('pTo').value - 1);
  if (stage.nameMethod.key === 'pos') {
    stage.listByPosition(from, to);
    store.set('rigs', stage.rigs);
    renderRigs();
    pending = false; // rigs without names: nothing to match
    setStatus(st, t('kemper.byNumber'), 'ok');
    return;
  }
  $(st).className = 'status';
  $('scanBtn').textContent = t('kemper.stopScan');
  const failed = await stage.scan(from, to, (rig) => {
    $(st).textContent = `Performance ${rig.perf + 1}, slot ${rig.slot}: ${rig.name}`;
  });
  if (failed) setStatus(st, failed.message, 'err');
  else $(st).className = 'status ok';
  $('scanBtn').textContent = t('rig.scan');
  store.set('rigs', stage.rigs);
  renderRigs();
  if (failed) pending = false; // keep the error on the page
}

// ---------- Diagnosis: walks through every possible cause and says what is wrong ----------


/** What to check when the Stage gives no answer or no port: shown by the diagnosis. */
function checklist(add: (ok: boolean | null, text: string) => void): void {
  add(null, t(APP ? 'diag.directionTestApp' : 'diag.directionTest'));
  add(null, t(APP ? 'diag.checklistApp' : 'diag.checklist'));
}

/** The last diagnosis, for a problem report. */
let diagnosis: string[] = [];

async function diagnose(): Promise<void> {
  const st = 'midiStatus';
  const L: string[] = diagnosis = [];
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
    if (!stage.access) {
      try {
        const access = await navigator.requestMIDIAccess({ sysex: true });
        access.onstatechange = fillPorts;
        stage.access = access;
        fillPorts();
      } catch (e) {
        add(false, t('diag.accessDenied', { error: (e as Error).message }));
        return;
      }
    }
    const a = stage.access;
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
    add(a.sysexEnabled !== false, t('diag.sysexInConn', { state: a.sysexEnabled ? t('common.on') : t('diag.sysexOff') }));
    const { hit, raw, seen, sendError } = await stage.probeNames((key, header, r) => {
      add(r != null, `${t('diag.nameTry', { query: t(NAMEQ[key].t), header: hex2(header), result: r ? t('diag.answered', { text: r.text, port: r.port.name ?? '' }) : t('common.noAnswer') })}`);
    });
    add(null, t('diag.sysexSeen', { list: raw.length ? '\n    ' + raw.slice(0, 12).join('\n    ') : t('common.none') }));
    if (sendError) add(false, t('diag.sendError', { error: sendError }));
    const other = Object.entries(seen)
      .map(([id, c]) => `${a.inputs.get(id)?.name || id}: ${c}`)
      .join(', ');
    add(null, t('diag.received', { list: other || t('diag.noMessage') }));
    if (hit) {
      stage.nameMethod = { key: hit.key, h: hit.h };
      store.set('nameMethod', stage.nameMethod);
      setStatus(st, t('diag.bothWays', { rig: hit.name, via: t(NAMEQ[hit.key].t) }), 'ok');
      add(stage.sawRigMsg || null, t(stage.sawRigMsg ? 'diag.rigMsgs' : 'diag.noRigMsgs'));
      return;
    }
    // the fallback needs the Stage to send something back; with nothing at all it would only fail later
    if (other) {
      stage.nameMethod = { key: 'pos' };
      store.set('nameMethod', stage.nameMethod);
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
    if (stage.access?.outputs.get($sel('outSel').value)?.state !== 'connected') return 'off';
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
    if (stage.busy || rig.disabled || !id || ![...rig.options].some((o) => o.value === id)) return false;
    if (rig.value !== id) {
      rig.value = id;
      rig.dispatchEvent(new Event('change'));
    }
    return true;
  },
  busy: () => stage.busy,
  log: () => [
    { title: t('conn.monitor'), lines: ($('mon').textContent ?? '').split('\n').filter((x) => x.startsWith('[')).reverse() },
    { title: t('conn.diagTitle'), lines: diagnosis.flatMap((x) => x.split('\n')) },
  ],
  noSendText: noMidi,
  noteText: () =>
    t('kemper.note'),
  fxTypes: true,
  liveType: (g) => {
    if (!stage.armed || stage.busy || !fxType[g]) return;
    const page = pageOf(g);
    // a type replaces the whole effect in the slot, so never in the slot of another block
    if (Object.keys(G).some((x) => x !== g && pageOf(x) === page)) {
      setStatus('sendStatus', slotError(), 'err');
      return;
    }
    // the new type starts from its own defaults: this block's knobs and switch go again, TYPE_MS after the type
    // (flushLiveWrites); like every live write, only after the rig check
    try {
      stage.liveWrite(page, TYPE_PARAM, fxType[g]);
      for (const [k, [num]] of Object.entries(G[g].p)) stage.liveWrite(page, num, to14(vals[k]));
      stage.liveWrite(page, G[g].sw || 3, on[g] ? 1 : 0);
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
    if (!stage.armed || stage.busy) return;
    try {
      stage.liveWrite(pageOf(g), G[g].p[k][0], to14(vals[k]));
    } catch {
      /* not a valid value: nothing is sent */
    }
  },
  livePending: () => stage.livePending,
  liveSwitch: (g, isOn) => {
    if (!stage.armed || stage.busy) return;
    stage.liveWrite(pageOf(g), G[g].sw || 3, isOn ? 1 : 0);
  },
  onLiveToggle: () => {
    if (!$in('live').checked) {
      stage.dropLive();
      return;
    }
    if (stage.needsSlotMessage()) {
      $in('live').checked = false;
      setStatus('sendStatus', t('kemper.liveNeedsName'), 'err');
      return;
    }
    if (!stage.armed) {
      setStatus('sendStatus', t('kemper.liveNeedsRig'), 'err');
    }
  },
  targetLabel: () => {
    const o = $sel('rigSel').selectedOptions[0];
    return o && o.value ? (o.textContent ?? '') : t('top.noRig');
  },
  targetReady: () => stage.armed,
  errorLed: () => !!stage.access,
  buttons: (ok) => {
    for (const id of ['midiBtn', 'testBtn', 'scanBtn', 'selBtn']) $btn(id).disabled = !ok;
  },
  release: async () => { stage.disarm(); invalidateCheck(); sendReset(); },
};

// Diagnosis, scan, rig selection and read-back share one SysEx reply handler.
function exclusive(action: () => Promise<void>): () => Promise<void> {
  return async () => {
    if (stage.busy) {
      if (action === scan) stage.stopScan();
      return;
    }
    stage.busy = true;
    notifyTop();
    stage.disarm();
    stage.dropLive();
    invalidateCheck();
    $btn('sendBtn').disabled = true;
    $sel('devSel').disabled = true;
    try {
      if (!(await stage.liveCheckDone())) {
        setStatus('midiStatus', t('kemper.checkBusy'), 'err');
        return;
      }
      await action();
    } finally {
      stage.busy = false;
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
    $(id).addEventListener('change', () => { stage.disarm(); invalidateCheck(); });
  }
  $('inSel').addEventListener('change', () => { stage.forgetPosition($sel('inSel').value); });
  $('rigSel').addEventListener('change', () => { handPicked = true; });
  $('midiBtn').onclick = exclusive(async () => {
    setStatus('midiStatus', t(APP ? 'kemper.lookingApp' : 'kemper.looking'));
    try {
      const access = await navigator.requestMIDIAccess({ sysex: true });
      access.onstatechange = fillPorts;
      stage.access = access;
      fillPorts();
      // with no output, fillPorts' own status says what to check: "Verbonden" would hide it
      if (access.outputs.size) setStatus('midiStatus', t('kemper.connected'), 'ok');
    } catch (e) {
      setStatus('midiStatus', t('kemper.midiDenied', { error: (e as Error).message }), 'err');
    }
  });
  $('selBtn').onclick = exclusive(async () => {
    try {
      const n = await stage.prepareTarget();
      setStatus('scanSt', t('kemper.loaded', { rig: n, via: stage.via }), 'ok');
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
    if (stage.busy) return;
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

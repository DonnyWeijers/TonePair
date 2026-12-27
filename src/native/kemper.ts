// The Kemper in the native app: the ports, the rigs, the scan and the diagnosis. src/devices/kemper-stage.ts talks to
// the Stage and checks the rig before every write; the page's side of this is src/ui/devices/kemper.ts.

import { t, type Key } from '../i18n/index.ts';
import { hide } from '../lib/private.ts';
import type { Device } from '../devices/device.ts';
import { settings, slotError, to14, type Setting } from '../devices/kemper-check.ts';
import { createStage, hex2, NAMEQ, type NameMethod, type Rig } from '../devices/kemper-stage.ts';
import { CATS, isCategory, type Category } from '../tone/data.ts';
import { G, SLOT, TYPE_PARAM, type SlotName } from '../tone/params.ts';
import { matchRigs } from '../tone/rigs.ts';
import { MAX_LINES } from '../report.ts';
import type { Context } from './context.ts';

/** Amps that fit a tone type, for when no rig name fits. */
const AMP_HINT: Record<Category, Key> = {
  clean: 'kemper.amps.clean', edge: 'kemper.amps.edge', crunch: 'kemper.amps.crunch',
  rhythm_drive: 'kemper.amps.rhythm_drive', lead: 'kemper.amps.lead', high_gain: 'kemper.amps.high_gain',
};
const isKemper = (p: { name?: string | null }): boolean => /kemper|profiler/i.test(p.name ?? '');

export type Kemper = ReturnType<typeof createKemper>;

/** `midi`: the way to the ports now, which the demo replaces. */
export function createKemper(c: Context, midi: () => ((o?: MIDIOptions) => Promise<MIDIAccess>) | undefined) {
  const { store } = c;
  let input = '';
  let output = '';
  let rig = '';
  let channel = 1;
  let proto = 'nrpn';
  let autoRig = false;
  let slots: Record<string, SlotName> = {};
  let monitor: string[] = [];
  let diagnosis: string[] = [];
  let scanning = false;

  const makeStage = () => createStage({
    route: () => ({ device: c.dev().id, rig, input, output, channel, proto }),
    useInput: (id) => { input = id; },
    live: () => c.live,
    stopLive: () => { c.live = false; },
    sendStatus: (text, kind) => c.status('send', text, kind),
    scanStatus: (text, kind) => c.status('scan', text, kind),
    changed: () => c.touch(),
    tellChange: (what) => c.send.tellChange(what),
    monitor: (line) => { monitor = [...monitor.slice(1 - MAX_LINES), line]; },
    clearReport: () => c.send.clearReport(),
    sendStarted: () => c.send.started(),
    progress: (n, total) => c.send.progress(n, total),
    sendReport: ({ target, via, results }) => {
      const ok = results.filter((r) => r.actual === r.expected).length;
      const unknown = results.filter((r) => r.actual === null).length;
      const wrong = results.length - ok - unknown;
      const retries = results.filter((r) => r.retried).length;
      c.send.showReport(results.map((r) => ({
        label: r.label, expected: String(r.expected), actual: r.actual === null ? null : String(r.actual),
        matches: r.actual === r.expected, retried: r.retried,
      })), t('kemper.rawNote'));
      c.status('send', [
        t('kemper.sent', { rig: target, via, ok, total: results.length }),
        wrong ? t('kemper.differs', { n: wrong }) : '',
        unknown ? t('kemper.unconfirmed', { n: unknown }) : '',
        unknown === results.length ? stage.channelHint() : '',
        retries ? t('dev.retried', { n: retries }) : '',
        t('kemper.saveOnStage'),
      ].filter(Boolean).join(' '), wrong ? 'err' : unknown ? '' : 'ok');
    },
    sendStopped: (written, total) => c.send.stopped(written, total),
  }, { rigs: store.get<Rig[]>('rigs', []), nameMethod: store.get<NameMethod>('nameMethod', { key: 'rig43', h: 0 }) });
  let stage: ReturnType<typeof createStage>;

  /** Reads the settings: at the start, and when the demo goes on or off, which keeps its own. */
  function load(): void {
    channel = store.get('ch', 1);
    proto = store.get('proto', 'nrpn');
    autoRig = store.get('autoRig', false);
    slots = store.get('slots', { drive: 'A', cmp: 'B', mod: 'MOD' } as Record<string, SlotName>);
    input = output = rig = '';
    monitor = [];
    diagnosis = [];
    if (stage) {
      stage.disarm();
      if (stage.access) stage.access.onstatechange = null;
      stage.access?.inputs.forEach((p) => { p.onmidimessage = null; });
    }
    stage = makeStage();
    c.status('midi', t('kemper.notConnectedApp'));
    c.status('scan', '');
  }
  load();

  const slotOf = (g: string): SlotName | undefined => slots[g] || G[g]?.slot;
  const pageOf = (g: string): number => G[g].pg || SLOT[slotOf(g) as SlotName];

  function fillPorts(): void {
    const { access } = stage;
    if (!access) return;
    const was = { input, output };
    const o = [...access.outputs.values()];
    const i = [...access.inputs.values()];
    for (const p of [...o, ...i]) hide('port', p.name ?? '');
    c.status('midi', o.length
      ? t('kemper.ports', { outs: o.map((p) => p.name).join(', '), ins: i.map((p) => p.name).join(', ') || t('common.none') })
      : t('kemper.noPortsApp'), o.length ? 'ok' : 'err');
    // the earlier choice stays while its port is there; else the Kemper, and for the output else the first one
    if (!o.some((p) => p.id === output)) output = (o.find(isKemper) ?? o[0])?.id ?? '';
    if (!input || !i.some((p) => p.id === input)) input = (i.find(isKemper) ?? (i.length === 1 ? i[0] : undefined))?.id ?? '';
    stage.portsChanged(was);
    c.touch();
  }

  function invalidateCheck(): void {
    if (stage.sending) stage.disarm();
    if (c.send.hasReport) stage.clearCheck();
  }

  // ---------- the rig ----------

  /** Song and tone type the rig was last chosen for, and whether the player chose the rig themselves for it. */
  let pickedFor = '';
  let handPicked = false;
  /** A suggestion or scan came in while the Stage was busy: choose the rig when it is free again. */
  let pending = false;

  const rigId = (r: Rig): string => r.perf + ':' + r.slot;
  const targets = (): { id: string; label: string }[] =>
    [{ id: 'current', label: t('kemper.currentRig') }, ...stage.rigs.map((r) => ({ id: rigId(r), label: `${r.name} (P${r.perf + 1}-${r.slot})` }))];

  function setRig(id: string): void {
    if (rig === id) return;
    rig = id;
    stage.disarm();
    invalidateCheck();
    c.touch();
  }

  /** Chooses the scanned rig whose name fits the tone type best. Nothing is loaded: that and the name check stay with
   *  the send (prepareTarget). */
  function pickRig(asked: boolean): void {
    const cat = c.card.category();
    if (!c.card.song() || !isCategory(cat)) {
      if (asked) c.status('scan', t('kemper.searchFirst'), 'err');
      return;
    }
    if (!stage.rigs.length) {
      if (asked) c.status('scan', t('kemper.scanFirst'), 'err');
      return;
    }
    const best = matchRigs(stage.rigs.map((r) => r.name), cat);
    if (!best.length) {
      const none = t('kemper.noMatch', { type: CATS[cat], hint: t(AMP_HINT[cat]) });
      c.status('scan', none, asked ? 'err' : '');
      if (!asked && !c.statuses.send.text) c.status('send', none);
      return;
    }
    const r = stage.rigs[best[0].index];
    const others = best.slice(1, 3).map((m) => '"' + stage.rigs[m.index].name + '"');
    setRig(rigId(r));
    c.status('scan', [
      t('kemper.matched', { type: CATS[cat], rig: r.name, words: best[0].words.join(', ') }),
      others.length ? t('kemper.alsoPossible', { list: others.join(', ') }) : '',
      t('kemper.loadOrSend'),
    ].filter(Boolean).join(' '), 'ok');
  }
  function autoPick(): void {
    if (!autoRig || handPicked) return;
    if (stage.busy) pending = true;
    else pickRig(false);
  }
  function pickPending(): void {
    if (!pending) return;
    pending = false;
    autoPick();
  }
  /** Another song or tone type, or other rigs. A rig the player chose stays until another song or tone type. */
  function toneChanged(): void {
    if (rig && !targets().some((x) => x.id === rig)) setRig('');
    const s = c.card.song();
    const key = JSON.stringify([s?.artist, s?.song, c.card.category()]);
    if (key !== pickedFor) {
      pickedFor = key;
      handPicked = false;
    }
    autoPick();
  }

  // ---------- one thing at a time: they share the handler of the Stage's answers ----------

  async function exclusive(action: () => Promise<void>): Promise<void> {
    if (stage.busy) return;
    stage.busy = true;
    stage.disarm();
    stage.dropLive();
    invalidateCheck();
    c.touch();
    const mine = stage;
    try {
      if (!(await stage.liveCheckDone())) {
        c.status('midi', t('kemper.checkBusy'), 'err');
        return;
      }
      await action();
    } finally {
      mine.busy = false;
      c.send.tellChange('other'); // another rig may be loaded now
      pickPending();
      c.touch();
    }
  }

  async function open(): Promise<void> {
    const access = await midi()!({ sysex: true });
    access.onstatechange = fillPorts;
    stage.access = access;
    fillPorts();
  }

  const connect = (): Promise<void> => exclusive(async () => {
    c.status('midi', t('kemper.lookingApp'));
    try {
      await open();
      // with no output, the status of fillPorts says what to check
      if (stage.access?.outputs.size) c.status('midi', t('kemper.connected'), 'ok');
    } catch (e) {
      c.status('midi', t('kemper.midiDenied', { error: (e as Error).message }), 'err');
    }
  });

  async function scanRigs(first: number, last: number): Promise<void> {
    if (!stage.access?.inputs.size) return c.status('scan', t('kemper.connectFirst'), 'err');
    const from = Math.max(0, first - 1);
    const to = Math.max(from, Math.min(124, last - 1));
    if (stage.nameMethod.key === 'pos') {
      stage.listByPosition(from, to);
      store.set('rigs', stage.rigs);
      toneChanged();
      pending = false; // rigs without names: nothing to match
      return c.status('scan', t('kemper.byNumber'), 'ok');
    }
    scanning = true;
    c.status('scan', '');
    const mine = stage;
    const failed = await stage.scan(from, to, (r) => {
      hide('rig', r.name);
      c.status('scan', `Performance ${r.perf + 1}, slot ${r.slot}: ${r.name}`);
    });
    scanning = false;
    if (mine !== stage) return; // the demo went on or off
    if (failed) c.status('scan', failed.message, 'err');
    else c.status('scan', c.statuses.scan.text, 'ok');
    store.set('nameMethod', stage.nameMethod); // the scan may have found another way to ask
    store.set('rigs', stage.rigs);
    toneChanged();
    if (failed) pending = false; // keep the error on the screen
  }

  /** Walks through every possible cause and says what is wrong. */
  async function diagnose(): Promise<void> {
    const L: string[] = (diagnosis = []);
    const add = (ok: boolean | null, text: string): void => {
      L.push((ok === true ? '✔ ' : ok === false ? '✖ ' : '• ') + text);
      c.touch();
    };
    const checklist = (): void => {
      add(null, t('diag.directionTestApp'));
      add(null, t('diag.checklistApp'));
    };
    c.status('midi', t('diag.running'));
    try {
      if (!stage.access) {
        try {
          await open();
        } catch (e) {
          add(false, t('diag.accessDenied', { error: (e as Error).message }));
          c.status('midi', t('kemper.midiDenied', { error: (e as Error).message }), 'err');
          return;
        }
      }
      const a = stage.access as unknown as MIDIAccess;
      const o = [...a.outputs.values()];
      const i = [...a.inputs.values()];
      add(o.length > 0, t('diag.outputs', { list: o.map((p) => p.name).join(', ') || t('common.none') }));
      add(i.length > 0, t('diag.inputs', { list: i.map((p) => p.name).join(', ') || t('common.none') }));
      if (!o.length || !i.length) {
        add(false, t('diag.noPort'));
        checklist();
        c.status('midi', t('kemper.noPortsApp'), 'err');
        return;
      }
      if (!o.some(isKemper)) add(null, t('diag.noKemperName'));
      const { hit, raw, seen, sendError } = await stage.probeNames((key, header, r) => {
        add(r != null, t('diag.nameTry', {
          query: t(NAMEQ[key].t), header: hex2(header),
          result: r ? t('diag.answered', { text: r.text, port: r.port.name ?? '' }) : t('common.noAnswer'),
        }));
      });
      add(null, t('diag.sysexSeen', { list: raw.length ? '\n    ' + raw.slice(0, 12).join('\n    ') : t('common.none') }));
      if (sendError) add(false, t('diag.sendError', { error: sendError }));
      const other = Object.entries(seen).map(([id, n]) => `${a.inputs.get(id)?.name || id}: ${n}`).join(', ');
      add(null, t('diag.received', { list: other || t('diag.noMessage') }));
      if (hit) {
        stage.nameMethod = { key: hit.key, h: hit.h };
        store.set('nameMethod', stage.nameMethod);
        c.status('midi', t('diag.bothWays', { rig: hit.name, via: t(NAMEQ[hit.key].t) }), 'ok');
        add(stage.sawRigMsg || null, t(stage.sawRigMsg ? 'diag.rigMsgs' : 'diag.noRigMsgs'));
        return;
      }
      // the fallback needs the Stage to send something back; with nothing at all it would only fail later
      if (other) {
        stage.nameMethod = { key: 'pos' };
        store.set('nameMethod', stage.nameMethod);
        add(true, t('diag.fallback'));
        if (stage.channelHint()) add(false, stage.channelHint());
        c.status('midi', t('diag.fallbackStatus'), 'ok');
        return;
      }
      c.status('midi', t('diag.nothingBack'), 'err');
      checklist();
    } catch (e) {
      c.status('midi', (e as Error).message, 'err');
    }
  }

  const link = (): 'none' | 'off' | 'target' | 'ready' => {
    if (!midi()) return 'none';
    if (stage.access?.outputs.get(output)?.state !== 'connected') return 'off';
    return rig ? 'ready' : 'target';
  };
  const targetLabel = (): string => targets().find((x) => x.id === rig)?.label ?? t('top.noRig');

  const device: Device = {
    id: 'kemper',
    name: 'Kemper Profiler',
    short: 'Kemper',
    sendTo: 'Kemper',
    get blurb() { return t('dev.kemper.blurb'); },
    pill: 'Kemper',
    get sendLabel() { return t('send.rig'); },
    statusId: 'midi',
    audioMatch: /kemper|profiler/i,
    get audioHint() { return t('kemper.audioHint'); },
    canSend: () => !!midi(),
    link,
    steps: () => [
      { title: t('kemper.step1'), body: t('kemper.step1App') },
      { title: t('kemper.step2'), body: t('kemper.step2App') },
      { title: t('kemper.step3'), body: t('kemper.step3b') },
    ],
    help: () => [t('kemper.help2'), t('kemper.help4App'), t('kemper.help5')],
    targets,
    target: () => rig,
    // with the rig's name: a scan can find another rig in the same slot
    targetKey: () => [rig, output, input, channel, proto, targetLabel()].join('|'),
    targetFixed: () => rig !== 'current',
    chooseTarget: (id) => {
      if (stage.busy || !targets().some((x) => x.id === id)) return false;
      handPicked = true;
      setRig(id);
      return true;
    },
    busy: () => stage.busy,
    log: () => [
      { title: t('conn.monitor'), lines: monitor },
      { title: t('conn.diagTitle'), lines: diagnosis.flatMap((x) => x.split('\n')) },
    ],
    noSendText: () => t('kemper.noMidiIos'),
    noteText: () => t('kemper.note'),
    fxTypes: true,
    liveType: (g) => {
      if (!stage.armed || stage.busy || !c.fxType[g]) return;
      const page = pageOf(g);
      // a type replaces the whole effect in the slot, so never in the slot of another block
      if (Object.keys(G).some((x) => x !== g && pageOf(x) === page)) return c.status('send', slotError(), 'err');
      // the new type starts from its own defaults: this block's knobs and switch go again after the type
      try {
        stage.liveWrite(page, TYPE_PARAM, c.fxType[g]);
        for (const [k, [num]] of Object.entries(G[g].p)) stage.liveWrite(page, num, to14(c.vals[k]));
        stage.liveWrite(page, G[g].sw || 3, c.on[g] ? 1 : 0);
      } catch {
        /* not a valid value: nothing is sent */
      }
    },
    groups: () => G,
    get raiseText() { return t('part.raise.kemper'); },
    recText: (_g, text) => text,
    send: async () => {
      if (stage.busy) return;
      let plan: Setting[];
      try {
        plan = settings(pageOf, c.vals, c.on, c.fxType);
      } catch (e) {
        // two blocks in one slot, or no valid value: said before anything is sent
        stage.clearCheck();
        return c.status('send', (e as Error).message, 'err');
      }
      try {
        await stage.send(plan);
      } finally {
        pickPending();
        c.touch();
      }
    },
    invalidateCheck,
    liveKnob: (g, k) => {
      if (!stage.armed || stage.busy) return;
      try {
        stage.liveWrite(pageOf(g), G[g].p[k][0], to14(c.vals[k]));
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
      if (!c.live) return stage.dropLive();
      if (stage.needsSlotMessage()) {
        c.live = false;
        return c.status('send', t('kemper.liveNeedsName'), 'err');
      }
      if (!stage.armed) c.status('send', t('kemper.liveNeedsRig'), 'err');
    },
    targetLabel,
    targetReady: () => stage.armed,
    errorLed: () => !!stage.access,
    buttons: () => {},
    release: async () => {
      stage.disarm();
      invalidateCheck();
      c.send.reset();
    },
  };

  /** A port, the channel or the protocol: the rig has to be checked again. */
  function route(change: () => void): void {
    if (stage.busy) return;
    change();
    stage.disarm();
    invalidateCheck();
    c.touch();
  }

  return {
    device, slotOf, toneChanged, load, connect,
    setSlot(g: string, slot: SlotName): void {
      slots = { ...slots, [g]: slot };
      store.set('slots', slots);
    },
    diagnose: () => exclusive(diagnose),
    /** Loads the chosen rig and checks it. */
    loadRig: () => exclusive(async () => {
      try {
        const n = await stage.prepareTarget();
        c.status('scan', t('kemper.loaded', { rig: n, via: stage.via }), 'ok');
      } catch (e) {
        c.status('scan', (e as Error).message, 'err');
      }
    }),
    scan: (from: number, to: number) => exclusive(() => scanRigs(from, to)),
    stopScan: () => stage.stopScan(),
    match(): void {
      if (stage.busy) return;
      handPicked = false;
      pickRig(true);
    },
    set(what: string, value: string): void {
      if (what === 'autoRig') {
        autoRig = value === 'true';
        store.set('autoRig', autoRig);
        if (autoRig && !stage.busy) {
          handPicked = false;
          pickRig(true);
        }
        c.touch();
      } else if (what === 'channel' && Number.isInteger(+value) && +value >= 1 && +value <= 16) {
        route(() => store.set('ch', (channel = +value)));
      } else if (what === 'proto' && (value === 'nrpn' || value === 'sysex')) {
        route(() => store.set('proto', (proto = value)));
      } else if (what === 'input') {
        route(() => {
          input = value;
          stage.forgetPosition(value);
        });
      } else if (what === 'output') route(() => { output = value; });
    },
    view() {
      const port = (p: MIDIPort) => ({ id: p.id, name: p.name || '?' });
      return {
        inputs: [...(stage.access?.inputs.values() ?? [])].map(port), input,
        outputs: [...(stage.access?.outputs.values() ?? [])].map(port), output,
        channel, proto, autoRig, scanning, scanned: stage.rigs.length,
        count: stage.rigs.length ? t('kemper.rigsSaved', { n: stage.rigs.length }) : t('rig.notScanned'),
        scan: c.statuses.scan, diagnosis: diagnosis.join('\n'), monitor: [...monitor].reverse().join('\n'),
      };
    },
  };
}

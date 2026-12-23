// Other gear over MIDI in the native app: the player's own number per knob, and the output. src/devices/midi-cc.ts
// sends, one way: nothing answers, so nothing here says "verified". The page's side is src/ui/devices/midi.ts.

import { t } from '../i18n/index.ts';
import { hide } from '../lib/private.ts';
import type { Device } from '../devices/device.ts';
import { ccOutput, ccPlan, cleanCc, createCc, okCc, type CcMap } from '../devices/midi-cc.ts';
import { GENERIC, groupsFor } from '../tone/amps.ts';
import type { Context } from './context.ts';

const groups = () => groupsFor(GENERIC);
const knobs = (): string[] => Object.values(groups()).flatMap((g) => Object.keys(g.p));

export type Midi = ReturnType<typeof createMidi>;

export function createMidi(c: Context, midi: () => ((o?: MIDIOptions) => Promise<MIDIAccess>) | undefined) {
  let map: CcMap = cleanCc(c.store.get('midiCc', {}), knobs());
  let access: MIDIAccess | null = null;
  let out = '';
  /** The output the player chose. It is never replaced by another one: values would go to other gear. */
  let chosen: { id: string; name: string } | null = null;
  /** Every output seen since the app opened. */
  const ids = new Set<string>();
  /** Counts up when the device is let go: a connect that was still being asked for is dropped. */
  let gone = 0;
  /** The link as it was last seen, to notice what changed. */
  let seen = '';
  hide('name', map.name);

  const output = (): MIDIOutput | undefined => access?.outputs.get(out);
  const engine = createCc({ map: () => map, output });
  const name = (): string => map.name || t('dev.midi.short');
  const link = (): 'none' | 'off' | 'target' | 'ready' => {
    if (!midi()) return 'none';
    if (output()?.state !== 'connected') return 'off';
    return Object.keys(map.cc).length ? 'ready' : 'target';
  };
  const outputs = (): MIDIOutput[] => [...(access?.outputs.values() ?? [])].filter(ccOutput);

  function choose(port: MIDIOutput): void {
    chosen = { id: port.id, name: port.name ?? '' };
    c.store.set('midiCcOut', chosen.name);
  }

  function fillPorts(): void {
    const list = outputs();
    const want = chosen?.name ?? c.store.get<string>('midiCcOut', '');
    for (const p of access?.outputs.values() ?? []) hide('port', p.name ?? '');
    // the output of before, by its name when its id is new (one that was there all along is another device with the
    // same name); two with that name are for the player to choose from
    const named = want ? list.filter((p) => p.name === want && !ids.has(p.id)) : [];
    for (const p of list) ids.add(p.id);
    let port = list.find((p) => p.id === chosen?.id) ?? (named.length === 1 ? named[0] : undefined);
    if (!port && !chosen && !want && list.length === 1) port = list[0];
    if (port) choose(port);
    out = port?.id ?? '';
    if (port) c.status('cc', t('cc.connected', { port: port.name ?? '' }), 'ok');
    else if (list.length) c.status('cc', want ? t('cc.missing', { port: want }) : t('cc.pickOut'), 'err');
    else c.status('cc', t(c.store.demo ? 'cc.demo' : 'cc.noPorts'), 'err');
    if (seen && seen !== out) {
      c.send.clearReport(); // what was sent went to the other output
      c.send.tellChange('link');
    }
    seen = out;
    c.touch();
  }

  /** The settings changed: what was sent before was for other settings. */
  function changed(): void {
    c.store.set('midiCc', map);
    c.send.clearReport();
    c.send.tellChange('target');
  }

  const failed = (why: string): void => c.status('send', why, 'err');
  const nothing = (): void => {};

  const device: Device = {
    id: 'midi',
    get name() { return map.name || t('dev.midi.name'); },
    get short() { return name(); },
    get reportName() { return t('dev.midi.name'); }, // not what the player calls it
    get sendTo() { return name(); },
    get blurb() { return t('dev.midi.blurb'); },
    get pill() { return name(); },
    get sendLabel() { return t('cc.send', { name: name() }); },
    get chooseText() { return t('cc.fillIn'); },
    unchecked: true,
    statusId: 'cc',
    audioMatch: /./,
    audioHint: '',
    canSend: () => !!midi(),
    link,
    steps: () => [
      { title: t('cc.step1'), body: t('cc.step1b') },
      { title: t('cc.step2'), body: t('cc.step2b') },
      { title: t('cc.step3'), body: t('cc.step3b') },
    ],
    help: () => [t('cc.help1'), t('cc.help2'), t('cc.help3')],
    targets: () => [],
    target: () => '',
    targetKey: () => JSON.stringify([map, out]),
    chooseTarget: () => false,
    busy: () => engine.busy,
    noSendText: () => t('cc.noMidi'),
    noteText: () => t('cc.note', { name: name() }),
    groups,
    get raiseText() { return t('part.raise.manual'); },
    recText: (_, text) => text,
    send: async () => {
      if (engine.busy) return;
      c.send.clearReport();
      if (link() !== 'ready') return c.status('send', t(link() === 'target' ? 'cc.fillIn' : 'cc.gone'), 'err');
      const { send, hand } = ccPlan(map, groups(), c.vals, c.on);
      engine.drop(); // a turn of before would overwrite a value of this send
      c.send.started();
      c.status('send', t('bar.sending'));
      const { sent, failed: why } = await engine.send(send);
      if (why) {
        c.status('send', why, 'err');
        if (sent) c.send.stopped(sent, send.length);
        else c.send.reset();
        return;
      }
      const rest = hand.length ? ' ' + t('cc.rest', { list: hand.map((x) => `${x.label} ${x.value.toFixed(1)}`).join(', ') }) : '';
      c.status('send', t('cc.sent', { n: sent, name: name() }) + rest);
      c.send.only(sent);
    },
    invalidateCheck: () => c.send.clearReport(),
    log: () => [{ title: t('cc.title'), lines: [`${t('cc.channel')}: ${map.channel}`, ...Object.entries(map.cc).map(([k, n]) => `${k}: CC ${n}`)] }],
    liveKnob: (g, k) => {
      // a block that is off stays off: its mix is at 0 on the gear
      if (groups()[g]?.fx && !c.on[g]) return;
      if (k in map.cc) engine.live(k, c.vals[k], failed);
    },
    livePending: engine.pending,
    liveSwitch: (g, isOn) => {
      // on: every knob of the block, because a send skips them while it is off
      for (const k in groups()[g]?.p) {
        if (k in map.cc && (isOn || k.endsWith('_mix'))) engine.live(k, isOn ? c.vals[k] : 0, failed);
      }
    },
    onLiveToggle: nothing,
    targetLabel: () => (link() === 'ready' || link() === 'target' ? (output()?.name ?? '') : ''),
    targetReady: () => false, // the automatic tone match needs a device that says what it did
    errorLed: () => true,
    buttons: nothing,
    release: async () => {
      gone++;
      if (access) access.onstatechange = null;
      access = null;
      seen = out = '';
      engine.drop();
      c.status('cc', t('conn.idle'));
      c.send.reset();
    },
  };

  const label = (k: string): string => {
    const g = Object.values(groups()).find((x) => k in x.p);
    return g ? (g.fx ? `${g.t} ${g.p[k][1]}` : g.p[k][1]) : k;
  };

  return {
    device,
    async connect(): Promise<void> {
      const ask = midi();
      if (!ask) return;
      c.status('cc', t('cc.looking'));
      const mine = gone;
      try {
        const given = await ask();
        if (mine !== gone) return;
        access = given;
        access.onstatechange = fillPorts;
        fillPorts();
      } catch (e) {
        c.status('cc', t('kemper.midiDenied', { error: (e as Error).message }), 'err');
      }
    },
    pick(id: string): void {
      const port = outputs().find((p) => p.id === id);
      if (!port || engine.busy) return;
      choose(port);
      fillPorts();
      changed();
    },
    rename(to: string): void {
      map = cleanCc({ ...map, name: to }, knobs());
      hide('name', map.name);
      changed();
    },
    channel(n: number): void {
      const good = Number.isInteger(n) && n >= 1 && n <= 16;
      c.status('ccField', good ? '' : t('cc.badChannel'), good ? '' : 'err');
      if (!good) return;
      map = { ...map, channel: n };
      changed();
    },
    /** The number of a knob; empty for by hand. */
    number(k: string, raw: string): void {
      if (!knobs().includes(k)) return;
      const n = raw.trim() === '' ? undefined : Number(raw);
      const taken = n !== undefined && Object.entries(map.cc).some(([other, cc]) => other !== k && cc === n);
      if (n !== undefined && (!okCc(n) || taken)) return c.status('ccField', t(taken ? 'cc.taken' : 'cc.badNumber', { n: raw }), 'err');
      c.status('ccField', '');
      const cc = { ...map.cc };
      if (n === undefined) delete cc[k];
      else cc[k] = n;
      map = { ...map, cc };
      changed();
    },
    /** Puts one knob in the middle, to hear whether its number is right. */
    test(k: string): void {
      if (engine.busy) return;
      try {
        c.send.clearReport(); // the gear does not play the tone any more
        engine.out({ knob: k, value: 5 });
        c.send.tellChange('other');
        c.status('ccField', t('cc.tested', { knob: label(k), name: name() }));
      } catch (e) {
        c.status('ccField', (e as Error).message, 'err');
      }
    },
    view: () => ({
      name: map.name, channel: map.channel, output: out, outputs: outputs().map((p) => ({ id: p.id, name: p.name ?? p.id })),
      knobs: knobs().map((k) => ({ key: k, label: label(k), number: map.cc[k] ?? null })), field: c.statuses.ccField,
    }),
  };
}

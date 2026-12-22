// Other gear over MIDI, the page side: the player's own numbers per knob, the output and the texts. midi-cc.ts sends.
// The gear gives no answer, so every text says "not checked".

import { t } from '../../i18n/index.ts';
import { $, $btn, $in, $sel, announce, demoActive, setStatus, store } from '../../lib/dom.ts';
import { hide } from '../../lib/private.ts';
import { on, vals } from '../../state.ts';
import { GENERIC, groupsFor } from '../../tone/amps.ts';
import type { Device } from '../../devices/device.ts';
import { ccOutput, ccPlan, cleanCc, createCc, okCc, type CcMap } from '../../devices/midi-cc.ts';
import { lockPage } from './lock.ts';
import { clearReport, sendOnly, sendReset, sendStarted, sendStopped, tellChange } from '../verification.ts';

const knobs = (): string[] => Object.values(groupsFor(GENERIC)).flatMap((g) => Object.keys(g.p));
let map: CcMap = cleanCc(store.get('midiCc', {}), knobs());
let access: MIDIAccess | null = null;
const output = (): MIDIOutput | undefined => access?.outputs.get($sel('ccOut').value);
const engine = createCc({ map: () => map, output });
const name = (): string => map.name || t('dev.midi.short');

const link = (): 'none' | 'off' | 'target' | 'ready' => {
  if (!navigator.requestMIDIAccess) return 'none';
  if (output()?.state !== 'connected') return 'off';
  return Object.keys(map.cc).length ? 'ready' : 'target';
};

hide('name', map.name);

/** The output the player chose. It is never replaced by another one: values would go to other gear. */
let chosen: { id: string; name: string } | null = null;
/** Every output seen since the page opened. */
const ids = new Set<string>();
/** Counts up when the device is let go: a connect that was still being asked for is dropped. */
let gone = 0;
/** The link as it was last seen, to notice what changed. */
let seen = '';

function choose(port: MIDIOutput): void {
  chosen = { id: port.id, name: port.name ?? '' };
  store.set('midiCcOut', chosen.name);
}

function fillPorts(): void {
  const sel = $sel('ccOut');
  const list = [...(access?.outputs.values() ?? [])].filter(ccOutput);
  const name = chosen?.name ?? store.get<string>('midiCcOut', '');
  for (const p of access?.outputs.values() ?? []) hide('port', p.name ?? '');
  // the output of before, by its name when its id is new (one that was there all along is another device with the same
  // name); two with that name are for the player to choose from
  const named = name ? list.filter((p) => p.name === name && !ids.has(p.id)) : [];
  for (const p of list) ids.add(p.id);
  let port = list.find((p) => p.id === chosen?.id) ?? (named.length === 1 ? named[0] : undefined);
  if (!port && !chosen && !name && list.length === 1) port = list[0];
  if (port) choose(port);
  sel.replaceChildren(...(port ? [] : [new Option(t('cc.pickOut'), '')]), ...list.map((p) => new Option(p.name ?? p.id, p.id)));
  sel.value = port?.id ?? '';
  if (port) setStatus('ccStatus', t('cc.connected', { port: port.name ?? '' }), 'ok');
  else if (list.length) setStatus('ccStatus', name ? t('cc.missing', { port: name }) : t('cc.pickOut'), 'err');
  else setStatus('ccStatus', t(demoActive() ? 'cc.demo' : 'cc.noPorts'), 'err');
  const now = port?.id ?? '';
  if (seen && seen !== now) {
    clearReport(); // what was sent went to the other output
    tellChange('link');
  }
  seen = now;
}

async function connect(): Promise<void> {
  setStatus('ccStatus', t('cc.looking'));
  const mine = gone;
  try {
    const given = await navigator.requestMIDIAccess(); // no SysEx: control changes only
    if (mine !== gone) return;
    access = given;
    access.onstatechange = fillPorts;
    fillPorts();
  } catch (e) {
    setStatus('ccStatus', t('kemper.midiDenied', { error: (e as Error).message }), 'err');
  }
}

/** The settings changed: what was sent before was for other settings. */
function changed(): void {
  store.set('midiCc', map);
  clearReport();
  tellChange('target');
}

/** The table: a number per knob, empty for by hand, and Test, which puts that one knob in the middle. */
function buildRows(): void {
  $('ccRows').replaceChildren(...Object.values(groupsFor(GENERIC)).flatMap((g) => Object.entries(g.p).map(([k, [, label]]) => {
    const li = document.createElement('li');
    const text = g.fx ? `${g.t} ${label}` : label;
    const field = document.createElement('label');
    const input = document.createElement('input');
    input.id = 'cc_' + k;
    input.type = 'number';
    input.min = '1';
    input.max = '119';
    input.inputMode = 'numeric';
    input.placeholder = t('cc.byHand');
    input.value = String(map.cc[k] ?? '');
    const span = document.createElement('span');
    span.textContent = text;
    field.append(span, input);
    const test = document.createElement('button');
    test.id = 'cct_' + k;
    test.type = 'button';
    test.className = 'alt';
    test.textContent = t('cc.test');
    test.setAttribute('aria-label', t('cc.testKnob', { knob: text }));
    test.disabled = !(k in map.cc);
    test.onclick = () => {
      try {
        if (engine.busy) return;
        clearReport(); // the gear does not play the tone any more
        engine.out({ knob: k, value: 5 });
        tellChange('other');
        setStatus('ccSt', t('cc.tested', { knob: text, name: name() }));
      } catch (e) {
        setStatus('ccSt', (e as Error).message, 'err');
      }
    };
    input.onchange = () => {
      const n = input.value === '' && !input.validity.badInput ? undefined : Number(input.value);
      const taken = n !== undefined && Object.entries(map.cc).some(([other, cc]) => other !== k && cc === n);
      setStatus('ccSt', '');
      if (n !== undefined && (!okCc(n) || taken)) {
        setStatus('ccSt', t(taken ? 'cc.taken' : 'cc.badNumber', { n: input.value }), 'err');
        input.value = String(map.cc[k] ?? '');
        return;
      }
      const cc = { ...map.cc };
      if (n === undefined) delete cc[k];
      else cc[k] = n;
      map = { ...map, cc };
      test.disabled = n === undefined;
      changed();
    };
    li.append(field, test);
    return li;
  })));
}

const nothing = (): void => {};

export const midi: Device = {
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
  statusId: 'ccStatus',
  audioMatch: /./,
  audioHint: '',
  canSend: () => !!navigator.requestMIDIAccess,
  link,
  steps: () => [
    { title: t('cc.step1'), body: t('cc.step1b') },
    { title: t('cc.step2'), body: t('cc.step2b') },
    { title: t('cc.step3'), body: t('cc.step3b') },
  ],
  help: () => [t('cc.help1'), t('cc.help2'), t('cc.help3')],
  targets: () => [],
  target: () => '',
  targetKey: () => JSON.stringify([map, $sel('ccOut').value]),
  chooseTarget: () => false,
  busy: () => engine.busy,
  noSendText: () => t('cc.noMidi'),
  noteText: () => t('cc.note', { name: name() }),
  groups: () => groupsFor(GENERIC),
  get raiseText() { return t('part.raise.manual'); },
  recText: (_, text) => text,
  send: async () => {
    if (engine.busy) return;
    clearReport();
    if (link() !== 'ready') return setStatus('sendStatus', t(link() === 'target' ? 'cc.fillIn' : 'cc.gone'), 'err');
    const { send, hand } = ccPlan(map, groupsFor(GENERIC), vals, on);
    engine.drop(); // a turn of before would overwrite a value of this send
    sendStarted();
    setStatus('sendStatus', t('bar.sending'));
    const unlock = lockPage(['ccOut', 'ccCh', 'ccName', 'ccBtn']);
    const { sent, failed } = await engine.send(send).finally(unlock);
    if (failed) {
      setStatus('sendStatus', failed, 'err');
      if (sent) sendStopped(sent, send.length);
      else sendReset();
      return;
    }
    const rest = hand.length ? ' ' + t('cc.rest', { list: hand.map((x) => `${x.label} ${x.value.toFixed(1)}`).join(', ') }) : '';
    const text = t('cc.sent', { n: sent, name: name() }) + rest;
    setStatus('sendStatus', text);
    announce(text);
    sendOnly(sent);
  },
  invalidateCheck: clearReport,
  log: () => [{ title: t('cc.title'), lines: [`${t('cc.channel')}: ${map.channel}`, ...Object.entries(map.cc).map(([k, n]) => `${k}: CC ${n}`)] }],
  liveKnob: (g, k) => {
    // a block that is off stays off: its mix is at 0 on the gear
    if (groupsFor(GENERIC)[g]?.fx && !on[g]) return;
    if (k in map.cc) engine.live(k, vals[k], (why) => setStatus('sendStatus', why, 'err'));
  },
  livePending: engine.pending,
  liveSwitch: (g, isOn) => {
    // on: every knob of the block, because a send skips them while it is off
    for (const k in groupsFor(GENERIC)[g]?.p) {
      if (k in map.cc && (isOn || k.endsWith('_mix'))) engine.live(k, isOn ? vals[k] : 0, (why) => setStatus('sendStatus', why, 'err'));
    }
  },
  onLiveToggle: nothing,
  targetLabel: () => (link() === 'ready' || link() === 'target' ? (output()?.name ?? '') : ''),
  // the automatic tone match needs a device that says what it did
  targetReady: () => false,
  errorLed: () => true,
  buttons: (ok) => { $btn('ccBtn').disabled = !ok; },
  release: async () => {
    gone++;
    if (access) access.onstatechange = null;
    access = null;
    seen = '';
    engine.drop();
    $sel('ccOut').replaceChildren();
    setStatus('ccStatus', t('conn.idle'));
    sendReset();
  },
};

export function initMidi(): void {
  $in('ccName').value = map.name;
  $in('ccCh').value = String(map.channel);
  buildRows();
  $('ccBtn').onclick = () => void connect();
  $('ccOut').onchange = () => {
    const port = output();
    if (port) choose(port);
    fillPorts();
    changed();
  };
  $('ccName').onchange = () => {
    map = cleanCc({ ...map, name: $in('ccName').value }, knobs());
    $in('ccName').value = map.name;
    hide('name', map.name);
    changed();
    document.dispatchEvent(new Event('tonematch:renamed'));
  };
  $('ccCh').onchange = () => {
    const channel = Number($in('ccCh').value);
    const good = Number.isInteger(channel) && channel >= 1 && channel <= 16;
    setStatus('ccSt', good ? '' : t('cc.badChannel'), good ? '' : 'err');
    if (good) map = { ...map, channel };
    $in('ccCh').value = String(map.channel);
    if (good) changed();
  };
}

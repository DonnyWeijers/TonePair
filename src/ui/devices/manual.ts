// "No device": the suggestion for any amp or modeler, set by hand. It has no connection and sends nothing, so it
// needs no permission and works in every browser. The knobs are those of the player's own amp (tone/amps.ts), or the
// ones nearly every amp has on a 0-10 scale.

import { t } from '../../i18n/index.ts';
import { vals } from '../../state.ts';
import { effectsChain, foldInto, foldTips, GENERIC, groupsFor, type OwnAmp } from '../../tone/amps.ts';
import type { Device } from '../../devices/device.ts';

/** The player's own amp; without one, the knobs nearly every amp has. */
let amp: OwnAmp | undefined;
export const setAmp = (a: OwnAmp | undefined): void => { amp = a; };
const layout = () => amp ?? GENERIC;

const nothing = (): void => {};

export const manual: Device = {
  id: 'manual',
  get name() { return t('dev.manual.name'); },
  get short() { return t('dev.manual.short'); },
  get sendTo() { return t('dev.manual.short'); },
  get blurb() { return t('dev.manual.blurb'); },
  get pill() { return t('dev.manual.pill'); },
  get sendLabel() { return t('dev.manual.send'); },
  statusId: 'midiStatus',
  audioMatch: /./,
  audioHint: '',
  canSend: () => false,
  link: () => 'none',
  steps: () => [],
  help: () => [],
  targets: () => [],
  target: () => '',
  chooseTarget: () => false,
  busy: () => false,
  noSendText: () =>
    t('dev.manual.noSend'),
  noteText: () => (amp ? t('ready.noteAmp', { scale: t(`amp.range.${amp.scale}`) }) : ''),
  groups: () => groupsFor(layout()),
  scale: () => amp?.scale,
  adapts: () => !!amp,
  fold: (v, saved) => { if (amp) foldInto(v, amp, saved); },
  chain: (category) => effectsChain(category, layout(), vals),
  get raiseText() { return t('part.raise.manual'); },
  // the amp tip names a profile: with no device it names an amp (the tip's own opening phrase is replaced)
  recText: (g, text) => {
    const lead = g === 'amp' ? text.replace(new RegExp('^' + t('tip.ampLead')), t('tip.manualLead')).replace(/-profiel/g, '').replace(new RegExp(t('tip.profile'), 'g'), t('dev.manual.short')) : text;
    // what the fold rules did, and what the amp has to do without
    const tips = g === 'amp' || g === 'eq' ? foldTips(vals, layout()).filter((k) => (k === 'amp.tip.master') === (g === 'amp')) : [];
    return [lead, ...tips.map((k) => t(k))].filter(Boolean).join(' ');
  },
  send: async () => {},
  invalidateCheck: nothing,
  liveKnob: nothing,
  livePending: () => false,
  liveSwitch: nothing,
  onLiveToggle: nothing,
  targetLabel: () => '',
  targetReady: () => false,
  errorLed: () => false,
  buttons: nothing,
  release: async () => {},
};

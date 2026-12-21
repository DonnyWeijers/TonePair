// "No device": the suggestion for any amp or modeler, set by hand. It has no connection and sends nothing, so it
// needs no permission and works in every browser. The knobs are the ones nearly every amp has, on the same 0-10 scale.

import { t } from '../i18n/index.ts';
import { G, type Group } from '../tone/params.ts';
import type { Device } from './device.ts';

const KEEP: Record<string, string[]> = {
  amp: ['gain'],
  eq: ['bass', 'mid', 'treble', 'presence'],
  dly: ['dly_mix', 'dly_fb'],
  rev: ['rev_mix', 'rev_time'],
};
const GROUPS: Record<string, Group> = Object.fromEntries(
  Object.entries(KEEP).map(([g, keys]) => [g, { ...G[g], p: Object.fromEntries(keys.map((k) => [k, G[g].p[k]])) } as Group]),
);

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
  noteText: () => '',
  groups: () => GROUPS,
  get raiseText() { return t('part.raise.manual'); },
  // the amp tip names a profile: with no device it names an amp (the tip's own opening phrase is replaced)
  recText: (g, text) =>
    g === 'amp'
      ? text.replace(new RegExp('^' + t('tip.ampLead')), t('tip.manualLead')).replace(/-profiel/g, '').replace(new RegExp(t('tip.profile'), 'g'), t('dev.manual.short'))
      : text,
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

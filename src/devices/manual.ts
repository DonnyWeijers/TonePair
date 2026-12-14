// "No device": the suggestion for any amp or modeler, set by hand. It has no connection and sends nothing, so it
// needs no permission and works in every browser. The knobs are the ones nearly every amp has, on the same 0-10 scale.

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
  name: 'elke versterker',
  short: 'versterker',
  sendTo: 'versterker',
  pill: 'Met de hand',
  sendLabel: 'Sturen',
  statusId: 'midiStatus',
  audioMatch: /./,
  audioHint: '',
  canSend: () => false,
  noSendText: () =>
    'Geen apparaat gekozen: je neemt de waarden zelf over op je versterker of modeler. De schaal loopt van 0 (dicht) tot 10 (helemaal open). Heb je een apparaat uit de lijst, kies het dan hierboven om de toon te sturen.',
  noteText: () => '',
  groups: () => GROUPS,
  recText: (g, t) => (g === 'amp' ? t.replace(/^Zoek een /, 'Kies een ').replace(/-profiel/g, '').replace(/profiel/g, 'versterker') : t),
  send: async () => {},
  invalidateCheck: nothing,
  liveKnob: nothing,
  liveSwitch: nothing,
  onLiveToggle: nothing,
  targetLabel: () => '',
  targetReady: () => false,
  errorLed: () => false,
  buttons: nothing,
  release: async () => {},
};

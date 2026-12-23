// The devices without a connection in the native app: a Helix preset file, and "no device" with the player's own amp.
// The page's side of these is src/ui/devices/helix.ts and manual.ts.

import { t } from '../i18n/index.ts';
import type { Device, PresetFile } from '../devices/device.ts';
import { fileName, hlxFile, KNOBS, MODELS } from '../devices/helix/hlx.ts';
import { addAmp, cleanAmps, effectsChain, EQS, foldInto, foldTips, GENERIC, groupsFor, SCALES, type OwnAmp } from '../tone/amps.ts';
import { isCategory, type Category } from '../tone/data.ts';
import { G, type Group } from '../tone/params.ts';
import type { Context } from './context.ts';

const nothing = (): void => {};
/** What a device without a connection answers. */
const NO_LINK = {
  audioMatch: /./, audioHint: '',
  link: () => 'none' as const, steps: () => [], help: () => [], targets: () => [], target: () => '', chooseTarget: () => false, busy: () => false,
  liveKnob: nothing, livePending: () => false, liveSwitch: nothing, onLiveToggle: nothing,
  targetLabel: () => '', targetReady: () => false, errorLed: () => false, buttons: nothing, release: async () => {},
};

/** The Helix has no effect slots to choose. */
function helixGroups(): Record<string, Group> {
  const out: Record<string, Group> = {};
  for (const [g, group] of Object.entries(G)) {
    const keys = Object.keys(group.p).filter((k) => k in KNOBS);
    if (!keys.length) continue;
    const { slot: _slot, ...rest } = group;
    out[g] = { ...rest, p: Object.fromEntries(keys.map((k) => [k, group.p[k]])) };
  }
  return out;
}

export function createHelix(c: Context): Device {
  const category = (): Category => ((x) => (isCategory(x) ? x : 'crunch'))(c.card.category());
  const preset = (): PresetFile => {
    const song = c.card.song()?.song ?? '';
    return { name: fileName(song), text: hlxFile(category(), c.vals, c.on, song) };
  };
  return {
    ...NO_LINK,
    id: 'helix',
    get name() { return t('dev.helix.name'); },
    get short() { return t('dev.helix.short'); },
    get sendTo() { return t('dev.helix.short'); },
    get pill() { return t('dev.helix.pill'); },
    get blurb() { return t('dev.helix.blurb'); },
    get sendLabel() { return t('dev.helix.send'); },
    statusId: 'send',
    canSend: () => true,
    noSendText: () => '',
    noteText: () => t('helix.note'),
    get raiseText() { return t('part.raise.manual'); },
    groups: helixGroups,
    // the models are chosen by TonePair: the tip says which, instead of what to look for on a device
    recText: (g) => {
      const m = MODELS[category()];
      return g === 'amp' ? t('helix.amp', { amp: m.amp.name, cab: m.cab.name }) : g in m ? t('helix.fx', { model: m[g as 'drive'].name }) : '';
    },
    preset,
    send: async () => {
      try {
        const file = preset();
        await c.host.file(file.name, file.text);
        c.status('send', t('helix.saved', { file: file.name }), 'ok');
      } catch (e) {
        c.status('send', t('helix.failed', { error: (e as Error).message }), 'err');
      }
    },
    invalidateCheck: () => { if (c.statuses.send.text) c.status('send', ''); },
  };
}

export type Manual = ReturnType<typeof createManual>;

export function createManual(c: Context) {
  let own: OwnAmp[] = cleanAmps(c.store.get('amps', []));
  const stored: unknown = c.store.get('amp', '');
  let chosen = own.some((a) => a.id === stored) ? (stored as string) : '';
  /** The player's own amp; without one, the knobs nearly every amp has. */
  const amp = (): OwnAmp | undefined => own.find((a) => a.id === chosen);
  const layout = () => amp() ?? GENERIC;

  /** Stores the amps and works the tone out again. */
  function changed(): void {
    if (!amp()) chosen = '';
    c.store.set('amps', own);
    c.store.set('amp', chosen);
    if (c.dev().id === 'manual') c.card.refill();
    c.touch();
  }

  const device: Device = {
    ...NO_LINK,
    id: 'manual',
    get name() { return t('dev.manual.name'); },
    get short() { return t('dev.manual.short'); },
    get sendTo() { return t('dev.manual.short'); },
    get blurb() { return t('dev.manual.blurb'); },
    get pill() { return t('dev.manual.pill'); },
    get sendLabel() { return t('dev.manual.send'); },
    statusId: 'send',
    canSend: () => false,
    noSendText: () => t('dev.manual.noSend'),
    noteText: () => ((a) => (a ? t('ready.noteAmp', { scale: t(`amp.range.${a.scale}`) }) : ''))(amp()),
    groups: () => groupsFor(layout()),
    scale: () => amp()?.scale,
    adapts: () => !!amp(),
    fold: (v, saved) => ((a) => { if (a) foldInto(v, a, saved); })(amp()),
    chain: (category) => effectsChain(category, layout(), c.vals),
    get raiseText() { return t('part.raise.manual'); },
    // the amp tip names a profile: with no device it names an amp (the tip's own opening phrase is replaced)
    recText: (g, text) => {
      const lead = g === 'amp' ? text.replace(new RegExp('^' + t('tip.ampLead')), t('tip.manualLead')).replace(/-profiel/g, '').replace(new RegExp(t('tip.profile'), 'g'), t('dev.manual.short')) : text;
      const tips = g === 'amp' || g === 'eq' ? foldTips(c.vals, layout()).filter((k) => (k === 'amp.tip.master') === (g === 'amp')) : [];
      return [lead, ...tips.map((k) => t(k))].filter(Boolean).join(' ');
    },
    send: async () => {},
    invalidateCheck: nothing,
  };

  return {
    device,
    choose(id: string): void {
      chosen = id;
      changed();
    },
    add(): void {
      own = addAmp(own);
      chosen = own[own.length - 1].id;
      changed();
    },
    edit(id: string, to: Partial<OwnAmp>): void {
      own = own.map((a) => (a.id === id ? cleanAmps([{ ...a, ...to, id, name: to.name === undefined ? a.name : to.name.trim().slice(0, 40) || t('amp.default') }])[0] ?? a : a));
      changed();
    },
    remove(id: string): void {
      own = own.filter((a) => a.id !== id);
      changed();
    },
    view: () => ({
      chosen, mine: own,
      eqs: EQS.map((id) => ({ id, name: t(`amp.eq.${id}`) })), scales: SCALES.map((id) => ({ id, name: t(`amp.scale.${id}`) })),
    }),
  };
}

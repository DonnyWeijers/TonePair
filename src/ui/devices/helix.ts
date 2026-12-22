// Line 6 Helix / HX (#75): no connection. "Send" makes a preset file (hlx.ts) that the user imports with HX Edit, so
// nothing is written to a device. The page side of it: the knobs, the texts and the download.

import { t } from '../../i18n/index.ts';
import { $in, setStatus } from '../../lib/dom.ts';
import { saveFile } from '../../lib/download.ts';
import { app, on, vals } from '../../state.ts';
import { isCategory, type Category } from '../../tone/data.ts';
import { G, type Group } from '../../tone/params.ts';
import type { Device, PresetFile } from '../../devices/device.ts';
import { fileName, hlxFile, KNOBS, MODELS } from '../../devices/helix/hlx.ts';

const nothing = (): void => {};

/** Fresh each time: the titles follow the page's language. The Helix has no effect slots to choose. */
function groups(): Record<string, Group> {
  const out: Record<string, Group> = {};
  for (const [g, group] of Object.entries(G)) {
    const keys = Object.keys(group.p).filter((k) => k in KNOBS);
    if (!keys.length) continue;
    const { slot: _slot, ...rest } = group;
    out[g] = { ...rest, p: Object.fromEntries(keys.map((k) => [k, group.p[k]])) };
  }
  return out;
}

const category = (): Category => {
  const c = $in('cat').value;
  return isCategory(c) ? c : 'crunch';
};

function preset(): PresetFile {
  const song = app.cur?.song ?? '';
  return { name: fileName(song), text: hlxFile(category(), vals, on, song) };
}

export const helix: Device = {
  id: 'helix',
  get name() { return t('dev.helix.name'); },
  get short() { return t('dev.helix.short'); },
  get sendTo() { return t('dev.helix.short'); },
  get pill() { return t('dev.helix.pill'); },
  get blurb() { return t('dev.helix.blurb'); },
  get sendLabel() { return t('dev.helix.send'); },
  statusId: 'fileNote', // the note about the file: this device has no connection status
  audioMatch: /./,
  audioHint: '',
  // no connection, so no state, steps, help or targets
  link: () => 'none',
  steps: () => [],
  help: () => [],
  targets: () => [],
  target: () => '',
  chooseTarget: () => false,
  busy: () => false,
  canSend: () => true,
  noSendText: () => '',
  noteText: () => t('helix.note'),
  get raiseText() { return t('part.raise.manual'); },
  groups,
  // the models are chosen by ToneMatch: the tip says which, instead of what to look for on a device
  recText: (g) => {
    const m = MODELS[category()];
    return g === 'amp' ? t('helix.amp', { amp: m.amp.name, cab: m.cab.name }) : g in m ? t('helix.fx', { model: m[g as 'drive'].name }) : '';
  },
  preset,
  send: async () => {
    try {
      const file = preset();
      await saveFile(file.name, file.text);
      setStatus('sendStatus', t('helix.saved', { file: file.name }), 'ok');
    } catch (e) {
      setStatus('sendStatus', t('helix.failed', { error: (e as Error).message }), 'err');
    }
  },
  invalidateCheck: () => setStatus('sendStatus', ''),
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

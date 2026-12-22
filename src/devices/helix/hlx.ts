// Preset file (.hlx) for the Line 6 Helix family (Helix, HX Stomp), to import with the vendor's editor (HX Edit). Made in
// the page, no connection and nothing written to a device. No DOM, so it can be unit-tested.
//
// Format source: Line 6 does not publish the .hlx format. It is JSON, and its structure here is what community tools and
// files exported from HX Edit show: the block layout of https://github.com/planbnet/hxgen (example.hlx, data/template.json)
// and https://github.com/ariefs-dev/hx-tools (the amp + cab link, @type values). `test/fixtures/helix-reference.hlx` pins
// that structure; verifying it against a file from the editor itself is on the checklist in docs/helix-export.md.
// Model ids and parameter defaults are the editor's own (the "symbolicID" of a model); ToneMatch only writes the values
// of its knobs and puts every other parameter at the model's default.

import { NAME } from '../../i18n/index.ts';
import type { Category, Settings } from '../../tone/data.ts';

type Value = number | boolean;
export interface Model {
  /** The model's id in the editor. */
  id: string;
  /** Its name in the editor, for the texts on the page. */
  name: string;
  /** Every parameter of the model at its default; a file lists all of them. */
  defaults: Record<string, Value>;
}
type Obj = Record<string, unknown>;

export interface ToneModels {
  amp: Model;
  cab: Model;
  drive: Model;
  dly: Model;
  rev: Model;
}

const amp = (id: string, name: string, defaults: Record<string, Value>): Model => ({ id, name, defaults });
const cab = (id: string, name: string, mic: number, Distance: number): Model => ({
  id, name, defaults: { '@mic': mic, Distance, LowCut: 80, HighCut: 8000, EarlyReflections: 0, Level: 0 },
});

const USDELUXE = amp('HD2_AmpUSDeluxeNrm', 'US Deluxe Nrm', { Drive: 0.46, Bass: 0.5, Mid: 0.53, Treble: 0.6, Presence: 0, ChVol: 0.9, Master: 1, Sag: 0.5, Hum: 0.5, Ripple: 0.5, Bias: 0.5, BiasX: 0.5 });
const J45 = amp('HD2_AmpBritJ45Nrm', 'Brit J45 Nrm', { Drive: 0.55, Bass: 0.5, Mid: 0.74, Treble: 0.86, Presence: 0.5, ChVol: 0.5, Master: 0.8, Sag: 0.5, Hum: 0.5, Ripple: 0.5, Bias: 0.66, BiasX: 0.5 });
const PLEXI = amp('HD2_AmpBritPlexiBrt', 'Brit Plexi Brt', { Drive: 0.7, Bass: 0.74, Mid: 0.9, Treble: 0.6, Presence: 0.57, ChVol: 0.55, Master: 1, Sag: 0.5, Hum: 0.5, Ripple: 0.5, Bias: 0.7, BiasX: 0.5 });
const BRIT2203 = amp('HD2_AmpBrit2203', 'Brit 2203', { Drive: 0.8, Bass: 0.566, Mid: 0.698, Treble: 0.236, Presence: 0.4, ChVol: 0.6, Master: 0.25, Sag: 0.5, Hum: 0.5, Ripple: 0.5, Bias: 0.5, BiasX: 0.5, InputType: true });
const SOLOLEAD = amp('HD2_AmpSoloLeadOD', 'Solo Lead OD', { Drive: 0.56, Bass: 0.56, Mid: 0.58, Treble: 0.41, Presence: 0.26, ChVol: 0.63, Master: 0.5, Sag: 0.5, Hum: 0.5, Ripple: 0.5, Bias: 0.65, BiasX: 0.5 });
const RECTIFIRE = amp('HD2_AmpCaliRectifire', 'Cali Rectifire', { Drive: 0.68, Bass: 0.26, Mid: 0.59, Treble: 0.38, Presence: 0.2, ChVol: 0.67, Master: 0.33, Sag: 0.5, Hum: 0.27, Ripple: 0.5, Bias: 0.2, BiasX: 0.48 });

const DRIVE: Model = { id: 'HD2_DistScream808', name: 'Scream 808', defaults: { Gain: 0.52, Tone: 0.65, Level: 0.67 } };
const DELAY: Model = {
  id: 'HD2_DelayTransistorTape',
  name: 'Transistor Tape',
  defaults: { Time: 0.507, Feedback: 0.54, WowFlutter: 0.36, Scale: 1, Spread: 0.29, Mix: 0.4, Level: 0, Headroom: 0, SyncSelect1: 6, TempoSync1: false },
};
const REVERB: Model = { id: 'HD2_ReverbPlate', name: 'Plate', defaults: { Decay: 0.5, Predelay: 0.015, LowCut: 90, HighCut: 5600, Mix: 0.33, Level: 0 } };

/** The amp and cab per tone type (the effects are the same for all). The picks follow the amp words of the tone types in
 *  tone/data.ts (AMP_WORDS); a different pick is a change in this table only. */
export const MODELS: Record<Category, ToneModels> = {
  clean: { amp: USDELUXE, cab: cab('HD2_Cab1x12USDeluxe', '1x12 US Deluxe', 6, 2), drive: DRIVE, dly: DELAY, rev: REVERB },
  edge: { amp: J45, cab: cab('HD2_Cab2x12DoubleC12N', '2x12 Double C12N', 5, 3), drive: DRIVE, dly: DELAY, rev: REVERB },
  crunch: { amp: PLEXI, cab: cab('HD2_Cab4x12Greenback25', '4x12 Greenback 25', 0, 1), drive: DRIVE, dly: DELAY, rev: REVERB },
  rhythm_drive: { amp: BRIT2203, cab: cab('HD2_Cab4x121960T75', '4x12 1960 T75', 1, 3), drive: DRIVE, dly: DELAY, rev: REVERB },
  lead: { amp: SOLOLEAD, cab: cab('HD2_Cab4x12SoloLeadEM', '4x12 SoloLead EM', 0, 1), drive: DRIVE, dly: DELAY, rev: REVERB },
  high_gain: { amp: RECTIFIRE, cab: cab('HD2_Cab4X12CaliV30', '4x12 Cali V30', 6, 3), drive: DRIVE, dly: DELAY, rev: REVERB },
};

/** ToneMatch knob -> [block, parameter of the model]. All of them run 0-1 on the models used, so 0-10 maps straight on. */
export const KNOBS: Record<string, [block: 'amp' | 'drive' | 'dly' | 'rev', param: string]> = {
  gain: ['amp', 'Drive'], bass: ['amp', 'Bass'], mid: ['amp', 'Mid'], treble: ['amp', 'Treble'], presence: ['amp', 'Presence'],
  drv_drive: ['drive', 'Gain'], drv_tone: ['drive', 'Tone'], drv_vol: ['drive', 'Level'],
  dly_mix: ['dly', 'Mix'], dly_fb: ['dly', 'Feedback'],
  rev_mix: ['rev', 'Mix'], rev_time: ['rev', 'Decay'],
};

/** Flags of a block that are not its parameters, per kind of block: `@type` is the editor's category of the block. */
const FLAGS: Record<'drive' | 'amp' | 'dly' | 'rev', Obj> = {
  drive: { '@type': 0, '@stereo': false },
  amp: { '@type': 3, '@bypassvolume': 1 },
  dly: { '@type': 7, '@stereo': false, '@trails': false },
  rev: { '@type': 7, '@trails': false },
};

/** The signal chain, in order: the effect blocks have an on/off switch on the page, the amp is always on. */
const CHAIN = ['drive', 'amp', 'dly', 'rev'] as const;

const input = { '@input': 1, '@model': 'HelixStomp_AppDSPFlowInput', decay: 0.5, noiseGate: false, threshold: -48 };
const SNAPSHOTS = 3;

/** The values of a model's block: its defaults, with the knobs of ToneMatch on top (0-10 becomes 0-1). */
function params(block: keyof typeof FLAGS | 'cab', model: Model, vals: Settings): Record<string, Value> {
  const out = { ...model.defaults };
  for (const [key, [b, param]] of Object.entries(KNOBS)) {
    if (b === block && key in vals && param in out) out[param] = Math.round(vals[key] * 100) / 1000;
  }
  return out;
}

/** The text of a preset file for a tone type, the knob values and which effect blocks are on (by group: drive, dly, rev). */
export function hlxFile(category: Category, vals: Settings, on: Record<string, boolean>, name: string, now = new Date()): string {
  const m = MODELS[category];
  const dsp0: Obj = {};
  const enabled: boolean[] = [];
  CHAIN.forEach((g, i) => {
    const isOn = g === 'amp' || !!on[g];
    enabled.push(isOn);
    dsp0['block' + i] = {
      '@enabled': isOn,
      '@model': m[g].id,
      '@no_snapshot_bypass': false,
      '@path': 0,
      '@position': i,
      ...FLAGS[g],
      ...(g === 'amp' ? { '@cab': 'cab0' } : {}),
      ...params(g, m[g], vals),
    };
  });
  dsp0.cab0 = { '@enabled': true, '@model': m.cab.id, ...params('cab', m.cab, vals) };
  Object.assign(dsp0, {
    inputA: input,
    inputB: { ...input, '@input': 0 },
    split: { '@enabled': true, '@model': 'HD2_AppDSPFlowSplitY', '@position': 0, BalanceA: 0.5, BalanceB: 0.5, bypass: false },
    join: {
      '@enabled': true, '@model': 'HD2_AppDSPFlowJoin', '@position': CHAIN.length,
      'A Level': 0, 'A Pan': 0.5, 'B Level': 0, 'B Pan': 0.5, 'B Polarity': false, Level: 0,
    },
    outputA: { '@model': 'HelixStomp_AppDSPFlowOutputMain', '@output': 1, gain: 0, pan: 0.5 },
    outputB: { '@model': 'HelixStomp_AppDSPFlowOutputSend', '@output': 0, Type: true, gain: 0, pan: 0.5 },
  });
  const blocks = Object.fromEntries(enabled.map((e, i) => ['block' + i, e]));
  const tone: Obj = {
    dsp0,
    dsp1: {},
    global: {
      '@current_snapshot': 0, '@cursor_dsp': 0, '@cursor_group': 'block0', '@cursor_path': 0, '@cursor_position': 0,
      '@guitarinputZ': 0, '@model': '@global_params', '@pedalstate': 0, '@tempo': 120, '@topology0': 'A', '@topology1': '',
      '@variax_customtuning': true, '@variax_lockctrls': 0, '@variax_magmode': false, '@variax_model': 0,
      '@variax_str1tuning': 0, '@variax_str2tuning': 0, '@variax_str3tuning': 0, '@variax_str4tuning': 0,
      '@variax_str5tuning': 0, '@variax_str6tuning': 0, '@variax_toneknob': -0.1, '@variax_volumeknob': -0.1,
    },
  };
  for (let i = 0; i < SNAPSHOTS; i++) {
    tone['snapshot' + i] = {
      '@ledcolor': 0, '@name': 'SNAPSHOT ' + (i + 1), '@pedalstate': 0, '@tempo': 120, '@valid': true,
      blocks: { dsp0: blocks }, controllers: {},
    };
  }
  return JSON.stringify(
    {
      data: {
        device: 2162694,
        device_version: 37814625,
        meta: { application: 'HX Edit', appversion: 327680, build_sha: '050fc4a', modifieddate: Math.floor(now.getTime() / 1000), name: presetName(name) },
        tone,
      },
      schema: 'L6Preset',
      version: 6,
    },
    null,
    2,
  );
}

/** The device shows 16 characters of a preset name. */
export const presetName = (song: string): string => song.replace(/\s+/g, ' ').trim().slice(0, 16).trim() || NAME;

/** A file name that is safe on every system. */
export function fileName(song: string): string {
  const s = song.replace(/\s+/g, ' ').trim().replace(/[^\p{L}\p{N} ._()-]/gu, '-').slice(0, 80);
  return (s ? NAME + ' - ' + s : NAME) + '.hlx';
}

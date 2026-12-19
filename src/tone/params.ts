// The knobs ToneMatch knows, grouped as on the Kemper, with their Kemper addresses.
// Addresses from the Kemper "Profiler MIDI Parameter Documentation" (rev. 145, firmware 4.2.1+); all knobs use the
// Kemper scale 0-10. Devices with fewer knobs show a subset (see devices/amplifi/fx100.ts).

/** [parameter number on its page, label, default value]. */
import { t as text } from '../i18n/index.ts';

export type ParamDef = [num: number, label: string, dflt: number];

/** Pages of the effect slots, chosen per group in the UI (A-D, X, MOD). */
export const SLOT = { A: 50, B: 51, C: 52, D: 53, X: 56, MOD: 58 } as const;
export type SlotName = keyof typeof SLOT;

export interface Group {
  /** Title shown on the module, in the page's language. */
  readonly t: string;
  /** Fixed parameter page; otherwise the page of the chosen slot. */
  pg?: number;
  /** Default slot for blocks that can sit in any effect slot. */
  slot?: SlotName;
  /** Effect block with an on/off switch. */
  fx?: number;
  /** Parameter number of the on/off switch (default 3). */
  sw?: number;
  p: Record<string, ParamDef>;
}

export const G: Record<string, Group> = {
  in: {
    get t() {
      return text('grp.in');
    },
    pg: 9,
    p: { gate: [3, 'Noise gate', 2], clean_sens: [4, 'Clean sense', 5], dist_sens: [5, 'Distortion sense', 5] },
  },
  amp: {
    get t() {
      return text('grp.amp');
    },
    pg: 10,
    p: {
      gain: [4, 'Gain', 5],
      definition: [6, 'Definition', 5],
      clarity: [7, 'Clarity', 5],
      power_sagging: [8, 'Power sag', 5],
      compressor: [10, 'Compressor', 3],
    },
  },
  eq: {
    t: 'EQ',
    pg: 11,
    p: { bass: [4, 'Bass', 5], mid: [5, 'Mid', 5], treble: [6, 'Treble', 5], presence: [7, 'Presence', 5] },
  },
  cab: {
    t: 'Cabinet',
    pg: 12,
    p: {
      cab_vol: [3, 'Volume', 5],
      cab_hi: [4, 'High shift', 5],
      cab_lo: [5, 'Low shift', 5],
      cab_char: [6, 'Character', 5],
    },
  },
  drive: {
    t: 'Drive / boost',
    slot: 'A',
    fx: 1,
    p: { drv_drive: [16, 'Drive', 3], drv_tone: [17, 'Tone', 5], drv_vol: [6, 'Volume', 5] },
  },
  cmp: {
    t: 'Compressor / gate',
    slot: 'B',
    fx: 1,
    p: { cmp_int: [18, 'Intensity', 3], cmp_att: [19, 'Attack', 5] },
  },
  mod: {
    get t() {
      return text('grp.mod');
    },
    slot: 'MOD',
    fx: 1,
    p: {
      mod_rate: [20, 'Rate', 4],
      mod_depth: [21, 'Depth', 4],
      mod_fb: [22, 'Feedback', 3],
      mod_mix: [4, 'Mix', 3],
    },
  },
  dly: {
    t: 'Delay',
    pg: 60,
    fx: 1,
    p: {
      dly_mix: [69, 'Mix', 0],
      dly_fb: [93, 'Feedback', 3],
      dly_lo: [98, 'Low cut', 3],
      dly_hi: [99, 'High cut', 6],
      dly_mod: [101, 'Modulation', 2],
    },
  },
  rev: {
    t: 'Reverb',
    pg: 75,
    fx: 1,
    sw: 2,
    p: {
      rev_mix: [3, 'Mix', 2],
      rev_time: [6, 'Time', 4],
      rev_damp: [7, 'Damping', 5],
      rev_pre: [10, 'Pre-delay', 2],
    },
  },
};

/** Parameter number of the effect type on an effect slot's page; writing it swaps the effect in that slot. */
export const TYPE_PARAM = 0;

/** Effect types ToneMatch can put in a movable slot, per group: [Kemper type id, name]. Ids from the Kemper "Profiler
 *  MIDI Parameter Documentation" (type list of the stomp/effect modules). Only types that use the parameters of their
 *  group (drive/tone, intensity/attack, rate/depth/feedback/mix) are offered, so the knobs keep their meaning. */
export const FX_TYPES: Record<string, [id: number, name: string][]> = {
  drive: [
    [32, 'Kemper Drive'], [33, 'Green Scream'], [34, 'Plus DS'], [35, 'One DS'], [36, 'Muffin'], [37, 'Mouse'],
    [38, 'Kemper Fuzz'], [39, 'Metal DS'], [42, 'Full OC'],
  ],
  cmp: [[49, 'Compressor'], [57, 'Noise Gate 2:1'], [58, 'Noise Gate 4:1']],
  mod: [
    [65, 'Vintage Chorus'], [66, 'Hyper Chorus'], [67, 'Air Chorus'], [68, 'Vibrato'], [69, 'Rotary Speaker'],
    [70, 'Tube Bias Tremolo'], [71, 'Micro Pitch'], [81, 'Phaser'], [82, 'Phaser Vibe'], [83, 'Phaser Oneway'],
    [89, 'Flanger'], [91, 'Flanger Oneway'],
  ],
};

/** Name of an effect type id in a group, or undefined when ToneMatch does not offer it there. */
export const typeName = (group: string, id: number): string | undefined => FX_TYPES[group]?.find(([t]) => t === id)?.[1];

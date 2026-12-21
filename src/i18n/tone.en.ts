// Texts of the tone data (src/tone/data.ts), English. Same keys as tone.nl.ts.

import type { Category } from '../tone/data.ts';
import type { ToneText } from './tone.nl.ts';

const PICK_HB: Record<Category, string> = {
  clean: 'Neck humbucker, tone 6-7, volume 7-8.',
  edge: 'Neck or both, tone 7-8, volume 8-9.',
  crunch: 'Bridge, tone 8-10, volume 10.',
  rhythm_drive: 'Bridge, tone 8-10, volume 10.',
  lead: 'Bridge, or neck with tone 6-7 for a singing lead; volume 10.',
  high_gain: 'Bridge, tone 10, volume 10.',
};
const PICK_SC: Record<Category, string> = {
  clean: 'Neck or in-between (neck+middle), tone 8-10.',
  edge: 'In-between or neck, volume 8-9 to clean up.',
  crunch: 'In-between or bridge, tone 8-10, volume 10.',
  rhythm_drive: 'Bridge, tone 10, volume 10.',
  lead: 'Bridge, or neck/in-between for sustain and a singing tone; volume 10.',
  high_gain: 'Bridge, tone 10; turn the noise gate up.',
};

export const toneEn: ToneText = {
  tips: {
    clean: {
      amp: 'Look for a clean profile: Fender Twin/Deluxe Reverb or Roland JC-120. Gain 2-3.',
      cab: '1x12 or 2x12 open back (Fender/JC style). Shift about 5.',
      cmp: 'Type: Studio Compressor, Intensity 3-5.',
      drive: 'Optional: Booster or Green Scream, Drive 1-2, only for a light push.',
      mod: 'Type: Vintage/Air Chorus, Rate 3-4, Depth 3-4, Mix 3-5 (only for 80s/pop).',
      dly: 'Type: Analog or Tape Delay, Mix 1-2, Feedback 2-3.',
      rev: 'Type: Spring or Hall, Mix 2-4, Time 3-5.',
    },
    edge: {
      amp: 'Fender Deluxe/Vox AC15 profile, or a Plexi at low volume. Gain 3-4.5.',
      cab: '1x12/2x12 open back.',
      drive: 'Type: Green Scream (Tube Screamer style), Drive 3-4, Tone 5, Volume 5-6.',
      cmp: 'Optional: Studio Compressor, Intensity 2-3.',
      dly: 'Type: Analog Delay, Mix 1-2, Feedback 2-3.',
      rev: 'Type: Spring/Plate, Mix 2-3.',
    },
    crunch: {
      amp: 'Marshall Plexi/JCM800 or Vox AC30 profile. Gain 5-6.5.',
      cab: '4x12 Greenback or 2x12 Vox. Character 5-6.',
      drive: 'Optional: Green Scream, Drive 1-2, Volume +1 for extra push.',
      dly: 'Type: Analog Delay, Mix 1-2 (slapback: Feedback 1).',
      rev: 'Type: Plate/Spring, Mix 1.5-2.5.',
    },
    rhythm_drive: {
      amp: 'Marshall JCM800/Plexi, Mesa Mark or Soldano profile. Gain 6.5-8.',
      cab: '4x12 Marshall 1960 (Greenback or V30). Low shift 4-5 for a tighter low end.',
      drive: 'Optional: Green Scream as a tight boost, Drive 0-2, Tone 6, Volume 6-7.',
      cmp: 'Gate 2:1, Intensity 2-4 against hum/noise.',
      rev: 'Type: Plate, Mix 1-2.',
    },
    lead: {
      amp: 'Marshall JCM800, Soldano or Mesa Rectifier (lead/channel 2). Gain 7-8.5.',
      cab: '4x12 Marshall with V30. Character 5-6.',
      drive: 'Type: Green Scream or Booster as a lead boost, Drive 1-3, Tone 6, Volume 6-8.',
      dly: 'Type: Analog/Tape Delay, Mix 2-3.5, Feedback 3-4.5 (dotted eighth: set tempo/note value on the Stage).',
      rev: 'Type: Plate/Hall, Mix 2-3, Time 4-5.',
      mod: 'Optional: Phaser or Flanger, Rate 2-3, Depth 3-4.',
    },
    high_gain: {
      amp: 'Mesa Dual/Triple Rectifier, 5150/6505, Engl or Bogner. Gain 8-9.5.',
      cab: '4x12 Rectifier/V30. High shift 4-5 against harshness.',
      drive: 'Type: Green Scream as a tight boost, Drive 0-2, Tone 6, Volume 7-8.',
      cmp: 'Gate 4:1, Intensity 4-6 (Noise gate under Input: 4-6).',
      dly: 'Optional: Digital Delay, Mix 1-2.',
      rev: 'Type: Plate, Mix 0.5-1.5.',
    },
  },
  guitars: {
    hb: {
      name: 'Humbuckers',
      blurb: 'Warm and thick, with a full low end',
      note: 'Humbuckers drive the preamp harder: gain a little lower, Treble/Presence a little higher against dullness, and Clean/Distortion sense a little lower. To clean up without changing rigs, set your volume knob to 7-8.',
      pick: PICK_HB,
    },
    hb_hot: {
      name: 'Humbuckers, high output',
      blurb: 'Humbuckers with a hot, tight output',
      note: 'High-output humbuckers drive the preamp even harder: gain and Clean/Distortion sense clearly lower, and Bass back a little for a tight low end. For clean: volume knob at 6-7.',
      pick: PICK_HB,
    },
    sc: {
      name: 'Single coils (vintage)',
      blurb: 'Bright and clear, with a lively top end',
      note: 'Vintage single coils have little output: more gain and Clean/Distortion sense. Watch for 50/60 Hz hum at high gain (noise gate up).',
      pick: PICK_SC,
    },
    sc_hot: {
      name: 'Single coils, a little more output',
      blurb: 'Single coils with a bit more bite',
      note: 'Single coils with a little more output than vintage: less output than humbuckers, so a little more gain and Clean/Distortion sense. Watch for 50/60 Hz hum at high gain (noise gate up) and check that the profile does not thin out the low mids.',
      pick: PICK_SC,
    },
    sc_bright: {
      name: 'Single coils, bright bridge pickup',
      blurb: 'Twangy and cutting, with a sharp attack',
      note: 'Two single coils with a bright bridge pickup: clear and twangy with a sharp attack, less output than humbuckers. So a little more gain and Clean/Distortion sense, and Treble/Presence a little lower against harshness. Watch for hum at high gain (noise gate up); at high gain this type sounds thinner, so add some Bass/Mid or put a boost in front.',
      pick: {
        clean: 'Neck or in-between, tone 7-9; bridge for a bright country twang.',
        edge: 'In-between or bridge, volume 8-9 to clean up.',
        crunch: 'Bridge, tone 8-10, volume 10: the classic twang crunch.',
        rhythm_drive: 'Bridge, tone 9-10, volume 10.',
        lead: 'Bridge for a cutting lead, or neck with tone 7-8 for a round one; volume 10.',
        high_gain: 'Bridge, tone 10, noise gate higher; a boost in front makes it fuller.',
      },
    },
    p90: {
      name: 'Wide single coils (P90 type)',
      blurb: 'Between single coil and humbucker: raw mids',
      note: 'This type sits between single coils and humbuckers: full in the mids with a raw edge, and prone to hum. Gain about the same, Treble a little lower, and the noise gate up at high gain.',
      pick: PICK_HB,
    },
    active: {
      name: 'Active pickups',
      blurb: 'Strong, even output with little noise',
      note: 'Active pickups give strong, even output with little noise: gain and Clean/Distortion sense well down, and the compression back a little. If clean breaks up too soon, turn Clean sense down further.',
      pick: PICK_HB,
    },
  },
  artists: {
    acdc: 'Marshall-style rhythm',
    vanhalen: 'brown sound',
    thrash: 'scooped high gain',
    grunge: 'grunge',
    u2: 'dotted eighth delay',
    floyd: 'spacious lead',
    knopfler: 'tight and clear',
    hendrix: 'cranked clean with an edge',
    srv: 'fat Texas blues',
    moore: 'singing blues lead',
    shred: 'instrumental lead',
    queen: 'mid-rich crunch',
    jangle: 'clear with space',
    rhcp: 'tight funk clean',
    metal: 'classic heavy metal',
    ratm: 'dry riff sound',
  },
  legacy: {
    lp: 'My guitar with humbuckers',
    st: 'My guitar with single coils',
    tele: 'My guitar with a bright bridge pickup',
  },
};

// Texts of the tone data (src/tone/data.ts), Dutch. The values and rules stay in data.ts; tone.en.ts has the same
// keys in English.

import type { Category } from '../tone/data.ts';

/** A guitar type in words: its name, a general note and pickup advice per tone type. */
export interface GuitarText {
  name: string;
  /** One line for the first-run card. */
  blurb: string;
  note: string;
  pick: Record<Category, string>;
}

export interface ToneText {
  /** A tip per effect block and tone type (amp and effect types are chosen on the device). */
  tips: Record<Category, Partial<Record<'amp' | 'cab' | 'cmp' | 'drive' | 'mod' | 'dly' | 'rev', string>>>;
  guitars: Record<'hb' | 'hb_hot' | 'sc' | 'sc_hot' | 'sc_bright' | 'p90' | 'active', GuitarText>;
  /** The note shown with an artist exception (ARTISTS in data.ts), by its id. */
  artists: Record<string, string>;
  /** The note shown with a known song (SONGS in data.ts), by its id. */
  songs: Record<string, string>;
  /** Names of the guitars that versions before 14 shipped (LEGACY in guitars.ts). */
  legacy: Record<'lp' | 'st' | 'tele', string>;
}

const PICK_HB: Record<Category, string> = {
  clean: 'Neck-humbucker, tone 6-7, volume 7-8.',
  edge: 'Neck of beide, tone 7-8, volume 8-9.',
  crunch: 'Bridge, tone 8-10, volume 10.',
  rhythm_drive: 'Bridge, tone 8-10, volume 10.',
  lead: 'Bridge, of neck met tone 6-7 voor een zangerige lead; volume 10.',
  high_gain: 'Bridge, tone 10, volume 10.',
};
const PICK_SC: Record<Category, string> = {
  clean: 'Neck of tussenstand (neck+mid), tone 8-10.',
  edge: 'Tussenstand of neck, volume 8-9 om op te ruimen.',
  crunch: 'Tussenstand of bridge, tone 8-10, volume 10.',
  rhythm_drive: 'Bridge, tone 10, volume 10.',
  lead: 'Bridge, of neck/tussenstand voor sustain en een zangerige toon; volume 10.',
  high_gain: 'Bridge, tone 10; zet de noise gate hoger.',
};

export const toneNl: ToneText = {
  tips: {
    clean: {
      amp: 'Zoek een clean profiel: Fender Twin/Deluxe Reverb of Roland JC-120. Gain 2-3.',
      cab: '1x12 of 2x12 open back (Fender/JC-stijl). Shift ongeveer 5.',
      cmp: 'Type: Studio Compressor, Intensity 3-5.',
      drive: 'Optioneel: Booster of Green Scream, Drive 1-2, alleen voor een lichte duw.',
      mod: 'Type: Vintage/Air Chorus, Rate 3-4, Depth 3-4, Mix 3-5 (alleen bij 80s/pop).',
      dly: 'Type: Analog of Tape Delay, Mix 1-2, Feedback 2-3.',
      rev: 'Type: Spring of Hall, Mix 2-4, Time 3-5.',
    },
    edge: {
      amp: 'Fender Deluxe/Vox AC15-profiel, of een Plexi op laag volume. Gain 3-4.5.',
      cab: '1x12/2x12 open back.',
      drive: 'Type: Green Scream (Tube Screamer-achtig), Drive 3-4, Tone 5, Volume 5-6.',
      cmp: 'Optioneel: Studio Compressor, Intensity 2-3.',
      dly: 'Type: Analog Delay, Mix 1-2, Feedback 2-3.',
      rev: 'Type: Spring/Plate, Mix 2-3.',
    },
    crunch: {
      amp: 'Marshall Plexi/JCM800 of Vox AC30-profiel. Gain 5-6.5.',
      cab: '4x12 Greenback of 2x12 Vox. Character 5-6.',
      drive: 'Optioneel: Green Scream, Drive 1-2, Volume +1 voor extra push.',
      dly: 'Type: Analog Delay, Mix 1-2 (slapback: Feedback 1).',
      rev: 'Type: Plate/Spring, Mix 1.5-2.5.',
    },
    rhythm_drive: {
      amp: 'Marshall JCM800/Plexi, Mesa Mark of Soldano-profiel. Gain 6.5-8.',
      cab: '4x12 Marshall 1960 (Greenback of V30). Low shift 4-5 voor strakkere low-end.',
      drive: 'Optioneel: Green Scream als tight-boost, Drive 0-2, Tone 6, Volume 6-7.',
      cmp: 'Gate 2:1, Intensity 2-4 bij brom/ruis.',
      rev: 'Type: Plate, Mix 1-2.',
    },
    lead: {
      amp: 'Marshall JCM800, Soldano of Mesa Rectifier (lead/channel 2). Gain 7-8.5.',
      cab: '4x12 Marshall met V30. Character 5-6.',
      drive: 'Type: Green Scream of Booster als lead-boost, Drive 1-3, Tone 6, Volume 6-8.',
      dly: 'Type: Analog/Tape Delay, Mix 2-3.5, Feedback 3-4.5 (gedoteerde achtste: stel tempo/noot op de Kemper in).',
      rev: 'Type: Plate/Hall, Mix 2-3, Time 4-5.',
      mod: 'Optioneel: Phaser of Flanger, Rate 2-3, Depth 3-4.',
    },
    high_gain: {
      amp: 'Mesa Dual/Triple Rectifier, 5150/6505, Engl of Bogner. Gain 8-9.5.',
      cab: '4x12 Rectifier/V30. High shift 4-5 tegen scherpte.',
      drive: 'Type: Green Scream als tight-boost, Drive 0-2, Tone 6, Volume 7-8.',
      cmp: 'Gate 4:1, Intensity 4-6 (Noise gate bij Ingang: 4-6).',
      dly: 'Optioneel: Digital Delay, Mix 1-2.',
      rev: 'Type: Plate, Mix 0.5-1.5.',
    },
  },
  guitars: {
    hb: {
      name: 'Humbuckers',
      blurb: 'Warm en vol, met een stevige onderkant',
      note: 'Humbuckers sturen de preamp harder aan: gain iets lager, Treble/Presence iets hoger tegen dofheid, en Clean/Distortion sense iets lager. Wil je opruimen zonder te wisselen van rig, zet dan je volumeknop op 7-8.',
      pick: PICK_HB,
    },
    hb_hot: {
      name: 'Humbuckers, hoge output',
      blurb: 'Humbuckers met een hete, strakke output',
      note: 'Humbuckers met veel output sturen de preamp nog harder aan: gain en Clean/Distortion sense duidelijk lager, en Bass iets terug voor een strak laag. Voor clean: volumeknop op 6-7.',
      pick: PICK_HB,
    },
    sc: {
      name: 'Single coils (vintage)',
      blurb: 'Helder en open, met een levendige bovenkant',
      note: 'Vintage single coils hebben weinig uitgang: meer gain en Clean/Distortion sense. Let op 50/60 Hz-brom bij veel gain (noise gate omhoog).',
      pick: PICK_SC,
    },
    sc_hot: {
      name: 'Single coils, iets meer output',
      blurb: 'Single coils met wat meer bite',
      note: 'Single coils met iets meer output dan vintage: minder uitgang dan humbuckers, dus iets meer gain en Clean/Distortion sense. Let op 50/60 Hz-brom bij veel gain (noise gate omhoog) en kijk of het profiel de lage mids niet te dun maakt.',
      pick: PICK_SC,
    },
    sc_bright: {
      name: 'Single coils, fel brugelement',
      blurb: 'Twangy en snijdend, met een scherpe aanslag',
      note: 'Twee single coils met een fel brugelement: helder en twangy met een felle aanslag, minder uitgang dan humbuckers. Daarom iets meer gain en Clean/Distortion sense, en Treble/Presence iets lager tegen de scherpte. Let op brom bij veel gain (noise gate omhoog); bij high gain klinkt dit type dunner, dus geef wat meer Bass/Mid of zet een boost ervoor.',
      pick: {
        clean: 'Neck of tussenstand, tone 7-9; bridge voor heldere country-twang.',
        edge: 'Tussenstand of bridge, volume 8-9 om op te ruimen.',
        crunch: 'Bridge, tone 8-10, volume 10: de klassieke twang-crunch.',
        rhythm_drive: 'Bridge, tone 9-10, volume 10.',
        lead: 'Bridge voor een snijdende lead, of neck met tone 7-8 voor een ronde; volume 10.',
        high_gain: 'Bridge, tone 10, noise gate hoger; een boost ervoor maakt hem voller.',
      },
    },
    p90: {
      name: 'Brede single coils (P90-type)',
      blurb: 'Tussen single coil en humbucker: rauwe middentonen',
      note: 'Dit type zit tussen single coils en humbuckers: vol in het midden met een rauwe rand, en gevoelig voor brom. Gain ongeveer gelijk, Treble iets lager, en de noise gate omhoog bij veel gain.',
      pick: PICK_HB,
    },
    active: {
      name: 'Actieve elementen',
      blurb: 'Sterke, gelijkmatige output met weinig ruis',
      note: 'Actieve elementen geven veel en gelijkmatige output met weinig ruis: gain en Clean/Distortion sense flink lager, en de compressie iets terug. Vervormt clean te snel, draai dan Clean sense verder terug.',
      pick: PICK_HB,
    },
  },
  artists: {
    acdc: 'Marshall-achtig rhythm',
    vanhalen: 'bruine sound',
    thrash: 'scooped high gain',
    grunge: 'grunge',
    u2: 'gedoteerde achtste delay',
    floyd: 'ruimtelijke lead',
    knopfler: 'strak en helder',
    hendrix: 'opengedraaide clean met een rand',
    srv: 'dikke Texas-blues',
    moore: 'zingende blueslead',
    shred: 'instrumentale lead',
    queen: 'middenrijke crunch',
    jangle: 'helder met ruimte',
    rhcp: 'strakke funk-clean',
    metal: 'klassieke heavy metal',
    ratm: 'droge riff-sound',
  },
  songs: {
    numb: "solo's met Big Muff en delay",
    shine: 'gecomprimeerde Stratocaster-solo met hall',
    brick: "solo op een Les Paul met P-90's",
    teenspirit: 'zware riff, chorus op de coupletten',
    supersonic: 'rauwe crunch uit een kleine combo',
    smoke: 'riff op een Stratocaster',
    army: 'riff een octaaf omlaag met een pitch-pedaal',
    killing: 'droge riff, solo met een Whammy',
    surfing: 'lead met wah, Tubedriver en een Marshall',
    charming: 'heldere Telecaster in veel lagen',
    eruption: 'Frankenstrat met phaser en echo',
    haze: 'fuzz met Octavia in de solo',
    wing: 'lead door een Leslie-speaker',
    satisfaction: 'riff met een fuzzbox',
    kinks: 'riff door een doorgesneden speakerconus',
    sunshine: 'Gibson SG door Marshalls',
    idiot: 'Les Paul Junior met één P-90',
    wowy: 'aanhoudende gitaar (Infinite Guitar)',
    puppets: 'high gain door een Mesa/Boogie',
    apache: 'Stratocaster met tape-echo en tremolo-arm',
  },
  legacy: {
    lp: 'Mijn gitaar met humbuckers',
    st: 'Mijn gitaar met single coils',
    tele: 'Mijn gitaar met fel brugelement',
  },
};

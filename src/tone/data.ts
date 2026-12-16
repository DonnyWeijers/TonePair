// Tone data: tone types, genre rules, presets, artist exceptions, tips per block and guitars.
// Plain data, so a tone tweak is a small, reviewable diff. Values use ToneMatch's 0-10 scale (the Kemper scale).
// UI texts are Dutch on purpose: the app's interface is Dutch.

/** A set of knob values, keyed by parameter (see `G` in params.ts). */
export type Settings = Record<string, number>;

export type Category = 'clean' | 'edge' | 'crunch' | 'rhythm_drive' | 'lead' | 'high_gain';

/** Tone types, in the order of the chips. */
export const CATS: Record<Category, string> = {
  clean: 'Clean',
  edge: 'Edge of breakup',
  crunch: 'Crunch',
  rhythm_drive: 'Rhythm drive',
  lead: 'Lead / sustain',
  high_gain: 'High gain',
};

export const isCategory = (c: string): c is Category => Object.hasOwn(CATS, c);

/** Genre names and the tone type each points to, with a weight: how much the name says about the guitar sound.
 *  A name is matched on whole words ("pop" is not in "pop punk" once "pop punk" matched, "hip" is no genre, "rock"
 *  is not "rockabilly"), every name counts once, and the tone type with the highest total wins (suggest.ts).
 *  Written the way classify() normalises them: lower case, "&" as "and", other punctuation as a space. */
export type GenreRule = [name: string, category: Category, weight: number];
export const GENRES: GenreRule[] = [
  // high gain
  ['death metal', 'high_gain', 3], ['black metal', 'high_gain', 3], ['thrash metal', 'high_gain', 3], ['thrash', 'high_gain', 3],
  ['speed metal', 'high_gain', 3], ['groove metal', 'high_gain', 3], ['metalcore', 'high_gain', 3], ['deathcore', 'high_gain', 3],
  ['djent', 'high_gain', 3], ['grindcore', 'high_gain', 3], ['nu metal', 'high_gain', 3], ['alternative metal', 'high_gain', 2.5],
  ['progressive metal', 'high_gain', 3], ['industrial metal', 'high_gain', 3], ['sludge metal', 'high_gain', 2.5],
  ['doom metal', 'high_gain', 2], ['power metal', 'high_gain', 2.5], ['metal', 'high_gain', 2], ['hardcore', 'high_gain', 2],
  // rhythm drive
  ['heavy metal', 'rhythm_drive', 1.5], ['hard rock', 'rhythm_drive', 3], ['grunge', 'rhythm_drive', 3], ['post grunge', 'rhythm_drive', 3],
  ['stoner rock', 'rhythm_drive', 3], ['stoner', 'rhythm_drive', 3], ['desert rock', 'rhythm_drive', 3], ['glam metal', 'rhythm_drive', 3],
  ['hair metal', 'rhythm_drive', 3], ['rap metal', 'rhythm_drive', 3], ['funk metal', 'rhythm_drive', 2.5], ['rap rock', 'rhythm_drive', 2],
  ['arena rock', 'rhythm_drive', 2.5], ['noise rock', 'rhythm_drive', 2.5], ['industrial', 'rhythm_drive', 2], ['shoegaze', 'rhythm_drive', 2],
  // crunch
  ['punk', 'crunch', 2.5], ['punk rock', 'crunch', 2.5], ['pop punk', 'crunch', 3], ['skate punk', 'crunch', 3], ['garage rock', 'crunch', 3],
  ['garage', 'crunch', 2], ['alternative', 'crunch', 2], ['alternative rock', 'crunch', 2], ['indie rock', 'crunch', 2.5], ['indie', 'crunch', 1.5],
  ['britpop', 'crunch', 2.5], ['post punk', 'crunch', 1.5], ['rock', 'crunch', 1.5], ['classic rock', 'crunch', 2], ['blues rock', 'crunch', 2],
  ['southern rock', 'crunch', 2], ['psychedelic rock', 'crunch', 1.5], ['progressive rock', 'crunch', 1.5], ['glam rock', 'crunch', 2],
  ['heartland rock', 'crunch', 2], ['emo', 'crunch', 2], ['power pop', 'crunch', 2], ['pop rock', 'crunch', 1],
  // edge of breakup
  ['blues', 'edge', 2.5], ['electric blues', 'edge', 3], ['texas blues', 'edge', 3], ['chicago blues', 'edge', 3], ['soul', 'edge', 2],
  ['rhythm and blues', 'edge', 2], ['r and b', 'edge', 2], ['country', 'edge', 2.5], ['country rock', 'edge', 2.5], ['americana', 'edge', 2.5],
  ['folk', 'edge', 2], ['folk rock', 'edge', 2.5], ['singer songwriter', 'edge', 2], ['roots', 'edge', 2], ['roots rock', 'edge', 2.5],
  ['swamp rock', 'edge', 2.5], ['rockabilly', 'edge', 3], ['rock and roll', 'edge', 2.5], ['soft rock', 'edge', 2.5], ['acoustic rock', 'edge', 2],
  ['funk rock', 'edge', 2], ['beat music', 'edge', 2], ['merseybeat', 'edge', 2.5],
  // clean
  ['jazz', 'clean', 2.5], ['smooth jazz', 'clean', 3], ['funk', 'clean', 2.5], ['disco', 'clean', 2.5], ['reggae', 'clean', 2.5],
  ['reggae rock', 'clean', 2], ['ska', 'clean', 2], ['surf', 'clean', 3], ['surf rock', 'clean', 3], ['pop', 'clean', 1.5],
  ['jangle pop', 'clean', 3], ['indie pop', 'clean', 2], ['dream pop', 'clean', 2], ['synth pop', 'clean', 2], ['synthpop', 'clean', 2],
  ['new wave', 'clean', 2], ['latin', 'clean', 2], ['dance', 'clean', 2], ['house', 'clean', 2], ['electronic', 'clean', 1.5],
  ['hip hop', 'clean', 2], ['rap', 'clean', 1.5], ['gospel', 'clean', 2], ['world', 'clean', 0.5], ['soundtrack', 'clean', 0.5],
  // lead
  ['instrumental rock', 'lead', 3], ['guitar virtuoso', 'lead', 3], ['shred', 'lead', 3], ['neoclassical metal', 'lead', 3],
  ['latin rock', 'lead', 2.5], ['jazz fusion', 'lead', 2], ['jazz rock', 'lead', 1.5], ['space rock', 'lead', 2],
];

/** Words in a title that say this recording is the unplugged kind, whatever the artist usually sounds like. */
export const ACOUSTIC = /\b(acoustic|acoustique|akoestisch|akoestische|unplugged|stripped)\b/i;

/** Base values shared by every preset. */
export const B: Settings = {
  definition: 5,
  clarity: 5,
  power_sagging: 4,
  compressor: 3,
  bass: 5,
  mid: 5,
  treble: 5,
  presence: 5,
  dly_mix: 0,
  rev_mix: 2,
};

export const PRESET: Record<Category, Settings> = {
  clean: { ...B, gain: 2.5, compressor: 4, treble: 5.5, presence: 5.5, rev_mix: 3 },
  edge: { ...B, gain: 4, mid: 5.5, rev_mix: 2.5 },
  crunch: { ...B, gain: 5.5, mid: 6, rev_mix: 2 },
  rhythm_drive: { ...B, gain: 7, bass: 5.5, mid: 5.5, compressor: 2, rev_mix: 1.5 },
  lead: { ...B, gain: 7.5, mid: 6.5, compressor: 5, dly_mix: 2.5, rev_mix: 2, dly_fb: 4, drv_drive: 2, mod_mix: 0 },
  high_gain: {
    ...B,
    gain: 8.5,
    definition: 6,
    clarity: 6,
    power_sagging: 2,
    compressor: 2,
    bass: 5.5,
    mid: 4.5,
    presence: 5,
    rev_mix: 1,
    gate: 5,
    cmp_int: 5,
    drv_drive: 1,
  },
};

/** Artist exceptions: pattern on the lower-case artist name, tone type, changed values, note. */
export type ArtistRule = [pattern: RegExp, category: Category, params: Settings, note: string];
export const ARTISTS: ArtistRule[] = [
  [/ac\/dc/, 'crunch', { gain: 6, mid: 6.5 }, 'Marshall-achtig rhythm'],
  [/van halen/, 'rhythm_drive', { gain: 7.5, mid: 6 }, 'bruine sound'],
  [/metallica|slayer|megadeth/, 'high_gain', { mid: 4 }, 'scooped high gain'],
  [/nirvana|pearl jam|soundgarden/, 'rhythm_drive', { gain: 7.5 }, 'grunge'],
  [/^u2$|the edge/, 'clean', { gain: 3, dly_mix: 6, rev_mix: 3 }, 'gedoteerde achtste delay'],
  [/pink floyd|gilmour/, 'lead', { dly_mix: 3, rev_mix: 4 }, 'ruimtelijke lead'],
  [/dire straits|knopfler/, 'clean', { gain: 2, treble: 6.5 }, 'strak en helder'],
  // Artists whose genre names point somewhere else than their guitar sound.
  [/hendrix/, 'edge', { gain: 4.5, mid: 5.5, rev_mix: 2.5 }, 'opengedraaide clean met een rand'],
  [/stevie ray vaughan/, 'edge', { gain: 4.5, mid: 6, bass: 5.5 }, 'dikke Texas-blues'],
  [/gary moore/, 'lead', { gain: 8, mid: 7, rev_mix: 3 }, 'zingende blueslead'],
  [/satriani|steve vai|yngwie/, 'lead', { gain: 8, dly_mix: 3 }, 'instrumentale lead'],
  [/\bqueen\b(?!s)/, 'crunch', { gain: 6.5, mid: 7, treble: 6 }, 'middenrijke crunch'],
  [/the police|the smiths|the shadows/, 'clean', { gain: 2.5, mod_mix: 3, rev_mix: 3 }, 'helder met ruimte'],
  [/red hot chili peppers/, 'clean', { gain: 3, compressor: 5 }, 'strakke funk-clean'],
  [/black sabbath|iron maiden|judas priest/, 'rhythm_drive', { gain: 7, mid: 6 }, 'klassieke heavy metal'],
  [/rage against the machine/, 'rhythm_drive', { gain: 7, mid: 6 }, 'droge riff-sound'],
];

/** Per tone type: which effect blocks are on, a tip per block, and the effect types the Kemper gets for the movable
 *  blocks (amp and cabinet come with the rig you choose; delay and reverb types are chosen on the device). */
export interface Recommendation {
  on: string[];
  tips: Record<string, string>;
  /** Kemper effect type per movable block (ids in FX_TYPES, params.ts); only set when the block is on. */
  types?: Record<string, number>;
}
export const REC: Record<Category, Recommendation> = {
  clean: {
    on: ['cmp', 'rev'],
    types: { cmp: 49, drive: 33, mod: 65 },
    tips: {
      amp: 'Zoek een clean profiel: Fender Twin/Deluxe Reverb of Roland JC-120. Gain 2-3.',
      cab: '1x12 of 2x12 open back (Fender/JC-stijl). Shift ongeveer 5.',
      cmp: 'Type: Studio Compressor, Intensity 3-5.',
      drive: 'Optioneel: Booster of Green Scream, Drive 1-2, alleen voor een lichte duw.',
      mod: 'Type: Vintage/Air Chorus, Rate 3-4, Depth 3-4, Mix 3-5 (alleen bij 80s/pop).',
      dly: 'Type: Analog of Tape Delay, Mix 1-2, Feedback 2-3.',
      rev: 'Type: Spring of Hall, Mix 2-4, Time 3-5.',
    },
  },
  edge: {
    on: ['rev'],
    types: { drive: 33, cmp: 49 },
    tips: {
      amp: 'Fender Deluxe/Vox AC15-profiel, of een Plexi op laag volume. Gain 3-4.5.',
      cab: '1x12/2x12 open back.',
      drive: 'Type: Green Scream (Tube Screamer-achtig), Drive 3-4, Tone 5, Volume 5-6.',
      cmp: 'Optioneel: Studio Compressor, Intensity 2-3.',
      dly: 'Type: Analog Delay, Mix 1-2, Feedback 2-3.',
      rev: 'Type: Spring/Plate, Mix 2-3.',
    },
  },
  crunch: {
    on: ['rev'],
    types: { drive: 33 },
    tips: {
      amp: 'Marshall Plexi/JCM800 of Vox AC30-profiel. Gain 5-6.5.',
      cab: '4x12 Greenback of 2x12 Vox. Character 5-6.',
      drive: 'Optioneel: Green Scream, Drive 1-2, Volume +1 voor extra push.',
      dly: 'Type: Analog Delay, Mix 1-2 (slapback: Feedback 1).',
      rev: 'Type: Plate/Spring, Mix 1.5-2.5.',
    },
  },
  rhythm_drive: {
    on: ['cmp', 'rev'],
    types: { drive: 33, cmp: 57 },
    tips: {
      amp: 'Marshall JCM800/Plexi, Mesa Mark of Soldano-profiel. Gain 6.5-8.',
      cab: '4x12 Marshall 1960 (Greenback of V30). Low shift 4-5 voor strakkere low-end.',
      drive: 'Optioneel: Green Scream als tight-boost, Drive 0-2, Tone 6, Volume 6-7.',
      cmp: 'Gate 2:1, Intensity 2-4 bij brom/ruis.',
      rev: 'Type: Plate, Mix 1-2.',
    },
  },
  lead: {
    on: ['drive', 'dly', 'rev'],
    types: { drive: 33, mod: 81 },
    tips: {
      amp: 'Marshall JCM800, Soldano of Mesa Rectifier (lead/channel 2). Gain 7-8.5.',
      cab: '4x12 Marshall met V30. Character 5-6.',
      drive: 'Type: Green Scream of Booster als lead-boost, Drive 1-3, Tone 6, Volume 6-8.',
      dly: 'Type: Analog/Tape Delay, Mix 2-3.5, Feedback 3-4.5 (gedoteerde achtste: stel tempo/noot op de Stage in).',
      rev: 'Type: Plate/Hall, Mix 2-3, Time 4-5.',
      mod: 'Optioneel: Phaser of Flanger, Rate 2-3, Depth 3-4.',
    },
  },
  high_gain: {
    on: ['drive', 'cmp'],
    types: { drive: 33, cmp: 58 },
    tips: {
      amp: 'Mesa Dual/Triple Rectifier, 5150/6505, Engl of Bogner. Gain 8-9.5.',
      cab: '4x12 Rectifier/V30. High shift 4-5 tegen scherpte.',
      drive: 'Type: Green Scream als tight-boost, Drive 0-2, Tone 6, Volume 7-8.',
      cmp: 'Gate 4:1, Intensity 4-6 (Noise gate bij Ingang: 4-6).',
      dly: 'Optioneel: Digital Delay, Mix 1-2.',
      rev: 'Type: Plate, Mix 0.5-1.5.',
    },
  },
};

/** Words in a rig name that point to the amp (and cabinet) a tone type asks for, with a weight. A rig name is split
 *  into words: a word matches a whole word of the name, a word with a digit also inside the name without spaces
 *  ("JCM-800" is "jcm800"), and a word of five letters or more also as the start of a word ("Rectifier" for "rectifier"). */
export const AMP_WORDS: Record<Category, [word: string, weight: number][]> = {
  clean: [
    ['clean', 3], ['twin', 3], ['jc120', 3], ['jc', 2], ['roland', 2], ['blackface', 2], ['fender', 2], ['deluxe', 2],
    ['matchless', 1], ['dumble', 1], ['1x12', 1], ['2x12', 1],
  ],
  edge: [
    ['edge', 3], ['breakup', 3], ['break up', 3], ['tweed', 3], ['bassman', 3], ['deluxe', 3], ['ac15', 3], ['princeton', 2], ['ac30', 2],
    ['vox', 2], ['blues', 2], ['fender', 1], ['plexi', 1], ['1x12', 1], ['2x12', 1],
  ],
  crunch: [
    ['crunch', 3], ['plexi', 3], ['ac30', 3], ['jtm', 2], ['1959', 2], ['1987', 2], ['superlead', 2], ['super lead', 2], ['marshall', 2],
    ['jcm800', 2], ['vox', 2], ['greenback', 1], ['4x12', 1],
  ],
  rhythm_drive: [
    ['jcm800', 3], ['soldano', 3], ['slo', 3], ['drive', 2], ['rhythm', 2], ['jcm', 2], ['2203', 2], ['jcm900', 2],
    ['mesa', 2], ['mark', 2], ['marshall', 1], ['plexi', 1], ['greenback', 1], ['v30', 1], ['4x12', 1],
  ],
  lead: [
    ['lead', 3], ['solo', 3], ['soldano', 3], ['slo', 3], ['jcm800', 2], ['rectifier', 2], ['recto', 2], ['mark', 2],
    ['dumble', 2], ['mesa', 1], ['marshall', 1], ['v30', 1], ['4x12', 1],
  ],
  high_gain: [
    ['metal', 3], ['high gain', 3], ['highgain', 3], ['hi gain', 3], ['rectifier', 3], ['recto', 3], ['5150', 3], ['6505', 3], ['engl', 3],
    ['bogner', 3], ['uberschall', 3], ['diezel', 3], ['evh', 3], ['djent', 2], ['mesa', 2], ['peavey', 2], ['v30', 1],
    ['4x12', 1],
  ],
};

/** Guitars by pickup type: offsets on top of the suggested values, a general note and pickup advice per tone type.
 *  No instrument brands or models: a user's own guitars (guitars.ts) take one of these as their base. */
export interface Guitar {
  name: string;
  offsets: Settings;
  note: string;
  pick: Record<Category, string>;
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

export const GTR: Record<string, Guitar> = {
  hb: {
    name: 'Humbuckers',
    offsets: { gain: -0.6, bass: -0.3, treble: 0.3, presence: 0.3, clean_sens: -0.5, dist_sens: -0.5 },
    note: 'Humbuckers sturen de preamp harder aan: gain iets lager, Treble/Presence iets hoger tegen dofheid, en Clean/Distortion sense iets lager. Wil je opruimen zonder te wisselen van rig, zet dan je volumeknop op 7-8.',
    pick: PICK_HB,
  },
  hb_hot: {
    name: 'Humbuckers, hoge output',
    offsets: { gain: -1, bass: -0.4, treble: 0.3, presence: 0.3, clean_sens: -1, dist_sens: -1 },
    note: 'Humbuckers met veel output sturen de preamp nog harder aan: gain en Clean/Distortion sense duidelijk lager, en Bass iets terug voor een strak laag. Voor clean: volumeknop op 6-7.',
    pick: PICK_HB,
  },
  sc: {
    name: 'Single coils (vintage)',
    offsets: { gain: 0.9, bass: 0.3, mid: 0.3, compressor: 0.5, clean_sens: 0.8, dist_sens: 0.8, gate: 1 },
    note: 'Vintage single coils hebben weinig uitgang: meer gain en Clean/Distortion sense. Let op 50/60 Hz-brom bij veel gain (noise gate omhoog).',
    pick: PICK_SC,
  },
  sc_hot: {
    name: 'Single coils, iets meer output',
    offsets: { gain: 0.7, bass: 0.3, mid: 0.3, compressor: 0.5, clean_sens: 0.5, dist_sens: 0.5, gate: 1 },
    note: 'Single coils met iets meer output dan vintage: minder uitgang dan humbuckers, dus iets meer gain en Clean/Distortion sense. Let op 50/60 Hz-brom bij veel gain (noise gate omhoog) en kijk of het profiel de lage mids niet te dun maakt.',
    pick: PICK_SC,
  },
  sc_bright: {
    name: 'Single coils, fel brugelement',
    offsets: {
      gain: 0.6,
      bass: 0.4,
      mid: 0.2,
      treble: -0.4,
      presence: -0.3,
      compressor: 0.5,
      clean_sens: 0.5,
      dist_sens: 0.5,
      gate: 1,
    },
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
    offsets: { gain: 0.2, mid: 0.2, treble: -0.2, compressor: 0.3, gate: 1 },
    note: 'Dit type zit tussen single coils en humbuckers: vol in het midden met een rauwe rand, en gevoelig voor brom. Gain ongeveer gelijk, Treble iets lager, en de noise gate omhoog bij veel gain.',
    pick: PICK_HB,
  },
  active: {
    name: 'Actieve elementen',
    offsets: { gain: -1.2, bass: -0.3, compressor: -0.5, clean_sens: -1.2, dist_sens: -1.2 },
    note: 'Actieve elementen geven veel en gelijkmatige output met weinig ruis: gain en Clean/Distortion sense flink lager, en de compressie iets terug. Vervormt clean te snel, draai dan Clean sense verder terug.',
    pick: PICK_HB,
  },
};

/** The guitar a new user starts with. */
export const DEFAULT_GUITAR = 'hb';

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

/** Genre pattern to tone type; the first match wins. */
export const RULES: [pattern: RegExp, category: Category][] = [
  [/death|black metal|thrash|metalcore|djent|grindcore|nu metal|hardcore|metal/, 'high_gain'],
  [/grunge|stoner|hard rock|heavy|industrial/, 'rhythm_drive'],
  [/punk|garage|alternative|indie|britpop|new wave|rock/, 'crunch'],
  [/blues|soul|country|americana|folk|singer|roots|r&b/, 'edge'],
  [/jazz|funk|disco|reggae|pop|latin|world|soundtrack|dance|electronic|hip/, 'clean'],
];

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
];

/** Per tone type: which effect blocks are on, and a tip per block (amp and effect types are chosen on the device). */
export interface Recommendation {
  on: string[];
  tips: Record<string, string>;
}
export const REC: Record<Category, Recommendation> = {
  clean: {
    on: ['cmp', 'rev'],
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

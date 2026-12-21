// Tone data: tone types, genre rules, presets, artist exceptions, tips per block and guitars.
// Plain data, so a tone tweak is a small, reviewable diff. Values use ToneMatch's 0-10 scale (the Kemper scale).
// The texts (tips, guitar notes, artist notes) are in src/i18n/tone.*.ts, one file per language.

import { tone } from '../i18n/index.ts';
import type { Song } from '../state.ts';
import type { GuitarText, ToneText } from '../i18n/tone.nl.ts';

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

/** Artist exceptions: pattern on the lower-case artist name, tone type, changed values, and the id of its note in
 *  the tone texts (see artistNote). */
export type ArtistRule = [pattern: RegExp, category: Category, params: Settings, note: string];
export const ARTISTS: ArtistRule[] = [
  [/ac\/dc/, 'crunch', { gain: 6, mid: 6.5 }, 'acdc'],
  [/van halen/, 'rhythm_drive', { gain: 7.5, mid: 6 }, 'vanhalen'],
  [/metallica|slayer|megadeth/, 'high_gain', { mid: 4 }, 'thrash'],
  [/nirvana|pearl jam|soundgarden/, 'rhythm_drive', { gain: 7.5 }, 'grunge'],
  [/^u2$|the edge/, 'clean', { gain: 3, dly_mix: 6, rev_mix: 3 }, 'u2'],
  [/pink floyd|gilmour/, 'lead', { dly_mix: 3, rev_mix: 4 }, 'floyd'],
  [/dire straits|knopfler/, 'clean', { gain: 2, treble: 6.5 }, 'knopfler'],
  // Artists whose genre names point somewhere else than their guitar sound.
  [/hendrix/, 'edge', { gain: 4.5, mid: 5.5, rev_mix: 2.5 }, 'hendrix'],
  [/stevie ray vaughan/, 'edge', { gain: 4.5, mid: 6, bass: 5.5 }, 'srv'],
  [/gary moore/, 'lead', { gain: 8, mid: 7, rev_mix: 3 }, 'moore'],
  [/satriani|steve vai|yngwie/, 'lead', { gain: 8, dly_mix: 3 }, 'shred'],
  [/\bqueen\b(?!s)/, 'crunch', { gain: 6.5, mid: 7, treble: 6 }, 'queen'],
  [/the police|the smiths|the shadows/, 'clean', { gain: 2.5, mod_mix: 3, rev_mix: 3 }, 'jangle'],
  [/red hot chili peppers/, 'clean', { gain: 3, compressor: 5 }, 'rhcp'],
  [/black sabbath|iron maiden|judas priest/, 'rhythm_drive', { gain: 7, mid: 6 }, 'metal'],
  [/rage against the machine/, 'rhythm_drive', { gain: 7, mid: 6 }, 'ratm'],
];

/** Songs to try from the home screen, one tap each: a tone type apiece, so a first visit shows how far apart the
 *  suggestions are. The tone type comes from the artist rule, so no search is needed. */
export const EXAMPLES: Song[] = [
  { song: 'Sultans of Swing', artist: 'Dire Straits', genre: 'Rock', year: 1978 },
  { song: 'Little Wing', artist: 'Jimi Hendrix', genre: 'Rock', year: 1967 },
  { song: 'Back in Black', artist: 'AC/DC', genre: 'Rock', year: 1980 },
  { song: 'Smells Like Teen Spirit', artist: 'Nirvana', genre: 'Alternative', year: 1991 },
  { song: 'Comfortably Numb', artist: 'Pink Floyd', genre: 'Rock', year: 1979 },
  { song: 'Master of Puppets', artist: 'Metallica', genre: 'Metal', year: 1986 },
];

/** The note of an artist exception, in the page's language. */
export const artistNote = (rule: ArtistRule): string => tone().artists[rule[3]] ?? '';

/** Per tone type: which effect blocks are on, a tip per block, and the effect types the Kemper gets for the movable
 *  blocks (amp and cabinet come with the rig you choose; delay and reverb types are chosen on the device). */
export interface Recommendation {
  on: string[];
  tips: Record<string, string>;
  /** Kemper effect type per movable block (ids in FX_TYPES, params.ts); only set when the block is on. */
  types?: Record<string, number>;
}
/** The tips are read when shown, in the page's language. */
const rec = (category: Category, on: string[], types: Record<string, number>): Recommendation => ({
  on,
  types,
  get tips() {
    return tone().tips[category] as Record<string, string>;
  },
});
export const REC: Record<Category, Recommendation> = {
  clean: rec('clean', ['cmp', 'rev'], { cmp: 49, drive: 33, mod: 65 }),
  edge: rec('edge', ['rev'], { drive: 33, cmp: 49 }),
  crunch: rec('crunch', ['rev'], { drive: 33 }),
  rhythm_drive: rec('rhythm_drive', ['cmp', 'rev'], { drive: 33, cmp: 57 }),
  lead: rec('lead', ['drive', 'dly', 'rev'], { drive: 33, mod: 81 }),
  high_gain: rec('high_gain', ['drive', 'cmp'], { drive: 33, cmp: 58 }),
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
  blurb: string;
  offsets: Settings;
  note: string;
  pick: Record<Category, string>;
}

type GuitarId = keyof ToneText['guitars'];
/** Name, note and pickup advice are read when shown, in the page's language. */
const guitar = (id: GuitarId, offsets: Settings): Guitar => {
  const text = (): GuitarText => tone().guitars[id];
  return {
    offsets,
    get name() {
      return text().name;
    },
    get blurb() {
      return text().blurb;
    },
    get note() {
      return text().note;
    },
    get pick() {
      return text().pick;
    },
  };
};

export const GTR: Record<string, Guitar> = {
  hb: guitar('hb', { gain: -0.6, bass: -0.3, treble: 0.3, presence: 0.3, clean_sens: -0.5, dist_sens: -0.5 }),
  hb_hot: guitar('hb_hot', { gain: -1, bass: -0.4, treble: 0.3, presence: 0.3, clean_sens: -1, dist_sens: -1 }),
  sc: guitar('sc', { gain: 0.9, bass: 0.3, mid: 0.3, compressor: 0.5, clean_sens: 0.8, dist_sens: 0.8, gate: 1 }),
  sc_hot: guitar('sc_hot', { gain: 0.7, bass: 0.3, mid: 0.3, compressor: 0.5, clean_sens: 0.5, dist_sens: 0.5, gate: 1 }),
  sc_bright: guitar('sc_bright', {
    gain: 0.6,
    bass: 0.4,
    mid: 0.2,
    treble: -0.4,
    presence: -0.3,
    compressor: 0.5,
    clean_sens: 0.5,
    dist_sens: 0.5,
    gate: 1,
  }),
  p90: guitar('p90', { gain: 0.2, mid: 0.2, treble: -0.2, compressor: 0.3, gate: 1 }),
  active: guitar('active', { gain: -1.2, bass: -0.3, compressor: -0.5, clean_sens: -1.2, dist_sens: -1.2 }),
};

/** The guitar a new user starts with. */
export const DEFAULT_GUITAR = 'hb';

// Tone data: tone types, genre rules, presets, artist exceptions, song entries, tips per block and guitars.
// Plain data, so a tone tweak is a small, reviewable diff. Values use ToneMatch's 0-10 scale (the Kemper scale).
// The texts (tips, guitar notes, artist and song notes) are in src/i18n/tone.*.ts, one file per language.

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

/** What a source says was played on a recording. Every field is optional; the card only shows what is here.
 *  `pedals` are product names, in signal order when the source gives one, else in the order it names them. */
export type Pickup = 'sc' | 'hb' | 'p90';
export interface Gear {
  guitar?: string;
  /** Pickup type of the guitar on the recording: from the source, or the standard pickups of the model it names. */
  pickup?: Pickup;
  amp?: string;
  pedals?: string[];
}

/** Song entries: pattern on the lower-case artist name, pattern on the normalised title (see normTitle in suggest.ts:
 *  lower case, no punctuation, no remaster/live/feat. suffix), tone type, changed values, the id of its note in the
 *  tone texts, and optional gear facts. A song entry comes before the artist exceptions and the genre names.
 *  Product names only say what was played. The source of every entry is in the comment above it. */
export type SongRule = [artist: RegExp, title: RegExp, category: Category, params: Settings, note: string, gear?: Gear];
export const SONGS: SongRule[] = [
  // https://en.wikipedia.org/wiki/Comfortably_Numb: "He used a Big Muff distortion and delay effects on the solos."
  [/pink floyd/, /^comfortably numb$/, 'lead', { dly_mix: 3, rev_mix: 4 }, 'numb', { pedals: ['Big Muff', 'delay'] }],
  // https://en.wikipedia.org/wiki/Shine_On_You_Crazy_Diamond: the solo "played by Gilmour on a Fender Stratocaster (neck
  // pickup) using a heavily compressed sound and reverb".
  [/pink floyd/, /^shine on you crazy diamond/, 'lead', { compressor: 6.5, rev_mix: 4 }, 'shine', { guitar: 'Fender Stratocaster', pickup: 'sc' }],
  // https://en.wikipedia.org/wiki/Another_Brick_in_the_Wall: "Gilmour recorded his guitar solo using a 1955 Gibson Les
  // Paul Gold Top guitar with P-90 pickups."
  [/pink floyd/, /^another brick in the wall (pt|part) (2|ii)$/, 'crunch', {}, 'brick', { guitar: 'Gibson Les Paul Gold Top (1955)', pickup: 'p90' }],
  // https://en.wikipedia.org/wiki/Smells_Like_Teen_Spirit: "During the verses, Cobain used a Small Clone effect pedal to
  // add a chorus effect."
  [/nirvana/, /^smells like teen spirit$/, 'rhythm_drive', { gain: 7.5 }, 'teenspirit', { pedals: ['Small Clone'] }],
  // https://en.wikipedia.org/wiki/Supersonic_(Oasis_song): "Noel played an Epiphone Les Paul guitar through a Watkins
  // Dominator MKIII combo amp." The model's standard pickups are humbuckers.
  [/oasis/, /^supersonic$/, 'crunch', {}, 'supersonic', { guitar: 'Epiphone Les Paul', pickup: 'hb', amp: 'Watkins Dominator MKIII' }],
  // https://en.wikipedia.org/wiki/Smoke_on_the_Water: "The riff, played on a Fender Stratocaster electric guitar by Blackmore".
  [/deep purple/, /^smoke on the water$/, 'crunch', {}, 'smoke', { guitar: 'Fender Stratocaster', pickup: 'sc' }],
  // https://en.wikipedia.org/wiki/Seven_Nation_Army: "Jack connected a semi-acoustic guitar to a DigiTech Whammy pedal
  // (a pitch shift effect), lowering the pitch by an octave."
  [/white stripes/, /^seven nation army$/, 'crunch', {}, 'army', { pedals: ['DigiTech Whammy'] }],
  // https://en.wikipedia.org/wiki/Killing_in_the_Name: "Morello recorded his part on a Fender Telecaster and played the
  // solo with a Whammy pedal."
  [/rage against the machine/, /^killing in the name$/, 'rhythm_drive', { gain: 7, mid: 6 }, 'killing', { guitar: 'Fender Telecaster', pedals: ['Whammy'] }],
  // https://en.wikipedia.org/wiki/Surfing_with_the_Alien_(song): "He plugged a wah-wah pedal and a Tubedriver into his
  // 100-watt Marshall".
  [/satriani/, /^surfing with the alien$/, 'lead', { gain: 8, dly_mix: 3 }, 'surfing', { amp: 'Marshall 100 W', pedals: ['wah-wah', 'Tubedriver'] }],
  // https://en.wikipedia.org/wiki/This_Charming_Man: Johnny Marr: "People thought the main guitar part was a Rickenbacker,
  // but it's really a '54 Tele." A Telecaster has single coils.
  [/the smiths/, /^this charming man$/, 'clean', { gain: 2.5, mod_mix: 3, rev_mix: 3 }, 'charming', { guitar: 'Fender Telecaster (1954)', pickup: 'sc' }],
  // https://en.wikipedia.org/wiki/Eruption_(instrumental): "played on the Frankenstrat, with an MXR Phase 90, an
  // Echoplex, a Univox echo unit and a 1968 Marshall 1959 Super Lead tube amp."
  [/van halen/, /^eruption$/, 'lead', { gain: 7.5, mid: 6, dly_mix: 3 }, 'eruption', { guitar: 'Frankenstrat', amp: 'Marshall 1959 Super Lead (1968)', pedals: ['MXR Phase 90', 'Echoplex', 'Univox echo unit'] }],
  // https://en.wikipedia.org/wiki/Purple_Haze: the solo "introduces the Octavia, coupled with a Fuzz Face distortion unit".
  [/hendrix/, /^purple haze$/, 'crunch', { gain: 6.5, mid: 6 }, 'haze', { pedals: ['Fuzz Face', 'Octavia'] }],
  // https://en.wikipedia.org/wiki/Little_Wing: "for the lead, Kramer later fed the guitar signal through a makeshift Leslie speaker".
  [/hendrix/, /^little wing$/, 'edge', { gain: 4.5, mid: 5.5, rev_mix: 2.5 }, 'wing', { amp: 'Leslie speaker' }],
  // https://en.wikipedia.org/wiki/(I_Can%27t_Get_No)_Satisfaction: the second recording had "the Maestro fuzzbox adding
  // sustain to the sound of the guitar riff".
  [/rolling stones/, /^(i cant get no )?satisfaction$/, 'rhythm_drive', {}, 'satisfaction', { pedals: ['Maestro fuzzbox'] }],
  // https://en.wikipedia.org/wiki/You_Really_Got_Me: Dave Davies slit the speaker cone of "little green", an Elpico
  // amplifier "linked to a Vox AC-30".
  [/the kinks/, /^you really got me$/, 'rhythm_drive', { gain: 7.5, mid: 6.5 }, 'kinks', { amp: 'Elpico "Little Green" and Vox AC30' }],
  // https://en.wikipedia.org/wiki/Sunshine_of_Your_Love: "a 1964 Gibson SG, known as 'the Fool'", and the band's "concert
  // setup of multiple Marshall amplifiers (each 100 watts)". The model's standard pickups are humbuckers.
  [/^cream$/, /^sunshine of your love$/, 'crunch', { gain: 6.5, mid: 6.5 }, 'sunshine', { guitar: 'Gibson SG (1964)', pickup: 'hb', amp: 'Marshall 100 W' }],
  // https://en.wikipedia.org/wiki/American_Idiot_(song): "Armstrong plays a 1956 Les Paul Junior on the song, switching to
  // a reissued 1959 flame-top Les Paul for the double-tracked guitar solo." A 1956 Junior has one P-90.
  [/green day/, /^american idiot$/, 'crunch', { gain: 6.5 }, 'idiot', { guitar: 'Gibson Les Paul Junior (1956)', pickup: 'p90' }],
  // https://en.wikipedia.org/wiki/With_or_Without_You: the Edge's "prototype of the Infinite Guitar", plugged "into a Mesa
  // Boogie guitar amplifier and then miked".
  [/^u2$/, /^with or without you$/, 'clean', { gain: 3, dly_mix: 6, rev_mix: 3 }, 'wowy', { guitar: 'Infinite Guitar (prototype)', amp: 'Mesa/Boogie' }],
  // https://en.wikipedia.org/wiki/Master_of_Puppets (the album): it "was recorded with the following equipment: ...
  // Hetfield used a Jackson King V played through a Mesa/Boogie Mark IIC+ amplifier modified as a pre-amp".
  [/metallica/, /^master of puppets$/, 'high_gain', { mid: 4 }, 'puppets', { guitar: 'Jackson King V', amp: 'Mesa/Boogie Mark IIC+' }],
  // https://en.wikipedia.org/wiki/Apache_(instrumental): Hank Marvin "developed a distinctive sound using [an Italian-built
  // tape echo unit] and the whammy bar of his Fender Stratocaster".
  [/the shadows/, /^apache$/, 'clean', { gain: 2.5, dly_mix: 4, rev_mix: 2 }, 'apache', { guitar: 'Fender Stratocaster', pickup: 'sc', pedals: ['tape echo unit'] }],
];

/** The note of a song entry, in the page's language. */
export const songNote = (rule: SongRule): string => tone().songs[rule[4]] ?? '';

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
  /** The pickup family, to compare with the pickups on a recording. */
  pickup: Pickup | 'active';
  offsets: Settings;
  note: string;
  pick: Record<Category, string>;
}

type GuitarId = keyof ToneText['guitars'];
/** Name, note and pickup advice are read when shown, in the page's language. */
const guitar = (id: GuitarId, pickup: Guitar['pickup'], offsets: Settings): Guitar => {
  const text = (): GuitarText => tone().guitars[id];
  return {
    pickup,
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
  hb: guitar('hb', 'hb', { gain: -0.6, bass: -0.3, treble: 0.3, presence: 0.3, clean_sens: -0.5, dist_sens: -0.5 }),
  hb_hot: guitar('hb_hot', 'hb', { gain: -1, bass: -0.4, treble: 0.3, presence: 0.3, clean_sens: -1, dist_sens: -1 }),
  sc: guitar('sc', 'sc', { gain: 0.9, bass: 0.3, mid: 0.3, compressor: 0.5, clean_sens: 0.8, dist_sens: 0.8, gate: 1 }),
  sc_hot: guitar('sc_hot', 'sc', { gain: 0.7, bass: 0.3, mid: 0.3, compressor: 0.5, clean_sens: 0.5, dist_sens: 0.5, gate: 1 }),
  sc_bright: guitar('sc_bright', 'sc', {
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
  p90: guitar('p90', 'p90', { gain: 0.2, mid: 0.2, treble: -0.2, compressor: 0.3, gate: 1 }),
  active: guitar('active', 'active', { gain: -1.2, bass: -0.3, compressor: -0.5, clean_sens: -1.2, dist_sens: -1.2 }),
};

/** The guitar a new user starts with. */
export const DEFAULT_GUITAR = 'hb';

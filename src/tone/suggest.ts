// Tone suggestion: from artist and genre to a tone type and knob values. No DOM, so it can be unit-tested.

import type { Song } from '../state.ts';
import { t } from '../i18n/index.ts';
import { ACOUSTIC, artistNote, ARTISTS, GENRES, isCategory, PRESET, songNote, SONGS, type Category, type Gear, type Guitar, type Settings } from './data.ts';
import { FX_TYPES, G, typeName } from './params.ts';

/** How sure a suggestion is (the ids are Dutch; conf.* in the catalogues has the words). */
export type Confidence = 'hoog' | 'redelijk' | 'laag';
const sure = (c: Confidence): string => t('suggest.sure', { level: t(`conf.${c}`) });

export interface Suggestion extends Song {
  category: Category | string;
  params: Settings;
  /** What the suggestion is based on and how sure it is, as a sentence for the card. */
  description: string;
  confidence: Confidence;
  fx: string;
  saved?: boolean;
  /** What was played on the recording, for a known song that has such facts. */
  gear?: Gear;
  /** Nothing pointed to the tone type (no artist rule, no known genre): crunch is a starting point, not a verdict. */
  fallback?: boolean;
  /** Effect types the user chose themselves, from a remembered tone (0 = leave the type on the Stage). */
  types?: Record<string, number>;
}

/** A title as the song entries see it: lower case, without accents and apostrophes, punctuation as a space, and
 *  without a remaster, live, radio edit or feat. part, in brackets or after a dash. */
const EXTRA = /remaster|live|feat|ft\b|featuring|radio|edit|version|mono|stereo|deluxe|bonus|anniversary/;
export function normTitle(title: string): string {
  let s = title.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/['\u2019]/g, '');
  s = s.replace(/\s*[([][^)\]]*[)\]]/g, (part) => (EXTRA.test(part) ? '' : part));
  s = s.replace(/\s+-\s+(.*)$/, (all, rest: string) => (EXTRA.test(rest) ? '' : all));
  s = s.replace(/\s+(?:feat|ft)\b.*$/, '');
  return words(s);
}

/** A genre string as words: lower case, "&" as "and", other punctuation as a space. */
const words = (s: string): string => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();

export interface GenreVerdict {
  category: Category | null;
  /** The genre names that counted for the winning tone type, in the order they were given. */
  basis: string[];
  confidence: Confidence;
}

/**
 * Tone type from genre names (comma separated: the song's genre first, then the artist's tags). Every known name
 * adds its weight to its tone type; inside one genre a longer name replaces the shorter ones it contains, and a name
 * counts once however often it is given. The highest total wins, the first one given on a tie.
 */
export function classify(genre: string): GenreVerdict {
  const totals = new Map<Category, { score: number; basis: string[] }>();
  const counted = new Set<string>();
  for (const part of genre.split(',')) {
    const padded = ' ' + words(part) + ' ';
    const hits = GENRES.filter(([name]) => padded.includes(' ' + name + ' '));
    for (const [name, category, weight] of hits) {
      if (counted.has(name) || hits.some(([longer]) => longer !== name && (' ' + longer + ' ').includes(' ' + name + ' '))) continue;
      counted.add(name);
      const t = totals.get(category) ?? { score: 0, basis: [] };
      t.score += weight;
      t.basis.push(name);
      totals.set(category, t);
    }
  }
  const ranked = [...totals.entries()].sort((a, b) => b[1].score - a[1].score); // stable: first given wins a tie
  if (!ranked.length) return { category: null, basis: [], confidence: 'laag' };
  const [category, top] = ranked[0];
  const next = ranked[1]?.[1].score ?? 0;
  return { category, basis: top.basis, confidence: top.score >= 2.5 && next <= top.score * 0.6 ? 'redelijk' : 'laag' };
}

/** A tone the user remembered for an artist with a guitar ("Onthoud voor artiest"). */
export interface SavedTone {
  category: string;
  params: Settings;
  /** Only the effect types the user chose themselves, per block. */
  types?: Record<string, number>;
}

/** A remembered tone as read from storage, kept only as far as it is valid: a known tone type (else crunch) and
 *  finite values from 0 to 10 for known knobs, and effect types offered for their block. Undefined when it is not a tone at all. */
export function cleanSaved(raw: unknown): SavedTone | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { category, params, types } = raw as { category?: unknown; params?: unknown; types?: unknown };
  if (!params || typeof params !== 'object') return undefined;
  const known = new Set([...Object.values(G).flatMap((g) => Object.keys(g.p)), 'tone']); // tone: the single knob of some amps
  const out: Settings = {};
  for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
    if (known.has(k) && typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(10, Math.max(0, v));
  }
  const chosen = Object.entries(types && typeof types === 'object' ? (types as Record<string, unknown>) : {})
    .filter((e): e is [string, number] => typeof e[1] === 'number' && Object.hasOwn(FX_TYPES, e[0]) && (e[1] === 0 || !!typeName(e[0], e[1])));
  return {
    category: typeof category === 'string' && Object.hasOwn(PRESET, category) ? category : 'crunch',
    params: out,
    ...(chosen.length ? { types: Object.fromEntries(chosen) } : {}),
  };
}

/** Key of a remembered tone: artist (lower case) and guitar. */
export const savedKey = (artist: string, guitar: string): string => artist.toLowerCase() + '|' + guitar;

/** Genre names from the search and the artist's tags as one list, each name once ("Rock" and "rock" are the same). */
export function genreList(...lists: string[]): string {
  const names = new Map<string, string>();
  for (const name of lists.join(',').split(',').map((x) => x.trim())) {
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  return [...names.values()].join(', ');
}

/** Key of the tone type the user chose for one song. */
export const songKey = (c: Song): string => c.artist.toLowerCase() + '|' + c.song.toLowerCase();

/**
 * The suggestion for a song. In order: the tone the user remembered for the artist with this guitar (`saved`), the
 * tone type they sent for this song before (`own`), a known song (SONGS), a title that says acoustic or
 * unplugged, the artist exceptions, and then the genre names. Recordings from before 1980 get a little less gain and more mids, unless an
 * artist exception already set the sound.
 */
export function suggest(c: Song, saved?: SavedTone, own?: string): Suggestion {
  const artist = c.artist.toLowerCase();
  const art = ARTISTS.find(([pattern]) => pattern.test(artist));
  if (saved) {
    return {
      ...c,
      category: saved.category,
      params: saved.params,
      ...(saved.types ? { types: saved.types } : {}),
      description: t('suggest.saved'),
      confidence: 'hoog',
      fx: '',
      saved: true,
    };
  }
  if (own && isCategory(own)) {
    return {
      ...c,
      category: own,
      params: { ...PRESET[own], ...(art && art[1] === own ? art[2] : {}) },
      description: t('suggest.own') + ' ' + sure('hoog'),
      confidence: 'hoog',
      fx: '',
    };
  }
  const title = normTitle(c.song);
  const song = SONGS.find(([pattern, name]) => pattern.test(artist) && name.test(title));
  if (song) {
    return {
      ...c,
      category: song[2],
      params: { ...PRESET[song[2]], ...song[3] },
      description: t('suggest.song', { note: songNote(song) }) + ' ' + sure('hoog'),
      confidence: 'hoog',
      fx: '',
      ...(song[5] ? { gear: song[5] } : {}),
    };
  }
  if (ACOUSTIC.test(c.song)) {
    return {
      ...c,
      category: 'clean',
      params: { ...PRESET.clean },
      description: t('suggest.acoustic') + ' ' + sure('redelijk'),
      confidence: 'redelijk',
      fx: '',
    };
  }
  if (art) {
    return {
      ...c,
      category: art[1],
      params: { ...PRESET[art[1]], ...art[2] },
      description: t('suggest.artist', { note: artistNote(art), genre: c.genre || t('common.unknown') }) + ' ' + sure('hoog'),
      confidence: 'hoog',
      fx: '',
    };
  }
  const verdict = classify(c.genre);
  const category = verdict.category ?? 'crunch';
  const params = { ...PRESET[category] };
  const old = typeof c.year === 'number' && c.year > 1900 && c.year < 1980 && category !== 'clean';
  if (old) {
    params.gain -= 0.5;
    params.mid += 0.5;
  }
  return {
    ...c,
    category,
    params,
    description:
      (verdict.category
        ? t('suggest.genre', { genres: verdict.basis.join(', ') })
        : t('suggest.noGenre', { genre: c.genre || t('common.unknown') })) +
      (old ? ' ' + t('suggest.old') : '') +
      ' ' + sure(verdict.confidence) + ' ' + t('suggest.start'),
    confidence: verdict.confidence,
    fx: '',
    ...(verdict.category ? {} : { fallback: true }),
  };
}

/** The gear of a recording as a line for the card ("Guitar: …. Amp: …. Pedals: …."); empty without gear facts. */
export function recordingGear(gear?: Gear): string {
  if (!gear) return '';
  const guitar = [gear.guitar, gear.pickup && t(`pickup.${gear.pickup}`)].filter(Boolean).join(', ');
  const parts: [string, string | undefined][] = [
    [t('rec.guitar'), guitar],
    [t('rec.amp'), gear.amp],
    [t('rec.pedals'), gear.pedals?.join(', ')],
  ];
  return parts.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}.`).join(' ');
}

/** One sentence when the recording's pickups are another type than the chosen guitar's; empty otherwise. */
export function pickupNote(gear: Gear | undefined, guitar: Guitar): string {
  if (!gear?.pickup || gear.pickup === guitar.pickup) return '';
  return t('rec.differs', { recorded: t(`pickup.${gear.pickup}`), mine: t(`pickup.${guitar.pickup}`) });
}

/**
 * Values for every knob in `G`: the source value (or the knob's default), plus the guitar's offset, kept within 0-10.
 */
export function knobValues(src: Settings | null, offsets: Settings): Settings {
  const out: Settings = {};
  for (const g in G) {
    for (const k in G[g].p) {
      const v = Number(src?.[k] ?? G[g].p[k][2]);
      // a value that is not a number (from storage) falls back to the knob's default
      out[k] = Math.min(10, Math.max(0, (Number.isFinite(v) ? v : G[g].p[k][2]) + (Number(offsets[k]) || 0)));
    }
  }
  return out;
}

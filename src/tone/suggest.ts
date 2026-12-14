// Tone suggestion: from artist and genre to a tone type and knob values. No DOM, so it can be unit-tested.

import type { Song } from '../state.ts';
import { ARTISTS, PRESET, RULES, type Category, type Settings } from './data.ts';
import { G } from './params.ts';

export interface Suggestion extends Song {
  category: Category | string;
  params: Settings;
  description: string;
  fx: string;
  saved?: boolean;
}

/** A tone the user remembered for an artist with a guitar ("Onthoud voor artiest"). */
export interface SavedTone {
  category: string;
  params: Settings;
}

/** A remembered tone as read from storage, kept only as far as it is valid: a known tone type (else crunch) and
 *  finite values from 0 to 10 for known knobs. Undefined when it is not a tone at all. */
export function cleanSaved(raw: unknown): SavedTone | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { category, params } = raw as { category?: unknown; params?: unknown };
  if (!params || typeof params !== 'object') return undefined;
  const known = new Set(Object.values(G).flatMap((g) => Object.keys(g.p)));
  const out: Settings = {};
  for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
    if (known.has(k) && typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(10, Math.max(0, v));
  }
  return { category: typeof category === 'string' && Object.hasOwn(PRESET, category) ? category : 'crunch', params: out };
}

/** Key of a remembered tone: artist (lower case) and guitar. */
export const savedKey = (artist: string, guitar: string): string => artist.toLowerCase() + '|' + guitar;

export function suggest(c: Song, saved?: SavedTone): Suggestion {
  if (saved) {
    return {
      ...c,
      category: saved.category,
      params: saved.params,
      description: 'Je opgeslagen instelling voor deze artiest met deze gitaar.',
      fx: '',
      saved: true,
    };
  }
  const genre = c.genre.toLowerCase();
  const artist = c.artist.toLowerCase();
  const art = ARTISTS.find(([pattern]) => pattern.test(artist));
  const category: Category = art ? art[1] : (RULES.find(([pattern]) => pattern.test(genre))?.[1] ?? 'crunch');
  return {
    ...c,
    category,
    params: { ...PRESET[category], ...(art ? art[2] : {}) },
    description: art
      ? `Artiest-voorstel (${art[3]}). Genre: ${c.genre}.`
      : `Voorstel op basis van genre: ${c.genre || 'onbekend'}. Dit is een startpunt, pas het aan op je gehoor.`,
    fx: '',
  };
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

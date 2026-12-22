// Setlists: songs in the order they are played, each with one of the saved tones or none. No DOM and no storage, so it
// can be unit-tested; src/ui/saved.ts keeps the list.

import type { DeviceId } from '../devices/device.ts';
import type { Song } from '../state.ts';
import { cleanText, findTone, MAX_NAME, newId, sameFor, type LibraryTone } from './library.ts';

export interface SetSong {
  artist: string;
  /** Empty for "every song by the artist": an artist tone put in a setlist. */
  song: string;
  /** Genre names and year, for the suggestion when there is no saved tone. */
  genre?: string;
  year?: number;
  /** Id of the saved tone. It stays when that tone is deleted, so an undo brings it back. */
  tone?: string;
}

export interface Setlist {
  id: string;
  name: string;
  songs: SetSong[];
}

/** A song of stored or imported data, or undefined when it says too little. Its tone is still to be read. */
export function cleanSong(raw: unknown): SetSong | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const artist = cleanText(r.artist);
  if (!artist) return undefined;
  const genre = cleanText(r.genre);
  return {
    artist,
    song: cleanText(r.song),
    ...(genre ? { genre } : {}),
    ...(typeof r.year === 'number' && Number.isFinite(r.year) ? { year: r.year } : {}),
  };
}

/** The stored setlists, kept only as far as they are valid. */
export function cleanSetlists(raw: unknown): Setlist[] {
  const out: Setlist[] = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    const r = x as Record<string, unknown> | null;
    const name = cleanText(r?.name, MAX_NAME);
    if (!r || typeof r.id !== 'string' || !r.id || !name || !Array.isArray(r.songs) || out.some((o) => o.id === r.id)) continue;
    const songs = r.songs.flatMap((s): SetSong[] => {
      const song = cleanSong(s);
      const tone = (s as Record<string, unknown> | null)?.tone;
      return song ? [{ ...song, ...(typeof tone === 'string' && tone ? { tone } : {}) }] : [];
    });
    out.push({ id: r.id, name, songs });
  }
  return out;
}

export const newSetlist = (name: string, songs: SetSong[] = []): Setlist => ({ id: newId(), name, songs });

/** A saved tone as a song of a setlist. */
export const songOfTone = (x: LibraryTone): SetSong => ({
  artist: x.artist, song: x.song, tone: x.id,
  ...(x.genre ? { genre: x.genre } : {}),
  ...(x.year === undefined ? {} : { year: x.year }),
});

/** The song as the tone card takes it. */
export const cardSong = (x: SetSong): Song => ({
  song: x.song || x.artist, artist: x.artist, genre: x.genre ?? '',
  ...(x.year === undefined ? {} : { year: x.year }),
  ...(x.song ? {} : { typed: true }),
});

/** The saved tone a song of a setlist plays with: its own (on another device the one for the same song and guitar
 *  there, when there is one), else (it was deleted, or there never was one) the one the
 *  song gets everywhere else. Undefined: the suggestion. */
export const toneOf = (x: SetSong, tones: LibraryTone[], guitar: string, device: DeviceId): LibraryTone | undefined => {
  const own = tones.find((y) => y.id === x.tone);
  if (!own) return findTone(tones, cardSong(x), guitar, device);
  return own.device && own.device !== device ? (tones.find((y) => sameFor(y, { ...own, device })) ?? own) : own;
};

/** The list with the item at `from` moved to `to`; the same list when that is no move. */
export function moved<T>(list: T[], from: number, to: number): T[] {
  if (from === to || !(from in list) || !(to in list)) return list;
  const out = [...list];
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

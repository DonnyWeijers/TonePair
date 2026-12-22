// The player's saved tones ("My tones"): what a tone belongs to, which one a song gets, and the changes to the list.
// A tone belongs to a guitar and a device, and is for one song or for every song by an artist. No DOM and no storage,
// so it can be unit-tested; src/ui/saved.ts keeps the list.

import type { DeviceId } from '../devices/device.ts';
import type { Song } from '../state.ts';
import { cleanSaved, normTitle, type SavedTone } from './suggest.ts';

export type Scope = 'song' | 'artist';
export const DEVICE_IDS: readonly DeviceId[] = ['kemper', 'fx100', 'helix', 'midi', 'manual'];

/** What a tone is for. */
export interface ToneFor {
  scope: Scope;
  artist: string;
  /** Empty for an artist tone. */
  song: string;
  /** Id of a pickup type or of one of the player's own guitars (guitars.ts). */
  guitar: string;
  /** Empty for a tone of an earlier version, which did not store it: it fits every device until it is saved again. */
  device: DeviceId | '';
}

export interface LibraryTone extends SavedTone, ToneFor {
  id: string;
  /** The player's own name for it; empty shows the song, or "every song". */
  name: string;
  /** When it was last changed (ms), 0 when that is not known. */
  at: number;
  /** Genre names and year of the recording, so its suggestion can be shown without looking it up again. */
  genre?: string;
  year?: number;
}

const MAX_TEXT = 200;
export const MAX_NAME = 60;
export const cleanText = (v: unknown, max = MAX_TEXT): string => (typeof v === 'string' ? v.trim().slice(0, max).trim() : '');

let made = 0;
/** An id no other tone has, also not one made on another device. */
export const newId = (): string => 't' + Date.now().toString(36) + (made++).toString(36) + Math.random().toString(36).slice(2, 8);

/** The stored list, kept only as far as it is valid. */
export function cleanTones(raw: unknown): LibraryTone[] {
  const out: LibraryTone[] = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    const saved = cleanSaved(x);
    if (!saved) continue;
    const r = x as Record<string, unknown>;
    const artist = cleanText(r.artist);
    const song = cleanText(r.song);
    const scope: Scope = r.scope === 'song' ? 'song' : 'artist';
    if (typeof r.id !== 'string' || !r.id || out.some((o) => o.id === r.id) || typeof r.guitar !== 'string' || !artist || (scope === 'song' && !song)) continue;
    const genre = cleanText(r.genre);
    out.push({
      id: r.id,
      name: cleanText(r.name, MAX_NAME),
      scope,
      artist,
      song: scope === 'song' ? song : '',
      guitar: r.guitar,
      device: DEVICE_IDS.find((d) => d === r.device) ?? '',
      ...saved,
      at: typeof r.at === 'number' && Number.isFinite(r.at) && r.at > 0 ? r.at : 0,
      ...(genre ? { genre } : {}),
      ...(typeof r.year === 'number' && Number.isFinite(r.year) ? { year: r.year } : {}),
    });
  }
  return out;
}

/** A name in capitals as artists write it, for a key that only has it in lower case. */
const capitals = (s: string): string => s.replace(/(^|[\s/-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

/**
 * The tones of earlier versions: one per artist and guitar, under "artist|guitar", without a device. The key has the
 * artist in lower case: `names` are artists the page knows, to write them as they should be. A key without a guitar is
 * from before tones belonged to one; no version since then has used it, and it stays where it is.
 */
export function fromArtists(raw: unknown, names: string[] = []): LibraryTone[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  return Object.entries(raw as Record<string, unknown>).flatMap(([key, value]) => {
    const saved = cleanSaved(value);
    const cut = key.lastIndexOf('|');
    const artist = cleanText(key.slice(0, Math.max(0, cut)));
    const guitar = key.slice(cut + 1);
    if (!saved || !artist || !guitar) return [];
    const known = names.find((n) => n.toLowerCase() === artist) ?? capitals(artist);
    return [{ id: newId(), name: '', scope: 'artist', artist: known, song: '', guitar, device: '', ...saved, at: 0 } satisfies LibraryTone];
  });
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Whether two tones are for the same songs, guitar and device. */
export const sameFor = (a: ToneFor, b: ToneFor): boolean =>
  a.scope === b.scope && a.guitar === b.guitar && a.device === b.device && same(a.artist, b.artist) && (a.scope === 'artist' || same(a.song, b.song));

/**
 * The saved tone a song gets: the one for this song with this guitar and device, then the artist's. For both, one without
 * a device (from an earlier version) comes after one for this device. With copies, the first in the list counts:
 * a copy is always added after its original, so making one changes nothing for the song.
 */
export function findTone(tones: LibraryTone[], song: Song, guitar: string, device: DeviceId): LibraryTone | undefined {
  const mine = tones.filter((x) => x.guitar === guitar && same(x.artist, song.artist));
  const first = (list: LibraryTone[]) => list.find((x) => x.device === device) ?? list.find((x) => !x.device);
  return (song.typed ? undefined : first(mine.filter((x) => x.scope === 'song' && same(x.song, song.song)))) ?? first(mine.filter((x) => x.scope === 'artist'));
}

/**
 * The saved tone meant by a name typed or said to a shortcut: its own name, the song, or the song with its artist; for an
 * artist's tone the artist. The whole name goes before a part of it, and the chosen guitar before another one. Undefined
 * when nothing fits; 'several' when the name fits more than one song. Only tones for this device, or for none.
 */
export function toneByName(tones: LibraryTone[], name: string, guitar: string, device: DeviceId): LibraryTone | 'several' | undefined {
  const plain = (s: string): string => normTitle(s) || s.trim().toLowerCase(); // a title in another script has no plain form
  const want = plain(name);
  if (!want) return undefined;
  const names = (x: LibraryTone): string[] => {
    const [song, artist] = [plain(x.song), plain(x.artist)];
    return [plain(x.name), ...(x.scope === 'song' ? [song, `${artist} ${song}`, `${song} ${artist}`] : [artist])].filter(Boolean);
  };
  /** "The song by the artist". */
  const said = (x: LibraryTone): boolean =>
    x.scope === 'song' && want.endsWith(' ' + plain(x.artist)) && want.slice(0, -plain(x.artist).length - 1).replace(/ (by|van)$/, '') === plain(x.song);
  const pick = (list: LibraryTone[]): LibraryTone | 'several' | undefined => {
    if (new Set(list.map((x) => [x.scope, plain(x.artist), plain(x.song)].join('|'))).size > 1) return 'several';
    return list.find((x) => x.guitar === guitar && x.device) ?? list.find((x) => x.guitar === guitar) ?? list[0];
  };
  const mine = tones.filter((x) => !x.device || x.device === device);
  return pick(mine.filter((x) => names(x).includes(want) || said(x))) ?? pick(mine.filter((x) => names(x).some((n) => ` ${n} `.includes(` ${want} `))));
}

/** The tone that saving for `to` replaces: the one on the card when it is for the same, else the first for the same,
 *  or the one of an earlier version without a device. */
export function replacedBy(tones: LibraryTone[], to: ToneFor, shown?: string): LibraryTone | undefined {
  const fits = tones.filter((x) => sameFor(x, to));
  return fits.find((x) => x.id === shown) ?? fits[0] ?? tones.find((x) => sameFor(x, { ...to, device: '' }));
}

/** Puts a tone in the place of the one it replaces, which it takes the id of, or at the end. */
export function putTone(tones: LibraryTone[], tone: LibraryTone, replaced?: LibraryTone): [LibraryTone[], LibraryTone] {
  if (!replaced || !tones.some((x) => x.id === replaced.id)) return [[...tones, tone], tone];
  const next = { ...tone, id: replaced.id };
  return [tones.map((x) => (x.id === replaced.id ? next : x)), next];
}

/** A copy right after the original. */
export function duplicate(tones: LibraryTone[], id: string, name: string, now = Date.now()): LibraryTone[] {
  return tones.flatMap((x) => (x.id === id ? [x, { ...x, id: newId(), name: cleanText(name, MAX_NAME), at: now }] : [x]));
}

/** Whether two tones sound the same: tone type, values and chosen effect types. */
export function sameSound(a: SavedTone, b: SavedTone): boolean {
  const equal = (x: Record<string, number> = {}, y: Record<string, number> = {}): boolean =>
    [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => Object.hasOwn(x, k) && Object.hasOwn(y, k) && Math.abs(x[k] - y[k]) < 0.01);
  return a.category === b.category && equal(a.params, b.params) && equal(a.types, b.types);
}

/** The tones per artist, artists in alphabetical order; songs by title, then the tones for every song. `find` keeps
 *  only what has that text in the artist, the song or the name. */
export function byArtist(tones: LibraryTone[], find = ''): [artist: string, tones: LibraryTone[]][] {
  const want = find.trim().toLowerCase();
  const groups = new Map<string, LibraryTone[]>();
  for (const x of tones) {
    if (want && ![x.artist, x.song, x.name].some((s) => s.toLowerCase().includes(want))) continue;
    const key = x.artist.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), x]);
  }
  return [...groups.values()]
    .map((g): [string, LibraryTone[]] => [g[0].artist, g.sort((a, b) => (a.scope === b.scope ? a.song.localeCompare(b.song) : a.scope === 'song' ? -1 : 1))])
    .sort(([a], [b]) => a.localeCompare(b));
}

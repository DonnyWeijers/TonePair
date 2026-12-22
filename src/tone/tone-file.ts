// The file saved tones and setlists are exported to and imported from (docs/tone-file.md). Everything in it is readable text with
// values from 0 to 10; nothing in it is a device address. An import is planned first, so the page can show what will
// happen, and changes nothing until applyImport(). No DOM, so it can be unit-tested.

import { DEFAULT_GUITAR, GTR, isCategory, type Settings } from './data.ts';
import { addGuitar, type OwnGuitar } from './guitars.ts';
import { cleanText, DEVICE_IDS, MAX_NAME, newId, sameFor, sameSound, type LibraryTone } from './library.ts';
import { FX_TYPES, typeName } from './params.ts';
import { cleanSong, newSetlist, type Setlist, type SetSong } from './setlist.ts';
import { KNOB_KEYS } from './suggest.ts';

export const FORMAT = 'guitar-tones';
export const VERSION = 1;

/** A file larger than this is not one of ours. */
export const MAX_SIZE = 5_000_000;

const iso = (at: number): string | undefined => (at ? new Date(at).toISOString() : undefined);

/** The guitar as another device can understand it: its pickup type, and the player's name and output for their own. */
function guitarOut(id: string, own: OwnGuitar[]): Record<string, unknown> {
  const mine = own.find((g) => g.id === id);
  if (mine) return { type: mine.base, name: mine.name, ...(mine.trim ? { output: mine.trim } : {}) };
  return { type: Object.hasOwn(GTR, id) ? id : DEFAULT_GUITAR };
}

/** `sets`: the setlists to write with them. A song whose tone is not one of `tones` is written without it. */
export function exportTones(tones: LibraryTone[], own: OwnGuitar[], sets: Setlist[] = [], now = Date.now()): string {
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    made: iso(now),
    tones: tones.map((x) => ({
      id: x.id,
      ...(x.name ? { name: x.name } : {}),
      for: x.scope,
      artist: x.artist,
      ...(x.scope === 'song' ? { song: x.song } : {}),
      guitar: guitarOut(x.guitar, own),
      ...(x.device ? { device: x.device } : {}),
      type: x.category,
      values: x.params,
      // by name; null is the player's choice to leave the effect as it is on the device
      ...(x.types ? { effects: Object.fromEntries(Object.entries(x.types).map(([g, id]) => [g, typeName(g, id) ?? null])) } : {}),
      ...(x.at ? { changed: iso(x.at) } : {}),
    })),
    setlists: sets.map((x) => ({
      name: x.name,
      songs: x.songs.map(({ artist, song, genre, year, tone }) => ({
        artist,
        ...(song ? { song } : {}),
        ...(genre ? { genre } : {}),
        ...(year === undefined ? {} : { year }),
        ...(tone && tones.some((y) => y.id === tone) ? { tone } : {}),
      })),
    })),
  }, null, 1) + '\n';
}

/** Why a file cannot be read, and why one of its tones is left out. */
export type FileError = 'unreadable' | 'format' | 'newer';
export type LeftOut = 'values' | 'unknown' | 'incomplete';

export interface ImportPlan {
  /** When the file was made (ms), 0 when it does not say. */
  made: number;
  fresh: LibraryTone[];
  /** Already here with other values: `mine` is the one here. */
  exists: { mine: LibraryTone; file: LibraryTone }[];
  /** Already here, exactly the same. */
  same: number;
  /** The ids here of those. */
  sameIds: string[];
  out: { name: string; why: LeftOut }[];
  /** Setlists to add. A song refers to a tone as the file has it, by the id in `fresh` or `exists`, or to one that
   *  is already here. */
  sets: Setlist[];
  /** Setlists already here: the same name, songs and tones. */
  sameSets: number;
  /** The player's guitars once the import is done: those the file names are added. */
  own: OwnGuitar[];
}

export type Keep = 'mine' | 'file' | 'both';

const object = (v: unknown): Record<string, unknown> | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
const time = (v: unknown): number => {
  const at = typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isFinite(at) && at > 0 ? at : 0;
};

/** One tone of the file, with its guitar still to be found, or why it is left out. */
function readTone(raw: unknown): { id: string; tone: LibraryTone; guitar: { base: string; name: string; trim: number } } | LeftOut {
  const r = object(raw);
  const values = object(r?.values);
  const guitar = object(r?.guitar);
  if (!r || !values || !guitar || (r.for !== 'song' && r.for !== 'artist')) return 'incomplete';
  const artist = cleanText(r.artist);
  const song = r.for === 'song' ? cleanText(r.song) : '';
  if (!artist || (r.for === 'song' && !song) || !Object.keys(values).length) return 'incomplete';
  if (typeof r.type !== 'string' || !isCategory(r.type) || typeof guitar.type !== 'string' || !Object.hasOwn(GTR, guitar.type)) return 'unknown';
  const device = r.device === undefined ? '' : DEVICE_IDS.find((d) => d === r.device);
  if (device === undefined) return 'unknown';
  const params: Settings = {};
  for (const [k, v] of Object.entries(values)) {
    if (!KNOB_KEYS.has(k)) return 'unknown';
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 10) return 'values';
    params[k] = v;
  }
  const types: Record<string, number> = {};
  for (const [g, v] of Object.entries(object(r.effects) ?? {})) {
    const id = v === null ? 0 : Object.hasOwn(FX_TYPES, g) ? FX_TYPES[g].find(([, name]) => name === v)?.[0] : undefined;
    if (id === undefined || !Object.hasOwn(FX_TYPES, g)) return 'unknown';
    types[g] = id;
  }
  return {
    id: cleanText(r.id),
    tone: {
      id: newId(), name: cleanText(r.name, MAX_NAME), scope: r.for, artist, song, guitar: '', device, category: r.type, params,
      ...(Object.keys(types).length ? { types } : {}), at: time(r.changed),
    },
    guitar: { base: guitar.type, name: cleanText(guitar.name, 40), trim: guitar.output === 1 || guitar.output === -1 ? guitar.output : 0 },
  };
}

/** What importing `text` would do to these tones, guitars and setlists. */
export function planImport(text: string, tones: LibraryTone[], guitars: OwnGuitar[], sets: Setlist[] = []): ImportPlan | FileError {
  let file: Record<string, unknown> | undefined;
  try {
    file = object(JSON.parse(text.replace(/^\uFEFF/, '')));
  } catch {
    return 'unreadable';
  }
  if (!file || file.format !== FORMAT || typeof file.version !== 'number') return 'format';
  if (file.version > VERSION) return 'newer';
  if (file.version !== VERSION || !Array.isArray(file.tones)) return 'format';
  const plan: ImportPlan = { made: time(file.made), fresh: [], exists: [], same: 0, sameIds: [], out: [], sets: [], sameSets: 0, own: guitars };
  const found: LibraryTone[] = [];
  /** Id in the file to id here. */
  const ids = new Map<string, string>();
  for (const raw of file.tones) {
    const read = readTone(raw);
    if (typeof read === 'string') {
      const r = object(raw);
      plan.out.push({ name: cleanText(r?.name, MAX_NAME) || cleanText(r?.song) || cleanText(r?.artist), why: read });
      continue;
    }
    const { id, tone, guitar: g } = read;
    if (id) ids.set(id, tone.id);
    if (!g.name) tone.guitar = g.base;
    else {
      // the same name and pickup type is the same guitar; its output stays as the player set it here
      let mine = plan.own.find((o) => o.base === g.base && o.name.toLowerCase() === g.name.toLowerCase());
      if (!mine) {
        plan.own = addGuitar(plan.own, g.base);
        mine = Object.assign(plan.own[plan.own.length - 1], { name: g.name, trim: g.trim });
      }
      tone.guitar = mine.id;
    }
    found.push(tone);
  }
  // copies are for the same too: those that are exactly the same go first, and each one here is matched once
  const matched = new Set<string>();
  const match = (tone: LibraryTone, equal: boolean): LibraryTone | undefined => {
    const mine = tones.find((x) => !matched.has(x.id) && sameFor(x, tone) && (!equal || (sameSound(x, tone) && x.name === tone.name)));
    if (mine) matched.add(mine.id);
    return mine;
  };
  const here = new Map<string, string>();
  const rest = found.filter((tone) => {
    const mine = match(tone, true);
    if (mine) here.set(tone.id, mine.id);
    return !mine;
  });
  plan.same = found.length - rest.length;
  plan.sameIds = [...here.values()];
  for (const file of rest) {
    const mine = match(file, false);
    if (mine) plan.exists.push({ mine, file });
    else plan.fresh.push(file);
  }
  const mineOf = new Map(plan.exists.map(({ mine, file }) => [file.id, mine.id]));
  // a tone that was deleted here is not in the file either
  const known = sets.map((x) => ({ ...x, songs: x.songs.map((s) => (tones.some((y) => y.id === s.tone) ? s : { ...s, tone: undefined })) }));
  for (const raw of Array.isArray(file.setlists) ? file.setlists : []) {
    const r = object(raw);
    const name = cleanText(r?.name, MAX_NAME);
    if (!name || !Array.isArray(r?.songs)) continue;
    const songs = r.songs.flatMap((s): SetSong[] => {
      const song = cleanSong(s);
      const tone = ids.get(cleanText(object(s)?.tone));
      return song ? [{ ...song, ...(tone ? { tone: here.get(tone) ?? tone } : {}) }] : [];
    });
    if (known.some((x) => sameList(x, { id: '', name, songs: withTones(songs, mineOf) }))) plan.sameSets++;
    else plan.sets.push(newSetlist(name, songs));
  }
  return plan;
}

/** The songs with their tone ids replaced where `ids` has another. */
const withTones = (songs: SetSong[], ids: Map<string, string>): SetSong[] =>
  songs.map((s) => (s.tone && ids.has(s.tone) ? { ...s, tone: ids.get(s.tone) } : s));

const sameList = (a: Setlist, b: Setlist): boolean =>
  a.name.toLowerCase() === b.name.toLowerCase() && a.songs.length === b.songs.length &&
  a.songs.every((s, i) => s.artist === b.songs[i].artist && s.song === b.songs[i].song && s.tone === b.songs[i].tone);

/** The setlists after the import, for the same choice as applyImport(): with "both", a song keeps the file's tone. */
export function applySetlists(plan: ImportPlan, sets: Setlist[], keep: Keep, copyName: (name: string) => string): Setlist[] {
  const mineOf = new Map(keep === 'both' ? [] : plan.exists.map(({ mine, file }) => [file.id, mine.id]));
  const out = [...sets];
  for (const x of plan.sets) {
    const taken = out.some((y) => y.name.toLowerCase() === x.name.toLowerCase());
    out.push({ ...x, name: taken ? cleanText(copyName(x.name), MAX_NAME) : x.name, songs: withTones(x.songs, mineOf) });
  }
  return out;
}

/** The list after the import; `copyName` names a second tone for the same song. */
export function applyImport(plan: ImportPlan, tones: LibraryTone[], keep: Keep, copyName: (tone: LibraryTone) => string): LibraryTone[] {
  let out = [...tones];
  for (const { mine, file } of plan.exists) {
    // the tone keeps its id, and what the file does not have (the genre of the song)
    if (keep === 'file') out = out.map((x) => (x.id === mine.id ? { ...x, name: file.name, category: file.category, params: file.params, types: file.types, at: file.at } : x));
    if (keep === 'both') out = out.flatMap((x) => (x.id === mine.id ? [x, { ...file, name: file.name && file.name !== mine.name ? file.name : cleanText(copyName(file), MAX_NAME) }] : [x]));
  }
  return [...out, ...plan.fresh];
}

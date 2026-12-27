// Keeps the saved tones, setlists and own guitars of several devices the same through a small store they share (iCloud's
// key-value store in the app, src/native/cloud.ts). No DOM and no storage, so it can be unit-tested. docs/native-app.md, section 3.
//
// One entry per tone, setlist and guitar, with the time of its last change: the later change is used. What is removed leaves
// a mark in `gone`. An entry that is only missing says nothing and never removes a tone: the store can be empty because it
// is still loading, or because somebody signed out.

import { DEFAULT_GUITAR, GTR } from './data.ts';
import { cleanGuitars, type OwnGuitar } from './guitars.ts';
import { cleanTones, newId, sameFor, type LibraryTone } from './library.ts';
import { cleanSetlists, type Setlist } from './setlist.ts';

export interface Lists { tones: LibraryTone[]; sets: Setlist[]; guitars: OwnGuitar[] }
/** The shared store: a JSON text per key. */
export type Shared = Record<string, string>;
type Kind = 'tone' | 'set' | 'guitar';

/** What this device knows of its own lists. Keys are those of the shared store: "tone.<shared id>". */
export interface Known {
  /** Per entry its last change (ms) and a checksum of how it looked then. */
  items: Record<string, { at: number; sum: number }>;
  /** What was removed, and when. */
  gone: Record<string, number>;
  /** "tone.<id here>" to the shared id, where they differ: guitars are numbered per device, and a tone that was already on two
   *  devices has two ids. The ids on a device never change, because its settings refer to them. */
  ids: Record<string, string>;
}
export const nothingKnown = (): Known => ({ items: {}, gone: {}, ids: {} });

const GONE = 'gone';
/** Marks to remember. A device that was away longer can bring a removed tone back, never lose one. */
const MAX_GONE = 1000;
/** iCloud takes 1024 keys and 1 MB of values. */
const MAX_KEYS = 1000;
const MAX_BYTES = 950_000;

const object = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const parse = (text: string | undefined): Record<string, unknown> => {
  try {
    return object(JSON.parse(text ?? ''));
  } catch {
    return {};
  }
};

/** The stored state, kept only as far as it is valid. */
export function cleanKnown(raw: unknown): Known {
  const { items, gone, ids } = object(raw);
  return {
    items: Object.fromEntries(Object.entries(object(items)).filter((e): e is [string, Known['items'][string]] => isTime(object(e[1]).at) && isTime(object(e[1]).sum))),
    gone: Object.fromEntries(Object.entries(object(gone)).filter((e): e is [string, number] => isTime(e[1]))),
    ids: Object.fromEntries(Object.entries(object(ids)).filter((e): e is [string, string] => typeof e[1] === 'string' && !!e[1])),
  };
}

/** A 53-bit checksum (cyrb53). */
function checksum(text: string): number {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const n = text.charCodeAt(i);
    a = Math.imul(a ^ n, 2654435761);
    b = Math.imul(b ^ n, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

const sorted = (x: Record<string, number>): Record<string, number> => Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)));
const shared = (known: Known, kind: Kind, id: string): string => known.ids[`${kind}.${id}`] ?? id;

/** The entries of these lists as the shared store has them, always written the same way, so two texts can be compared. */
function entries({ tones, sets, guitars }: Lists, known: Known): Map<string, string> {
  const guitarOf = (id: string): string => (guitars.some((g) => g.id === id) ? shared(known, 'guitar', id) : Object.hasOwn(GTR, id) ? id : DEFAULT_GUITAR);
  return new Map([
    ...guitars.map(({ id, name, base, trim }): [string, string] => ['guitar.' + shared(known, 'guitar', id), JSON.stringify({ name, base, trim })]),
    ...tones.map((x): [string, string] => ['tone.' + shared(known, 'tone', x.id), JSON.stringify({
      name: x.name, scope: x.scope, artist: x.artist, song: x.song, guitar: guitarOf(x.guitar), device: x.device, category: x.category,
      params: sorted(x.params), types: x.types && sorted(x.types), at: x.at, genre: x.genre, year: x.year,
    })]),
    ...sets.map((x): [string, string] => ['set.' + shared(known, 'set', x.id), JSON.stringify({
      name: x.name,
      songs: x.songs.map((s) => ({ artist: s.artist, song: s.song, genre: s.genre, year: s.year, tone: s.tone && shared(known, 'tone', s.tone) })),
    })]),
  ]);
}

/** A guitar made here gets a shared id of its own: "g1" on another device is another guitar. */
function withGuitarIds(guitars: OwnGuitar[], known: Known): Known {
  const fresh = guitars.filter((g) => !known.ids['guitar.' + g.id]);
  return fresh.length ? { ...known, ids: { ...known.ids, ...Object.fromEntries(fresh.map((g) => ['guitar.' + g.id, newId()])) } } : known;
}

/** The number of a removed guitar is used again for the next one, which is another guitar. */
const withoutGuitars = ({ ids, gone }: Known): Known['ids'] =>
  Object.fromEntries(Object.entries(ids).filter(([key, id]) => !key.startsWith('guitar.') || !('guitar.' + id in gone)));

/**
 * Compares the lists with what was known of them, and notes what changed.
 * - `live`: after something the player did. What is missing was removed.
 * - `start`: the app starts. A list can be older than the notes (it was not stored), so nothing counts as removed, and what
 *   differs from the notes gives way to the shared store.
 * - `join`: sync goes on. Nothing counts as removed, also not what another device removed in the meantime (`gone`).
 */
export function look(lists: Lists, was: Known, how: 'live' | 'start' | 'join', now = Date.now(), gone: Record<string, number> = {}): Known {
  const known = withGuitarIds(lists.guitars, was);
  const out: Known = { items: {}, gone: { ...known.gone }, ids: known.ids };
  const saved = new Map(lists.tones.map((x) => ['tone.' + shared(known, 'tone', x.id), x.at]));
  for (const [key, text] of entries(lists, known)) {
    const k = known.items[key];
    const sum = checksum(text);
    const changed = !!k && k.sum !== sum;
    // later than what is known, also when the clock of the other device runs ahead
    let at = k?.at ?? 0;
    if (how === 'live' && (!k || changed)) at = Math.max(now, at + 1, (out.gone[key] ?? 0) + 1);
    if (how !== 'live' && !k) at = saved.get(key) || 1;
    if (how === 'start' && changed) at = 0;
    if (how === 'join') {
      if (changed) at = Math.max(saved.get(key) ?? now, at + 1);
      at = Math.max(at, (out.gone[key] ?? 0) + 1, (gone[key] ?? 0) + 1);
    }
    if (at > (out.gone[key] ?? -1)) delete out.gone[key];
    out.items[key] = { at, sum };
  }
  if (how === 'live') {
    for (const [key, k] of Object.entries(known.items)) if (!out.items[key]) out.gone[key] = Math.max(now, k.at + 1);
    out.ids = withoutGuitars(out);
  }
  return out;
}

/** What was removed on any device, from the shared store. */
export const goneIn = (store: Shared): Record<string, number> => Object.fromEntries(Object.entries(parse(store[GONE])).filter((e): e is [string, number] => isTime(e[1])));

export interface Merged {
  lists: Lists;
  known: Known;
  /** What to write in the shared store; null removes an entry. */
  push: Record<string, string | null>;
  /** The lists here have to change. */
  changed: boolean;
  /** Ids here of the tones that got other values. */
  altered: string[];
  /** Tones in the shared store that this version can read. */
  there: number;
  /** The shared store has no room for what is here: only removals are in `push`. */
  full: boolean;
}

/** Brings these lists and the shared store together. `known` is what `look` gave for these lists. */
export function merge(lists: Lists, known: Known, store: Shared): Merged {
  const ids = { ...known.ids };
  const now: Known = { items: { ...known.items }, gone: { ...goneIn(store) }, ids };
  for (const [key, at] of Object.entries(known.gone)) now.gone[key] = Math.max(at, now.gone[key] ?? 0);
  const theirs = new Map<string, { at: number; v: Record<string, unknown> }>();
  for (const [key, text] of Object.entries(store)) {
    if (!/^(tone|set|guitar)\../.test(key)) continue;
    const { at, v } = parse(text);
    if (isTime(at) && v && typeof v === 'object' && at > (now.gone[key] ?? -1)) theirs.set(key, { at, v: object(v) });
  }
  const of = (kind: Kind) => [...theirs].filter(([key]) => key.startsWith(kind + '.')).map(([key, x]) => ({ key, id: key.slice(kind.length + 1), ...x })).sort((a, b) => (a.id < b.id ? -1 : 1));

  /** The id for an entry that is not here yet. */
  const idFor = (kind: Kind, list: { id: string }[], id: string): string => {
    const known = Object.entries(ids).find(([k, v]) => v === id && k.startsWith(kind + '.'))?.[0].slice(kind.length + 1);
    const free = (x: string): boolean => !list.some((y) => y.id === x);
    const mine = known && free(known) ? known : free(id) && (kind !== 'guitar' || /^[a-z0-9]{1,16}$/.test(id)) ? id : newId().slice(0, 16);
    if (mine !== id || kind === 'guitar') ids[`${kind}.${mine}`] = id;
    return mine;
  };
  /** The same thing was made on both devices: from now on it is one entry. Only while ours is not in the store. */
  function pair<T extends { id: string }>(kind: Kind, list: Iterable<T>, id: string, same: (x: T) => boolean): T | undefined {
    const mine = [...list].find((x) => !theirs.has(`${kind}.${shared(now, kind, x.id)}`) && same(x));
    if (!mine) return undefined;
    const old = `${kind}.${shared(now, kind, mine.id)}`;
    if (now.items[old]) now.items[`${kind}.${id}`] = now.items[old];
    delete now.items[old];
    ids[`${kind}.${mine.id}`] = id;
    return mine;
  }
  const low = (s: string): string => s.trim().toLowerCase();

  /** The entries that are here, by their shared id, in the order of the list. */
  const byShared = <T extends { id: string }>(kind: Kind, list: T[]): Map<string, T> => new Map(list.map((x) => [shared(now, kind, x.id), x]));
  const guitarsHere = byShared('guitar', lists.guitars);
  const tonesHere = byShared('tone', lists.tones);
  const setsHere = byShared('set', lists.sets);
  /** When the change was made that is taken from the store. */
  const take = new Map<string, number>();
  /** Ours differs and is the one to use. */
  const ours = new Set<string>();
  const altered: string[] = [];
  /** Takes over an entry of the store, or keeps ours. `read`: the entry; `text`: how an entry looks in the store. */
  function use<T extends { id: string }>(
    kind: Kind, { key, id, at }: { key: string; id: string; at: number }, list: Map<string, T>, read: T, same: (x: T) => boolean, text: (x: T) => string,
  ): void {
    let mine = list.get(id);
    if (!mine && (mine = pair(kind, list.values(), id, same))) {
      // in the same place of the list, under its new shared id
      const all = [...list].map(([k, x]): [string, T] => (x === mine ? [id, x] : [k, x]));
      list.clear();
      for (const [k, x] of all) list.set(k, x);
    }
    if (!mine) {
      list.set(id, { ...read, id: idFor(kind, [...list.values()], id) });
      return void take.set(key, at);
    }
    const next = { ...read, id: mine.id };
    const [a, b] = [text(mine), text(next)];
    const known = now.items[key]?.at ?? 0;
    if (a === b) {
      if (at > known) take.set(key, at);
    } else if (at > known || (at === known && b > a)) { // in the same millisecond: every device has to choose the same one
      take.set(key, at);
      list.set(id, next);
      altered.push(mine.id);
    } else ours.add(key);
  }
  const textOf = (part: Partial<Lists>): string => [...entries({ tones: [], sets: [], guitars: part.tones ? [...guitarsHere.values()] : [], ...part }, now)].pop()![1];

  for (const { v, ...entry } of of('guitar')) {
    const [read] = cleanGuitars([{ ...v, id: 'x' }]);
    if (read) use('guitar', entry, guitarsHere, read, (x) => x.base === read.base && low(x.name) === low(read.name), (x) => textOf({ guitars: [x] }));
  }
  for (const { v, ...entry } of of('tone')) {
    // a guitar that is not here yet: the tone waits for it
    const guitar = Object.hasOwn(GTR, String(v.guitar)) ? String(v.guitar) : guitarsHere.get(String(v.guitar))?.id;
    const [read] = guitar ? cleanTones([{ ...v, guitar, id: 'x' }]) : [];
    // it was written with a guitar that is another entry by now (see pair): ours has the right one
    if (!guitar && tonesHere.has(entry.id) && (now.items[entry.key]?.at ?? 0) >= entry.at) ours.add(entry.key);
    if (read) use('tone', entry, tonesHere, read, (x) => sameFor(x, read) && low(x.name) === low(read.name), (x) => textOf({ tones: [x] }));
  }
  for (const { v, ...entry } of of('set')) {
    const songs = (Array.isArray(v.songs) ? v.songs : []).map((s) => {
      const { tone } = object(s);
      return { ...object(s), tone: typeof tone === 'string' ? tonesHere.get(tone)?.id ?? tone : undefined };
    });
    const [read] = cleanSetlists([{ ...v, songs, id: 'x' }]);
    const text = (x: Setlist): string => textOf({ sets: [x] });
    if (read) use('set', entry, setsHere, read, (x) => low(x.name) === low(read.name) && text({ ...x, name: '' }) === text({ ...read, name: '' }), text);
  }

  // what another device removed
  const stays = (kind: Kind) => (x: { id: string }): boolean => {
    const key = `${kind}.${shared(now, kind, x.id)}`;
    return take.has(key) || (now.items[key]?.at ?? 0) > (now.gone[key] ?? -1);
  };
  const tones = [...tonesHere.values()].filter(stays('tone'));
  // a setlist can still name a removed tone that came back under another id here
  const named = (tone?: string): string | undefined => (tone && !tones.some((x) => x.id === tone) ? tonesHere.get(shared(now, 'tone', tone))?.id : undefined) ?? tone;
  const sets = [...setsHere.values()].filter(stays('set'))
    .map((x) => (x.songs.some((y) => named(y.tone) !== y.tone) ? { ...x, songs: x.songs.map((y) => (y.tone ? { ...y, tone: named(y.tone) } : y)) } : x));
  const guitars = [...guitarsHere.values()].filter((g) => {
    if (stays('guitar')(g)) return true;
    if (!tones.some((x) => x.guitar === g.id)) return false;
    // a tone was saved with it on one device while it was removed on another: the guitar comes back
    const key = 'guitar.' + shared(now, 'guitar', g.id);
    take.set(key, now.gone[key] + 1);
    return true;
  });

  const after: Lists = { tones, sets, guitars };
  const texts = entries(after, now);
  const items: Known['items'] = {};
  for (const [key, text] of texts) {
    const at = take.get(key) ?? now.items[key]?.at ?? 0;
    items[key] = { at, sum: checksum(text) };
    if (at > (now.gone[key] ?? -1)) delete now.gone[key];
  }
  now.items = items;
  now.ids = withoutGuitars(now);
  now.gone = Object.fromEntries(Object.entries(now.gone).sort(([, a], [, b]) => b - a).slice(0, MAX_GONE));

  const add: Record<string, string> = {};
  const push: Record<string, string | null> = {};
  for (const [key, text] of texts) {
    const there = theirs.get(key);
    if (!there || there.at < items[key].at || ours.has(key)) add[key] = `{"at":${items[key].at},"v":${text}}`;
  }
  for (const key of Object.keys(store)) if (key in now.gone) push[key] = null;
  const marks = goneIn(store);
  // only what this device has to add: two devices that each keep other marks would else go on writing
  if (Object.entries(now.gone).some(([key, at]) => at > (marks[key] ?? -1)) || Object.keys(marks).some((key) => items[key])) push[GONE] = JSON.stringify(now.gone);

  const total = { ...store, ...push, ...add };
  const values = Object.values(total).filter((x) => x !== null);
  const letters = values.reduce((n, x) => n + x.length, 0);
  const size = letters * 3 < MAX_BYTES ? letters : values.reduce((n, x) => n + new TextEncoder().encode(x).length, 0);
  const full = Object.keys(add).length > 0 && (values.length > MAX_KEYS || size > MAX_BYTES);
  const same = <T>(a: T[], b: T[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
  return {
    lists: { tones: same(tones, lists.tones) ? lists.tones : tones, sets: same(sets, lists.sets) ? lists.sets : sets, guitars: same(guitars, lists.guitars) ? lists.guitars : guitars },
    known: now, push: full ? push : { ...push, ...add }, full, altered,
    changed: !same(tones, lists.tones) || !same(sets, lists.sets) || !same(guitars, lists.guitars),
    there: of('tone').filter(({ id }) => tonesHere.has(id)).length,
  };
}

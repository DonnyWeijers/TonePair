// The setlists in the native app. The page's side of this is src/ui/setlists.ts; the rules are in src/tone/setlist.ts.

import { t } from '../i18n/index.ts';
import { byArtist, cleanText, findTone, MAX_NAME, type LibraryTone } from '../tone/library.ts';
import { cleanSetlists, moved, newSetlist, songOfTone, toneOf, type Setlist, type SetSong } from '../tone/setlist.ts';
import type { Context } from './context.ts';
import { countSongs, deviceName, joined, songTitle, toneTitle, typeName } from './names.ts';

const KEY = 'setlists';

export type Setlists = ReturnType<typeof createSetlists>;

export function createSetlists(c: Context) {
  let list: Setlist[] = cleanSetlists(c.store.get<unknown>(KEY, []));

  function set(next: Setlist[]): void {
    list = next;
    c.store.set(KEY, list);
    c.touch(true);
  }
  const byId = (id: string): Setlist | undefined => list.find((x) => x.id === id);
  const change = (id: string, songs: SetSong[]): void => set(list.map((x) => (x.id === id ? { ...x, songs } : x)));
  /** The saved tone a song plays with, for the guitar and device chosen now. */
  const toneFor = (x: SetSong): LibraryTone | undefined => toneOf(x, c.library.tones(), c.card.guitar(), c.dev().id);
  const facts = (x: SetSong): string => {
    const tone = toneFor(x);
    return tone
      ? joined(x.song ? x.artist : '', typeName(tone.category), tone.device && tone.device !== c.dev().id ? deviceName(tone.device) : '')
      : t('set.noTone');
  };
  /** The first free "Setlist 1", "Setlist 2". */
  function freeName(): string {
    for (let n = 1; ; n++) {
      const name = t('set.new', { n });
      if (!list.some((x) => x.name === name)) return name;
    }
  }
  const recent = (): SetSong[] => c.find.recentSongs().map((s) => {
    const id = findTone(c.library.tones(), s, c.card.guitar(), c.dev().id)?.id;
    return { artist: s.artist, song: s.song, ...(s.genre ? { genre: s.genre } : {}), ...(s.year === undefined ? {} : { year: s.year }), ...(id ? { tone: id } : {}) };
  });

  return {
    all: (): Setlist[] => list,
    set, byId, facts, toneFor,
    /** The id of the new setlist; `tone`: the saved tone it starts with. */
    create(typed = '', tone = ''): string {
      const x = c.library.byId(tone);
      const made = newSetlist(cleanText(typed, MAX_NAME) || freeName(), x ? [songOfTone(x)] : []);
      set([...list, made]);
      return made.id;
    },
    rename(id: string, typed: string): void {
      const name = cleanText(typed, MAX_NAME);
      if (name) set(list.map((x) => (x.id === id ? { ...x, name } : x)));
    },
    remove(id: string): void {
      const at = list.findIndex((x) => x.id === id);
      if (at < 0) return;
      const cur = list[at];
      set(list.filter((x) => x.id !== id));
      c.say(t('save.removed', { name: cur.name }), () => set([...list.slice(0, at), cur, ...list.slice(at)]));
    },
    move(id: string, from: number, to: number): void {
      const cur = byId(id);
      if (cur) change(id, moved(cur.songs, from, to));
    },
    removeSong(id: string, n: number): void {
      const cur = byId(id);
      const x = cur?.songs[n];
      if (!cur || !x) return;
      change(id, cur.songs.filter((_, i) => i !== n));
      c.say(t('save.removed', { name: songTitle(x) }), () => {
        const now = byId(id)?.songs ?? [];
        change(id, [...now.slice(0, n), x, ...now.slice(n)]);
      });
    },
    /** Adds a saved tone, or the n-th recently picked song. */
    add(id: string, from: { tone?: string; recent?: number }): void {
      const cur = byId(id);
      const tone = c.library.byId(from.tone ?? '');
      const song = tone ? songOfTone(tone) : recent()[from.recent ?? -1];
      if (!cur || !song) return;
      change(id, [...cur.songs, song]);
      c.say(t('set.added', { name: tone ? toneTitle(tone) : songTitle(song), set: cur.name }));
    },
    /** With the tones it plays, so the file is complete. */
    exportOne: async (id: string): Promise<void> => {
      const cur = byId(id);
      if (!cur) return;
      const tones = c.library.tones();
      const songs = cur.songs.map((x) => ({ ...x, tone: tones.some((y) => y.id === x.tone) ? x.tone : toneFor(x)?.id }));
      const used = new Set([...songs.map((x) => x.tone), ...cur.songs.map((x) => toneFor(x)?.id)]);
      await c.library.exportFile(cur.name, tones.filter((x) => used.has(x.id)), [{ ...cur, songs }]);
    },
    view: () => list.map((x) => ({
      id: x.id, name: x.name,
      facts: joined(countSongs(x.songs.length), ...[...new Set(x.songs.flatMap((s) => toneFor(s)?.guitar ?? []))].map(c.card.guitarName)),
      songs: x.songs.map((s) => ({ title: songTitle(s), facts: facts(s), hasTone: !!toneFor(s) })),
    })),
    /** The songs to add to a setlist: the saved tones, then the recent songs. */
    addView(id: string, find = '') {
      const has = (x: SetSong): boolean => !!byId(id)?.songs.some((s) => s.artist.toLowerCase() === x.artist.toLowerCase() && s.song.toLowerCase() === x.song.toLowerCase() && s.tone === x.tone);
      const want = find.trim().toLowerCase();
      return {
        tones: byArtist(c.library.tones(), find).flatMap(([, tones]) => tones)
          .map((x) => ({ id: x.id, title: toneTitle(x), facts: joined(x.artist, typeName(x.category), c.card.guitarName(x.guitar), deviceName(x.device)), added: has(songOfTone(x)) })),
        recent: recent().map((x, n) => ({ x, n })).filter(({ x }) => !want || [x.song, x.artist].some((v) => v.toLowerCase().includes(want)))
          .map(({ x, n }) => ({ id: String(n), title: songTitle(x), facts: facts(x), added: has(x) })),
      };
    },
  };
}

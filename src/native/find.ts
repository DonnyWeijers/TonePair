// Finding a song in the native app: the search, its results, the songs picked before and the song the app heard. The
// page's side of this is src/ui/result.ts and src/ui/hear.ts; the search itself is src/search.ts.

import { t } from '../i18n/index.ts';
import { artistTags, asTrack, findTracks, normUrl, similarTracks, spotifyTitle, type Track } from '../search.ts';
import type { Song } from '../state.ts';
import { EXAMPLES } from '../tone/data.ts';
import type { LibraryTone } from '../tone/library.ts';
import { genreList, songKey, suggest } from '../tone/suggest.ts';
import { codeIn } from '../tone/tone-link.ts';
import type { Context } from './context.ts';
import { joined, typeName } from './names.ts';

/** `tags` is missing when the lookup failed: the next pick asks MusicBrainz again. */
interface Recent { track: Track; tags?: string }
interface Failed { why: 'none' | 'offline' | 'unreachable'; term: string; typed: string }

const asSong = (x: Track, tags = ''): Song => ({ song: x.trackName, artist: x.artistName, genre: genreList(x.primaryGenreName ?? '', tags), year: x.year });

export type Find = ReturnType<typeof createFind>;

export function createFind(c: Context) {
  let results: Track[] = [];
  let title = '';
  let failed: Failed | null = null;
  let busy = false;
  /** Counts searches and picks: what an earlier one still looks up is not shown any more. */
  let turn = 0;
  /** A song that was picked waits for its tags. */
  let picking = 0;
  const stored = c.store.get<Recent[]>('recentTracks', []);
  let recent: Recent[] = Array.isArray(stored) ? stored.filter((r) => r?.track?.trackName && r.track.artistName).slice(0, 6) : [];

  const next = (): number => {
    failed = null;
    return ++turn;
  };
  /** The tone type the app would suggest: only named when it is known (artist, genre), '' when it would be a guess. */
  const knownType = (s: Song): string => {
    const j = suggest(s, c.card.toneFor(s), c.card.songTypes()[songKey(s)]);
    return j.fallback ? '' : typeName(j.category);
  };
  const row = (x: Track, tags?: string) => {
    const s = asSong(x, tags);
    return { title: x.trackName, facts: joined(x.artistName, knownType(s)), artwork: x.artworkUrl100 ?? '', saved: !!c.card.toneFor(s) };
  };

  async function pick(hit: Track, cached?: string, tone?: LibraryTone): Promise<boolean> {
    if (c.play.on || c.send.busy()) return false;
    // it is on the card: go back to it with the changes the player made, unless its tags are still to be found
    const card = c.card.song();
    if (!tone && card && !card.typed && songKey(card) === songKey(asSong(hit)) && (cached !== undefined || c.card.turned())) return true;
    const mine = next();
    picking = mine;
    busy = true;
    c.status('find', t('search.genre'));
    try {
      const looked = cached ?? (await artistTags(hit.artistName));
      // another song was picked, a setlist started or a send runs since: that one is what the player wants now
      if (mine !== turn || c.play.on || c.send.busy()) return false;
      const track: Track = { trackName: hit.trackName, artistName: hit.artistName, primaryGenreName: hit.primaryGenreName, artworkUrl100: hit.artworkUrl100, trackViewUrl: hit.trackViewUrl, year: hit.year };
      // a failed lookup is not remembered, so the next pick of this song asks again
      recent = [looked === null ? { track } : { track, tags: looked }, ...recent.filter((r) => r.track.trackName !== hit.trackName || r.track.artistName !== hit.artistName)].slice(0, 6);
      c.store.set('recentTracks', recent);
      c.card.put(asSong(hit, looked ?? ''), tone, { track, tags: looked });
      c.status('find', '');
      return true;
    } catch (e) {
      c.status('find', t('search.failed', { error: (e as Error).message }), 'err');
      return false;
    } finally {
      if (mine === turn) busy = false;
      c.touch();
    }
  }

  /** The song as the search has it, for a song named elsewhere: undefined when there is none, or no answer within three seconds. */
  async function lookUp(song: Track): Promise<Track | undefined> {
    const late = new Promise<Track[]>((r) => { setTimeout(() => r([]), 3000); });
    const found = await Promise.race([findTracks(song.trackName + ' ' + song.artistName).catch(() => []), late]);
    return found.find((x) => songKey(asSong(x)) === songKey(asSong(song)));
  }

  /** What was typed, or an artist's tone: a card without a song from the search. */
  function typed(name: string, tone?: LibraryTone): void {
    next();
    busy = false;
    c.status('find', '');
    c.card.put({ song: name, artist: name, genre: tone?.genre ?? '', typed: true }, tone);
  }

  async function search(raw: string): Promise<void> {
    const mine = next();
    const query = raw.trim();
    results = [];
    title = '';
    busy = false;
    if (codeIn(query)) return void c.library.openLink(query);
    if (!query) return c.status('find', t('search.empty'), 'err');
    const url = normUrl(query);
    if (!url && /^(?:https?:\/\/|spotify:|(?:open\.spotify\.com|spotify\.link)\/)/i.test(query)) return c.status('find', t('search.badLink'), 'err');
    const fail = (why: Failed['why'], term: string, name: string): void => {
      failed = { why, term, typed: name };
      c.status('find', '');
    };
    if (!c.host.online()) return fail('offline', query, url ? '' : query);
    busy = true;
    c.status('find', t('search.looking'));
    try {
      const term = url ? await spotifyTitle(url) : query;
      if (mine !== turn) return;
      if (!term) return c.status('find', t('search.noTitle'), 'err');
      let found: Track[];
      try {
        found = await findTracks(term);
      } catch {
        if (mine === turn) fail('unreachable', term, url ? '' : query);
        return;
      }
      if (mine !== turn) return;
      if (!found.length) {
        fail('none', term, term);
        const similar = await similarTracks(term);
        if (mine !== turn || !similar.length) return;
        title = t('search.didYouMean');
        results = similar;
        return;
      }
      title = t('search.which');
      results = found;
      c.status('find', '');
    } finally {
      if (mine === turn) busy = false;
      c.touch();
    }
  }

  return {
    search, pick, typed,
    get busy() { return busy; },
    pickResult: async (n: number): Promise<boolean> => (results[n] ? pick(results[n]) : false),
    pickRecent: async (n: number): Promise<boolean> => (recent[n] ? pick(recent[n].track, recent[n].tags) : false),
    async pickExample(n: number): Promise<boolean> {
      const e = EXAMPLES[n];
      if (!e) return false;
      // picked from a search before: that entry has the cover and the tags. Else the genre is known: no lookup needed
      const known = recent.find((r) => songKey(asSong(r.track)) === songKey(e));
      return pick(known?.track ?? { trackName: e.song, artistName: e.artist, primaryGenreName: e.genre, year: e.year }, known ? known.tags : '');
    },
    /** A tone type the player picks for what was typed; an artist TonePair knows still gives its tone. */
    ownType(): void {
      if (!c.send.busy()) typed(failed?.typed || t('search.own'));
    },
    clear(): void {
      results = [];
      title = '';
      if (busy && picking === turn) return c.touch(); // an empty search field does not take back the choice
      next();
      busy = false;
      c.status('find', '');
    },
    clearRecent(): void {
      recent = [];
      c.store.set('recentTracks', []);
      c.touch();
    },
    /** Opens the song of a saved tone. */
    async openSong(tone: LibraryTone): Promise<boolean> {
      const known = recent.find((r) => songKey(asSong(r.track)) === songKey({ ...tone, genre: '' }));
      return known
        ? pick(known.track, known.tags, tone)
        : pick({ trackName: tone.song, artistName: tone.artist, primaryGenreName: tone.genre ?? '', year: tone.year }, tone.genre ? '' : undefined, tone);
    },
    recentSongs: (): Song[] => recent.map(({ track, tags }) => asSong(track, tags)),

    /** The song the app heard, as the search has it: with the genre and the year of the recording. */
    async heard(raw: Record<string, unknown>) {
      const track = asTrack({ trackName: raw.title, artistName: raw.artist, primaryGenreName: raw.genre, artworkUrl100: raw.artwork, trackViewUrl: raw.page });
      if (!track) return null;
      const hit = await lookUp(track);
      const full: Track = hit ? { ...track, primaryGenreName: hit.primaryGenreName || track.primaryGenreName, year: hit.year } : track;
      return { track: full, title: full.trackName, artist: full.artistName, artwork: full.artworkUrl100 ?? '', page: full.trackViewUrl ?? '', type: knownType(asSong(full)) };
    },
    pickHeard(track: Track): Promise<boolean> {
      const known = recent.find((r) => songKey(asSong(r.track)) === songKey(asSong(track)));
      return known ? pick(known.track, known.tags) : pick(track);
    },
    /** The song that plays in the Apple Music app: only its name is known. Opens its tone, and sends nothing. */
    async pickPlaying(title: string, artist: string): Promise<boolean> {
      const track = asTrack({ trackName: title, artistName: artist });
      if (!track || c.play.on) return false;
      const known = recent.find((r) => songKey(asSong(r.track)) === songKey(asSong(track)));
      if (known) return pick(known.track, known.tags);
      const mine = next();
      picking = mine;
      busy = true;
      c.status('find', t('search.looking'));
      const hit = c.host.online() ? await lookUp(track) : undefined;
      // something else was picked or searched since: that one is what the player wants now
      if (mine !== turn) return false;
      busy = false;
      c.status('find', '');
      return pick(hit ?? track);
    },

    view: () => ({
      busy, status: c.statuses.find, title, results: results.map((x) => row(x)),
      failed: failed && {
        why: failed.why, title: t(`fail.${failed.why}`),
        text: failed.why === 'none' ? t('search.none', { term: failed.term }) : t(`fail.${failed.why}Text`),
        tips: failed.why === 'none' ? [t('fail.tip1'), t('fail.tip2'), t('fail.tip3')] : [],
      },
      recent: recent.map((r) => row(r.track, r.tags)),
      examples: EXAMPLES.map((e) => ({ title: e.song, facts: joined(e.artist, knownType(e)), artwork: '', saved: !!c.card.toneFor(e) })),
    }),
  };
}

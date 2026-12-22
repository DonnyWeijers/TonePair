// Finding a song: Spotify oEmbed for the title, iTunes Search for title and genre, MusicBrainz as fallback and for
// artist tags. All free and without a key.

import { t } from './i18n/index.ts';
import { musicbrainz } from './musicbrainz.ts';

export interface Track {
  trackName: string;
  artistName: string;
  primaryGenreName: string;
  artworkUrl100?: string;
  /** The song's page in Apple Music: Apple asks for a link to the store next to its artwork. */
  trackViewUrl?: string;
  /** Year the recording was released, from the search. */
  year?: number;
}

const text = (v: unknown): string => (typeof v === 'string' ? v : '');

/** A search result as plain, checked fields: the answer comes from the network. */
export function asTrack(raw: unknown): Track | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (!text(r.trackName) || !text(r.artistName)) return null;
  const art = text(r.artworkUrl100);
  const page = text(r.trackViewUrl);
  const year = typeof r.year === 'number' ? r.year : +text(r.releaseDate).slice(0, 4) || 0;
  return {
    trackName: text(r.trackName),
    artistName: text(r.artistName),
    primaryGenreName: text(r.primaryGenreName),
    ...(/^https:\/\/is[0-9]+(?:-ssl)?\.mzstatic\.com\//i.test(art) ? { artworkUrl100: art } : {}),
    ...(/^https:\/\/(?:music|itunes)\.apple\.com\//i.test(page) ? { trackViewUrl: page } : {}),
    ...(year > 1900 && year < 2200 ? { year } : {}),
  };
}

/** Accepts open.spotify.com (also /intl-nl/), spotify:track:ID, embed links and spotify.link; '' when not a track. */
export function normUrl(input: string): string {
  const u = input.trim();
  const m = u.match(/(?:spotify:track:|open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?track\/)([A-Za-z0-9]{10,30})/i);
  return m ? 'https://open.spotify.com/track/' + m[1] : /spotify\.link\//i.test(u) ? u : '';
}

let calls = 0;

/** iTunes Search sends no CORS headers, so it is loaded as JSONP. Every call gets its own callback name. */
function jsonp<T>(url: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const cb = 'itcb' + Date.now().toString(36) + '_' + calls++;
    const script = document.createElement('script');
    const slots = window as unknown as Record<string, unknown>;
    const done = () => {
      clearTimeout(timer);
      delete slots[cb];
      script.remove();
    };
    const timer = setTimeout(() => {
      done();
      reject(new Error(t('search.timeout')));
    }, 10000);
    slots[cb] = (data: T) => {
      done();
      resolve(data);
    };
    script.onerror = () => {
      done();
      reject(new Error(t('search.unreachable')));
    };
    script.src = url + '&callback=' + cb;
    document.head.appendChild(script);
  });
}

/** Title of a Spotify track ('' when it cannot be fetched). */
export async function spotifyTitle(url: string): Promise<string> {
  try {
    const r = await fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent(url));
    return ((await r.json()) as { title?: string }).title || '';
  } catch {
    return '';
  }
}

/** iTunes Search for a term. In the app the app fetches it and hands over the text, which is read as JSON: no script
 *  from a server runs next to the app's MIDI and serial bridges. On the web it is JSONP (no CORS headers). */
async function itunes(term: string): Promise<{ results?: unknown }> {
  const native = window.webkit?.messageHandlers?.tmApp;
  if (window.ToneMatchApp) {
    if (!native) throw new Error(t('search.unreachable'));
    return JSON.parse(String(await native.postMessage({ op: 'itunes', term }))) as { results?: unknown };
  }
  return jsonp('https://itunes.apple.com/search?entity=song&limit=8&term=' + encodeURIComponent(term));
}

/** Songs that look like what was typed, for a search without results ("sultans of swingg"): MusicBrainz compares each
 *  longer word loosely (~), in the title or the artist. Empty when there are none or it cannot be reached. */
export async function similarTracks(term: string): Promise<Track[]> {
  const query = fuzzyQuery(term);
  if (!query) return [];
  try {
    const seen = new Set<string>();
    return (await recordings(query)).filter((x) => {
      const key = (x.trackName + '|' + x.artistName).toLowerCase();
      return !seen.has(key) && !!seen.add(key);
    }).slice(0, 3);
  } catch {
    return [];
  }
}

/** The words of a term as a loose MusicBrainz query. Only letters and digits go in, so nothing typed is query syntax. */
export function fuzzyQuery(term: string): string {
  const words = (term.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).slice(0, 10);
  return words.map((w) => (w.length > 3 ? w + '~' : w)).map((w) => `(recording:${w} OR artist:${w})`).join(' AND ');
}

async function recordings(query: string): Promise<Track[]> {
  const body = await musicbrainz<{ recordings?: { title: string; 'artist-credit'?: { name?: string }[] }[] }>(
    'recording/?fmt=json&limit=8&query=' + encodeURIComponent(query),
  );
  return (Array.isArray(body?.recordings) ? body.recordings : [])
    .map((x) => asTrack({ trackName: x?.title, artistName: x?.['artist-credit']?.[0]?.name || '?' }))
    .filter((t): t is Track => !!t);
}

/** Up to 8 songs for a search term: iTunes first, MusicBrainz when iTunes cannot be reached (no genre per song). */
export async function findTracks(term: string): Promise<Track[]> {
  try {
    const r = await itunes(term);
    return (Array.isArray(r?.results) ? r.results : []).map(asTrack).filter((t): t is Track => !!t);
  } catch {
    return recordings(term);
  }
}

/** The artist's five most used MusicBrainz tags, comma separated: '' when the artist has none, null when MusicBrainz
 *  could not be reached, so the caller can ask again later instead of remembering "no tags". */
export async function artistTags(artist: string): Promise<string | null> {
  try {
    const body = await musicbrainz<{ artists?: { tags?: { name: string; count: number }[] }[] }>(
      'artist/?fmt=json&limit=1&query=' + encodeURIComponent('artist:"' + artist + '"'),
    );
    const a = body.artists?.[0];
    return (Array.isArray(a?.tags) ? a.tags : [])
      .filter((x) => typeof x?.name === 'string')
      .sort((x, y) => y.count - x.count)
      .slice(0, 5)
      .map((x) => x.name)
      .join(', ');
  } catch {
    return null;
  }
}

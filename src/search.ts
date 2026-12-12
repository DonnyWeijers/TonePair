// Finding a song: Spotify oEmbed for the title, iTunes Search for title and genre, MusicBrainz as fallback and for
// artist tags. All free and without a key.

export interface Track {
  trackName: string;
  artistName: string;
  primaryGenreName: string;
  artworkUrl100?: string;
}

/** Accepts open.spotify.com (also /intl-nl/), spotify:track:ID, embed links and spotify.link; '' when not a track. */
export function normUrl(input: string): string {
  const u = input.trim();
  const m = u.match(/(?:spotify:track:|open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?track\/)([A-Za-z0-9]{10,30})/i);
  return m ? 'https://open.spotify.com/track/' + m[1] : /spotify\.link\//i.test(u) ? u : '';
}

/** iTunes Search sends no CORS headers, so it is loaded as JSONP. */
function jsonp<T>(url: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const cb = 'itcb' + Date.now();
    const script = document.createElement('script');
    const slots = window as unknown as Record<string, unknown>;
    const done = () => {
      clearTimeout(timer);
      delete slots[cb];
      script.remove();
    };
    const timer = setTimeout(() => {
      done();
      reject(new Error('timeout'));
    }, 10000);
    slots[cb] = (data: T) => {
      done();
      resolve(data);
    };
    script.onerror = () => {
      done();
      reject(new Error('niet bereikbaar'));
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

/** Up to 8 songs for a search term: iTunes first, MusicBrainz when iTunes cannot be reached (no genre per song). */
export async function findTracks(term: string): Promise<Track[]> {
  try {
    const r = await jsonp<{ results?: Track[] }>(
      'https://itunes.apple.com/search?entity=song&limit=8&term=' + encodeURIComponent(term),
    );
    return r.results || [];
  } catch {
    const r = await fetch('https://musicbrainz.org/ws/2/recording/?fmt=json&limit=8&query=' + encodeURIComponent(term));
    const body = (await r.json()) as { recordings?: { title: string; 'artist-credit'?: { name?: string }[] }[] };
    return (body.recordings || []).map((x) => ({
      trackName: x.title,
      artistName: (x['artist-credit'] || [{}])[0].name || '?',
      primaryGenreName: '',
    }));
  }
}

/** The artist's five most used MusicBrainz tags, comma separated ('' when not found or unreachable). */
export async function artistTags(artist: string): Promise<string> {
  try {
    const r = await fetch(
      'https://musicbrainz.org/ws/2/artist/?fmt=json&limit=1&query=' + encodeURIComponent('artist:"' + artist + '"'),
    );
    const a = ((await r.json()) as { artists?: { tags?: { name: string; count: number }[] }[] }).artists?.[0];
    return ((a && a.tags) || [])
      .sort((x, y) => y.count - x.count)
      .slice(0, 5)
      .map((x) => x.name)
      .join(', ');
  } catch {
    return '';
  }
}

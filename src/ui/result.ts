// Search, the suggested tone card, tone type and guitar chips, and "Onthoud voor artiest".

import { $, $btn, $in, $sel, esc, setStatus, store } from '../lib/dom.ts';
import { dev, noteText, readyText } from '../devices/index.ts';
import { previewAmp } from '../devices/amplifi/fx100.ts';
import { fillRigSel } from '../devices/kemper.ts';
import { artistTags, findTracks, normUrl, spotifyTitle, type Track } from '../search.ts';
import { app, on, vals } from '../state.ts';
import { CATS, GTR, isCategory, PRESET, REC, type Settings } from '../tone/data.ts';
import { G } from '../tone/params.ts';
import { cleanSaved, knobValues, savedKey, suggest, type SavedTone, type Suggestion } from '../tone/suggest.ts';
import { buildKnobs } from './knobs.ts';

const fillVals = (src: Settings | null, useOffsets = true): void => {
  Object.assign(vals, knobValues(src, useOffsets ? GTR[$sel('gtr').value]?.offsets || {} : {}));
};
const setOn = (c: string): void => {
  for (const g in G) on[g] = isCategory(c) && REC[c].on.includes(g);
};

function chipsFor(sel: string, box: string): void {
  $(box).innerHTML = [...$sel(sel).options]
    .map((o) => `<button type="button" class="chip${o.value === $sel(sel).value ? ' on' : ''}" data-v="${esc(o.value)}">${esc(o.textContent || '')}</button>`)
    .join('');
  $(box)
    .querySelectorAll<HTMLButtonElement>('.chip')
    .forEach((b) => {
      b.onclick = () => {
        $sel(sel).value = b.dataset.v as string;
        $sel(sel).dispatchEvent(new Event('change'));
      };
    });
}
const syncChips = (): void => {
  chipsFor('cat', 'catChips');
  chipsFor('gtr', 'gtrChips');
};

function gtrNote(): void {
  const g = GTR[$sel('gtr').value];
  const c = $sel('cat').value;
  $('gtrNote').innerHTML = '<span><b>' + esc(g.name) + ':</b> ' + esc(((isCategory(c) && g.pick[c]) || '') + ' ' + g.note) + '</span>';
  syncChips();
  previewAmp(true);
}

const savedTones = (): Record<string, SavedTone> => {
  const raw: unknown = store.get('artists', {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, SavedTone>) : {};
};

function show(j: Suggestion): void {
  fillVals(j.params, !j.saved);
  $('song').textContent = `${j.song || '?'} – ${j.artist || '?'}`;
  $('desc').textContent = j.description || '';
  $('fx').textContent = noteText();
  $sel('cat').value = Object.hasOwn(CATS, j.category) ? j.category : 'crunch';
  setOn($sel('cat').value);
  buildKnobs();
  gtrNote();
  fillRigSel();
  $('result').hidden = false;
}

const analyse = (): Suggestion => {
  const cur = app.cur as NonNullable<typeof app.cur>;
  return suggest(cur, cleanSaved(savedTones()[savedKey(cur.artist, $sel('gtr').value)]));
};

/** `tags` is missing when the lookup failed: the next pick asks MusicBrainz again. */
type Recent = { track: Track; tags?: string };
const saved = store.get<Recent[]>('recentTracks', JSON.parse($('offlineTracks').textContent || '[]') as Recent[]);
let recent = Array.isArray(saved) ? saved.filter(r => r?.track?.trackName && r.track.artistName).slice(0, 6) : [];

/** The song in Apple Music: its own page when the search gave one, else a search for it. */
const storeUrl = (t: Track): string =>
  t.trackViewUrl && /^https:\/\/(?:music|itunes)\.apple\.com\//i.test(t.trackViewUrl)
    ? t.trackViewUrl
    : 'https://music.apple.com/search?term=' + encodeURIComponent(t.trackName + ' ' + t.artistName);

const outLink = (href: string, label: string): HTMLAnchorElement => {
  const a = document.createElement('a');
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = label;
  return a;
};

/** The cover of the chosen song. Apple's terms for search artwork ask for a link to the store next to it, so the
 *  cover is that link and sourceNote() adds a text link; the list of candidates shows no artwork. */
function artwork(container: HTMLElement, track: Track): void {
  const url = track.artworkUrl100;
  if (!url || !/^https:\/\/is[0-9]+(?:-ssl)?\.mzstatic\.com\//i.test(url) || !navigator.onLine) return;
  const img = new Image();
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  const link = outLink(storeUrl(track), '');
  link.tabIndex = -1;
  img.onerror = () => link.remove();
  img.src = url;
  link.append(img);
  container.prepend(link);
}

/** Under the song: where the cover and the genre tags come from, as their terms ask. */
function sourceNote(track: Track, tags: string | null): void {
  const groups: (Node | string)[][] = [];
  if (navigator.onLine) groups.push([outLink(storeUrl(track), 'Bekijk in Apple Music')]);
  if (tags) groups.push(['Genre-tags: ', outLink('https://musicbrainz.org/', 'MusicBrainz'), ' (CC BY-NC-SA 3.0)']);
  else if (tags === null) groups.push(['Genre-tags waren niet bereikbaar: het voorstel gebruikt alleen het genre.']);
  const note = $('srcNote');
  note.replaceChildren();
  groups.forEach((g, n) => note.append(...(n ? [' · '] : []), ...g));
  note.hidden = !groups.length;
}

function renderRecent(): void {
  $('history').hidden = !recent.length;
  $('recent').replaceChildren();
  for (const { track, tags } of recent) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = track.trackName + ' – ' + track.artistName;
    b.onclick = () => {
      if ($btn('goBtn').disabled) return;
      $in('term').value = b.textContent || '';
      void pick(track, tags);
    };
    $('recent').append(b);
  }
}

async function pick(t: Track, cachedTags?: string): Promise<void> {
  $('cands').innerHTML = '';
  $btn('goBtn').disabled = true;
  $('aiStatus').textContent = 'Genre ophalen…';
  try {
    const looked = cachedTags ?? (await artistTags(t.artistName));
    const tags = looked ?? '';
    const track: Track = { trackName: t.trackName, artistName: t.artistName, primaryGenreName: t.primaryGenreName, artworkUrl100: t.artworkUrl100, trackViewUrl: t.trackViewUrl };
    // a failed lookup is not remembered, so the next pick of this song asks again
    recent = [looked === null ? { track } : { track, tags }, ...recent.filter(r => r.track.trackName !== t.trackName || r.track.artistName !== t.artistName)].slice(0, 6);
    store.set('recentTracks', recent);
    renderRecent();
    $('art').replaceChildren();
    artwork($('art'), t);
    app.cur = { song: t.trackName, artist: t.artistName, genre: [t.primaryGenreName, tags].filter(Boolean).join(', ') };
    show(analyse());
    sourceNote(t, looked);
    setStatus('aiStatus', readyText(), 'ok');
  } catch (e) {
    // whatever goes wrong, say so and leave the search usable
    console.error(e);
    setStatus('aiStatus', 'Mislukt: ' + (e as Error).message, 'err');
  } finally {
    $btn('goBtn').disabled = false;
  }
}

async function search(): Promise<void> {
  if ($btn('goBtn').disabled) return;
  const query = $in('term').value.trim();
  const url = normUrl(query);
  const st = 'aiStatus';
  $('cands').innerHTML = '';
  if (!query) {
    setStatus(st, 'Vul een nummer, artiest of Spotify-link in.', 'err');
    return;
  }
  if (!url && /^(?:https?:\/\/|spotify:|(?:open\.spotify\.com|spotify\.link)\/)/i.test(query)) {
    setStatus(st, 'Gebruik een Spotify-link naar één nummer of zoek op titel en artiest.', 'err');
    return;
  }
  if (!navigator.onLine) {
    setStatus(st, 'Je bent offline. Kies een nummer bij Recent gekozen.', 'err');
    return;
  }
  $in('term').blur();
  $btn('goBtn').disabled = true;
  setStatus(st, 'Nummer opzoeken…');
  const term = url ? await spotifyTitle(url) : query;
  if (!term) {
    setStatus(st, 'Titel niet automatisch op te halen. Zoek op titel en artiest.', 'err');
    $btn('goBtn').disabled = false;
    return;
  }
  try {
    const res = await findTracks(term);
    if (!res.length) throw new Error('Niets gevonden voor "' + term + '". Probeer titel + artiest in het zoekveld.');
    if (res.length === 1) return pick(res[0]);
    $(st).textContent = 'Welk nummer bedoel je?';
    $('cands').innerHTML = '';
    for (const t of res) {
      const b = document.createElement('button');
      b.className = 'alt';
      b.textContent = `${t.trackName} – ${t.artistName}` + (t.primaryGenreName ? ` (${t.primaryGenreName})` : '');
      b.onclick = () => pick(t);
      $('cands').appendChild(b);
    }
  } catch (e) {
    setStatus(st, 'Mislukt: ' + (e as Error).message + ' (controleer je internetverbinding of vul titel + artiest in het zoekveld in)', 'err');
  }
  $btn('goBtn').disabled = false;
}

export function initResult(): void {
  renderRecent();
  $('clearHistory').onclick = () => {
    recent = [];
    store.set('recentTracks', []);
    renderRecent();
  };
  $('gtr').innerHTML = Object.entries(GTR)
    .map(([k, v]) => `<option value="${esc(k)}">${esc(v.name)}</option>`)
    .join('');
  // a stored key from another version or an edited store may not be a guitar any more
  const gtr: unknown = store.get('gtr', 'lp');
  $sel('gtr').value = typeof gtr === 'string' && Object.hasOwn(GTR, gtr) ? gtr : 'lp';
  $('live').onchange = () => dev().onLiveToggle();
  $('gtr').onchange = () => {
    store.set('gtr', $sel('gtr').value);
    if (app.cur && !$('result').hidden) show(analyse());
    else gtrNote();
  };
  $('cat').innerHTML = Object.entries(CATS)
    .map(([k, v]) => `<option value="${k}">${v}</option>`)
    .join('');
  $('searchForm').onsubmit = (event) => {
    event.preventDefault();
    void search();
  };
  $('saveBtn').onclick = () => {
    const cur = app.cur;
    if (!cur) return;
    const a = savedTones();
    a[savedKey(cur.artist, $sel('gtr').value)] = { category: $sel('cat').value, params: { ...vals } };
    store.set('artists', a);
    setStatus('sendStatus', 'Opgeslagen voor ' + cur.artist + ' met deze gitaar.', 'ok');
  };
  $('cat').addEventListener('change', () => {
    if (!app.cur || $('result').hidden) return;
    const c = $sel('cat').value;
    if (isCategory(c)) {
      fillVals(PRESET[c]);
      setOn(c);
      buildKnobs();
      gtrNote();
      fillRigSel();
    }
  });
}

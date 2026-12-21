// Search, the suggested tone card, tone type and guitar chips, and "Onthoud voor artiest" (remember for artist).

import { $, $btn, $in, $sel, esc, setStatus, store } from '../lib/dom.ts';
import { t } from '../i18n/index.ts';
import { dev, noteText, readyText } from '../devices/index.ts';
import { previewAmp } from '../devices/amplifi/fx100.ts';
import { fillRigSel } from '../devices/kemper.ts';
import { artistTags, findTracks, normUrl, spotifyTitle, type Track } from '../search.ts';
import { app, fxChosen, fxType, on, vals, type Song } from '../state.ts';
import { CATS, DEFAULT_GUITAR, EXAMPLES, GTR, isCategory, PRESET, REC, type Settings } from '../tone/data.ts';
import { addGuitar, cleanGuitars, guitarList, guitarOf, migrate, withoutGuitar, type OwnGuitar } from '../tone/guitars.ts';
import { FX_TYPES, G } from '../tone/params.ts';
import { cleanSaved, knobValues, savedKey, songKey, suggest, type SavedTone, type Suggestion } from '../tone/suggest.ts';
import { buildKnobs, initKnobHint } from './knobs.ts';
import { replay } from './motion.ts';

/** The user's own guitars (see guitars.ts). */
let own: OwnGuitar[] = [];

const fillVals = (src: Settings | null, useOffsets = true): void => {
  Object.assign(vals, knobValues(src, useOffsets ? guitarOf($sel('gtr').value, own).offsets : {}));
};
const setOn = (c: string): void => {
  for (const g in G) on[g] = isCategory(c) && REC[c].on.includes(g);
  // effect types only for blocks that are on: a block that stays off keeps whatever effect the rig has there
  for (const g in FX_TYPES) {
    fxType[g] = (isCategory(c) && on[g] && REC[c].types?.[g]) || 0;
    fxChosen[g] = false;
  }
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
  const g = guitarOf($sel('gtr').value, own);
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
  for (const [g, id] of Object.entries(j.types ?? {})) {
    fxType[g] = id;
    fxChosen[g] = true;
  }
  buildKnobs();
  gtrNote();
  $('result').hidden = false; // before fillRigSel: the automatic rig choice needs a suggestion on the page
  fillRigSel();
}

const suggestFor = (c: Song): Suggestion => suggest(c, cleanSaved(savedTones()[savedKey(c.artist, $sel('gtr').value)]), songTypes()[songKey(c)]);
const analyse = (): Suggestion => suggestFor(app.cur as NonNullable<typeof app.cur>);

/** A row in a list of songs: the title, and under it the artist and the tone type the app would suggest. The type
 *  is only named when it is known from what the row has (artist, genre), not when it would be a guess. */
function songRow(title: string, song: Song): [HTMLElement, HTMLElement] {
  const j = suggestFor(song);
  const b = document.createElement('b');
  b.textContent = title;
  const small = document.createElement('small');
  small.className = 'row2';
  small.textContent = [song.artist, !j.fallback && isCategory(j.category) ? CATS[j.category] : ''].filter(Boolean).join(' · ');
  return [b, small];
}

/** The tone type the user chose per song ("artist|song"), newest last; local only. */
const songTypes = (): Record<string, string> => {
  const raw: unknown = store.get('songTypes', {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, string>) : {};
};
function rememberType(category: string | null): void {
  if (!app.cur) return;
  const all = songTypes();
  delete all[songKey(app.cur)];
  if (category) all[songKey(app.cur)] = category;
  store.set('songTypes', Object.fromEntries(Object.entries(all).slice(-300)));
  renderRecent();
}

/** `tags` is missing when the lookup failed: the next pick asks MusicBrainz again. */
type Recent = { track: Track; tags?: string };
const saved = store.get<Recent[]>('recentTracks', JSON.parse($('offlineTracks').textContent || '[]') as Recent[]);
let recent = Array.isArray(saved) ? saved.filter(r => r?.track?.trackName && r.track.artistName).slice(0, 6) : [];

/** The song in Apple Music: its own page when the search gave one, else a search for it. */
const storeUrl = (tr: Track): string =>
  tr.trackViewUrl && /^https:\/\/(?:music|itunes)\.apple\.com\//i.test(tr.trackViewUrl)
    ? tr.trackViewUrl
    : 'https://music.apple.com/search?term=' + encodeURIComponent(tr.trackName + ' ' + tr.artistName);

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
  if (navigator.onLine) groups.push([outLink(storeUrl(track), t('src.appleMusic'))]);
  if (tags) groups.push([t('src.tags') + ' ', outLink('https://musicbrainz.org/', 'MusicBrainz'), ' (CC BY-NC-SA 3.0)']);
  else if (tags === null) groups.push([t('src.noTags')]);
  const note = $('srcNote');
  note.replaceChildren();
  groups.forEach((g, n) => note.append(...(n ? [' · '] : []), ...g));
  note.hidden = !groups.length;
}

const asSong = (track: Track, tags = ''): Song => ({ song: track.trackName, artist: track.artistName, genre: [track.primaryGenreName, tags].filter(Boolean).join(', '), year: track.year });

function renderRecent(): void {
  $('history').hidden = !recent.length;
  $('recent').replaceChildren();
  for (const { track, tags } of recent) {
    const li = document.createElement('li');
    li.className = 'recent';
    const cover = document.createElement('span');
    cover.className = 'cover';
    artwork(cover, track);
    const b = document.createElement('button');
    b.className = 'chip';
    b.append(...songRow(track.trackName, asSong(track, tags)));
    b.onclick = () => {
      if ($btn('goBtn').disabled) return;
      $in('term').value = track.trackName + ' – ' + track.artistName;
      void pick(track, tags);
    };
    li.append(cover, b);
    $('recent').append(li);
  }
}

/** One-tap examples: the genre is known, so no lookup is needed and they work offline. */
function renderExamples(): void {
  for (const e of EXAMPLES) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = e.song + ' – ' + e.artist;
    b.onclick = () => {
      if ($btn('goBtn').disabled) return;
      $in('term').value = b.textContent || '';
      void pick({ trackName: e.song, artistName: e.artist, primaryGenreName: e.genre, year: e.year }, '');
    };
    $('exampleChips').append(b);
  }
}

async function pick(hit: Track, cachedTags?: string): Promise<void> {
  $('cands').innerHTML = '';
  $btn('goBtn').disabled = true;
  $('aiStatus').textContent = t('search.genre');
  try {
    const looked = cachedTags ?? (await artistTags(hit.artistName));
    const tags = looked ?? '';
    const track: Track = { trackName: hit.trackName, artistName: hit.artistName, primaryGenreName: hit.primaryGenreName, artworkUrl100: hit.artworkUrl100, trackViewUrl: hit.trackViewUrl, year: hit.year };
    // a failed lookup is not remembered, so the next pick of this song asks again
    recent = [looked === null ? { track } : { track, tags }, ...recent.filter(r => r.track.trackName !== hit.trackName || r.track.artistName !== hit.artistName)].slice(0, 6);
    store.set('recentTracks', recent);
    renderRecent();
    $('art').replaceChildren();
    artwork($('art'), hit);
    app.cur = { song: hit.trackName, artist: hit.artistName, genre: [hit.primaryGenreName, tags].filter(Boolean).join(', '), year: hit.year };
    show(analyse());
    replay($('result'), 'enter');
    sourceNote(hit, looked);
    setStatus('aiStatus', readyText(), 'ok');
  } catch (e) {
    // whatever goes wrong, say so and leave the search usable
    console.error(e);
    setStatus('aiStatus', t('search.failed', { error: (e as Error).message }), 'err');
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
    setStatus(st, t('search.empty'), 'err');
    return;
  }
  if (!url && /^(?:https?:\/\/|spotify:|(?:open\.spotify\.com|spotify\.link)\/)/i.test(query)) {
    setStatus(st, t('search.badLink'), 'err');
    return;
  }
  if (!navigator.onLine) {
    setStatus(st, t('search.offline'), 'err');
    return;
  }
  $in('term').blur();
  $btn('goBtn').disabled = true;
  setStatus(st, t('search.looking'));
  const term = url ? await spotifyTitle(url) : query;
  if (!term) {
    setStatus(st, t('search.noTitle'), 'err');
    $btn('goBtn').disabled = false;
    return;
  }
  try {
    const res = await findTracks(term);
    if (!res.length) throw new Error(t('search.none', { term }));
    if (res.length === 1) return pick(res[0]);
    $(st).textContent = t('search.which');
    $('cands').innerHTML = '';
    for (const hit of res) {
      const b = document.createElement('button');
      b.className = 'alt';
      b.append(...songRow(hit.trackName, asSong(hit)));
      b.onclick = () => pick(hit);
      $('cands').appendChild(b);
    }
  } catch (e) {
    setStatus(st, t('search.failedNet', { error: (e as Error).message }), 'err');
  }
  $btn('goBtn').disabled = false;
}

/** Fills the guitar list and chooses `want`, or the default when it is not a guitar (any more). */
function fillGuitars(want: string): void {
  const list = guitarList(own);
  $('gtr').innerHTML = list.map(([k, name]) => `<option value="${esc(k)}">${esc(name)}</option>`).join('');
  $sel('gtr').value = list.some(([k]) => k === want) ? want : DEFAULT_GUITAR;
}

/** After a change to the user's guitars: store, list again and show the tone for the chosen one. */
function ownChanged(choose = $sel('gtr').value): void {
  store.set('guitars', own);
  fillGuitars(choose);
  renderOwn();
  $sel('gtr').dispatchEvent(new Event('change'));
}

const TRIMS = (): [number, string][] => [[-1, t('guitar.quieter')], [0, t('guitar.usual')], [1, t('guitar.louder')]];

function renderOwn(): void {
  const box = $('gtrList');
  box.replaceChildren();
  for (const g of own) {
    const row = document.createElement('div');
    row.className = 'gtrrow';
    const name = document.createElement('input');
    name.value = g.name;
    name.maxLength = 40;
    name.setAttribute('aria-label', t('guitar.nameLabel'));
    name.onchange = () => {
      g.name = name.value.trim().slice(0, 40) || GTR[g.base].name;
      ownChanged();
    };
    const base = document.createElement('select');
    base.setAttribute('aria-label', t('guitar.typeLabel', { name: g.name }));
    for (const [k, v] of Object.entries(GTR)) base.add(new Option(v.name, k, false, k === g.base));
    base.onchange = () => {
      g.base = base.value;
      ownChanged();
    };
    const trim = document.createElement('select');
    trim.setAttribute('aria-label', t('guitar.outputLabel', { name: g.name }));
    for (const [v, label] of TRIMS()) trim.add(new Option(label, String(v), false, v === g.trim));
    trim.onchange = () => {
      g.trim = +trim.value;
      ownChanged();
    };
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'alt';
    del.textContent = t('common.remove');
    del.setAttribute('aria-label', t('guitar.removeLabel', { name: g.name }));
    del.onclick = () => {
      if (!confirm(t('guitar.removeConfirm', { name: g.name }))) return;
      own = own.filter((x) => x !== g);
      store.set('artists', withoutGuitar(savedTones(), g.id));
      ownChanged();
    };
    row.append(name, base, trim, del);
    box.append(row);
  }
}

export function initResult(): void {
  initKnobHint();
  renderExamples();
  $('clearHistory').onclick = () => {
    recent = [];
    store.set('recentTracks', []);
    renderRecent();
  };
  // the guitars of earlier versions become the user's own, as far as something still refers to them
  const stored: unknown = store.get('gtr', DEFAULT_GUITAR);
  own = migrate(cleanGuitars(store.get('guitars', [])), stored, Object.keys(savedTones()));
  if (own.length !== cleanGuitars(store.get('guitars', [])).length) store.set('guitars', own);
  // a stored key from another version or an edited store may not be a guitar any more
  fillGuitars(typeof stored === 'string' ? stored : DEFAULT_GUITAR);
  renderOwn();
  renderRecent();
  $('gtrAdd').onclick = () => {
    own = addGuitar(own, own.find((g) => g.id === $sel('gtr').value)?.base ?? (Object.hasOwn(GTR, $sel('gtr').value) ? $sel('gtr').value : DEFAULT_GUITAR));
    ownChanged(own[own.length - 1].id);
    $('gtrList').querySelector<HTMLInputElement>('.gtrrow:last-child input')?.select();
  };
  $('live').onchange = () => dev().onLiveToggle();
  $('gtr').onchange = () => {
    store.set('gtr', $sel('gtr').value);
    renderRecent();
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
    const types = Object.fromEntries(Object.entries(fxType).filter(([g]) => fxChosen[g]));
    a[savedKey(cur.artist, $sel('gtr').value)] = { category: $sel('cat').value, params: { ...vals }, ...(Object.keys(types).length ? { types } : {}) };
    store.set('artists', a);
    rememberType(null); // the remembered tone carries the tone type now
    setStatus('sendStatus', t('save.done', { artist: cur.artist }), 'ok');
  };
  $('cat').addEventListener('change', () => {
    if (!app.cur || $('result').hidden) return;
    const c = $sel('cat').value;
    if (isCategory(c)) {
      rememberType(c);
      $('desc').textContent = t('save.ownType', { type: CATS[c] });
      fillVals(PRESET[c]);
      setOn(c);
      buildKnobs();
      gtrNote();
      fillRigSel();
    }
  });
}

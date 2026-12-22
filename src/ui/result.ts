// Search, the suggested tone card (tone type with previous and next, the guitar selector and its sheet), and "Onthoud
// voor artiest" (remember for artist).

import { $, $btn, $in, $sel, esc, setStatus, store } from '../lib/dom.ts';
import { t } from '../i18n/index.ts';
import { dev, noteText, readyText } from '../devices/index.ts';
import { previewAmp } from '../devices/amplifi/fx100.ts';
import { fillRigSel } from '../devices/kemper.ts';
import { artistTags, findTracks, normUrl, similarTracks, spotifyTitle, type Track } from '../search.ts';
import { app, fxChosen, fxType, on, vals, type Song } from '../state.ts';
import { onFor } from '../tone/chain.ts';
import { CATS, DEFAULT_GUITAR, EXAMPLES, GTR, isCategory, PRESET, REC, type Settings } from '../tone/data.ts';
import { addGuitar, cleanGuitars, guitarList, guitarOf, migrate, withoutGuitar, type OwnGuitar } from '../tone/guitars.ts';
import { FX_TYPES } from '../tone/params.ts';
import { cleanSaved, genreList, knobValues, pickupNote, recordingGear, savedKey, songKey, suggest, type SavedTone, type Suggestion } from '../tone/suggest.ts';
import { initAmps } from './amps.ts';
import { failMain, showFailure, type Failure } from './fail.ts';
import { buildKnobs, initKnobHint, knobsTurned } from './knobs.ts';
import { tintFromCover } from './tint.ts';
import { show as showView, wide } from './view.ts';
import { initPart, paintPart, rhythmSnap, rememberedPart, resetParts, switchPart } from './part.ts';
import { replay } from './motion.ts';
import { closeSheet, initSheets, openSheet } from './sheet.ts';

/** The user's own guitars (see guitars.ts). */
let own: OwnGuitar[] = [];

const fillVals = (src: Settings | null, useOffsets = true): void => {
  Object.assign(vals, knobValues(src, useOffsets ? guitarOf($sel('gtr').value, own).offsets : {}));
  // a device with the player's own amp shapes the values for it; a remembered tone was shaped when it was saved
  dev().fold?.(vals, useOffsets ? undefined : (src ?? undefined));
};
const setOn = (c: string): void => {
  Object.assign(on, onFor(c));
  // effect types only for blocks that are on: a block that stays off keeps whatever effect the rig has there
  for (const g in FX_TYPES) {
    fxType[g] = (isCategory(c) && on[g] && REC[c].types?.[g]) || 0;
    fxChosen[g] = false;
  }
};

/** Previous and next tone type: off at the ends of the list. */
function syncType(): void {
  const keys = Object.keys(CATS);
  const n = keys.indexOf($sel('cat').value);
  $btn('catPrev').disabled = n <= 0;
  $btn('catNext').disabled = n < 0 || n >= keys.length - 1;
}

function stepType(by: number): void {
  const keys = Object.keys(CATS);
  const to = keys[keys.indexOf($sel('cat').value) + by];
  if (!to || $sel('cat').disabled) return;
  $sel('cat').value = to;
  $sel('cat').dispatchEvent(new Event('change'));
}

function gtrNote(): void {
  const g = guitarOf($sel('gtr').value, own);
  const c = $sel('cat').value;
  $('gtrNote').innerHTML = '<span><b>' + esc(g.name) + ':</b> ' + esc(((isCategory(c) && g.pick[c]) || '') + ' ' + g.note) + '</span>';
  syncType();
  previewAmp(true);
}

const savedTones = (): Record<string, SavedTone> => {
  const raw: unknown = store.get('artists', {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, SavedTone>) : {};
};

/** Whether the tone type on the card is one the user is trying out, not a suggestion. Nothing is stored for it. */
let trying = false;

function show(j: Suggestion): void {
  trying = false;
  fillVals(j.params, !j.saved);
  $('songTitle').textContent = j.song || '?';
  $('songArtist').textContent = j.artist || '?';
  $('songArtist').hidden = $('songSep').hidden = !!j.typed;
  $('desc').textContent = j.description || '';
  const gear = recordingGear(j.gear);
  $('recGear').hidden = !gear;
  $('recText').textContent = [gear, pickupNote(j.gear, guitarOf($sel('gtr').value, own))].filter(Boolean).join(' ');
  $('fx').textContent = noteText();
  $sel('cat').value = Object.hasOwn(CATS, j.category) ? j.category : 'crunch';
  setOn($sel('cat').value);
  toneType();
  for (const [g, id] of Object.entries(j.types ?? {})) {
    fxType[g] = id;
    fxChosen[g] = true;
  }
  resetParts();
  buildKnobs();
  paintPart();
  switchPart(rememberedPart(), false);
  gtrNote();
  $('result').hidden = false; // before fillRigSel: the automatic rig choice needs a suggestion on the page
  fillRigSel();
}

/** The tone type in the header. */
const toneType = (): void => {
  const c = $sel('cat').value;
  $('toneType').textContent = isCategory(c) ? CATS[c] : '';
};

/** What the app suggests for a song; `own` false leaves out the tone type the user sent for it before. */
const suggestFor = (c: Song, own = true): Suggestion =>
  suggest(c, cleanSaved(savedTones()[savedKey(c.artist, $sel('gtr').value)]), own ? songTypes()[songKey(c)] : undefined);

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

/** The suggestion for the current song; `own` false leaves out the tone type the user sent for it before. */
const analyse = (own = true): Suggestion => suggestFor(app.cur as NonNullable<typeof app.cur>, own);

/** The tone type the user sent per song ("artist|song"), newest last; local only. */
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

/** After a send: the tone type that went out is the suggestion for this song next time. The type ToneMatch suggests
 *  by itself needs no note, which also keeps its exact values. */
export function keepType(): void {
  if (!app.cur || $('result').hidden) return;
  const c = $sel('cat').value;
  rememberType(c === analyse(false).category ? null : c);
  settled();
}

/** The type on the card was just sent or remembered: when it is the suggestion now, the card says so. */
function settled(): void {
  const now = analyse();
  if (!trying || now.category !== $sel('cat').value) return;
  trying = false;
  $('desc').textContent = now.description;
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
function artwork(container: HTMLElement, track: Track): string | undefined {
  const url = track.artworkUrl100;
  if (!url || !/^https:\/\/is[0-9]+(?:-ssl)?\.mzstatic\.com\//i.test(url) || !navigator.onLine) return;
  const img = new Image();
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  const link = outLink(storeUrl(track), '');
  link.tabIndex = -1; // the text link next to it goes to the same page
  img.onerror = () => link.remove();
  img.src = url.replace('/100x100bb.', '/300x300bb.'); // the header shows it larger than the search result's size
  link.append(img);
  container.prepend(link);
  return url;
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

const asSong = (track: Track, tags = ''): Song => ({ song: track.trackName, artist: track.artistName, genre: genreList(track.primaryGenreName ?? '', tags), year: track.year });

/** Whether this song is the one on the card: a tap on it goes back to the card, with the changes the player made. */
const onCard = (song: Song): boolean => !!app.cur && !$('result').hidden && songKey(app.cur) === songKey(song);

function renderRecent(): void {
  $('history').hidden = !recent.length;
  $('recent').replaceChildren();
  for (const { track, tags } of recent) {
    const li = document.createElement('li');
    li.className = 'recent';
    const cover = document.createElement('span');
    cover.className = 'cover';
    cover.setAttribute('aria-hidden', 'true');
    const covered = artwork(cover, track);
    const b = document.createElement('button');
    b.className = 'chip';
    b.append(...songRow(track.trackName, asSong(track, tags)));
    b.onclick = () => {
      if ($btn('goBtn').disabled) return;
      // without tags the lookup failed: next to the card a tap tries that again, unless a knob was turned
      if ((tags !== undefined || !wide() || knobsTurned()) && onCard(asSong(track))) return showView('tone');
      markCand(null);
      $in('term').value = track.trackName + ' – ' + track.artistName;
      void pick(track, tags);
    };
    li.append(cover, b);
    if (covered) {
      const store = outLink(storeUrl(track), 'Apple Music');
      store.className = 'store';
      store.setAttribute('aria-label', 'Apple Music: ' + track.trackName);
      li.append(store);
    }
    $('recent').append(li);
  }
}

/** One-tap examples: the genre is known, so no lookup is needed and they work offline. */
function renderExamples(): void {
  for (const e of EXAMPLES) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = e.song;
    b.title = e.artist;
    b.onclick = () => {
      if ($btn('goBtn').disabled) return;
      if (onCard(e)) return showView('tone');
      markCand(null);
      $in('term').value = e.song + ' – ' + e.artist;
      // picked from a search before: that entry has the cover and the tags
      const known = recent.find((r) => songKey(asSong(r.track)) === songKey(e));
      void pick(known?.track ?? { trackName: e.song, artistName: e.artist, primaryGenreName: e.genre, year: e.year }, known ? known.tags : '');
    };
    $('exampleChips').append(b);
  }
}

/** Marks the candidate that is on screen, or none. */
const markCand = (chosen: Element | null): void => {
  for (const b of $('cands').children) b.setAttribute('aria-current', String(b === chosen));
};

async function pick(hit: Track, cachedTags?: string): Promise<void> {
  newSearch();
  if (!wide()) $('cands').innerHTML = ''; // two panes keep the list next to the tone
  $btn('goBtn').disabled = true;
  $('aiStatus').textContent = t('search.genre');
  try {
    const looked = cachedTags ?? (await artistTags(hit.artistName));
    while (sending()) await new Promise((r) => setTimeout(r, 200)); // a send started during the lookup: the card stays as it is until it ends
    const tags = looked ?? '';
    const track: Track = { trackName: hit.trackName, artistName: hit.artistName, primaryGenreName: hit.primaryGenreName, artworkUrl100: hit.artworkUrl100, trackViewUrl: hit.trackViewUrl, year: hit.year };
    // a failed lookup is not remembered, so the next pick of this song asks again
    recent = [looked === null ? { track } : { track, tags }, ...recent.filter(r => r.track.trackName !== hit.trackName || r.track.artistName !== hit.artistName)].slice(0, 6);
    store.set('recentTracks', recent);
    renderRecent();
    $('art').replaceChildren();
    const shown = artwork($('art'), hit);
    app.cur = asSong(hit, tags);
    const cur = app.cur;
    tintFromCover($('songhead'), shown, () => app.cur === cur);
    show(analyse());
    showView('tone');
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

/** Counts searches and picks: what an earlier one still looks up is not shown any more. */
let turn = 0;
function newSearch(): number {
  $('searchFail').hidden = true;
  return ++turn;
}

/** The candidates: a tap shows the tone for that song. */
function listTracks(tracks: Track[]): void {
  $('cands').innerHTML = '';
  for (const hit of tracks) {
    const b = document.createElement('button');
    b.className = 'alt';
    b.append(...songRow(hit.trackName, asSong(hit)));
    b.onclick = () => {
      if ($btn('goBtn').disabled || b.getAttribute('aria-current') === 'true') return; // it is on screen: keep the player's changes
      markCand(b);
      return pick(hit);
    };
    $('cands').appendChild(b);
  }
}

/** A tone without a song from the search: the card for what was typed, with the tone type list ready to choose from.
 *  What was typed stands in for the artist too, so an artist ToneMatch knows still gives its tone. */
function ownType(typed: string): void {
  if ($btn('goBtn').disabled || sending()) return;
  newSearch();
  $('cands').innerHTML = '';
  setStatus('aiStatus', '');
  const name = typed || t('search.own');
  app.cur = { song: name, artist: name, genre: '', typed: true };
  $('art').replaceChildren();
  tintFromCover($('songhead'), undefined, () => false);
  $('srcNote').hidden = true;
  show(analyse());
  showView('tone');
  replay($('result'), 'enter');
  $sel('cat').focus();
}

/** The search did not give a song. `typed` is empty for a link, which says nothing about the song. */
function searchFailed(why: 'none' | 'offline' | 'unreachable', term: string, typed: string, refocus: boolean): void {
  const pickType: Failure['main'] = [t('fail.pick'), () => ownType(typed)];
  const card = $('searchFail');
  setStatus('aiStatus', '');
  showFailure(card, why === 'none'
    ? {
        kind: 'none', icon: 'search', title: t('fail.none'), text: t('search.none', { term }), main: pickType,
        more: { title: t('fail.tips'), lines: [t('fail.tip1'), t('fail.tip2'), t('fail.tip3')] },
      }
    : { kind: 'partly', icon: 'offline', title: t(`fail.${why}`), text: t(`fail.${why}Text`), main: [t('fail.retry'), () => void search()], others: [pickType] });
  if (refocus) failMain(card)?.focus({ preventScroll: true });
}

async function search(): Promise<void> {
  if ($btn('goBtn').disabled) return;
  const refocus = $('searchFail').contains(document.activeElement); // "Try again" goes away with its card
  const mine = newSearch();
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
    searchFailed('offline', query, url ? '' : query, refocus);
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
    if (!res.length) {
      searchFailed('none', term, term, refocus);
      $btn('goBtn').disabled = false;
      const similar = await similarTracks(term);
      if (mine !== turn || !similar.length) return;
      $(st).textContent = t('search.didYouMean');
      listTracks(similar);
      return;
    }
    if (res.length === 1) return pick(res[0]);
    $(st).textContent = t('search.which');
    listTracks(res);
    if (refocus) $('cands').querySelector('button')?.focus();
  } catch (e) {
    console.warn(e);
    searchFailed('unreachable', term, url ? '' : query, refocus);
  }
  $btn('goBtn').disabled = false;
}

/** Fills the guitar selector, the player's own guitars first, and chooses `want`, or the default when it is not a
 *  guitar (any more). */
function fillGuitars(want: string): void {
  const list = guitarList(own);
  const options = (from: number, to?: number) => list.slice(from, to).map(([k, name]) => `<option value="${esc(k)}">${esc(name)}</option>`).join('');
  $('gtr').innerHTML = own.length
    ? `<optgroup label="${esc(t('guitar.mineTitle'))}">${options(0, own.length)}</optgroup><optgroup label="${esc(t('guitar.types'))}">${options(own.length)}</optgroup>`
    : options(0);
  $sel('gtr').value = list.some(([k]) => k === want) ? want : DEFAULT_GUITAR;
}

/** A send locks the guitar selector: the guitar sheet changes nothing while it runs. */
const sending = (): boolean => $sel('gtr').disabled;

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
  $('gtrMine').hidden = !own.length;
  $('gtrEdit').hidden = !own.length;
  for (const g of own) {
    const row = document.createElement('div');
    row.className = 'gtrrow';
    const name = document.createElement('input');
    name.value = g.name;
    name.maxLength = 40;
    name.setAttribute('aria-label', t('guitar.nameLabel'));
    name.onchange = () => {
      if (sending()) return renderOwn();
      g.name = name.value.trim().slice(0, 40) || GTR[g.base].name;
      ownChanged();
    };
    const base = document.createElement('select');
    base.setAttribute('aria-label', t('guitar.typeLabel', { name: g.name }));
    for (const [k, v] of Object.entries(GTR)) base.add(new Option(v.name, k, false, k === g.base));
    base.onchange = () => {
      if (sending()) return renderOwn();
      g.base = base.value;
      ownChanged();
    };
    const trim = document.createElement('select');
    trim.setAttribute('aria-label', t('guitar.outputLabel', { name: g.name }));
    for (const [v, label] of TRIMS()) trim.add(new Option(label, String(v), false, v === g.trim));
    trim.onchange = () => {
      if (sending()) return renderOwn();
      g.trim = +trim.value;
      ownChanged();
    };
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'alt';
    del.textContent = t('common.remove');
    del.setAttribute('aria-label', t('guitar.removeLabel', { name: g.name }));
    del.onclick = () => {
      if (sending() || !confirm(t('guitar.removeConfirm', { name: g.name }))) return;
      own = own.filter((x) => x !== g);
      store.set('artists', withoutGuitar(savedTones(), g.id));
      ownChanged();
    };
    row.append(name, base, trim, del);
    box.append(row);
  }
}

/** Remembers the knobs for this artist and guitar. */
export function saveTone(): void {
  const cur = app.cur;
  if (!cur) return;
  const a = savedTones();
  const rhythm = rhythmSnap(); // a remembered tone is the rhythm part, whichever part is shown
  const types = Object.fromEntries(Object.entries(rhythm.fxType).filter(([g]) => rhythm.fxChosen[g]));
  a[savedKey(cur.artist, $sel('gtr').value)] = { category: $sel('cat').value, params: { ...rhythm.vals }, ...(Object.keys(types).length ? { types } : {}) };
  store.set('artists', a);
  rememberType(null); // the remembered tone carries the tone type now
  settled();
  setStatus('sendStatus', t('save.done', { artist: cur.artist }), 'ok');
}

export function initResult(): void {
  initSheets();
  initKnobHint();
  const refill = (): void => {
    if (app.cur && !$('result').hidden) show(analyse());
  };
  initAmps(refill);
  document.addEventListener('tonematch:refill', refill);
  initPart();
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
  // Add guitar: a sheet with a name and a pickup type, starting from the guitar chosen now
  for (const [k, v] of Object.entries(GTR)) $sel('gtrBase').add(new Option(v.name, k));
  const openGuitars = (part: 'add' | 'list') => {
    const chosen = $sel('gtr').value;
    $sel('gtrBase').value = own.find((g) => g.id === chosen)?.base ?? (Object.hasOwn(GTR, chosen) ? chosen : DEFAULT_GUITAR);
    $in('gtrName').value = '';
    $in('gtrName').placeholder = addGuitar(own).at(-1)?.name ?? '';
    openSheet('guitar', part);
  };
  $('gtrAdd').onclick = () => openGuitars('add');
  $('gtrEdit').onclick = () => openGuitars('list');
  $('gtrForm').onsubmit = (event) => {
    event.preventDefault();
    if (sending()) return;
    own = addGuitar(own, $sel('gtrBase').value);
    const g = own[own.length - 1];
    g.name = $in('gtrName').value.trim().slice(0, 40) || g.name;
    ownChanged(g.id);
    closeSheet();
  };
  $('catPrev').onclick = () => stepType(-1);
  $('catNext').onclick = () => stepType(1);
  $('cat').addEventListener('change', syncType);
  $('live').onchange = () => dev().onLiveToggle();
  $('gtr').onchange = () => {
    store.set('gtr', $sel('gtr').value);
    renderRecent();
    if (!app.cur || $('result').hidden) return gtrNote();
    const tried = trying ? $sel('cat').value : '';
    show(analyse());
    if (!tried) return;
    $sel('cat').value = tried;
    $sel('cat').dispatchEvent(new Event('change'));
  };
  $('cat').innerHTML = Object.entries(CATS)
    .map(([k, v]) => `<option value="${k}">${v}</option>`)
    .join('');
  syncType();
  $('searchForm').onsubmit = (event) => {
    event.preventDefault();
    void search();
  };
  $('saveBtn').onclick = saveTone;
  $('cat').addEventListener('change', () => {
    if (!app.cur || $('result').hidden) return;
    const c = $sel('cat').value;
    if (isCategory(c)) {
      // back to a suggested type: its exact values, not the type's average ones
      const suggested = [analyse(), analyse(false)].find((s) => s.category === c);
      if (suggested) return show(suggested);
      trying = true;
      $('desc').textContent = t('save.trying', { type: CATS[c] });
      const part = rememberedPart();
      fillVals(PRESET[c]);
      setOn(c);
      toneType();
      resetParts();
      buildKnobs();
      paintPart();
      switchPart(part, false);
      gtrNote();
      fillRigSel();
    }
  });
}

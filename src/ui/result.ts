// Search and the tone card: the suggested or the saved tone, its tone type with previous and next, and the guitar
// selector with its sheet. Saving is in save-sheet.ts, the list of saved tones in library.ts.

import { $, $btn, $in, $sel, esc, setStatus, store } from '../lib/dom.ts';
import badgeEn from '../badges/apple-music-english.svg';
import badgeNl from '../badges/apple-music-dutch.svg';
import { getLang, t } from '../i18n/index.ts';
import { deviceName, dev, noteText, readyText } from './devices/index.ts';
import { previewAmp } from './devices/fx100.ts';
import { fillRigSel } from './devices/kemper.ts';
import { artistTags, findTracks, normUrl, similarTracks, spotifyTitle, type Track } from '../search.ts';
import { app, fxChosen, fxType, on, vals, type Song } from '../state.ts';
import { onFor } from '../tone/chain.ts';
import { CATS, DEFAULT_GUITAR, EXAMPLES, GTR, isCategory, PRESET, REC, type Settings } from '../tone/data.ts';
import { addGuitar, cleanGuitars, guitarList, guitarOf, migrate, withoutGuitar, type OwnGuitar } from '../tone/guitars.ts';
import { findTone, sameSound, type LibraryTone } from '../tone/library.ts';
import { FX_TYPES } from '../tone/params.ts';
import { genreList, knobValues, pickupNote, recordingGear, songKey, suggest, type SavedTone, type Suggestion } from '../tone/suggest.ts';
import { initAmps } from './amps.ts';
import { failMain, showFailure, type Failure } from './fail.ts';
import { buildKnobs, initKnobHint, knobsTurned } from './knobs.ts';
import { tintFromCover } from './tint.ts';
import { playing, show as showView, wide } from './view.ts';
import { initPart, paintPart, rhythmSnap, rememberedPart, resetParts, switchPart } from './part.ts';
import { replay } from './motion.ts';
import { loadTones, OLD_KEY, setTones, tones } from './saved.ts';
import { openLink } from './share.ts';
import { closeSheet, initSheets, openedSheet, openSheet } from './sheet.ts';

/** The user's own guitars (see guitars.ts). */
let own: OwnGuitar[] = [];
export const ownGuitars = (): OwnGuitar[] => own;
export const guitarName = (id: string): string => guitarOf(id, own).name;
/** The pickups of the chosen guitar. */
export const pickupNow = () => guitarOf($sel('gtr').value, own).pickup;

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

/** The saved tone the card was opened with from the list, which can be one its song would not get by itself (another
 *  device, or a copy). Undefined: the song gets its own (findTone). */
let picked: LibraryTone | undefined;
/** The player asked for the suggestion of a song that has a saved tone. */
let plain = false;
/** The saved tone on the card, until another tone type, song or guitar. */
let shown: LibraryTone | undefined;
/** Id of the saved tone that was on the card and is not in the list any more; it comes back with an undo. */
let removed = '';
export const shownTone = (): LibraryTone | undefined => shown;

/** The saved tone for the song on the card, also while its suggestion is shown. */
const toneForCard = (): LibraryTone | undefined => picked ?? (app.cur ? findTone(tones(), app.cur, $sel('gtr').value, dev().id) : undefined);

/** The tone on the card as it would be saved: the rhythm part, whichever part is shown. */
export function toneNow(): SavedTone {
  const rhythm = rhythmSnap();
  const types = Object.fromEntries(Object.entries(rhythm.fxType).filter(([g]) => rhythm.fxChosen[g]));
  return { category: $sel('cat').value, params: { ...rhythm.vals }, ...(Object.keys(types).length ? { types } : {}) };
}

/** What a saved tone is for, and where it differs from what TonePair would suggest. */
function savedLine(tone: LibraryTone): string {
  const facts = { artist: tone.artist, guitar: guitarName(tone.guitar), device: deviceName(tone.device) };
  const line = t(tone.scope === 'song' ? (tone.device ? 'saved.forSong' : 'saved.forSongAny') : tone.device ? 'saved.forArtist' : 'saved.forArtistAny', facts);
  const cur = app.cur;
  if (!cur || dev().adapts?.()) return line; // values shaped for the player's own amp do not compare
  const j = suggest(cur, undefined, songTypes()[songKey(cur)]);
  if (j.category !== tone.category) return line + ' ' + t('saved.otherType', { type: isCategory(j.category) ? CATS[j.category] : j.category });
  const suggested = knobValues(j.params, guitarOf(tone.guitar, own).offsets);
  const knobs = Object.values(dev().groups()).flatMap((g) => Object.entries(g.p));
  const off = knobs.filter(([k]) => k in tone.params && k in suggested && Math.abs(tone.params[k] - suggested[k]) > 0.05).map(([, p]) => p[1]);
  if (!off.length) return line;
  return line + ' ' + (off.length > 3 ? t('saved.diffMany', { n: off.length }) : t('saved.diff', { list: off.join(', ') }));
}

/** The header and the save button for the saved tone on the card, or for a suggestion. */
function paintSaved(): void {
  $('songhead').classList.toggle('saved', !!shown);
  $('eyebrow').textContent = t(shown ? 'saved.eyebrow' : 'result.eyebrow');
  const other = !shown && toneForCard();
  $('savedToggle').hidden = !shown && !other && !removed;
  $('savedToggle').textContent = t(shown || !other ? 'saved.showSuggestion' : 'saved.showMine');
  paintSave();
}

/** The save button says "Saved" while the card holds a saved tone without changes. */
export function paintSave(): void {
  const saved = !!shown && !$('result').hidden && sameSound({ ...shown, params: { ...toneNow().params, ...shown.params } }, toneNow());
  const b = $('saveBtn');
  if (b.classList.contains('saved') !== saved) b.classList.toggle('saved', saved);
  $('saveT').hidden = !saved;
  const label = t(saved ? 'save.saved' : 'save.btn');
  b.setAttribute('aria-label', label);
  b.title = label;
}

/** After saving: the card holds this saved tone now, with the knobs as they are. */
export function tonesSaved(tone: LibraryTone): void {
  picked = shown = tone;
  plain = trying = looking = false;
  removed = '';
  rememberType(null); // the saved tone carries the tone type now
  $('desc').textContent = savedLine(tone);
  paintSaved();
}

/** The list changed. The knobs stay as they are, also when the tone on the card was removed. */
function tonesChanged(): void {
  const now = tones();
  picked = picked && now.find((x) => x.id === picked!.id);
  const was = shown;
  shown = now.find((x) => x.id === (was?.id ?? removed));
  if (was && !shown) removed = was.id;
  if (app.cur && !$('result').hidden) {
    if (shown) $('desc').textContent = savedLine(shown);
    else if (was) $('desc').textContent = t('saved.removed');
    paintSaved();
  }
  renderRecent();
  document.dispatchEvent(new Event('tonepair:tones'));
}

/** Another device was chosen: whether the card should show another tone for it. */
export function deviceChanged(): boolean {
  renderRecent();
  document.dispatchEvent(new Event('tonepair:tones'));
  if (picked?.device && picked.device !== dev().id) picked = undefined;
  if (!app.cur || $('result').hidden) return false;
  if (plain) {
    paintSaved();
    return false;
  }
  return toneForCard()?.id !== shown?.id && !trying;
}

/** Whether the tone type on the card is one the user is trying out, not a suggestion. Nothing is stored for it. */
let trying = false;
/** The card shows somebody else's tone (a link): sending it does not make it the suggestion or the player's own. */
let looking = false;

function show(j: Suggestion): void {
  trying = looking = false;
  shown = j.saved ? toneForCard() : undefined;
  removed = '';
  fillVals(j.params, !j.saved);
  $('songTitle').textContent = j.song || '?';
  $('songArtist').textContent = j.artist || '?';
  $('songArtist').hidden = $('songSep').hidden = !!j.typed;
  $('desc').textContent = describe(j);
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
  paintSaved();
  fillRigSel();
}

/** The tone type in the header. */
const toneType = (): void => {
  const c = $sel('cat').value;
  $('toneType').textContent = isCategory(c) ? CATS[c] : '';
};

const describe = (j: Suggestion): string => (j.saved && shown ? savedLine(shown) : j.description || '');

/** What the app suggests for a song: its saved tone first. */
const suggestFor = (c: Song): Suggestion =>
  suggest(c, findTone(tones(), c, $sel('gtr').value, dev().id), songTypes()[songKey(c)]);

/** The tone type the app would suggest: only named when it is known (artist, genre), '' when it would be a guess. */
function knownType(song: Song): string {
  const j = suggestFor(song);
  return !j.fallback && isCategory(j.category) ? CATS[j.category] : '';
}

/** A row in a list of songs: the title, and under it the artist and the tone type, when it is known. */
function songRow(title: string, song: Song): [HTMLElement, HTMLElement] {
  const b = document.createElement('b');
  b.textContent = title;
  const small = document.createElement('small');
  small.className = 'row2';
  small.textContent = [song.artist, knownType(song)].filter(Boolean).join(' · ');
  return [b, small];
}

/** The suggestion for the current song; `own` false leaves out the tone type the user sent for it before. */
const analyse = (own = true): Suggestion => {
  const cur = app.cur as NonNullable<typeof app.cur>;
  return suggest(cur, plain ? undefined : toneForCard(), own ? songTypes()[songKey(cur)] : undefined);
};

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

/** After a send: the tone type that went out is the suggestion for this song next time. The type TonePair suggests
 *  by itself needs no note, which also keeps its exact values. */
export function keepType(): void {
  if (!app.cur || $('result').hidden || looking) return;
  const c = $sel('cat').value;
  rememberType(c === analyse(false).category ? null : c);
  settled();
}

/** The type on the card was just sent or remembered: when it is the suggestion now, the card says so. */
function settled(): void {
  const now = analyse();
  if (!trying || now.category !== $sel('cat').value) return;
  trying = false;
  shown = now.saved ? toneForCard() : undefined;
  $('desc').textContent = describe(now);
  paintSaved();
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

/** The cover of the chosen song, a link to its store page. Apple's terms for search artwork ask for a store badge next
 *  to a cover, so only the card (sourceNote() adds the badge) and the song that was heard (hear.ts) have one: lists show no artwork. */
export function artwork(container: HTMLElement, track: Track): string | undefined {
  const url = track.artworkUrl100;
  if (!url || !/^https:\/\/is[0-9]+(?:-ssl)?\.mzstatic\.com\//i.test(url) || !navigator.onLine) return;
  const img = new Image();
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  const link = outLink(storeUrl(track), '');
  link.tabIndex = -1; // the badge next to it goes to the same page
  img.onerror = () => link.remove();
  img.src = url.replace('/100x100bb.', '/300x300bb.'); // the header shows it larger than the search result's size
  link.append(img);
  container.prepend(link);
  return url;
}

/** Apple's own badge (src/badges), unchanged, as a link to the song. */
export function storeBadge(track: Track): HTMLAnchorElement {
  const a = outLink(storeUrl(track), '');
  a.className = 'badge';
  const img = new Image();
  img.alt = t('src.appleMusic');
  img.src = getLang() === 'nl' ? badgeNl : badgeEn;
  a.append(img);
  return a;
}

/** Under the song: where the cover and the genre tags come from, as their terms ask. */
function sourceNote(track: Track, tags: string | null): void {
  const groups: (Node | string)[][] = [];
  if (tags) groups.push([t('src.tags') + ' ', outLink('https://musicbrainz.org/', 'MusicBrainz'), ' (CC BY-NC-SA 3.0)']);
  else if (tags === null) groups.push([t('src.noTags')]);
  const note = $('srcNote');
  note.replaceChildren();
  groups.forEach((g, n) => note.append(...(n ? [' · '] : []), ...g));
  $('storeBadge').replaceChildren(...(navigator.onLine ? [storeBadge(track)] : []));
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
    if (findTone(tones(), asSong(track), $sel('gtr').value, dev().id)) {
      const mark = document.createElement('span');
      mark.className = 'mark';
      mark.setAttribute('role', 'img');
      mark.setAttribute('aria-label', t('saved.mark'));
      li.append(mark);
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

/** The song that was looked up is not shown: the search is ready for another. */
function abandoned(): void {
  $btn('goBtn').disabled = false;
  setStatus('aiStatus', '');
}

async function pick(hit: Track, cachedTags?: string, tone?: LibraryTone): Promise<void> {
  if (playing()) return abandoned(); // a search that ends while a setlist is played
  newSearch();
  if (!wide()) $('cands').innerHTML = ''; // two panes keep the list next to the tone
  $btn('goBtn').disabled = true;
  $('aiStatus').textContent = t('search.genre');
  try {
    const looked = cachedTags ?? (await artistTags(hit.artistName));
    // a send started during the lookup, or the save sheet was opened: the card stays as it is until that is done
    while (sending() || openedSheet() === 'save') await new Promise((r) => setTimeout(r, 200));
    if (playing()) return abandoned();
    const tags = looked ?? '';
    const track: Track = { trackName: hit.trackName, artistName: hit.artistName, primaryGenreName: hit.primaryGenreName, artworkUrl100: hit.artworkUrl100, trackViewUrl: hit.trackViewUrl, year: hit.year };
    // a failed lookup is not remembered, so the next pick of this song asks again
    recent = [looked === null ? { track } : { track, tags }, ...recent.filter(r => r.track.trackName !== hit.trackName || r.track.artistName !== hit.artistName)].slice(0, 6);
    store.set('recentTracks', recent);
    renderRecent();
    $('art').replaceChildren();
    const shown = artwork($('art'), hit);
    app.cur = asSong(hit, tags);
    choose(tone);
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

/** Another song on the card, with the saved tone it was opened with, if any, and the guitar of that tone. */
function choose(tone?: LibraryTone, playWith?: string): void {
  const guitar = playWith ?? tone?.guitar;
  picked = tone;
  plain = false;
  if (guitar === undefined || $sel('gtr').value === guitar || !guitarList(own).some(([id]) => id === guitar)) return;
  $sel('gtr').value = guitar;
  if (playWith === undefined) store.set('gtr', guitar); // in a setlist only while it plays
  renderRecent();
}

/** Shows a saved tone on the card, as a recent song would be. Nothing is sent. `asSaved`: with the values and the part it
 *  was saved with, also when it is open and the player changed it. */
export async function openTone(tone: LibraryTone, asSaved = false): Promise<void> {
  if ($btn('goBtn').disabled || sending()) return;
  if (!asSaved && shown?.id === tone.id && !$('result').hidden) return showView('tone'); // it is open: keep the player's changes
  markCand(null);
  if (tone.scope === 'artist') showTyped({ song: tone.artist, artist: tone.artist, genre: tone.genre ?? '', typed: true }, tone);
  else await openSong(tone);
  if (asSaved && shown?.id === tone.id && !sending()) switchPart('rhythm', false, false);
}

/** Puts a tone on the card that is not saved, with the guitar the player has now. Saving it is the player's choice. */
export async function lookAtTone(tone: LibraryTone): Promise<void> {
  await openTone({ ...tone, guitar: $sel('gtr').value }, true);
  if (shown?.id !== tone.id) return;
  picked = shown = undefined;
  trying = looking = true; // the card keeps these values: they are not the suggestion
  $('desc').textContent = t('shared.look');
  paintSaved();
}

async function openSong(tone: LibraryTone): Promise<void> {
  const known = recent.find((r) => songKey(asSong(r.track)) === songKey({ ...tone, genre: '' }));
  await (known
    ? pick(known.track, known.tags, tone)
    : pick({ trackName: tone.song, artistName: tone.artist, primaryGenreName: tone.genre ?? '', year: tone.year }, tone.genre ? '' : undefined, tone));
}

/** The songs of "Recently picked", for "Add a song" in a setlist. */
export const recentSongs = (): Song[] => recent.map(({ track, tags }) => asSong(track, tags));

/** Puts a song of a setlist on the card: with its saved tone, or the suggestion for `guitar`. The card itself is not in
 *  view then, and nothing is looked up, so it also works without a connection. Nothing is sent. The player's own choice
 *  of guitar stays stored: play.ts puts it back at the end. */
export function playSong(cur: Song, tone: LibraryTone | undefined, guitar: string): void {
  markCand(null);
  putTyped(cur, tone, guitar);
  switchPart('rhythm', false, false); // the part a saved tone is for; the view has no switch for it
}

/** For the song the app heard (hear.ts): its tone type, and its tone on the card, as a search result would get. */
export const typeName = (track: Track): string => knownType(asSong(track));
export function pickHeard(track: Track): void {
  if ($btn('goBtn').disabled) return;
  if (onCard(asSong(track))) return showView('tone');
  markCand(null);
  $in('term').value = track.trackName + ' – ' + track.artistName;
  // picked before: that entry has the year and the tags
  const known = recent.find((r) => songKey(asSong(r.track)) === songKey(asSong(track)));
  void (known ? pick(known.track, known.tags) : pick(track));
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
 *  What was typed stands in for the artist too, so an artist TonePair knows still gives its tone. */
function ownType(typed: string): void {
  if ($btn('goBtn').disabled || sending()) return;
  newSearch();
  $('cands').innerHTML = '';
  setStatus('aiStatus', '');
  const name = typed || t('search.own');
  showTyped({ song: name, artist: name, genre: '', typed: true });
  $sel('cat').focus();
}

/** The card without a song from the search: a tone type the player picks, or a saved tone for every song by an artist. */
function showTyped(cur: Song, tone?: LibraryTone): void {
  putTyped(cur, tone);
  showView('tone');
  replay($('result'), 'enter');
}

function putTyped(cur: Song, tone?: LibraryTone, guitar?: string): void {
  newSearch();
  app.cur = cur;
  choose(tone, guitar);
  $('art').replaceChildren();
  tintFromCover($('songhead'), undefined, () => false);
  $('srcNote').hidden = true;
  $('storeBadge').replaceChildren();
  show(analyse());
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
  if (openLink(query)) {
    $in('term').value = '';
    return;
  }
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
export const sending = (): boolean => $sel('gtr').disabled;

/** After a change to the user's guitars: store, list again and show the tone for the chosen one. */
function ownChanged(choose = $sel('gtr').value): void {
  store.set('guitars', own);
  fillGuitars(choose);
  renderOwn();
  $sel('gtr').dispatchEvent(new Event('change'));
}

/** The guitars after an import added some. */
export function setGuitars(next: OwnGuitar[]): void {
  if (next === own) return;
  own = next;
  store.set('guitars', own);
  const chosen = $sel('gtr').value;
  fillGuitars(chosen);
  renderOwn();
}

/** The tones of earlier versions, by "artist|guitar". */
const oldTones = (): Record<string, unknown> => {
  const raw: unknown = store.get(OLD_KEY, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
};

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
      store.set(OLD_KEY, withoutGuitar(oldTones(), g.id));
      setTones(tones().filter((x) => x.guitar !== g.id));
      ownChanged();
    };
    row.append(name, base, trim, del);
    box.append(row);
  }
}

export function initResult(): void {
  initSheets();
  initKnobHint();
  const refill = (): void => {
    if (app.cur && !$('result').hidden) show(analyse());
  };
  initAmps(refill);
  document.addEventListener('tonepair:refill', refill);
  initPart();
  renderExamples();
  $('clearHistory').onclick = () => {
    recent = [];
    store.set('recentTracks', []);
    renderRecent();
  };
  loadTones([...recent.map((r) => r.track.artistName), ...EXAMPLES.map((e) => e.artist)], tonesChanged);
  // the guitars of earlier versions become the user's own, as far as something still refers to them
  const stored: unknown = store.get('gtr', DEFAULT_GUITAR);
  own = migrate(cleanGuitars(store.get('guitars', [])), stored, [...Object.keys(oldTones()), ...tones().map((x) => '|' + x.guitar)]);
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
    if (picked && picked.guitar !== $sel('gtr').value) picked = undefined;
    plain = false;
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
  $('savedToggle').onclick = () => {
    if (!app.cur || sending()) return;
    plain = !!shown;
    show(analyse());
  };
  // turning a knob or choosing an effect type changes whether the card still holds the saved tone
  // (captured: a knob's own input event does not bubble; after its handler, which sets the value)
  for (const kind of ['input', 'change']) $('groups').addEventListener(kind, () => { if (shown) setTimeout(paintSave); }, true);
  $('cat').addEventListener('change', () => {
    if (!app.cur || $('result').hidden) return;
    const c = $sel('cat').value;
    if (isCategory(c)) {
      // back to a suggested type: its exact values, not the type's average ones
      const suggested = [analyse(), analyse(false)].find((s) => s.category === c);
      if (suggested) return show(suggested);
      trying = true;
      looking = false;
      shown = undefined;
      removed = '';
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
      paintSaved();
    }
  });
}

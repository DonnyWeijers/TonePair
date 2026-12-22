// The setlists: the list on the second tab of "My tones", one setlist to edit (its name, the order, the songs) and the
// two sheets that add songs. Nothing here sends anything; playing a setlist is in play.ts.

import { $, $btn, $in, $sel, announce, setStatus } from '../lib/dom.ts';
import { t } from '../i18n/index.ts';
import { dev, deviceName } from '../devices/index.ts';
import { CATS, isCategory } from '../tone/data.ts';
import { byArtist, cleanText, findTone, MAX_NAME, type LibraryTone } from '../tone/library.ts';
import { moved, newSetlist, songOfTone, toneOf, type Setlist, type SetSong } from '../tone/setlist.ts';
import { button, clearSaid, countSets, el, exportFile, say } from './list.ts';
import { play } from './play.ts';
import { guitarName, recentSongs } from './result.ts';
import { toneTitle } from './save-sheet.ts';
import { setlists, setSetlists, tones } from './saved.ts';
import { openSheet } from './sheet.ts';
import { goBack } from './nav.ts';
import { show } from './view.ts';

const countSongs = (n: number): string => (n === 1 ? t('set.oneSong') : t('set.songs', { n }));

/** The saved tone a song plays with, for the guitar and device chosen now. */
const toneFor = (x: SetSong): LibraryTone | undefined => toneOf(x, tones(), $sel('gtr').value, dev().id);

/** A song without a title is "every song" by the artist. */
export const songTitle = (x: SetSong): string => x.song || t('lib.every', { artist: x.artist });

/** Under the title: the artist and the tone type of its saved tone, or that the suggestion is used. The device only
 *  when the tone was made for another one. */
export function songFacts(x: SetSong): HTMLElement {
  const tone = toneFor(x);
  const small = el('small', 'row2' + (tone ? '' : ' plain'));
  small.textContent = tone
    ? [x.song ? x.artist : '', isCategory(tone.category) ? CATS[tone.category] : '', tone.device && tone.device !== dev().id ? deviceName(tone.device) : ''].filter(Boolean).join(' · ')
    : t('set.noTone');
  return small;
}

// ---------- one setlist ----------

const open = (): Setlist | undefined => setlists().find((x) => x.id === $('library').dataset.set);

function change(songs: SetSong[]): void {
  const cur = open();
  if (cur) setSetlists(setlists().map((x) => (x.id === cur.id ? { ...x, songs } : x)));
}

const row = (n: number): HTMLElement | undefined => $('setSongs').children[n] as HTMLElement | undefined;
const focusGrip = (n: number): void => row(n)?.querySelector<HTMLElement>('.grip')?.focus();

function move(from: number, to: number): void {
  const songs = open()?.songs ?? [];
  const next = moved(songs, from, to);
  if (next === songs) return;
  clearSaid();
  change(next);
  focusGrip(to);
  announce(t('set.moved', { name: songTitle(next[to]), n: to + 1, total: next.length }));
}

function songRow(x: SetSong, n: number): HTMLElement {
  const li = el('li', 'librow setrow');
  const text = el('div', 'rowtext');
  text.append(el('b', '', songTitle(x)), songFacts(x));
  const remove = button('alt icon rowx', '×', () => {
    const songs = open()?.songs ?? [];
    change(songs.filter((_, i) => i !== n));
    say(t('save.removed', { name: songTitle(x) }), () => {
      const now = open()?.songs ?? [];
      change([...now.slice(0, n), x, ...now.slice(n)]);
      focusGrip(n);
    });
  });
  remove.setAttribute('aria-label', t('set.removeSong', { name: songTitle(x) }));
  const grip = button('alt icon grip', '', () => {});
  grip.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 9.5h14M5 14.5h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  grip.setAttribute('aria-label', t('set.move', { name: songTitle(x) }));
  grip.setAttribute('aria-describedby', 'setHint');
  grip.onkeydown = (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    move(n, n + (e.key === 'ArrowUp' ? -1 : 1));
  };
  grip.onpointerdown = (e) => { if (e.button === 0) drag(e, grip, li, n); };
  li.append(el('span', 'num', String(n + 1)), text, remove, grip);
  return li;
}

/** Dragging a row by its handle: the others make room while it moves, and the order is stored when it is let go. The
 *  row itself stays where it is in the document, or the browser would end the drag. */
function drag(down: PointerEvent, grip: HTMLElement, li: HTMLElement, from: number): void {
  const list = $('setSongs');
  const at = (): number => [...list.children].indexOf(li);
  grip.setPointerCapture(down.pointerId);
  li.classList.add('held');
  grip.onpointermove = (e) => {
    const before = li.previousElementSibling;
    const after = li.nextElementSibling;
    const middle = (x: Element): number => x.getBoundingClientRect().top + x.getBoundingClientRect().height / 2;
    if (before && e.clientY < middle(before)) li.after(before);
    else if (after && e.clientY > middle(after)) li.before(after);
    if (e.clientY < 90) scrollBy(0, -12);
    else if (e.clientY > innerHeight - 90) scrollBy(0, 12);
  };
  const end = (keep: boolean): void => {
    grip.onpointermove = grip.onpointerup = grip.onpointercancel = null;
    li.classList.remove('held');
    if (keep && at() !== from) move(from, at());
    else renderSet();
  };
  grip.onpointerup = () => {
    const moves = at() !== from;
    end(true);
    if (!moves) focusGrip(from);
  };
  grip.onpointercancel = () => end(false);
}

function renderSet(): void {
  const cur = open();
  if (!cur) {
    // deleted in another tab
    if ($('library').dataset.set) {
      delete $('library').dataset.set;
      if (document.body.dataset.view === 'set' && !goBack()) show('library');
    }
    return;
  }
  $('setT').textContent = cur.name;
  if (document.activeElement !== $('setName')) $in('setName').value = cur.name;
  const guitars = [...new Set(cur.songs.flatMap((x) => toneFor(x)?.guitar ?? []))].map(guitarName);
  $('setFacts').textContent = [countSongs(cur.songs.length), ...guitars].join(' · ');
  $btn('setStart').disabled = !cur.songs.length;
  $('setHint').hidden = cur.songs.length < 2;
  $('setSongs').replaceChildren(...cur.songs.map(songRow));
}

function openSet(id: string): void {
  clearSaid();
  $('library').dataset.set = id;
  renderSet();
  show('set');
}

/** The first free "Setlist 1", "Setlist 2". */
function freeName(): string {
  for (let n = 1; ; n++) {
    const name = t('set.new', { n });
    if (!setlists().some((x) => x.name === name)) return name;
  }
}

function create(songs: SetSong[] = [], name = freeName()): Setlist {
  const made = newSetlist(name, songs);
  setSetlists([...setlists(), made]);
  return made;
}

function removeSet(): void {
  const cur = open();
  if (!cur) return;
  const at = setlists().indexOf(cur);
  delete $('library').dataset.set;
  setSetlists(setlists().filter((x) => x.id !== cur.id));
  const said = (): void => say(t('save.removed', { name: cur.name }), () => {
    setSetlists([...setlists().slice(0, at), cur, ...setlists().slice(at)]);
    $('setList').querySelector<HTMLElement>(`[data-id="${CSS.escape(cur.id)}"] button`)?.focus();
  });
  // the list first: it takes the focus when it shows
  if (goBack()) addEventListener('popstate', () => setTimeout(said), { once: true });
  else {
    show('library');
    said();
  }
}

// ---------- the list of setlists ----------

function renderSets(): void {
  const all = setlists();
  $('setsCount').textContent = all.length ? countSets(all.length) : t('set.none');
  $('setsEmpty').hidden = !!all.length;
  $('setList').replaceChildren(...all.map((x) => {
    const li = el('li', 'librow');
    li.dataset.id = x.id;
    const b = button('chip libopen', '', () => openSet(x.id));
    b.append(el('b', '', x.name), el('small', 'row2', countSongs(x.songs.length)));
    li.append(b);
    return li;
  }));
  renderSet();
}

// ---------- adding songs ----------

const inSet = (x: SetSong): boolean =>
  !!open()?.songs.some((s) => s.artist.toLowerCase() === x.artist.toLowerCase() && s.song.toLowerCase() === x.song.toLowerCase() && s.tone === x.tone);

/** The songs to choose from: the saved tones, then the recent songs. The same song can be added twice. */
function renderAdd(): void {
  const find = $in('addFind').value;
  const line = (x: SetSong, title: string, facts: HTMLElement): HTMLElement => {
    const li = el('li');
    const b = button('alt addrow', '', () => {
      change([...(open()?.songs ?? []), x]);
      mark();
      setStatus('addSt', t('set.added', { name: title, set: open()?.name ?? '' }), 'ok');
    });
    const text = el('span', 'rowtext');
    text.append(el('b', '', title), facts);
    const sign = el('span', 'sign');
    b.append(text, sign);
    const mark = (): void => {
      const has = inSet(x);
      b.classList.toggle('on', has);
      sign.textContent = has ? '✓' : '+';
      sign.setAttribute('aria-hidden', 'true');
    };
    mark();
    li.append(b);
    return li;
  };
  const mine = byArtist(tones(), find).flatMap(([, list]) => list);
  $('addTones').replaceChildren(...mine.map((x) => line(songOfTone(x), toneTitle(x), el('small', 'row2', [x.artist, isCategory(x.category) ? CATS[x.category] : '', guitarName(x.guitar), deviceName(x.device)].filter(Boolean).join(' · ')))));
  const want = find.trim().toLowerCase();
  const recent = recentSongs()
    .filter((s) => !want || [s.song, s.artist].some((v) => v.toLowerCase().includes(want)))
    .map((s): SetSong => ({
      artist: s.artist, song: s.song, ...(s.genre ? { genre: s.genre } : {}), ...(s.year === undefined ? {} : { year: s.year }),
      ...((id) => (id ? { tone: id } : {}))(findTone(tones(), s, $sel('gtr').value, dev().id)?.id),
    }));
  $('addRecent').replaceChildren(...recent.map((x) => line(x, songTitle(x), songFacts(x))));
  $('addTonesT').hidden = !mine.length;
  $('addRecentT').hidden = !recent.length;
  $('addNone').hidden = !!mine.length || !!recent.length;
  $('addNone').textContent = t(want ? 'set.nothing' : 'set.nothingYet');
}

/** The tone the sheet "Add to a setlist" is for. */
let adding: LibraryTone | undefined;

/** Opens the sheet that adds a saved tone to a setlist, or to a new one. */
export function addToSetlist(tone: LibraryTone): void {
  adding = tone;
  $('toSetTone').textContent = toneTitle(tone);
  $in('toSetName').value = '';
  $in('toSetName').placeholder = freeName();
  setStatus('toSetSt', '');
  renderTo();
  openSheet('toset');
}

function renderTo(): void {
  $('toSetList').replaceChildren(...setlists().map((x) => {
    const li = el('li');
    const b = button('alt addrow', '', () => {
      if (!adding) return;
      const song = songOfTone(adding);
      setSetlists(setlists().map((y) => (y.id === x.id ? { ...y, songs: [...y.songs, song] } : y)));
      renderTo();
      $('toSetList').querySelectorAll('button')[setlists().findIndex((y) => y.id === x.id)]?.focus();
      setStatus('toSetSt', t('set.added', { name: toneTitle(adding), set: x.name }), 'ok');
    });
    const text = el('span', 'rowtext');
    text.append(el('b', '', x.name), el('small', 'row2', countSongs(x.songs.length)));
    const sign = el('span', 'sign', '+');
    sign.setAttribute('aria-hidden', 'true');
    b.append(text, sign);
    li.append(b);
    return li;
  }));
}

export function initSetlists(): void {
  $('setNew').onclick = () => {
    openSet(create().id);
    $in('setName').focus();
    $in('setName').select();
  };
  $('setBack').onclick = () => { if (!goBack()) show('library') };
  $in('setName').maxLength = $in('toSetName').maxLength = MAX_NAME;
  // the name is stored when the field is left or Enter is pressed; an empty one goes back to what it was
  $('setName').onchange = () => {
    const cur = open();
    const name = cleanText($in('setName').value, MAX_NAME);
    if (cur && name && name !== cur.name) setSetlists(setlists().map((x) => (x.id === cur.id ? { ...x, name } : x)));
    $in('setName').value = open()?.name ?? '';
  };
  $('setNameForm').onsubmit = (e) => {
    e.preventDefault();
    $('setName').blur();
  };
  $('setStart').onclick = () => {
    const cur = open();
    if (cur?.songs.length) play(cur);
  };
  $('setAdd').onclick = () => {
    clearSaid();
    $in('addFind').value = '';
    setStatus('addSt', '');
    renderAdd();
    openSheet('addsong');
  };
  $('addFind').oninput = renderAdd;
  $('setExport').onclick = () => {
    const cur = open();
    if (!cur) return;
    // with the tones it plays, so the file is complete; a song keeps the tone it was given, and the one for the device
    // chosen now goes along
    const songs = cur.songs.map((x) => ({ ...x, tone: tones().some((y) => y.id === x.tone) ? x.tone : toneFor(x)?.id }));
    const used = new Set([...songs.map((x) => x.tone), ...cur.songs.map((x) => toneFor(x)?.id)]);
    void exportFile(cur.name, tones().filter((x) => used.has(x.id)), [{ ...cur, songs }]);
  };
  $('setDelete').onclick = removeSet;
  $('toSetForm').onsubmit = (e) => {
    e.preventDefault();
    if (!adding) return;
    const made = create([songOfTone(adding)], cleanText($in('toSetName').value, MAX_NAME) || freeName());
    $in('toSetName').value = '';
    $in('toSetName').placeholder = freeName();
    renderTo();
    setStatus('toSetSt', t('set.added', { name: toneTitle(adding), set: made.name }), 'ok');
  };
  document.addEventListener('tonematch:setlists', renderSets);
  document.addEventListener('tonematch:tones', renderSet);
  $('gtr').addEventListener('change', renderSet);
  renderSets();
}

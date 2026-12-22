// "Save this tone": the sheet asks one thing, whether the tone is for this song or for every song by the artist, shows
// the guitar and the device it belongs to, and takes a name. It says which tone it replaces.

import { $, $in, $sel, setStatus } from '../lib/dom.ts';
import { date, t } from '../i18n/index.ts';
import { deviceName, dev } from '../devices/index.ts';
import { app } from '../state.ts';
import { cleanText, MAX_NAME, newId, putTone, replacedBy, type LibraryTone, type Scope, type ToneFor } from '../tone/library.ts';
import { guitarName, sending, shownTone, toneNow, tonesSaved } from './result.ts';
import { setTones, tones } from './saved.ts';
import { closeSheet, openSheet } from './sheet.ts';

/** The name a tone has when the player gives it none. */
export const toneTitle = (tone: ToneFor & { name?: string }): string => tone.name || (tone.scope === 'song' ? tone.song : t('lib.every', { artist: tone.artist }));

function toneFor(scope: Scope): ToneFor {
  const cur = app.cur!;
  return { scope, artist: cur.artist, song: scope === 'song' ? cur.song : '', guitar: $sel('gtr').value, device: dev().id };
}

const replaces = (to: ToneFor): LibraryTone | undefined => replacedBy(tones(), to, shownTone()?.id);

/** This song, unless the card holds the artist's tone or is not about one song. */
const firstScope = (): Scope => (app.cur?.typed || shownTone()?.scope === 'artist' ? 'artist' : 'song');

/** Saves the tone on the card. Without a name it keeps the name of the tone it replaces. */
function saveTone(scope = firstScope(), name?: string): void {
  const cur = app.cur;
  if (!cur) return;
  const to = toneFor(scope);
  const old = replaces(to);
  const [list, saved] = putTone(tones(), {
    id: newId(), name: name ?? old?.name ?? '', ...to, ...toneNow(), at: Date.now(),
    ...(cur.genre ? { genre: cur.genre } : {}), ...(cur.year ? { year: cur.year } : {}),
  }, old);
  setTones(list);
  tonesSaved(saved);
  setStatus('sendStatus', t(scope === 'song' ? 'save.doneSong' : 'save.done', { song: cur.song, artist: cur.artist }), 'ok');
}

const chosen = (): Scope => ($in('saveArtist').checked ? 'artist' : 'song');
/** The name the page filled in: replaced when the choice changes, unless the player typed another one. */
let filled = '';

function paint(): void {
  const cur = app.cur!;
  const typed = !!cur.typed;
  $('saveScope').hidden = typed;
  $('saveSongN').textContent = t('save.forSongNote', { song: cur.song }) + replaceLine('song');
  $('saveArtistT').textContent = t('lib.every', { artist: cur.artist });
  $('saveArtistN').textContent = t('save.forArtistNote') + replaceLine('artist');
  const old = replaces(toneFor(chosen()));
  if ($in('saveName').value === filled) $in('saveName').value = filled = toneTitle({ ...toneFor(chosen()), name: old?.name ?? '' });
  $('saveFacts').textContent = `${guitarName($sel('gtr').value)} · ${deviceName(dev().id)}`;
  $('saveRemove').hidden = !old;
}

function replaceLine(scope: Scope): string {
  const old = replaces(toneFor(scope));
  if (!old) return '';
  return ' ' + (old.at ? t('save.replaces', { name: toneTitle(old), date: date(old.at) }) : t('save.replacesOld', { name: toneTitle(old) }));
}

/** Closes the sheet, and then says what happened: a message in a sheet that closes is not read out. */
function closeThen(then: () => void): void {
  $('sheet-save').addEventListener('close', then, { once: true });
  closeSheet();
}

/** Opened from the tone match, which leaves the reference of the tone check as it is. */
let matched = false;

function openSave(fromMatch = false): void {
  if (!app.cur || sending()) return;
  matched = fromMatch;
  $in(firstScope() === 'artist' ? 'saveArtist' : 'saveSong').checked = true;
  $in('saveName').value = filled = '';
  paint();
  openSheet('save');
}

/** Saves a tone that was matched: at once when it is a new one, else in the sheet, which says what it replaces. */
export function saveMatched(): void {
  if (app.cur && replaces(toneFor(firstScope()))) openSave(true);
  else saveTone();
}

export function initSave(): void {
  $('saveBtn').onclick = () => openSave();
  $('saveSong').onchange = $('saveArtist').onchange = paint;
  $in('saveName').maxLength = MAX_NAME;
  $('saveForm').onsubmit = (event) => {
    event.preventDefault();
    if (sending()) return;
    const scope = chosen();
    const typed = cleanText($in('saveName').value, MAX_NAME);
    // the name the tone has by itself is not stored: it follows the language
    const name = typed === toneTitle(toneFor(scope)) ? '' : typed;
    closeThen(() => {
      saveTone(scope, name);
      if (!matched) document.dispatchEvent(new Event('tonematch:saved')); // the tone check keeps its measurement with it
    });
  };
  $('saveRemove').onclick = () => {
    const old = replaces(toneFor(chosen()));
    if (!old || sending()) return;
    closeThen(() => {
      setTones(tones().filter((x) => x.id !== old.id));
      setStatus('sendStatus', t('save.removed', { name: toneTitle(old) }), 'ok');
    });
  };
}

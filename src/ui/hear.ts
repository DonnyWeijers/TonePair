// "Hear which song is playing" (#49, docs/design "Hear which song is playing"): only in the iOS app, which listens with
// Apple's song recognition (ios/TonePairWeb/Sources/SongListener.swift) and answers with the song. The sheet listens as
// soon as it opens, and the microphone goes off when it closes. The song then goes the way of a search result.

import { closeInput } from '../audio.ts';
import { t, type Key } from '../i18n/index.ts';
import { $, $btn, $in, announce } from '../lib/dom.ts';
import { asTrack, findTracks, type Track } from '../search.ts';
import { artwork, pickHeard, sending, storeBadge, typeName } from './result.ts';
import { closeSheet, openedSheet, openSheet } from './sheet.ts';

const FAILURES = ['none', 'slow', 'blocked', 'offline', 'failed'] as const;
type Why = (typeof FAILURES)[number];

const app = () => window.webkit?.messageHandlers?.tmApp;

/** Counts the attempts: the answer to one that was stopped is not shown any more. */
let attempt = 0;

const button = (id: string, label: Key, press: () => void): void => {
  $(id).textContent = t(label);
  $(id).onclick = press;
};

function part(state: 'on' | 'song' | 'no', title: Key): void {
  $('hearOn').hidden = state !== 'on';
  $('hearSong').hidden = state !== 'song';
  $('hearNo').hidden = state !== 'no';
  $('hearActs').hidden = state === 'on';
  $('sheetHearT').textContent = t(title);
  $('hearClose').textContent = t(state === 'on' ? 'value.cancel' : 'hear.close');
}

/** Closes the sheet, and then goes on: the focus is back on the page by then. */
function closeThen(then: () => void): void {
  $('sheet-hear').addEventListener('close', then, { once: true });
  closeSheet();
}

function found(track: Track): void {
  part('song', 'hear.found');
  $('hearTitle').textContent = track.trackName;
  $('hearArtist').textContent = track.artistName;
  const type = typeName(track);
  $('hearType').textContent = type;
  $('hearType').hidden = !type;
  $('hearArt').replaceChildren();
  artwork($('hearArt'), track);
  $('hearBadge').replaceChildren(...(navigator.onLine ? [storeBadge(track)] : []));
  button('hearAlt', 'hear.notThis', () => void listen());
  button('hearMain', 'hear.get', () => closeThen(() => pickHeard(track)));
  announce(`${t('hear.found')}: ${track.trackName}, ${track.artistName}`);
}

function failed(why: Why, detail = ''): void {
  part('no', `hear.${why}`);
  $('hearWhy').textContent = t(`hear.${why}Text`);
  $('hearSteps').hidden = why !== 'blocked';
  $('hearDetails').hidden = !detail;
  $('hearDetail').textContent = detail;
  button('hearAlt', 'hear.type', () => closeThen(() => $in('term').focus()));
  if (why === 'blocked') button('hearMain', 'fail.mic.settings', () => void app()?.postMessage({ op: 'openSettings' }).catch(() => {}));
  else button('hearMain', 'hear.again', () => void listen());
  announce(`${t(`hear.${why}`)}. ${t(`hear.${why}Text`)}`, true);
}

/** The heard song as the search has it: with the genre and the year of the recording, which the suggestion looks at and
 *  the app's answer lacks. Without a quick answer from the search, the song as it was heard. */
async function complete(track: Track): Promise<Track> {
  const same = (x: Track) => x.trackName.toLowerCase() === track.trackName.toLowerCase() && x.artistName.toLowerCase() === track.artistName.toLowerCase();
  const late = new Promise<Track[]>((r) => setTimeout(r, 3000, []));
  const hit = (await Promise.race([findTracks(track.trackName + ' ' + track.artistName).catch(() => []), late])).find(same);
  return hit ? { ...track, primaryGenreName: hit.primaryGenreName || track.primaryGenreName, year: hit.year } : track;
}

async function listen(): Promise<void> {
  const mine = ++attempt;
  const refocus = $('hearActs').contains(document.activeElement); // the button that was pressed goes away
  part('on', 'hear.listening');
  if (refocus) $('hearClose').focus();
  if (!navigator.onLine) return failed('offline');
  closeInput(); // the tone analysis has the microphone open: one listener at a time
  announce(`${t('hear.listening')} ${t('hear.hold')}`);
  let answer: { song?: Record<string, unknown>; why?: string; detail?: unknown };
  try {
    answer = ((await app()!.postMessage({ op: 'hear' })) ?? {}) as typeof answer;
  } catch (e) {
    answer = { why: 'failed', detail: (e as Error).message };
  }
  const s = answer.song;
  const heard = mine === attempt && s && asTrack({ trackName: s.title, artistName: s.artist, primaryGenreName: s.genre, artworkUrl100: s.artwork, trackViewUrl: s.page });
  const track = heard && (await complete(heard));
  if (mine !== attempt || openedSheet() !== 'hear') return;
  if (track) found(track);
  else failed(FAILURES.find((x) => x === answer.why) ?? 'none', String(answer.detail ?? ''));
  $btn('hearMain').focus({ preventScroll: true });
}

/** Any way the sheet goes away (Cancel, Escape, Back, another sheet) turns the microphone off. */
function stop(): void {
  attempt++;
  app()?.postMessage({ op: 'stopHearing' }).catch(() => {});
}

export function initHear(): void {
  if (!window.TonePairApp?.hears || !app()) return;
  $('hearBtn').hidden = false;
  $('hearBtn').onclick = () => {
    if ($btn('goBtn').disabled || sending()) return;
    openSheet('hear');
    void listen();
  };
  $('sheet-hear').addEventListener('close', stop);
  // iOS takes the microphone away from an app in the background: do not wait for an answer there
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && openedSheet() === 'hear' && !$('hearOn').hidden) closeSheet();
  });
}

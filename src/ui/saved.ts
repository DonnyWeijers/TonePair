// The saved tones and the setlists in this browser: read once, written on every change. What they are for and which one a song
// gets is in src/tone/library.ts, the setlists are in src/tone/setlist.ts.

import { store } from '../lib/dom.ts';
import { cleanTones, fromArtists, type LibraryTone } from '../tone/library.ts';
import { cleanSetlists, type Setlist } from '../tone/setlist.ts';

const KEY = 'tones';
const SETS = 'setlists';
/** Where versions before "My tones" kept one tone per artist and guitar. Read once; it stays for one release, so going
 *  back to such a version loses nothing. */
export const OLD_KEY = 'artists';

let list: LibraryTone[] = [];
let sets: Setlist[] = [];
let onChange: () => void = () => {};

export const tones = (): LibraryTone[] => list;

export function setTones(next: LibraryTone[]): void {
  list = next;
  store.set(KEY, list);
  onChange();
}

export const setlists = (): Setlist[] => sets;

export function setSetlists(next: Setlist[]): void {
  sets = next;
  store.set(SETS, sets);
  document.dispatchEvent(new Event('tonematch:setlists'));
}

/** `names`: artists the page knows, for the names of earlier versions' tones. `changed` runs after every change. */
export function loadTones(names: string[], changed: () => void): void {
  onChange = changed;
  const stored = store.get<unknown>(KEY, null);
  list = stored === null ? fromArtists(store.get<unknown>(OLD_KEY, {}), names) : cleanTones(stored);
  if (stored === null && list.length) store.set(KEY, list);
  sets = cleanSetlists(store.get<unknown>(SETS, []));
  // changed in another tab: a change here must not write that tab's tones away
  addEventListener('storage', (e) => {
    if (e.key === KEY) {
      list = cleanTones(store.get<unknown>(KEY, []));
      onChange();
    } else if (e.key === SETS) {
      sets = cleanSetlists(store.get<unknown>(SETS, []));
      document.dispatchEvent(new Event('tonematch:setlists'));
    }
  });
}

// The list of saved tones in this browser: read once, written on every change. What they are for and which one a song
// gets is in src/tone/library.ts.

import { store } from '../lib/dom.ts';
import { cleanTones, fromArtists, type LibraryTone } from '../tone/library.ts';

const KEY = 'tones';
/** Where versions before "My tones" kept one tone per artist and guitar. Read once; it stays for one release, so going
 *  back to such a version loses nothing. */
export const OLD_KEY = 'artists';

let list: LibraryTone[] = [];
let onChange: () => void = () => {};

export const tones = (): LibraryTone[] => list;

export function setTones(next: LibraryTone[]): void {
  list = next;
  store.set(KEY, list);
  onChange();
}

/** `names`: artists the page knows, for the names of earlier versions' tones. `changed` runs after every change. */
export function loadTones(names: string[], changed: () => void): void {
  onChange = changed;
  const stored = store.get<unknown>(KEY, null);
  list = stored === null ? fromArtists(store.get<unknown>(OLD_KEY, {}), names) : cleanTones(stored);
  if (stored === null && list.length) store.set(KEY, list);
  // changed in another tab: a change here must not write that tab's tones away
  addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    list = cleanTones(store.get<unknown>(KEY, []));
    onChange();
  });
}

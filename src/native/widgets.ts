// What the native app's widgets and its Live Activity show (ios/TonePairWidgets): the setlists, the setlist that plays and
// the knobs of the tone that was open last. Only texts and values go out: the app stores them for the widgets, which run
// without this script and so cannot send anything.

import { cardSong } from '../tone/setlist.ts';
import { songKey, suggest } from '../tone/suggest.ts';
import type { Context } from './context.ts';
import { countSongs, songTitle, typeName } from './names.ts';

/** Id of the setlist that was played last. */
export const LAST_SET = 'lastSet';

export type Widgets = ReturnType<typeof createWidgets>;

export function createWidgets(c: Context) {
  let setlists: unknown[] = [];

  return {
    /** `lists`: the setlists, the saved tones, the guitar or the device changed. */
    view(lists: boolean) {
      if (lists) {
        const types = c.card.songTypes();
        setlists = c.setlists.all().map((x) => ({
          id: x.id, name: x.name, count: countSongs(x.songs.length),
          songs: x.songs.map((s) => {
            const song = cardSong(s);
            return { title: songTitle(s), type: typeName(c.setlists.toneFor(s)?.category ?? suggest(song, undefined, types[songKey(song)]).category) };
          }),
        }));
      }
      return { setlists, last: c.store.get<string>(LAST_SET, ''), playing: c.play.brief(), tone: c.card.brief() };
    },
  };
}

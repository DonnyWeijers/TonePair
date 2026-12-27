// The saved tones in the native app: saving, the list, files, and a tone as a link. The page's side of this is
// src/ui/saved.ts, save-sheet.ts, library.ts and share.ts; which tone a song gets is in src/tone/library.ts.

import { date, t } from '../i18n/index.ts';
import { CORE } from '../tone/chain.ts';
import { guitarOf } from '../tone/guitars.ts';
import {
  byArtist, cleanText, cleanTones, duplicate, fromArtists, MAX_NAME, newId, putTone, replacedBy, toneByName, type LibraryTone, type Scope, type ToneFor,
} from '../tone/library.ts';
import { EXAMPLES } from '../tone/data.ts';
import { applyImport, applySetlists, exportTones, MAX_SIZE, planImport, type ImportPlan, type Keep } from '../tone/tone-file.ts';
import { codeIn, readCode, toneLink } from '../tone/tone-link.ts';
import { qr } from '../lib/qr.ts';
import { OLD_KEY } from './card.ts';
import type { Context } from './context.ts';
import { countSets, countTones, deviceName, joined, toneTitle, typeName } from './names.ts';

const KEY = 'tones';
/** Where a link opens: the website. In the app a link works when it is pasted in Find. */
const SITE = 'https://tonepair.don.sh/';

/** Letters and digits of a name, for a file name. */
const slug = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
/** "3 tones and 1 setlist": what there is of both. */
const added = (n: number, sets: number): string => (n && sets ? t('imp.and', { a: countTones(n), b: countSets(sets) }) : sets ? countSets(sets) : countTones(n));

export type Library = ReturnType<typeof createLibrary>;

export function createLibrary(c: Context) {
  let list: LibraryTone[] = [];
  /** A file that was read, until the player answers. */
  let plan: { p: ImportPlan; file: string; keep: Keep } | null = null;
  /** A link that was opened, until the player answers. */
  let arrived: { p: ImportPlan; tone: LibraryTone; both: boolean } | null = null;

  function set(next: LibraryTone[]): void {
    list = next;
    c.store.set(KEY, list);
    c.card.tonesChanged();
  }
  const byId = (id: string): LibraryTone | undefined => list.find((x) => x.id === id);

  // ---------- saving the tone on the card ----------

  const toneFor = (scope: Scope): ToneFor => {
    const cur = c.card.song()!;
    return { scope, artist: cur.artist, song: scope === 'song' ? cur.song : '', guitar: c.card.guitar(), device: c.dev().id };
  };
  const replaces = (to: ToneFor): LibraryTone | undefined => replacedBy(list, to, c.card.shown()?.id);
  /** This song, unless the card holds the artist's tone or is not about one song. */
  const firstScope = (): Scope => (c.card.song()?.typed || c.card.shown()?.scope === 'artist' ? 'artist' : 'song');
  const replaceLine = (old: LibraryTone | undefined): string =>
    (!old ? '' : old.at ? t('save.replaces', { name: toneTitle(old), date: date(old.at) }) : t('save.replacesOld', { name: toneTitle(old) }));

  function save(scope: Scope = firstScope(), typed?: string): LibraryTone | undefined {
    const cur = c.card.song();
    if (!cur) return undefined;
    const to = toneFor(scope);
    const old = replaces(to);
    const clean = typed === undefined ? undefined : cleanText(typed, MAX_NAME);
    // the name the tone has by itself is not stored: it follows the language
    const name = clean === undefined ? old?.name ?? '' : clean === toneTitle(to) ? '' : clean;
    const [next, saved] = putTone(list, {
      id: newId(), name, ...to, ...c.card.toneNow(), at: Date.now(),
      ...(cur.genre ? { genre: cur.genre } : {}), ...(cur.year ? { year: cur.year } : {}),
    }, old);
    set(next);
    c.card.saved(saved);
    c.say(t(scope === 'song' ? 'save.doneSong' : 'save.done', { song: cur.song, artist: cur.artist }));
    return saved;
  }

  /** What the save sheet shows. */
  function saveView() {
    const cur = c.card.song();
    if (!cur) return null;
    const option = (scope: Scope) => {
      const to = toneFor(scope);
      const old = replaces(to);
      return {
        scope, title: scope === 'song' ? t('save.forSong') : t('lib.every', { artist: cur.artist }),
        note: [scope === 'song' ? t('save.forSongNote', { song: cur.song }) : t('save.forArtistNote'), replaceLine(old)].filter(Boolean).join(' '),
        name: toneTitle({ ...to, name: old?.name ?? '' }), replaces: old?.id ?? '',
      };
    };
    return {
      options: cur.typed ? [option('artist')] : [option('song'), option('artist')], first: firstScope(),
      facts: joined(c.card.guitarName(c.card.guitar()), deviceName(c.dev().id)),
    };
  }

  // ---------- opening ----------

  /** Shows a saved tone on the card. Nothing is sent. `asSaved`: with the values and the part it was saved with, also
   *  when it is open and the player changed it. */
  async function open(tone: LibraryTone, asSaved = false): Promise<boolean> {
    if (c.send.busy() || c.play.on) return false; // while a setlist plays, only that puts a tone on the card
    if (!asSaved && c.card.shown()?.id === tone.id) return true; // it is open: keep the player's changes
    if (tone.scope === 'artist') c.find.typed(tone.artist, tone);
    else if (!(await c.find.openSong(tone))) return false;
    if (asSaved && c.card.shown()?.id === tone.id) c.card.switchPart('rhythm', false, false);
    return true;
  }

  const facts = (x: LibraryTone): string =>
    joined(x.scope === 'song' ? x.artist : '', typeName(x.category), c.card.guitarName(x.guitar), deviceName(x.device));

  async function exportFile(title: string, tones: LibraryTone[], sets = [] as ReturnType<typeof c.setlists.all>): Promise<void> {
    try {
      await c.host.file((slug(title) || 'tone') + '.tones.json', exportTones(tones, c.card.own(), sets));
    } catch (e) {
      c.say(t('lib.exportFailed', { error: (e as Error).message }));
    }
  }

  function remove(id: string): void {
    const at = list.findIndex((y) => y.id === id);
    if (at < 0) return;
    const x = list[at];
    set(list.filter((y) => y.id !== id));
    c.say(t('save.removed', { name: toneTitle(x) }), () => set([...list.slice(0, at), x, ...list.slice(at)]));
  }

  return {
    set, save, saveView, open, exportFile, remove, facts,
    tones: (): LibraryTone[] => list,
    byId,
    byName: (name: string) => toneByName(list, name, c.card.guitar(), c.dev().id),
    load(): void {
      const stored = c.store.get<unknown>(KEY, null);
      // the tones of versions before "My tones", with the names of artists the app knows
      list = stored === null
        ? fromArtists(c.store.get<unknown>(OLD_KEY, {}), [...c.find.recentSongs().map((s) => s.artist), ...EXAMPLES.map((e) => e.artist)])
        : cleanTones(stored);
      if (stored === null && list.length) c.store.set(KEY, list);
    },
    rename(id: string, typed: string): void {
      const x = byId(id);
      if (!x) return;
      const clean = cleanText(typed, MAX_NAME);
      const name = clean === toneTitle({ ...x, name: '' }) ? '' : clean;
      if (name !== x.name) set(list.map((y) => (y.id === id ? { ...y, name } : y)));
    },
    duplicate(id: string): void {
      const x = byId(id);
      if (!x) return;
      set(duplicate(list, id, t('lib.copy', { name: toneTitle(x) })));
      c.say(t('lib.duplicated', { name: toneTitle(x) }));
    },
    exportOne: async (id: string): Promise<void> => ((x) => (x ? exportFile(toneTitle(x), [x]) : undefined))(byId(id)),
    exportAll: (): Promise<void> => exportFile(t('lib.title'), list, c.setlists.all()),

    // ---------- a tone as a link ----------
    /** The link and its QR code, as rows of 0 and 1; empty when the link is too long for one. */
    share(id: string) {
      const x = byId(id);
      if (!x) return null;
      const link = toneLink(SITE, x, c.card.own());
      return {
        name: toneTitle(x), facts: facts(x), link, message: t('share.message', { name: toneTitle(x) }),
        code: (qr(link) ?? []).map((row) => row.map((dark) => (dark ? '1' : '0')).join('')),
      };
    },
    /** Reads a link or what was pasted in the search field; false when there is no tone in it. Nothing is saved yet. */
    openLink(text: string): boolean {
      const code = codeIn(text);
      if (!code) return false;
      if (c.play.on) {
        c.status('find', t('shared.busy'), 'err');
        c.say(t('shared.busy'));
        return true;
      }
      const own = c.card.own();
      const read = readCode(code, own.find((g) => g.id === c.card.guitar()));
      const p = typeof read === 'string' ? read : planImport(read.text, list, own);
      const tone = typeof p === 'string' || p.out.length ? undefined : p.fresh[0] ?? p.exists[0]?.file ?? byId(p.sameIds[0]);
      if (typeof p === 'string' || !tone) {
        c.status('find', t(p === 'newer' ? 'shared.newer' : 'shared.broken'), 'err');
        return true;
      }
      arrived = { p, tone, both: true };
      c.touch();
      return true;
    },
    async saveLink(both: boolean): Promise<boolean> {
      if (!arrived || c.send.busy()) return false;
      const { p, tone } = arrived;
      arrived = null;
      let id = tone.id;
      if (!p.same) {
        c.card.setGuitars(p.own);
        set(applyImport(p, list, both ? 'both' : 'file', (x) => t('shared.copy', { name: toneTitle(x) })));
        if (!both && p.exists.length) id = p.exists[0].mine.id;
        c.say(t('shared.saved', { name: toneTitle(tone) }));
      }
      c.touch();
      const saved = byId(id);
      return !!saved && open(saved, true);
    },
    /** Puts the tone of the link on the card, with the guitar the player has now. Saving it is the player's choice. */
    async lookAtLink(): Promise<boolean> {
      if (!arrived || c.send.busy()) return false;
      const tone = { ...arrived.tone, guitar: c.card.guitar() };
      arrived = null;
      if (!(await open(tone, true)) || c.card.shown()?.id !== tone.id) return false;
      c.card.look();
      return true;
    },
    closeLink(): void {
      arrived = null;
      c.touch();
    },

    // ---------- import ----------
    readFile(file: string, text: string): void {
      const p = text.length > MAX_SIZE ? 'format' : planImport(text, list, c.card.own(), c.setlists.all());
      if (typeof p === 'string') return c.say(t(`imp.${p}`, { file }));
      plan = { p, file, keep: 'mine' };
      c.touch();
    },
    keep(how: Keep): void {
      if (plan) plan = { ...plan, keep: how };
      c.touch();
    },
    /** A link or a file waits for an answer, worked out for the lists as they are. */
    asking: (): boolean => !!plan || !!arrived,
    cancelImport(): void {
      plan = null;
      c.touch();
    },
    runImport(): void {
      if (!plan || c.send.busy()) return;
      const { p, keep } = plan;
      const n = p.fresh.length + (keep === 'mine' ? 0 : p.exists.length);
      const shown = c.card.shown()?.id;
      plan = null;
      c.card.setGuitars(p.own);
      set(applyImport(p, list, keep, (x) => t('lib.copy', { name: toneTitle(x) })));
      c.setlists.set(applySetlists(p, c.setlists.all(), keep, (name) => t('lib.copy', { name })));
      // the tone on the card has other values now
      if (keep === 'file' && p.exists.some(({ mine }) => mine.id === shown)) c.card.refill();
      c.say(t('imp.done', { tones: added(n, p.sets.length) }));
    },

    /** The list, in the order and the groups it is shown in. */
    view(find = '') {
      const tone = (x: LibraryTone) => ({
        id: x.id, title: toneTitle(x), song: x.song, artist: x.artist,
        facts: joined(x.name && x.name !== x.song ? toneTitle({ ...x, name: '' }) : '', typeName(x.category), c.card.guitarName(x.guitar), deviceName(x.device)),
        at: x.at,
      });
      return { count: list.length, title: list.length ? countTones(list.length) : t('lib.none'), groups: byArtist(list, find).map(([artist, tones]) => ({ artist, tones: tones.map(tone) })) };
    },
    /** The sheets that wait for an answer: a link that was opened and a file that was read. */
    asksView() {
      const groups = Object.values(c.dev().groups());
      const link = arrived && (({ p, tone }) => {
        const mine = p.exists[0]?.mine;
        const [theirs, yours] = [guitarOf(tone.guitar, p.own), guitarOf(c.card.guitar(), c.card.own())];
        return {
          name: toneTitle(tone), facts: joined(tone.scope === 'song' ? tone.artist : '', typeName(tone.category), theirs.name, deviceName(tone.device)),
          core: CORE.flatMap((k) => {
            const label = groups.find((g) => k in g.p)?.p[k][1];
            return label && k in tone.params ? [{ label, text: c.card.fmt(tone.params[k]), value: tone.params[k] }] : [];
          }),
          guitar: tone.guitar === c.card.guitar() ? '' : t('shared.guitar', { theirs: theirs.name, yours: yours.name }),
          exists: !!mine, mine: mine?.at ? t('shared.replaceNote', { date: date(mine.at) }) : '', same: !!p.same,
        };
      })(arrived);
      const file = plan && (({ p, file: name, keep }) => {
        const n = p.fresh.length + (keep === 'mine' ? 0 : p.exists.length);
        const line = (key: 'imp.fresh' | 'imp.same' | 'imp.exists' | 'imp.out', count: number, sets = 0): string[] => (count || sets ? [t(key, { tones: added(count, sets) })] : []);
        return {
          name, made: joined(added(p.fresh.length + p.exists.length + p.same + p.out.length, p.sets.length + p.sameSets), p.made ? t('imp.made', { date: date(p.made) }) : ''),
          lines: [...line('imp.fresh', p.fresh.length, p.sets.length), ...line('imp.same', p.same, p.sameSets), ...line('imp.exists', p.exists.length), ...line('imp.out', p.out.length)],
          exists: p.exists.map(({ mine }) => toneTitle(mine)), keep,
          out: p.out.map((o) => t(`imp.why.${o.why}`, { name: o.name || t('common.unknown') })),
          go: n || p.sets.length ? t('imp.go', { tones: added(n, p.sets.length) }) : '',
        };
      })(plan);
      return { link, file };
    },
  };
}

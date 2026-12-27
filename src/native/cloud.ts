// "Keep in sync with iCloud" in the native app: when the lists and iCloud's key-value store are brought together. The rules are
// in src/tone/sync.ts; the app only passes the texts (ios/TonePair/Sources/CloudStore.swift). Off until the player turns it on.

import { t } from '../i18n/index.ts';
import { cleanKnown, goneIn, look, merge, nothingKnown, type Known, type Lists, type Merged } from '../tone/sync.ts';
import type { Context } from './context.ts';
import { countTones } from './names.ts';

const KEY = 'cloud';
/** How long an empty store can still be one that is loading. */
const LOADING = 10_000;

/** `asked`: turned on, and waiting for iCloud's first answer or the player's. */
type Mode = 'off' | 'asked' | 'on';

export type Cloud = ReturnType<typeof createCloud>;

export function createCloud(c: Context) {
  const store = c.host.cloud;
  let mode: Mode = 'off';
  let known: Known = nothingKnown();
  /** Something came from iCloud since it was turned on, so there is an account and it works. */
  let met = false;
  let full = false;
  /** There can be something to bring together. */
  let due = false;
  let patience = 0;
  /** The lists at the last look: a change always makes a new one. */
  let seen: Lists | null = null;
  let question: { mine: number; theirs: number; both: number; all: number } | null = null;

  const save = (): void => c.store.set(KEY, { mode, met, known });
  const lists = (): Lists => ({ tones: c.library.tones(), sets: c.setlists.all(), guitars: c.card.own() });
  /** Not while something uses the lists as they are now. */
  const blocked = (): boolean => c.send.busy() || c.play.on || c.find.busy || c.library.asking();
  const joined = (at: Lists, there: Record<string, string>): Merged => merge(at, look(at, known, 'join', Date.now(), goneIn(there)), there);

  function apply(m: Merged): void {
    known = m.known;
    full = m.full;
    met ||= store!.signedIn();
    // the notes last: when a list is not stored, the next start sees that it is behind
    if (m.changed) {
      const shown = c.card.shown()?.id;
      const refill = !!shown && m.altered.includes(shown) && !c.card.turned() && !c.live;
      c.card.setGuitars(m.lists.guitars);
      if (m.lists.tones !== c.library.tones()) c.library.set(m.lists.tones);
      if (m.lists.sets !== c.setlists.all()) c.setlists.set(m.lists.sets);
      if (refill) c.card.refill(); // the tone on the card has other values now
    }
    save();
    if (Object.keys(m.push).length) store!.write(m.push);
    c.touch(true);
  }

  function off(): void {
    mode = 'off';
    question = null;
    due = met = full = false;
    save();
    c.touch();
  }

  function step(): void {
    if (!store || mode === 'off' || !due || question || blocked()) return;
    const there = store.read();
    if (!Object.keys(there).length && Date.now() < patience) return;
    due = false;
    if (mode === 'asked' && Object.keys(there).length) met = true;
    const now = lists();
    if (mode === 'on') return apply(merge(now, look(now, known, 'live'), there));
    const m = joined(now, there);
    if (now.tones.length && m.there && m.changed) {
      question = { mine: now.tones.length, theirs: m.there, both: now.tones.length + m.there - m.lists.tones.length, all: m.lists.tones.length };
      return c.touch();
    }
    mode = 'on';
    apply(m);
  }

  return {
    load(): void {
      if (!store) return;
      const raw = c.store.get<{ mode?: unknown; met?: unknown; known?: unknown }>(KEY, {});
      mode = raw.mode === 'on' || raw.mode === 'asked' ? raw.mode : 'off';
      met = raw.met === true;
      known = cleanKnown(raw.known);
      if (mode === 'off') return;
      if (mode === 'on') known = look(lists(), known, 'start');
      due = true;
      patience = Date.now() + LOADING;
    },
    turn(on: boolean): void {
      if (!store || on === (mode !== 'off')) return;
      if (!on) return off();
      mode = 'asked';
      due = true;
      patience = Date.now() + LOADING;
      save();
      step();
      c.touch();
    },
    /** The answer to "Join your tones?". */
    join(yes: boolean): void {
      if (!store || !question) return;
      if (!yes) return off();
      if (blocked()) return;
      question = null;
      mode = 'on';
      const now = lists();
      apply(joined(now, store.read()));
    },
    /** iCloud's store changed, by its reason, or the app came to the front or leaves it (''). */
    changed(why: string): void {
      if (!store || mode === 'off') return;
      if (why === 'account' && met) {
        // these tones are not for another account, and those of the other account are not asked for
        off();
        return c.say(t('cloud.account'));
      }
      if (why === 'quota') {
        full = true;
        return c.touch();
      }
      if (why === 'server' || why === 'initial') {
        if (!met) {
          met = true;
          save();
        }
        patience = 0;
      }
      due = true;
      step();
    },
    /** Once a second while the app is open: what had to wait. */
    tick: step,
    /** The lists may have changed: notes when, so the later change can be used. */
    look(): void {
      if (!store || mode !== 'on') return;
      const now = lists();
      if (now.tones === seen?.tones && now.sets === seen.sets && now.guitars === seen.guitars) return;
      seen = now;
      const next = look(now, known, 'live');
      if (JSON.stringify(next) === JSON.stringify(known)) return;
      known = next;
      due = true;
      save();
    },
    view() {
      const device = c.host.system.startsWith('iPad') ? 'iPad' : 'iPhone';
      const quiet = mode !== 'off' && !question && !met && !store?.signedIn() && Date.now() >= patience;
      const state = !store ? 'none' : mode === 'off' ? 'off' : full ? 'full' : mode === 'asked' || quiet ? 'wait' : 'on';
      return {
        state, text: state === 'none' ? '' : t(`cloud.${state}`),
        problem: full ? { title: t('cloud.fullTitle'), text: t('cloud.fullText', { device }), settings: false }
          : quiet ? { title: t('cloud.quiet'), text: t('cloud.quietText', { device }), settings: true } : null,
        join: question && {
          counts: [[question.mine, t('cloud.here', { device })], [question.theirs, t('cloud.there')], [question.all, t('cloud.together')]].map(([n, label]) => ({ n, label })),
          text: [question.both ? t('cloud.both', { tones: countTones(question.both) }) : '', t('cloud.nothingLost')].filter(Boolean).join(' '),
        },
      };
    },
  };
}

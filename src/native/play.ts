// Playing a setlist in the native app: one song at a time. Next and Previous only show the tone; "Send as I go" makes
// them send it too. It is off when a setlist starts, asks before it goes on, naming the target, and goes off by itself
// as soon as anything is not as it was (autoOff in src/ui/action.ts). Every send is the one send (send.ts). The page's
// side of this is src/ui/play.ts.

import { t, type Key } from '../i18n/index.ts';
import { CORE } from '../tone/chain.ts';
import { cardSong, toneOf, type Setlist } from '../tone/setlist.ts';
import { actionState, autoOff, mainOf, type AutoOff } from '../ui/action.ts';
import type { Context } from './context.ts';
import { songTitle, typeName } from './names.ts';
import { LAST_SET } from './widgets.ts';

interface Playing {
  set: Setlist;
  at: number;
  /** The songs that were sent and read back completely. */
  sent: Set<number>;
  /** The guitar that was chosen at the start, for the songs without a saved tone. */
  guitar: string;
  /** Id of the device the song on the card was loaded for. */
  device: string;
  /** "Send as I go": the target it was turned on for, or undefined while it is off. */
  armed?: string;
  /** The target the question names, while it is open. */
  asked?: string;
  /** Why it went off, or cannot go on. */
  note: string;
  /** The song that was on the card when it went off by itself. */
  offAt?: number;
  /** The device's own words for a send that did not get as far as a result. */
  failed: string;
}

export interface Answer { ok: boolean; text: string }
const OFF: Record<AutoOff, Key> = { link: 'play.off.link', target: 'play.off.target', unconfirmed: 'play.off.unconfirmed', stopped: 'play.off.stopped', end: 'play.off.end' };
const no = (text: string): Answer => ({ ok: false, text });

/** What the Watch showed when a button was pressed. */
export interface Shown { id: string; at: number; title: string; auto: boolean }

export type Play = ReturnType<typeof createPlay>;

export function createPlay(c: Context) {
  let now: Playing | undefined;
  /** How many sends from this screen have ended, also those that were refused before they started. */
  let ended = 0;

  /** Whether this device can be sent to from here at all: not one that is set by hand or with a file. */
  const sends = (): boolean => c.dev().canSend() && !c.dev().preset && c.dev().link() !== 'none';

  function turnOff(why: AutoOff): void {
    if (now?.armed === undefined) return;
    now.armed = undefined;
    now.note = t(OFF[why]);
    now.offAt = now.at;
    c.touch();
  }

  /** Turns "Send as I go" off when something is not as it was when it was turned on. `ran`: right after a send, whether
   *  it ran. True when it is off. */
  function checkAuto(ran?: boolean): boolean {
    if (!now || now.armed === undefined) return true;
    // while the device is busy its target can be between two names; a send checks it by itself
    const target = c.dev().busy() ? now.armed : c.send.target();
    const why = autoOff({ playing: true, link: c.dev().link(), armed: now.armed, target, sent: ran === false ? { kind: 'idle' } : c.send.sent, ended: ran !== undefined });
    if (!why) return false;
    turnOff(why);
    return true;
  }

  /** Puts the song on the card. Nothing is sent. */
  function load(at: number): void {
    if (!now) return;
    now.at = at;
    now.failed = '';
    now.asked = undefined;
    const song = now.set.songs[at];
    const tone = toneOf(song, c.library.tones(), now.guitar, c.dev().id);
    c.card.put(cardSong(song), tone, { play: tone?.guitar ?? now.guitar });
    c.card.switchPart('rhythm', false, false); // the part a saved tone is for; this screen has no switch for it
  }

  async function sendNow(): Promise<void> {
    if (!now || c.send.busy()) return;
    now.failed = '';
    now.asked = undefined;
    await c.send.tone(now.armed === undefined ? undefined : c.dev().targetKey?.());
  }

  /** Previous and Next. A press while a send runs does nothing, also not later. */
  async function step(by: number): Promise<void> {
    if (!now || c.send.busy() || !now.set.songs[now.at + by]) return;
    const auto = !checkAuto();
    load(now.at + by);
    // the new song can have changed the target (the automatic rig choice)
    if (auto && !checkAuto()) await sendNow();
    c.touch();
  }

  /** Follows the connection and the target. */
  function render(): void {
    if (!now) return;
    checkAuto();
    if (now.device !== c.dev().id) {
      // another device: its own saved tone, and nothing was sent to it yet
      now.device = c.dev().id;
      now.sent.clear();
      load(now.at);
    }
  }

  function status(state: string): { text: string; kind: '' | 'ok' | 'err' } {
    const p = now as Playing;
    const s = c.send.sent;
    const d = c.dev();
    if (state === 'sending') return { text: c.statuses.send.text, kind: '' };
    if (state === 'lost') return { text: [p.failed, c.send.lost()].filter(Boolean).join(' '), kind: 'err' };
    if (p.failed) return { text: p.failed, kind: 'err' };
    if (state === 'off') return { text: t('play.notLinked'), kind: '' };
    if (state === 'target') return { text: d.chooseText ?? t('play.noTarget'), kind: '' };
    if (s.kind === 'verified') return { text: t('play.sent', { target: d.targetLabel(), n: s.ok }) + (s.skipped ? t('bar.skipped', { n: s.skipped }) : ''), kind: 'ok' };
    if (s.kind === 'unchecked') return { text: c.statuses.send.text, kind: '' };
    if (s.kind === 'unconfirmed') return { text: t('bar.partly', { ok: s.ok, total: s.total }), kind: 'err' };
    const heard = c.send.onDevice();
    if (!heard) return { text: t('play.notSent'), kind: '' };
    return { text: t(heard.same ? 'play.already' : 'play.notSentStill', { device: d.sendTo, song: heard.title }), kind: '' };
  }

  c.send.onChange((what) => {
    if (!now) return;
    now.asked = undefined;
    // a value turned on the device itself is the player's own doing
    if (what !== 'other') turnOff(what);
  });

  return {
    get on() { return !!now; },
    step, render,
    start(id: string): void {
      const set = c.setlists.byId(id);
      if (!set?.songs.length || c.send.busy()) return;
      now = { set, at: 0, sent: new Set(), guitar: c.card.guitar(), device: c.dev().id, failed: '', note: '' };
      c.store.set(LAST_SET, id);
      load(0);
    },
    /** A song from the list. It is only shown, also with "Send as I go" on: a row does not say Send. */
    jump(at: number): void {
      if (!now || c.send.busy() || at === now.at || !now.set.songs[at]) return;
      load(at);
      checkAuto();
      c.touch();
    },
    /** The player leaves. A saved tone chose its own guitar: back to the player's. */
    end(): void {
      if (!now) return;
      const guitar = now.guitar;
      now = undefined;
      if (c.card.guitar() !== guitar) c.card.chooseGuitar(guitar);
      c.touch();
    },
    send: sendNow,
    /** After every send, also one from the check sheet. */
    sent(ran: boolean): void {
      if (!now) return;
      ended++;
      const kind = c.send.sent.kind;
      if (ran && (kind === 'verified' || kind === 'unchecked')) now.sent.add(now.at);
      now.failed = ran && (c.send.hasReport || kind === 'unchecked') ? '' : c.statuses.send.text;
      checkAuto(ran);
      c.touch();
    },
    /** Turning the switch on only asks; the answer turns it on. */
    auto(isOn: boolean): void {
      if (!now || c.send.busy()) return;
      now.note = '';
      now.armed = now.asked = now.offAt = undefined;
      if (isOn && c.dev().link() === 'ready') {
        // the active rig changes with a footswitch, and the app would not know
        if (c.dev().targetFixed?.() === false) now.note = t('play.needsRig');
        else now.asked = c.send.target();
      }
      c.touch();
    },
    answer(yes: boolean): void {
      if (!now || now.asked === undefined) return;
      const armed = now.asked;
      now.asked = undefined;
      if (yes) {
        now.armed = armed;
        checkAuto();
      }
      c.touch();
    },
    /** Next or Previous from a shortcut, with what came of it in words. */
    async stepTo(by: number): Promise<Answer> {
      if (!now) return no(t('short.noSet'));
      if (c.send.busy()) return no(t('short.busy'));
      if (!now.set.songs[now.at + by]) return no(t(by > 0 ? 'short.last' : 'short.first'));
      const armed = now.armed !== undefined;
      await step(by);
      if (!now) return no(t('short.noSet'));
      const song = [songTitle(now.set.songs[now.at]), t('play.pos', { n: now.at + 1, total: now.set.songs.length })].join('. ') + '.';
      if (!armed) return { ok: true, text: song + ' ' + t('short.notSent') };
      const kind = c.send.sent.kind;
      const ok = (kind === 'verified' || kind === 'unchecked') && !now.failed;
      return { ok, text: [song, ok ? t(kind === 'unchecked' ? 'short.sentOnly' : 'short.sent', { target: c.dev().targetLabel() }) : now.failed || c.send.lost() || now.note || t('short.unconfirmed')].join(' ') };
    },
    /** For the widgets and the Live Activity: where the player is, and how the last send of this song ended. A result is only
     *  there when the device gave one; anything else is no result. */
    brief() {
      if (!now) return null;
      const { set, at, failed } = now;
      const state = sends() ? actionState(c.dev().link(), c.send.sent) : 'none';
      const result = (kind: '' | 'ok' | 'err', key?: Key) => ({ kind, text: key ? t(key) : '' });
      return {
        id: set.id, name: set.name, n: at + 1, total: set.songs.length, position: t('play.pos', { n: at + 1, total: set.songs.length }),
        title: songTitle(set.songs[at]), type: typeName(c.card.category()), next: set.songs[at + 1] ? songTitle(set.songs[at + 1]) : '',
        result: state === 'sending' ? result('', 'bar.sending') : state === 'lost' ? result('err', 'app.playPartly')
          : failed ? result('err', 'app.playFailed') : state === 'verified' ? result('ok', 'app.playSent') : state === 'unconfirmed' ? result('err', 'app.playPartly')
          : state === 'unchecked' ? result('', 'app.playUnchecked') : result(''),
      };
    },
    /** For the remote on the Watch. `can`: Send can run now; with "Send as I go" on, only Next and Previous send. `ended`: another
     *  number means that a send ended, however fast. `note`: "Send as I go" went off at this song. */
    remote() {
      const p = this.brief();
      if (!p || !now) return null;
      const link = sends() ? c.dev().link() : 'none';
      const busy = c.send.busy();
      return {
        id: p.id, name: p.name, at: now.at, songs: now.set.songs.map(songTitle), position: p.position, title: p.title, type: p.type, link,
        auto: now.armed !== undefined, busy, can: link === 'ready' && !busy && now.armed === undefined, result: p.result,
        ended, note: now.offAt === now.at ? t('app.watchAutoOff') : '',
      };
    },
    /** A press on the Watch: `by` songs further, or Send with 0. It counts for what the Watch showed and otherwise not at all: a
     *  second press on Next must not skip a song, one on a setlist that was changed must not send another song, and a button that
     *  said Next must not send. Answers at once; the send is still running then. */
    press(shown: Shown, by: number): Answer & { done?: Promise<void> } {
      if (!now) return no(t('short.noSet'));
      if (c.send.busy()) return no(t('short.busy'));
      const { set, at } = now;
      const auto = now.armed !== undefined;
      if (shown.id !== set.id || shown.at !== at || shown.title !== songTitle(set.songs[at]) || shown.auto !== auto) return no(t('app.watchOld'));
      if (by) {
        if (!set.songs[at + by]) return no(t(by > 0 ? 'short.last' : 'short.first'));
        const done = step(by);
        // it went off on the way (the connection, or a song with another rig): the button said send, and nothing is sent
        return auto && now.armed === undefined ? { ...no(t('app.watchAutoOff')), done } : { ok: true, text: '', done };
      }
      if (!this.remote()?.can) return no(t('short.notSent'));
      return { ok: true, text: '', done: sendNow() };
    },
    view() {
      if (!now) return null;
      const { set, at } = now;
      const song = set.songs[at];
      const d = c.dev();
      const last = at === set.songs.length - 1;
      const can = sends();
      const auto = now.armed !== undefined;
      const link = d.link();
      const state = actionState(link, c.send.sent);
      const { op, label } = mainOf(state, link);
      const groups = Object.values(d.groups());
      return {
        name: set.name, position: t('play.pos', { n: at + 1, total: set.songs.length }), at,
        title: songTitle(song), artist: song.song ? song.artist : '', type: typeName(c.card.category()),
        core: CORE.flatMap((k) => ((l) => (l ? [{ label: l, text: c.card.fmt(c.vals[k]), value: c.vals[k] }] : []))(groups.find((g) => k in g.p)?.p[k][1])),
        status: can ? status(state) : { text: t('play.byHand', { device: d.short }), kind: '' as const },
        hasReport: can && c.send.hasReport, op: can && op !== 'check' ? op : '', main: op === 'target' ? d.chooseText || t('bar.chooseRig') : label ? t(label) : d.sendLabel,
        auto, canAuto: can && (auto || link === 'ready'), showAuto: can,
        autoNote: auto ? t(d.unchecked ? 'play.autoOnOnly' : 'play.autoOn', { target: d.targetLabel() }) : now.note || t('play.autoNote'),
        ask: now.asked === undefined ? null : { title: t('play.ask', { target: d.targetLabel() }), note: t(d.unchecked ? 'play.askNoteOnly' : 'play.askNote') },
        previous: at > 0, previousLabel: t(auto ? 'play.sendPrev' : 'play.prev'),
        next: !last, nextLabel: t(last ? 'play.last' : auto ? 'play.sendNext' : 'play.next'), nextSong: last ? t('play.lastNote') : songTitle(set.songs[at + 1]),
        songs: set.songs.map((x, n) => ({ title: songTitle(x), facts: c.setlists.facts(x), sent: (now as Playing).sent.has(n) })),
      };
    },
  };
}

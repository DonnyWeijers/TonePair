// The logic of the native app without a page: what the player does comes in as actions, what the screens show goes out as
// views, one JSON text per section and only when it changed. The rules and the device engines are the website's own.
//
// While a send runs the tone, the device and the lists are locked: LOCKED says which actions wait for nothing and are
// refused then, as the page does by making its controls inert (src/ui/devices/lock.ts).

import { catalogue, LANGS, setLang, t, type Lang } from '../i18n/index.ts';
import { noteError, seenErrors } from '../lib/errors.ts';
import { hidden } from '../lib/private.ts';
import { composeReport, type ReportLog } from '../report.ts';
import type { Track } from '../search.ts';
import type { DeviceId } from '../devices/device.ts';
import type { Scope } from '../tone/library.ts';
import type { SlotName } from '../tone/params.ts';
import type { Keep } from '../tone/tone-file.ts';
import { createCard } from './card.ts';
import { createCheck, type Heard } from './check.ts';
import { createCloud } from './cloud.ts';
import { createContext, type Host } from './context.ts';
import { createDevices } from './devices.ts';
import { createFind } from './find.ts';
import { createLibrary } from './library.ts';
import { toneTitle } from './names.ts';
import { createPlay, type Answer } from './play.ts';
import { createSend } from './send.ts';
import { createSetlists } from './setlists.ts';
import { createWidgets } from './widgets.ts';

/** Any of these means that this is not a first visit (src/ui/first-run.ts). */
const SETTINGS = ['onboarded', 'device', 'gtr', 'guitars', 'artists', 'tones', 'setlists', 'songTypes', 'songParts', 'recentTracks', 'rigs', 'toneRefs', 'knobHintSeen'];

type Args = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => (typeof v === 'number' ? v : NaN);

export type Core = ReturnType<typeof createCore>;

export function createCore(host: Host, lang: Lang) {
  setLang(lang);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lists = true;
  const seen = new Map<string, string>();

  const c = createContext(host, (all) => {
    if (all) lists = true;
    timer ??= setTimeout(flush, 0);
  });
  c.send = createSend(c);
  c.card = createCard(c);
  c.devices = createDevices(c);
  c.play = createPlay(c);
  c.find = createFind(c);
  c.setlists = createSetlists(c);
  c.library = createLibrary(c);
  c.check = createCheck(c);
  c.cloud = createCloud(c);
  const widgets = createWidgets(c);
  c.library.load();
  c.card.load(c.library.tones());
  c.cloud.load();

  /** Works out the views and hands over the ones that changed. */
  function flush(): void {
    clearTimeout(timer);
    c.play.render(); // it can turn "Send as I go" off
    if (lists) c.cloud.look();
    const views: Record<string, () => unknown> = {
      tone: c.card.view, bar: c.send.view, device: c.devices.view, find: c.find.view, play: c.play.view, remote: () => c.play.remote(), asks: c.library.asksView,
      check: c.check.view, cloud: c.cloud.view,
      said: () => c.said,
      ...(lists ? { library: () => c.library.view(), setlists: c.setlists.view, guitars: c.card.guitarsView } : {}),
    };
    const all = lists;
    views.widgets = () => widgets.view(all);
    lists = false;
    for (const [section, view] of Object.entries(views)) {
      const json = JSON.stringify(view()) ?? 'null';
      if (seen.get(section) === json) continue;
      seen.set(section, json);
      host.show(section, json);
    }
    clearTimeout(timer);
    timer = undefined;
  }

  // ---------- the problem report ----------

  /** The text the player reads and shares. `lines`: the app's own log. */
  function report(a: Args): string {
    const d = c.dev();
    const send = c.send.ended;
    const logs: ReportLog[] = d.log?.() ?? [];
    const lines = Array.isArray(a.lines) ? a.lines.map(String) : [];
    if (lines.length) logs.push({ title: t('report.appLog'), lines });
    const cur = c.card.song();
    const songs = [...(cur && !cur.typed ? [cur] : []), ...c.find.recentSongs()].map((s) => `${s.artist} – ${s.song}`);
    const name = (id: DeviceId): string => ((x) => x.reportName ?? x.short)(c.devices.get(id));
    return composeReport({
      version: host.version, app: host.app, system: host.system, device: d.reportName ?? d.name, link: d.link(), demo: c.store.demo,
      guitar: c.card.pickups(), language: LANGS[lang], what: str(a.what),
      send: send && { ...send, device: name(send.device as DeviceId) }, errors: seenErrors(), logs, songs: a.songs === true ? [...new Set(songs)] : null,
    }, hidden());
  }

  // ---------- Shortcuts and Siri ----------

  const no = (text: string): Answer => ({ ok: false, text });
  let running = false;

  /** Opens the saved tone for `name`, as it was saved, and sends it to the connected device. */
  async function sendNamed(name: string): Promise<Answer> {
    if (c.play.on) return no(t('short.playing'));
    if (c.send.busy()) return no(t('short.busy'));
    const tone = c.library.byName(name);
    if (!tone) return no(t('short.noTone', { name }));
    if (tone === 'several') return no(t('short.several', { name }));
    if (!(await c.library.open(tone, true)) || c.card.shown()?.id !== tone.id) return no(t('short.notOpened'));
    const d = c.dev(); // opening can take a moment
    const title = toneTitle(tone);
    if (!d.canSend() || d.preset || d.link() === 'none') return no(t('short.byHand', { title }));
    if (d.link() === 'off') return no(t('short.off', { title, device: d.sendTo }));
    if (d.link() === 'target') return no(d.chooseText ? `${title}. ${t('short.notSent')} ${d.chooseText}.` : t('short.target', { title }));
    if (c.send.busy()) return no(t('short.busy'));
    const ran = await c.send.tone(d.targetKey?.());
    const { sent } = c.send;
    if (ran && sent.kind === 'verified') return { ok: true, text: `${title}. ${t('short.sent', { target: d.targetLabel() })}` };
    if (ran && sent.kind === 'unchecked') return { ok: true, text: `${title}. ${t('short.sentOnly', { target: d.short })}` };
    return no(`${title}. ${c.send.lost() || c.statuses.send.text || t('short.unconfirmed')}`);
  }

  /** One at a time: a second press while the first one runs is refused, never done later. `sheet`: a sheet is open, so
   *  the player is in the middle of something. */
  async function shortcut(a: Args): Promise<Answer> {
    if (running) return no(t('short.busy'));
    if (a.sheet === true) return no(t('short.dialog'));
    running = true;
    try {
      if (a.what === 'next') return await c.play.stepTo(1);
      if (a.what === 'previous') return await c.play.stepTo(-1);
      if (a.what === 'send') return await sendNamed(str(a.name));
      return no('Unknown action');
    } catch (e) {
      return no((e as Error).message);
    } finally {
      running = false;
    }
  }

  /** A press on the Watch. Like a shortcut: refused while something runs or a sheet is open, and never done later. */
  function remote(a: Args): Answer {
    if (running) return no(t('short.busy'));
    if (a.sheet === true) return no(t('short.dialog'));
    const by = { next: 1, previous: -1, send: 0 }[str(a.what)];
    if (by === undefined) return no('Unknown action');
    const { done, ...answer } = c.play.press({ id: str(a.id), at: num(a.at), title: str(a.title), auto: a.auto === true }, by);
    if (done) {
      running = true;
      void done.catch((e: Error) => noteError(e.message)).finally(() => { running = false; flush(); });
    }
    return answer;
  }

  // ---------- actions ----------

  const { card, check, devices, find, library, setlists, play, send } = c;
  let heard: Track | null = null;

  /** What the player can do at any time. */
  const FREE: Record<string, (a: Args) => unknown> = {
    undo: () => { if (!send.busy()) c.undo(); },
    said: () => { c.said = null; },
    format: (a) => card.fmt(num(a.value)),
    stopScan: () => devices.kemper.stopScan(),
    keepResult: () => send.keep(),
    saveView: () => library.saveView(),
    library: (a) => library.view(str(a.find)),
    addView: (a) => setlists.addView(str(a.id), str(a.find)),
    share: (a) => library.share(str(a.id)),
    readFile: (a) => library.readFile(str(a.name), str(a.text)),
    keep: (a) => library.keep(str(a.how) as Keep),
    cancelImport: () => library.cancelImport(),
    closeLink: () => library.closeLink(),
    clearSearch: () => find.clear(),
    playAnswer: (a) => play.answer(a.yes === true),
    report, shortcut, remote,
    checkStart: () => check.start(),
    checkStop: () => check.stop(),
    checkRetry: () => check.retry(),
    checkHalt: () => check.halt(),
    checkSkip: () => check.skip(),
    checkAgain: () => check.again(),
    checkMeasure: () => check.measure(),
    checkFile: (a) => check.fromFile(str(a.name), str(a.artist), str(a.song), Array.isArray(a.frames) ? (a.frames as Heard[]) : null),
    removeRef: (a) => check.removeRef(num(a.id)),
    error: (a) => noteError(str(a.text)),
    exportAll: () => library.exportAll(),
    exportTone: (a) => library.exportOne(str(a.id)),
    exportSet: (a) => setlists.exportOne(str(a.id)),
    cloud: (a) => c.cloud.turn(a.on === true),
    cloudJoin: (a) => c.cloud.join(a.yes === true),
    cloudChanged: (a) => c.cloud.changed(str(a.why)),
  };

  /** What changes the tone, the device or the lists: refused while a send, a scan or a read runs. */
  const LOCKED: Record<string, (a: Args) => unknown> = {
    search: (a) => find.search(str(a.text)),
    pick: (a) => find.pickResult(num(a.n)),
    pickRecent: (a) => find.pickRecent(num(a.n)),
    pickExample: (a) => find.pickExample(num(a.n)),
    ownType: () => find.ownType(),
    clearRecent: () => find.clearRecent(),
    heard: async (a) => {
      const found = await find.heard((a.song ?? {}) as Args);
      heard = found?.track ?? null;
      return found;
    },
    pickHeard: () => (heard ? find.pickHeard(heard) : false),
    pickPlaying: (a) => find.pickPlaying(str(a.title), str(a.artist)),

    knob: (a) => card.knob(str(a.key), num(a.value)),
    typed: (a) => card.typed(str(a.key), str(a.text)),
    resetKnob: (a) => card.resetKnob(str(a.key)),
    block: (a) => card.block(str(a.id), a.on === true),
    effect: (a) => card.effect(str(a.id), num(a.type)),
    slot: (a) => card.slot(str(a.id), str(a.slot) as SlotName),
    type: (a) => card.chooseType(str(a.id)),
    step: (a) => card.step(num(a.by)),
    openLast: () => card.openLast(),
    part: (a) => card.switchPart(a.part === 'lead' ? 'lead' : 'rhythm'),
    live: (a) => card.setLive(a.on === true),
    toggleSaved: () => card.toggleSaved(),
    guitar: (a) => card.chooseGuitar(str(a.id)),
    addGuitar: (a) => card.addGuitar(str(a.base), str(a.name)),
    editGuitar: (a) => card.editGuitar(str(a.id), { name: a.name as string, base: a.base as string, trim: a.trim as number }),
    removeGuitar: (a) => card.removeGuitar(str(a.id)),

    send: () => send.tone(),
    sendOld: () => send.old(),

    device: (a) => devices.choose(str(a.id)),
    connect: () => devices.connect(),
    demo: (a) => devices.setDemo(a.on === true),
    target: (a) => c.dev().chooseTarget(str(a.id)),
    diagnose: () => devices.kemper.diagnose(),
    loadRig: () => devices.kemper.loadRig(),
    scan: (a) => devices.kemper.scan(num(a.from), num(a.to)),
    matchRig: () => devices.kemper.match(),
    kemper: (a) => devices.kemper.set(str(a.what), String(a.value)),
    fxRead: () => devices.fx100.read(),
    fxAmp: (a) => devices.fx100.setAmp(a.on === true),
    ccOutput: (a) => devices.cc.pick(str(a.id)),
    ccName: (a) => devices.cc.rename(str(a.name)),
    ccChannel: (a) => devices.cc.channel(num(a.channel)),
    ccNumber: (a) => devices.cc.number(str(a.key), str(a.number)),
    ccTest: (a) => devices.cc.test(str(a.key)),
    amp: (a) => devices.manual.choose(str(a.id)),
    addAmp: () => devices.manual.add(),
    editAmp: (a) => devices.manual.edit(str(a.id), (a.to ?? {}) as Args),
    removeAmp: (a) => devices.manual.remove(str(a.id)),

    checkTry: () => check.tryIt(),
    checkTune: () => check.tune(),
    checkRhythm: () => check.toRhythm(),

    save: (a) => {
      const tone = library.save(a.scope as Scope | undefined, a.name as string | undefined);
      const more = tone ? check.saved(tone.scope === 'song') : '';
      if (more) c.say(`${c.said?.text ?? ''} ${more}`.trim());
      return !!tone;
    },
    open: async (a) => ((x) => (x ? library.open(x, a.asSaved === true) : false))(library.byId(str(a.id))),
    rename: (a) => library.rename(str(a.id), str(a.name)),
    duplicate: (a) => library.duplicate(str(a.id)),
    remove: (a) => { library.remove(str(a.id)); return true; },
    openLink: (a) => library.openLink(str(a.text)),
    saveLink: (a) => library.saveLink(a.both !== false),
    lookAtLink: () => library.lookAtLink(),
    runImport: () => library.runImport(),

    newSet: (a) => setlists.create(str(a.name), str(a.tone)),
    renameSet: (a) => setlists.rename(str(a.id), str(a.name)),
    removeSet: (a) => setlists.remove(str(a.id)),
    moveSong: (a) => setlists.move(str(a.id), num(a.from), num(a.to)),
    removeSong: (a) => setlists.removeSong(str(a.id), num(a.n)),
    addSong: (a) => setlists.add(str(a.id), { tone: str(a.tone), recent: a.recent as number }),
    play: (a) => play.start(str(a.id)),
    playStep: (a) => play.step(a.by === -1 ? -1 : 1),
    playJump: (a) => play.jump(num(a.n)),
    playSend: () => play.send(),
    playEnd: () => play.end(),
    playAuto: (a) => play.auto(a.on === true),

    onboarded: async (a) => {
      if (a.device) await devices.choose(str(a.device));
      if (a.guitar) card.chooseGuitar(str(a.guitar));
      c.store.set('onboarded', true);
    },
  };

  return {
    /** Does what the player asked. The views that changed are out when it returns; what takes time answers with a
     *  promise, and the views are out when that is done. Null when it is not possible now. */
    act(name: string, args: Args = {}): unknown {
      const free = Object.hasOwn(FREE, name);
      if (!free && !Object.hasOwn(LOCKED, name)) throw new Error('Unknown action: ' + name);
      if (!free && send.busy()) return null;
      const answer = (free ? FREE[name] : LOCKED[name])(args);
      flush();
      return answer instanceof Promise ? answer.finally(flush) : answer;
    },
    /** What the app needs at the start: the texts, the devices and guitars to choose from, and whether this is a first visit. */
    start() {
      flush();
      return { lang, texts: catalogue(), devices: devices.list(), first: !SETTINGS.some((k) => c.store.get<unknown>(k, null) !== null) };
    },
    /** Once a second while the app is open. */
    tick(): void {
      devices.fx100.tick();
      c.cloud.tick();
    },
    /** For the tests. */
    context: c,
  };
}

// The tone on the screen: the suggested or the saved tone of a song, its tone type, part, guitar and knobs. The page's
// side of this is src/ui/result.ts, part.ts and knobs.ts; the rules are in src/tone/.

import { t } from '../i18n/index.ts';
import type { Track } from '../search.ts';
import type { Song } from '../state.ts';
import { level, parseShown, showValue } from '../tone/amps.ts';
import { blockOn, chainOf, chainOrder, CORE, onFor, panelKeys } from '../tone/chain.ts';
import { CATS, DEFAULT_GUITAR, GTR, isCategory, PRESET, REC, type Category, type Settings } from '../tone/data.ts';
import { addGuitar, cleanGuitars, guitarList, guitarOf, migrate, withoutGuitar, type OwnGuitar } from '../tone/guitars.ts';
import { findTone, sameSound, type LibraryTone } from '../tone/library.ts';
import { FX_TYPES, G, type SlotName } from '../tone/params.ts';
import { leadPart, type Part } from '../tone/part.ts';
import { knobValues, pickupNote, recordingGear, songKey, suggest, type SavedTone, type Suggestion } from '../tone/suggest.ts';
import type { Context } from './context.ts';
import { deviceName } from './names.ts';

/** Everything that differs between the rhythm and the lead part. */
interface Snap {
  vals: Settings;
  on: Record<string, boolean>;
  fxType: Record<string, number>;
  fxChosen: Record<string, boolean>;
}

/** The tone that was open last, for the widget with its knobs and to open it again. `shape`: the device and the knobs it had. */
interface Last extends Snap {
  song: Song;
  track: Track | null;
  tone: string;
  category: string;
  part: Part;
  /** The part that was not shown, when it had been made. */
  other: Snap | null;
  /** The suggestion was shown although there is a saved tone. */
  plain: boolean;
  guitar: string;
  shape: string;
  view: ReturnType<Card['brief']>;
}
const LAST_KEY = 'lastTone';

/** Where versions before "My tones" kept one tone per artist and guitar (src/ui/saved.ts). */
export const OLD_KEY = 'artists';
const record = (raw: unknown): Record<string, unknown> => (raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {});

export type Card = ReturnType<typeof createCard>;

export function createCard(c: Context) {
  const { vals, on, fxType, fxChosen, store } = c;
  let song: Song | null = null;
  let track: Track | null = null;
  /** The genre tags of the search: null when they could not be reached, undefined when nothing was looked up. */
  let tags: string | null | undefined;
  let category = 'crunch';
  let guitar = DEFAULT_GUITAR;
  let own: OwnGuitar[] = [];
  let description = '';
  let recording = '';
  /** The suggested value of each knob: a double tap returns to it. */
  let start: Settings = {};

  /** The saved tone the card was opened with from the list, which can be one its song would not get by itself. */
  let picked: LibraryTone | undefined;
  /** The player asked for the suggestion of a song that has a saved tone. */
  let plain = false;
  /** The saved tone on the card, until another tone type, song or guitar. */
  let shown: LibraryTone | undefined;
  /** Id of the saved tone that was on the card and is not in the list any more; it comes back with an undo. */
  let removed = '';
  /** The tone type is one the player is trying out, not a suggestion. */
  let trying = false;
  /** Somebody else's tone (a link): sending it does not make it the suggestion or the player's own. */
  let looking = false;

  // ---------- the parts ----------

  let part: Part = 'rhythm';
  /** The part that is not shown (or has not been made yet). */
  const kept: Partial<Record<Part, Snap>> = {};
  const snap = (): Snap => ({ vals: { ...vals }, on: { ...on }, fxType: { ...fxType }, fxChosen: { ...fxChosen } });
  const rhythm = (): Snap => (part === 'rhythm' ? snap() : (kept.rhythm as Snap));

  function deriveLead(from: Snap): Snap {
    const lead = isCategory(category) ? leadPart(category, from.vals, from.on) : { params: from.vals, on: from.on };
    const out: Snap = { vals: lead.params, on: lead.on, fxType: { ...from.fxType }, fxChosen: { ...from.fxChosen } };
    // a block that is switched on now gets the effect type the tone type suggests, unless the player chose one
    for (const g in FX_TYPES) {
      if (out.on[g] && !from.on[g] && !out.fxChosen[g]) out.fxType[g] = (isCategory(category) && REC[category].types?.[g]) || 0;
    }
    return out;
  }

  const songParts = (): Record<string, string> => record(store.get('songParts', {})) as Record<string, string>;
  const rememberedPart = (): Part => (song && songParts()[songKey(song)] === 'lead' ? 'lead' : 'rhythm');

  /** `live`: with "Adjust live" on, send the knobs that changed. `keep`: the song starts with this part next time. */
  function switchPart(next: Part, live = true, keep = true): void {
    if (next === part) return;
    const before = snap();
    const to = kept[next] ?? deriveLead(before);
    kept[part] = before;
    delete kept[next];
    part = next;
    Object.assign(vals, to.vals);
    Object.assign(on, to.on);
    Object.assign(fxType, to.fxType);
    Object.assign(fxChosen, to.fxChosen);
    if (keep && song) {
      const all = songParts();
      delete all[songKey(song)];
      if (part === 'lead') all[songKey(song)] = 'lead';
      store.set('songParts', Object.fromEntries(Object.entries(all).slice(-300)));
    }
    fresh();
    if (live && c.live) sendChanges(before);
  }

  /** Sends what differs from `before` with the live methods of the device, which check the rig or the tone themselves. */
  function sendChanges(before: Snap): void {
    const d = c.dev();
    const groups = d.groups();
    for (const g in FX_TYPES) if ((fxType[g] ?? 0) !== (before.fxType[g] ?? 0)) d.liveType?.(g);
    for (const g in groups) {
      for (const k in groups[g].p) if (vals[k] !== before.vals[k]) d.liveKnob(g, k);
      if (groups[g].fx && !!on[g] !== !!before.on[g]) d.liveSwitch(g, !!on[g]);
    }
  }

  // ---------- the tone ----------

  const fill = (src: Settings | null, offsets = true): void => {
    Object.assign(vals, knobValues(src, offsets ? guitarOf(guitar, own).offsets : {}));
    // a device with the player's own amp shapes the values for it; a saved tone was shaped when it was saved
    c.dev().fold?.(vals, offsets ? undefined : (src ?? undefined));
  };
  const setOn = (cat: string): void => {
    Object.assign(on, onFor(cat));
    // effect types only for blocks that are on: a block that stays off keeps whatever effect the rig has there
    for (const g in FX_TYPES) {
      fxType[g] = (isCategory(cat) && on[g] && REC[cat].types?.[g]) || 0;
      fxChosen[g] = false;
    }
  };
  /** The knobs hold other values: these are where they start, and what was read back says nothing about them. */
  function fresh(): void {
    c.dev().invalidateCheck();
    start = { ...vals };
    c.touch();
  }

  const tones = (): LibraryTone[] => c.library.tones();
  const toneFor = (s: Song): LibraryTone | undefined => findTone(tones(), s, guitar, c.dev().id);
  /** The saved tone for the song on the card, also while its suggestion is shown. */
  const toneForCard = (): LibraryTone | undefined => picked ?? (song ? toneFor(song) : undefined);

  /** The tone type the player sent per song ("artist|song"), newest last. */
  const songTypes = (): Record<string, string> => record(store.get('songTypes', {})) as Record<string, string>;
  function rememberType(cat: string | null): void {
    if (!song) return;
    const all = songTypes();
    delete all[songKey(song)];
    if (cat) all[songKey(song)] = cat;
    store.set('songTypes', Object.fromEntries(Object.entries(all).slice(-300)));
  }

  /** The suggestion for the song on the card; `mine` false leaves out the tone type the player sent for it before. */
  const analyse = (mine = true): Suggestion => suggest(song as Song, plain ? undefined : toneForCard(), mine ? songTypes()[songKey(song as Song)] : undefined);

  /** What a saved tone is for, and where it differs from what TonePair would suggest. */
  function savedLine(tone: LibraryTone): string {
    const facts = { artist: tone.artist, guitar: guitarOf(tone.guitar, own).name, device: deviceName(tone.device) };
    const line = t(tone.scope === 'song' ? (tone.device ? 'saved.forSong' : 'saved.forSongAny') : tone.device ? 'saved.forArtist' : 'saved.forArtistAny', facts);
    if (!song || c.dev().adapts?.()) return line; // values shaped for the player's own amp do not compare
    const j = suggest(song, undefined, songTypes()[songKey(song)]);
    if (j.category !== tone.category) return line + ' ' + t('saved.otherType', { type: isCategory(j.category) ? CATS[j.category] : j.category });
    const suggested = knobValues(j.params, guitarOf(tone.guitar, own).offsets);
    const knobs = Object.values(c.dev().groups()).flatMap((g) => Object.entries(g.p));
    const off = knobs.filter(([k]) => k in tone.params && k in suggested && Math.abs(tone.params[k] - suggested[k]) > 0.05).map(([, p]) => p[1]);
    if (!off.length) return line;
    return line + ' ' + (off.length > 3 ? t('saved.diffMany', { n: off.length }) : t('saved.diff', { list: off.join(', ') }));
  }
  const describe = (j: Suggestion): string => (j.saved && shown ? savedLine(shown) : j.description || '');

  function show(j: Suggestion): void {
    trying = looking = false;
    shown = j.saved ? toneForCard() : undefined;
    removed = '';
    fill(j.params, !j.saved);
    description = describe(j);
    recording = [recordingGear(j.gear), recordingGear(j.gear) && pickupNote(j.gear, guitarOf(guitar, own))].filter(Boolean).join(' ');
    category = Object.hasOwn(CATS, j.category) ? j.category : 'crunch';
    setOn(category);
    for (const [g, id] of Object.entries(j.types ?? {})) {
      fxType[g] = id;
      fxChosen[g] = true;
    }
    part = 'rhythm';
    delete kept.lead;
    delete kept.rhythm;
    fresh();
    switchPart(rememberedPart(), false);
    c.devices.toneChanged();
  }

  /** The type on the card was just sent or remembered: when it is the suggestion now, the card says so. */
  function settled(): void {
    const now = analyse();
    if (!trying || now.category !== category) return;
    trying = false;
    shown = now.saved ? toneForCard() : undefined;
    description = describe(now);
  }

  function chooseType(cat: string): void {
    if (!song || !isCategory(cat)) return;
    // back to a suggested type: its exact values, not the type's average ones
    const suggested = [analyse(), analyse(false)].find((s) => s.category === cat);
    if (suggested) return show(suggested);
    trying = true;
    looking = false;
    shown = undefined;
    removed = '';
    description = t('save.trying', { type: CATS[cat] });
    const was = rememberedPart();
    category = cat;
    fill(PRESET[cat]);
    setOn(cat);
    part = 'rhythm';
    delete kept.lead;
    delete kept.rhythm;
    fresh();
    switchPart(was, false);
    c.devices.toneChanged();
  }

  // ---------- the guitars ----------

  function chooseGuitar(id: string, keep = true): void {
    guitar = guitarList(own).some(([k]) => k === id) ? id : DEFAULT_GUITAR;
    if (keep) store.set('gtr', guitar);
    if (picked && picked.guitar !== guitar) picked = undefined;
    plain = false;
    c.touch(true);
    if (!song) return;
    const tried = trying ? category : '';
    show(analyse());
    if (tried) chooseType(tried);
  }
  function guitarsChanged(choose = guitar): void {
    store.set('guitars', own);
    chooseGuitar(choose);
  }

  const groupOf = (k: string): string | undefined => Object.entries(c.dev().groups()).find(([, g]) => Object.hasOwn(g.p, k))?.[0];
  const fmt = (v: number): string => {
    const scale = c.dev().scale?.();
    const text = showValue(v, scale);
    return scale === 'clock' ? t('amp.clock', { h: text }) : text;
  };

  /** The knobs nearly every amp has, as far as the device has them. */
  const coreKnobs = () => {
    const groups = Object.values(c.dev().groups());
    return CORE.flatMap((k) => ((g) => (g ? [{ key: k, label: g.p[k][1], value: vals[k], text: fmt(vals[k]) }] : []))(groups.find((g) => Object.hasOwn(g.p, k))));
  };

  // ---------- the tone that was open last ----------

  const shape = (): string => [c.dev().id, ...Object.values(c.dev().groups()).flatMap((g) => Object.keys(g.p))].join();

  /** Puts stored knobs, blocks and effect types in `to`, as far as they are of this version. */
  function restore(to: Snap, from: Partial<Snap>): void {
    for (const [k, v] of Object.entries(record(from.vals))) if (k in to.vals && typeof v === 'number' && v >= 0 && v <= 10) to.vals[k] = v;
    for (const [g, v] of Object.entries(record(from.on))) if (g in to.on) to.on[g] = v === true;
    for (const [g, v] of Object.entries(record(from.fxType))) if (g in FX_TYPES && typeof v === 'number') to.fxType[g] = v;
    for (const [g, v] of Object.entries(record(from.fxChosen))) if (g in FX_TYPES) to.fxChosen[g] = v === true;
  }

  /** Puts the tone that was open last on the card again when the card is empty, with its knobs as they were left. For another
   *  device or guitar they are worked out again. False when there is none. */
  function openLast(): boolean {
    if (song && !looking) return true;
    const last = store.get<Partial<Last> | null>(LAST_KEY, null);
    if (typeof last?.song?.song !== 'string' || typeof last.song.artist !== 'string') return false;
    // the player's guitar stays: a saved tone for another one is not for now
    const tone = tones().find((x) => x.id === last.tone && x.guitar === guitar);
    api.put({ ...last.song, genre: last.song.genre ?? '' }, tone, { track: last.track ?? undefined, play: guitar });
    if (last.plain && shown) api.toggleSaved();
    if (last.category !== category) chooseType(last.category ?? '');
    if (last.part === 'lead' || last.part === 'rhythm') switchPart(last.part, false, false);
    if (last.shape === shape() && last.guitar === guitar && last.category === category) {
      restore(c, last);
      const hidden = part === 'lead' ? 'rhythm' : 'lead';
      if (last.other && typeof last.other === 'object') {
        const to = kept[hidden] ?? deriveLead(snap());
        restore(to, last.other);
        kept[hidden] = to;
      }
    }
    c.touch();
    return true;
  }

  /** The tone on the card as it would be saved: the rhythm part, whichever part is shown. */
  function toneNow(): SavedTone {
    const r = rhythm();
    const types = Object.fromEntries(Object.entries(r.fxType).filter(([g]) => r.fxChosen[g]));
    return { category, params: { ...r.vals }, ...(Object.keys(types).length ? { types } : {}) };
  }
  const isSaved = (): boolean => !!shown && sameSound({ ...shown, params: { ...toneNow().params, ...shown.params } }, toneNow());

  const api = {
    fmt, openLast, toneNow, isSaved, switchPart, chooseGuitar, chooseType, songTypes, toneFor,
    song: (): Song | null => song,
    category: (): string => category,
    part: (): Part => part,
    guitar: (): string => guitar,
    shown: (): LibraryTone | undefined => shown,
    own: (): OwnGuitar[] => own,
    guitarName: (id: string): string => guitarOf(id, own).name,
    pickup: () => guitarOf(guitar, own).pickup,
    pickups: (): string => GTR[own.find((g) => g.id === guitar)?.base ?? guitar]?.name ?? t('common.unknown'),
    /** Whether a knob is off the value it was suggested at. */
    turned: (): boolean => Object.keys(start).some((k) => vals[k] !== start[k]),

    /** Reads the guitars. `tones`: what still refers to the guitars of earlier versions. */
    load(tones: LibraryTone[]): void {
      const stored: unknown = store.get('gtr', DEFAULT_GUITAR);
      const clean = cleanGuitars(store.get('guitars', []));
      own = migrate(clean, stored, [...Object.keys(record(store.get(OLD_KEY, {}))), ...tones.map((x) => '|' + x.guitar)]);
      if (own.length !== clean.length) store.set('guitars', own);
      guitar = typeof stored === 'string' && guitarList(own).some(([k]) => k === stored) ? stored : DEFAULT_GUITAR;
    },

    /** Puts a song on the card, with the saved tone it was opened with, if any. `play`: the guitar to play it with, for
     *  a setlist, which is not stored. */
    put(next: Song, tone?: LibraryTone, more: { track?: Track; tags?: string | null; play?: string } = {}): void {
      song = next;
      track = more.track ?? null;
      tags = more.tags;
      picked = tone;
      plain = false;
      const want = more.play ?? tone?.guitar;
      if (want !== undefined && want !== guitar && guitarList(own).some(([k]) => k === want)) {
        guitar = want;
        if (more.play === undefined) store.set('gtr', guitar);
        c.touch(true);
      }
      show(analyse());
    },
    /** The tone just put on the card is somebody else's: it is not saved, and not the suggestion. */
    look(): void {
      picked = shown = undefined;
      trying = looking = true;
      description = t('shared.look');
      c.touch();
    },
    refill(): void {
      if (song) show(analyse());
      else openLast();
    },
    toggleSaved(): void {
      if (!song) return;
      plain = !!shown;
      show(analyse());
    },
    step(by: number): void {
      const keys = Object.keys(CATS);
      const to = keys[keys.indexOf(category) + by];
      if (to) chooseType(to);
    },

    knob(k: string, v: number): void {
      const g = groupOf(k);
      if (!g || !Number.isFinite(v)) return;
      c.dev().invalidateCheck();
      vals[k] = Math.round(Math.min(10, Math.max(0, v)) * 10) / 10;
      if (c.live) c.dev().liveKnob(g, k);
      c.touch();
    },
    /** A value as it was typed, on the scale of the device; false when it is none. */
    typed(k: string, raw: string): boolean {
      const v = parseShown(raw, c.dev().scale?.());
      if (v === undefined) return false;
      this.knob(k, v);
      return true;
    },
    resetKnob(k: string): void {
      if (k in start) this.knob(k, start[k]);
    },
    block(g: string, isOn: boolean): void {
      c.dev().invalidateCheck();
      on[g] = isOn;
      // without a choice of the player, a block switched on gets the effect type the tone type suggests, and one
      // switched off leaves the effect in its slot alone
      if (c.dev().fxTypes && g in FX_TYPES && !fxChosen[g]) {
        fxType[g] = (isOn && REC[category as Category]?.types?.[g]) || 0;
        if (c.live) c.dev().liveType?.(g);
      }
      if (c.live) c.dev().liveSwitch(g, isOn);
      c.touch();
    },
    effect(g: string, type: number): void {
      c.dev().invalidateCheck();
      fxType[g] = type;
      fxChosen[g] = true;
      if (c.live) c.dev().liveType?.(g);
      c.touch();
    },
    slot(g: string, slot: SlotName): void {
      c.dev().invalidateCheck();
      c.devices.kemper.setSlot(g, slot);
      c.touch();
    },
    setLive(isOn: boolean): void {
      c.live = isOn;
      c.dev().onLiveToggle();
      c.touch();
    },

    /** After a send: the tone type that went out is the suggestion for this song next time. */
    keepType(): void {
      if (!song || looking) return;
      rememberType(category === analyse(false).category ? null : category);
      settled();
      c.touch(true); // the setlists show it
    },
    /** After saving: the card holds this saved tone now, with the knobs as they are. */
    saved(tone: LibraryTone): void {
      picked = shown = tone;
      plain = trying = looking = false;
      removed = '';
      rememberType(null); // the saved tone carries the tone type now
      description = savedLine(tone);
      c.touch();
    },
    /** The list of saved tones changed. The knobs stay as they are, also when the tone on the card was removed. */
    tonesChanged(): void {
      const now = tones();
      picked = picked && now.find((x) => x.id === picked!.id);
      const was = shown;
      shown = now.find((x) => x.id === (was?.id ?? removed));
      if (was && !shown) removed = was.id;
      if (shown) description = savedLine(shown);
      else if (was) description = t('saved.removed');
      c.touch(true);
    },
    /** Another device was chosen: its own saved tone, or the same knobs shaped for it. */
    deviceChanged(shaped: boolean): void {
      if (picked?.device && picked.device !== c.dev().id) picked = undefined;
      c.touch(true);
      if (!song) return void openLast();
      const another = !plain && toneForCard()?.id !== shown?.id && !trying;
      if (shaped || another) show(analyse());
      else fresh();
    },

    // ---------- the player's own guitars ----------
    addGuitar(base: string, name: string): void {
      own = addGuitar(own, base);
      const g = own[own.length - 1];
      g.name = name.trim().slice(0, 40) || g.name;
      guitarsChanged(g.id);
    },
    editGuitar(id: string, to: { name?: string; base?: string; trim?: number }): void {
      const g = own.find((x) => x.id === id);
      if (!g) return;
      if (to.name !== undefined) g.name = to.name.trim().slice(0, 40) || GTR[g.base].name;
      if (to.base !== undefined && Object.hasOwn(GTR, to.base)) g.base = to.base;
      if (to.trim !== undefined && [-1, 0, 1].includes(to.trim)) g.trim = to.trim;
      own = [...own];
      guitarsChanged();
    },
    removeGuitar(id: string): void {
      own = own.filter((x) => x.id !== id);
      store.set(OLD_KEY, withoutGuitar(record(store.get(OLD_KEY, {})), id));
      c.library.set(tones().filter((x) => x.guitar !== id));
      guitarsChanged();
    },
    /** The guitars after an import added some, or after iCloud brought changes. */
    setGuitars(next: OwnGuitar[]): void {
      if (next === own) return;
      own = next;
      store.set('guitars', own);
      if (!guitarList(own).some(([k]) => k === guitar)) chooseGuitar(guitar); // iCloud: removed on another device
      c.touch(true);
    },

    view() {
      if (!song) return null;
      const d = c.dev();
      const groups = d.groups();
      const tips = isCategory(category) ? REC[category].tips : {};
      const slotOf = c.devices.kemper.slotOf;
      const order = chainOrder(chainOf(groups).map((g) => ({ key: g, slot: groups[g].slot ? slotOf(g) : undefined, fx: !!groups[g].fx })));
      const knob = (g: string, k: string) => ({
        key: k, label: groups[g].p[k][1], value: vals[k], text: fmt(vals[k]), start: start[k] ?? vals[k],
      });
      const g = guitarOf(guitar, own);
      const other = !shown && toneForCard();
      const keys = Object.keys(CATS);
      const at = keys.indexOf(category);
      return {
        title: song.song || '?', artist: song.typed ? '' : song.artist || '?',
        artwork: track?.artworkUrl100?.replace('/100x100bb.', '/300x300bb.') ?? '', page: track?.trackViewUrl ?? '',
        eyebrow: t(shown ? 'saved.eyebrow' : 'result.eyebrow'), saved: isSaved(), mine: !!shown,
        toggle: !shown && !other && !removed ? '' : t(shown || !other ? 'saved.showSuggestion' : 'saved.showMine'),
        description, recording, tags: tags ? tags : tags === null ? null : '',
        note: d.canSend() || d.adapts?.() ? d.noteText() : t('ready.noteManual'),
        type: { id: category, name: isCategory(category) ? CATS[category] : '' },
        types: keys.map((id) => ({ id, name: CATS[id as Category] })), previous: at > 0, next: at >= 0 && at < keys.length - 1,
        part, partTip: part === 'lead' ? t('part.tip', { raise: d.raiseText }) : '',
        guitar: { id: guitar, name: g.name, note: [isCategory(category) ? g.pick[category] : '', g.note].filter(Boolean).join(' ') },
        core: coreKnobs().map((k) => ({ ...k, start: start[k.key] ?? k.value })),
        blocks: order.map((id) => {
          const group = groups[id];
          const types = group.slot && d.fxTypes ? FX_TYPES[id] : undefined;
          return {
            id, name: t(('chain.' + id) as 'chain.in'), title: group.t, on: blockOn(group, id, on), fx: !!group.fx,
            tip: id === 'in' ? '' : d.recText(id, (tips as Record<string, string>)[id] || ''),
            knobs: panelKeys(group).map((k) => knob(id, k)),
            types: types ? [{ id: 0, name: t('knob.typeKeep') }, ...types.map(([n, name]) => ({ id: n, name }))] : [], type: fxType[id] ?? 0,
            slots: group.slot && d.fxTypes ? (id === 'mod' ? ['MOD', 'X'] : ['A', 'B', 'C', 'D', 'X']) : [], slot: slotOf(id) ?? '',
          };
        }),
        effects: (d.chain?.(category) ?? []).map(({ id, where, values }) => ({
          id, name: G[id].t, where: t(`chain.${where}`), role: t(`chain.role.${id as 'cmp'}`),
          values: values.map(([k, v]) => t('chain.value', { name: G[id].p[k][1], level: t(`chain.level.${level(v)}`), clock: t('amp.clock', { h: showValue(v, 'clock') }) })).join('; '),
        })),
        scale: d.scale?.() ?? '', live: c.live, canLive: d.canSend() && !d.preset,
      };
    },
    /** The knobs for the widget: of the tone on the card, else of the one that was open last. Somebody else's tone does not count. */
    brief(): { title: string; type: string; pickup: string; knobs: { label: string; value: number; text: string; said: string }[] } | null {
      const theirs = looking || (shown && !tones().some((x) => x.id === shown?.id)); // just put on the card: not marked as such yet
      if (!song || theirs) return store.get<Partial<Last> | null>(LAST_KEY, null)?.view ?? null;
      const scale = c.dev().scale?.();
      // up to the first comma: which pickup, without the advice about the knobs of the guitar
      const pick = isCategory(category) ? guitarOf(guitar, own).pick[category].split(/[,;.]/)[0] : '';
      const view = {
        title: song.song || '?', type: isCategory(category) ? CATS[category] : '', pickup: pick && t('app.pickup', { pick: pick[0].toLowerCase() + pick.slice(1) }),
        knobs: coreKnobs().map(({ label, value, text }) => ({
          label, value, text, said: scale === 'clock' ? text : t('app.knobOf', { value: text, max: scale === '0-12' ? 12 : 10 }),
        })),
      };
      const last: Last = { song, track, tone: shown?.id ?? '', category, part, other: kept[part === 'lead' ? 'rhythm' : 'lead'] ?? null, plain: plain && !shown, guitar, shape: shape(), ...snap(), view };
      store.set(LAST_KEY, last); // the app writes only what changed
      return view;
    },
    guitarsView() {
      return {
        chosen: guitar,
        mine: own.map((g) => ({ id: g.id, name: g.name, base: g.base, type: GTR[g.base].name, trim: g.trim })),
        types: Object.entries(GTR).map(([id, g]) => ({ id, name: g.name, blurb: g.blurb })),
        suggested: addGuitar(own).at(-1)?.name ?? '',
      };
    },
  };
  return api;
}

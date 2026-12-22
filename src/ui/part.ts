// The Rhythm/Lead switch on the card. Each part keeps its own knob values while the song is open; the lead part is
// derived from the rhythm part the first time it is chosen (leadPart in tone/part.ts). Nothing here is stored on a
// device: with "Adjust live" on, the knobs that differ go out through the device's live methods, else Send does it.

import { $, $in, $sel, store } from '../lib/dom.ts';
import { t } from '../i18n/index.ts';
import { dev } from '../devices/index.ts';
import { app, fxChosen, fxType, on, vals } from '../state.ts';
import { isCategory, REC, type Settings } from '../tone/data.ts';
import { leadPart, type Part } from '../tone/part.ts';
import { FX_TYPES } from '../tone/params.ts';
import { songKey } from '../tone/suggest.ts';
import { buildKnobs } from './knobs.ts';

/** Everything that differs between the parts. */
interface Snap {
  vals: Settings;
  on: Record<string, boolean>;
  fxType: Record<string, number>;
  fxChosen: Record<string, boolean>;
}

let active: Part = 'rhythm';
/** The part that is not shown (or has not been made yet). */
const kept: Partial<Record<Part, Snap>> = {};

const snap = (): Snap => ({ vals: { ...vals }, on: { ...on }, fxType: { ...fxType }, fxChosen: { ...fxChosen } });
const load = (s: Snap): void => {
  Object.assign(vals, s.vals);
  Object.assign(on, s.on);
  Object.assign(fxType, s.fxType);
  Object.assign(fxChosen, s.fxChosen);
};

/** The knobs now are a new rhythm part (a new song, tone type or guitar): forget the other part. */
export function resetParts(): void {
  active = 'rhythm';
  delete kept.lead;
  delete kept.rhythm;
}

/** The part shown now. */
export const activePart = (): Part => active;

/** The values of the rhythm part, also while the lead part is shown (what "Onthoud voor artiest" stores). */
export const rhythmSnap = (): Snap => (active === 'rhythm' ? snap() : (kept.rhythm as Snap));

const deriveLead = (from: Snap): Snap => {
  const cat = $sel('cat').value;
  const lead = isCategory(cat) ? leadPart(cat, from.vals, from.on) : { params: from.vals, on: from.on };
  const out: Snap = { vals: lead.params, on: lead.on, fxType: { ...from.fxType }, fxChosen: { ...from.fxChosen } };
  // a block that is switched on now gets the effect type the tone type suggests, unless the user chose one
  for (const g in FX_TYPES) {
    if (out.on[g] && !from.on[g] && !out.fxChosen[g]) out.fxType[g] = (isCategory(cat) && REC[cat].types?.[g]) || 0;
  }
  return out;
};

const songParts = (): Record<string, string> => {
  const raw: unknown = store.get('songParts', {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, string>) : {};
};

/** The part last chosen for the current song; only the lead part is stored, rhythm is what a song starts with. */
export const rememberedPart = (): Part => (app.cur && songParts()[songKey(app.cur)] === 'lead' ? 'lead' : 'rhythm');

function remember(part: Part): void {
  if (!app.cur) return;
  const all = songParts();
  delete all[songKey(app.cur)];
  if (part === 'lead') all[songKey(app.cur)] = 'lead';
  store.set('songParts', Object.fromEntries(Object.entries(all).slice(-300)));
}

/** Switch and tip, for the part and the device that are current. */
export function paintPart(): void {
  $('partChips').querySelectorAll<HTMLButtonElement>('[data-part]').forEach((b) => {
    const pressed = b.dataset.part === active;
    b.classList.toggle('on', pressed);
    b.setAttribute('aria-pressed', String(pressed));
  });
  $('partTip').hidden = active !== 'lead';
  $('partTip').textContent = t('part.tip', { raise: dev().raiseText });
}

/** Sends what differs from `before` with the live methods of the device, which check the rig or the tone themselves. */
function sendChanges(before: Snap): void {
  const d = dev();
  const groups = d.groups();
  for (const g in FX_TYPES) if ((fxType[g] ?? 0) !== (before.fxType[g] ?? 0)) d.liveType?.(g);
  for (const g in groups) {
    for (const k in groups[g].p) if (vals[k] !== before.vals[k]) d.liveKnob(g, k);
    if (groups[g].fx && !!on[g] !== !!before.on[g]) d.liveSwitch(g, !!on[g]);
  }
}

/** Shows `next`. `live`: with "Adjust live" on, send the knobs that changed. `keep`: the song starts with it next time. */
export function switchPart(next: Part, live = true, keep = true): void {
  if (next === active) return;
  const before = snap();
  const target = kept[next] ?? deriveLead(before);
  kept[active] = before;
  delete kept[next];
  active = next;
  load(target);
  if (keep) remember(next);
  buildKnobs();
  paintPart();
  if (live && $in('live').checked) sendChanges(before);
}

export function initPart(): void {
  $('partChips').querySelectorAll<HTMLButtonElement>('[data-part]').forEach((b) => {
    b.onclick = () => switchPart(b.dataset.part as Part);
  });
}

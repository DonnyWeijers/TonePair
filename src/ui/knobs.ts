// The knob modules: rotary knobs per group (turn them or drag up/down, scroll or arrow keys on the focused knob (0.1, Shift or Page Up/Down 1, Home/End); double-click = back to the
// suggestion; Shift = fine), the on/off switch of effect blocks and the effect slot choice (Kemper). The core knobs come
// first; the others sit in one panel per block of the signal chain (chain.ts), one panel open at a time.

import { $, $in, store } from '../lib/dom.ts';
import { t } from '../i18n/index.ts';
import { dev } from '../devices/index.ts';
import { setSlot, slotOf } from '../devices/kemper.ts';
import { fxChosen, fxType, on, vals } from '../state.ts';
import { parseShown, showValue } from '../tone/amps.ts';
import { blockOn, chainOf, chainOrder, CORE, panelKeys, type BlockId } from '../tone/chain.ts';
import { REC, type Category } from '../tone/data.ts';
import { FX_TYPES, type Group, type ParamDef, type SlotName } from '../tone/params.ts';
import { renderChain } from './chain.ts';
import { dragMode, SWEEP, turned, type DragMode } from './dial.ts';

/** The suggested value of each knob: a double-click returns to it, and a changed knob is highlighted. */
const dflt: Record<string, number> = {};
/** Whether a knob is off the value it was suggested at. */
export const knobsTurned = (): boolean => Object.keys(dflt).some((k) => vals[k] !== dflt[k]);

/** A value as the device's knobs show it: 0-10, or the scale of the player's own amp. */
export function fmt(v: number): string {
  const scale = dev().scale?.();
  const shown = showValue(v, scale);
  return scale === 'clock' ? t('amp.clock', { h: shown }) : shown;
}

/** The block whose panel is open in the fine-tune section, and whether the player opened or closed that section; kept across
 *  rebuilds. Until then it is open only where the values are set by hand, because they and the advice are all in it. */
let selected: BlockId = 'amp';
let fineOpen: boolean | null = null;

const knobHtml = (d: Group, k: string, p: ParamDef, i: number): string =>
  // The range input is the control for the keyboard and for screen readers (VoiceOver adjusts a native slider with a
  // swipe up or down); the drawn dial is for the pointer and is hidden from them.
  `<div class="knob" style="--i:${i}"><div class="dial" data-k="${k}" aria-hidden="true"><svg viewBox="0 0 64 64"><path class="trk" d="${arcD(10)}"/><path class="arc" pathLength="1"/><circle class="cap" cx="32" cy="32" r="19"/><line class="ptr" x1="32" y1="32" x2="32" y2="18"/></svg></div><input type="range" class="sr" id="k_${k}" aria-label="${d.t}: ${p[1]}" min="0" max="10" step="0.1" value="${vals[k]}"><button class="value" data-n="${d.t}: ${p[1]}" id="o_${k}">${fmt(+vals[k])}</button><span class="kl" aria-hidden="true">${p[1]}</span></div>`;

/** A block's accessible name: its short label as shown, and whether it is on (the LED). Its full name is the title. */
const tabName = (d: Group, g: string): string => t(blockOn(d, g, on) ? 'chain.on' : 'chain.off', { name: t(('chain.' + g) as 'chain.in') });

/** The summary's core knobs, then the fine-tune section: a strip of blocks in signal order with one block's panel
 *  open. Every knob is in the page once, inside #groups, so a send locks all of them (both send paths make it inert). */
export function buildKnobs(): void {
  dev().invalidateCheck();
  const tips = REC[$in('cat').value as Category]?.tips || {};
  const groups = dev().groups();
  const ids = panelOrder(groups);
  if (!ids.includes(selected)) selected = ids.includes('amp') ? 'amp' : ids[0];
  const core = CORE.flatMap((k, i) => {
    const g = ids.find((id) => Object.hasOwn(groups[id].p, k));
    return g ? [knobHtml(groups[g], k, groups[g].p[k], i)] : [];
  });
  const tabs = ids
    .map((g, i) => {
      const d = groups[g];
      const sel = g === selected;
      return `<button type="button" role="tab" class="blk" id="tab_${g}" data-block="${g}" style="--g:${i}" aria-controls="grp_${g}" aria-selected="${sel}" tabindex="${sel ? 0 : -1}" aria-label="${tabName(d, g)}" title="${d.t}"><i class="led${blockOn(d, g, on) ? ' on' : ''}" aria-hidden="true"></i><span>${t(('chain.' + g) as 'chain.in')}</span></button>`;
    })
    .join('');
  const panels = ids
    .map((g) => {
      const d = groups[g];
      const slotSel = d.slot
        ? `<label class="slotl">${t('knob.slot')}<select data-s="${g}" aria-label="${t('knob.slotLabel', { group: d.t })}">${(g === 'mod' ? ['MOD', 'X'] : ['A', 'B', 'C', 'D', 'X']).map((x) => `<option${x === slotOf(g) ? ' selected' : ''}>${x}</option>`).join('')}</select></label>`
        : '';
      const types = d.slot && dev().fxTypes ? FX_TYPES[g] : undefined;
      const typeSel = types
        ? `<label class="slotl">${t('knob.type')}<select data-t="${g}" aria-label="${t('knob.typeLabel', { group: d.t })}"><option value="0">${t('knob.typeKeep')}</option>${types.map(([id, name]) => `<option value="${id}"${id === fxType[g] ? ' selected' : ''}>${name}</option>`).join('')}</select></label>`
        : '';
      const sw = d.fx ? `<label class="pwr" title="${t('knob.onOff')}"><input type="checkbox" data-g="${g}" aria-label="${t('knob.onOffLabel', { group: d.t })}"${on[g] ? ' checked' : ''}></label>` : '';
      const rec = g === 'in' ? '' : dev().recText(g, tips[g] || '');
      const keys = panelKeys(d);
      const knobs = keys.length
        ? `<div class="knobs">${keys.map((k, i) => knobHtml(d, k, d.p[k], i)).join('')}</div>`
        : `<p class="note">${t('chain.inCore')}</p>`;
      return `<div class="grp${blockOn(d, g, on) ? ' live' : ''}" id="grp_${g}" role="tabpanel" aria-labelledby="tab_${g}"${g === selected ? '' : ' hidden'}><div class="ghead">${sw}<b>${d.t}</b>${typeSel}${slotSel}</div>${rec ? `<p class="rec">${rec}</p>` : ''}${knobs}</div>`;
    })
    .join('');
  $('groups').innerHTML =
    `<section class="core" aria-labelledby="coreT"><h3 id="coreT">${t('result.core')}</h3><div class="knobs">${core.join('')}</div></section>` +
    `<details class="fine" id="fineTune"${fineOpen ?? !dev().canSend() ? ' open' : ''}><summary>${t('result.fine')}</summary>` +
    `<div class="chain" role="tablist" aria-label="${t('chain.label')}">${tabs}</div>${panels}</details>`;
  const fine = $<HTMLDetailsElement>('fineTune');
  // a click on the summary (Enter and Space too) comes before the section toggles
  (fine.firstElementChild as HTMLElement).onclick = () => { fineOpen = !fine.open };
  wireChain();
  for (const g in groups) {
    for (const k in groups[g].p) {
      $in('k_' + k).oninput = (e) => {
        dev().invalidateCheck();
        hideHint();
        $('groups').classList.remove('dialin'); // a turn ends the dial-in: every dial is at its value
        vals[k] = +(e.target as HTMLInputElement).value;
        $('o_' + k).textContent = fmt(vals[k]);
        paintKnob(k);
        if ($in('live').checked) dev().liveKnob(g, k);
      };
      $('o_' + k).onclick = () => {
        const dialog = $<HTMLDialogElement>('editValue');
        const input = $in('exact');
        const scale = dev().scale?.();
        $('editLabel').textContent = groups[g].p[k][1] + ' (' + (scale ? t(`amp.range.${scale}`) : '0–10') + ')';
        input.value = showValue(vals[k], scale);
        input.setCustomValidity('');
        input.oninput = () => input.setCustomValidity('');
        $('cancelValue').onclick = () => dialog.close();
        // the same as a double tap on the dial, for who cannot do that
        $('resetValue').onclick = () => {
          dialog.close();
          setKnob(k, dflt[k]);
        };
        $('editForm').onsubmit = (event) => {
          event.preventDefault();
          const typed = parseShown(input.value, scale);
          if (typed === undefined) {
            input.setCustomValidity(scale ? t('amp.invalid', { range: t(`amp.range.${scale}`) }) : t('knob.invalid'));
            input.reportValidity();
            return;
          }
          dialog.close();
          setKnob(k, typed);
        };
        dialog.showModal();
        input.select();
      };
      dflt[k] = vals[k];
      paintKnob(k);
    }
  }
  $('groups').querySelectorAll<HTMLElement>('.dial').forEach(wireDial);
  $('groups').classList.add('dialin');
  $('groups')
    .querySelectorAll<HTMLInputElement>('[data-g]')
    .forEach((c) => {
      c.onchange = () => {
        const g = c.dataset.g as string;
        dev().invalidateCheck();
        on[g] = c.checked;
        $('grp_' + g).classList.toggle('live', c.checked);
        const tab = $('tab_' + g);
        tab.querySelector('.led')?.classList.toggle('on', c.checked);
        tab.setAttribute('aria-label', tabName(groups[g], g));
        // Without a choice of the user, a block switched on gets the effect type the tone type suggests, and one
        // switched off leaves the effect in its slot alone.
        const typeSel = document.querySelector<HTMLSelectElement>(`[data-t="${g}"]`);
        const cat = $in('cat').value as Category;
        if (typeSel && !fxChosen[g]) {
          fxType[g] = (c.checked && REC[cat]?.types?.[g]) || 0;
          typeSel.value = String(fxType[g]);
          if ($in('live').checked) dev().liveType?.(g);
        }
        if ($in('live').checked) dev().liveSwitch(g, c.checked);
      };
    });
  $('groups')
    .querySelectorAll<HTMLSelectElement>('[data-s]')
    .forEach((c) => {
      c.onchange = () => {
        dev().invalidateCheck();
        setSlot(c.dataset.s as string, c.value as SlotName);
        // Another slot is another place in the chain: move the block there in the strip. Its panel stays open.
        const strip = $('groups').querySelector('.chain') as HTMLElement;
        strip.append(...panelOrder(dev().groups()).map((g) => $('tab_' + g)));
      };
    });
  $('groups')
    .querySelectorAll<HTMLSelectElement>('[data-t]')
    .forEach((c) => {
      c.onchange = () => {
        const g = c.dataset.t as string;
        dev().invalidateCheck();
        fxType[g] = +c.value;
        fxChosen[g] = true;
        if ($in('live').checked) dev().liveType?.(g);
      };
    });
  renderChain();
}

/** The device's blocks in signal order; a block with a slot sits where its current slot puts it. */
function panelOrder(groups: Record<string, Group>): BlockId[] {
  return chainOrder(chainOf(groups).map((g) => ({ key: g, slot: groups[g].slot ? slotOf(g) : undefined, fx: !!groups[g].fx }))) as BlockId[];
}

/** Shows one block's panel. */
function selectBlock(g: BlockId): void {
  selected = g;
  for (const tab of $('groups').querySelectorAll<HTMLElement>('[role=tab]')) {
    const sel = tab.dataset.block === g;
    tab.setAttribute('aria-selected', String(sel));
    tab.tabIndex = sel ? 0 : -1;
    $('grp_' + tab.dataset.block).hidden = !sel;
  }
}

/** The strip is a tab list: arrow keys, Home and End move between the blocks and open them (one Tab stop). A click on a
 *  block whose knobs are all in the summary (EQ) moves the focus to them. */
function wireChain(): void {
  for (const tab of $('groups').querySelectorAll<HTMLButtonElement>('[role=tab]')) {
    const g = tab.dataset.block as BlockId;
    tab.onclick = () => {
      selectBlock(g);
      if (!panelKeys(dev().groups()[g]).length) {
        const first = CORE.find((k) => Object.hasOwn(dev().groups()[g].p, k));
        if (first) $in('k_' + first).focus();
      }
    };
    tab.onkeydown = (e) => {
      const ids = [...$('groups').querySelectorAll<HTMLElement>('[role=tab]')].map((x) => x.dataset.block as BlockId); // a slot choice reorders them
      const n = ids.indexOf(g);
      const to = ({ ArrowRight: n + 1, ArrowLeft: n - 1, Home: 0, End: ids.length - 1 } as Record<string, number>)[e.key];
      if (to == null) return;
      e.preventDefault();
      const next = ids[(to + ids.length) % ids.length];
      selectBlock(next);
      const el = $('tab_' + next);
      el.focus();
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
  }
}

const HINT_KEY = 'knobHintSeen';
let hintTimer: ReturnType<typeof setTimeout> | undefined;
let pointerDown = false;

/** The help line for the knobs shows until the first knob is changed or the line is dismissed; that is remembered on
 *  this device. Only `true` counts as seen: anything else in the store (an edited or older value) shows the line. */
export function initKnobHint(): void {
  $('knobHint').hidden = store.get<unknown>(HINT_KEY, false) === true;
  $('knobHintOk').onclick = () => {
    store.set(HINT_KEY, true);
    $('knobHint').hidden = true;
  };
  // the knobs move up when the line goes: not while a finger or the pointer is still turning one
  addEventListener('pointerdown', () => { pointerDown = true }, true);
  for (const type of ['pointerup', 'pointercancel'])
    addEventListener(type, () => {
      pointerDown = false;
      if (hintTimer) hideHintSoon();
    }, true);
}

/** First change of a knob: remembered now, the line itself goes a moment after the last change. */
function hideHint(): void {
  if ($('knobHint').hidden) return;
  store.set(HINT_KEY, true);
  hideHintSoon();
}

function hideHintSoon(): void {
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => {
    if (pointerDown) return;
    hintTimer = undefined;
    $('knobHint').hidden = true;
  }, 1200);
}

/** SVG arc of a knob at value v (0-10, 270 degrees). */
function arcD(v: number): string {
  const a0 = (-135 * Math.PI) / 180;
  const a1 = ((-135 + 27 * v) * Math.PI) / 180;
  const R = 27;
  const p = (a: number) => [32 + R * Math.sin(a), 32 - R * Math.cos(a)];
  if (v <= 0.01) return '';
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${R} ${R} 0 ${27 * v > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

function paintKnob(k: string): void {
  const d = document.querySelector(`.dial[data-k="${k}"]`);
  if (!d) return;
  const v = vals[k];
  d.querySelector('.arc')?.setAttribute('d', arcD(v));
  (d as HTMLElement).style.setProperty('--a', `${-135 + 27 * v}deg`);
  const own = dev().scale?.();
  document.getElementById('k_' + k)?.setAttribute('aria-valuetext', own ? fmt(v) : t('knob.valueText', { v: v.toFixed(1) }));
  // the spoken name of the value button contains the value it shows
  const o = document.getElementById('o_' + k);
  o?.setAttribute('aria-label', t('knob.valueLabel', { name: o.dataset.n ?? '', v: fmt(v) }));
  d.classList.toggle('chg', Math.abs(v - (dflt[k] ?? v)) > 0.05);
}

/** Sets a knob as if the player turned it: the page, the highlight and, with "Adjust live" on, the device. */
export function setKnob(k: string, v: number): void {
  const i = $in('k_' + k);
  i.value = String(Math.round(Math.min(10, Math.max(0, v)) * 10) / 10);
  i.dispatchEvent(new Event('input'));
}

/** How long a finger rests on a knob before a move turns it instead of scrolling the page. */
const HOLD_MS = 300;

function wireDial(d: HTMLElement): void {
  const k = d.dataset.k as string;
  const input = $in('k_' + k);
  let y0 = 0;
  let v0 = 0;
  let drag = false;
  let tap = -Infinity;
  let moved = false;
  let x0 = 0;
  // A drag along the rim turns the knob with the pointer (clockwise is more, wherever you hold it); a drag through
  // the centre or straight towards or away from it is the up/down slide. See dial.ts.
  let mode: DragMode = 'slide';
  let cx = 0;
  let cy = 0;
  let radius = 0;
  let px = 0;
  let py = 0;
  let angle = 0;
  // A finger can also mean to scroll the page past the knobs, starting anywhere on them (on a knob's side a scroll
  // runs along the rim, so its direction cannot tell). With touch the knob takes a gesture only after the finger was
  // held still for HOLD_MS; a finger that moves before that is left to the page, which scrolls. The knob cancels
  // touchmove only for a gesture it took: cancelling one before that can stop iOS from scrolling for the whole touch.
  let held = false;
  let touch = false;
  let downAt = 0;
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  const release = () => {
    clearTimeout(holdTimer);
    held = false;
    d.classList.remove('held');
  };
  /** The first movement past a few pixels decides what the gesture is; false: it is not the knob's. */
  const decide = (x: number, y: number, at: number): boolean => {
    if (moved) return drag;
    if (Math.hypot(x - x0, y - y0) < 4) return drag;
    moved = true;
    mode = dragMode(x0 - cx, y0 - cy, x - x0, y - y0, radius);
    px = x0 - cx;
    py = y0 - cy;
    angle = 0;
    if (touch && !held && at - downAt < HOLD_MS) drag = false;
    release();
    return drag;
  };
  // the browser waits for this listener before it scrolls, so cancelling it keeps the page still
  d.addEventListener('touchmove', (e) => {
    const t = e.touches[0];
    if (drag && t && (held || moved) && decide(t.clientX, t.clientY, e.timeStamp)) e.preventDefault();
  }, { passive: false });
  d.onpointerdown = (e) => {
    e.preventDefault();
    if (!e.isPrimary) return;
    drag = true;
    moved = false;
    touch = e.pointerType === 'touch';
    downAt = e.timeStamp;
    release();
    if (touch) {
      holdTimer = setTimeout(() => {
        if (!drag || moved) return;
        held = true;
        d.classList.add('held');
      }, HOLD_MS);
    }
    x0 = e.clientX;
    try {
      d.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
    y0 = e.clientY;
    v0 = vals[k];
    const box = d.getBoundingClientRect();
    cx = box.left + box.width / 2;
    cy = box.top + box.height / 2;
    radius = box.width / 2;
    input.focus({ preventScroll: true });
  };
  d.onpointermove = (e) => {
    if (!drag || !e.isPrimary) return;
    if (!decide(e.clientX, e.clientY, e.timeStamp) || !moved) return;
    if (mode === 'slide') {
      setKnob(k, v0 + (y0 - e.clientY) * (e.shiftKey ? 0.01 : 0.05));
      return;
    }
    const nx = e.clientX - cx;
    const ny = e.clientY - cy;
    if (Math.hypot(nx, ny) < radius * 0.2) return; // too close to the centre to tell a direction
    const perUnit = SWEEP / 10;
    // Kept within the knob's range, so turning back from an end stop responds at once.
    angle = Math.min((10 - v0) * perUnit, Math.max(-v0 * perUnit, angle + turned(px, py, nx, ny) * (e.shiftKey ? 0.2 : 1)));
    px = nx;
    py = ny;
    setKnob(k, v0 + angle / perUnit);
  };
  d.onpointerup = d.onpointercancel = (e) => {
    if (!e.isPrimary) return;
    const valid = drag && !moved && e.type === 'pointerup';
    drag = false;
    release();
    if (valid && e.timeStamp - tap < 350) {
      tap = -Infinity;
      setKnob(k, dflt[k]);
    } else tap = valid ? e.timeStamp : -Infinity;
  };
  // The wheel only turns the knob that has focus (after a click or Tab): scrolling the page with the pointer over the
  // knobs changes nothing. The amount follows the wheel: 100 px, one notch of a mouse wheel, is 0.5 (0.1 with Shift).
  let wheel = 0;
  input.onblur = () => { wheel = 0 };
  d.onwheel = (e) => {
    if (document.activeElement !== input) return;
    e.preventDefault();
    const delta = e.deltaY || e.deltaX; // Shift turns a vertical wheel into a horizontal one in some browsers
    const px = e.deltaMode === 1 ? delta * 33 : e.deltaMode === 2 ? delta * 400 : delta;
    wheel -= px * (e.shiftKey ? 0.001 : 0.005);
    const step = Math.trunc(wheel * 10) / 10;
    if (!step) return;
    wheel -= step;
    setKnob(k, vals[k] + step);
  };
  input.onkeydown = (e) => {
    const s = e.shiftKey ? 1 : 0.1;
    const m = ({ ArrowUp: s, ArrowRight: s, ArrowDown: -s, ArrowLeft: -s, PageUp: 1, PageDown: -1 } as Record<string, number>)[e.key];
    const to = m != null ? vals[k] + m : e.key === 'Home' ? 0 : e.key === 'End' ? 10 : null;
    if (to == null) return;
    e.preventDefault(); // the slider's own step would come on top
    setKnob(k, to);
  };
}

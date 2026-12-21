// The knob modules: rotary knobs per group (turn them or drag up/down, scroll or arrow keys on the focused knob (0.1, Shift or Page Up/Down 1, Home/End); double-click = back to the
// suggestion; Shift = fine), the on/off switch of effect blocks and the effect slot choice (Kemper).

import { $, $in, store } from '../lib/dom.ts';
import { t } from '../i18n/index.ts';
import { dev } from '../devices/index.ts';
import { setSlot, slotOf } from '../devices/kemper.ts';
import { fxChosen, fxType, on, vals } from '../state.ts';
import { REC, type Category } from '../tone/data.ts';
import { chainOrder, placeSlots, type ChainBlock } from '../tone/chain.ts';
import { FX_TYPES, type Group, type SlotName } from '../tone/params.ts';
import { dragMode, SWEEP, turned, type DragMode } from './dial.ts';

/** The suggested value of each knob: a double-click returns to it, and a changed knob is highlighted. */
const dflt: Record<string, number> = {};

export function buildKnobs(): void {
  dev().invalidateCheck();
  const tips = REC[$in('cat').value as Category]?.tips || {};
  const groups = dev().groups();
  // Blocks in the Kemper's signal order. The chain strip, as in Rig Manager: a tile per block that shows whether it is
  // on, jumps to its panel, and for a stomp can be dragged before or after the stack, which picks its slot.
  const blocks = chainBlocks(groups);
  const order = chainOrder(blocks);
  const movable = blocks.some((b) => b.slot);
  const chain =
    `<div class="chainbox"><h3 class="ctl-title" id="chainTitle">${t('knob.chain')}</h3>` +
    (movable ? `<p class="note" id="chainNote" role="status">${t('knob.chainHint')}</p>` : '') +
    `<nav class="chain" aria-labelledby="chainTitle">` +
    order
      .map((g) => {
        const d = groups[g];
        const drag = blocks.find((b) => b.key === g)?.slot ? ' draggable="true"' : '';
        // An effect block's tile switches it on and off, like its power switch; a fixed block's tile goes to its panel.
        const pressed = d.fx ? ` aria-pressed="${on[g] ? 'true' : 'false'}" title="${t('knob.onOff')}"` : '';
        return `<button type="button" class="blk${!d.fx || on[g] ? ' live' : ''}" data-j="${g}"${pressed}${drag}><i aria-hidden="true"></i>${d.t}</button>`;
      })
      .join('') +
    '</nav></div>';
  $('groups').innerHTML = chain + order
    .map((g) => [g, groups[g]] as const)
    .map(([g, d]) => {
      const slotSel = d.slot
        ? `<label class="slotl">${t('knob.slot')}<select data-s="${g}" aria-label="${t('knob.slotLabel', { group: d.t })}">${(g === 'mod' ? ['MOD', 'X'] : ['A', 'B', 'C', 'D', 'X']).map((x) => `<option${x === slotOf(g) ? ' selected' : ''}>${x}</option>`).join('')}</select></label>`
        : '';
      const types = d.slot && dev().fxTypes ? FX_TYPES[g] : undefined;
      const typeSel = types
        ? `<label class="slotl">${t('knob.type')}<select data-t="${g}" aria-label="${t('knob.typeLabel', { group: d.t })}"><option value="0">${t('knob.typeKeep')}</option>${types.map(([id, name]) => `<option value="${id}"${id === fxType[g] ? ' selected' : ''}>${name}</option>`).join('')}</select></label>`
        : '';
      const sw = d.fx ? `<label class="pwr" title="${t('knob.onOff')}"><input type="checkbox" data-g="${g}" aria-label="${t('knob.onOffLabel', { group: d.t })}"${on[g] ? ' checked' : ''}></label>` : '';
      const rec = g === 'in' ? '' : dev().recText(g, tips[g] || '');
      return (
        `<div class="grp${!d.fx || on[g] ? ' live' : ''}" id="grp_${g}"><div class="ghead">${sw}<b>${d.t}</b>${typeSel}${slotSel}</div>${rec ? `<p class="rec">${rec}</p>` : ''}<div class="knobs">` +
        Object.entries(d.p)
          .map(
            ([k, p]) =>
              // The range input is the control for the keyboard and for screen readers (VoiceOver adjusts a native
              // slider with a swipe up or down); the drawn dial is for the pointer and is hidden from them.
              `<div class="knob"><div class="dial" data-k="${k}" aria-hidden="true"><svg viewBox="0 0 64 64"><path class="trk" d="${arcD(10)}"/><path class="arc"/><circle class="cap" cx="32" cy="32" r="19"/><line class="ptr" x1="32" y1="32" x2="32" y2="18"/></svg></div><input type="range" class="sr" id="k_${k}" aria-label="${d.t}: ${p[1]}" min="0" max="10" step="0.1" value="${vals[k]}"><button class="value" data-n="${d.t}: ${p[1]}" id="o_${k}">${(+vals[k]).toFixed(1)}</button><span class="kl" aria-hidden="true">${p[1]}</span></div>`,
          )
          .join('') +
        '</div></div>'
      );
    })
    .join('');
  for (const g in groups) {
    for (const k in groups[g].p) {
      $in('k_' + k).oninput = (e) => {
        dev().invalidateCheck();
        hideHint();
        vals[k] = +(e.target as HTMLInputElement).value;
        $('o_' + k).textContent = vals[k].toFixed(1);
        paintKnob(k);
        if ($in('live').checked) dev().liveKnob(g, k);
      };
      $('o_' + k).onclick = () => {
        const dialog = $<HTMLDialogElement>('editValue');
        const input = $in('exact');
        $('editLabel').textContent = groups[g].p[k][1] + ' (0–10)';
        input.value = vals[k].toFixed(1);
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
          const raw = input.value.trim().replace(',', '.');
          if (!/^\d+(?:\.\d)?$/.test(raw) || Number(raw) > 10) {
            input.setCustomValidity(t('knob.invalid'));
            input.reportValidity();
            return;
          }
          dialog.close();
          setKnob(k, Number(raw));
        };
        dialog.showModal();
        input.select();
      };
      dflt[k] = vals[k];
      paintKnob(k);
    }
  }
  $('groups').querySelectorAll<HTMLElement>('.dial').forEach(wireDial);
  wireChain(blocks, order);
  $('groups')
    .querySelectorAll<HTMLButtonElement>('.blk')
    .forEach((b) => {
      b.onclick = () => {
        const power = $('groups').querySelector<HTMLInputElement>(`[data-g="${b.dataset.j}"]`);
        if (power) {
          power.click(); // runs the switch's own change handler, live editing included
          return;
        }
        $('groups').querySelectorAll('.blk.sel').forEach((x) => x.classList.remove('sel'));
        b.classList.add('sel');
        const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
        $('grp_' + b.dataset.j).scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      };
    });
  $('groups')
    .querySelectorAll<HTMLInputElement>('[data-g]')
    .forEach((c) => {
      c.onchange = () => {
        const g = c.dataset.g as string;
        dev().invalidateCheck();
        on[g] = c.checked;
        $('grp_' + g).classList.toggle('live', c.checked);
        const tile = $('groups').querySelector(`.blk[data-j="${g}"]`);
        tile?.classList.toggle('live', c.checked);
        tile?.setAttribute('aria-pressed', String(c.checked));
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
        const g = c.dataset.s as string;
        dev().invalidateCheck();
        setSlot(g, c.value as SlotName);
        buildKnobs(); // the chain shows the block in its new place
        document.querySelector<HTMLSelectElement>(`[data-s="${g}"]`)?.focus();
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
}

/** The groups as chain blocks: a block with a slot can move (the modulation block only between X and MOD). */
function chainBlocks(groups: Record<string, Group>): ChainBlock[] {
  return Object.entries(groups).map(([g, d]) => ({
    key: g,
    slot: d.slot ? slotOf(g) : undefined,
    fx: !!d.fx,
    slots: g === 'mod' ? (['MOD', 'X'] as const) : undefined,
  }));
}

/** Dragging a stomp tile onto another tile puts it before or after that tile, and so in another slot. */
function wireChain(blocks: ChainBlock[], order: string[]): void {
  const stack = blocks.filter((b) => !b.slot && !b.fx)[1]?.key;
  if (!stack) return;
  let dragged = '';
  const tiles = $('groups').querySelectorAll<HTMLButtonElement>('.blk');
  const clear = () => tiles.forEach((x) => x.classList.remove('drop-before', 'drop-after', 'dragging'));
  const after = (e: DragEvent, el: HTMLElement) => e.clientX > el.getBoundingClientRect().left + el.offsetWidth / 2;
  tiles.forEach((tile) => {
    tile.ondragstart = (e) => {
      dragged = tile.dataset.j as string;
      tile.classList.add('dragging');
      e.dataTransfer?.setData('text/plain', dragged);
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    };
    tile.ondragend = () => { dragged = ''; clear(); };
    tile.ondragover = (e) => {
      if (!dragged || tile.dataset.j === dragged) return;
      e.preventDefault();
      const a = after(e, tile);
      tile.classList.toggle('drop-after', a);
      tile.classList.toggle('drop-before', !a);
    };
    tile.ondragleave = () => tile.classList.remove('drop-before', 'drop-after');
    tile.ondrop = (e) => {
      e.preventDefault();
      const target = tile.dataset.j as string;
      const moved = dragged;
      clear();
      if (!moved || target === moved) return;
      const next = order.filter((k) => k !== moved);
      next.splice(next.indexOf(target) + (after(e, tile) ? 1 : 0), 0, moved);
      const r = placeSlots(next, blocks, stack);
      if (!r.ok) {
        $('chainNote').textContent = t(r.reason === 'pre' ? 'knob.chainPre' : 'knob.chainPost', { group: dev().groups()[moved].t });
        return;
      }
      dev().invalidateCheck();
      for (const [k, s] of Object.entries(r.slots)) if (s !== slotOf(k)) setSlot(k, s);
      buildKnobs();
      $('chainNote').textContent = t('knob.chainMoved', { group: dev().groups()[moved].t, slot: r.slots[moved] });
      $('groups').querySelector<HTMLElement>(`.blk[data-j="${moved}"]`)?.focus();
    };
  });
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
  d.querySelector('.ptr')?.setAttribute('transform', `rotate(${-135 + 27 * v} 32 32)`);
  document.getElementById('k_' + k)?.setAttribute('aria-valuetext', t('knob.valueText', { v: v.toFixed(1) }));
  // the spoken name of the value button contains the value it shows
  const o = document.getElementById('o_' + k);
  o?.setAttribute('aria-label', t('knob.valueLabel', { name: o.dataset.n ?? '', v: v.toFixed(1) }));
  d.classList.toggle('chg', Math.abs(v - (dflt[k] ?? v)) > 0.05);
}

function setKnob(k: string, v: number): void {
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

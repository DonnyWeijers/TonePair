// "My amps" (manual mode): the amp the values are worked out for, and the list of the player's own amps. Stored locally.

import { $, $sel, esc, store } from '../lib/dom.ts';
import { t } from '../i18n/index.ts';
import { setAmp } from '../devices/manual.ts';
import { addAmp, cleanAmps, EQS, SCALES, type OwnAmp } from '../tone/amps.ts';

let own: OwnAmp[] = [];

/** Fills the amp list and chooses `want`, or "any amp" when it is not an amp (any more); tells the device. */
function fillAmps(want: string): void {
  $('ampSel').innerHTML = [`<option value="">${t('amp.generic')}</option>`, ...own.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`)].join('');
  $sel('ampSel').value = own.some((a) => a.id === want) ? want : '';
  store.set('amp', $sel('ampSel').value);
  setAmp(own.find((a) => a.id === $sel('ampSel').value));
}

function renderAmps(): void {
  const box = $('ampList');
  box.replaceChildren();
  for (const a of own) {
    const row = document.createElement('div');
    row.className = 'amprow';
    const name = document.createElement('input');
    name.value = a.name;
    name.maxLength = 40;
    name.setAttribute('aria-label', t('amp.nameLabel'));
    name.onchange = () => {
      a.name = name.value.trim().slice(0, 40) || t('amp.default');
      changed();
    };
    const select = <T extends string>(label: string, values: readonly T[], text: (v: T) => string, current: T, set: (v: T) => void) => {
      const s = document.createElement('select');
      s.setAttribute('aria-label', label);
      for (const v of values) s.add(new Option(text(v), v, false, v === current));
      s.onchange = () => {
        set(s.value as T);
        changed();
      };
      return s;
    };
    const check = (key: 'master' | 'reverb' | 'delay', labelKey: 'amp.masterLabel' | 'amp.reverbLabel' | 'amp.delayLabel') => {
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = a[key];
      box.setAttribute('aria-label', t(labelKey, { name: a.name }));
      box.onchange = () => {
        a[key] = box.checked;
        changed();
      };
      label.append(box, t(key === 'master' ? 'amp.master' : key === 'reverb' ? 'amp.reverb' : 'amp.delay'));
      return label;
    };
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'alt';
    del.textContent = t('common.remove');
    del.setAttribute('aria-label', t('amp.removeLabel', { name: a.name }));
    del.onclick = () => {
      if (!confirm(t('amp.removeConfirm', { name: a.name }))) return;
      own = own.filter((x) => x !== a);
      changed($sel('ampSel').value, true);
    };
    row.append(
      name,
      select(t('amp.eqLabel', { name: a.name }), EQS, (v) => t(`amp.eq.${v}`), a.eq, (v) => (a.eq = v)),
      select(t('amp.scaleLabel', { name: a.name }), SCALES, (v) => t(`amp.scale.${v}`), a.scale, (v) => (a.scale = v)),
      check('master', 'amp.masterLabel'),
      check('reverb', 'amp.reverbLabel'),
      check('delay', 'amp.delayLabel'),
      del,
    );
    box.append(row);
  }
}

let onChange = (): void => {};

/** After a change to an amp or the choice: store, list again and work the tone out again. The rows only change when
 *  an amp is added or removed, so a control keeps its focus. */
function changed(choose = $sel('ampSel').value, rows = false): void {
  store.set('amps', own);
  fillAmps(choose);
  if (rows) renderAmps();
  onChange();
}

/** `refill` shows the tone again for the chosen amp. */
export function initAmps(refill: () => void): void {
  onChange = refill;
  own = cleanAmps(store.get('amps', []));
  const stored: unknown = store.get('amp', '');
  fillAmps(typeof stored === 'string' ? stored : '');
  renderAmps();
  $('ampSel').onchange = () => changed();
  $('ampAdd').onclick = () => {
    own = addAmp(own);
    changed(own[own.length - 1].id, true);
    $('ampList').querySelector<HTMLInputElement>('.amprow:last-child input')?.select();
  };
}

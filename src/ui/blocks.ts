// Fine-tune: the strip of blocks in signal order (a tab list) and the panel of the block that is open. Each block has
// an on/off LED that is also in its accessible name. The panels themselves are made by buildKnobs() in knobs.ts.

import { $, $in } from '../lib/dom.ts';
import { t } from '../i18n/index.ts';
import { on } from '../state.ts';
import { chainOf, panelKnobs, type BlockId } from '../tone/chain.ts';
import type { Group } from '../tone/params.ts';

/** The block whose panel is open; kept while the knobs are rebuilt. */
let shown: string | null = null;

const isOn = (g: Group, id: string): boolean => !g.fx || !!on[id];
const name = (id: string, g: Group): string => t('chain.tab', { name: t(`chain.${id as BlockId}`), state: isOn(g, id) ? t('common.on') : t('common.off') });

/** The strip: one button per block the device has, an LED in front. */
export function stripHtml(groups: Record<string, Group>): string {
  const ids = chainOf(groups);
  if (!shown || !ids.includes(shown as BlockId)) shown = ids.find((id) => panelKnobs(groups[id]).length) ?? ids[0] ?? null;
  const tabs = ids
    .map((id) => {
      const sel = id === shown;
      return `<button type="button" role="tab" class="blk${sel ? ' sel' : ''}" id="tab_${id}" data-b="${id}" aria-controls="grp_${id}" aria-selected="${sel}" tabindex="${sel ? 0 : -1}" aria-label="${name(id, groups[id])}"><i class="led${isOn(groups[id], id) ? ' on' : ''}"></i><span>${t(`chain.${id}`)}</span></button>`;
    })
    .join('');
  return `<div class="strip" role="tablist" aria-label="${t('fine.blocks')}">${tabs}</div>`;
}

/** Whether a panel is the open one (it is hidden otherwise). */
export const isShown = (id: string): boolean => id === shown;

/** The LED and the accessible name of a block after its switch changed. */
export function syncBlock(id: string, g: Group): void {
  const tab = $('tab_' + id);
  tab.setAttribute('aria-label', name(id, g));
  tab.querySelector('.led')?.classList.toggle('on', isOn(g, id));
}

function select(id: string, groups: Record<string, Group>): void {
  shown = id;
  document.querySelectorAll<HTMLElement>('#groups .blk').forEach((b) => {
    const sel = b.dataset.b === id;
    b.classList.toggle('sel', sel);
    b.setAttribute('aria-selected', String(sel));
    b.tabIndex = sel ? 0 : -1;
  });
  document.querySelectorAll<HTMLElement>('#groups .grp').forEach((p) => (p.hidden = p.id !== 'grp_' + id));
  // a block whose knobs are all in the summary shows its tip; the knobs themselves are up there
  const first = Object.keys(groups[id].p)[0];
  if (first && !panelKnobs(groups[id]).length) $in('k_' + first).focus();
}

/** One block open at a time; the arrow keys move between the blocks, Home and End to the first and last. */
export function wireStrip(groups: Record<string, Group>): void {
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('#groups .blk')];
  tabs.forEach((b, i) => {
    b.onclick = () => select(b.dataset.b as string, groups);
    b.onkeydown = (e) => {
      const to = ({ ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 } as Record<string, number>)[e.key];
      if (to == null) return;
      e.preventDefault();
      tabs[(to + tabs.length) % tabs.length].focus();
    };
  });
}

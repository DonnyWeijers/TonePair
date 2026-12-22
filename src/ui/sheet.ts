// Sheets: panels that open over any view, on the native <dialog> with showModal(). The browser gives the focus trap,
// Escape, the backdrop, the top layer and focus back to the opener. A sheet closes with Done, Escape, a tap on the
// backdrop or Back (nav.ts). Its markup is part of src/index.html: <dialog class="sheet" id="sheet-<id>">, shown and
// hidden, never created when it opens. An open sheet neither pauses nor cancels a send.

import { popSheet, pushSheet } from './nav.ts';
import { initView } from './view.ts';

export type SheetId = 'device' | 'guitar' | 'check' | 'listen' | 'save' | 'import' | 'addsong' | 'toset' | 'share' | 'shared' | 'hear' | 'report';

let opened: SheetId | null = null;

const dialog = (id: SheetId): HTMLDialogElement | null => document.getElementById('sheet-' + id) as HTMLDialogElement | null;

/** Closes the open sheet at once, without touching the history. */
function shut(): void {
  const id = opened;
  opened = null;
  if (id) dialog(id)?.close();
}

/** Opens the sheet; another open sheet closes first. `at` scrolls to and focuses a part of it ([data-part]). */
export function openSheet(id: SheetId, at?: string): void {
  const d = dialog(id);
  if (!d) return;
  if (opened === id) return;
  shut(); // its history entry is taken over by this sheet
  opened = id;
  d.showModal();
  pushSheet(id);
  const part = at ? [...d.querySelectorAll<HTMLElement>(`[data-part="${at}"]`)].find((x) => x.getClientRects().length) : null; // each device has its own
  if (part) {
    part.scrollIntoView({ block: 'nearest' });
    part.querySelector<HTMLElement>('input, select, button, [tabindex]')?.focus();
  }
}

export function closeSheet(): void {
  if (!opened) return;
  // through Back when the sheet's entry is the current one; its popstate closes the sheet
  if (!popSheet()) shut();
}

export const openedSheet = (): SheetId | null => opened;

export function initSheets(): void {
  initView(shut);
  for (const d of document.querySelectorAll<HTMLDialogElement>('dialog.sheet')) {
    // Escape: closed by the page, so the history follows
    d.addEventListener('cancel', (e) => {
      e.preventDefault();
      closeSheet();
    });
    // a tap on the backdrop is a click on the dialog itself, outside its box
    d.addEventListener('click', (e) => {
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeSheet();
    });
    d.addEventListener('close', () => {
      if (opened && d.id === 'sheet-' + opened) {
        // closed by something else (a form with method=dialog): keep the history in step
        opened = null;
        popSheet();
      }
    });
    for (const b of d.querySelectorAll<HTMLElement>('[data-close]')) b.addEventListener('click', closeSheet);
  }
}

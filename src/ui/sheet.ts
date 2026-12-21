// The reusable sheet: a native <dialog class="sheet" id="sheet-<id>"> that is a bottom sheet on a phone and a centred
// card on a wide screen (style.css). The browser gives the focus trap, Escape, the backdrop and focus back to the
// opener. Opening pushes one history entry (nav.ts); every way to close goes through Back, so entries do not pile up.
// Back never opens a sheet: Forward lands on an entry that says "sheet" and does nothing.

import { $ } from '../lib/dom.ts';
import { back, onNav, pushState, replaceState } from './nav.ts';

export type SheetId = 'guitar';

let current: SheetId | null = null;

const dialog = (id: SheetId): HTMLDialogElement => $<HTMLDialogElement>('sheet-' + id);

/** Opens the sheet; another open sheet closes first. `at` is the id of a part of it to scroll to and focus. */
export function openSheet(id: SheetId, at?: string): void {
  if (current === id) return;
  if (current) {
    dialog(current).close();
    replaceState({ sheet: id });
  } else pushState({ sheet: id });
  current = id;
  dialog(id).showModal();
  const part = at ? document.getElementById(at) : null;
  part?.scrollIntoView({ block: 'nearest' });
  part?.focus();
}

/** Closes the open sheet (through Back, which also takes its history entry away). */
export function closeSheet(): void {
  if (current) back();
}

export const openedSheet = (): SheetId | null => current;

export function initSheets(): void {
  onNav(({ sheet }) => {
    if (current && sheet !== current) {
      dialog(current).close();
      current = null;
    }
  });
  for (const d of document.querySelectorAll<HTMLDialogElement>('dialog.sheet')) {
    // Escape asks to close; going through Back closes the dialog and its history entry together
    d.addEventListener('cancel', (e) => {
      e.preventDefault();
      closeSheet();
    });
    // a tap on the backdrop lands on the dialog itself: the sheet's content fills the dialog
    d.addEventListener('click', (e) => {
      if (e.target === d) closeSheet();
    });
    d.querySelectorAll('[data-sheet-close]').forEach((b) => b.addEventListener('click', closeSheet));
  }
}

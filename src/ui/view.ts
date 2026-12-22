// Which view the page shows: the first run, home (search and songs), the library (saved tones) or the tone. The view is one attribute, data-view
// on <body>; style.css decides what that shows: one view at a time below 900 px, home or the library next to
// the tone from there. The history belongs to nav.ts.

import { $, $sel } from '../lib/dom.ts';
import { goBack, initNav, setEntry } from './nav.ts';

export type View = 'first-run' | 'home' | 'library' | 'tone';

/** Two panes (search and songs left, the tone right) rather than one column. The 900 px is the same as in
 *  src/style.css: a media query cannot read a custom property. */
export const wide = (): boolean => matchMedia('(min-width: 900px)').matches;

const current = (): string | undefined => document.body.dataset.view;

/** Where the focus goes when the control that had it is not on screen any more. */
const HEAD: Record<View, string> = { 'first-run': 'firstT', home: 'homeT', library: 'libT', tone: 'song' };

function apply(view: View): void {
  const from = current();
  if (from === view) return;
  document.body.dataset.view = view;
  // two panes: the tone is on screen already, only the left pane changes
  if (wide() && view !== 'first-run' && view !== 'library' && from !== 'library') return;
  $(HEAD[view]).focus({ preventScroll: true });
}

/** Shows a view. Opening the library adds a history entry, and so does opening the tone in one column, so Back returns
 *  to the songs or the saved tones. In two panes the library stays next to the tone. */
export function show(view: View): void {
  const from = current();
  if (from === view || (from === 'library' && view === 'tone' && wide())) return;
  setEntry(view, view === 'library' || (!wide() && (from === 'home' || from === 'library') && view === 'tone'));
  apply(view);
  if (!wide() || view === 'library') scrollTo(0, 0);
}

export function initView(closeSheet: () => void): void {
  initNav(closeSheet, (view, sheetClosed) => {
    if (current() === 'first-run') return;
    // only the sheet on top closed (in the app it can open over the tone match): what is under it stays
    if (sheetClosed && view === current()) return;
    // A dialog over the tone: Back closes it and stays on the tone. During a send the tone stays too, with its
    // progress and result (the guitar selector is locked from start to end of a send).
    const dialog = document.querySelector<HTMLDialogElement>('#matchView[open], #editValue[open]');
    dialog?.close();
    if (dialog || $sel('gtr').disabled) {
      const stay = current();
      if (view !== stay && (stay === 'tone' || stay === 'library')) setEntry(stay, stay === 'library' || !wide());
      return;
    }
    // a tone entry of an earlier page load has no tone any more
    apply(view === 'library' ? 'library' : view === 'tone' && !$('result').hidden ? 'tone' : 'home');
  });
  $('backBtn').onclick = $('libBack').onclick = () => { if (!goBack()) show('home') };
}

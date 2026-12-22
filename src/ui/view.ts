// Which view the page shows: the first run, home (search and songs), the library (saved tones and setlists), one setlist
// ('set'), the tone, or a setlist that is played ('setlist'). The view is one attribute, data-view on <body>; style.css
// decides what that shows: one view at a time below 900 px, home, the library or a setlist next to the tone from there.
// Playing takes both panes. The history belongs to nav.ts.

import { $, $sel } from '../lib/dom.ts';
import { goBack, initNav, setEntry } from './nav.ts';

export type View = 'first-run' | 'home' | 'library' | 'set' | 'tone' | 'setlist';

/** Two panes (search and songs left, the tone right) rather than one column. The 900 px is the same as in
 *  src/style.css: a media query cannot read a custom property. */
export const wide = (): boolean => matchMedia('(min-width: 900px)').matches;

const current = (): string | undefined => document.body.dataset.view;
/** Whether a setlist is being played: nothing else may put a tone on the card then. */
export const playing = (): boolean => current() === 'setlist';
/** The views that replace the songs in the left pane, each with a history entry of its own. */
const isPane = (view: string | undefined): boolean => view === 'library' || view === 'set';

/** Where the focus goes when the control that had it is not on screen any more. */
const HEAD: Record<View, string> = { 'first-run': 'firstT', home: 'homeT', library: 'libT', set: 'setT', tone: 'song', setlist: 'playT' };

function apply(view: View): void {
  const from = current();
  if (from === view) return;
  document.body.dataset.view = view;
  if (from === 'setlist') document.dispatchEvent(new Event('tonematch:ended'));
  // two panes: the tone is on screen already, only the left pane changes
  if (wide() && (view === 'home' || view === 'tone') && (from === 'home' || from === 'tone')) return;
  $(HEAD[view]).focus({ preventScroll: true });
}

/** Shows a view. Opening the library, a setlist or playing it adds a history entry, and so does opening the tone in one
 *  column, so Back returns to where it was opened from. In two panes the library stays next to the tone. */
export function show(view: View): void {
  const from = current();
  if (from === view || (isPane(from) && view === 'tone' && wide())) return;
  setEntry(view, isPane(view) || view === 'setlist' || (!wide() && (from === 'home' || isPane(from)) && view === 'tone'));
  apply(view);
  if (!wide() || isPane(view) || view === 'setlist') scrollTo(0, 0);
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
      if (view !== stay && stay && stay !== 'home') setEntry(stay, stay !== 'tone' || !wide());
      return;
    }
    // a tone entry of an earlier page load has no tone any more; Forward does not play an ended setlist again, and a
    // setlist can be deleted
    if (view === 'setlist' && playing()) return; // Forward onto the entry of a sheet that was closed
    if (view === 'set' || view === 'setlist') {
      const to = $('library').dataset.set ? 'set' : 'library';
      if (view !== to) setEntry(to, false);
      apply(to);
    }
    else apply(view === 'library' ? 'library' : view === 'tone' && !$('result').hidden ? 'tone' : 'home');
  });
  $('backBtn').onclick = $('libBack').onclick = () => { if (!goBack()) show('home') };
}

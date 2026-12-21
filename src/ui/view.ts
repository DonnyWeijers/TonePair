// Which view the page shows: the first run, home (search and songs) or the tone. The view is one attribute, data-view
// on <body>; style.css decides what that shows: one view at a time below 900 px, home and the tone side by side from
// there. The history belongs to nav.ts.

import { $ } from '../lib/dom.ts';
import { goBack, initNav, setEntry } from './nav.ts';

export type View = 'first-run' | 'home' | 'tone';

/** Two panes (search and songs left, the tone right) rather than one column. The 900 px is the same as in
 *  src/style.css: a media query cannot read a custom property. */
export const wide = (): boolean => matchMedia('(min-width: 900px)').matches;

const current = (): string | undefined => document.body.dataset.view;

/** Where the focus goes when the control that had it is not on screen any more. */
const HEAD: Record<View, string> = { 'first-run': 'firstT', home: 'homeT', tone: 'song' };

function apply(view: View): void {
  if (current() === view) return;
  document.body.dataset.view = view;
  if (wide() && view !== 'first-run') return;
  $(HEAD[view]).focus({ preventScroll: true });
}

/** Shows a view. In one column, opening the tone from home adds a history entry, so Back returns to the songs. */
export function show(view: View): void {
  const from = current();
  if (from === view) return;
  setEntry(view, !wide() && from === 'home' && view === 'tone');
  apply(view);
  if (!wide()) scrollTo(0, 0);
}

export function initView(closeSheet: () => void): void {
  initNav(closeSheet, (view) => {
    if (current() === 'first-run') return;
    // the tone match meter lies over the tone: Back closes it and stays on the tone
    const match = $<HTMLDialogElement>('matchView');
    if (match.open) {
      match.close();
      if (view !== 'tone' && current() === 'tone') setEntry('tone', !wide());
      return;
    }
    // a tone entry of an earlier page load has no tone any more
    apply(view === 'tone' && !$('result').hidden ? 'tone' : 'home');
  });
  $('backBtn').onclick = () => { if (!goBack()) show('home') };
}

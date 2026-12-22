// The page's history, without URLs, so it works from file:// and in the app's web view. An entry's state is
// { view, sheet }. Opening a sheet pushes one entry; Back lands on an entry without that sheet and closes it. The
// popstate listener never opens a sheet, so Forward cannot reopen one, and then shows the entry's view (view.ts).

type Entry = { view: string; sheet: string | null; n: number; back?: boolean };

const KEY = 'toneMatch';
let count = 0;
/** The entry pushed for the open sheet, or 0. */
let sheetEntry = 0;
/** Back was asked for and its popstate is still to come: a second close must not go back twice. */
let closing = false;
/** The view goBack() leaves: an entry of a closed sheet over that same view is passed too. */
let leaving: string | null = null;
let onBack: (() => void) | null = null;
let onView: ((view: string, sheetClosed: boolean) => void) | null = null;

const state = (): Entry | null => {
  const s: unknown = history.state;
  const e = s && typeof s === 'object' ? (s as Record<string, unknown>)[KEY] : null;
  return e && typeof e === 'object' ? (e as Entry) : null;
};

/** `closeSheet` closes the open sheet and `showView` shows a view, both without touching the history. */
export function initNav(closeSheet: () => void, showView: (view: string, sheetClosed: boolean) => void): void {
  onBack = closeSheet;
  onView = showView;
  // a reload starts at home with no sheet; a state left by an earlier page load is replaced
  history.replaceState({ ...(history.state as object | null), [KEY]: { view: 'home', sheet: null, n: 0 } }, '');
  addEventListener('popstate', () => {
    // an address with a new part after the # (a shared tone pasted in this tab) made an entry: the view stays
    // and so does an open dialog, which the arriving tone has to wait for (share.ts)
    if (!state() && location.hash) return history.replaceState({ [KEY]: { view: document.body.dataset.view ?? 'home', sheet: null, n: ++count, back: true } }, '');
    closing = false;
    // any entry other than the one pushed for the open sheet closes it: Back, and also Forward onto a stale entry
    const closes = !!sheetEntry && state()?.n !== sheetEntry;
    if (closes) {
      sheetEntry = 0;
      onBack?.();
    }
    const view = state()?.view ?? 'home';
    if (leaving === view && state()?.back) return history.back();
    leaving = null;
    onView?.(view, closes);
  });
}

/** Called when the view changes: a new entry to go back from, or the current one renamed. */
export function setEntry(view: string, push: boolean): void {
  const entry = { [KEY]: { view, sheet: null, n: push ? ++count : (state()?.n ?? 0), ...(push || state()?.back ? { back: true } : {}) } };
  if (push) history.pushState(entry, '');
  else history.replaceState(entry, '');
}

/** Goes back from a view that has its own entry; false when it has none and the caller changes the view itself. */
export function goBack(): boolean {
  const e = state();
  if (!e?.back || e.view === 'home') return false;
  leaving = e.view;
  history.back();
  return true;
}

/** Called when a sheet opens. A sheet that replaces another open one takes over its entry. */
export function pushSheet(sheet: string): void {
  const cur = state();
  const replace = !!sheetEntry && cur?.n === sheetEntry;
  sheetEntry = ++count;
  closing = false;
  const entry = { [KEY]: { view: cur?.view ?? 'home', sheet, n: sheetEntry, ...(cur?.back ? { back: true } : {}) } };
  if (replace) history.replaceState(entry, '');
  else history.pushState(entry, '');
}

/** Called to close the open sheet: through Back when its entry is the current one, so entries do not pile up.
 *  Returns false when there is no such entry and the caller closes the sheet itself. */
export function popSheet(): boolean {
  if (closing) return true;
  if (!sheetEntry || state()?.n !== sheetEntry) {
    sheetEntry = 0;
    return false;
  }
  closing = true;
  history.back();
  return true;
}

// The page's history, without URLs, so it works from file:// and in the app's web view. An entry's state is
// { view, sheet }. Opening a sheet pushes one entry; Back lands on an entry without that sheet and closes it. The
// popstate listener never opens a sheet, so Forward cannot reopen one. Views (#90) are added here too.

type Entry = { view: string; sheet: string | null; n: number };

const KEY = 'toneMatch';
let count = 0;
/** The entry pushed for the open sheet, or 0. */
let sheetEntry = 0;
/** Back was asked for and its popstate is still to come: a second close must not go back twice. */
let closing = false;
let onBack: (() => void) | null = null;

const state = (): Entry | null => {
  const s: unknown = history.state;
  const e = s && typeof s === 'object' ? (s as Record<string, unknown>)[KEY] : null;
  return e && typeof e === 'object' ? (e as Entry) : null;
};

/** `closeSheet` closes the open sheet without touching the history. */
export function initNav(closeSheet: () => void): void {
  onBack = closeSheet;
  // a reload starts at home with no sheet; a state left by an earlier page load is replaced
  history.replaceState({ ...(history.state as object | null), [KEY]: { view: 'home', sheet: null, n: 0 } }, '');
  addEventListener('popstate', () => {
    closing = false;
    // any entry other than the one pushed for the open sheet closes it: Back, and also Forward onto a stale entry
    if (sheetEntry && state()?.n !== sheetEntry) {
      sheetEntry = 0;
      onBack?.();
    }
  });
}

/** Called when a sheet opens. A sheet that replaces another open one takes over its entry. */
export function pushSheet(sheet: string): void {
  const cur = state();
  const replace = !!sheetEntry && cur?.n === sheetEntry;
  sheetEntry = ++count;
  closing = false;
  const entry = { [KEY]: { view: cur?.view ?? 'home', sheet, n: sheetEntry } };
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

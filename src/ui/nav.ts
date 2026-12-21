// The page's history. An entry's state is { sheet }, pushed with no URL change, so it works from file:// and in the
// app's web view. One popstate listener for the page: it tells what the entry it landed on shows.

export interface NavState {
  /** The sheet that was open when the entry was made; null for none. */
  sheet: string | null;
}

const NONE: NavState = { sheet: null };

export const pushState = (state: NavState): void => history.pushState(state, '');
export const replaceState = (state: NavState): void => history.replaceState(state, '');
export const back = (): void => history.back();

/** `apply` is called with the state of the entry that Back or Forward landed on. */
export function onNav(apply: (state: NavState) => void): void {
  addEventListener('popstate', (e: PopStateEvent) => {
    const s = e.state as Partial<NavState> | null;
    apply(typeof s?.sheet === 'string' ? { sheet: s.sheet } : NONE);
  });
}

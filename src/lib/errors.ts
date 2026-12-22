// The last errors of this visit, for a problem report (src/report.ts). In memory only: nothing is stored or sent.

export interface SeenError {
  at: number;
  text: string;
  /** How many times in a row. */
  n: number;
}

export const MAX_ERRORS = 50;
const list: SeenError[] = [];

export function noteError(text: string, at = Date.now()): void {
  const last = list.at(-1);
  if (last?.text === text) {
    last.at = at;
    last.n++;
    return;
  }
  list.push({ at, text, n: 1 });
  if (list.length > MAX_ERRORS) list.shift();
}

export const seenErrors = (): readonly SeenError[] => list;

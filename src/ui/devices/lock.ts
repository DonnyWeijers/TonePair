import { $, $in } from '../../lib/dom.ts';

/** Locks what must not change while a send runs: the card, the songs and the given controls. Returns what undoes it. */
export function lockPage(ids: readonly string[]): () => void {
  const restore = ['devSel', 'sendBtn', 'cat', 'gtr', 'live', 'saveBtn', ...ids].map((id) => {
    const input = $in(id);
    const was = input.disabled;
    input.disabled = true;
    return () => { input.disabled = was; };
  });
  const locked = [$('backBtn'), $('groups'), $('catChips'), $('partChips'), $('gtrChips'), $('goBtn').closest('section')!, $('library'), $('play'), $('savedToggle')];
  for (const element of locked) element.inert = true;
  return () => {
    for (const element of locked) element.inert = false;
    for (const reset of restore) reset();
  };
}

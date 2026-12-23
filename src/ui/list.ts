// What the lists of the library share: building rows, the line that says what was done, with its undo, and writing a
// file with tones and setlists.

import { $, setStatus } from '../lib/dom.ts';
import { saveFile } from '../lib/download.ts';
import { t } from '../i18n/index.ts';
import type { LibraryTone } from '../tone/library.ts';
import type { Setlist } from '../tone/setlist.ts';
import { exportTones } from '../tone/tone-file.ts';
import { ownGuitars } from './result.ts';

export const count = (n: number): string => (n === 1 ? t('lib.one') : t('lib.many', { n }));
export const countSets = (n: number): string => (n === 1 ? t('set.one') : t('set.many', { n }));

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
};

export const button = (className: string, text: string, press: () => void): HTMLButtonElement => {
  const b = el('button', className, text);
  b.type = 'button';
  b.onclick = press;
  return b;
};

/** Says what was done. With `undo` it also gets a button that puts it back, which takes the focus of the row that is
 *  gone. */
export function say(text: string, undo?: () => void): void {
  setStatus('libSt', text, 'ok');
  const b = $('libUndo');
  b.hidden = !undo;
  b.onclick = () => {
    clearSaid();
    undo?.();
  };
  if (undo) b.focus();
}

export function clearSaid(): void {
  $('libUndo').hidden = true;
  setStatus('libSt', '');
}

/** Letters and digits of a name, for a file name. */
const slug = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

/** Writes the file; the answer is what went wrong, or '' when it was handed over. */
export async function exportFile(title: string, tones: LibraryTone[], sets: Setlist[] = []): Promise<string> {
  try {
    await saveFile((slug(title) || 'tone') + '.tones.json', exportTones(tones, ownGuitars(), sets));
    return '';
  } catch (e) {
    const error = t('lib.exportFailed', { error: (e as Error).message });
    setStatus('libSt', error, 'err');
    return error;
  }
}

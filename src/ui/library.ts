// "My tones": the list of saved tones with rename, duplicate, export and delete, and the import of a file. Opening a
// tone goes through openTone(), the same path as a recent song: nothing here sends anything to a device.

import { $, $btn, $in, setStatus } from '../lib/dom.ts';
import { saveFile } from '../lib/download.ts';
import { APP } from '../lib/env.ts';
import { date, t } from '../i18n/index.ts';
import { deviceName } from '../devices/index.ts';
import { CATS, isCategory } from '../tone/data.ts';
import { byArtist, cleanText, duplicate, MAX_NAME, type LibraryTone } from '../tone/library.ts';
import { applyImport, exportTones, MAX_SIZE, planImport, type ImportPlan, type Keep } from '../tone/tone-file.ts';
import { guitarName, openTone, ownGuitars, sending, setGuitars, shownTone } from './result.ts';
import { toneTitle } from './save-sheet.ts';
import { setTones, tones } from './saved.ts';
import { closeSheet, openSheet } from './sheet.ts';
import { show } from './view.ts';

const count = (n: number): string => (n === 1 ? t('lib.one') : t('lib.many', { n }));

/** The row with an open menu or a name being changed. */
let menu = '';
let renaming = '';
let undo: (() => void) | undefined;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
};
const button = (className: string, text: string, press: () => void): HTMLButtonElement => {
  const b = el('button', className, text);
  b.type = 'button';
  b.onclick = press;
  return b;
};
const rowOf = (id: string): HTMLElement | null => $('libList').querySelector(`[data-id="${CSS.escape(id)}"]`);
const focusRow = (id: string, what = '.libopen'): void => rowOf(id)?.querySelector<HTMLElement>(what)?.focus();

/** Under the name: what it is for when the name does not say so, the tone type, the guitar and the device. */
const facts = (x: LibraryTone): string =>
  [x.name && x.name !== x.song ? toneTitle({ ...x, name: '' }) : '', isCategory(x.category) ? CATS[x.category] : '', guitarName(x.guitar), deviceName(x.device)].filter(Boolean).join(' · ');

function row(x: LibraryTone): HTMLElement {
  const li = el('li', 'librow');
  li.dataset.id = x.id;
  const cover = el('span', 'cover');
  cover.setAttribute('aria-hidden', 'true');
  li.append(cover);
  if (renaming === x.id) {
    li.append(renameForm(x));
    return li;
  }
  const open = button('chip libopen', '', () => void openTone(x));
  open.append(el('b', '', toneTitle(x)), el('small', 'row2', facts(x)));
  const more = button('alt icon libmore', '⋯', () => {
    menu = menu === x.id ? '' : x.id;
    renderList();
    if (menu) {
      rowOf(x.id)?.querySelector('.libmenu')?.scrollIntoView({ block: 'nearest' });
      focusRow(x.id, '.libmenu button');
    } else focusRow(x.id, '.libmore');
  });
  more.setAttribute('aria-label', t('lib.more', { name: toneTitle(x) }));
  more.setAttribute('aria-expanded', String(menu === x.id));
  li.append(open, more);
  if (menu === x.id) li.append(actions(x));
  return li;
}

function actions(x: LibraryTone): HTMLElement {
  const box = el('div', 'libmenu');
  const act = (label: string, run: () => void, className = 'alt'): void => {
    box.append(button(className, label, () => {
      menu = '';
      run();
    }));
  };
  act(t('lib.rename'), () => {
    renaming = x.id;
    renderList();
    rowOf(x.id)?.querySelector('input')?.select();
  });
  act(t('lib.duplicate'), () => {
    const list = duplicate(tones(), x.id, t('lib.copy', { name: toneTitle(x) }));
    setTones(list);
    focusRow(list[list.findIndex((y) => y.id === x.id) + 1].id);
    setStatus('libSt', t('lib.duplicated', { name: toneTitle(x) }), 'ok');
  });
  act(t('lib.exportOne'), () => {
    renderList();
    focusRow(x.id, '.libmore');
    void exportFile([x], toneTitle(x));
  });
  act(t('lib.delete'), () => remove(x), 'alt danger');
  return box;
}

function renameForm(x: LibraryTone): HTMLElement {
  const form = el('form', 'librename');
  const input = el('input');
  input.value = toneTitle(x);
  input.maxLength = MAX_NAME;
  input.setAttribute('aria-label', t('lib.nameLabel', { name: toneTitle(x) }));
  const done = (keep: boolean): void => {
    if (renaming !== x.id) return;
    renaming = '';
    const typed = cleanText(input.value, MAX_NAME);
    const name = typed === toneTitle({ ...x, name: '' }) ? '' : typed;
    if (keep && name !== x.name) setTones(tones().map((y) => (y.id === x.id ? { ...y, name } : y)));
    else renderList();
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    done(true);
    focusRow(x.id);
  };
  input.onkeydown = (event) => {
    if (event.key !== 'Escape') return;
    done(false);
    focusRow(x.id);
  };
  // leaving the field keeps the name; after the click that took the focus, which would miss a row that moved
  form.addEventListener('focusout', (event) => { if (!form.contains(event.relatedTarget as Node | null)) setTimeout(() => done(true), 200); });
  const ok = el('button', '', t('sheet.done'));
  form.append(input, ok);
  return form;
}

function remove(x: LibraryTone): void {
  const at = tones().findIndex((y) => y.id === x.id);
  if (at < 0) return;
  setTones(tones().filter((y) => y.id !== x.id));
  setStatus('libSt', t('save.removed', { name: toneTitle(x) }), 'ok');
  undo = () => {
    setTones([...tones().slice(0, at), x, ...tones().slice(at)]);
    clearStatus();
    focusRow(x.id);
  };
  $('libUndo').hidden = false;
  $('libUndo').focus();
}

function clearStatus(): void {
  undo = undefined;
  $('libUndo').hidden = true;
  setStatus('libSt', '');
}

function renderList(): void {
  const all = tones();
  $('libCount').textContent = all.length ? count(all.length) : t('lib.none');
  $btn('libExport').disabled = !all.length;
  $('libEmpty').hidden = !!all.length;
  $('libFind').hidden = !all.length;
  const groups = byArtist(all, $in('libFind').value);
  $('libNone').hidden = !all.length || !!groups.length;
  $('libList').replaceChildren(...groups.map(([artist, list]) => {
    const group = el('section');
    const ul = el('ul');
    ul.append(...list.map(row));
    group.append(el('h3', 'ctl-title', artist), ul);
    return group;
  }));
  markOpen();
}

/** The tone that is on the card. */
function markOpen(): void {
  const id = $('result').hidden ? '' : shownTone()?.id;
  for (const li of $('libList').querySelectorAll<HTMLElement>('[data-id]')) {
    const here = li.dataset.id === id;
    li.classList.toggle('on', here);
    li.querySelector('.libopen')?.[here ? 'setAttribute' : 'removeAttribute']('aria-current', 'true');
  }
}

/** Letters and digits of a name, for a file name. */
const slug = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

async function exportFile(list: LibraryTone[], title: string): Promise<void> {
  try {
    await saveFile((slug(title) || 'tone') + '.tones.json', exportTones(list, ownGuitars()));
  } catch (e) {
    setStatus('libSt', t('lib.exportFailed', { error: (e as Error).message }), 'err');
  }
}

// ---------- import ----------

let plan: ImportPlan | undefined;
const keep = (): Keep => (document.querySelector<HTMLInputElement>('#impKeep input:checked')?.value ?? 'mine') as Keep;

async function readFile(file: File): Promise<void> {
  clearStatus();
  const failed = (key: 'unreadable' | 'format' | 'newer'): void => setStatus('libSt', t(`imp.${key}`, { file: file.name }), 'err');
  if (file.size > MAX_SIZE) return failed('format');
  let text: string;
  try {
    text = await file.text();
  } catch {
    return failed('unreadable');
  }
  if (sending()) return;
  const p = planImport(text, tones(), ownGuitars());
  if (typeof p === 'string') return failed(p);
  plan = p;
  $('impFile').textContent = file.name;
  $('impMade').textContent = [count(p.fresh.length + p.exists.length + p.same + p.out.length), p.made ? t('imp.made', { date: date(p.made) }) : ''].filter(Boolean).join(' · ');
  const line = (id: string, n: number, key: 'imp.fresh' | 'imp.same' | 'imp.exists' | 'imp.out'): void => {
    $(id).hidden = !n;
    $(id).textContent = t(key, { tones: count(n) });
  };
  line('impFresh', p.fresh.length, 'imp.fresh');
  line('impSame', p.same, 'imp.same');
  line('impExists', p.exists.length, 'imp.exists');
  line('impOutT', p.out.length, 'imp.out');
  $('impKeep').hidden = !p.exists.length;
  $('impNames').textContent = p.exists.map(({ mine }) => toneTitle(mine)).join(', ');
  $('impOut').hidden = !p.out.length;
  $('impOutList').replaceChildren(...p.out.map((o) => el('li', '', t(`imp.why.${o.why}`, { name: o.name || t('common.unknown') }))));
  $in('impMine').checked = true;
  paintImport();
  openSheet('import');
}

function paintImport(): void {
  const n = plan ? plan.fresh.length + (keep() === 'mine' ? 0 : plan.exists.length) : 0;
  $btn('impGo').disabled = !n;
  $('impGo').textContent = n ? t('imp.go', { tones: count(n) }) : t('imp.nothing');
}

function runImport(): void {
  const p = plan;
  if (!p || sending()) return;
  const how = keep();
  const n = p.fresh.length + (how === 'mine' ? 0 : p.exists.length);
  const open = shownTone()?.id;
  plan = undefined;
  $('sheet-import').addEventListener('close', () => {
    setGuitars(p.own);
    setTones(applyImport(p, tones(), how, (x) => t('lib.copy', { name: toneTitle(x) })));
    // the tone on the card has other values now
    if (how === 'file' && p.exists.some(({ mine }) => mine.id === open)) document.dispatchEvent(new Event('tonematch:refill'));
    setStatus('libSt', t('imp.done', { tones: count(n) }), 'ok');
  }, { once: true });
  closeSheet();
}

export function initLibrary(): void {
  $('libBtn').onclick = () => {
    menu = renaming = '';
    clearStatus();
    $in('libFind').value = '';
    renderList();
    show('library');
  };
  $('libFind').oninput = renderList;
  $('libUndo').onclick = () => undo?.();
  $('libExport').onclick = () => void exportFile(tones(), t('lib.title'));
  $('libImport').onclick = () => $('libFile').click();
  $in('libFile').onchange = () => {
    const f = $in('libFile').files?.[0];
    if (f) void readFile(f);
    $in('libFile').value = ''; // the same file again is a new choice
  };
  $('impForm').onsubmit = (event) => {
    event.preventDefault();
    runImport();
  };
  $('impKeep').onchange = paintImport;
  const library = $('library');
  // the menu closes with Escape and with a press anywhere else
  const closeMenu = (): void => {
    if (!menu) return;
    menu = '';
    renderList();
  };
  library.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !menu) return;
    const id = menu;
    closeMenu();
    focusRow(id, '.libmore');
  });
  document.addEventListener('pointerdown', (e) => {
    if (menu && !(e.target as Element).closest?.('.libmenu, .libmore')) {
      // not before the click it belongs to: the row under it would be another element
      addEventListener('click', () => setTimeout(closeMenu), { once: true });
    }
  });
  if (!APP) {
    const files = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes('Files') && !library.inert;
    library.addEventListener('dragover', (e) => {
      if (!files(e)) return;
      e.preventDefault();
      library.classList.add('drop');
    });
    library.addEventListener('dragleave', (e) => {
      if (!library.contains(e.relatedTarget as Node | null)) library.classList.remove('drop');
    });
    library.addEventListener('drop', (e) => {
      if (!files(e)) return;
      e.preventDefault();
      library.classList.remove('drop');
      const f = e.dataTransfer?.files[0];
      if (f) void readFile(f);
    });
  }
  document.addEventListener('tonematch:tones', renderList);
  // another song on the card: it may not be the tone that is marked any more
  new MutationObserver(markOpen).observe($('songhead'), { attributes: true, attributeFilter: ['class'], subtree: true, childList: true });
  renderList();
}

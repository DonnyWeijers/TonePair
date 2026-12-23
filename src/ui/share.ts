// One saved tone as a link or a QR code, and the sheet for a link that somebody opens (tone-link.ts, docs/tone-file.md).
// The tone is in the link itself: nothing is uploaded. Opening a link changes nothing until a button is pressed, and
// nothing here sends to a device.

import { $, $in, setStatus } from '../lib/dom.ts';
import { APP } from '../lib/env.ts';
import { movedTo } from '../lib/moved.ts';
import { qr } from '../lib/qr.ts';
import { date, t } from '../i18n/index.ts';
import { CATS, isCategory } from '../tone/data.ts';
import { CORE } from '../tone/chain.ts';
import { guitarOf } from '../tone/guitars.ts';
import type { LibraryTone } from '../tone/library.ts';
import { applyImport, planImport, type ImportPlan } from '../tone/tone-file.ts';
import { codeIn, readCode, toneLink } from '../tone/tone-link.ts';
import { dev, deviceName } from './devices/index.ts';
import { fmt } from './knobs.ts';
import { el, say } from './list.ts';
import { guitarName, lookAtTone, openTone, ownGuitars, sending, setGuitars } from './result.ts';
import { toneTitle } from './save-sheet.ts';
import { setTones, tones } from './saved.ts';
import { closeSheet, openSheet } from './sheet.ts';
import { playing } from './view.ts';

/** Where a link opens: this page (from the old address: the new one, so the link outlives it), or the website when this page is a file or the app. */
const base = (): string => (!APP && /^https?:$/.test(location.protocol) ? movedTo(location.href) || location.origin + location.pathname : 'https://tonepair.don.sh/');

const facts = (x: LibraryTone): string =>
  [x.scope === 'song' ? x.artist : '', isCategory(x.category) ? CATS[x.category] : '', guitarName(x.guitar), deviceName(x.device)].filter(Boolean).join(' · ');

// ---------- sharing ----------

let link = '';

export function shareTone(x: LibraryTone): void {
  link = toneLink(base(), x, ownGuitars());
  $('shareName').textContent = toneTitle(x);
  $('shareFacts').textContent = facts(x);
  $in('shareLink').value = link;
  setStatus('shareSt', '');
  const code = qr(link);
  $('shareQr').hidden = $('shareScan').hidden = !code;
  if (code) {
    const path = code.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join('');
    $('shareQr').innerHTML = `<svg viewBox="-4 -4 ${code.length + 8} ${code.length + 8}" shape-rendering="crispEdges" aria-hidden="true"><path d="${path}"/></svg>`;
  }
  $('shareGo').hidden = !navigator.share;
  $('shareCopy').classList.toggle('alt', !!navigator.share);
  openSheet('share');
}

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(link);
    setStatus('shareSt', t('share.copied'), 'ok');
  } catch {
    // no permission, or a page from a file: selected, so the player can copy it
    $in('shareLink').select();
    setStatus('shareSt', t('share.copyYourself'));
  }
}

async function share(): Promise<void> {
  try {
    await navigator.share({ url: link, title: t('share.message', { name: $('shareName').textContent ?? '' }) });
  } catch (e) {
    if ((e as Error).name !== 'AbortError') await copy();
  }
}

// ---------- a link that was opened ----------

let plan: ImportPlan | undefined;
/** The tone of the link, for a look at it without saving. */
let arrived: LibraryTone | undefined;

/** Reads a link or what was pasted in the search field; false when there is no tone in it. */
export function openLink(text: string): boolean {
  const code = codeIn(text);
  if (!code) return false;
  const guitar = ($('gtr') as HTMLSelectElement).value;
  const own = ownGuitars();
  const read = readCode(code, own.find((g) => g.id === guitar));
  const p = typeof read === 'string' ? read : planImport(read.text, tones(), own);
  if (typeof p === 'string' || typeof read === 'string' || p.out.length) {
    setStatus('aiStatus', t(p === 'newer' ? 'shared.newer' : 'shared.broken'), 'err');
    return true;
  }
  const { mine, file } = p.exists[0] ?? {};
  const tone = p.fresh[0] ?? file ?? tones().find((x) => x.id === p.sameIds[0]);
  if (!tone) return true;
  plan = p;
  arrived = tone;
  $('sharedName').textContent = toneTitle(tone);
  $('sharedFacts').textContent = facts(tone);
  const groups = Object.values(dev().groups());
  $('sharedCore').replaceChildren(...CORE.flatMap((k) => {
    const label = groups.find((g) => k in g.p)?.p[k][1];
    if (!label || !(k in tone.params)) return [];
    const cell = el('div');
    cell.append(el('dt', '', label), el('dd', '', fmt(tone.params[k])));
    return [cell];
  }));
  const [theirs, yours] = [guitarOf(tone.guitar, own), guitarOf(guitar, own)];
  $('sharedGuitar').hidden = tone.guitar === guitar;
  $('sharedGuitarT').textContent = t('shared.guitar', { theirs: theirs.name, yours: yours.name });
  $('sharedKeep').hidden = !mine;
  $('sharedMine').textContent = mine?.at ? t('shared.replaceNote', { date: date(mine.at) }) : '';
  $in('sharedBoth').checked = true;
  $('sharedSame').hidden = !p.same;
  $('sharedSave').textContent = t(p.same ? 'shared.open' : 'shared.save');
  $('sharedLook').hidden = !!p.same;
  openSheet('shared');
  return true;
}

/** Closes the sheet and then does the rest, so that Back stays right. */
function after(run: () => void): void {
  if (sending()) return;
  $('sheet-shared').addEventListener('close', () => setTimeout(run), { once: true });
  closeSheet();
}

function save(): void {
  const p = plan;
  const tone = arrived;
  if (!p || !tone) return;
  const both = $in('sharedBoth').checked;
  after(() => {
    let id = tone.id;
    if (!p.same) {
      setGuitars(p.own);
      setTones(applyImport(p, tones(), both ? 'both' : 'file', (x) => t('shared.copy', { name: toneTitle(x) })));
      if (!both && p.exists.length) id = p.exists[0].mine.id;
      say(t('shared.saved', { name: toneTitle(tone) }));
    }
    const saved = tones().find((x) => x.id === id);
    if (saved) void openTone(saved, true);
  });
}

export function initShare(): void {
  $('shareCopy').onclick = () => void copy();
  $('shareGo').onclick = () => void share();
  $in('shareLink').onfocus = () => $in('shareLink').select();
  $('sharedForm').onsubmit = (event) => {
    event.preventDefault();
    save();
  };
  $('sharedLook').onclick = () => {
    const tone = arrived;
    if (tone) after(() => void lookAtTone(tone));
  };
  const fromAddress = (): void => {
    if (!codeIn(location.hash)) return;
    const hash = location.hash;
    // out of the address, so a reload or a bookmark does not ask again
    history.replaceState(history.state, '', location.pathname + location.search);
    if (sending() || playing() || document.querySelector('dialog[open]')) return setStatus('aiStatus', t('shared.busy'), 'err');
    openLink(hash);
  };
  addEventListener('hashchange', fromAddress);
  fromAddress();
}

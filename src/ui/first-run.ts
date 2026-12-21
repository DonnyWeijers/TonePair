// First run: which device and which guitar, once. Both can be skipped; they are changed later in the device
// selector and the guitar chips. A profile with settings from an earlier version counts as returning.

import { DEVICES } from '../devices/index.ts';
import { $, $btn, $in, $sel, esc, store } from '../lib/dom.ts';
import { APP } from '../lib/env.ts';
import { GTR } from '../tone/data.ts';

const DONE = 'onboarded';
/** Written by the user's own choices in earlier versions: any of them means this is not a first visit. */
const SETTINGS = [DONE, 'device', 'gtr', 'guitars', 'artists', 'songTypes', 'recentTracks'];

const card = (name: string, value: string, title: string, line: string): string =>
  `<label><input type="radio" name="${name}" value="${esc(value)}"><b>${esc(title)}</b><span>${esc(line)}</span></label>`;

export function initFirstRun(): void {
  // in the app the first screens are the app's own (native), the page goes straight to home
  if (APP || SETTINGS.some((k) => store.get(k, null) !== null)) return;
  const q = (name: string): HTMLInputElement | null => document.querySelector<HTMLInputElement>(`#firstRun input[name=${name}]:checked`);
  $('deviceCards').innerHTML = Object.values(DEVICES).map((d) => card('firstDevice', d.id, d.name, d.blurb)).join('');
  $('guitarCards').innerHTML = Object.entries(GTR).map(([id, g]) => card('firstGuitar', id, g.name, g.blurb)).join('');
  const finish = (): void => {
    store.set(DONE, true);
    $('firstRun').hidden = true;
    document.body.classList.remove('first-run');
    $in('term').focus();
  };
  $btn('firstSkip').onclick = finish;
  $btn('firstGo').onclick = () => {
    for (const [id, name] of [['devSel', 'firstDevice'], ['gtr', 'firstGuitar']]) {
      const pick = q(name);
      if (!pick) continue;
      $sel(id).value = pick.value;
      $sel(id).dispatchEvent(new Event('change'));
    }
    finish();
  };
  $('firstRun').hidden = false;
  document.body.classList.add('first-run');
}

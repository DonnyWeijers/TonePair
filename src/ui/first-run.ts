// First run: which device and which guitar, once, one question at a time. Both can be skipped and are changed later in
// the device selector and the guitar selector. A profile with settings from an earlier version counts as returning.
// A page view in the app too (docs/ui-architecture.md, section 4).

import { dev, DEVICES } from '../devices/index.ts';
import { t } from '../i18n/index.ts';
import { $, $in, $sel, esc, store } from '../lib/dom.ts';
import { GTR } from '../tone/data.ts';
import { connectionAction } from './connection.ts';
import { show } from './view.ts';

const DONE = 'onboarded';
/** Written by the user's own choices in earlier versions: any of them means this is not a first visit. */
const SETTINGS = [DONE, 'device', 'gtr', 'guitars', 'artists', 'tones', 'setlists', 'songTypes', 'songParts', 'recentTracks', 'rigs', 'toneRefs', 'knobHintSeen'];

const card = (name: string, value: string, title: string, line: string, chosen: string): string =>
  `<label><input type="radio" name="${name}" value="${esc(value)}"${value === chosen ? ' checked' : ''}><b>${esc(title)}</b><span>${esc(line)}</span></label>`;

const chosen = (name: string): string => document.querySelector<HTMLInputElement>(`#firstRun input[name=${name}]:checked`)?.value ?? '';

function step(n: 1 | 2): void {
  $('firstStep').textContent = t('first.step', { n });
  $('firstT').textContent = t(n === 1 ? 'first.device' : 'first.guitar');
  $('firstSub').textContent = t(n === 1 ? 'first.deviceSub' : 'first.guitarSub');
  $('firstGo').textContent = t(n === 1 ? 'first.next' : 'first.go');
  $('deviceCards').hidden = n !== 1;
  $('guitarCards').hidden = n !== 2;
  document.querySelectorAll('#firstRun .steps i').forEach((i, k) => i.classList.toggle('on', k < n));
}

export function initFirstRun(): void {
  if (SETTINGS.some((k) => store.get<unknown>(k, null) !== null)) return;
  $('deviceCards').innerHTML = Object.values(DEVICES).map((d) => card('firstDevice', d.id, d.name, d.blurb, dev().id)).join('');
  $('guitarCards').innerHTML = Object.entries(GTR).map(([id, g]) => card('firstGuitar', id, g.name, g.blurb, $sel('gtr').value)).join('');
  const finish = (): void => {
    store.set(DONE, true);
    show('home');
    $in('term').focus();
  };
  // the app's own connection screen can choose the device meanwhile
  $sel('devSel').addEventListener('change', () => {
    for (const r of document.querySelectorAll<HTMLInputElement>('#firstRun input[name=firstDevice]')) r.checked = r.value === $sel('devSel').value;
  });
  $('firstSkip').onclick = finish;
  $('firstGo').onclick = () => {
    if ($('guitarCards').hidden) {
      step(2);
      $('firstT').focus({ preventScroll: true });
      scrollTo(0, 0);
      return;
    }
    // both at the end: a reload halfway (another language) starts the questions again
    connectionAction({ op: 'device', id: chosen('firstDevice') });
    $sel('gtr').value = chosen('firstGuitar');
    $sel('gtr').dispatchEvent(new Event('change'));
    finish();
  };
  step(1);
  show('first-run');
}

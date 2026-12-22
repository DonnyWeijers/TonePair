// Failure cards (docs/design, "Failure states"): what happened and what still works, one main button that fixes it or
// tries again, and always another way out. Red when access is blocked, amber when something is only partly there,
// grey when there is nothing. Error codes go under Details, and every card can open a problem report (report.ts). The cards of the tone analysis and of a browser that cannot
// send are here; the search fills its own (result.ts).

import { $, announce, esc } from '../lib/dom.ts';
import { APP, IOS } from '../lib/env.ts';
import { noteError } from '../lib/errors.ts';
import { t } from '../i18n/index.ts';
import { dev } from './devices/index.ts';
import type { AudioFail } from '../audio.ts';
import { connectionAction } from './connection.ts';

type Action = [label: string, press: () => void];

export interface Failure {
  kind: 'blocked' | 'partly' | 'none';
  icon: keyof typeof ICON;
  title: string;
  text: string;
  /** What to do, step by step. */
  steps?: string[];
  main: Action;
  others?: Action[];
  /** A closed section under the buttons: why, tips, or the error itself. */
  more?: { title: string; lines: string[] };
}

const ICON = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5',
  offline: 'M7 18h10a4 4 0 0 0 1.2-7.8A6 6 0 0 0 7.2 8.6 4.8 4.8 0 0 0 7 18zM4 4l16 16',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4M4 4l16 16',
  device: 'M4 5h16v14H4zM4 9h16M9 14h6',
};

/** Shows a failure in `host`, and says it unless it was there from the start (`quiet`). */
export function showFailure(host: HTMLElement, f: Failure, quiet = false): void {
  const id = host.id + 'T';
  host.className = 'fail ' + f.kind;
  host.setAttribute('role', 'group');
  host.setAttribute('aria-labelledby', id);
  host.innerHTML =
    `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="${ICON[f.icon]}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>` +
    `<div><h2 id="${id}">${esc(f.title)}</h2><p>${esc(f.text)}</p>` +
    (f.steps?.length ? `<ol>${f.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : '') + '</div>';
  const row = document.createElement('div');
  row.className = 'failacts';
  [f.main, ...(f.others ?? [])].forEach(([label, press], n) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (n) b.className = 'alt';
    b.onclick = press;
    row.append(b);
  });
  host.append(row);
  if (f.more) {
    const d = document.createElement('details');
    d.innerHTML = `<summary>${esc(f.more.title)}</summary><ul class="note">${f.more.lines.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
    host.append(d);
  }
  const report = document.createElement('button');
  report.type = 'button';
  report.className = 'link';
  report.dataset.report = '';
  report.textContent = t('report.title');
  host.append(report);
  host.hidden = false;
  if (!quiet && f.kind !== 'none') noteError([f.title, ...(f.more?.lines ?? [])].join(' '));
  if (!quiet) announce(f.title + '. ' + f.text, true);
}

/** The main button of the card, for the focus. */
export const failMain = (host: HTMLElement): HTMLButtonElement | null => host.querySelector('.failacts button');

/** Why the tone analysis does not hear anything, and how to allow it here. In the app the switch is in Settings. */
export function audioFailure(e: AudioFail, retry: () => void, skip: () => void): Failure {
  const again: Action = [t('fail.retry'), retry];
  const leave: Action = [t('fail.mic.skip'), skip];
  const more = e.detail ? { title: t('fail.details'), lines: [e.detail] } : undefined;
  const native = window.webkit?.messageHandlers?.tmApp;
  if (e.why === 'blocked') {
    const app = APP && !!native;
    return {
      kind: 'blocked', icon: 'mic', title: t('fail.mic.title'), text: t('fail.mic.text'), more,
      steps: app ? [t('fail.mic.app1'), t('fail.mic.app2'), t('fail.mic.app3')]
        : [t(IOS ? 'fail.mic.ios' : 'fail.mic.web'), t('fail.mic.allow'), t('fail.mic.then')],
      main: app ? [t('fail.mic.settings'), () => void native?.postMessage({ op: 'openSettings' }).catch(() => {})] : again,
      others: app ? [again, leave] : [leave],
    };
  }
  if (e.why === 'unsupported') {
    // trying again cannot help
    return { kind: 'none', icon: 'mic', title: t('fail.input.unsupported'), text: t('fail.input.unsupportedText'), more, main: leave };
  }
  return {
    kind: e.why === 'none' ? 'none' : 'partly', icon: 'mic', more, main: again, others: [leave],
    title: t(e.why === 'none' ? 'fail.input.none' : e.why === 'lost' ? 'fail.input.lost' : 'fail.input.busy'),
    text: t(e.why === 'busy' ? 'fail.input.busyText' : e.why === 'other' ? 'fail.input.otherText' : dev().id === 'manual' ? 'fail.input.plugAny' : 'fail.input.plug', { device: dev().short }),
  };
}

/** The address to open in a browser that can send; none in the app or for a saved copy of the page. */
const address = (): string => (!APP && /^https?:$/.test(location.protocol) ? location.origin + location.pathname : '');

async function copyAddress(): Promise<void> {
  const st = $('noSendSt');
  try {
    await navigator.clipboard.writeText(address());
    st.textContent = t('fail.send.copied');
  } catch {
    st.textContent = t('fail.send.copyYourself', { url: address() });
  }
  announce(st.textContent);
}

let shownFor = '';

/** The card of a device this browser cannot reach. It is there as long as that device is chosen, so it is not said. */
export function renderNoSend(): void {
  const d = dev();
  const why = d.canSend() || d.id === 'manual' ? '' : d.id;
  if (why === shownFor) return;
  shownFor = why;
  const host = $('noSend');
  $('noSendSt').textContent = '';
  if (!why) {
    host.hidden = true;
    return;
  }
  const byHand: Action = [t('fail.send.hand'), () => {
    if (connectionAction({ op: 'device', id: 'manual' })) $('song').focus({ preventScroll: true });
  }];
  showFailure(host, {
    kind: 'none', icon: 'device', main: byHand,
    title: t(APP ? 'fail.send.titleApp' : 'fail.send.title', { device: d.short }),
    text: t(APP ? 'fail.send.textApp' : 'fail.send.text'),
    others: address() ? [[t('fail.send.copy'), () => void copyAddress()]] : [],
    more: { title: t('fail.send.why'), lines: [d.noSendText()] },
  }, true);
}

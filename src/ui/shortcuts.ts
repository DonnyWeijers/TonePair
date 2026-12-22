// The iOS app's shortcuts (ios/ToneMatch/Sources/Shortcuts.swift): the Shortcuts app, Siri and the Action button. The app
// passes the name of an action, the page does it with its own controls and answers with a sentence. A send is sendTone(),
// the same as the action bar's, so the device's own checks come first.

import { $sel } from '../lib/dom.ts';
import { APP } from '../lib/env.ts';
import { t } from '../i18n/index.ts';
import { toneByName } from '../tone/library.ts';
import { lostText, sendTone } from './bar.ts';
import { dev } from './devices/index.ts';
import { stepTo } from './play.ts';
import { openTone, sending, shownTone } from './result.ts';
import { toneTitle } from './save-sheet.ts';
import { tones } from './saved.ts';
import { closeSheet } from './sheet.ts';
import { lastSend } from './verification.ts';
import { playing } from './view.ts';

export interface Answer {
  ok: boolean;
  text: string;
}

const no = (text: string): Answer => ({ ok: false, text });

/** Opens the saved tone for `name` and sends it to the connected device. */
async function send(name: string): Promise<Answer> {
  const d = dev();
  if (playing()) return no(t('short.playing'));
  if (sending() || d.busy()) return no(t('short.busy'));
  const tone = toneByName(tones(), name, $sel('gtr').value, d.id);
  if (!tone) return no(t('short.noTone', { name }));
  if (tone === 'several') return no(t('short.several', { name }));
  closeSheet();
  await openTone(tone);
  if (shownTone()?.id !== tone.id) return no(t('short.busy'));
  const title = toneTitle(tone);
  if (!d.canSend() || d.preset || d.link() === 'none') return no(t('short.byHand', { title, device: d.short }));
  if (d.link() === 'off') return no(t('short.off', { title, device: d.sendTo }));
  if (d.link() === 'target') return no(t('short.target', { title }));
  if (sending() || d.busy()) return no(t('short.busy'));
  const before = lastSend();
  await sendTone(d.targetKey?.());
  const sent = lastSend();
  if (sent !== before && sent.kind === 'verified') return { ok: true, text: `${title}. ${t('short.sent', { target: d.targetLabel() })}` };
  const said = document.getElementById('sendStatus')?.textContent;
  return no(`${title}. ${lostText() || said || t('short.unconfirmed')}`);
}

/** One at a time: a second press while the first one runs is refused, never done later. */
let running = false;

async function run(action: string, name = ''): Promise<Answer> {
  if (running) return no(t('short.busy'));
  running = true;
  try {
    if (action === 'next') return await stepTo(1);
    if (action === 'previous') return await stepTo(-1);
    if (action === 'send') return await send(name);
    return no('Unknown action');
  } catch (e) {
    return no((e as Error).message);
  } finally {
    running = false;
  }
}

export function initShortcuts(): void {
  if (APP) window.ToneMatchShortcut = run;
}

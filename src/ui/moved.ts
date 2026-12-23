// On the site's old address: says that it stops, and takes the player to the new one with their tones and setlists.

import { $, announce } from '../lib/dom.ts';
import { APP } from '../lib/env.ts';
import { movedTo } from '../lib/moved.ts';
import { t } from '../i18n/index.ts';
import { exportFile } from './list.ts';
import { setlists, tones } from './saved.ts';

export function initMoved(): void {
  const to = APP ? '' : movedTo(location.href);
  if (!to) return;
  const address = new URL(to).host;
  let exported = false;
  const paint = (): void => {
    const any = tones().length + setlists().length > 0;
    $('movedText').textContent = t(!any ? 'moved.none' : exported ? 'moved.exported' : 'moved.text', { address });
    $('movedExport').hidden = !any;
    $('movedExport').className = exported ? 'alt' : '';
    $('movedGo').classList.toggle('main', exported || !any);
  };
  $('movedT').textContent = t('moved.title', { address });
  $<HTMLAnchorElement>('movedGo').href = to;
  $('movedExport').onclick = async () => {
    const error = await exportFile(t('lib.title'), tones(), setlists());
    exported = !error;
    paint();
    if (error) $('movedText').textContent = error;
    announce($('movedText').textContent ?? '', !!error);
  };
  // a change after the export is not in the file
  for (const event of ['tonepair:tones', 'tonepair:setlists']) document.addEventListener(event, () => { exported = false; paint() });
  paint();
  $('moved').hidden = false;
}

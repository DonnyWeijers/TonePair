// The effects chain in words (manual mode): the blocks of the tone type in signal order, each with its role, its main
// values in words and as a clock position, and whether it goes before the amp or in the loop.

import { $, $in, esc } from '../lib/dom.ts';
import { t } from '../i18n/index.ts';
import { dev } from '../devices/index.ts';
import { level, showValue } from '../tone/amps.ts';
import { G } from '../tone/params.ts';

export function renderChain(): void {
  const items = dev().chain?.($in('cat').value) ?? [];
  $('chain').hidden = !items.length;
  $('chainList').innerHTML = items
    .map(({ id, where, values }) => {
      const main = values
        .map(([k, v]) => t('chain.value', { name: G[id].p[k][1], level: t(`chain.level.${level(v)}`), clock: t('amp.clock', { h: showValue(v, 'clock') }) }))
        .join('; ');
      return `<li><b>${esc(G[id].t)}</b> · ${t(`chain.${where}`)}<p class="rec">${esc(t(`chain.role.${id as 'cmp'}`))}</p><p class="rec">${esc(main)}</p></li>`;
    })
    .join('');
}

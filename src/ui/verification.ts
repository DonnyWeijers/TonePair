import { $, setStatus } from '../lib/dom.ts';
import { t } from '../i18n/index.ts';
import { sendPulse } from './motion.ts';

export interface CheckRow {
  label: string;
  expected: string;
  actual: string | null;
  matches: boolean;
  retried?: boolean;
  note?: string;
}

export const hasReport = (): boolean => !$('verificationReport').hidden;

let onClear: (() => void) | undefined;

export function clearReport(): void {
  onClear?.();
  onClear = undefined;
  if (hasReport()) setStatus('sendStatus', '');
  $('verificationReport').hidden = true;
  $('checkRows').replaceChildren();
}

export function showReport(rows: CheckRow[], explanation: string, cleanup?: () => void): void {
  onClear?.();
  onClear = cleanup;
  const body = $('checkRows');
  body.replaceChildren();
  $('checkNote').textContent = explanation;
  for (const r of rows) {
    const row = document.createElement('tr');
    row.className = r.actual === null ? 'unknown' : r.matches ? 'match' : 'mismatch';
    const status = r.actual === null ? t('verify.unconfirmed') : r.matches ? t('verify.match') : t('verify.mismatch');
    const detail = r.note ?? status + (r.retried ? ' ' + t('verify.retried') : '');
    for (const value of [r.label, r.expected, r.actual ?? '—', detail]) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    }
    body.append(row);
  }
  const report = $<HTMLDetailsElement>('verificationReport');
  report.open = rows.some(r => !r.matches);
  report.hidden = false;
  if (rows.length && rows.every(r => r.matches)) sendPulse();
}

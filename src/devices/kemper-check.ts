// Kemper single-parameter queries. All comparisons use wire values, including 0/1 switches.
import { t } from '../i18n/index.ts';
import { G, TYPE_PARAM, typeName } from '../tone/params.ts';

export interface Setting {
  page: number;
  num: number;
  label: string;
  expected: number;
}
export interface Result extends Setting {
  actual: number | null;
  retried: boolean;
}

export function to14(v: number): number {
  if (!Number.isFinite(v)) throw new Error(t('kemper.badKnob'));
  return Math.round((Math.min(10, Math.max(0, v)) / 10) * 16383);
}

/** Two blocks in one slot would overwrite each other. */
export const slotError = (): string => t('kemper.slotError');

/** Everything a send writes. Effect types come first: a new type resets the parameters of its slot. */
export function settings(pageOf: (group: string) => number, vals: Record<string, number>, on: Record<string, boolean>,
  types: Record<string, number> = {}): Setting[] {
  const result: Setting[] = [];
  const typed: Setting[] = [];
  const used = new Set<number>();
  for (const [group, d] of Object.entries(G)) {
    const page = pageOf(group);
    if (!Number.isInteger(page) || used.has(page)) throw new Error(slotError());
    used.add(page);
    const type = types[group];
    if (type) {
      if (!d.slot || !typeName(group, type)) throw new Error(t('kemper.unknownType', { name: d.t }));
      typed.push({ page, num: TYPE_PARAM, label: d.t + ' · type ' + typeName(group, type), expected: type });
    }
    for (const [k, [num, label]] of Object.entries(d.p)) {
      result.push({ page, num, label: d.t + ' · ' + label, expected: to14(vals[k]) });
    }
    if (d.fx) result.push({ page, num: d.sw ?? 3, label: d.t + ' · ' + t('dev.onOff'), expected: on[group] ? 1 : 0 });
  }
  return [...typed, ...result];
}

/** Product type and device id after the Kemper's manufacturer id. The models use the same messages; the product type is 2
 *  on the Player and 0 on the older Profilers. A Stage answers the first; the diagnosis finds the one that works. */
export const HEADERS: readonly (readonly [number, number])[] = [[2, 0x7f], [0, 0], [0, 0x7f]];

export function query({ page, num }: Setting, header = HEADERS[0]): number[] {
  return [0xf0, 0, 0x20, 0x33, ...header, 0x41, 0, page, num, 0xf7];
}

export function parameter(d: Uint8Array): { page: number; num: number; value: number } | null {
  if (d.length !== 13 || d[0] !== 0xf0 || d[1] !== 0 || d[2] !== 0x20 || d[3] !== 0x33 ||
      (d[4] !== 2 && d[4] !== 0) || d[6] !== 1 || d[7] !== 0 || d[12] !== 0xf7 || d.subarray(5, 12).some((b) => b > 127)) return null;
  return { page: d[8], num: d[9], value: (d[10] << 7) | d[11] };
}

interface Transport {
  read: (item: Setting) => Promise<number | null>;
  retry: (item: Setting) => Promise<void>;
  canRetry: boolean;
}

export async function verify(item: Setting, io: Transport): Promise<Result> {
  const first = await io.read(item);
  if (first === null || first === item.expected || !io.canRetry) return { ...item, actual: first, retried: false };
  // Do not overwrite a moving control or act on one stray response.
  const second = await io.read(item);
  if (second !== first) {
    if (second !== null && second !== item.expected) throw new Error(t('kemper.valueChanged', { label: item.label }));
    return { ...item, actual: second, retried: false };
  }
  await io.retry(item);
  return { ...item, actual: await io.read(item), retried: true };
}

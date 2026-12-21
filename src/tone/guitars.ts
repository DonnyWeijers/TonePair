// The user's own guitars: a name, a pickup type from GTR and an output trim. Stored locally. No DOM, so it can be
// unit-tested.

import { t, tone } from '../i18n/index.ts';
import { DEFAULT_GUITAR, GTR, type Guitar } from './data.ts';

export interface OwnGuitar {
  id: string;
  name: string;
  /** Key of the pickup type in GTR. */
  base: string;
  /** -1 quieter than usual for its type, 0 usual, 1 louder. */
  trim: number;
}

/** Ids of the three guitars that versions before 14 shipped, and the pickup type each continues as. The offsets are
 *  the same, and the id stays, so tones remembered with it ("artist|lp") keep working. */
const legacy = (id: 'lp' | 'st' | 'tele', base: string) => ({
  base,
  get name() {
    return tone().legacy[id];
  },
});
export const LEGACY: Record<string, { base: string; name: string }> = {
  lp: legacy('lp', 'hb'),
  st: legacy('st', 'sc_hot'),
  tele: legacy('tele', 'sc_bright'),
};

const text = (v: unknown): string => (typeof v === 'string' ? v.trim().slice(0, 40) : '');

/** The stored list, kept only as far as it is valid. */
export function cleanGuitars(raw: unknown): OwnGuitar[] {
  const out: OwnGuitar[] = [];
  for (const g of Array.isArray(raw) ? raw : []) {
    const { id, name, base, trim } = (g ?? {}) as Record<string, unknown>;
    if (typeof id !== 'string' || !/^[a-z0-9]{1,16}$/.test(id) || Object.hasOwn(GTR, id) || out.some((x) => x.id === id)) continue;
    if (typeof base !== 'string' || !Object.hasOwn(GTR, base)) continue;
    out.push({ id, name: text(name) || GTR[base].name, base, trim: trim === -1 || trim === 1 ? trim : 0 });
  }
  return out;
}

/** Adds the guitars of earlier versions that the stored choice or a remembered tone still refers to. */
export function migrate(own: OwnGuitar[], chosen: unknown, savedKeys: string[]): OwnGuitar[] {
  const out = [...own];
  for (const [id, g] of Object.entries(LEGACY)) {
    if (out.some((x) => x.id === id)) continue;
    if (chosen === id || savedKeys.some((k) => k.endsWith('|' + id))) out.push({ id, name: g.name, base: g.base, trim: 0 });
  }
  return out;
}

/** A built-in pickup type or one of the user's guitars, as the values the suggestion works with. */
export function guitarOf(id: string, own: OwnGuitar[]): Guitar {
  const mine = own.find((g) => g.id === id);
  if (!mine) return GTR[Object.hasOwn(GTR, id) ? id : DEFAULT_GUITAR];
  const base = GTR[mine.base];
  const offsets = { ...base.offsets };
  // louder than usual drives the input harder: less gain and input sense, and the other way round
  for (const k of ['gain', 'clean_sens', 'dist_sens']) offsets[k] = (offsets[k] || 0) - 0.5 * mine.trim;
  return { ...base, name: mine.name, offsets };
}

/** Every guitar that can be chosen: [id, name], the user's own first. */
export const guitarList = (own: OwnGuitar[]): [string, string][] => [
  ...own.map((g): [string, string] => [g.id, g.name]),
  ...Object.entries(GTR).map(([id, g]): [string, string] => [id, g.name]),
];

/** A new guitar with an id that is not in use; without a name it is called "My guitar n". */
export function addGuitar(own: OwnGuitar[], base = DEFAULT_GUITAR, name = ''): OwnGuitar[] {
  let n = own.length + 1;
  while (own.some((g) => g.id === 'g' + n) || Object.hasOwn(GTR, 'g' + n)) n++;
  return [...own, { id: 'g' + n, name: text(name) || t('guitar.mine', { n }), base, trim: 0 }];
}

/** Remembered tones without those of a removed guitar. */
export function withoutGuitar<T>(saved: Record<string, T>, id: string): Record<string, T> {
  return Object.fromEntries(Object.entries(saved).filter(([k]) => !k.endsWith('|' + id)));
}

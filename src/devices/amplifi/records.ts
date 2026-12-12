// Records in a service's byte stream, the symbol table and the preset format. Ported from Amplifree, see NOTICE.md.

import { concat, le32, view } from './bytes.ts';

/** A reply or event: {type: u32, length: u32, data}. Type 1 = reply to the last command, 2 and 4 = events. */
export interface Rec {
  type: number;
  data: Uint8Array;
}

export class Records {
  private b: Uint8Array = new Uint8Array(0);
  /** Bytes still to drop before records start (the librarian begins with a 4-byte version word). */
  skip = 0;
  broken = false;

  feed(input: Uint8Array): Rec[] {
    if (this.broken) return [];
    let x = input;
    if (this.skip > 0) {
      const n = Math.min(this.skip, x.length);
      x = x.subarray(n);
      this.skip -= n;
    }
    if (x.length) this.b = concat(this.b, x);
    const out: Rec[] = [];
    while (this.b.length >= 8) {
      const d = view(this.b);
      const type = d.getInt32(0, true);
      const len = d.getInt32(4, true);
      if (len < 0 || len > 600000) {
        this.b = new Uint8Array(0);
        this.broken = true;
        break;
      }
      if (this.b.length < 8 + len) break;
      out.push({ type, data: this.b.slice(8, 8 + len) });
      this.b = this.b.slice(8 + len);
    }
    return out;
  }
}

// Symbol table: u32 count, u32 total size, count x 12 bytes index, then the names separated by NUL (id = position).
export function symNames(raw: Uint8Array): string[] {
  if (raw.length < 8) return [];
  const n = le32(raw, 0);
  const start = 8 + n * 12;
  if (n < 0 || start >= raw.length) return [];
  const names = new TextDecoder('latin1').decode(raw.subarray(start)).split('\0');
  while (names.length && names[names.length - 1] === '') names.pop();
  return names;
}

export function symValid(raw: Uint8Array): boolean {
  if (raw.length < 8) return false;
  const n = le32(raw, 0);
  const total = le32(raw, 4);
  return n >= 1 && n <= 100000 && total === raw.length && 8 + n * 12 < raw.length && symNames(raw).length === n;
}

/** A parameter value: type 1 bool, 2 int, 3 float, 7 enum (i and f are the same 4 bytes read both ways). */
export interface Param {
  type: number;
  i?: number;
  f?: number;
}

/** A block of the tone (Amp, FX1-4, GuitarProc, ...) with its model ("flow") and parameters. */
export interface Block {
  symbol: string;
  flow: string | null;
  params: Record<string, Param>;
}

export interface Tone {
  name: string;
  blocks: Block[];
}

interface RawRecord {
  key: number;
  type: number;
  v: { i?: number; f?: number; s?: string } | null;
}

// Keys 0x8000000x are structure: 0x80000000 section (1 = DSP), 0x80000003 block, 0x80000005 model.
const KEY_SECTION = 0x80000000 | 0;
const KEY_BLOCK = 0x80000003 | 0;
const KEY_MODEL = 0x80000005 | 0;

/** Decodes a preset: records {key: u32, type: u16, value}; the rest of the keys are parameters (symbol ids). */
export function decodePreset(body: Uint8Array, names: string[]): Tone {
  const recs: RawRecord[] = [];
  const d = view(body);
  const n = body.length;
  let i = 0;
  while (i + 6 <= n) {
    const key = d.getInt32(i, true);
    const type = d.getUint16(i + 4, true);
    let j = i + 6;
    let v: RawRecord['v'] = null;
    if (type === 0) {
      /* no value */
    } else if (type === 1 || type === 2 || type === 3 || type === 7) {
      if (j + 4 > n) break;
      v = { i: d.getInt32(j, true), f: d.getFloat32(j, true) };
      j += 4;
    } else if (type === 4) {
      if (j + 4 > n) break;
      const len = d.getInt32(j, true);
      j += 4;
      if (len < 0 || j + len > n) break;
      v = { s: new TextDecoder('latin1').decode(body.subarray(j, j + len)).replace(/\0+$/, '') };
      j += len;
    } else break;
    recs.push({ key, type, v });
    i = j;
  }
  const sym = (k: number) => names[k] ?? 'sym#' + k;
  const blocks: Block[] = [];
  let cur: Block | null = null;
  let section = 0;
  let name = '';
  for (const r of recs) {
    if (r.type === 4 && !name) name = r.v?.s ?? '';
    if (r.key === KEY_SECTION) section = r.v ? (r.v.i ?? 0) : 0;
    else if (r.key === KEY_BLOCK && section === 1 && r.v) {
      cur = { symbol: sym(r.v.i ?? 0), flow: null, params: {} };
      blocks.push(cur);
    } else if (r.key === KEY_MODEL && cur && r.v) cur.flow = sym(r.v.i ?? 0);
    else if (r.key >= 0 && cur && section === 1) cur.params[sym(r.key)] = { type: r.type, i: r.v?.i, f: r.v?.f };
  }
  return { name, blocks };
}

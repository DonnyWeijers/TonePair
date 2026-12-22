// A QR code of a text (ISO/IEC 18004), as rows of dark and light modules: byte mode, error correction level L, the
// smallest version that fits. Written here because the page has no runtime dependencies and sends nothing out.

/** Error correction codewords per block and number of blocks for level L, versions 1 to 25. */
const EC = [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26];
const BLOCKS = [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12];

/** Modules for data and error correction in a version: all but the fixed patterns. */
function rawModules(v: number): number {
  let n = (16 * v + 128) * v + 64;
  if (v > 1) {
    const a = Math.floor(v / 7) + 2;
    n -= (25 * a - 10) * a - 55;
    if (v > 6) n -= 36;
  }
  return n;
}

const capacity = (v: number): number => Math.floor(rawModules(v) / 8) - EC[v - 1] * BLOCKS[v - 1];

/** Product in GF(256) with the QR polynomial 0x11d. */
function mul(a: number, b: number): number {
  let r = 0;
  for (let i = 7; i >= 0; i--) r = ((r << 1) ^ ((r >> 7) * 0x11d)) ^ (((b >> i) & 1) * a);
  return r;
}

function generator(n: number): number[] {
  const g = [...Array<number>(n - 1).fill(0), 1];
  let root = 1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) g[j] = mul(g[j], root) ^ (g[j + 1] ?? 0);
    root = mul(root, 2);
  }
  return g;
}

function remainder(data: number[], g: number[]): number[] {
  const r = g.map(() => 0);
  for (const b of data) {
    const f = b ^ r.shift()!;
    r.push(0);
    g.forEach((c, i) => (r[i] ^= mul(c, f)));
  }
  return r;
}

/** Data with its error correction, interleaved over the blocks. */
function codewords(bytes: Uint8Array, v: number): number[] {
  const bits: number[] = [];
  const put = (value: number, n: number): void => { for (let i = n - 1; i >= 0; i--) bits.push((value >> i) & 1) };
  put(4, 4);
  put(bytes.length, v < 10 ? 8 : 16);
  bytes.forEach((b) => put(b, 8));
  const room = capacity(v) * 8;
  put(0, Math.min(4, room - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < room; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((a, b) => a * 2 + b, 0));
  const count = BLOCKS[v - 1];
  const long = data.length % count;
  const size = Math.floor(data.length / count);
  const g = generator(EC[v - 1]);
  let at = 0;
  const blocks = Array.from({ length: count }, (_, i) => data.slice(at, (at += size + (i >= count - long ? 1 : 0))));
  const ecs = blocks.map((b) => remainder(b, g));
  const out: number[] = [];
  for (let i = 0; i <= size; i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < g.length; i++) for (const e of ecs) out.push(e[i]);
  return out;
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** How hard a pattern is to read: long runs, blocks, shapes like a finder, and too much of one colour. */
function penalty(m: boolean[][]): number {
  const n = m.length;
  let p = 0;
  let dark = 0;
  for (const at of [(a: number, b: number) => m[a][b], (a: number, b: number) => m[b][a]]) {
    for (let a = 0; a < n; a++) {
      let line = '';
      for (let b = 0; b < n; b++) line += at(a, b) ? '1' : '0';
      for (const run of line.match(/0{5,}|1{5,}/g) ?? []) p += run.length - 2;
      p += 40 * ((line.match(/(?=00001011101)/g)?.length ?? 0) + (line.match(/(?=10111010000)/g)?.length ?? 0));
    }
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (m[y][x]) dark++;
      if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) p += 3;
    }
  }
  return p + 10 * Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5);
}

/** The modules, row by row, without the light border; undefined when the text is too long. */
export function qr(text: string): boolean[][] | undefined {
  const bytes = new TextEncoder().encode(text);
  const v = EC.findIndex((_, i) => (i < 9 ? 12 : 20) + bytes.length * 8 <= capacity(i + 1) * 8) + 1;
  if (!v) return undefined;
  const n = v * 4 + 17;
  const m = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const fixed = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const set = (x: number, y: number, dark: boolean): void => {
    if (x < 0 || y < 0 || x >= n || y >= n) return;
    m[y][x] = dark;
    fixed[y][x] = true;
  };
  for (let i = 0; i < n; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
      const d = Math.max(Math.abs(x), Math.abs(y));
      set(cx + x, cy + y, d !== 2 && d !== 4);
    }
  }
  if (v > 1) {
    const a = Math.floor(v / 7) + 2;
    const step = Math.ceil((v * 4 + 4) / (a * 2 - 2)) * 2;
    const places = [6, ...Array.from({ length: a - 1 }, (_, i) => n - 7 - (a - 2 - i) * step)];
    places.forEach((cx, i) => places.forEach((cy, j) => {
      if ((!i && !j) || (!i && j === a - 1) || (i === a - 1 && !j)) return; // the finders are there
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
    }));
  }
  if (v > 6) {
    let r = v;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >> 11) * 0x1f25);
    const bits = (v << 12) | r;
    for (let i = 0; i < 18; i++) {
      const [a, b] = [n - 11 + (i % 3), Math.floor(i / 3)];
      set(a, b, ((bits >> i) & 1) === 1);
      set(b, a, ((bits >> i) & 1) === 1);
    }
  }
  const format = (mask: number): void => {
    const d = (1 << 3) | mask; // 1: level L
    let r = d;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >> 9) * 0x537);
    const bits = ((d << 10) | r) ^ 0x5412;
    const bit = (i: number): boolean => ((bits >> i) & 1) === 1;
    for (let i = 0; i < 6; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
    set(8, n - 8, true);
  };
  format(0); // marks its place
  const data = codewords(bytes, v);
  let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < n; k++) {
      for (const x of [right, right - 1]) {
        const y = ((right + 1) & 2) === 0 ? n - 1 - k : k;
        if (fixed[y][x] || i >= data.length * 8) continue;
        m[y][x] = ((data[i >> 3] >> (7 - (i & 7))) & 1) === 1;
        i++;
      }
    }
  }
  const flip = (mask: number): void => m.forEach((row, y) => row.forEach((_, x) => { if (!fixed[y][x] && MASKS[mask](x, y)) row[x] = !row[x] }));
  let best = 0;
  let least = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    flip(mask);
    format(mask);
    const p = penalty(m);
    if (p < least) [best, least] = [mask, p];
    flip(mask);
  }
  flip(best);
  format(best);
  return m;
}

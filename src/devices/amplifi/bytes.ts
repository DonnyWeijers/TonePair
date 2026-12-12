// Byte helpers and checksums for the AMPLIFi protocol (little-endian throughout). Ported from Amplifree, see NOTICE.md.

export const concat = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
  let i = 0;
  for (const x of parts) {
    out.set(x, i);
    i += x.length;
  }
  return out;
};

export const view = (b: Uint8Array): DataView => new DataView(b.buffer, b.byteOffset, b.byteLength);
export const le32 = (b: Uint8Array, offset = 0): number => view(b).getInt32(offset, true);
export const u32 = (v: number): Uint8Array => {
  const b = new Uint8Array(4);
  view(b).setUint32(0, v >>> 0, true);
  return b;
};
export const ascii = (s: string): Uint8Array => new TextEncoder().encode(s);
/** Pads to a multiple of 4 bytes: RSMC payloads and BSP frames are 4-byte aligned. */
export const pad4 = (p: Uint8Array): Uint8Array => (p.length % 4 ? concat(p, new Uint8Array(4 - (p.length % 4))) : p);
/** Firmware word 0x02600000 -> "2.60.0" (each byte printed in hex, as Line 6 does). */
export const fmtVer = (w: number): string => {
  const part = (shift: number) => ((w >>> shift) & 255).toString(16);
  return part(24) + '.' + part(16) + '.' + part(8) + (w & 255 ? '.' + part(0) : '');
};
export const hex = (b: Uint8Array): string => [...b].map((x) => x.toString(16).padStart(2, '0')).join(' ');

/** CRC-16/CCITT-FALSE (RSMC frames). */
export function crc16(b: Uint8Array, offset = 0, length = b.length - offset): number {
  let c = 0xffff;
  for (let i = offset; i < offset + length; i++) {
    c ^= b[i] << 8;
    for (let j = 0; j < 8; j++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c;
}

const CRC32_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

/** CRC-32 (IEEE), used for the handshake over the whole symbol table. */
export function crc32(b: Uint8Array): number {
  let c = -1;
  for (let i = 0; i < b.length; i++) c = CRC32_TABLE[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

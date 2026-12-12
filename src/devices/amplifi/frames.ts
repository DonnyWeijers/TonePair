// RSMC frames (the link layer) and BSP headers (addressing inside a frame). Ported from Amplifree, see NOTICE.md.

import { concat, crc16, view } from './bytes.ts';

/** An RSMC frame: sequence number, acknowledgement, negative acknowledgement and payload (empty = heartbeat). */
export interface RsmcFrame {
  seq: number;
  ack: number;
  nak: number;
  p: Uint8Array;
}

/** 55 55 00 seq ack nak len(2) payloadCRC(2) headerCRC(2), then the payload. */
export function rsmc(seq: number, ack: number, nak: number, p: Uint8Array = new Uint8Array(0)): Uint8Array {
  const b = new Uint8Array(12 + p.length);
  b[0] = b[1] = 0x55;
  b[3] = seq & 255;
  b[4] = ack & 255;
  b[5] = nak & 255;
  b[6] = p.length & 255;
  b[7] = (p.length >> 8) & 255;
  const pc = crc16(p);
  b[8] = pc & 255;
  b[9] = pc >> 8;
  const hc = crc16(b, 0, 12);
  b[10] = hc & 255;
  b[11] = hc >> 8;
  b.set(p, 12);
  return b;
}

/** Cuts a byte stream into RSMC frames: resyncs on 55 55, drops frames with a wrong checksum (counted in `bad`). */
export class RsmcDecoder {
  private b: Uint8Array = new Uint8Array(0);
  bad = 0;

  push(chunk: Uint8Array): RsmcFrame[] {
    this.b = concat(this.b, chunk);
    const out: RsmcFrame[] = [];
    for (;;) {
      let i = 0;
      while (i + 1 < this.b.length && !(this.b[i] === 0x55 && this.b[i + 1] === 0x55)) i++;
      if (i) this.b = this.b.slice(i);
      if (this.b.length < 12) return out;
      const h = this.b.slice(0, 12);
      const given = h[10] | (h[11] << 8);
      h[10] = h[11] = 0;
      if (crc16(h) !== given) {
        this.bad++;
        this.b = this.b.slice(1);
        continue;
      }
      const len = h[6] | (h[7] << 8);
      if (this.b.length < 12 + len) return out;
      const p = this.b.slice(12, 12 + len);
      this.b = this.b.slice(12 + len);
      // an empty frame is a heartbeat: its payload checksum is not checked
      if (len > 0 && crc16(p) !== (h[8] | (h[9] << 8))) {
        this.bad++;
        continue;
      }
      out.push({ seq: h[3], ack: h[4], nak: h[5], p });
    }
  }
}

export interface BspHeader {
  type: number;
  flags: number;
  /** Length of the frame after the 8-byte header. */
  dst: number;
  src: number;
  aux: number;
}

/** BSP header: word0 = type<<28 | flags<<26 | dst; word1 = aux<<16 | src (little-endian). */
export function bsp(type: number, dst: number, aux: number, src: number, flags = 2): Uint8Array {
  const b = new Uint8Array(8);
  const d = view(b);
  d.setUint32(0, (((type & 15) << 28) | ((flags & 3) << 26) | (dst & 0xffff)) >>> 0, true);
  d.setUint32(4, (((aux & 0xffff) << 16) | (src & 0xffff)) >>> 0, true);
  return b;
}

export function bspParse(b: Uint8Array): BspHeader | null {
  if (b.length < 8) return null;
  const d = view(b);
  const w0 = d.getUint32(0, true);
  const w1 = d.getUint32(4, true);
  return { type: (w0 >>> 28) & 15, flags: (w0 >>> 26) & 3, dst: w0 & 0xffff, src: w1 & 0xffff, aux: (w1 >>> 16) & 0xffff };
}

/** One RSMC payload can hold several BSP frames; each is dst+8 bytes, padded to a multiple of 4. */
export function splitBsp(p: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  let o = 0;
  while (o + 8 <= p.length) {
    const h = bspParse(p.subarray(o, o + 8));
    if (!h) break;
    const total = h.dst + 8;
    if (total < 8 || o + total > p.length) break;
    out.push(p.slice(o, o + total));
    o += (total + 3) & ~3;
  }
  return out;
}

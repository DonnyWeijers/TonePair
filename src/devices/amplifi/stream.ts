// A stream per service, on top of BSP: a counter per segment and a flow-control window.
// The host's window is 4096 + bytes consumed; the amp's window starts at 512. Ported from Amplifree, see NOTICE.md.

import { concat, view } from './bytes.ts';
import { AF } from './constants.ts';
import { bsp, bspParse } from './frames.ts';

/** Segment flags. */
export const SEG = { SYN: 0x01, CLOSED: 0x02, DATA: 0x04, ACK: 0x08, HEARTBEAT: 0x10 } as const;

export interface Segment {
  /** Payload bytes in order, or null for a control segment or one out of order. */
  bytes: Uint8Array | null;
  flags: number;
}

export class AfStream {
  readonly aux: number;
  readonly src: number;
  txCtr = 1;
  txSent = 0;
  peerEdge = 512;
  peerMtu = 228;
  rxConsumed = 0;
  lastRx = -1;
  lastAdv = 4096;
  gap = 0;
  broken = false;
  connected = false;

  constructor(aux: number) {
    this.aux = aux;
    this.src = aux === AF.ED ? AF.SRC_ED : AF.SRC_LIB;
    this.reset();
  }

  reset(): void {
    this.txCtr = 1;
    this.txSent = 0;
    this.peerEdge = 512;
    this.peerMtu = 228;
    this.rxConsumed = 0;
    this.lastRx = -1;
    this.lastAdv = 4096;
    this.gap = 0;
    this.broken = false;
    this.connected = false;
  }

  window(): number {
    return (4096 + this.rxConsumed) >>> 0;
  }
  maxSeg(): number {
    return this.peerMtu - 16;
  }
  /** Bytes the amp has room for. */
  credit(): number {
    return Math.max(0, this.peerEdge - this.txSent);
  }

  /** Opens the stream: MTU 228, version 0x21, window 4096. */
  connectSeg(): Uint8Array {
    this.reset();
    const b = new Uint8Array(12);
    const d = view(b);
    d.setUint32(0, (228 << 16) >>> 0, true);
    d.setUint32(4, ((0x21 << 24) | (1 << 8)) >>> 0, true);
    d.setUint32(8, 4096, true);
    return concat(bsp(2, 12, this.aux, this.src), b);
  }

  /** Moves the amp's window edge forward (32-bit wrap-around). */
  grow(w: number): void {
    const delta = ((w >>> 0) - (this.peerEdge % 4294967296) + 4294967296) % 4294967296;
    if (delta >= 1 && delta <= 0x7fffffff) this.peerEdge += delta;
  }

  onFrame(f: Uint8Array): Segment | null {
    const h = bspParse(f);
    if (!h) return null;
    const d = view(f);
    if (h.type === 2) {
      if (f.length < 20) return null;
      const w0 = d.getUint32(8, true);
      const w1 = d.getUint32(12, true);
      const mtu = (w0 >>> 16) & 0xffff;
      this.peerMtu = mtu >= 64 && mtu <= 1024 ? mtu : 228;
      this.grow(d.getUint32(16, true));
      this.lastRx = (w1 >>> 8) & 255;
      this.gap = 0;
      this.connected = true;
      return { bytes: null, flags: (w1 >>> 24) & 255 };
    }
    if (h.type !== 1 || f.length < 16) return null;
    const w0 = d.getUint32(8, true);
    const ctr = (w0 >>> 8) & 255;
    const flags = (w0 >>> 24) & 255;
    this.grow(d.getUint32(12, true));
    if (!(this.lastRx < 0 || ctr === ((this.lastRx + 1) & 255))) {
      // a repeat is ignored; a gap that keeps growing means the stream is lost
      const ahead = (ctr - this.lastRx) & 255;
      if (ahead >= 2 && ahead <= 127 && ++this.gap >= 3) this.broken = true;
      return { bytes: null, flags };
    }
    this.gap = 0;
    this.lastRx = ctr;
    const p = f.slice(16);
    this.rxConsumed += p.length;
    return { bytes: p, flags };
  }

  /** True when our window grew since we last told the amp (it stops sending after 4 KB otherwise). */
  needsAck(): boolean {
    return this.window() !== this.lastAdv;
  }

  private emit(p: Uint8Array, flags: number): Uint8Array {
    this.txCtr = (this.txCtr + 1) & 255;
    const win = this.window();
    const e = new Uint8Array(8);
    const d = view(e);
    d.setUint32(0, (((flags | (win !== this.lastAdv ? SEG.ACK : 0)) << 24) | (this.txCtr << 8)) >>> 0, true);
    d.setUint32(4, win, true);
    this.lastAdv = win;
    return concat(bsp(1, p.length + 8, this.aux, this.src), e, p);
  }

  dataSeg(p: Uint8Array): Uint8Array {
    const f = this.emit(p, SEG.DATA);
    this.txSent += p.length;
    return f;
  }
  heartbeatSeg(): Uint8Array {
    return this.emit(new Uint8Array(0), SEG.HEARTBEAT);
  }
  ackSeg(): Uint8Array {
    return this.emit(new Uint8Array(0), SEG.ACK);
  }
}

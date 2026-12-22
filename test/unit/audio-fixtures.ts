// Synthesized guitar-like audio for the tone check tests: a riff, as an analyser would see it.
import assert from 'node:assert/strict';
import { frameStats, take, type FrameStats, type TakeMetrics } from '../../src/tone/measure.ts';

export const SR = 48000;
export const N = 4096;
export const HOP = 2048;

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Power spectrum in dB per bin, like an analyser (Hann window, radix-2 FFT). */
export function spectrumDb(x: Float32Array): Float32Array {
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < N; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k);
        const wi = Math.sin(ang * k);
        const ur = re[i + k];
        const ui = im[i + k];
        const vr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi;
        const vi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
        re[i + k] = ur + vr;
        im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr;
        im[i + k + len / 2] = ui - vi;
      }
    }
  }
  const db = new Float32Array(N / 2);
  for (let k = 0; k < N / 2; k++) db[k] = 10 * Math.log10((re[k] ** 2 + im[k] ** 2) / (N * N) + 1e-20);
  return db;
}

export function frames(x: Float32Array): FrameStats[] {
  const out: FrameStats[] = [];
  for (let s = 0; s + N <= x.length; s += HOP) {
    const w = x.subarray(s, s + N);
    out.push(frameStats((s / SR) * 1000, spectrumDb(w), SR / N, w));
  }
  return out;
}

export interface Sound {
  seed?: number;
  seconds?: number;
  /** Harmonic roll-off: amplitude of harmonic k is k^-rolloff. */
  rolloff?: number;
  /** Added low-passed copy (a bass boost). */
  bass?: number;
  /** Added first difference (a treble boost). */
  treble?: number;
  /** tanh drive (high gain). */
  drive?: number;
  gain?: number;
  noise?: number;
  /** Highest harmonic frequency (a dark tone, or a recording with nothing up high). */
  maxHz?: number;
}

/** A riff: four notes a quarter second each, plucked (each note dies away), with some variation per take. */
export function riff(o: Sound = {}): Float32Array {
  const r = rng(o.seed ?? 1);
  const len = Math.round((o.seconds ?? 4) * SR);
  const x = new Float32Array(len);
  const notes = [110, 147, 165, 196];
  const note = 0.25 * SR;
  let prev = 0;
  let lp = 0;
  let f0 = 0;
  let level = 1;
  for (let i = 0; i < len; i++) {
    const n = Math.floor(i / note);
    const t = (i % note) / SR;
    if (i % note === 0) {
      // each note a little out of tune and a little louder or softer, as played
      f0 = notes[n % 4] * (1 + (r() - 0.5) * 0.004);
      level = 0.9 + r() * 0.2;
    }
    let v = 0;
    for (let k = 1; k <= 20 && f0 * k < (o.maxHz ?? 12000); k++) v += Math.sin(2 * Math.PI * f0 * k * t) * k ** -(o.rolloff ?? 1.5);
    v *= Math.exp(-t * 4) * Math.min(1, t * 400) * level; // a 2.5 ms attack, then it dies away
    if (o.drive) v = Math.tanh(o.drive * v) / Math.tanh(o.drive);
    const d = v - prev;
    prev = v;
    v += (o.treble ?? 0) * d * 8;
    lp += 0.04 * (v - lp); // low-pass at about 300 Hz
    v += (o.bass ?? 0) * lp;
    x[i] = (o.gain ?? 0.3) * v + (r() - 0.5) * (o.noise ?? 0.0005);
  }
  return x;
}

export function takeOf(o: Sound): TakeMetrics {
  const t = take(frames(riff(o)));
  assert.ok(t.ok, 'take refused: ' + (!t.ok && t.reason));
  return t.m;
}

/** One plucked note and the pause after it. Each overtone dies away faster than the one below, as on a string.
 *  `weak`: the fundamental and its odd multiples are that much softer (a pick close to the middle, or a small speaker). */
export function note(f0: number, o: Pick<Sound, 'drive' | 'rolloff' | 'seed'> & { weak?: number } = {}): Float32Array {
  const r = rng(o.seed ?? 1);
  const x = new Float32Array(4 * SR);
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    let v = 0;
    if (t < 2.2) {
      for (let k = 1; k <= 20 && f0 * k < 12000; k++) v += (k === 1 ? 1 - (o.weak ?? 0) : 1) * Math.sin(2 * Math.PI * f0 * k * t) * k ** -(o.rolloff ?? 1.5) * Math.exp(-t * (1 + 0.6 * k));
      v *= Math.min(1, t * 400);
      if (o.drive) v = Math.tanh(o.drive * v) / Math.tanh(o.drive);
    }
    x[i] = 0.3 * v + (r() - 0.5) * 0.0004;
  }
  return x;
}

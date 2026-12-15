// Tone check (#14) on synthesized audio: a guitar-like riff, an EQ change, clean against high gain, silence,
// clipping, a note that dies away, and the reference store.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  advice, captureOf, cleanRefs, compare, findRef, frameStats, measurement, sustain, take, unsteady, withoutRef, withRef,
  type FrameStats, type TakeMetrics, type ToneRef,
} from '../../src/tone/measure.ts';

const SR = 48000;
const N = 4096;
const HOP = 2048;

function rng(seed: number): () => number {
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
function spectrumDb(x: Float32Array): Float32Array {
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

function frames(x: Float32Array): FrameStats[] {
  const out: FrameStats[] = [];
  for (let s = 0; s + N <= x.length; s += HOP) {
    const w = x.subarray(s, s + N);
    out.push(frameStats((s / SR) * 1000, spectrumDb(w), SR / N, w));
  }
  return out;
}

interface Sound {
  seed?: number;
  seconds?: number;
  /** Harmonic roll-off: amplitude of harmonic k is k^-rolloff. */
  rolloff?: number;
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
function riff(o: Sound = {}): Float32Array {
  const r = rng(o.seed ?? 1);
  const len = Math.round((o.seconds ?? 4) * SR);
  const x = new Float32Array(len);
  const notes = [110, 147, 165, 196];
  const note = 0.25 * SR;
  let prev = 0;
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
    x[i] = (o.gain ?? 0.3) * v + (r() - 0.5) * (o.noise ?? 0.0005);
  }
  return x;
}

function takeOf(o: Sound): TakeMetrics {
  const t = take(frames(riff(o)));
  assert.ok(t.ok, 'take refused: ' + (!t.ok && t.reason));
  return t.m;
}
const measure = (o: Sound, seeds = [1, 2]) => measurement(takeOf({ ...o, seed: seeds[0] }), takeOf({ ...o, seed: seeds[1] }));

test('tone check: the same riff played again shows no clear difference', () => {
  const a = measure({});
  const b = measure({}, [3, 4]);
  assert.equal(unsteady(a), false);
  const rows = compare(b, a);
  assert.deepEqual(rows.filter((r) => r.clear).map((r) => r.metric), []);
  assert.match(advice(rows).lines[0], /Geen duidelijk verschil/);
  assert.equal(advice(rows).tryFirst, null);
});

test('tone check: a treble boost reads as more high and brighter, and suggests turning a knob down', () => {
  const ref = measure({});
  const now = measure({ treble: 1 }, [3, 4]);
  const { lines, tryFirst } = advice(compare(now, ref));
  assert.ok(lines.some((l) => l.startsWith('Meer hoog dan je referentie')), lines.join('\n'));
  assert.ok(lines.some((l) => l.startsWith('Helderder dan je referentie')), lines.join('\n'));
  assert.match(tryFirst ?? '', /^Probeer eerst (Treble|Presence) een halve stap lager/);
  // and the other way round
  const back = advice(compare(ref, now));
  assert.ok(back.lines.some((l) => l.startsWith('Minder hoog dan je referentie')));
  assert.match(back.tryFirst ?? '', /hoger/);
});

test('tone check: from clean to high gain, the tone gets brighter with fewer peaks', () => {
  const clean = measure({ rolloff: 2 });
  const high = measure({ rolloff: 2, drive: 12 }, [3, 4]);
  const rows = compare(high, clean);
  const row = (m: string) => rows.find((r) => r.metric === m)!;
  assert.ok(row('centroid').clear && row('centroid').diff > 0, JSON.stringify(row('centroid')));
  assert.ok(row('crest').clear && row('crest').diff < 0, JSON.stringify(row('crest')));
  assert.ok(advice(rows).lines.some((l) => l.startsWith('Minder pieken boven het gemiddelde')));
});

test('tone check: a dark tone with nothing up high is steady, and the same again shows no difference', () => {
  // almost no signal above 3 kHz: the top bands hold only leakage and a trace of noise
  const dark = { maxHz: 3000, noise: 0.00001 };
  const a = measure(dark);
  const b = measure(dark, [3, 4]);
  assert.equal(unsteady(a), false, JSON.stringify(a.spread));
  assert.deepEqual(compare(b, a).filter((r) => r.clear).map((r) => r.metric), []);
  // and darker still reads as less high
  const darker = measure({ ...dark, maxHz: 1200 }, [5, 6]);
  assert.equal(unsteady(darker), false, JSON.stringify(darker.spread));
  assert.ok(advice(compare(darker, a)).lines.some((l) => l.startsWith('Minder hoog dan je referentie')));
});

test('tone check: a band that is nearly empty does not make the takes look unsteady', () => {
  // In Chrome a band with almost nothing in it read -51 dB in one take and -92 dB in the next: noise, not tone.
  const flat = (presenceDb: number): FrameStats[] => {
    const binHz = SR / N;
    const db = Float32Array.from({ length: N / 2 }, (_, k) => (k * binHz >= 5000 ? presenceDb : -30));
    const time = Float32Array.from({ length: N }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 196 * i) / SR));
    return Array.from({ length: 60 }, (_, i) => frameStats(i * 40, db, binHz, time));
  };
  const take1 = take(flat(-78));
  const take2 = take(flat(-120));
  assert.ok(take1.ok && take2.ok);
  const m = measurement(take1.m, take2.m);
  assert.equal(unsteady(m), false, JSON.stringify(m.spread));
  // a band that really has something in it still counts
  const take3 = take(flat(-45));
  assert.ok(take3.ok);
  assert.equal(unsteady(measurement(take1.m, take3.m)), true);
});

test('tone check: silence and clipping are refused', () => {
  assert.deepEqual(take(frames(riff({ gain: 0, noise: 0.00001 }))), { ok: false, reason: 'silence' });
  const loud = riff({ gain: 3 }).map((v) => Math.max(-1, Math.min(1, v)));
  assert.deepEqual(take(frames(loud)), { ok: false, reason: 'clipping' });
});

test('tone check: takes that differ a lot make the comparison unsure', () => {
  const m = measurement(takeOf({ seed: 1, gain: 0.2 }), takeOf({ seed: 2, gain: 0.2, treble: 1.5 }));
  assert.equal(unsteady(m), true);
});

test('tone check: a note that dies away gives the decay and the noise floor of the pause after it', () => {
  const len = 5 * SR;
  const tau = 0.4;
  const r = rng(9);
  const x = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const note = t < 2.5 ? 0.4 * Math.exp(-t / tau) * Math.sin(2 * Math.PI * 196 * t) : 0;
    x[i] = note + (r() - 0.5) * 0.0004; // noise floor about -75 dBFS RMS
  }
  const s = sustain(frames(x))!;
  // 20 dB is a tenth of the amplitude: tau * ln 10, about 0.92 s; frames are 43 ms apart
  assert.ok(Math.abs((s.decay as number) - tau * Math.LN10 * 1000) < 120, String(s.decay));
  assert.ok(s.noise != null && s.noise < -70 && s.noise > -82, String(s.noise));
  // a note that is still ringing at the end: no pause, so no noise floor
  const held = new Float32Array(len).map((_, i) => 0.3 * Math.sin((2 * Math.PI * 196 * i) / SR));
  assert.deepEqual(sustain(frames(held)), { decay: null, noise: null });
});

test('tone check: the end of the riff still ringing when the note is recorded is not taken for the note', () => {
  // the review's case: 0.3 s of riff, 0.7 s pause, then a note that takes about 0.92 s to drop 20 dB
  const len = 6 * SR;
  const tau = 0.4;
  const r = rng(11);
  const end = riff({ seconds: 0.3, gain: 0.5 });
  const x = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / SR - 1;
    const note = t >= 0 && t < 3 ? 0.4 * Math.exp(-t / tau) * Math.min(1, t * 400) * Math.sin(2 * Math.PI * 196 * t) : 0;
    x[i] = (i < end.length ? end[i] : 0) + note + (r() - 0.5) * 0.0004;
  }
  const s = sustain(frames(x))!;
  assert.ok(Math.abs((s.decay as number) - tau * Math.LN10 * 1000) < 120, String(s.decay));
  // struck twice: the second strike counts
  const twice = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const strike = (at: number) => (t >= at ? 0.4 * Math.exp(-(t - at) / tau) * Math.min(1, (t - at) * 400) * Math.sin(2 * Math.PI * 196 * (t - at)) : 0);
    twice[i] = (t < 1.2 ? strike(0) : 0) + (t < 4 ? strike(1.2) : 0) + (r() - 0.5) * 0.0004;
  }
  const s2 = sustain(frames(twice))!;
  assert.ok(Math.abs((s2.decay as number) - tau * Math.LN10 * 1000) < 120, String(s2.decay));
});

test('tone check: decay and noise come from one note, so only a large difference counts', () => {
  const take1 = takeOf({ seed: 1 });
  const m = (decay: number, noise: number) => measurement(take1, take1, { decay, noise });
  const row = (a: ReturnType<typeof m>, b: ReturnType<typeof m>, k: string) => compare(a, b).find((r) => r.metric === k)!;
  // a third shorter, 4 dB more noise: within what two strikes or two silences differ
  assert.equal(row(m(600, -71), m(900, -75), 'decay').clear, false);
  assert.equal(row(m(600, -71), m(900, -75), 'noise').clear, false);
  // less than half, or 10 dB more noise: clear
  assert.equal(row(m(400, -65), m(900, -75), 'decay').clear, true);
  assert.equal(row(m(400, -65), m(900, -75), 'noise').clear, true);
});

test('tone check: a larger spread between the takes widens the margin', () => {
  const ref = measure({});
  const steady = measure({}, [3, 4]);
  const loose = measurement(takeOf({ seed: 3 }), takeOf({ seed: 4, treble: 0.25 }));
  const tol = (now: typeof ref, k: string) => compare(now, ref).find((r) => r.metric === k)!.tol;
  assert.ok(loose.spread.high! > 0.5, JSON.stringify(loose.spread));
  assert.ok(tol(loose, 'high') > tol(steady, 'high') + 0.4, `${tol(loose, 'high')} vs ${tol(steady, 'high')}`);
});

test('tone check: with no device, the input is a microphone or a line/USB input by its name', () => {
  for (const l of ['MacBook Pro-microfoon', 'MacBook Pro Microphone', 'iPhone Microphone', 'Built-in Microphone', 'AirPods Pro', 'Headset Microphone (Jabra)', 'Ingebouwde microfoon', 'FaceTime HD Camera'])
    assert.equal(captureOf(l, 'manual', /./), 'mic', l);
  for (const l of ['Scarlett 2i2 USB', 'USB Audio CODEC', 'Line 6 HX Stomp', 'Katana', 'iRig HD 2'])
    assert.equal(captureOf(l, 'manual', /./), 'usb', l);
  // a connected device: its own input is USB, anything else a microphone
  assert.equal(captureOf('Kemper Profiler Stage', 'kemper', /kemper|profiler/i), 'usb');
  assert.equal(captureOf('Scarlett 2i2 USB', 'kemper', /kemper|profiler/i), 'mic');
});

test('tone check: decay and noise are compared when both measurements have them', () => {
  const a = measurement(takeOf({ seed: 1 }), takeOf({ seed: 2 }), { decay: 900, noise: -75 });
  const b = measurement(takeOf({ seed: 3 }), takeOf({ seed: 4 }), { decay: 400, noise: -60 });
  const lines = advice(compare(b, a)).lines;
  assert.ok(lines.some((l) => l.startsWith('Klinkt korter uit')));
  assert.ok(lines.some((l) => l.startsWith('Meer ruis')));
  // one without them: only the riff measures are compared
  assert.deepEqual(compare(measure({}), a).map((r) => r.metric).filter((m) => m === 'decay' || m === 'noise'), []);
});

const base: Omit<ToneRef, 'at' | 'm'> = { artist: 'Dire Straits', song: '', guitar: 'sc', device: 'kemper', capture: 'usb', rig: 'Clean Rig', category: 'clean' };
const ref = (o: Partial<ToneRef>): ToneRef => ({ ...base, at: 1, m: measure({}), ...o });

test('tone check references: this song first, then the artist; another guitar, device or input cannot be compared', () => {
  const artist = ref({});
  const song = ref({ song: 'Sultans of Swing', at: 2 });
  const mic = ref({ capture: 'mic' });
  const fx = ref({ device: 'fx100' });
  const refs = [artist, song, mic, fx];
  assert.equal(findRef(refs, { ...base, song: 'Sultans of Swing' }).ref, song);
  assert.equal(findRef(refs, { ...base, song: 'Walk of Life' }).ref, artist);
  const other = findRef(refs, { ...base, capture: 'mic', guitar: 'hb' });
  assert.equal(other.ref, undefined);
  assert.equal(other.other.length, 4);
  assert.deepEqual(findRef(refs, { ...base, rig: 'Crunch Rig', category: 'crunch' }).changed, ['rig of toon: toen "Clean Rig", nu "Crunch Rig"', 'toontype']);
  assert.equal(findRef(refs, { ...base, artist: 'dire straits' }).ref, artist); // artist names ignore case
});

test('tone check references: replacing, deleting, and what storage may hold', () => {
  const a = ref({});
  const b = ref({ at: 5 });
  assert.deepEqual(withRef([a], b), [b]);
  assert.deepEqual(withRef([a], ref({ song: 'X' })).length, 2);
  assert.deepEqual(withoutRef([a, ref({ song: 'X' })], a).map((r) => r.song), ['X']);
  // round trip through JSON
  assert.deepEqual(cleanRefs(JSON.parse(JSON.stringify([a]))), [a]);
  // the saved settings per artist ("artists") are another key and another shape: never taken for references
  assert.deepEqual(cleanRefs({ 'dire straits|sc': { category: 'clean', params: { gain: 2 } } }), []);
  assert.deepEqual(cleanRefs([null, 3, { artist: 'x' }, { ...a, capture: 'line' }, { ...a, m: { v: { low: 'a' }, spread: {} } }]), []);
});

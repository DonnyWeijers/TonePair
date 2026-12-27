// Makes the ranges per tone type (#14) from the owner's labelled recordings: node scripts/calibrate.ts <folder>
// [--out src/tone/type-ranges.json --pickup hb]
// Says what is still missing, what was refused and how well the ranges do on rigs they were not made from. Writes the file only
// when they are good enough. Changes nothing in the folder and sends nothing. How to record: docs/calibration.md.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { frameStats, liveMeasurement, sustain, take, type FrameStats } from '../src/tone/measure.ts';
import { DEVICES, fit, TYPES, validate, type Device, type Input, type Sample } from './ranges.ts';
import { GTR, type Guitar } from '../src/tone/data.ts';
import type { TypeRanges } from '../src/tone/type-ranges.ts';

export interface Label extends Omit<Sample, 'v'> {
  take: string;
}

/** kemper_usb_high-gain_my rig_1.wav, or _note.wav for the sustained note. Null when the name is not one. */
export function label(file: string): Label | null {
  const [device, input, type, rig, take, more] = file.replace(/\.wav$/i, '').split('_').map((s) => s.trim());
  const category = TYPES.find((c) => c.replace('_', '-') === type?.toLowerCase());
  const known = DEVICES.find((d) => d === device?.toLowerCase());
  const way = (['usb', 'mic'] as const).find((i) => i === input?.toLowerCase());
  if (!category || !known || !way || !rig || !take || more !== undefined || !/^(\d+|note)$/i.test(take)) return null;
  return { type: category, device: known as Device, input: way as Input, rig, take: take.toLowerCase() };
}

/** The sound of a WAV file as one channel, mixed as a browser does it. */
export function readWav(buf: Buffer): { rate: number; x: Float32Array } {
  if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WAVE') throw new Error('not a WAV file');
  let fmt: { float: boolean; channels: number; rate: number; bytes: number } | null = null;
  for (let at = 12; at + 8 <= buf.length; ) {
    const id = buf.toString('latin1', at, at + 4);
    const size = buf.readUInt32LE(at + 4);
    const body = at + 8;
    if (id === 'fmt ') {
      let code = buf.readUInt16LE(body);
      if (code === 0xfffe) code = buf.readUInt16LE(body + 24); // extensible: the real format is in its GUID
      const bytes = buf.readUInt16LE(body + 14) / 8;
      if (!(code === 1 && [2, 3, 4].includes(bytes)) && !(code === 3 && bytes === 4)) throw new Error('only 16, 24 or 32 bit WAV');
      fmt = { float: code === 3, channels: buf.readUInt16LE(body + 2), rate: buf.readUInt32LE(body + 4), bytes };
    } else if (id === 'data') {
      if (!fmt?.channels || !fmt.rate) throw new Error('no format before the sound');
      const { float, channels, rate, bytes } = fmt;
      const step = bytes * channels;
      const x = new Float32Array(Math.floor(Math.min(size, buf.length - body) / step));
      for (let i = 0; i < x.length; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) {
          const p = body + i * step + c * bytes;
          sum += float ? buf.readFloatLE(p) : buf.readIntLE(p, bytes) / 2 ** (bytes * 8 - 1);
        }
        x[i] = sum / channels;
      }
      return { rate, x };
    }
    at = body + size + (size % 2);
  }
  throw new Error('no sound in it');
}

const SIZE = 8192;
const HOP = 1024;
const SMOOTHING = 0.6;
/** As in the tone check (src/audio.ts): the analyser starts empty and the player needs a moment. */
const SETTLE_MS = 400;
const WINDOW = Float64Array.from({ length: SIZE }, (_, i) => 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE) + 0.08 * Math.cos((4 * Math.PI * i) / SIZE));
const COS = Float64Array.from({ length: SIZE / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / SIZE));
const SIN = Float64Array.from({ length: SIZE / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / SIZE));
const TURNED = Uint16Array.from({ length: SIZE }, (_, i) => {
  let out = 0;
  for (let bit = 1, to = SIZE >> 1; bit < SIZE; bit <<= 1, to >>= 1) if (i & bit) out |= to;
  return out;
});

/** The size of each bin, of real sound. */
function magnitudes(x: Float64Array): Float64Array {
  const re = Float64Array.from(TURNED, (i) => x[i]);
  const im = new Float64Array(SIZE);
  for (let half = 1; half < SIZE; half *= 2) {
    const step = SIZE / (2 * half);
    for (let start = 0; start < SIZE; start += 2 * half) {
      for (let k = 0; k < half; k++) {
        const [a, b] = [start + k, start + k + half];
        const [wr, wi] = [COS[k * step], SIN[k * step]];
        const vr = re[b] * wr - im[b] * wi;
        const vi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - vr;
        im[b] = im[a] - vi;
        re[a] += vr;
        im[a] += vi;
      }
    }
  }
  return Float64Array.from({ length: SIZE / 2 }, (_, k) => Math.hypot(re[k], im[k]) / SIZE);
}

/** The frames as the page's analyser gives them: Blackman window, smoothing 0.6, decibels. */
export function framesOf(x: Float32Array, rate: number): FrameStats[] {
  const smooth = new Float64Array(SIZE / 2);
  const out: FrameStats[] = [];
  for (let end = HOP; end <= x.length; end += HOP) {
    const time = new Float32Array(SIZE);
    time.set(x.subarray(Math.max(0, end - SIZE), end), Math.max(0, SIZE - end));
    const now = magnitudes(Float64Array.from(time, (v, i) => v * WINDOW[i]));
    for (let k = 0; k < smooth.length; k++) smooth[k] = SMOOTHING * smooth[k] + (1 - SMOOTHING) * now[k];
    out.push(frameStats((end / rate) * 1000, Float32Array.from(smooth, (v) => 20 * Math.log10(v)), rate / SIZE, time));
  }
  return out;
}

/** The labelled takes of a folder, and the files that can't be used with the reason. */
export function readFolder(folder: string): { samples: Sample[]; refused: string[] } {
  const samples: Sample[] = [];
  const refused: string[] = [];
  const notes: { of: Label; v: Sample['v'] }[] = [];
  for (const file of readdirSync(folder).filter((f) => !f.startsWith('.')).sort()) {
    const of = /\.wav$/i.test(file) ? label(file) : null;
    if (!of) {
      refused.push(`${file}: the name does not say what it is`);
      continue;
    }
    try {
      const { rate, x } = readWav(readFileSync(join(folder, file)));
      const frames = framesOf(x, rate);
      if (of.take === 'note') {
        const s = sustain(frames);
        if (s?.note == null && s?.decay == null) throw new Error('no single note with a quiet pause after it');
        notes.push({ of, v: { ...(s.decay != null && { decay: s.decay }), ...(s.note && { harmonics: s.note.upper }) } });
        continue;
      }
      const riff = take(frames.filter((f) => f.t >= SETTLE_MS));
      if (!riff.ok) throw new Error(riff.reason === 'silence' ? 'too little sound' : 'the input clipped');
      const { type, device, input, rig } = of;
      samples.push({ type, device, input, rig, v: liveMeasurement(riff.m).v });
    } catch (e) {
      refused.push(`${file}: ${(e as Error).message}`);
    }
  }
  // a note belongs to every riff of the same rig, over the same input
  for (const { of, v } of notes) {
    const mine = samples.filter((s) => s.type === of.type && s.device === of.device && s.input === of.input && s.rig.toLowerCase() === of.rig.toLowerCase());
    if (!mine.length) refused.push(`${of.device} ${of.type} ${of.rig}: a note without a riff`);
    for (const s of mine) Object.assign(s.v, v);
  }
  return { samples, refused };
}

const percent = (x: number): string => `${Math.round(x * 100)} %`;

function main(args: string[]): number {
  const folder = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
  const option = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] ?? '' : undefined);
  const out = option('--out');
  const pickup = Object.values(GTR).map((g) => g.pickup).find((p): p is Guitar['pickup'] => p === option('--pickup'));
  if (!folder || out === '' || (out && !pickup)) {
    console.error('Usage: node scripts/calibrate.ts <folder with recordings> [--out src/tone/type-ranges.json --pickup sc|hb|p90|active]\nHow to record and name them: docs/calibration.md');
    return 2;
  }
  const { samples, refused } = readFolder(folder);
  console.log(`${samples.length} riffs read.`);
  if (refused.length) console.log(`Not used:\n  ${refused.join('\n  ')}`);
  const ready: TypeRanges = {};
  let good = false;
  for (const input of ['usb', 'mic'] as const) {
    const mine = samples.filter((s) => s.input === input);
    if (!mine.length) continue;
    const v = validate(mine);
    console.log(`\n${input}: ${v.right == null ? 'too few recordings to test' : `${percent(v.right)} of the riffs on unseen rigs got the right tone type`}`);
    for (const type of TYPES) {
      const row = v.heard[type];
      if (row) console.log(`  ${type}: heard as ${Object.entries(row).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`);
    }
    if (v.missing.length) console.log(`  Still to record: ${v.missing.map((m) => `${m.device} ${m.type.replace('_', '-')} (${m.rigs} more)`).join(', ')}`);
    if (v.weak.length) console.log(`  Too often wrong: ${v.weak.join(', ')}`);
    console.log(v.ready ? '  Good enough to use.' : '  Not good enough to use yet.');
    if (v.ready && pickup) ready[input] = { pickup, types: fit(mine) };
    good ||= v.ready;
  }
  if (!good) return 1;
  if (out) {
    // the other input keeps what it had
    const had = existsSync(out) ? (JSON.parse(readFileSync(out, 'utf8')) as TypeRanges) : {};
    writeFileSync(out, JSON.stringify({ ...had, ...ready }, (_, x) => (typeof x === 'number' ? Number(x.toFixed(3)) : x), 1) + '\n');
    console.log(`\nWritten: ${out}`);
  }
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main(process.argv.slice(2));

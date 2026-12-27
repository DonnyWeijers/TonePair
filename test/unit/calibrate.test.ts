// The calibration of the tone types (#14) on synthesized recordings: names, WAV files, and ranges that are only called good when
// they also hold for rigs they were not made from.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { framesOf, label, readFolder, readWav } from '../../scripts/calibrate.ts';
import { DEVICES, fit, judge, TYPES, validate, type Sample } from '../../scripts/ranges.ts';
import { typeRef } from '../../src/tone/type-ranges.ts';
import { compare } from '../../src/tone/measure.ts';
import { score } from '../../src/tone/score.ts';
import { note, riff, rng, SR } from './audio-fixtures.ts';

/** A WAV file: 16 or 24 bit, or 32 bit float, the same sound on every channel. */
function wav(x: Float32Array, { bits = 16, channels = 1, float = false } = {}): Buffer {
  const bytes = bits / 8;
  const data = Buffer.alloc(x.length * bytes * channels);
  x.forEach((v, i) => {
    for (let c = 0; c < channels; c++) {
      const p = (i * channels + c) * bytes;
      if (float) data.writeFloatLE(v, p);
      else data.writeIntLE(Math.round(Math.max(-1, Math.min(1, v)) * (2 ** (bits - 1) - 1)), p, bytes);
    }
  });
  const head = Buffer.alloc(44);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8, 'latin1');
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(float ? 3 : 1, 20);
  head.writeUInt16LE(channels, 22);
  head.writeUInt32LE(SR, 24);
  head.writeUInt32LE(SR * bytes * channels, 28);
  head.writeUInt16LE(bytes * channels, 32);
  head.writeUInt16LE(bits, 34);
  head.write('data', 36, 'latin1');
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

/** Made-up measurements: each tone type has its own middle, each rig its own way off it. */
function made(apart: number): Sample[] {
  const r = rng(7);
  return TYPES.flatMap((type, i) => DEVICES.flatMap((device) => [1, 2, 3].flatMap((n) => {
    const own = (r() - 0.5) * 2;
    return [1, 2].map((): Sample => ({
      type, device, input: 'usb', rig: `${type} ${n}`,
      v: { mid: -20 + i * apart + own + r() * 0.3, high: -30 + i * apart - own + r() * 0.3, crest: 14 - (i * apart) / 3 + r() * 0.3 },
    }));
  })));
}

test('calibration: a file name says what was recorded', () => {
  assert.deepEqual(label('kemper_usb_high-gain_Big Lead 2_1.wav'), { device: 'kemper', input: 'usb', type: 'high_gain', rig: 'Big Lead 2', take: '1' });
  assert.equal(label('FX100_mic_Clean_a_note.WAV')?.take, 'note');
  for (const bad of ['riff.wav', 'kemper_usb_loud_a_1.wav', 'kemper_usb_clean__1.wav', 'kemper_usb_clean_a_b_1.wav', 'helix_usb_clean_a_1.wav']) assert.equal(label(bad), null, bad);
});

test('calibration: every kind of WAV file gives the same sound', () => {
  const x = riff({ seconds: 0.2 });
  for (const kind of [{}, { bits: 24, channels: 2 }, { bits: 32, float: true }]) {
    const got = readWav(wav(x, kind));
    assert.equal(got.rate, SR);
    assert.equal(got.x.length, x.length);
    assert.ok(got.x.every((v, i) => Math.abs(v - x[i]) < 1e-4), JSON.stringify(kind));
  }
  assert.throws(() => readWav(Buffer.from('not a sound file at all')), /not a WAV/);
  assert.throws(() => readWav(wav(x).subarray(0, 36)), /no sound/);
});

test('calibration: a full-scale tone reads as the analyser of a browser shows it', () => {
  // On a bin a Blackman window keeps 0.42 of the amplitude, half of it in the positive frequencies: 20 log10(0.21) = -13.6 dB.
  const f = (100 * SR) / 8192;
  const x = Float32Array.from({ length: SR }, (_, i) => Math.sin((2 * Math.PI * f * i) / SR));
  const last = framesOf(x, SR).at(-1)!;
  const peakDb = -13.56;
  // the whole line: the middle bin and two on each side (0.42, 0.25 and 0.04 of the amplitude)
  const line = 10 * Math.log10(1 + 2 * (0.25 / 0.42) ** 2 + 2 * (0.04 / 0.42) ** 2);
  assert.ok(Math.abs(last.level - (peakDb + line)) < 0.1, String(last.level));
});

test('calibration: tone types that measure apart are ready, and those that do not are refused', () => {
  const good = validate(made(5));
  assert.equal(good.ready, true, JSON.stringify(good));
  const blurred = validate(made(0));
  assert.equal(blurred.ready, false);
  assert.ok((blurred.right as number) < 0.5, String(blurred.right));
});

test('calibration: a rig is tested without its own takes', () => {
  // One crunch rig that sounds like the clean ones: with its own takes in the ranges it could pass, on its own it does not.
  const samples = made(5).map((s) => (s.rig === 'crunch 1' && s.device === 'kemper' ? { ...s, v: { mid: -20, high: -30, crest: 14 } } : s));
  assert.equal(validate(samples).heard.crunch?.clean, 2);
});

test('calibration: says which rigs are missing, and is not ready without them', () => {
  const v = validate(made(5).filter((s) => !(s.device === 'fx100' && s.type === 'lead' && s.rig !== 'lead 1')));
  assert.deepEqual(v.missing, [{ type: 'lead', device: 'fx100', rigs: 1 }]);
  assert.equal(v.ready, false);
  assert.equal(validate([]).right, null);
  // a measure that one type lacks is not used, and nothing in common is no answer
  assert.equal(judge({ decay: 300 }, fit(made(5))), null);
});

test('calibration: a tone type is a reference for the input and the pickups it was recorded with', () => {
  const bands = { low: 0, lowmid: 0, mid: 0, high: 0, presence: 0 };
  const ranges = fit(made(5).map((s) => ({ ...s, v: { ...bands, ...s.v, centroid: 1000, decay: 300 } })));
  const all = { usb: { pickup: 'hb', types: ranges } } as const;
  const now = { artist: 'a', song: 'b', guitar: 'hb', device: 'kemper', capture: 'usb', rig: '', category: 'crunch' } as const;
  const ref = typeRef(now, 'hb', all)!;
  assert.ok(Math.abs(ref.m.v.centroid! - 1000) < 0.01);
  assert.ok(ref.m.spread.centroid! > 5 && ref.m.spread.centroid! < 10, String(ref.m.spread.centroid));
  assert.equal(ref.m.v.decay, undefined); // the live meter hears no single note
  assert.equal(score(compare({ v: ref.m.v, spread: {} }, ref.m))?.level, 'matched');
  assert.equal(score(compare({ v: typeRef({ ...now, category: 'high_gain' }, 'hb', all)!.m.v, spread: {} }, ref.m))?.level, 'far');
  assert.equal(typeRef(now, 'sc', all), null);
  assert.equal(typeRef({ ...now, capture: 'mic' }, 'hb', all), null);
  assert.equal(typeRef({ ...now, category: '' }, 'hb', all), null);
  assert.equal(typeRef(now, 'hb', { usb: { pickup: 'hb', types: fit(made(5)) } }), null); // not every band
  assert.equal(typeRef(now, 'hb', {}), null);
});

test('calibration: from recordings to a report, without a file when they are too few', () => {
  const folder = mkdtempSync(join(tmpdir(), 'calibrate-'));
  try {
    const put = (name: string, x: Float32Array) => writeFileSync(join(folder, name), wav(x));
    put('kemper_usb_clean_a_1.wav', riff({ rolloff: 2, seconds: 2 }));
    put('kemper_usb_clean_a_note.wav', note(196));
    put('kemper_usb_high-gain_b_1.wav', riff({ drive: 12, seconds: 2, seed: 2 }));
    put('kemper_usb_crunch_c_1.wav', riff({ gain: 0, noise: 0.00001, seconds: 2 }));
    writeFileSync(join(folder, 'todo.txt'), '');
    const { samples, refused } = readFolder(folder);
    assert.deepEqual(samples.map((s) => s.type), ['clean', 'high_gain']);
    assert.ok(samples[0].v.decay && samples[0].v.harmonics != null, JSON.stringify(samples[0].v));
    assert.equal(samples[1].v.decay, undefined);
    assert.ok(samples[1].v.crest! < samples[0].v.crest!);
    assert.deepEqual(refused.map((x) => x.split(':')[0]), ['kemper_usb_crunch_c_1.wav', 'todo.txt']);
    const out = join(folder, 'ranges.json');
    const run = spawnSync(process.execPath, [fileURLToPath(new URL('../../scripts/calibrate.ts', import.meta.url)), folder, '--out', out, '--pickup', 'hb'], { encoding: 'utf8' });
    assert.equal(run.status, 1, run.stderr);
    assert.match(run.stdout, /Still to record: .*fx100 high-gain \(2 more\)/);
    assert.equal(existsSync(out), false);
    assert.match(readFileSync(join(folder, 'todo.txt'), 'utf8'), /^$/);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

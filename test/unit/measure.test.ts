// Tone check (#14) on synthesized audio: a guitar-like riff, an EQ change, clean against high gain, silence,
// clipping, a note that dies away, and the reference store.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  advice, captureOf, cleanRefs, compare, findRef, frameStats, fromRecording, measurement, sustain, take, unsteady, withoutRef, withRef,
  type FrameStats, type ToneRef,
} from '../../src/tone/measure.ts';
import { frames, N, note, riff, rng, SR, takeOf, type Sound } from './audio-fixtures.ts';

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
  const { decay, noise } = sustain(frames(held))!;
  assert.deepEqual({ decay, noise }, { decay: null, noise: null });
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
    assert.equal(captureOf(l, /./), 'mic', l);
  for (const l of ['Scarlett 2i2 USB', 'USB Audio CODEC', 'Line 6 HX Stomp', 'Katana', 'iRig HD 2'])
    assert.equal(captureOf(l, /./), 'usb', l);
  // a connected device: its own input is USB, anything else a microphone
  assert.equal(captureOf('Kemper Profiler Stage', /kemper|profiler/i), 'usb');
  assert.equal(captureOf('Scarlett 2i2 USB', /kemper|profiler/i), 'mic');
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

test('tone check: the pitch of a ringing note is found over the whole neck, also with a weak fundamental', () => {
  for (const f0 of [73.4, 82.4, 110, 196, 329.6, 659.3, 880]) {
    for (const o of [{}, { drive: 12 }, { weak: 0.8 }, { rolloff: 3 }]) {
      const n = sustain(frames(note(f0, o)))!.note;
      assert.ok(n && Math.abs(n.f0 / f0 - 1) < 0.02, `${f0} ${JSON.stringify(o)}: ${JSON.stringify(n)}`);
    }
  }
});

test('tone check: a chord, noise or silence is no note, so no overtones are measured', () => {
  const chord = note(110);
  for (const f of [138.6, 164.8, 233]) note(f).forEach((v, i) => { chord[i] += v });
  assert.equal(sustain(frames(chord))!.note, null);
  const r = rng(5);
  const hiss = new Float32Array(4 * SR).map((_, i) => (r() - 0.5) * (i < 2 * SR ? 0.5 : 0.0004));
  assert.equal(sustain(frames(hiss))!.note, null);
  const silent = sustain(frames(new Float32Array(4 * SR)));
  assert.equal(silent, null);
});

test('tone check: distortion reads as more overtones in the same note; another note is not compared', () => {
  const take1 = takeOf({ seed: 1 });
  const m = (f0: number, o: Parameters<typeof note>[1] = {}) => measurement(take1, take1, sustain(frames(note(f0, o))));
  const row = (a: ReturnType<typeof m>, b: ReturnType<typeof m>) => compare(a, b).find((r) => r.metric === 'harmonics');
  const clean = m(196);
  const more = row(m(196, { drive: 12, seed: 2 }), clean);
  assert.ok(more?.clear && more.diff > 0, JSON.stringify(more));
  assert.ok(advice(compare(m(196, { drive: 12 }), clean)).lines.some((l) => l.startsWith('Meer boventonen in dezelfde noot')));
  assert.equal(row(m(196, { seed: 3 }), clean)?.clear, false);
  assert.equal(row(m(207.7), clean)?.clear, false, 'a semitone up is close enough');
  assert.equal(row(m(220), clean), undefined);
  assert.equal(row(measurement(take1, take1), clean), undefined, 'the note was skipped');
  // hiss is no distortion: under a quiet pause it makes no clear difference, above that nothing is measured
  const hissy = (level: number) => {
    const r = rng(9);
    return measurement(take1, take1, sustain(frames(note(196).map((v) => v + (r() - 0.5) * level))));
  };
  assert.equal(row(hissy(0.004), clean)?.clear, false);
  assert.equal(row(hissy(0.1), clean), undefined);
  // the pitch is kept with the reference; without it (an older reference) there is nothing to compare
  const saved = ref({ m: clean });
  assert.deepEqual(cleanRefs(JSON.parse(JSON.stringify([saved]))), [saved]);
  const { note: _, ...old } = clean;
  assert.equal(row(clean, cleanRefs([{ ...saved, m: old }])[0].m), undefined);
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

test('tone check references: a recording from a file is the target for that song, whatever guitar, device or input', () => {
  const played = ref({ song: 'Sultans of Swing', at: 2 });
  const file = ref({ song: 'Sultans of Swing', guitar: '', device: '', capture: 'file', rig: '', category: '', at: 3 });
  const now = { ...base, song: 'Sultans of Swing', capture: 'mic' as const, guitar: 'hb', device: 'fx100' };
  const found = findRef([file, played], now);
  assert.equal(found.ref, file);
  assert.deepEqual(found.changed, []);
  assert.equal(findRef([played, file], { ...base, song: 'Sultans of Swing' }).ref, file, 'before a played reference');
  assert.equal(findRef([file], { ...base, song: 'Walk of Life' }).ref, undefined, 'only for its own song');
  assert.deepEqual(cleanRefs(JSON.parse(JSON.stringify([file]))), [file]);
});

test('tone check: a recording is measured as two halves, and refused when silent', () => {
  const f = [...frames(riff({ seed: 1 })), ...frames(riff({ seed: 2 }))];
  const r = fromRecording(f);
  assert.ok(r.ok);
  assert.ok(!unsteady(r.m));
  assert.deepEqual(compare(measure({}), r.m).filter((x) => x.clear), []);
  assert.deepEqual(fromRecording(f.map((x) => ({ ...x, level: -90, rms: 0 }))), { ok: false, reason: 'silence' });
});

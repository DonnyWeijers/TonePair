// Helix / HX preset file (#75): the generated .hlx has the structure of a file exported by the vendor's editor (see
// test/fixtures/helix-reference.hlx), carries the knob values and leaves everything else at the model's defaults.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileName, hlxFile, MODELS, presetName } from '../../src/devices/helix/hlx.ts';
import { CATS, type Category } from '../../src/tone/data.ts';
import { knobValues, suggest } from '../../src/tone/suggest.ts';

type Obj = Record<string, any>;
const reference: Obj = JSON.parse(readFileSync('test/fixtures/helix-reference.hlx', 'utf8'));
const cats = Object.keys(CATS) as Category[];
const ALL_ON = { drive: true, dly: true, rev: true };

const make = (cat: Category, on: Record<string, boolean> = ALL_ON, over: Record<string, number> = {}): Obj => {
  const s = suggest({ song: 'Song', artist: 'Nobody', genre: '', year: 1995 }, undefined, cat);
  return JSON.parse(hlxFile(cat, { ...knobValues(s.params, {}), ...over }, on, 'Song'));
};
const blocks = (p: Obj): Obj[] => Object.entries(p.data.tone.dsp0).filter(([k]) => /^block\d+$/.test(k)).map(([, v]) => v as Obj);
const keys = (o: Obj): string[] => Object.keys(o).sort();
const flags = (o: Obj): string[] => keys(o).filter((k) => k.startsWith('@'));
const kind = (b: Obj): string => String(b['@model']).replace(/^HD2_([A-Z][a-z]+).*/, '$1');

test('structure: the same keys as the reference file, in every part of it', () => {
  for (const cat of cats) {
    const p = make(cat);
    assert.deepEqual(keys(p), keys(reference));
    assert.deepEqual(keys(p.data), keys(reference.data));
    assert.deepEqual(keys(p.data.meta), keys(reference.data.meta));
    assert.deepEqual(keys(p.data.tone.global), keys(reference.data.tone.global));
    assert.deepEqual(keys(p.data.tone.dsp1), keys(reference.data.tone.dsp1));
    assert.deepEqual(keys(p.data.tone.snapshot0), keys(reference.data.tone.snapshot0));
    assert.equal(p.schema, 'L6Preset');
    assert.equal(p.version, 6);
    const flow = (o: Obj) => Object.keys(o.data.tone.dsp0).filter((k) => !/^(block|cab)\d+$/.test(k)).sort();
    assert.deepEqual(flow(p), flow(reference));
    for (const k of flow(p)) assert.deepEqual(keys(p.data.tone.dsp0[k]), keys(reference.data.tone.dsp0[k]), k);
  }
});

test('structure: a block has the flags of the same kind of block in the reference file', () => {
  const ref: Record<string, string[]> = {};
  for (const b of blocks(reference)) ref[kind(b)] = flags(b);
  ref.Cab = flags(reference.data.tone.dsp0.cab0);
  for (const cat of cats) {
    const p = make(cat);
    const dsp = p.data.tone.dsp0;
    for (const b of blocks(p)) assert.deepEqual(flags(b), ref[kind(b)], b['@model']);
    assert.deepEqual(flags(dsp[blocks(p).find((b) => b['@cab'])!['@cab']]), ref.Cab);
    for (const m of ['Amp', 'Dist', 'Delay', 'Reverb']) assert.ok(blocks(p).some((b) => kind(b) === m), m);
  }
});

test('layout: positions follow the signal chain, the cab is the amp\'s and every block is in every snapshot', () => {
  for (const cat of cats) {
    const p = make(cat);
    const dsp = p.data.tone.dsp0;
    const list = blocks(p);
    assert.deepEqual(list.map((b) => b['@position']), list.map((_, i) => i));
    assert.deepEqual(list.map(kind), ['Dist', 'Amp', 'Delay', 'Reverb']);
    assert.equal(dsp.join['@position'], list.length);
    const amp = list[1];
    assert.equal(dsp[amp['@cab']]['@model'], MODELS[cat].cab.id);
    assert.equal(amp['@model'], MODELS[cat].amp.id);
    for (let i = 0; i < 3; i++) {
      assert.deepEqual(Object.keys(p.data.tone['snapshot' + i].blocks.dsp0).sort(), list.map((_, n) => 'block' + n));
    }
  }
});

test('values: 0-10 on the page is 0-1 on the model, all else is the default of the model', () => {
  const p = make('lead', ALL_ON, { gain: 7.5, bass: 2, mid: 10, treble: 0, presence: 3.3, drv_drive: 4, drv_tone: 5, drv_vol: 6, dly_mix: 2.5, dly_fb: 4, rev_mix: 1, rev_time: 8 });
  const [drive, amp, delay, reverb] = blocks(p);
  assert.deepEqual([amp.Drive, amp.Bass, amp.Mid, amp.Treble, amp.Presence], [0.75, 0.2, 1, 0, 0.33]);
  assert.deepEqual([drive.Gain, drive.Tone, drive.Level], [0.4, 0.5, 0.6]);
  assert.deepEqual([delay.Mix, delay.Feedback], [0.25, 0.4]);
  assert.deepEqual([reverb.Mix, reverb.Decay], [0.1, 0.8]);
  // not a ToneMatch knob: the model's own value
  assert.equal(amp.Master, MODELS.lead.amp.defaults.Master);
  assert.equal(amp.ChVol, MODELS.lead.amp.defaults.ChVol);
  assert.equal(delay.Time, MODELS.lead.dly.defaults.Time);
  assert.equal(reverb.HighCut, MODELS.lead.rev.defaults.HighCut);
  assert.equal(p.data.tone.dsp0[amp['@cab']].LowCut, MODELS.lead.cab.defaults.LowCut);
});

test('values: every number the file holds is a number, the knobs stay between 0 and 1', () => {
  for (const cat of cats) {
    for (const over of [{} as Record<string, number>, { gain: 0, bass: 0, mid: 0, treble: 0, presence: 0 }, { gain: 10, bass: 10, mid: 10, treble: 10, presence: 10 }]) {
      const p = make(cat, ALL_ON, over);
      for (const b of [...blocks(p), p.data.tone.dsp0.cab0]) {
        for (const [k, v] of Object.entries(b)) if (!k.startsWith('@')) assert.ok(typeof v === 'number' ? Number.isFinite(v) : typeof v === 'boolean', `${b['@model']} ${k}`);
      }
      for (const b of blocks(p)) for (const k of ['Drive', 'Bass', 'Mid', 'Treble', 'Presence', 'Gain', 'Tone', 'Mix', 'Feedback', 'Decay']) {
        if (k in b) assert.ok(b[k] >= 0 && b[k] <= 1, `${b['@model']} ${k}`);
      }
    }
  }
});

test('effects: a block that is off is in the file, switched off, also in the snapshots', () => {
  const p = make('clean', { drive: false, dly: false, rev: true });
  const list = blocks(p);
  assert.deepEqual(list.map((b) => b['@enabled']), [false, true, false, true]);
  assert.deepEqual(Object.values(p.data.tone.snapshot0.blocks.dsp0), [false, true, false, true]);
});

test('tone types: each has an amp and a cab, the extremes differ', () => {
  const amps = cats.map((c) => MODELS[c].amp.id);
  assert.equal(new Set(amps).size, cats.length);
  assert.notEqual(MODELS.clean.cab.id, MODELS.high_gain.cab.id);
  for (const c of cats) for (const m of Object.values(MODELS[c])) assert.match(m.id, /^HD2_[A-Za-z0-9]+$/);
});

test('names: the preset name fits the 16 characters of the device, the file name is safe', () => {
  assert.equal(presetName('Song'), 'Song');
  assert.equal(presetName('  Bohemian   Rhapsody (Remastered) '), 'Bohemian Rhapsod');
  assert.equal(presetName(''), 'ToneMatch');
  assert.equal(make('lead').data.meta.name, 'Song');
  assert.equal(fileName('Song'), 'ToneMatch - Song.hlx');
  assert.equal(fileName('AC/DC: "x"?'), 'ToneMatch - AC-DC- -x--.hlx');
  assert.equal(fileName(''), 'ToneMatch.hlx');
});

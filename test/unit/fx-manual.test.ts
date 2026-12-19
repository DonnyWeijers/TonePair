// FX100 by hand (#29, #61): the App Store app cannot connect to the FX100, so the player copies the knob values.
// This checks, for every song kind and guitar, that each knob value maps to an FX100 value fxPlan sends (0-10 on the
// page is 0-1 on the amp, nothing skipped). That the screen shows those knobs: fx100.spec and mobile-app.spec.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fxPlan } from '../../src/devices/amplifi/plan.ts';
import type { Tone } from '../../src/devices/amplifi/records.ts';
import { ARTISTS, CATS, GTR, type Category } from '../../src/tone/data.ts';
import { knobValues, suggest } from '../../src/tone/suggest.ts';

// a tone with every knob ToneMatch sets: a drive amp, a delay in FX3, a reverb in FX4
const f = (v: number) => ({ type: 3, f: v });
const TONE: Tone = {
  name: 'Test',
  blocks: [
    { symbol: 'Amp', flow: 'Line6Crunch', params: { DriveState: f(0.5), BassState: f(0.5), MidState: f(0.5), TrebleState: f(0.5), PresenceState: f(0.5) } },
    { symbol: 'FX3', flow: 'L6DigitalDelay', params: {} },
    { symbol: 'FX4', flow: 'MediumHall', params: {} },
    { symbol: 'GuitarProc', flow: null, params: { FX3Enable: { type: 1, i: 1 }, FX3Mix: f(0.3), FX4Enable: { type: 1, i: 1 }, FX4Mix: f(0.3) } },
  ],
};
const SHOWN: Record<string, string> = { gain: 'Drive', bass: 'Bass', mid: 'Mid', treble: 'Treble', presence: 'Presence', dly_mix: 'Delay mix', rev_mix: 'Reverb mix' };

const songs = [
  ...Object.keys(CATS).map((c) => ({ song: 'Song', artist: 'Nobody', genre: '', year: 1995, own: c as Category })),
  { song: 'Song', artist: 'Nobody', genre: 'Rock', year: 1972 },
  { song: 'Song (Unplugged)', artist: 'Nobody', genre: 'Rock', year: 2001 },
  // an artist each exception matches: the first alternative of its pattern
  ...ARTISTS.map(([pattern]) => ({ song: 'Song', artist: pattern.source.split('|')[0].replace(/\(\?[!=][^)]*\)|\\b|[\^$]/g, '').replace(/\\/g, ''), genre: 'Rock', year: 1990 })),
];

test('FX100 values: every knob value maps to what fxPlan sends, for every tone type, artist and guitar', () => {
  for (const [pattern] of ARTISTS) assert.ok(songs.some((s) => pattern.test(s.artist)), String(pattern));
  let checked = 0;
  for (const s of songs) {
    for (const [id, guitar] of Object.entries(GTR)) {
      const sug = suggest(s, undefined, 'own' in s ? s.own : undefined);
      const vals = knobValues(sug.params, guitar.offsets);
      const { plan, skip } = fxPlan(TONE, vals, { dly: true, rev: true });
      assert.deepEqual(skip, [], `${s.artist} ${id}`);
      for (const [key, label] of Object.entries(SHOWN)) {
        const sent = plan.find((p) => p.kind === 'f' && p.label === label);
        assert.ok(sent, `${label} is sent`);
        const knob = (+vals[key]).toFixed(1); // as the knob's value button writes it
        // the FX100 shows 0-10 for 0-1: what is sent, times ten, read to one decimal, is the knob's value
        assert.equal((Number(sent.v) * 10).toFixed(1), knob, `${s.artist} / ${s.song} / ${id}: ${label}`);
        checked++;
      }
    }
  }
  assert.ok(checked > 500, String(checked));
});

test('FX100 values: the delay and reverb switches are what fxPlan sends', () => {
  for (const on of [{ dly: true, rev: false }, { dly: false, rev: true }]) {
    const { plan } = fxPlan(TONE, knobValues(null, {}), on);
    assert.equal(plan.find((p) => p.param === 'FX3Enable')?.v, on.dly);
    assert.equal(plan.find((p) => p.param === 'FX4Enable')?.v, on.rev);
  }
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setLang, t } from '../../src/i18n/index.ts';
import { MAX_ERRORS, noteError, seenErrors } from '../../src/lib/errors.ts';
import { hidden, hide } from '../../src/lib/private.ts';
import { composeReport, MAX_LINES, redactor, type ReportFacts } from '../../src/report.ts';

const facts = (o: Partial<ReportFacts> = {}): ReportFacts => ({
  version: '1.2.3', app: '', system: 'Test', device: 'Kemper Profiler Stage', link: 'ready', demo: false, guitar: 'Humbuckers',
  language: 'English', what: '', send: null, errors: [], logs: [], songs: null, ...o,
});

test('report: names that a text was filled with are taken out again, each rig with its own letter', () => {
  setLang('en');
  try {
    const wrong = t('kemper.wrongRig', { active: 'Jane Lead', wanted: 'Jane' });
    const live = t('fx.log.liveTone', { name: 'Janes solo', blocks: 'Amp Line6X' });
    hide('port', 'Kemper - Jane Doe');
    hide('port', 'Jane MacBook');
    const clean = redactor(hidden(), false);
    assert.equal(clean(wrong), 'The active rig is "Rig A", not "Rig B". Nothing was sent.');
    assert.equal(clean('Jane, Jane Lead'), 'Rig B, Rig A');
    assert.equal(clean('Janet'), 'Janet'); // whole words only
    assert.equal(clean(live), 'Live tone "[name]": Amp Line6X');
    assert.equal(clean('[Kemper - Jane Doe] f8, [Jane MacBook] f8'), '[Kemper port] f8, [other port] f8');
  } finally {
    setLang('nl');
  }
});

test('report: a name in the bytes of a reply does not come through, a value does', () => {
  const clean = redactor(new Map(), false);
  const name = 'f0 00 20 33 00 00 03 00 00 01 4a 61 6e 65 00 f7';
  assert.equal(clean(name), 'f0 00 20 33 00 00 03 00 00 01 … (16 bytes)');
  assert.equal(clean('f0 00 20 33 00 00 01 00 0a 04 40 00 f7'), 'f0 00 20 33 00 00 01 00 0a 04 40 00 f7');
  assert.equal(clean('b0 63 0a'), 'b0 63 0a');
  assert.equal(clean('f0 7e 00 06 02 01 02 03 f7'), 'f0 7e 00 06 … (9 bytes)'); // another maker: may be a serial number
});

test('report: addresses lose their path and question, songs show only when asked', () => {
  const known = new Map([['Purple Haze', 'song' as const]]);
  const text = 'Failed: https://itunes.apple.com/search?term=Purple%20Haze and file:///Users/jane/x.html, "Purple Haze"';
  setLang('en');
  try {
    assert.equal(redactor(known, false)(text), 'Failed: https://itunes.apple.com/… and file:… "[song]"');
    assert.match(redactor(known, true)(text), /"Purple Haze"$/);
    assert.doesNotMatch(composeReport(facts(), known), /Songs looked up/);
    assert.match(composeReport(facts({ songs: ['Jimi Hendrix – Purple Haze'] }), known), /Songs looked up\n {2}Jimi Hendrix – Purple Haze\n/);
  } finally {
    setLang('nl');
  }
});

test('report: the last send, the errors and the end of a long log', () => {
  setLang('en');
  try {
    const text = composeReport(facts({
      what: 'It stopped\nhalfway', send: { at: 0, device: 'Stage', ok: 25, total: 27, open: ['Delay mix', 'Reverb time'] },
      errors: [{ at: 0, text: 'No answer', n: 3 }], logs: [{ title: 'MIDI monitor', lines: Array.from({ length: 200 }, (_, i) => 'line ' + i) }, { title: 'Empty', lines: [] }],
    }), new Map());
    assert.match(text, /^TonePair 1\.2\.3 · website · Test\nDevice: Kemper Profiler Stage · connection: ready\nGuitar: Humbuckers · Language: English\nLast send at [\d:]+ \(Stage\): 25 of 27 confirmed\n {2}not confirmed: Delay mix, Reverb time\n/);
    assert.match(text, /What happened\n {2}It stopped\n {2}halfway\n/);
    assert.match(text, /Errors \(1, at most the last 50\)\n {2}[\d:]+ {2}No answer \(3×\)\n/);
    assert.match(text, new RegExp(`the last ${MAX_LINES} of 200 lines\\)\\n  line ${200 - MAX_LINES}\\n`));
    assert.doesNotMatch(text, /Empty/);
  } finally {
    setLang('nl');
  }
});

test('report: overlapping, short and numeric names, and an input named after its owner', () => {
  hide('name', 'Jane L');
  t('audio.listening', { label: "Joe's AirPods" });
  const clean = redactor(new Map([...hidden(), ['Jane', 'name'], ['40', 'song'], ['.', 'name'], ['be', 'song']]), false);
  assert.equal(clean('Jane Lead, Jane Loud'), 'Rig A, [naam] Loud');
  assert.equal(clean('Jane Jane'), '[naam] [naam]');
  assert.equal(clean("\"Joe's AirPods\""), '"[naam]"');
  assert.equal(clean('14:40:11  f0 00 20 33 00 00 01 00 0a 04 40 be f7, 40 van 40, v1.2.3, "40"'), '14:40:11  f0 00 20 33 00 00 01 00 0a 04 40 be f7, 40 van 40, v1.2.3, "[nummer]"');
});

test('report: names that look like bytes or numbers', () => {
  const clean = redactor(new Map([
    ['12 12 26 Jane', 'rig'], ['Gig 22 12 26', 'name'], ['12 12 26 44', 'rig'], ['1959', 'rig'], ['311', 'song'], ['40', 'song'], ['Ed', 'name'], ['!!!', 'song'],
  ]), false);
  assert.equal(clean('rig "12 12 26 Jane", Gig 22 12 26, "12 12 26 44"'), 'rig "Rig A", [naam], "Rig B"');
  assert.equal(clean('"1959 " en 311 met !!!, "40", 40 van 40, Ed'), '"Rig C" en [nummer] met [nummer], "[nummer]", 40 van 40, [naam]');
  assert.equal(clean('[Kemper] f0 00 20'), '[Kemper] f0 00 20');
  assert.equal(clean('b0 40 ed 01'), 'b0 40 ed 01');
  // a label is not a name again
  const one = redactor(new Map([['Marshall', 'rig'], ['A', 'rig'], ['Rig', 'rig']]), false);
  assert.equal(one('Marshall, A, Rig, Marshall'), 'Rig A, Rig C, Rig B, Rig A');
});

test('errors: the last 50, a repeated one counted', () => {
  for (let i = 0; i < 60; i++) noteError('error ' + i);
  noteError('error 59');
  assert.equal(seenErrors().length, MAX_ERRORS);
  assert.equal(seenErrors()[0].text, 'error 10');
  assert.equal(seenErrors().at(-1)?.n, 2);
});

test('report: its code makes no request, and the contact address stays in SUPPORT.md', () => {
  for (const f of ['src/report.ts', 'src/ui/report.ts', 'src/lib/errors.ts', 'src/lib/private.ts']) {
    assert.doesNotMatch(readFileSync(f, 'utf8'), /\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|mailto|@gmail)\b/, f);
  }
});

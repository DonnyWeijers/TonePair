import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LibraryTone } from '../../src/tone/library.ts';
import { cardSong, cleanSetlists, moved, newSetlist, songOfTone, toneOf, type Setlist } from '../../src/tone/setlist.ts';
import { applyImport, applySetlists, exportTones, planImport, type ImportPlan } from '../../src/tone/tone-file.ts';
import { autoOff, type AutoCheck, type Sent } from '../../src/ui/action.ts';

const tone = (o: Partial<LibraryTone> = {}): LibraryTone => ({
  id: 't1', name: '', scope: 'song', artist: 'Dire Straits', song: 'Sultans of Swing', guitar: 'hb', device: 'kemper',
  category: 'clean', params: { gain: 1.6 }, at: 0, ...o,
});
const plan = (text: string, tones: LibraryTone[] = [], sets: Setlist[] = []): ImportPlan => {
  const p = planImport(text, tones, [], sets);
  assert.ok(typeof p === 'object', String(p));
  return p;
};

test('moved: the order after each move, and no move past the ends', () => {
  const list = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moved(list, 0, 1), ['b', 'a', 'c', 'd']);
  assert.deepEqual(moved(list, 0, 3), ['b', 'c', 'd', 'a']);
  assert.deepEqual(moved(list, 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moved(list, 2, 1), ['a', 'c', 'b', 'd']);
  for (const [from, to] of [[1, 1], [0, -1], [3, 4], [9, 0]]) assert.equal(moved(list, from, to), list);
  assert.deepEqual(list, ['a', 'b', 'c', 'd']);
});

test('a song plays with its own tone, and with the suggestion once that tone is deleted', () => {
  const mine = tone();
  const copy = tone({ id: 't2', name: 'Loud' });
  const song = songOfTone(copy);
  assert.equal(toneOf(song, [mine, copy], 'sc', 'fx100'), copy); // the one that was chosen, whatever is selected now
  assert.equal(toneOf(song, [mine], 'hb', 'kemper'), mine); // deleted: what the song gets everywhere else
  assert.equal(toneOf(song, [], 'hb', 'kemper'), undefined);
  const there = tone({ id: 't3', device: 'fx100' });
  assert.equal(toneOf(songOfTone(mine), [mine, there], 'sc', 'fx100'), there); // the same song and guitar on this device
  assert.equal(toneOf(songOfTone(tone({ scope: 'artist', song: '' })), [], 'hb', 'kemper'), undefined);
  assert.equal(cardSong({ artist: 'AC/DC', song: '' }).typed, true);
  assert.equal(cardSong({ artist: 'AC/DC', song: 'T.N.T.' }).typed, undefined);
});

test('stored setlists: what is not valid is dropped', () => {
  const good = { id: 's1', name: 'Friday', songs: [{ artist: 'AC/DC', song: 'T.N.T.', year: 1975, tone: 't1' }] };
  assert.deepEqual(cleanSetlists([good, null, 3, { ...good }, { ...good, id: 's2', name: ' ' }, { ...good, id: 's3', songs: 'x' }, { id: 's4', name: 'B', songs: [null, { song: 'x' }, { artist: 'A', song: 'B', tone: 4 }] }]),
    [good, { id: 's4', name: 'B', songs: [{ artist: 'A', song: 'B' }] }]);
  assert.deepEqual(cleanSetlists('x'), []);
});

test('a setlist survives export and import with its tones', () => {
  const tones = [tone(), tone({ id: 't2', artist: 'AC/DC', song: 'T.N.T.', category: 'crunch' })];
  const set = newSetlist('Friday', [songOfTone(tones[1]), { artist: 'Oasis', song: 'Wonderwall', genre: 'Britpop', year: 1995 }, songOfTone(tones[0]), { artist: 'AC/DC', song: 'Thunderstruck', tone: 'gone' }]);
  const text = exportTones(tones, [], [set]);
  const p = plan(text);
  const got = applyImport(p, [], 'mine', () => '');
  const [back] = applySetlists(p, [], 'mine', (n) => n);
  assert.equal(back.name, 'Friday');
  assert.deepEqual(back.songs.map((s) => [s.artist, s.song, s.genre, s.year, got.find((x) => x.id === s.tone)?.category]), [
    ['AC/DC', 'T.N.T.', undefined, undefined, 'crunch'], ['Oasis', 'Wonderwall', 'Britpop', 1995, undefined],
    ['Dire Straits', 'Sultans of Swing', undefined, undefined, 'clean'], ['AC/DC', 'Thunderstruck', undefined, undefined, undefined],
  ]);
  // the same file again: nothing to do, here and where it came from
  assert.deepEqual([plan(text, got, [back]).sets.length, plan(text, got, [back]).sameSets], [0, 1]);
  assert.deepEqual([plan(text, tones, [set]).sets.length, plan(text, tones, [set]).sameSets], [0, 1]);
});

test('an imported setlist refers to the tone the player chose to keep, and does not replace one with its name', () => {
  const here = [tone({ id: 'mine' })];
  const p = plan(exportTones([tone({ params: { gain: 8 } })], [], [newSetlist('Friday', [songOfTone(tone())])]), here, [newSetlist('friday')]);
  for (const [keep, gain] of [['mine', 1.6], ['file', 8], ['both', 8]] as const) {
    const tones = applyImport(p, here, keep, () => 'Copy');
    const sets = applySetlists(p, [newSetlist('friday')], keep, (n) => n + ' (copy)');
    assert.deepEqual(sets.map((x) => x.name), ['friday', 'Friday (copy)']);
    assert.equal(tones.find((x) => x.id === sets[1].songs[0].tone)?.params.gain, gain, keep);
  }
});

test('"Send as I go": every reason that turns it off, and what leaves it on', () => {
  const ok: AutoCheck = { playing: true, link: 'ready', armed: 'kemper|0:3', target: 'kemper|0:3', sent: { kind: 'idle' } };
  const verified: Sent = { kind: 'verified', ok: 40, skipped: 0 };
  assert.equal(autoOff(ok), null);
  assert.equal(autoOff({ ...ok, sent: { kind: 'sending' } }), null);
  assert.equal(autoOff({ ...ok, sent: verified, ended: true }), null);
  assert.equal(autoOff({ ...ok, playing: false }), 'end');
  for (const link of ['none', 'off'] as const) assert.equal(autoOff({ ...ok, link }), 'link');
  assert.equal(autoOff({ ...ok, link: 'target' }), 'target');
  assert.equal(autoOff({ ...ok, target: 'kemper|0:4' }), 'target');
  const partly: Sent = { kind: 'unconfirmed', ok: 39, total: 40, skipped: 0, kept: false };
  assert.equal(autoOff({ ...ok, sent: partly, ended: true }), 'unconfirmed');
  assert.equal(autoOff({ ...ok, sent: partly }), null); // an earlier send
  for (const written of [0, 12]) {
    assert.equal(autoOff({ ...ok, sent: { kind: 'stopped', written, total: 40 }, ended: true }), 'stopped');
    assert.equal(autoOff({ ...ok, sent: { kind: 'stopped', written, total: 40 } }), null);
  }
  assert.equal(autoOff({ ...ok, ended: true }), 'stopped'); // refused before it started
});

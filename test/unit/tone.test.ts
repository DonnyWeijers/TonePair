import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asTrack, normUrl } from '../../src/search.ts';
import { GTR } from '../../src/tone/data.ts';
import { addGuitar, cleanGuitars, guitarList, guitarOf, LEGACY, migrate, withoutGuitar } from '../../src/tone/guitars.ts';
import { cleanSaved, knobValues, suggest } from '../../src/tone/suggest.ts';

const song = (artist: string, genre: string) => ({ song: 'x', artist, genre });

test('tone type: artist exceptions first, then the first matching genre rule, else crunch', () => {
  assert.deepEqual([suggest(song('Dire Straits', 'Rock')).category, suggest(song('Dire Straits', 'Rock')).params.gain], ['clean', 2]);
  assert.equal(suggest(song('X', 'thrash metal, rock')).category, 'high_gain');
  assert.equal(suggest(song('X', 'indie rock')).category, 'crunch');
  assert.equal(suggest(song('X', 'blues')).category, 'edge');
  assert.equal(suggest(song('X', '')).category, 'crunch');
  assert.equal(suggest(song('X', 'pop'), { category: 'lead', params: { gain: 9 } }).saved, true);
});

test('knob values: guitar offsets, defaults, clamped to 0-10', () => {
  const v = knobValues({ gain: 9.8, bass: 0.2 }, GTR.sc_hot.offsets);
  assert.equal(v.gain, 10);
  assert.equal(v.bass, 0.5);
  assert.equal(v.gate, 3); // default 2 + 1
  assert.equal(Object.keys(v).length, 34);
});

test('Spotify links', () => {
  const id = '4u7EnebtmKWzUH433cf5Qv';
  for (const u of [`https://open.spotify.com/track/${id}?si=1`, `https://open.spotify.com/intl-nl/track/${id}`, `spotify:track:${id}`, `https://open.spotify.com/embed/track/${id}`]) {
    assert.equal(normUrl(u), 'https://open.spotify.com/track/' + id, u);
  }
  assert.equal(normUrl('https://spotify.link/abc'), 'https://spotify.link/abc');
  assert.equal(normUrl('https://open.spotify.com/album/' + id), '');
});

test('search results: only checked fields are kept', () => {
  assert.equal(asTrack(null), null);
  assert.equal(asTrack({ trackName: 'x' }), null);
  assert.equal(asTrack({ trackName: 5, artistName: 'a' }), null);
  assert.deepEqual(
    asTrack({
      trackName: 'Song', artistName: 'Artist', primaryGenreName: 7, extra: 1,
      artworkUrl100: 'https://evil.example/a.jpg', trackViewUrl: 'javascript:alert(1)',
    }),
    { trackName: 'Song', artistName: 'Artist', primaryGenreName: '' },
  );
  assert.deepEqual(
    asTrack({
      trackName: 'Song', artistName: 'Artist', primaryGenreName: 'Rock',
      artworkUrl100: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg', trackViewUrl: 'https://music.apple.com/nl/album/x/1?i=2',
    }),
    {
      trackName: 'Song', artistName: 'Artist', primaryGenreName: 'Rock',
      artworkUrl100: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg', trackViewUrl: 'https://music.apple.com/nl/album/x/1?i=2',
    },
  );
});

test('remembered tones from storage: only valid values survive', () => {
  assert.equal(cleanSaved(null), undefined);
  assert.equal(cleanSaved('x'), undefined);
  assert.equal(cleanSaved({ category: 'lead' }), undefined);
  assert.deepEqual(
    cleanSaved({ category: 'nope', params: { gain: 'loud', bass: 12, mid: -3, treble: 4.5, rev_mix: NaN, unknown: 5, presence: Infinity } }),
    { category: 'crunch', params: { bass: 10, mid: 0, treble: 4.5 } },
  );
  assert.deepEqual(cleanSaved({ category: 'lead', params: { gain: 7 } }), { category: 'lead', params: { gain: 7 } });
  // a value that is not a number never reaches a knob
  const v = knobValues({ gain: NaN, bass: 'x' as unknown as number }, { gain: NaN });
  assert.ok(Object.values(v).every((x) => Number.isFinite(x) && x >= 0 && x <= 10));
});

test('guitars: pickup types without brand names, each with advice for every tone type', () => {
  const brands = /gibson|fender|squier|les paul|strat|tele|epiphone|ibanez|prs|gretsch|rickenbacker|emg|seymour/i;
  for (const [id, g] of Object.entries(GTR)) {
    assert.doesNotMatch(g.name + g.note + Object.values(g.pick).join(' '), brands, id);
    assert.deepEqual(Object.keys(g.pick).sort(), ['clean', 'crunch', 'edge', 'high_gain', 'lead', 'rhythm_drive'], id);
    assert.ok(Object.values(g.offsets).every((v) => Number.isFinite(v) && Math.abs(v) <= 1.5), id);
  }
  // lower output asks for more gain, higher output for less
  const gain = (id: string) => GTR[id].offsets.gain ?? 0;
  assert.ok(gain('active') < gain('hb_hot') && gain('hb_hot') < gain('hb') && gain('hb') < gain('p90'));
  assert.ok(gain('p90') < gain('sc_bright') && gain('sc_bright') < gain('sc_hot') && gain('sc_hot') < gain('sc'));
});

test('guitars: the three of earlier versions continue as the user\'s own, with the same offsets and id', () => {
  assert.deepEqual(migrate([], 'hb', []), []);
  assert.deepEqual(migrate([], 'tele', ['dire straits|lp', 'u2|hb']).map((g) => [g.id, g.base]), [['lp', 'hb'], ['tele', 'sc_bright']]);
  const own = migrate([], 'st', []);
  assert.deepEqual(migrate(own, 'st', ['x|st']), own); // once
  assert.deepEqual(guitarOf('st', own).offsets, GTR.sc_hot.offsets);
  assert.equal(guitarOf('st', own).name, LEGACY.st.name);
  // earlier values, unchanged
  assert.deepEqual(GTR.hb.offsets, { gain: -0.6, bass: -0.3, treble: 0.3, presence: 0.3, clean_sens: -0.5, dist_sens: -0.5 });
  assert.equal(GTR.sc_bright.offsets.treble, -0.4);
});

test('guitars: own guitars are validated, trimmed by output, added and removed with their tones', () => {
  assert.deepEqual(
    cleanGuitars([{ id: 'g1', name: '  Mine ', base: 'p90', trim: 1 }, { id: 'hb', name: 'x', base: 'hb' }, { id: 'g1', base: 'hb' }, { id: 'g2', base: 'nope' }, { id: 'G 3', base: 'hb' }, null, 'x', { id: 'g4', base: 'sc', trim: 5, name: 7 }]),
    [{ id: 'g1', name: 'Mine', base: 'p90', trim: 1 }, { id: 'g4', name: 'Single coils (vintage)', base: 'sc', trim: 0 }],
  );
  assert.deepEqual(cleanGuitars('x'), []);
  const own = addGuitar(addGuitar([], 'sc'), 'hb');
  assert.deepEqual(own.map((g) => [g.id, g.base]), [['g1', 'sc'], ['g2', 'hb']]);
  assert.deepEqual(guitarList(own).slice(0, 3).map(([id]) => id), ['g1', 'g2', 'hb']);
  own[1].trim = 1;
  assert.equal(guitarOf('g2', own).offsets.gain, -1.1);
  assert.equal(guitarOf('g2', own).offsets.clean_sens, -1);
  assert.equal(GTR.hb.offsets.gain, -0.6); // the pickup type itself is untouched
  assert.equal(guitarOf('gone', own), GTR.hb);
  assert.deepEqual(withoutGuitar({ 'a|g1': 1, 'a|g2': 2, 'b|g1': 3 }, 'g1'), { 'a|g2': 2 });
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asTrack, normUrl } from '../../src/search.ts';
import { GTR } from '../../src/tone/data.ts';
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
  const v = knobValues({ gain: 9.8, bass: 0.2 }, GTR.st.offsets);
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

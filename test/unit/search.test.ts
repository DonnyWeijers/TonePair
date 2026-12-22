import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asTrack, fuzzyQuery, normUrl } from '../../src/search.ts';

const base = { trackName: 'Song', artistName: 'Artist' };

test('asTrack: needs a track and an artist name, as strings', () => {
  for (const bad of [null, undefined, 'text', 5, [], {}, { trackName: 'x' }, { artistName: 'a' }, { trackName: '', artistName: 'a' }, { trackName: 'x', artistName: '' }, { trackName: 5, artistName: 'a' }, { trackName: 'x', artistName: {} }]) {
    assert.equal(asTrack(bad), null, JSON.stringify(bad));
  }
  assert.deepEqual(asTrack(base), { ...base, primaryGenreName: '' });
});

test('asTrack: non-string fields become empty and unknown fields are dropped', () => {
  assert.deepEqual(asTrack({ ...base, primaryGenreName: 7, artworkUrl100: 1, trackViewUrl: {}, extra: 'x' }), { ...base, primaryGenreName: '' });
});

test('asTrack: artwork only from https isN.mzstatic.com', () => {
  const art = (u: string) => asTrack({ ...base, artworkUrl100: u })?.artworkUrl100;
  assert.equal(art('https://is1.mzstatic.com/a.jpg'), 'https://is1.mzstatic.com/a.jpg');
  assert.equal(art('https://is5-ssl.mzstatic.com/a.jpg'), 'https://is5-ssl.mzstatic.com/a.jpg');
  for (const u of ['http://is1.mzstatic.com/a.jpg', 'https://mzstatic.com/a.jpg', 'https://isx.mzstatic.com/a.jpg', 'https://is1.mzstatic.com.evil.example/a.jpg', 'https://evil.example/is1.mzstatic.com/', 'data:image/png;base64,AA']) {
    assert.equal(art(u), undefined, u);
  }
});

test('asTrack: store link only from https music.apple.com or itunes.apple.com', () => {
  const page = (u: string) => asTrack({ ...base, trackViewUrl: u })?.trackViewUrl;
  for (const u of ['https://music.apple.com/nl/album/x/1?i=2', 'https://itunes.apple.com/nl/album/x/1']) assert.equal(page(u), u);
  for (const u of ['http://music.apple.com/x', 'https://apple.com/x', 'https://music.apple.com.evil.example/x', 'https://evil.example/music.apple.com/', 'javascript:alert(1)']) {
    assert.equal(page(u), undefined, u);
  }
});

test('asTrack: year from a number or from releaseDate', () => {
  assert.equal(asTrack({ ...base, year: 1994 })?.year, 1994);
  assert.equal(asTrack({ ...base, releaseDate: '1991-09-24T07:00:00Z' })?.year, 1991);
  assert.equal(asTrack({ ...base, year: 1994, releaseDate: '1991-09-24T07:00:00Z' })?.year, 1994);
  assert.equal(asTrack({ ...base, releaseDate: 1991 })?.year, undefined);
  assert.equal(asTrack({ ...base, releaseDate: 'unknown' })?.year, undefined);
  assert.equal('year' in asTrack(base)!, false);
});

test('asTrack: years outside 1901 to 2199 are dropped', () => {
  const year = (y: number | string) => asTrack({ ...base, ...(typeof y === 'number' ? { year: y } : { releaseDate: y }) })?.year;
  assert.equal(year(1901), 1901);
  assert.equal(year(2199), 2199);
  assert.equal(year('1901-01-01'), 1901);
  assert.equal(year('2199-12-31'), 2199);
  for (const y of [1900, 2200, 0, -5, NaN, Infinity]) assert.equal(year(y), undefined, String(y));
  assert.equal(year('1900-01-01'), undefined);
  assert.equal(year('2200-01-01'), undefined);
  assert.equal(year('0000-01-01'), undefined);
});

test('normUrl: every track link form becomes the plain track link', () => {
  const id = '4u7EnebtmKWzUH433cf5Qv';
  const want = 'https://open.spotify.com/track/' + id;
  for (const u of [
    `https://open.spotify.com/track/${id}`,
    `https://open.spotify.com/track/${id}?si=abc`,
    `open.spotify.com/track/${id}`,
    `https://open.spotify.com/intl-nl/track/${id}`,
    `https://open.spotify.com/embed/track/${id}`,
    `https://open.spotify.com/intl-nl/embed/track/${id}`,
    `spotify:track:${id}`,
    `  spotify:track:${id}\n`,
  ]) {
    assert.equal(normUrl(u), want, u);
  }
});

test('normUrl: a spotify.link short link is returned trimmed', () => {
  assert.equal(normUrl('  https://spotify.link/abc123 \n'), 'https://spotify.link/abc123');
});

test('normUrl: other links and plain text give an empty string', () => {
  const id = '4u7EnebtmKWzUH433cf5Qv';
  for (const u of [
    `https://open.spotify.com/album/${id}`,
    `https://open.spotify.com/artist/${id}`,
    `spotify:album:${id}`,
    'https://open.spotify.com/track/short',
    'https://example.com/track/' + id,
    'hello world',
    '',
    '   ',
  ]) {
    assert.equal(normUrl(u), '', u);
  }
});

test('fuzzyQuery: longer words loosely, in title or artist, and nothing typed becomes query syntax', () => {
  assert.equal(fuzzyQuery('Sultans of Swingg!'), '(recording:sultans~ OR artist:sultans~) AND (recording:of OR artist:of) AND (recording:swingg~ OR artist:swingg~)');
  assert.equal(fuzzyQuery('AC/DC "OR" *:*'), '(recording:ac OR artist:ac) AND (recording:dc OR artist:dc) AND (recording:or OR artist:or)');
  assert.equal(fuzzyQuery('Beyoncé'), '(recording:beyoncé~ OR artist:beyoncé~)');
  assert.equal(fuzzyQuery(' -- '), '');
});

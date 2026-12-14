// The tone suggestion against reference songs with the genre data the app would see (test/fixtures).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ARTISTS } from '../../src/tone/data.ts';
import { classify, suggest } from '../../src/tone/suggest.ts';

interface Ref { artist: string; song: string; genre: string; year: number | null; tags: string; expected: string }
const songs = (JSON.parse(readFileSync(new URL('../fixtures/reference-songs.json', import.meta.url), 'utf8')) as { songs: Ref[] }).songs;
const genreOf = (r: Ref): string => [r.genre, r.tags].filter(Boolean).join(', ');

test('reference songs: at least 80 % get the expected tone type', () => {
  assert.ok(songs.length >= 50);
  const wrong = songs.filter((r) => suggest({ song: r.song, artist: r.artist, genre: genreOf(r), year: r.year ?? undefined }).category !== r.expected);
  const share = 1 - wrong.length / songs.length;
  assert.ok(share >= 0.8, `${Math.round(share * 100)} % agree; wrong: ${wrong.map((r) => r.artist).join(', ')}`);
});

test('reference songs: genre names alone, without any artist exception, get at least 70 %', () => {
  // Some artist exceptions were written with these songs in view, so this is the figure that says something about
  // songs by artists outside the table.
  const wrong = songs.filter((r) => (classify(genreOf(r)).category ?? 'crunch') !== r.expected);
  const share = 1 - wrong.length / songs.length;
  assert.ok(share >= 0.7, `${Math.round(share * 100)} % agree; wrong: ${wrong.map((r) => r.artist).join(', ')}`);
});

test('reference songs: every artist exception is used by the list or was there before it', () => {
  const used = ARTISTS.filter(([pattern]) => songs.some((r) => pattern.test(r.artist.toLowerCase())));
  assert.equal(used.length, ARTISTS.length);
});

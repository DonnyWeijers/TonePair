import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setLang } from '../../src/i18n/index.ts';
import { asTrack, normUrl } from '../../src/search.ts';
import { EXAMPLES, GTR } from '../../src/tone/data.ts';
import { addGuitar, cleanGuitars, guitarList, guitarOf, LEGACY, migrate, withoutGuitar } from '../../src/tone/guitars.ts';
import { classify, cleanSaved, genreList, knobValues, pickupNote, recordingGear, songKey, suggest } from '../../src/tone/suggest.ts';

const song = (artist: string, genre: string) => ({ song: 'x', artist, genre });

test('tone type: artist exceptions first, then the genre names, else crunch', () => {
  assert.deepEqual([suggest(song('Dire Straits', 'Rock')).category, suggest(song('Dire Straits', 'Rock')).params.gain], ['clean', 2]);
  assert.equal(suggest(song('X', 'thrash metal, rock')).category, 'high_gain');
  assert.equal(suggest(song('X', 'indie rock')).category, 'crunch');
  assert.equal(suggest(song('X', 'blues')).category, 'edge');
  assert.equal(suggest(song('X', '')).category, 'crunch');
  assert.equal(suggest(song('X', 'pop'), { category: 'lead', params: { gain: 9 } }).saved, true);
});

test('tone type: only a guess when no rule or genre pointed to it', () => {
  assert.equal(suggest(song('X', 'pop')).fallback, undefined);
  assert.equal(suggest(song('Dire Straits', '')).fallback, undefined);
  assert.equal(suggest(song('X', 'Unknown genre')).fallback, true);
  assert.equal(suggest(song('X', '')).fallback, true);
});

test('examples: a short list that gives different tone types', () => {
  assert.ok(EXAMPLES.length >= 4 && EXAMPLES.length <= 8);
  const types = EXAMPLES.map((e) => suggest(e).category);
  assert.ok(new Set(types).size >= 4, types.join());
  assert.ok(EXAMPLES.every((e) => !suggest(e).fallback));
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
  // effect types: only blocks with a choice, and only types offered there (0 = leave the Stage's type)
  assert.deepEqual(
    cleanSaved({ category: 'lead', params: { gain: 7 }, types: { drive: 36, cmp: 33, mod: 0, dly: 33, toString: 1 } }),
    { category: 'lead', params: { gain: 7 }, types: { drive: 36, mod: 0 } },
  );
  // a value that is not a number never reaches a knob
  const v = knobValues({ gain: NaN, bass: 'x' as unknown as number }, { gain: NaN });
  assert.ok(Object.values(v).every((x) => Number.isFinite(x) && x >= 0 && x <= 10));
});

test('guitars: pickup types without brand names, each with advice for every tone type', () => {
  const brands = /gibson|fender|squier|les paul|strat|tele|epiphone|ibanez|prs|gretsch|rickenbacker|emg|seymour/i;
  for (const lang of ['nl', 'en'] as const) {
    setLang(lang);
    for (const [id, g] of Object.entries(GTR)) assert.doesNotMatch(g.name + g.note + Object.values(g.pick).join(' '), brands, lang + ' ' + id);
  }
  setLang('nl');
  for (const [id, g] of Object.entries(GTR)) {
    assert.deepEqual(Object.keys(g.pick).sort(), ['clean', 'crunch', 'edge', 'high_gain', 'lead', 'rhythm_drive'], id);
    assert.ok(Object.values(g.offsets).every((v) => Number.isFinite(v) && Math.abs(v) <= 1.5), id);
  }
  // lower output asks for more gain, higher output for less
  const gain = (id: string) => GTR[id].offsets.gain ?? 0;
  assert.ok(gain('active') < gain('hb_hot') && gain('hb_hot') < gain('hb') && gain('hb') < gain('p90'));
  assert.ok(gain('p90') < gain('sc_bright') && gain('sc_bright') < gain('sc_hot') && gain('sc_hot') < gain('sc'));
});

test('guitars: the list stored by earlier versions loads as it was, and broken entries are left out', () => {
  // as version 13 stored it: id, name, pickup type and output, the user's own names untouched
  const stored = [{ id: 'g1', name: 'Goudtop', base: 'hb', trim: 1 }, { id: 'tele', name: 'Mijn tele', base: 'sc_bright', trim: 0 }];
  assert.deepEqual(cleanGuitars(JSON.parse(JSON.stringify(stored))), stored);
  assert.deepEqual(cleanGuitars([{ id: 'g2', base: 'nope' }, { id: 'hb', base: 'hb' }, { id: 'G!', base: 'hb' }, null, 'x']), []);
  assert.deepEqual(cleanGuitars({}), []);
  assert.deepEqual(guitarList(stored).slice(0, 2), [['g1', 'Goudtop'], ['tele', 'Mijn tele']]); // own guitars first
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

test('genre names: whole words and weights, not accidental substrings or the order of a list', () => {
  const cat = (g: string) => classify(g).category;
  assert.equal(cat('Pop Punk'), 'crunch'); // not "pop"
  assert.equal(cat('rockabilly'), 'edge'); // not "rock"
  assert.equal(cat('Soft Rock'), 'edge');
  assert.equal(cat('nu metal'), 'high_gain');
  assert.equal(cat('chip tune, hippie'), null); // "hip" is not a genre
  assert.equal(cat('Hip-Hop/Rap'), 'clean');
  assert.equal(cat('R&B/Soul'), 'edge');
  assert.equal(cat('Singer/Songwriter'), 'edge');
  assert.equal(cat('World'), 'clean');
  assert.equal(cat('World, death metal'), 'high_gain'); // a weak name does not decide
  assert.equal(cat('Soundtrack, hard rock, rock'), 'rhythm_drive');
  assert.equal(cat('rock, rock, rock, hard rock'), 'rhythm_drive'); // a repeated name counts once
  assert.equal(cat('metal, grunge'), 'rhythm_drive'); // the heavier weight, whatever the order
  assert.equal(cat('grunge, metal'), 'rhythm_drive');
  assert.deepEqual(classify('Rock, indie rock, britpop').basis, ['rock', 'indie rock', 'britpop']);
  assert.equal(classify('Rock, indie rock, britpop').confidence, 'redelijk');
  assert.equal(classify('punk, blues').confidence, 'laag'); // two tone types close together
  assert.deepEqual(classify(''), { category: null, basis: [], confidence: 'laag' });
});

test('suggestion: says what it is based on; title, year and own choice count', () => {
  const s = suggest({ song: 'x', artist: 'X', genre: 'Rock, indie rock' });
  assert.equal(s.description, 'Voorstel op basis van genre: rock, indie rock. Zekerheid: redelijk. Dit is een startpunt, pas het aan op je gehoor.');
  const none = suggest({ song: 'x', artist: 'X', genre: '' });
  assert.deepEqual([none.category, none.confidence], ['crunch', 'laag']);
  assert.match(none.description, /^Geen bruikbaar genre gevonden \(onbekend\)/);
  assert.equal(suggest({ song: 'x', artist: 'Metallica', genre: 'Metal' }).confidence, 'hoog');
  // an unplugged recording of a loud band
  const unplugged = suggest({ song: 'About a Girl (MTV Unplugged)', artist: 'Nirvana', genre: 'Rock, grunge' });
  assert.deepEqual([unplugged.category, unplugged.params.gain], ['clean', 2.5]);
  assert.equal(suggest({ song: 'Layla (Acoustic)', artist: 'X', genre: 'hard rock' }).category, 'clean');
  assert.equal(suggest({ song: 'Acoustical Engineering', artist: 'X', genre: 'hard rock' }).category, 'rhythm_drive');
  // before 1980: a little less gain, more mids; not for clean and not on top of an artist exception
  const old = suggest({ song: 'x', artist: 'X', genre: 'hard rock', year: 1972 });
  const now = suggest({ song: 'x', artist: 'X', genre: 'hard rock', year: 2005 });
  assert.deepEqual([old.params.gain, old.params.mid], [now.params.gain - 0.5, now.params.mid + 0.5]);
  assert.match(old.description, /Opname van voor 1980/);
  assert.equal(suggest({ song: 'x', artist: 'X', genre: 'jazz', year: 1960 }).params.gain, 2.5);
  assert.equal(suggest({ song: 'x', artist: 'AC/DC', genre: 'hard rock', year: 1976 }).params.gain, 6);
  // a remembered tone wins over the tone type sent for this song before, and that one over the rules
  const both = suggest({ song: 'x', artist: 'AC/DC', genre: 'hard rock' }, { category: 'lead', params: { gain: 9 } }, 'clean');
  assert.deepEqual([both.category, both.params.gain, both.saved], ['lead', 9, true]);
  const own = suggest({ song: 'x', artist: 'AC/DC', genre: 'hard rock' }, undefined, 'clean');
  assert.deepEqual([own.category, own.params.gain, own.saved, own.confidence], ['clean', 2.5, undefined, 'hoog']);
  assert.equal(suggest({ song: 'x', artist: 'AC/DC', genre: '' }, undefined, 'crunch').params.gain, 6); // the artist's values when it is their type
  assert.equal(suggest({ song: 'x', artist: 'X', genre: 'jazz' }, undefined, 'nonsense').category, 'clean');
  assert.equal(genreList('Rock', 'rock, classic rock, ROCK'), 'Rock, classic rock');
  assert.equal(genreList('', ''), '');
  assert.equal(songKey({ song: 'Back In Black', artist: 'AC/DC', genre: '' }), 'ac/dc|back in black');
});

test('known songs: an entry beats the artist and genre rules and loses to the user\'s own choice and remembered tone', () => {
  const haze = { song: 'Purple Haze', artist: 'Jimi Hendrix', genre: 'Rock' };
  assert.equal(suggest({ song: 'Foxy Lady', artist: 'Jimi Hendrix', genre: 'Rock' }).category, 'edge'); // only the artist rule
  const s = suggest(haze);
  assert.deepEqual([s.category, s.confidence, s.params.gain], ['crunch', 'hoog', 6.5]);
  assert.match(s.description, /^Bekend nummer: .+ Zekerheid: hoog\.$/);
  assert.deepEqual(s.gear?.pedals, ['Fuzz Face', 'Octavia']);
  assert.equal(suggest({ song: 'This Charming Man', artist: 'The Smiths', genre: 'Metal' }).category, 'clean'); // not the genre
  assert.equal(suggest(haze, undefined, 'lead').category, 'lead');
  assert.equal(suggest(haze, undefined, 'lead').gear, undefined);
  const saved = suggest(haze, { category: 'edge', params: { gain: 4 } });
  assert.deepEqual([saved.category, saved.saved, saved.gear], ['edge', true, undefined]);
});

test('known songs: title variants match, other songs and other artists do not', () => {
  const by = (song: string, artist = 'Jimi Hendrix') => suggest({ song, artist, genre: 'Rock' }).category;
  for (const title of ['Purple Haze', 'purple haze', 'Purple Haze (Remastered 2010)', 'Purple Haze - Live at Winterland', 'Purple Haze - 2010 Remaster', 'Purple Haze (Radio Edit)', 'Purple Haze [feat. Someone]', 'Purple Haze feat. Someone']) {
    assert.equal(by(title), 'crunch', title);
  }
  assert.equal(by('Purple Haze (Acoustic)'), 'clean'); // not the recording: the acoustic check
  assert.equal(by('Purple Haze Part 2'), 'edge'); // another song: the artist rule
  // another artist: no entry, so no gear
  assert.equal(suggest({ song: 'Purple Haze', artist: 'Phish', genre: 'Rock' }).gear, undefined);
  assert.equal(suggest({ song: '(I Can\'t Get No) Satisfaction', artist: 'The Rolling Stones', genre: 'Rock' }).category, 'rhythm_drive');
  assert.equal(suggest({ song: 'Another Brick in the Wall, Pt. 2', artist: 'Pink Floyd', genre: 'Rock' }).gear?.pickup, 'p90');
  assert.equal(suggest({ song: 'Another Brick in the Wall, Pt. 1', artist: 'Pink Floyd', genre: 'Rock' }).gear, undefined);
});

test('known songs: the gear line and the pickup sentence only appear with facts to show', () => {
  const smoke = suggest({ song: 'Smoke on the Water', artist: 'Deep Purple', genre: 'Hard Rock' });
  assert.equal(smoke.category, 'crunch');
  assert.equal(recordingGear(smoke.gear), 'Gitaar: Fender Stratocaster, single coils.');
  assert.match(pickupNote(smoke.gear, GTR.hb), /^De opname is gespeeld op single coils; je gitaar heeft humbuckers\./);
  assert.match(pickupNote(smoke.gear, GTR.active), /actieve elementen/);
  assert.equal(pickupNote(smoke.gear, GTR.sc), '');
  assert.equal(pickupNote(smoke.gear, GTR.sc_hot), ''); // same family
  // no pickup type known: no sentence, but the line is still there
  const army = suggest({ song: 'Seven Nation Army', artist: 'The White Stripes', genre: 'Rock' });
  assert.equal(recordingGear(army.gear), 'Pedalen: DigiTech Whammy.');
  assert.equal(pickupNote(army.gear, GTR.hb), '');
  // no gear facts: nothing at all
  assert.equal(recordingGear(undefined), '');
  assert.equal(recordingGear({}), '');
  assert.equal(recordingGear({ pedals: [] }), '');
  assert.equal(pickupNote(undefined, GTR.hb), '');
  assert.equal(suggest({ song: 'x', artist: 'Deep Purple', genre: 'Rock' }).gear, undefined);
  setLang('en');
  try {
    assert.equal(recordingGear(suggest({ song: 'Supersonic', artist: 'Oasis', genre: 'Rock' }).gear), 'Guitar: Epiphone Les Paul, humbuckers. Amp: Watkins Dominator MKIII.');
  } finally {
    setLang('nl');
  }
});

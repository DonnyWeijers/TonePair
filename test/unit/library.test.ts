import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OwnGuitar } from '../../src/tone/guitars.ts';
import { byArtist, cleanTones, duplicate, findTone, fromArtists, newId, putTone, replacedBy, toneByName, type LibraryTone } from '../../src/tone/library.ts';
import { applyImport, exportTones, planImport, type ImportPlan } from '../../src/tone/tone-file.ts';

const tone = (o: Partial<LibraryTone> = {}): LibraryTone => ({
  id: newId(), name: '', scope: 'song', artist: 'Dire Straits', song: 'Sultans of Swing', guitar: 'hb', device: 'kemper',
  category: 'clean', params: { gain: 1.6, treble: 6.4 }, at: 1_700_000_000_000, ...o,
});
const forArtist = (o: Partial<LibraryTone> = {}): LibraryTone => tone({ scope: 'artist', song: '', ...o });
const song = { song: 'Sultans of Swing', artist: 'dire straits', genre: '' };
const plan = (text: string, tones: LibraryTone[] = [], own: OwnGuitar[] = []): ImportPlan => {
  const p = planImport(text, tones, own);
  assert.ok(typeof p === 'object', String(p));
  return p;
};
/** A tone without what an import may change: its id. */
const bare = ({ id: _, ...rest }: LibraryTone) => rest;

test('migration: every artist tone of an earlier version is kept, for its guitar and for every device', () => {
  const old = {
    'dire straits|hb': { category: 'clean', params: { gain: 2 }, types: { drive: 33 } },
    'dire straits|g1': { category: 'lead', params: { gain: 7 } },
    'ac/dc|hb': { category: 'crunch', params: { gain: 5 } },
    'a|b|hb': { category: 'crunch', params: { gain: 5 } },
    queen: { category: 'lead', params: { gain: 6 } },
    'broken|hb': 'x',
  };
  const list = fromArtists(old, ['AC/DC']);
  assert.deepEqual(list.map((x) => [x.artist, x.guitar, x.device, x.scope, x.category, x.params.gain, x.at]), [
    ['Dire Straits', 'hb', '', 'artist', 'clean', 2, 0], ['Dire Straits', 'g1', '', 'artist', 'lead', 7, 0],
    ['AC/DC', 'hb', '', 'artist', 'crunch', 5, 0], ['A|b', 'hb', '', 'artist', 'crunch', 5, 0],
  ]);
  assert.deepEqual(list[0].types, { drive: 33 });
  assert.equal(new Set(list.map((x) => x.id)).size, 4);
  for (const device of ['kemper', 'fx100', 'manual'] as const) assert.equal(findTone(list, song, 'hb', device), list[0]);
  assert.deepEqual(cleanTones(JSON.parse(JSON.stringify(list))), list); // and it reads back as it was
  assert.deepEqual(fromArtists(null), []);
  assert.deepEqual(fromArtists([1]), []);
});

test('lookup: this song, then the artist, then an earlier version\'s tone, each with this guitar', () => {
  const old = forArtist({ device: '' });
  const artist = forArtist();
  const mine = tone();
  const all = [old, artist, mine, tone({ device: 'fx100' }), tone({ guitar: 'sc' }), tone({ song: 'Money for Nothing' })];
  assert.equal(findTone(all, song, 'hb', 'kemper'), mine);
  assert.equal(findTone(all.filter((x) => x !== mine), song, 'hb', 'kemper'), artist);
  assert.equal(findTone([old, mine], song, 'hb', 'helix'), old);
  assert.equal(findTone([artist, mine], song, 'hb', 'helix'), undefined); // set on another device
  assert.equal(findTone([mine], song, 'p90', 'kemper'), undefined);
  const any = tone({ device: '' }); // from a file that does not name a device
  assert.equal(findTone([artist, any, mine], song, 'hb', 'kemper'), mine);
  assert.equal(findTone([artist, any], song, 'hb', 'kemper'), any);
  assert.equal(findTone([mine, artist], { ...song, typed: true }, 'hb', 'kemper'), artist);
});

test('a tone by the name said to a shortcut: whole names first, this guitar and device, never a guess between songs', () => {
  const sultans = tone(), gig = tone({ name: 'Gig clean', song: 'Lady Writer' }), queen = forArtist({ artist: 'Queen' });
  const black = tone({ artist: 'AC/DC', song: 'Back in Black' }), black2 = tone({ artist: 'Amy Winehouse', song: 'Back to Black' });
  const list = [sultans, tone({ guitar: 'sc' }), tone({ song: 'Money', device: 'fx100' }), gig, queen, black, black2];
  const by = (name: string, guitar = 'hb') => toneByName(list, name, guitar, 'kemper');
  assert.equal(by('sultans of swing'), sultans);
  assert.equal(by('Sultans of Swing by Dire Straits', 'sc'), list[1]);
  assert.equal(by('Sultans of Swing', 'p90'), sultans); // no tone for that guitar: the first one there is
  assert.equal(by('sultans'), sultans);
  assert.equal(by('gig clean'), gig);
  assert.equal(by('queen'), queen);
  assert.equal(by('black'), 'several');
  assert.equal(by('back in black'), black);
  const jump = tone({ artist: 'Van Halen', song: 'Jump' }), hurt = tone({ artist: 'Johnny Cash', song: 'Hurt' }), hurt2 = tone({ artist: 'Nine Inch Nails', song: 'Hurt' });
  const live = tone({ artist: 'Pink Floyd', song: 'Comfortably Numb - Live' }), kurenai = tone({ artist: 'X Japan', song: '\u7d05' });
  const more = (name: string) => toneByName([jump, hurt, hurt2, live, kurenai], name, 'hb', 'kemper');
  for (const name of ['Jump by Van Halen', 'jump van van halen', 'Van Halen Jump', 'jump']) assert.equal(more(name), jump, name);
  assert.equal(more('Hurt'), 'several'); // the whole title, of two songs
  assert.equal(more('Hurt by Johnny Cash'), hurt);
  assert.equal(more('Comfortably Numb by Pink Floyd'), live);
  assert.equal(more('\u7d05'), kurenai);
  for (const none of ['Money', '', 'an', 'Bohemian Rhapsody']) assert.equal(by(none), undefined, none);
});

test('saving replaces the tone for the same, and a copy never takes the place of the original', () => {
  const first = tone();
  const list = duplicate([first, forArtist()], first.id, 'Copy');
  assert.deepEqual(list.map((x) => x.name), ['', 'Copy', '']);
  assert.equal(findTone(list, song, 'hb', 'kemper'), first);
  assert.equal(replacedBy(list, tone())?.id, first.id);
  assert.equal(replacedBy(list, tone(), list[1].id), list[1]); // the copy is on the card
  assert.equal(replacedBy(list, tone({ device: 'fx100' }), first.id), undefined);
  const [next, put] = putTone(list, tone({ params: { gain: 9 } }), first);
  assert.deepEqual(next.map((x) => [x.id, x.params.gain]), [[first.id, 9], [list[1].id, 1.6], [list[2].id, 1.6]]);
  assert.equal(put.id, first.id);
  // an earlier version's artist tone gets its device when it is saved again; a song tone leaves it alone
  const old = forArtist({ device: '' });
  assert.equal(replacedBy([old], forArtist()), old);
  assert.equal(replacedBy([old], tone()), undefined);
});

test('storage: only valid tones are read', () => {
  const good = tone({ genre: 'Rock', year: 1978 });
  assert.deepEqual(cleanTones([good, good, null, 'x', { ...tone(), artist: '' }, { ...tone(), song: ' ' }, { ...tone(), params: 3 }, { ...tone(), id: 4 }]), [good]);
  assert.equal(cleanTones([{ ...good, device: 'toaster' }])[0].device, '');
  assert.deepEqual(cleanTones({}), []);
});

test('list: per artist, songs before the tone for every song, and a filter', () => {
  const all = [forArtist(), tone({ song: 'Walk of Life' }), tone({ artist: 'AC/DC', song: 'Thunderstruck' }), tone({ artist: 'dire straits' })];
  assert.deepEqual(byArtist(all).map(([a, l]) => [a, l.map((x) => x.song)]), [['AC/DC', ['Thunderstruck']], ['Dire Straits', ['Sultans of Swing', 'Walk of Life', '']]]);
  assert.deepEqual(byArtist(all, ' walk').flatMap(([, l]) => l.map((x) => x.song)), ['Walk of Life']);
  assert.deepEqual(byArtist(all, 'nope'), []);
});

const guitars: OwnGuitar[] = [{ id: 'g1', name: 'Goldtop', base: 'p90', trim: 1 }];

test('export, then import on an empty list gives the same tones and guitars', () => {
  const all = [tone({ guitar: 'g1', name: 'Solo', types: { drive: 33, cmp: 0 } }), forArtist({ device: '', at: 0 }), tone({ device: 'manual', params: { gain: 0, tone: 10 } })];
  const text = exportTones(all, guitars);
  assert.doesNotMatch(text, /"g1"|: 33\b/); // the guitar and the effect are named, not numbered
  const p = plan(text);
  assert.deepEqual([p.fresh.length, p.exists.length, p.same, p.out], [3, 0, 0, []]);
  assert.deepEqual(p.own, guitars);
  const got = applyImport(p, [], 'mine', () => '');
  assert.deepEqual(got.map(bare), all.map(bare));
  assert.ok(got.every((x) => !all.some((y) => y.id === x.id)));
  // the same file again changes nothing, copies included
  const again = plan(exportTones(duplicate(got, got[0].id, 'Copy'), p.own), duplicate(got, got[0].id, 'Copy'), p.own);
  assert.deepEqual([again.fresh.length, again.exists.length, again.same], [0, 0, 4]);
  assert.equal(again.own, p.own);
});

test('import: a guitar the player has by that name and type is that guitar, another is added', () => {
  const text = exportTones([tone({ guitar: 'g1' })], guitars);
  assert.equal(plan(text, [], [{ id: 'g7', name: 'goldtop', base: 'p90', trim: 0 }]).fresh[0].guitar, 'g7');
  const other = [{ id: 'g1', name: 'Goldtop', base: 'hb', trim: 0 }];
  const p = plan(text, [], other);
  assert.deepEqual(p.own, [...other, { id: 'g2', name: 'Goldtop', base: 'p90', trim: 1 }]);
  assert.equal(p.fresh[0].guitar, 'g2');
  assert.equal(other.length, 1);
});

test('import: a tone that is here with other values is kept, replaced or added next to it', () => {
  const mine = tone({ genre: 'Rock' });
  const p = plan(exportTones([tone({ params: { gain: 8 }, at: 1_800_000_000_000 }), forArtist()], []), [mine]);
  assert.deepEqual([p.fresh.length, p.exists.length], [1, 1]);
  const run = (keep: 'mine' | 'file' | 'both') => applyImport(p, [mine], keep, () => 'Copy').map((x) => [x.id === mine.id, x.name, x.params.gain, x.genre]);
  assert.deepEqual(run('mine'), [[true, '', 1.6, 'Rock'], [false, '', 1.6, undefined]]);
  assert.deepEqual(run('file'), [[true, '', 8, 'Rock'], [false, '', 1.6, undefined]]);
  assert.deepEqual(run('both'), [[true, '', 1.6, 'Rock'], [false, 'Copy', 8, undefined], [false, '', 1.6, undefined]]);
});

test('import: a file that is not one of ours, is damaged or is newer is refused as a whole', () => {
  assert.equal(planImport('{"format"', [], []), 'unreadable');
  for (const text of ['null', '[]', '{}', '{"format":"other","version":1,"tones":[]}', '{"format":"guitar-tones","version":1}', '{"format":"guitar-tones","version":0,"tones":[]}', '{"format":"guitar-tones","version":"1","tones":[]}'])
    assert.equal(planImport(text, [], []), 'format', text);
  assert.equal(planImport('{"format":"guitar-tones","version":2,"tones":[]}', [], []), 'newer');
  assert.equal(plan('\uFEFF{"format":"guitar-tones","version":1,"tones":[]}').made, 0);
});

test('import: a tone that fails a check is left out by name, and the others are kept', () => {
  const file = JSON.parse(exportTones([tone()], []));
  const good = file.tones[0];
  const why = (change: Record<string, unknown>): string => {
    const p = plan(JSON.stringify({ ...file, tones: [{ ...good, ...change }, { ...good, song: 'Good' }] }));
    assert.deepEqual(p.fresh.map((x) => x.song), ['Good']);
    assert.equal(p.out.length, 1);
    return p.out[0].why;
  };
  for (const v of [-0.1, 10.1, null, '5', true]) assert.equal(why({ values: { gain: v } }), 'values', String(v));
  assert.equal(why({ values: { gain: 5, volume: 5 } }), 'unknown');
  assert.equal(why({ type: 'toString' }), 'unknown');
  assert.equal(why({ device: 'toaster' }), 'unknown');
  assert.equal(why({ guitar: { type: 'banjo' } }), 'unknown');
  assert.equal(why({ effects: { drive: 'Laser' } }), 'unknown');
  assert.equal(why({ effects: { toString: null } }), 'unknown');
  for (const c of [{ values: {} }, { values: [] }, { guitar: null }, { artist: '' }, { song: 7 }, { for: 'album' }]) assert.equal(why(c), 'incomplete', JSON.stringify(c));
  assert.deepEqual(plan(JSON.stringify({ ...file, tones: [{ ...good, name: 'Paranoid', values: { gain: 11 } }, 5] })).out, [{ name: 'Paranoid', why: 'values' }, { name: '', why: 'incomplete' }]);
});

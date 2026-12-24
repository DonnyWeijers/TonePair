// The rules of "Keep in sync with iCloud" (src/tone/sync.ts), between simulated devices.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addGuitar, type OwnGuitar } from '../../src/tone/guitars.ts';
import { duplicate, newId, type LibraryTone } from '../../src/tone/library.ts';
import { newSetlist, songOfTone, type Setlist } from '../../src/tone/setlist.ts';
import { goneIn, look, merge, nothingKnown, type Known, type Lists, type Merged, type Shared } from '../../src/tone/sync.ts';

let clock = 1e12;
const tone = (song: string, more: Partial<LibraryTone> = {}): LibraryTone => ({
  id: newId(), name: '', scope: 'song', artist: 'Band', song, guitar: 'hb', device: 'kemper', category: 'crunch', params: { gain: 5, bass: 4 }, at: ++clock, ...more,
});

/** iCloud: per key the last write that arrives wins, as Apple's store does. */
class Server { data: Shared = {}; }
class Device {
  lists: Lists = { tones: [], sets: [], guitars: [] };
  known: Known = nothingKnown();
  store: Shared = {};
  private out: Record<string, string | null> = {};
  readonly server: Server;
  /** How far its clock is off. */
  readonly skew: number;
  constructor(server: Server, lists: Partial<Lists> = {}, skew = 0) {
    this.server = server;
    this.skew = skew;
    Object.assign(this.lists, lists);
  }
  /** Exchanges what changed with the server. */
  online(): boolean {
    const sent = Object.keys(this.out).length > 0;
    for (const [k, v] of Object.entries(this.out)) if (v === null) delete this.server.data[k]; else this.server.data[k] = v;
    this.out = {};
    this.store = { ...this.server.data };
    return sent;
  }
  change(to: Partial<Lists>): void {
    this.lists = { ...this.lists, ...to };
    this.known = look(this.lists, this.known, 'live', ++clock + this.skew);
  }
  merge(): Merged {
    const m = merge(this.lists, this.known, this.store);
    this.take(m);
    return m;
  }
  join(): Merged {
    this.known = look(this.lists, this.known, 'join', ++clock + this.skew, goneIn(this.store));
    return this.merge();
  }
  private take(m: Merged): void {
    this.lists = m.lists;
    this.known = m.known;
    for (const [k, v] of Object.entries(m.push)) {
      this.out[k] = v;
      if (v === null) delete this.store[k]; else this.store[k] = v;
    }
  }
  /** What the player has, with names for ids, so devices can be compared. */
  get seen(): string {
    const { tones, sets, guitars } = this.lists;
    const guitar = (id: string) => { const g = guitars.find((x) => x.id === id); return g ? `${g.name}/${g.base}/${g.trim}` : id; };
    return JSON.stringify({
      tones: tones.map(({ id: _, guitar: g, ...x }) => ({ ...x, params: Object.entries(x.params).sort(), guitar: guitar(g) })).map((x) => JSON.stringify(x)).sort(),
      sets: sets.map((x) => JSON.stringify([x.name, x.songs.map((s) => s.song)])).sort(),
      guitars: guitars.map((g) => guitar(g.id)).sort(),
    });
  }
}
/** Everybody online until nothing changes any more. */
function settle(...devices: Device[]): void {
  for (let n = 0; n < 12; n++) {
    let quiet = true;
    for (const d of devices) {
      if (d.online()) quiet = false;
      const m = d.merge();
      if (d.online() || m.changed) quiet = false;
    }
    if (quiet) return;
  }
  assert.fail('the devices go on writing');
}
const songs = (d: Device): string[] => d.lists.tones.map((x) => x.song);

test('sync: tones, setlists and guitars reach another device; "g1" of one is not "g1" of the other', () => {
  const server = new Server();
  const [les] = addGuitar([], 'hb').map((g): OwnGuitar => ({ ...g, name: 'Les Paul' }));
  const [strat] = addGuitar([], 'sc').map((g): OwnGuitar => ({ ...g, name: 'Strat' }));
  assert.equal(les.id, strat.id);
  const a = tone('A', { guitar: les.id });
  const b = tone('B', { guitar: strat.id });
  const phone = new Device(server, { tones: [a], guitars: [les], sets: [newSetlist('Gig', [songOfTone(a)])] });
  const pad = new Device(server, { tones: [b], guitars: [strat] });
  phone.join(); phone.online();
  pad.online(); pad.join();
  settle(phone, pad);
  assert.equal(phone.seen, pad.seen);
  // the ids that were there stay: the chosen guitar and the last tone refer to them
  assert.equal(phone.lists.guitars.find((g) => g.name === 'Les Paul')!.id, 'g1');
  assert.equal(pad.lists.guitars.find((g) => g.name === 'Strat')!.id, 'g1');
  assert.equal(pad.lists.tones.find((x) => x.song === 'B')!.guitar, 'g1');
  assert.equal(new Set(pad.lists.guitars.map((g) => g.id)).size, 2);
  assert.equal(pad.lists.sets[0].songs[0].tone, pad.lists.tones.find((x) => x.song === 'A')!.id);
});

test('sync: joining makes one of the same tone, with the values that were changed last, and removes nothing', () => {
  const server = new Server();
  const old = tone('A', { params: { gain: 1 } });
  const both = tone('Both', { params: { gain: 2 } });
  const newer = tone('A', { params: { gain: 9 } });
  const phone = new Device(server, { tones: [old, both, tone('Phone')] });
  const pad = new Device(server, { tones: [{ ...both, id: newId() }, newer, tone('Pad')], sets: [newSetlist('Gig', [songOfTone(newer)])] });
  phone.join(); phone.online(); pad.online();
  const m = pad.join();
  assert.equal(m.there, 3);
  assert.deepEqual(songs(pad), ['Both', 'A', 'Pad', 'Phone']);
  settle(phone, pad);
  assert.equal(phone.seen, pad.seen);
  assert.equal(phone.lists.tones.find((x) => x.song === 'A')!.params.gain, 9);
  assert.equal(phone.lists.tones[0].id, old.id);
  assert.deepEqual([phone.lists.sets[0].songs[0].tone, pad.lists.sets[0].songs[0].tone], [old.id, newer.id]); // the same tone has another id on each device
});

test('sync: an empty store, an unreadable entry and a list that was not stored never remove a tone', () => {
  const server = new Server();
  const phone = new Device(server, { tones: [tone('A'), tone('B')] });
  const pad = new Device(server);
  phone.join(); pad.join(); settle(phone, pad);
  // signed out, or still loading
  pad.store = {};
  assert.equal(pad.merge().changed, false);
  assert.equal(songs(pad).length, 2);
  // from a later version, or broken
  settle(phone, pad);
  for (const [key, text] of [['tone.x', '{'], ['tone.y', '{"at":5,"v":{"artist":"Band"}}'], ['set.z', '{"at":9,"v":7}'], ['gone', '[]'], ['other', 'x']]) server.data[key] = text;
  const before = pad.seen;
  settle(phone, pad);
  assert.equal(pad.seen, before);
  assert.equal(server.data['tone.y'], '{"at":5,"v":{"artist":"Band"}}');
  // the disk was full: the list on it is behind at the next start
  pad.lists = { ...pad.lists, tones: pad.lists.tones.slice(1) };
  pad.known = look(pad.lists, pad.known, 'start');
  settle(phone, pad);
  assert.equal(songs(phone).length, 2);
  assert.equal(phone.seen, pad.seen);
});

test('sync: what is removed goes everywhere; a later change keeps it, and an undo brings it back', () => {
  const server = new Server();
  const phone = new Device(server, { tones: [tone('A'), tone('B'), tone('C')] });
  const pad = new Device(server);
  phone.join(); settle(phone); pad.online(); pad.join(); settle(phone, pad);
  const all = phone.lists.tones;
  phone.change({ tones: all.filter((x) => x.song !== 'A') });
  settle(phone, pad);
  assert.deepEqual(songs(pad), ['B', 'C']);
  phone.change({ tones: all });
  settle(phone, pad);
  assert.deepEqual(songs(pad).sort(), ['A', 'B', 'C']);
  // removed on one while the other, offline, changes it later
  phone.change({ tones: phone.lists.tones.filter((x) => x.song !== 'B') });
  pad.change({ tones: pad.lists.tones.map((x) => (x.song === 'B' ? { ...x, params: { gain: 8 } } : x)) });
  settle(phone, pad);
  assert.equal(phone.lists.tones.find((x) => x.song === 'B')?.params.gain, 8);
  assert.equal(phone.seen, pad.seen);
});

test('sync: a change made after seeing another one is the later one, also with a clock that is behind', () => {
  const server = new Server();
  const phone = new Device(server, { tones: [tone('A')] }, 9e8);
  const pad = new Device(server);
  phone.join(); settle(phone); pad.online(); pad.join();
  phone.change({ tones: phone.lists.tones.map((x) => ({ ...x, params: { gain: 1 } })) });
  settle(phone, pad);
  pad.change({ tones: pad.lists.tones.map((x) => ({ ...x, params: { gain: 2 } })) });
  settle(phone, pad);
  assert.equal(phone.lists.tones[0].params.gain, 2);
});

test('sync: a guitar that was removed on one device stays when a tone was saved with it on another', () => {
  const server = new Server();
  const guitars = [{ ...addGuitar([], 'hb')[0], name: 'Les Paul' }];
  const phone = new Device(server, { tones: [tone('A', { guitar: 'g1' })], guitars });
  const pad = new Device(server);
  phone.join(); settle(phone); pad.online(); pad.join(); settle(phone, pad);
  phone.change({ tones: [], guitars: [] });
  pad.change({ tones: [...pad.lists.tones, tone('New', { guitar: pad.lists.guitars[0].id })] });
  settle(phone, pad);
  assert.deepEqual(songs(phone), ['New']);
  assert.equal(phone.lists.guitars[0].name, 'Les Paul');
  assert.equal(phone.lists.tones[0].guitar, phone.lists.guitars[0].id);
  // and the next guitar made there is another one, although it gets the free number
  phone.change({ tones: [], guitars: [] });
  settle(phone, pad);
  assert.equal(pad.lists.guitars.length, 0);
  phone.change({ guitars: addGuitar([], 'sc') });
  settle(phone, pad);
  assert.equal(pad.lists.guitars[0].base, 'sc');
});

test('sync: turned off for a while, then on again: what changed is used, and what was removed comes back', () => {
  const server = new Server();
  const phone = new Device(server, { tones: [tone('A'), tone('B'), tone('C')] });
  const pad = new Device(server);
  phone.join(); settle(phone); pad.online(); pad.join(); settle(phone, pad);
  // the iPad is off: nobody looks at what changes
  pad.lists = { ...pad.lists, tones: pad.lists.tones.filter((x) => x.song !== 'A').map((x) => (x.song === 'B' ? { ...x, params: { gain: 7 }, at: ++clock } : x)) };
  phone.change({ tones: phone.lists.tones.filter((x) => x.song !== 'C') });
  settle(phone);
  pad.online(); pad.join();
  settle(phone, pad);
  assert.deepEqual(songs(phone).sort(), ['A', 'B', 'C']);
  assert.equal(phone.lists.tones.find((x) => x.song === 'B')!.params.gain, 7);
  assert.equal(phone.seen, pad.seen);
});

test('sync: more than iCloud takes stays on the device, and removing makes room', () => {
  const server = new Server();
  const phone = new Device(server, { tones: Array.from({ length: 1001 }, (_, n) => tone('Song ' + n)) });
  const m = phone.join();
  assert.equal(m.full, true);
  assert.deepEqual(m.push, {});
  assert.equal(phone.lists.tones.length, 1001);
  phone.change({ tones: phone.lists.tones.slice(0, 900) });
  assert.equal(phone.merge().full, false);
  phone.online();
  assert.equal(Object.keys(server.data).length, 901);
});

test('sync: three devices that go offline and change everything at random end up the same', () => {
  let seed = 7;
  const random = (n: number): number => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let round = 0; round < 200; round++) {
    const server = new Server();
    const devices = [0, 5e6, -5e6].map((skew) => new Device(server, {
      tones: Array.from({ length: random(4) }, () => tone('S' + random(5), { params: { gain: random(10) } })),
      guitars: random(2) ? addGuitar([], random(2) ? 'hb' : 'sc') : [],
    }, skew));
    for (const d of devices) { d.online(); d.join(); d.online(); }
    settle(...devices);
    /** Songs that somebody removed a tone of. The others must still have one. */
    const removed = new Set<string>();
    const made = new Set(devices.flatMap(songs));
    for (let step = 0; step < 25; step++) {
      const d = devices[random(3)];
      const { tones, sets, guitars } = d.lists;
      const x = tones[random(tones.length || 1)];
      const actions: (() => void)[] = [
        () => d.change({ tones: [...tones, tone('S' + random(12), { guitar: guitars[0]?.id ?? 'hb', params: { gain: random(10) } })] }),
        () => x && d.change({ tones: tones.map((y) => (y === x ? { ...y, params: { gain: random(10) }, at: ++clock } : y)) }),
        () => { if (x) { removed.add(x.song); d.change({ tones: tones.filter((y) => y !== x) }); } },
        () => x && d.change({ tones: duplicate(tones, x.id, 'Copy ' + random(9), ++clock) }),
        () => x && d.change({ sets: [...sets, newSetlist('Set ' + random(3), [songOfTone(x)])] }),
        () => sets.length && d.change({ sets: sets.map((s, n): Setlist => (n ? s : { ...s, songs: [...s.songs, ...(x ? [songOfTone(x)] : [])] })) }),
        () => sets.length && d.change({ sets: sets.slice(1) }),
        () => guitars.length < 3 && d.change({ guitars: addGuitar(guitars, 'p90') }),
        () => {
          const [gone, kept] = [tones.filter((y) => y.guitar === guitars[0]?.id), tones.filter((y) => y.guitar !== guitars[0]?.id)];
          for (const y of gone) removed.add(y.song);
          if (guitars.length) d.change({ guitars: guitars.slice(1), tones: kept });
        },
        () => guitars.length && d.change({ guitars: guitars.map((g, n) => (n ? g : { ...g, name: 'G' + random(5) })) }),
        () => { d.online(); d.merge(); },
        () => { d.online(); d.merge(); d.online(); },
        () => { d.known = look(d.lists, d.known, 'start'); },
      ];
      actions[random(actions.length)]();
      for (const song of songs(d)) made.add(song);
    }
    settle(...devices);
    assert.equal(devices[0].seen, devices[1].seen, `round ${round}`);
    assert.equal(devices[1].seen, devices[2].seen, `round ${round}`);
    for (const song of made) if (!removed.has(song)) assert.ok(songs(devices[0]).includes(song), `round ${round}: ${song} was lost`);
    // a song of a setlist whose tone is still there plays it on every device; one whose tone was removed gets another by its name
    for (const [key, text] of Object.entries(server.data).filter(([k]) => k.startsWith('set.'))) {
      (JSON.parse(text).v.songs as { tone: string }[]).forEach((song, n) => {
        const there = server.data['tone.' + song.tone];
        if (!there) return;
        for (const { lists, known } of devices) {
          const id = lists.sets.find((x) => (known.ids['set.' + x.id] ?? x.id) === key.slice(4))!.songs[n].tone;
          assert.deepEqual(lists.tones.find((y) => y.id === id)?.params, JSON.parse(there).v.params, `round ${round}`);
        }
      });
    }
    for (const { lists } of devices) {
      for (const y of lists.tones) assert.ok(!/^[gt]\w+/.test(y.guitar) || lists.guitars.some((g) => g.id === y.guitar), 'a tone without its guitar');
      assert.equal(new Set(lists.tones.map((y) => y.id)).size, lists.tones.length);
    }
  }
});

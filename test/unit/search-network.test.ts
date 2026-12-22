// Song search when the services answer oddly, late or not at all (src/search.ts). fetch, the app and the script tag of
// the JSONP request are stand-ins.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { artistTags, findTracks, similarTracks, spotifyTitle } from '../../src/search.ts';

type Reply = { status?: number; json?: unknown; text?: string } | Error;
let asked: string[] = [];
let reply: Reply = { json: {} };
const g = globalThis as Record<string, unknown>;

beforeEach(() => {
  asked = [];
  // MusicBrainz is asked once per second: the clock is ours
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() + 1e6 * ++round });
  mock.method(globalThis, 'fetch', async (url: string) => {
    asked.push(String(url));
    if (reply instanceof Error) throw reply;
    return new Response(reply.text ?? JSON.stringify(reply.json), { status: reply.status ?? 200 });
  });
});
let round = 0;
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
  delete g.window;
  delete g.document;
});

/** The page inside the iOS app: iTunes answers come from the app as text. */
const inApp = (answer: () => unknown) => {
  g.window = { ToneMatchApp: {}, webkit: { messageHandlers: { tmApp: { postMessage: async () => answer() } } } };
};
/** The page on the web: every script tag ends up here. */
const onWeb = () => {
  const scripts: { src: string; onerror(): void; gone?: boolean }[] = [];
  g.window = {};
  g.document = {
    createElement: () => ({ src: '', onerror() {}, remove() { (this as { gone?: boolean }).gone = true } }),
    head: { appendChild: (s: (typeof scripts)[0]) => scripts.push(s) },
  };
  return scripts;
};
const FALLBACK = { recordings: [{ title: 'Layla', 'artist-credit': [{ name: 'Derek and the Dominos' }] }] };
const names = async (term: string) => (await findTracks(term)).map((x) => x.trackName);

test('search: results without a title or artist are left out; a strange answer is no result', async () => {
  inApp(() => JSON.stringify({ results: [null, 5, { trackName: 'Layla' }, { trackName: 'Layla', artistName: 'Eric Clapton' }] }));
  assert.deepEqual(await names('layla'), ['Layla']);
  for (const odd of ['{}', '{"results":"x"}', 'null', '[]']) {
    inApp(() => odd);
    assert.deepEqual(await names('layla'), [], odd);
  }
  assert.deepEqual(asked, []); // an answer without songs is an answer
});

test('search: iTunes that cannot be read or reached falls back to MusicBrainz', async () => {
  reply = { json: FALLBACK };
  inApp(() => '<html>busy</html>');
  assert.deepEqual(await names('layla'), ['Layla']);
  mock.timers.tick(2000);
  inApp(() => { throw new Error('offline') });
  assert.deepEqual(await names('layla'), ['Layla']);
  assert.equal(asked.length, 2);
  assert.ok(asked.every((u) => u.startsWith('https://musicbrainz.org/ws/2/recording/')));
});

test('search on the web: an iTunes that stays silent for 10 seconds falls back, and its late answer goes nowhere', async () => {
  reply = { json: FALLBACK };
  const scripts = onWeb();
  const found = names('layla');
  const callback = new URL(scripts[0].src).searchParams.get('callback')!;
  assert.equal(typeof (g.window as Record<string, unknown>)[callback], 'function');
  mock.timers.tick(9999);
  assert.deepEqual(asked, []);
  mock.timers.tick(1);
  assert.deepEqual(await found, ['Layla']);
  assert.equal((g.window as Record<string, unknown>)[callback], undefined);
  assert.equal(scripts[0].gone, true);
});

test('search on the web: a script that does not load falls back at once; two searches keep their own answer', async () => {
  reply = { json: FALLBACK };
  const scripts = onWeb();
  const broken = names('layla');
  scripts[0].onerror();
  assert.deepEqual(await broken, ['Layla']);
  const both = Promise.all([names('one'), names('two')]);
  const answer = (i: number, trackName: string) =>
    ((g.window as Record<string, (x: unknown) => void>)[new URL(scripts[i].src).searchParams.get('callback')!])({ results: [{ trackName, artistName: 'A' }] });
  answer(2, 'Two');
  answer(1, 'One');
  assert.deepEqual(await both, [['One'], ['Two']]);
});

test('search: nothing reachable is an error for a search, and no suggestions or title for the extras', async () => {
  inApp(() => { throw new Error('offline') });
  reply = new Error('offline');
  await assert.rejects(findTracks('layla'));
  mock.timers.tick(2000);
  assert.deepEqual(await similarTracks('layla'), []);
  assert.equal(await spotifyTitle('https://open.spotify.com/track/x'), '');
});

test('MusicBrainz: odd answers give no songs or tags; a failed tag lookup is null, so it is asked again later', async () => {
  const ask = async <T>(r: Reply, job: () => Promise<T>): Promise<T> => { reply = r; mock.timers.tick(2000); return job() };
  for (const json of [{}, { recordings: 'x' }, { recordings: [null, {}, { title: 5 }] }]) {
    assert.deepEqual(await ask({ json }, () => similarTracks('layla')), [], JSON.stringify(json));
  }
  for (const json of [{}, { artists: [] }, { artists: [{ tags: 'x' }] }, { artists: [{ tags: [null, { count: 3 }] }] }]) {
    assert.equal(await ask({ json }, () => artistTags('x')), '', JSON.stringify(json));
  }
  assert.equal(await ask({ json: { artists: [{ tags: [{ name: 'blues', count: 1 }, { name: 'rock', count: 9 }] }] } }, () => artistTags('x')), 'rock, blues');
  assert.equal(await ask({ text: '<html>' }, () => artistTags('x')), null);
  assert.equal(await ask({ status: 500 }, () => artistTags('x')), null);
});

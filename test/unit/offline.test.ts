// The optional service worker (tonepair-sw.js) with stand-ins for the network and the cache.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const SW = readFileSync(new URL('../../tonepair-sw.js', import.meta.url), 'utf8');
const ROOT = 'https://tone.example/app/';
const PAGE = '<form id="searchForm"></form><script id="offlineTracks"></script>';

function worker(net: () => Response) {
  const kept = new Map<string, Response>();
  const on: Record<string, (e: unknown) => void> = {};
  const self = { location: { href: ROOT + 'tonepair-sw.js' }, addEventListener: (k: string, f: (e: unknown) => void) => { on[k] = f } };
  const cache = { put: async (u: string, r: Response) => { kept.set(u, r) }, match: async (u: string) => kept.get(u)?.clone() };
  runInNewContext(SW, { self, URL, Response, fetch: async () => net(), caches: { open: async () => cache } });
  /** The worker's answer to a request, or null when it leaves the request to the browser. */
  const get = async (url: string, request: object = {}): Promise<Response | null> => {
    let answer: Promise<Response> | null = null;
    on.fetch({ request: { url, mode: 'navigate', method: 'GET', ...request }, respondWith: (p: Promise<Response>) => { answer = p } });
    return answer;
  };
  return { kept, get };
}
const html = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });

test('offline: the page is kept when it loads and comes back when the network is gone', async () => {
  let net = () => html(PAGE);
  const w = worker(() => net());
  assert.equal(await (await w.get(ROOT))!.text(), PAGE);
  net = () => { throw new TypeError('offline') };
  assert.equal(await (await w.get(ROOT))!.text(), PAGE);
  assert.equal(await (await w.get(ROOT + 'index.html'))!.text(), PAGE); // never opened: the start page
  assert.equal(await (await w.get(ROOT + 'ToneMatch.html'))!.text(), PAGE); // the file's earlier name
  assert.equal((await worker(net).get(ROOT))!.type, 'error');
});

test('offline: an error page, a login page or another file never replaces the kept page', async () => {
  let net = () => html(PAGE);
  const w = worker(() => net());
  await w.get(ROOT);
  const kept = w.kept.get(ROOT);
  for (const other of [() => html(PAGE, 500), () => html('<h1>Log in</h1>'), () => new Response(PAGE, { headers: { 'content-type': 'text/plain' } })]) {
    net = other;
    await w.get(ROOT);
    assert.equal(w.kept.get(ROOT), kept);
  }
});

test('offline: only this page is handled, nothing else on the site or elsewhere', async () => {
  const w = worker(() => html(PAGE));
  assert.equal(await w.get(ROOT + 'other.html'), null);
  assert.equal(await w.get(ROOT + '?q=1'), null);
  assert.equal(await w.get('https://elsewhere.example/app/'), null);
  assert.equal(await w.get(ROOT, { mode: 'cors' }), null);
  assert.equal(await w.get(ROOT, { method: 'POST' }), null);
});

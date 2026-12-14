import assert from 'node:assert/strict';
import test from 'node:test';
import { client, spaced, type Clock } from '../../src/musicbrainz.ts';

/** A clock that only moves when a job or the queue sleeps. */
function fake(): Clock & { t: number } {
  const c = { t: 0, now: () => c.t, sleep: async (ms: number) => { c.t += ms } };
  return c;
}

test('spacing: requests start at least a gap apart, in order, one at a time', async () => {
  const clock = fake();
  const queue = spaced(1000, clock);
  const starts: [string, number][] = [];
  let running = 0;
  const job = (name: string, takes: number) => queue(async () => {
    assert.equal(running++, 0, 'one at a time');
    starts.push([name, clock.t]);
    await clock.sleep(takes);
    running--;
    return name;
  });
  const done = await Promise.all([job('a', 200), job('b', 1500), job('c', 0)]);
  assert.deepEqual(done, ['a', 'b', 'c']);
  // a at once; b one gap after a started; c after b finished, which is already more than a gap after b started
  assert.deepEqual(starts, [['a', 0], ['b', 1000], ['c', 2500]]);
  clock.t += 5000;
  await job('d', 0);
  assert.deepEqual(starts[3], ['d', 7500], 'no wait after a pause');
});

test('spacing: a failed request does not block the next one, and still counts for the gap', async () => {
  const clock = fake();
  const queue = spaced(1000, clock);
  const failed = queue(async () => { throw new Error('503') });
  const next = queue(async () => clock.t);
  await assert.rejects(failed, /503/);
  assert.equal(await next, 1000);
});

test('client: a 503 is tried once more a gap later, other failures and a second 503 are thrown', async () => {
  const clock = fake();
  const calls: [string, number][] = [];
  const answers = [503, 200, 503, 503, 404];
  const get = async (url: string) => {
    calls.push([url, clock.t]);
    const status = answers.shift() ?? 200;
    return { ok: status === 200, status, json: async () => ({ status }) };
  };
  const mb = client(get, spaced(1000, clock));
  assert.deepEqual(await mb('artist/?query=a'), { status: 200 });
  await assert.rejects(mb('artist/?query=b'), /MusicBrainz 503/);
  await assert.rejects(mb('artist/?query=c'), /MusicBrainz 404/);
  assert.deepEqual(calls, [
    ['https://musicbrainz.org/ws/2/artist/?query=a', 0],
    ['https://musicbrainz.org/ws/2/artist/?query=a', 1000],
    ['https://musicbrainz.org/ws/2/artist/?query=b', 2000],
    ['https://musicbrainz.org/ws/2/artist/?query=b', 3000],
    ['https://musicbrainz.org/ws/2/artist/?query=c', 4000],
  ]);
});

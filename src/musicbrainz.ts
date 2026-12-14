// Requests to MusicBrainz, the way it asks for them: at most one request per second, and a short wait before trying
// again when it answers 503, which it does when it sheds load (https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting).
// The page sets no User-Agent header of its own: a custom header makes the browser send a preflight request first,
// which doubles the requests. The browser's own header goes out; the iOS app adds its name to it (PageView.swift).
// No DOM here, so the pacing is unit tested.

/** A little over the second MusicBrainz asks for, so a slow first request cannot bring two too close together. */
export const GAP_MS = 1100;

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

const wall: Clock = { now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };

type Queue = <T>(job: () => Promise<T>) => Promise<T>;

/** Runs jobs one at a time, each starting at least `gap` ms after the previous one started. A failed job does not
 *  stop the ones after it. */
export function spaced(gap: number, clock: Clock = wall): Queue {
  let tail: Promise<unknown> = Promise.resolve();
  let last = -Infinity;
  return <T>(job: () => Promise<T>): Promise<T> => {
    const run = tail.then(async () => {
      const wait = last + gap - clock.now();
      if (wait > 0) await clock.sleep(wait);
      last = clock.now();
      return job();
    });
    tail = run.catch(() => undefined);
    return run;
  };
}

type Get = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** A getter for web service paths (after /ws/2/) as JSON. Every attempt goes through the queue; a 503 is tried once
 *  more, any other failure is thrown. */
export function client(get: Get, queue: Queue): <T>(path: string) => Promise<T> {
  return async <T>(path: string): Promise<T> => {
    for (let attempt = 1; ; attempt++) {
      const r = await queue(() => get('https://musicbrainz.org/ws/2/' + path));
      if (r.ok) return (await r.json()) as T;
      if (r.status !== 503 || attempt === 2) throw new Error('MusicBrainz ' + r.status);
    }
  };
}

export const musicbrainz = client((url) => fetch(url), spaced(GAP_MS));

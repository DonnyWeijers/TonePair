// Keeps the screen on while a setlist is played: the browser's wake lock. Where
// there is none, or it is refused (a low battery), nothing happens: it is a convenience.

let want = false;
let lock: WakeLockSentinel | undefined;

async function ask(): Promise<void> {
  if (!want || lock || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
  try {
    const got = await navigator.wakeLock.request('screen');
    if (!want || lock) return void got.release();
    lock = got;
    // the browser lets go when the page is hidden
    got.addEventListener('release', () => { if (lock === got) lock = undefined; });
  } catch {
    /* refused */
  }
}

export function keepAwake(on: boolean): void {
  want = on;
  if (on) void ask();
  else {
    void lock?.release().catch(() => {});
    lock = undefined;
  }
}

document.addEventListener('visibilitychange', () => void ask());

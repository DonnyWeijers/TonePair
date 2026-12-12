// Keep the downloadable document independent of any hosting setup.
import { $, store } from './lib/dom.ts';

export function initOffline(): void {
  const icon = document.createElement('canvas');
  icon.width = icon.height = 180;
  const ctx = icon.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#15171b';
    ctx.fillRect(0, 0, 180, 180);
    ctx.scale(180 / 34, 180 / 34);
    ctx.strokeStyle = '#f2a93b';
    ctx.lineWidth = 2;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.stroke(new Path2D('M6 17h4l2.5-7 4 14 3-10 2 6 1.5-3H28'));
    const link = document.createElement('link');
    link.rel = 'apple-touch-icon';
    link.href = icon.toDataURL();
    document.head.append(link);
  }

  // Capture the pristine shell before device labels, logs or other live state appear.
  const shell = document.documentElement.cloneNode(true) as HTMLElement;
  const download = $<HTMLAnchorElement>('download');
  download.onclick = () => {
    const data = shell.querySelector('#offlineTracks');
    if (!data) return;
    data.textContent = JSON.stringify(store.get('recentTracks', [])).replace(/</g, '\\u003c');
    const blob = new Blob(['<!doctype html>\n', shell.outerHTML], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    download.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  if (location.protocol !== 'https:' || !('serviceWorker' in navigator)) return;
  // Only sites explicitly hosting the optional worker can cache the app.
  navigator.serviceWorker.register('./tonematch-sw.js').then(async registration => {
    if (registration.active || registration.installing || registration.waiting) {
      await navigator.serviceWorker.ready;
      $('offlineInfo').textContent = 'Offline beschikbaar. Nieuwe nummers zoeken vereist internet.';
    }
  }).catch(() => { /* Single-file deployment or unavailable cache. */ });
}

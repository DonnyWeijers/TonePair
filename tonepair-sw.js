// Optional for HTTPS hosts. Serve beside the HTML, only on a dedicated TonePair origin.
const cacheName = 'tonepair-shell-v1';
const root = new URL('./', self.location.href);
async function update(url) {
  const response = await fetch(url, { cache: 'no-cache' });
  if (response.ok && !response.redirected && response.headers.get('content-type')?.includes('text/html')) {
    const html = await response.clone().text();
    if (html.includes('id="searchForm"') && html.includes('id="offlineTracks"')) {
      const cache = await caches.open(cacheName);
      await cache.put(url, response.clone());
    }
  }
  return response;
}
self.addEventListener('install', event => {
  event.waitUntil(update(root.href));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  // ToneMatch.html is the file's earlier name: a bookmark to it still opens without a network
  if (event.request.mode !== 'navigate' || event.request.method !== 'GET' || url.search ||
      url.origin !== root.origin || ![root.pathname, root.pathname + 'index.html', root.pathname + 'TonePair.html', root.pathname + 'ToneMatch.html'].includes(url.pathname)) return;
  event.respondWith(update(url.href).catch(async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(url.href) || await cache.match(root.href) || Response.error();
  }));
});

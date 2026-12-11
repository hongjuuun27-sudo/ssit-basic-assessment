// Service worker for the study notes (relative to its own scope).
const CACHE_VERSION = 'v3';
const PAGE_CACHE = 'ssit-study-page-' + CACHE_VERSION;
const ASSET_CACHE = 'ssit-study-assets-' + CACHE_VERSION;

const PRECACHE = [
  'vendor/katex/katex.min.css',
  'vendor/katex/fonts/KaTeX_AMS-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2',
  'vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2',
  'vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Main-Bold.woff2',
  'vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2',
  'vendor/katex/fonts/KaTeX_Main-Italic.woff2',
  'vendor/katex/fonts/KaTeX_Main-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2',
  'vendor/katex/fonts/KaTeX_Math-Italic.woff2',
  'vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2',
  'vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2',
  'vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Script-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Size1-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Size2-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Size3-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Size4-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2',
  'icons/icon-32.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png'
];

const scopeURL = new URL(self.registration.scope);
const rel = url => url.pathname.slice(scopeURL.pathname.length);

self.addEventListener('install', event => {
  self.skipWaiting();
  // The page itself is precached into the page cache under the same key networkFirst() uses ('./'),
  // so an offline reload right after the first visit still works. Page loads stay network-first,
  // so a new deploy replaces this copy on the next online visit.
  // Each asset is cached independently so one failure doesn't abort install.
  const pageKey = new URL('./', self.registration.scope).href;
  event.waitUntil(Promise.allSettled([
    caches.open(PAGE_CACHE).then(cache =>
      fetch(new Request(pageKey, { cache: 'reload' })).then(r => r.ok ? cache.put(pageKey, r) : undefined)),
    caches.open(ASSET_CACHE).then(cache =>
      Promise.allSettled(PRECACHE.map(p => cache.add(new Request(p, { cache: 'reload' })))))
  ]));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(k => k.startsWith('ssit-study-') && k !== PAGE_CACHE && k !== ASSET_CACHE)
        .map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request, cacheKey) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const response = await fetch(request, { cache: 'no-store' });
    if (response.ok) await cache.put(cacheKey, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
    throw err;
  }
}

async function staleWhileRevalidate(event) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(event.request);
  const update = fetch(event.request).then(response => {
    if (response.ok) return cache.put(event.request, response.clone()).then(() => response);
    return response;
  });
  if (cached) {
    event.waitUntil(update.catch(() => {}));
    return cached;
  }
  return update;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(scopeURL.pathname)) return;
  const path = rel(url);

  if (request.mode === 'navigate' || path === '' || path === 'index.html') {
    // All page loads share one cache entry (hash routing; query strings ignored).
    event.respondWith(networkFirst(request, new URL('./', scopeURL).href));
  } else if (path === 'manifest.webmanifest') {
    event.respondWith(networkFirst(request, url.origin + url.pathname));
  } else if (path.startsWith('vendor/katex/') || path.startsWith('icons/')) {
    event.respondWith(staleWhileRevalidate(event));
  }
});

/*
 * Unfugly service worker.
 *
 * Goal: let the installed app open offline (app shell + static assets) while the
 * data itself comes from the app's own localStorage cache.
 *
 * Privacy rule: this worker only ever handles same-origin GET requests for static
 * assets and the prerendered page shells. It never touches /api/, never caches
 * cross-origin requests (the backend lives on another origin) and never stores
 * anything user specific, so a shared device does not leak a student's data.
 */
// The page registers `/sw.js?v=<build id>`, so every deploy installs a fresh worker and
// drops the previous deploy's caches.
const VERSION = new URL(self.location.href).searchParams.get('v') || 'dev';
const SHELL_CACHE = `unfugly-shell-${VERSION}`;
const STATIC_CACHE = `unfugly-static-${VERSION}`;
const OFFLINE_URL = '/offline.html';

const PRECACHE = [OFFLINE_URL, '/manifest.json', '/icon-192.png', '/icon-512.png'];
// Warm the pages a student opens first; failures here must not break install.
const WARM_PAGES = ['/', '/dashboard', '/calendar', '/exams', '/gpa', '/profile'];
// Matches both `/_next/static/...` hrefs and the bare `static/...` paths in the flight payload.
const ASSET_PATTERN = /(?:\/_next\/)?(static\/(?:chunks|css|media)\/[A-Za-z0-9_.~%-]+\.(?:js|css|woff2?))/g;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL_CACHE);
      await shell.addAll(PRECACHE);
      const assets = new Set();
      await Promise.allSettled(
        WARM_PAGES.map(async (url) => {
          const res = await fetch(url, { credentials: 'same-origin' });
          if (!res.ok || res.redirected) return;
          // Collect the JS/CSS/font files this page needs so it can hydrate offline.
          const html = await res.clone().text();
          for (const m of html.matchAll(ASSET_PATTERN)) assets.add('/_next/' + m[1]);
          await shell.put(url, res);
        })
      );
      const statics = await caches.open(STATIC_CACHE);
      await Promise.allSettled(
        [...assets].map(async (assetUrl) => {
          const res = await fetch(assetUrl, { credentials: 'same-origin' });
          if (res.ok) await statics.put(assetUrl, res);
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL_CACHE, STATIC_CACHE]);
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith('unfugly-') && !keep.has(n)).map((n) => caches.delete(n)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();

  // The page reports the build assets it loaded before this worker took control (including
  // code-split chunks such as the sidebar or bottom nav, which are not listed in the HTML).
  if (event.data && event.data.type === 'CACHE_URLS' && Array.isArray(event.data.urls)) {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        await Promise.allSettled(
          event.data.urls.slice(0, 200).map(async (raw) => {
            const url = new URL(raw, self.location.origin);
            if (url.origin !== self.location.origin || !url.pathname.startsWith('/_next/static/')) return;
            if (await cache.match(url.pathname, { ignoreSearch: true })) return;
            const res = await fetch(url.pathname, { credentials: 'same-origin' });
            if (res.ok) await cache.put(url.pathname, res);
          })
        );
      })()
    );
  }
});

function isStaticAsset(url) {
  return (
    url.pathname.startsWith('/_next/static/') ||
    /\.(?:png|ico|svg|jpg|jpeg|webp|woff2?|css|js)$/.test(url.pathname)
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // backend, fonts CDNs, etc.
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname === '/sw.js') return;

  // Page navigations: network first, then the cached shell, then the offline page.
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          if (res.ok && !res.redirected) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(url.pathname, copy)).catch(() => {});
          }
          return res;
        } catch {
          const cached = await caches.match(url.pathname, { cacheName: SHELL_CACHE });
          if (cached) return cached;
          const offline = await caches.match(OFFLINE_URL, { cacheName: SHELL_CACHE });
          return offline || Response.error();
        }
      })()
    );
    return;
  }

  // Hashed build assets never change: cache first. Other static files: stale while revalidate.
  if (isStaticAsset(url)) {
    const immutable = url.pathname.startsWith('/_next/static/');
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        // Look in every cache (precached icons live in the shell cache). Hashed files are
        // immutable, so ignore any `?dpl=` skew-protection query on lookup.
        const cached = await caches.match(req, { ignoreSearch: immutable });
        if (cached && immutable) return cached;
        const network = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone()).catch(() => {});
            return res;
          })
          .catch(() => null);
        return cached || (await network) || Response.error();
      })()
    );
  }
});

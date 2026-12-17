const CACHE_VERSION = 'v1';
const SHELL_CACHE = `polltest-shell-${CACHE_VERSION}`;
const STATIC_CACHE = `polltest-static-${CACHE_VERSION}`;
const META_CACHE = `polltest-meta-${CACHE_VERSION}`;
const ACTIVE_CACHES = [SHELL_CACHE, STATIC_CACHE, META_CACHE];

const MAX_STATIC_ENTRIES = 250;
const MAX_SHELL_ENTRIES = 40;

const PRECACHE_SHELL = [
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon.svg',
];

// Sensitive endpoints that MUST NEVER be served from or written to Cache Storage
const NETWORK_ONLY_PREFIXES = [
  '/api/payment/',
  '/api/auth/',
  '/api/admin/',
  '/api/sync/',
  '/api/user/',
  '/api/poll/submit',
  '/api/test-results',
  '/api/test-session',
  '/api/test-violations',
  '/api/create-order',
  '/api/verify-payment',
  '/api/webhooks/',
];

// Explicitly allowlisted non-sensitive metadata GET endpoints for Stale-While-Revalidate
const SWR_META_PREFIXES = [
  '/api/tests',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE_SHELL)).catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.map((key) => {
          if (key.startsWith('polltest-') && !ACTIVE_CACHES.includes(key)) {
            return caches.delete(key);
          }
          return Promise.resolve();
        })
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data?.type === 'CLEAR_USER_CACHES') {
    event.waitUntil(caches.delete(META_CACHE));
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'polltest-hierarchy-sync') {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: 'POLLTEST_SYNC_REQUEST', timestamp: Date.now() });
        });
      })
    );
  }
});

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > maxEntries) {
      const toDelete = keys.slice(0, keys.length - maxEntries);
      await Promise.all(toDelete.map((req) => cache.delete(req)));
    }
  } catch {
    // ignore storage trim errors
  }
}

function isStaticAsset(url) {
  if (url.pathname.startsWith('/_next/static/')) return true;
  if (url.pathname.startsWith('/icons/')) return true;
  if (url.pathname.startsWith('/images/')) return true;
  return /\.(?:png|jpg|jpeg|webp|avif|svg|woff2?|ttf|eot|css|js)$/i.test(url.pathname);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 1. Strict Network-Only for all payment, auth, admin, and submission endpoints
  if (NETWORK_ONLY_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    event.respondWith(fetch(request));
    return;
  }

  // 2. Other API endpoints: Stale-While-Revalidate ONLY for explicit metadata allowlist; Network-Only otherwise
  if (url.pathname.startsWith('/api/')) {
    if (SWR_META_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
      event.respondWith(
        caches.open(META_CACHE).then(async (cache) => {
          const cached = await cache.match(request);
          const networkPromise = fetch(request)
            .then((res) => {
              if (res && res.ok) {
                cache.put(request, res.clone());
              }
              return res;
            })
            .catch(() => null);
          return cached || (await networkPromise) || new Response(JSON.stringify({ error: 'Offline' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        })
      );
      return;
    }
    event.respondWith(fetch(request));
    return;
  }

  // 3. Versioned static assets, fonts, icons, and diagrams: Cache-First
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const res = await fetch(request);
          if (res && res.ok) {
            await cache.put(request, res.clone());
            trimCache(STATIC_CACHE, MAX_STATIC_ENTRIES);
          }
          return res;
        } catch {
          return new Response('', { status: 504 });
        }
      })
    );
    return;
  }

  // 4. App shell / page navigations: Network-First with cached shell + /offline.html fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        try {
          const networkRes = await fetch(request);
          if (networkRes && networkRes.ok && !url.pathname.startsWith('/payment')) {
            await cache.put(request, networkRes.clone());
            trimCache(SHELL_CACHE, MAX_SHELL_ENTRIES);
          }
          return networkRes;
        } catch {
          const cachedPage = await cache.match(request);
          if (cachedPage) return cachedPage;
          const offlineFallback = await cache.match('/offline.html');
          return offlineFallback || new Response('Offline', { status: 503 });
        }
      })()
    );
  }
});

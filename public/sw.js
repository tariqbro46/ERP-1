const CACHE_NAME = 'tallyflow-static-v1.9.9.58';
const MAX_CACHE_ENTRIES = 120;

let trimQueue = Promise.resolve();

function trimCacheEntries(cache) {
  trimQueue = trimQueue
    .then(async () => {
      try {
        const keys = await cache.keys();
        if (keys.length <= MAX_CACHE_ENTRIES) return;
        const removeCount = keys.length - MAX_CACHE_ENTRIES;
        await Promise.all(keys.slice(0, removeCount).map((req) => cache.delete(req)));
      } catch {}
    })
    .catch(() => {});
  return trimQueue;
}

const STATIC_ASSET_EXTENSIONS = [
  '.js',
  '.mjs',
  '.css',
  '.png',
  '.jpg',
  '.jpeg',
  '.svg',
  '.webp',
  '.gif',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
];

const BLOCKED_PATH_PREFIXES = [
  '/@',
  '/src/',
  '/node_modules/',
  '/api/',
  '/__/auth/',
  '/auth',
];

const BLOCKED_HOST_SUBSTRINGS = [
  'localhost',
  'run.app',
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'firebaseio.com',
  'firebase.googleapis.com',
  'googleapis.com',
  'gstatic.com',
];

function isDevOrPreviewHost(hostname) {
  return hostname === 'localhost' || hostname.includes('run.app');
}

function isSameOriginStaticAsset(request, url) {
  if (request.method !== 'GET') return false;
  if (url.origin !== self.location.origin) return false;
  if (request.mode === 'navigate') return false;

  const lowerHost = url.hostname.toLowerCase();
  if (BLOCKED_HOST_SUBSTRINGS.some((s) => lowerHost.includes(s))) {
    return false;
  }

  const lowerPath = url.pathname.toLowerCase();
  if (lowerPath.includes('.vite') || lowerPath.includes('firebase-messaging-sw')) {
    return false;
  }
  if (BLOCKED_PATH_PREFIXES.some((prefix) => lowerPath.startsWith(prefix))) {
    return false;
  }

  if (lowerPath.startsWith('/assets/')) return true;
  return STATIC_ASSET_EXTENSIONS.some((ext) => lowerPath.endsWith(ext));
}

self.addEventListener('install', () => {
  // Wait for explicit SKIP_WAITING message to avoid disruptive mid-session reloads
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((k) => {
            if (isDevOrPreviewHost(self.location.hostname) || k !== CACHE_NAME) {
              return caches.delete(k);
            }
            return Promise.resolve(false);
          })
        )
      )
      .then(() => self.clients.claim())
      .then(() => {
        if (isDevOrPreviewHost(self.location.hostname)) {
          return self.registration.unregister();
        }
        return undefined;
      })
  );
});

self.addEventListener('fetch', (event) => {
  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }

  // Strictly skip non-GET, cross-origin, /api, Firestore/Google APIs, Auth, and dev/preview hosts
  if (
    event.request.method !== 'GET' ||
    isDevOrPreviewHost(url.hostname) ||
    !isSameOriginStaticAsset(event.request, url)
  ) {
    return;
  }

  // Stale-While-Revalidate for safe same-origin static assets only
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cachedResponse = await cache.match(event.request);
      const networkFetch = fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
            cache
              .put(event.request, networkResponse.clone())
              .then(() => trimCacheEntries(cache))
              .catch(() => {});
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || networkFetch;
    })
  );
});

// App-specific cache prefix: never delete caches from other GitHub Pages projects.
const CACHE_PREFIX = 'weekly-habit-tracker-cache-';
const CACHE_NAME = `${CACHE_PREFIX}v68`;
const ASSETS = [
  './', 'index.html', 'design-tokens.css?v=2', 'components.css?v=4', 'styles.css?v=13', 'phase3-profile.css?v=9', 'mission.css?v=1', 'progress.css?v=1', 'achievements.css?v=1', 'monthly.css?v=1', 'today-week.css?v=2',
  'app.js?v=19', 'metrics.js?v=7', 'achievements.js?v=1', 'assets/profile-frog-meadow.svg',
  'assets/themes/sakura.svg', 'assets/themes/meadow.svg', 'assets/themes/dreamland.svg',
  'assets/habit-icons.svg', 'assets/mission-target.svg', 'assets/achievement-badges.svg', 'manifest.json', '404.html', 'icons/icon-32.png', 'icons/icon-180.png',
  'icons/icon-192.png', 'icons/icon-512.png'
];
// Optional illustrations: one missing image must not prevent PWA installation.
const AVATAR_ASSETS = [
  'assets/avatars/frog-artist.png', 'assets/avatars/pastel-cat.png',
  'assets/avatars/friendly-fox.png', 'assets/avatars/little-ghost.png'
];
const scopeUrl = new URL(self.registration.scope);
const assetUrl = (path) => new URL(path, scopeUrl).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        await cache.addAll(ASSETS.map(assetUrl));
        await Promise.all(AVATAR_ASSETS.map((path) => cache.add(assetUrl(path)).catch(() => {
          // Avatar UI has a visible emoji fallback; continue the update.
        })));
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const requestUrl = new URL(request.url);
  // Do not intercept requests belonging to another app or external origin.
  if (requestUrl.origin !== scopeUrl.origin || !requestUrl.pathname.startsWith(scopeUrl.pathname)) return;

  if (request.mode === 'navigate') {
    // Network-first pages let users receive updated app versions when online.
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)));
      }
      return response;
    }).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      return cached || (await cache.match(assetUrl('index.html'))) || Response.error();
    }));
    return;
  }

  event.respondWith(caches.open(CACHE_NAME).then((cache) => cache.match(request).then((cached) => cached || fetch(request).then((response) => {
    if (response.ok && response.type !== 'opaque') {
      const copy = response.clone();
      event.waitUntil(cache.put(request, copy));
    }
    return response;
  }))));
});

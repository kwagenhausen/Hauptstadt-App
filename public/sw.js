// Service Worker der Geo-Lern-App: macht die App offline-fähig.
// Bei Änderungen an dieser Datei die Versionsnummer hochzählen.
const CACHE = 'geo-lern-v1';
const PRECACHE = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.all(PRECACHE.map((u) => cache.add(u).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Die App schickt nach dem ersten Laden ihre eigenen Dateien (JS, CSS) zum Speichern
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'CACHE_URLS') return;
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(event.data.urls.map((u) => cache.add(u).catch(() => null)))
    )
  );
});

// Wichtig: Antwort sofort klonen, bevor der Browser sie verbraucht
const putInCache = (request, response) => {
  if (!response || (!response.ok && response.type !== 'opaque')) return;
  const copy = response.clone();
  caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => null);
};

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Seitenaufruf: erst Netz (max. 3 s), sonst gespeicherte Version
  if (request.mode === 'navigate') {
    event.respondWith(
      withTimeout(fetch(request), 3000)
        .then((res) => {
          putInCache('/', res);
          return res;
        })
        .catch(async () => (await caches.match('/')) || (await caches.match(request)) || Response.error())
    );
    return;
  }

  // Flaggen & Weltkarte (fremde Server): ändern sich nie → aus dem Speicher, sonst laden & merken
  if (url.origin !== self.location.origin) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            putInCache(request, res);
            return res;
          })
      )
    );
    return;
  }

  // Eigene Dateien: sofort aus dem Speicher, im Hintergrund aktualisieren
  event.respondWith(
    caches.match(request).then((hit) => {
      const network = fetch(request)
        .then((res) => {
          putInCache(request, res);
          return res;
        })
        .catch(() => hit);
      return hit || network;
    })
  );
});

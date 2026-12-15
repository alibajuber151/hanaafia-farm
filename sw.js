const CACHE_NAME = 'hanaafia-cache-v3';

const APP_SHELL_URLS = [
  './',
  './index.html',
  './manifest.json'
];

const OPTIONAL_ASSETS = [
  './icon-180.png'
];

const EXTERNAL_LIBS = [
  'https://cdn.tailwindcss.com',
  'https://unpkg.com/lucide@0.469.0/dist/umd/lucide.min.js'
];

// 1. INSTALL: Simpan kerangka utama & pustaka luar ke cache
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      await cache.addAll(APP_SHELL_URLS);

      for (const asset of OPTIONAL_ASSETS) {
        try {
          await cache.add(asset);
        } catch (e) {
          // Ikon belum diunggah tidak menghalangi pemasangan offline
        }
      }

      for (const libUrl of EXTERNAL_LIBS) {
        try {
          const req = new Request(libUrl, { mode: 'no-cors' });
          const res = await fetch(req);
          await cache.put(libUrl, res);
        } catch (e) {
          console.warn('Gagal cache pustaka luar:', libUrl, e);
        }
      }
    }).then(() => self.skipWaiting())
  );
});

// 2. ACTIVATE: Hapus cache versi lama otomatis saat CACHE_NAME dinaikkan
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(oldKey => caches.delete(oldKey))
      )
    ).then(() => self.clients.claim())
  );
});

// 3. FETCH:
// - Permintaan ke Google Apps Script tidak di-cache
// - index.html / navigasi: Utamakan internet (network-first), pakai salinan bila offline
// - Pustaka luar & aset statis: Pakai salinan dulu (cache-first)
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);

  if (
    url.hostname === 'script.google.com' ||
    url.hostname === 'script.googleusercontent.com'
  ) {
    return;
  }

  if (req.method !== 'GET') return;

  const isNavigation =
    req.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html');

  if (isNavigation) {
    event.respondWith(
      fetch(req)
        .then(networkRes => {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then(cache => cache.put('./index.html', copy));
          return networkRes;
        })
        .catch(async () => {
          const cachedIndex = await caches.match('./index.html');
          return cachedIndex || caches.match('./');
        })
    );
    return;
  }

  // Pustaka luar (Tailwind, Lucide, Google Fonts) & file lokal: cache-first
  event.respondWith(
    caches.match(req, { ignoreSearch: false }).then(cachedRes => {
      if (cachedRes) return cachedRes;

      return fetch(req)
        .then(networkRes => {
          if (networkRes && (networkRes.status === 200 || networkRes.type === 'opaque')) {
            const copy = networkRes.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
          }
          return networkRes;
        })
        .catch(() => new Response('', { status: 503, statusText: 'Offline' }));
    })
  );
});

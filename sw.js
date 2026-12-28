// Bump this version whenever app files change so phones pick up the update.
const CACHE = 'back-track-v9';
const FILES = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'songs.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'icons/start.webp',
  'icons/win.webp',
  'icons/disc.webp',
  'icons/night.webp',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(
    // Skip the browser's own cache, which could still hold older copies.
    FILES.map((file) => new Request(file, { cache: 'reload' })),
  )));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Only this app's old copies: other apps on the same address keep theirs here too.
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('back-track-v') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Serve the app's own files from the cache (works offline). They only change
// when a new version above is installed, all together, so a page never runs with
// a mix of old and new files. Music and artwork from Apple go to the network.
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return;
  const fromCache = async () => (await caches.open(CACHE)).match(event.request, { ignoreSearch: true });
  event.respondWith(LOCAL
    // While developing, always show the latest files.
    ? fetch(event.request).catch(fromCache)
    : fromCache().then((cached) => cached || fetch(event.request)));
});

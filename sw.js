// 오프라인 실행용 서비스 워커. 파일을 기기에 저장해 두고, 온라인이면 뒤에서 새 버전으로 갱신한다.
const CACHE = 'chess-v5';
const FILES = [
  './', 'index.html', '2d.html', 'learn.html', 'style.css', 'style3d.css', 'learn.css',
  'engine.js', 'ai.js', 'ai-client.js', 'setup.js', 'tutor.js', 'app.js', 'app3d.js', 'lessons.js', 'learn-core.js', 'learn.js',
  'lib/three.min.js', 'lib/OrbitControls.js', 'lib/RoomEnvironment.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((cached) => {
    const net = fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }).catch(() => cached);
    return cached || net;
  }));
});

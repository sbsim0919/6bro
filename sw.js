const CACHE_NAME = "sixbro-v18";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./manifest.json",
  "./assets/6bro-logo-light.png",
  "./assets/6bro-logo-dark.png",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./data/qt_data.json",
  "./js/storage.js",
  "./js/utils.js",
  "./js/supabaseConfig.js",
  "./js/pushConfig.js",
  "./js/supabaseSync.js",
  "./js/auth.js",
  "./js/home.js",
  "./js/qt.js",
  "./js/grace.js",
  "./js/prayer.js",
  "./js/album.js",
  "./js/notes.js",
  "./js/main.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  const isAppShell =
    event.request.mode === "navigate" ||
    url.pathname.endsWith("/") ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith(".css") ||
    url.pathname.endsWith(".js") ||
    url.pathname.endsWith(".json");

  const cacheKey = `${url.origin}${url.pathname}`;

  if (isAppShell) {
    event.respondWith(
      fetch(event.request, { cache: "no-cache" })
        .then((networkRes) => {
          if (networkRes && networkRes.status === 200) {
            const clone = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, clone));
          }
          return networkRes;
        })
        .catch(() => caches.match(event.request, { ignoreSearch: true }))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      const fetchPromise = fetch(event.request).then((networkRes) => {
        if (networkRes && networkRes.status === 200) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, clone));
        }
        return networkRes;
      }).catch(() => cached);

      return cached || fetchPromise;
    })
  );
});

self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try { payload = event.data.json(); } catch { payload = { body: event.data.text() }; }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title || "6bro 한구절 묵상", {
      body: payload.body || "오늘의 한구절 말씀을 형제들과 함께 묵상해 보세요!",
      icon: "./assets/icon-192.png",
      badge: "./assets/icon-192.png",
      tag: payload.tag || "sixbro-qt-daily",
      data: { url: (payload.data && payload.data.url) || payload.url || "./" }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "./";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ("focus" in client) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
      return undefined;
    })
  );
});

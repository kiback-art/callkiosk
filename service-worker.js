/* ============================================================================
 * PWA Service Worker (오프라인 셸 캐싱 + Web Push 수신)
 * ============================================================================ */
const CACHE_NAME = "material-kiosk-v3";
const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./firebase-config.js",
  "./manifest.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});

/* 표준 Web Push 이벤트 처리 (백그라운드/앱 종료 상태 수신) */
self.addEventListener("push", (event) => {
  let payload = {
    title: "자재수령대기 알림",
    body: "새로운 자재 불출 요청이 있습니다.",
    tag: "kiosk-alert",
    url: "./index.html#group"
  };

  if (event.data) {
    try {
      const data = event.data.json();
      payload = {
        title: data.notification?.title || data.data?.title || payload.title,
        body: data.notification?.body || data.data?.body || payload.body,
        tag: data.data?.tag || payload.tag,
        url: data.data?.url || "./index.html#group"
      };
    } catch {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag,
      renotify: false,
      requireInteraction: true,
      vibrate: [200, 100, 200],
      data: { url: payload.url }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "./index.html#group";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          await client.focus();
          client.postMessage({ type: "NAVIGATE_VIEW", view: "group" });
          return client;
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});

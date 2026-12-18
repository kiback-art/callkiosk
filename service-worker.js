/* ============================================================================
 * 초경량 통합 PWA Service Worker (외부 스크립트 없는 순수 Web Push + 오프라인 셸 캐싱)
 * ============================================================================ */
const CACHE_NAME = "material-kiosk-v21";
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

self.addEventListener("push", (event) => {
  let title = "자재수령대기 알림";
  let body = "새로운 자재 수령 요청이 등록되었습니다.";
  let tag = "fcm-kiosk-alert";
  let url = "./index.html#group";

  if (event.data) {
    try {
      const payload = event.data.json();
      const data = payload.data || {};
      const notif = payload.notification || {};
      title = data.title || notif.title || title;
      body = data.body || notif.body || body;
      tag = data.tag || notif.tag || tag;
      url = data.url || url;
    } catch {
      try {
        body = event.data.text() || body;
      } catch {
        /* fallback */
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      renotify: false,
      requireInteraction: true,
      vibrate: [200, 100, 200],
      data: { url }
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

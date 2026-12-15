/* ============================================================================
 * 통합 PWA Service Worker (오프라인 셸 캐싱 + FCM 단일 스코프 Web Push 수신)
 * ============================================================================ */
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js");

const CACHE_NAME = "material-kiosk-v7";
const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./firebase-config.js",
  "./manifest.json"
];

const FIREBASE_SW_CONFIG = {
  apiKey: "AIzaSyBP9jky_uvmb1n0fvDqi2uu0d3kgZFuoQU",
  authDomain: "call-1f556.firebaseapp.com",
  projectId: "call-1f556",
  storageBucket: "call-1f556.firebasestorage.app",
  messagingSenderId: "609144928174",
  appId: "1:609144928174:web:df7f8775adb54039a6fa3f",
  measurementId: "G-VRR6LLX2RE"
};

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

try {
  if (typeof firebase !== "undefined" && FIREBASE_SW_CONFIG.apiKey && FIREBASE_SW_CONFIG.apiKey !== "YOUR_API_KEY") {
    firebase.initializeApp(FIREBASE_SW_CONFIG);
    const messaging = firebase.messaging();

    messaging.onBackgroundMessage((payload) => {
      const data = payload.data || {};
      const title = data.title || payload.notification?.title || "자재수령대기 알림";
      const body = data.body || payload.notification?.body || "새로운 자재 수령 요청이 등록되었습니다.";
      const tag = data.tag || "fcm-kiosk-alert";
      const url = data.url || "./index.html#group";

      return self.registration.showNotification(title, {
        body,
        tag,
        renotify: false,
        requireInteraction: true,
        vibrate: [200, 100, 200],
        data: { url }
      });
    });
  }
} catch (err) {
  console.warn("SW FCM 초기화 생략:", err);
}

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

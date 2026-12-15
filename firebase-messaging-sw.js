/* ============================================================================
 * Firebase Cloud Messaging (FCM) 전용 백그라운드 서비스 워커
 * ============================================================================
 * Firebase Console의 동일한 설정값을 아래에 입력하면 앱이 꺼져 있을 때도
 * FCM 백그라운드 푸시 알림을 수신할 수 있습니다.
 */
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js");

const FIREBASE_SW_CONFIG = {
  apiKey: "AIzaSyBP9jky_uvmb1n0fvDqi2uu0d3kgZFuoQU",
  authDomain: "call-1f556.firebaseapp.com",
  projectId: "call-1f556",
  storageBucket: "call-1f556.firebasestorage.app",
  messagingSenderId: "609144928174",
  appId: "1:609144928174:web:df7f8775adb54039a6fa3f",
  measurementId: "G-VRR6LLX2RE"
};

if (FIREBASE_SW_CONFIG.apiKey && FIREBASE_SW_CONFIG.apiKey !== "YOUR_API_KEY") {
  firebase.initializeApp(FIREBASE_SW_CONFIG);
  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    const title = payload.notification?.title || payload.data?.title || "자재수령대기 알림";
    const body = payload.notification?.body || payload.data?.body || "새로운 자재 수령 요청이 등록되었습니다.";
    const tag = payload.data?.tag || "fcm-kiosk-alert";

    self.registration.showNotification(title, {
      body,
      tag,
      renotify: false,
      requireInteraction: true,
      vibrate: [200, 100, 200],
      data: { url: "./index.html#group" }
    });
  });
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

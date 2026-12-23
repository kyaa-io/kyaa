const CACHE_NAME = "byus-shell-v4";
const OFFLINE_DOCUMENT = "/offline.html";
const NAVIGATION_RETRY_DELAY_MS = 800;
const PUBLIC_SHELL = [OFFLINE_DOCUMENT, "/manifest.webmanifest", "/byus-app-icon-192.png", "/byus-app-icon-512.png", "/images/guest-home/byus-wordmark.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PUBLIC_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith("byus-shell-") && key !== CACHE_NAME).map((key) => caches.delete(key)),
  )));
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // RSC and personalized/API reads always go directly to the network.
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) return;
  if (request.mode === "navigate") {
    // A phone's network often fails for a moment (switching Wi-Fi/LTE, waking up): try once more before the offline page.
    event.respondWith(fetch(request)
      .catch(() => new Promise((resolve) => setTimeout(resolve, NAVIGATION_RETRY_DELAY_MS)).then(() => fetch(request)))
      .catch(async () => (await caches.match(OFFLINE_DOCUMENT)) || Response.error()));
    return;
  }
  if (url.search || !PUBLIC_SHELL.includes(url.pathname)) return;
  event.respondWith(fetch(request).then((response) => {
    if (response.ok) event.waitUntil(caches.open(CACHE_NAME)
      .then((cache) => cache.put(request, response.clone())).catch(() => {}));
    return response;
  }).catch(async () => (await caches.match(request)) || Response.error()));
});

self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch {}
  // 최애 새 글·응모 결과 묶음: 서버가 정한 문구를 그대로 보여 주고, 누르면 열림을 기록하는 길을 거쳐 간다.
  const digestId = typeof payload.digestId === "string" && /^[0-9a-f-]{36}$/.test(payload.digestId) ? payload.digestId : null;
  if (digestId) {
    event.waitUntil(self.registration.showNotification(String(payload.title || "kyaa").slice(0, 120), {
      body: String(payload.body || "").slice(0, 240), icon: "/byus-app-icon-192.png", badge: "/byus-app-icon-192.png",
      tag: `digest:${digestId}`, data: { digestId },
    }));
    return;
  }
  const notificationId = typeof payload.notificationId === "string" && /^[0-9a-f-]{36}$/.test(payload.notificationId) ? payload.notificationId : null;
  const locale = payload.locale === "en" ? "en" : "ko";
  const title = typeof payload.title === "string" ? payload.title : locale === "en" ? "kyaa notification" : "kyaa 알림";
  const body = typeof payload.body === "string" ? payload.body : locale === "en" ? "Review your new notification." : "새 알림을 확인해 주세요.";
  event.waitUntil(self.registration.showNotification(title, {
    body, icon: "/byus-app-icon-192.png", badge: "/byus-app-icon-192.png",
    tag: notificationId ? `notification:${notificationId}` : "byus-notification",
    data: { notificationId, locale },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const id = event.notification.data?.notificationId;
  const digestId = event.notification.data?.digestId;
  const locale = event.notification.data?.locale === "en" ? "en" : "ko";
  const path = typeof digestId === "string" && /^[0-9a-f-]{36}$/.test(digestId)
    ? `/api/public/web-push/click/${digestId}`
    : id && /^[0-9a-f-]{36}$/.test(id)
    ? `/notifications?open=${encodeURIComponent(id)}&locale=${locale}`
    : `/notifications?locale=${locale}`;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    const target = new URL(path, self.location.origin).href;
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin) && "focus" in client) {
        client.navigate(target); return client.focus();
      }
    }
    return clients.openWindow(target);
  }));
});

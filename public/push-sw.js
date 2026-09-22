/* Pixelabs.in — web push notification handlers.
   Loaded standalone in dev/preview, and via importScripts() from the
   generated offline service worker in production. */

// --- Service-worker lifecycle self-healing -------------------------------
// New worker versions must take over immediately, and the legacy HTML page
// cache ("pixelabs-pages", written by old offline builds that cached
// navigations) must be deleted everywhere — otherwise returning visitors can
// keep being served days-old app shells with already-fixed bugs.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const names = await caches.keys();
        await Promise.all(
          names
            .filter((n) => n.startsWith("pixelabs-pages"))
            .map((n) => caches.delete(n)),
        );
      } catch {
        /* CacheStorage unavailable — nothing to clean */
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: "Pixelabs.in", body: event.data ? event.data.text() : "" };
  }

  // A "close" push clears an earlier notification (e.g. a cancelled call).
  if (payload.close && payload.tag) {
    event.waitUntil(
      self.registration.getNotifications({ tag: payload.tag }).then((list) => {
        list.forEach((n) => n.close());
      })
    );
    return;
  }

  const title = payload.title || "Pixelabs.in";
  const options = {
    body: payload.body || "",
    icon: payload.icon || "/icon-192.png",
    badge: "/favicon.svg",
    image: payload.image || undefined,
    tag: payload.tag || undefined,
    renotify: Boolean(payload.tag),
    requireInteraction: Boolean(payload.requireInteraction),
    vibrate: payload.requireInteraction ? [300, 150, 300, 150, 300] : [120],
    actions: Array.isArray(payload.actions) ? payload.actions.slice(0, 2) : undefined,
    data: { url: payload.url || "/", kind: payload.kind || null, callId: payload.callId || null },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const action = event.action || "";
  const url = data.url || "/";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      const message = action
        ? { type: "notification-action", action, kind: data.kind, callId: data.callId }
        : null;

      for (const client of clientList) {
        if ("focus" in client) {
          if (message) client.postMessage(message);
          // Declining a call should not yank the user away from what they're doing.
          if (action !== "decline") client.navigate(url);
          return client.focus();
        }
      }
      if (action === "decline") return undefined;
      return self.clients.openWindow(url);
    })
  );
});

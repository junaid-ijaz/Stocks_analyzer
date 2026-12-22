// Fairlight Value's service worker: shows push notifications and opens the right page when one is tapped.
// It doesn't cache pages: prices change every few hours, and a stale price is worse than none.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Fairlight Value";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      image: data.image || undefined,
      tag: data.tag || undefined, // a newer one about the same sale or piece replaces the old
      renotify: Boolean(data.tag),
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin);
  if (target.origin !== self.location.origin) return; // only ever open our own pages
  target.searchParams.set("utm_source", "notification");
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((tabs) => {
      const open = tabs.find((t) => new URL(t.url).origin === self.location.origin);
      if (open) return open.navigate(target.href).then((t) => (t || open).focus());
      return self.clients.openWindow(target.href);
    }),
  );
});

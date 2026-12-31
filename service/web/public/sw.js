// Opens the app without a connection and shows its alerts. Money data is never
// stored here: only the files of the app are.
const CACHE = "app-1";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add("/")).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

async function page(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put("/", response.clone());
    return response;
  } catch {
    return (await cache.match("/")) ?? Response.error();
  }
}

// Their names change with their content, so a saved one is always right.
async function asset(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const { pathname, origin } = new URL(event.request.url);
  if (event.request.method !== "GET" || origin !== self.location.origin) return;
  if (event.request.mode === "navigate") event.respondWith(page(event.request));
  else if (pathname.startsWith("/assets/")) event.respondWith(asset(event.request));
});

// A push has no text, so that no amount goes through Apple or Google.
self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    const response = await fetch("/api/push").catch(() => null);
    const alerts = response?.ok ? await response.json() : [];
    if (!alerts.length) alerts.push({ key: "new", title: "Expenseo", body: "Tienes un aviso nuevo.", href: "/avisos" });
    await Promise.all(alerts.map(({ key, title, body, href }) =>
      self.registration.showNotification(title, { body, tag: key, icon: "/icon-192.png", data: { href } })));
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { href } = event.notification.data;
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window" });
    if (!open) return self.clients.openWindow(href);
    await open.focus();
    open.postMessage({ href });
  })());
});

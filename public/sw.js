/*
 * Shows the offline page (app/offline) when a page can't load. That page and
 * the files it needs are saved here when the worker is installed; the trips on
 * it are saved by lib/saved-trips.ts. Nothing else is kept, so online the app
 * always comes from the server.
 */

// The release is in this file's own address (components/offline/SavedTrips.tsx).
const SHELL_PREFIX = "offline-page-";
const SHELL = SHELL_PREFIX + new URL(self.location.href).searchParams.get("v");
const PAGE = "/offline";
/** Some networks connect but let nothing through, as on a plane before paying. */
const PATIENCE_MS = 10_000;

self.addEventListener("install", (event) => {
  event.waitUntil(saveShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      const old = names.filter((name) => name.startsWith(SHELL_PREFIX) && name !== SHELL);
      await Promise.all(old.map((name) => caches.delete(name)));
      // Pages start loading without waiting for this worker to start.
      await self.registration.navigationPreload?.enable();
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && !url.pathname.startsWith("/api/")) {
    event.respondWith(openPage(event));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(fetch(request).catch((error) => fromShell(request.url, error)));
  }
});

async function openPage(event) {
  const online = (async () => (await event.preloadResponse) || fetch(event.request))();
  const tooSlow = new Promise((resolve) => setTimeout(resolve, PATIENCE_MS));
  try {
    const response = await Promise.race([online, tooSlow]);
    if (response) return response;
  } catch {
    // No internet.
  }
  return (await caches.match(PAGE, { ignoreVary: true })) || online;
}

async function fromShell(url, error) {
  const saved = await caches.match(url, { ignoreVary: true });
  if (saved) return saved;
  throw error;
}

async function saveShell() {
  const page = await fetch(PAGE, { cache: "no-cache" });
  if (!page.ok) throw new Error(`The offline page answered ${page.status}`);
  const html = await page.clone().text();
  // Whole addresses, since a font can be named in both places below, and
  // addAll refuses a list with the same file twice.
  const absolute = (file, base) => new URL(file, base).href;
  const files = new Set(
    (html.match(/\/_next\/static\/[^"'\\\s<>)]+/g) ?? []).map((file) => absolute(file, page.url)),
  );

  for (const file of [...files].filter((name) => /\.css(\?|$)/.test(name))) {
    const css = await (await fetch(file)).text();
    for (const [, font] of css.matchAll(/url\(["']?([^"')]+\.woff2[^"')]*)/g)) {
      files.add(absolute(font, file));
    }
  }

  const cache = await caches.open(SHELL);
  await cache.addAll([...files]);
  await cache.put(PAGE, page);
}

const CACHE_NAME = "muzic-offline-v1";
const APP_SHELL_URL = "/";
const OFFLINE_API_PATHS = new Set([
  "/api/library",
  "/api/playlists",
  "/api/downloads",
  "/api/settings",
]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const response = await fetch(APP_SHELL_URL, { cache: "no-cache" });
      if (!response.ok) {
        throw new Error(`Could not cache app shell: ${response.status}`);
      }

      const html = await response.clone().text();
      await cache.put(APP_SHELL_URL, response);

      const assetUrls = new Set();
      for (const match of html.matchAll(/(?:src|href)=["']([^"']*\/_next\/static\/[^"']+)["']/g)) {
        const url = new URL(match[1], self.location.origin);
        if (url.origin === self.location.origin) assetUrls.add(url.href);
      }

      await Promise.all(
        [...assetUrls].map(async (url) => {
          try {
            await cache.add(url);
          } catch (error) {
            console.error("Could not precache app asset:", url, error);
          }
        }),
      );

      await Promise.all(
        [...OFFLINE_API_PATHS].map(async (path) => {
          try {
            await cache.add(path);
          } catch (error) {
            console.error("Could not precache offline data:", path, error);
          }
        }),
      );
    })(),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("muzic-offline-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone());
            await cache.put(APP_SHELL_URL, response.clone());
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match(request)) ?? (await cache.match(APP_SHELL_URL)) ?? Response.error();
        }),
    );
    return;
  }

  const isOfflineApi = OFFLINE_API_PATHS.has(url.pathname);
  const isStaticAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/covers/") ||
    url.pathname === "/logo.png" ||
    url.pathname === "/manifest.webmanifest";

  if (isOfflineApi) {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone());
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match(request)) ?? Response.error();
        }),
    );
    return;
  }

  if (isStaticAsset) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;

        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      }),
    );
  }
});

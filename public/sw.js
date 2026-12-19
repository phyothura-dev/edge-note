const STATIC_CACHE = "edge-note-static-v1";
const PAGES_CACHE = "edge-note-pages-v1";
const MAX_PAGE_CACHE_ENTRIES = 50;

async function trimPageCache() {
  const cache = await caches.open(PAGES_CACHE);
  const keys = await cache.keys();
  if (keys.length <= MAX_PAGE_CACHE_ENTRIES) return;
  const excess = keys.length - MAX_PAGE_CACHE_ENTRIES;
  await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
}

const PRECACHE_URLS = [
  "/favicon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE_URLS))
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
            .filter((key) => key !== STATIC_CACHE && key !== PAGES_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CLEAR_CACHE") {
    event.waitUntil(caches.delete(PAGES_CACHE));
  }
});

function isStaticAsset(url) {
  return (
    url.pathname.startsWith("/assets/") ||
    PRECACHE_URLS.includes(url.pathname) ||
    url.hostname === "fonts.googleapis.com" ||
    url.hostname === "fonts.gstatic.com"
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isGoogleFont =
    url.hostname === "fonts.googleapis.com" ||
    url.hostname === "fonts.gstatic.com";

  if (!isSameOrigin && !isGoogleFont) return;

  // Never intercept auth, API, MCP, or shared note endpoints with stale cache
  if (
    isSameOrigin &&
    (url.pathname === "/login" ||
      url.pathname === "/logout" ||
      url.pathname === "/mcp" ||
      url.pathname.startsWith("/api-") ||
      url.pathname.startsWith("/s/") ||
      url.pathname.startsWith("/raw/s/"))
  ) {
    return;
  }

  // Cache-first for Vite hashed assets, icons, and fonts
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  // Network-first for HTML navigations & React Router data requests
  if (request.mode === "navigate" || url.pathname.endsWith(".data") || url.pathname === "/__manifest") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (
            response &&
            response.ok &&
            !response.redirected &&
            !response.url.includes("/login")
          ) {
            const copy = response.clone();
            caches.open(PAGES_CACHE).then((cache) => cache.put(request, copy).then(() => trimPageCache()));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;

          // Fallback to cached app shell "/" for unvisited client navigations
          if (request.mode === "navigate") {
            const appShell = await caches.match("/");
            if (appShell) return appShell;
          }

          return new Response("Offline", {
            status: 503,
            statusText: "Service Unavailable",
            headers: { "Content-Type": "text/plain" },
          });
        })
    );
  }
});

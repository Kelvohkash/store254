const CACHE_VERSION = "store254-price-marketplace-v15";
const OFFLINE_URL = "/offline.html";
const PRECACHE_URLS = [
  "/",
  "/offline.html",
  "/styles/price-marketplace.css?v=20261226-v16-buyer-safety",
  "/scripts/price-marketplace.js?v=20261228-v18-product-comparison",
  "/styles/product-comparison.css?v=20261228-v2",
  "/scripts/storefront/comparison-templates.js?v=20261228-v2",
  "/scripts/storefront/comparison-specifications.js?v=20261228-v2",
  "/scripts/storefront/product-comparison.js?v=20261228-v2",
  "/scripts/kenya-location-search.js?v=20261223-v6",
  "/styles/kenya-location-search.css?v=20261223-v6",
  "/assets/store254Logo.webp",
  "/assets/background.webp",
  "/assets/store254Icon.webp"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_URLS.map(async (url) => {
          try {
            const response = await fetch(url, { cache: "reload" });
            if (response && response.ok) {
              await cache.put(url, response);
            }
          } catch {
            // Keep install resilient if an asset is temporarily unavailable.
          }
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

function isBypassPath(pathname) {
  return (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/sitemap") ||
    pathname === "/robots.txt" ||
    pathname === "/BingSiteAuth.xml" ||
    pathname === "/opensearch.xml" ||
    pathname === "/favicon.ico" ||
    pathname === "/sw.js"
  );
}

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith("/styles/") ||
    pathname.startsWith("/scripts/") ||
    pathname.startsWith("/assets/") ||
    pathname === "/manifest.webmanifest"
  );
}

function isProtectedAdminPath(pathname) {
  return pathname.startsWith("/admin") || pathname.startsWith("/super-admin");
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isBypassPath(url.pathname) || url.searchParams.has("_customer_login")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.ok && !isProtectedAdminPath(url.pathname)) {
            const cache = await caches.open(CACHE_VERSION);
            cache.put(request, networkResponse.clone()).catch(() => {});
          }
          return networkResponse;
        } catch {
          const offlineFallback = await caches.match(OFFLINE_URL);
          if (offlineFallback) return offlineFallback;
          const cachedPage = await caches.match(request);
          if (cachedPage) return cachedPage;
          if (!isProtectedAdminPath(url.pathname)) {
            const cachedShell = await caches.match("/");
            if (cachedShell) return cachedShell;
          }
          return new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
        }
      })()
    );
    return;
  }

  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(request);
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              cache.put(request, response.clone()).catch(() => {});
            }
            return response;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkFetch);
          return cached;
        }

        const fresh = await networkFetch;
        return fresh || new Response("", { status: 504 });
      })
    );
  }
});

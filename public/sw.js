/* eslint-disable no-restricted-globals */
/**
 * Yo Te Llevo — Unified PWA & Staff Offline Service Worker
 *
 * Works identically in installed PWA, production (yotellevo.cc), AND dev/preview:
 * - Caches ALL /_next/static/* JS/CSS/font/media chunks without arbitrary 32-entry eviction.
 * - Caches Admin & Employee dashboard HTML routes + RSC payloads for instant offline navigation & F5 reloads.
 * - NEVER intercepts Firestore, Firebase Auth, /api/* mutations, or non-GET requests (0 extra Firestore reads).
 * - Does not conflict with /firebase-messaging-sw.js (FCM uses its own push scope).
 */

const SW_VERSION = "v6";
const ASSETS_CACHE = "ytl-pwa-assets-v6";
const STAFF_PAGES_CACHE = "ytl-pwa-staff-pages-v6";
const SHELL_CACHE = "ytl-pwa-shell-v6";

const ACTIVE_CACHES = new Set([ASSETS_CACHE, STAFF_PAGES_CACHE, SHELL_CACHE]);

function isDevPreviewHost() {
  const host = (self.location && self.location.hostname) || "";
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.startsWith("ais-dev-") ||
    host.startsWith("ais-pre-")
  );
}

const PRECACHE_SHELL_URLS = [
  "/manifest.json",
  "/favicon.ico",
  "/icons/icon-192x192.png",
  "/icons/icon-512x512.png",
];

function isStaffPath(pathname) {
  return (
    pathname === "/admin/dashboard" ||
    pathname.startsWith("/admin/dashboard/") ||
    pathname === "/employee/dashboard" ||
    pathname.startsWith("/employee/dashboard/")
  );
}

function getStaffShellFallback(pathname) {
  if (pathname === "/admin/dashboard" || pathname.startsWith("/admin/dashboard/")) {
    return "/admin/dashboard";
  }
  if (pathname === "/employee/dashboard" || pathname.startsWith("/employee/dashboard/")) {
    return "/employee/dashboard";
  }
  return null;
}

function isStaticAsset(pathname) {
  return (
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/icons/") ||
    pathname === "/manifest.json" ||
    pathname === "/favicon.ico" ||
    /^\/logo[^/]*\.(png|svg|webp|ico)$/i.test(pathname)
  );
}

function isFontOrMedia(pathname) {
  return /\.(?:woff2?|ttf|otf|eot|png|jpe?g|webp|svg|ico|gif)$/i.test(pathname);
}

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error("sw-network-timeout"));
      }
    }, timeoutMs);

    fetch(request)
      .then((res) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(res);
        }
      })
      .catch((err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      });
  });
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_SHELL_URLS.map((url) =>
            fetch(url, { credentials: "same-origin" })
              .then((res) => {
                if (res && res.ok) return cache.put(url, res);
              })
              .catch(() => {})
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (!ACTIVE_CACHES.has(key)) {
              return caches.delete(key);
            }
            return Promise.resolve();
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }

  if (data.type === "YTL_CACHE_URLS" && Array.isArray(data.urls)) {
    const cacheName = data.cacheName === STAFF_PAGES_CACHE ? STAFF_PAGES_CACHE : ASSETS_CACHE;
    const urls = data.urls.filter((u) => typeof u === "string" && u.startsWith("/"));
    event.waitUntil(
      caches.open(cacheName).then(async (cache) => {
        const batchSize = 6;
        for (let i = 0; i < urls.length; i += batchSize) {
          const batch = urls.slice(i, i + batchSize);
          await Promise.allSettled(
            batch.map(async (url) => {
              try {
                const res = await fetch(url, { credentials: "same-origin" });
                if (res && res.ok) {
                  await cache.put(url, res.clone());
                }
              } catch {
                // Ignore individual fetch errors
              }
            })
          );
        }
      })
    );
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Never intercept non-GET requests (POST/PUT/DELETE/etc.)
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Never intercept cross-origin requests (Firestore, Firebase Auth, analytics, external APIs)
  if (url.origin !== self.location.origin) return;

  // Never intercept Next.js dev/preview servers (prevents stale Turbopack chunks & slow compiles)
  if (isDevPreviewHost()) return;

  const { pathname } = url;

  // Never intercept API routes, auth callbacks, Next.js dev HMR, or public Next.js RSC payloads
  const isPublicRsc =
    !isStaffPath(pathname) &&
    (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc"));

  if (
    isPublicRsc ||
    pathname.startsWith("/api/") ||
    pathname.includes("webpack-hmr") ||
    pathname.includes("hot-update") ||
    pathname === "/sw.js" ||
    pathname === "/firebase-messaging-sw.js"
  ) {
    return;
  }

  // 1. Next.js static chunks, CSS, media, and PWA icons:
  //    Try cache immediately when offline; online use NetworkFirst for dev-mutable paths or StaleWhileRevalidate for hashed chunks.
  if (isStaticAsset(pathname)) {
    const isTurbopackDevChunk = pathname.includes("._.");
    const isHashedProdChunk =
      !isTurbopackDevChunk &&
      pathname.startsWith("/_next/static/") &&
      /[-.][a-f0-9]{8,}\.(?:js|css|woff2?|png|svg|webp)$/i.test(pathname);

    if (isHashedProdChunk) {
      // Hashed production bundles are immutable: serve instantly from cache and update if missing
      event.respondWith(
        caches.open(ASSETS_CACHE).then(async (cache) => {
          const cached = await cache.match(request, { ignoreSearch: false });
          if (cached) return cached;
          try {
            const networkRes = await fetch(request);
            if (networkRes && networkRes.ok) {
              cache.put(request, networkRes.clone()).catch(() => {});
            }
            return networkRes;
          } catch {
            const fallback = await cache.match(pathname);
            if (fallback) return fallback;
            return new Response("", { status: 504, statusText: "Offline" });
          }
        })
      );
      return;
    }

    // Non-hashed static assets (including Next.js / Turbopack dev chunks):
    // Offline -> instant cache hit; Online -> NetworkFirst (12s timeout to allow fresh compiles) -> Cache fallback
    event.respondWith(
      caches.open(ASSETS_CACHE).then(async (cache) => {
        if (self.navigator && self.navigator.onLine === false) {
          const exact = await cache.match(request);
          if (exact) return exact;
          const byPath = await cache.match(pathname);
          if (byPath) return byPath;
          const fromShell = await caches.match(request);
          if (fromShell) return fromShell;
          return new Response("", { status: 504, statusText: "Offline" });
        }
        try {
          const networkRes = await fetchWithTimeout(request, 12000);
          if (networkRes && networkRes.ok) {
            cache.put(request, networkRes.clone()).catch(() => {});
            // Also index by pathname without query string so ?v=... cache-busters still resolve offline
            if (url.search) {
              cache.put(pathname, networkRes.clone()).catch(() => {});
            }
          }
          return networkRes;
        } catch {
          const exact = await cache.match(request);
          if (exact) return exact;
          const byPath = await cache.match(pathname);
          if (byPath) return byPath;
          const fromShell = await caches.match(request);
          if (fromShell) return fromShell;
          return new Response("", { status: 504, statusText: "Offline" });
        }
      })
    );
    return;
  }

  // 2. Staff Dashboard pages (/admin/dashboard/* and /employee/dashboard/*):
  //    Handles BOTH full document navigations (F5 reload, PWA launch) AND Next.js RSC fetches!
  if (isStaffPath(pathname)) {
    const isRscRequest =
      request.headers.get("RSC") === "1" || url.searchParams.has("_rsc");

    event.respondWith(
      caches.open(STAFF_PAGES_CACHE).then(async (cache) => {
        try {
          if (self.navigator && self.navigator.onLine === false) {
            throw new Error("sw-offline");
          }
          // Generous 20s online timeout prevents serving stale HTML on slow mobile connections
          const networkRes = await fetchWithTimeout(request, 20000);
          if (networkRes && networkRes.ok) {
            // Only overwrite HTML cache with real HTML responses (never overwrite HTML with RSC text/x-component!)
            const contentType = networkRes.headers.get("content-type") || "";
            if (isRscRequest) {
              cache.put(request, networkRes.clone()).catch(() => {});
            } else if (contentType.includes("text/html")) {
              cache.put(pathname, networkRes.clone()).catch(() => {});
            }
          }
          return networkRes;
        } catch (err) {
          if (isRscRequest) {
            const exactRsc = await cache.match(request);
            if (exactRsc) return exactRsc;
            const isLikelyOffline =
              (self.navigator && self.navigator.onLine === false) ||
              (err && err.message !== "sw-network-timeout");
            if (isLikelyOffline && event.clientId) {
              self.clients
                .get(event.clientId)
                .then((client) => {
                  if (client) {
                    client.postMessage({
                      type: "YTL_OFFLINE_RSC_FAILED",
                      pathname,
                    });
                  }
                })
                .catch(() => {});
            }
            return new Response("", { status: 503, statusText: "Offline RSC" });
          }

          // Document navigation offline:
          // 1) Try exact cached HTML for this route
          const exactPage = await cache.match(pathname);
          if (exactPage) return exactPage;

          // 2) Fallback to the cached dashboard root shell (/admin/dashboard or /employee/dashboard)
          //    whose client layout mounts the requested pathname via OfflineDashboardViewport!
          const shellRoute = getStaffShellFallback(pathname);
          if (shellRoute) {
            const shellPage = await cache.match(shellRoute);
            if (shellPage) return shellPage;
          }

          // 3) Final fallback to /offline if cached
          const offlinePage = await caches.match("/offline");
          if (offlinePage) return offlinePage;

          return new Response(
            "<!doctype html><html lang='es'><meta charset='utf-8'><title>Sin conexión</title><body style='font-family:sans-serif;padding:2rem;text-align:center'><h2>Sin conexión</h2><p>Volvé al panel cuando tengas señal para completar la descarga offline.</p></body></html>",
            { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        }
      })
    );
    return;
  }

  // 3. Public navigations & /offline page: NetworkFirst with cached /offline fallback
  if (request.mode === "navigate") {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        try {
          const networkRes = await fetchWithTimeout(request, 15000);
          if (networkRes && networkRes.ok && (pathname === "/" || pathname === "/offline" || pathname === "/login")) {
            cache.put(pathname, networkRes.clone()).catch(() => {});
          }
          return networkRes;
        } catch {
          const cachedExact = await cache.match(pathname);
          if (cachedExact) return cachedExact;
          const offlinePage = await cache.match("/offline");
          if (offlinePage) return offlinePage;
          return new Response("Sin conexión", { status: 503 });
        }
      })
    );
    return;
  }

  // 4. Same-origin fonts & local images (best-effort cache fallback)
  if (isFontOrMedia(pathname)) {
    event.respondWith(
      caches.open(ASSETS_CACHE).then(async (cache) => {
        try {
          const networkRes = await fetch(request);
          if (networkRes && networkRes.ok) {
            cache.put(request, networkRes.clone()).catch(() => {});
          }
          return networkRes;
        } catch {
          const cached = await cache.match(request);
          if (cached) return cached;
          return new Response("", { status: 504 });
        }
      })
    );
  }
});

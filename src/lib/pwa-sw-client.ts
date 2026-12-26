"use client";

import { getStaffRoutesForScope, type StaffDashboardScope } from "@/lib/offline-nav-utils";
import {
  PWA_ASSETS_CACHE_NAME,
  PWA_STAFF_PAGES_CACHE_NAME,
  extractNextStaticAssetUrls,
  isStaffOfflineCacheableAsset,
} from "@/lib/pwa-cache-utils";

let swRegisterPromise: Promise<ServiceWorkerRegistration | null> | null = null;

function isDevOrPreviewRuntime(): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  if (typeof window === "undefined") return false;
  const host = window.location.hostname || "";
  return host === "localhost" || host === "127.0.0.1" || host.startsWith("ais-dev-");
}

/**
 * Registers our unified PWA & Staff Offline Service Worker (`/sw.js`) on scope `/` in production.
 * In development/preview, actively unregisters any stale `/sw.js` and clears old caches so
 * Turbopack/Next.js dev chunks never collide with stale cached bundles.
 */
export function ensurePwaServiceWorkerRegistered(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return Promise.resolve(null);
  }

  if (isDevOrPreviewRuntime()) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        for (const reg of regs) {
          const scriptUrl = reg.active?.scriptURL || reg.installing?.scriptURL || reg.waiting?.scriptURL || "";
          if (scriptUrl.endsWith("/sw.js")) {
            reg.unregister().catch(() => {});
          }
        }
      })
      .catch(() => {});

    if ("caches" in window) {
      window.caches
        .keys()
        .then((keys) => {
          for (const key of keys) {
            if (key.startsWith("ytl-pwa-")) {
              window.caches.delete(key).catch(() => {});
            }
          }
        })
        .catch(() => {});
    }
    return Promise.resolve(null);
  }

  if (swRegisterPromise) return swRegisterPromise;

  swRegisterPromise = navigator.serviceWorker
    .register("/sw.js", { scope: "/", updateViaCache: "none" })
    .then((reg) => {
      if (reg.waiting) {
        reg.waiting.postMessage({ type: "SKIP_WAITING" });
      }
      reg.addEventListener("updatefound", () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (installing.state === "installed" && navigator.serviceWorker.controller) {
            installing.postMessage({ type: "SKIP_WAITING" });
          }
        });
      });
      return reg;
    })
    .catch((err) => {
      console.warn("[PWA SW] Registration skipped:", err);
      swRegisterPromise = null;
      return null;
    });

  return swRegisterPromise;
}

/**
 * Collects all `/_next/static/*` JS/CSS/font URLs loaded by the current window so far
 * (including every dynamically imported page & nested dialog chunk!).
 */
function collectLoadedStaticAssetsFromPerformance(): string[] {
  if (typeof window === "undefined" || typeof performance === "undefined") return [];
  const origin = window.location.origin;
  const found = new Set<string>();

  try {
    const entries = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    for (const entry of entries) {
      if (!entry?.name) continue;
      if (!entry.name.startsWith(origin)) continue;
      const rel = entry.name.slice(origin.length);
      const pathnameOnly = rel.split("?")[0];
      if (isStaffOfflineCacheableAsset(pathnameOnly)) {
        found.add(rel);
      }
    }
  } catch {
    // Ignore performance API issues
  }

  // Also inspect current document <script> and <link> tags
  try {
    document.querySelectorAll("script[src], link[href]").forEach((el) => {
      const raw = el.getAttribute("src") || el.getAttribute("href") || "";
      if (!raw) return;
      let rel = raw;
      if (raw.startsWith(origin)) {
        rel = raw.slice(origin.length);
      }
      if (rel.startsWith("/")) {
        const pathnameOnly = rel.split("?")[0];
        if (isStaffOfflineCacheableAsset(pathnameOnly)) {
          found.add(rel);
        }
      }
    });
  } catch {
    // Ignore DOM query issues
  }

  return Array.from(found);
}

/**
 * Persistently caches ALL staff dashboard route HTMLs + EVERY discovered `/_next/static/*`
 * JS/CSS/font bundle into Cache Storage so that:
 * 1) Switching sections offline works even after a hard F5 reload or cold PWA launch.
 * 2) Nested dynamic components (modals, charts, scanners) resolve from Cache Storage with 0 network.
 */
export async function warmStaffPwaCache(
  scope: StaffDashboardScope,
  onProgress?: (current: number, total: number, label: string) => void
): Promise<{ cachedPages: number; cachedAssets: number }> {
  if (typeof window === "undefined" || !navigator.onLine) {
    return { cachedPages: 0, cachedAssets: 0 };
  }

  // Ensure SW is registered first (non-blocking cap of 2s so restricted preview frames never stall)
  await Promise.race([
    ensurePwaServiceWorkerRegistered(),
    new Promise((resolve) => setTimeout(resolve, 2000)),
  ]);

  if (!("caches" in window)) {
    return { cachedPages: 0, cachedAssets: 0 };
  }

  const origin = window.location.origin;
  const routes = [...getStaffRoutesForScope(scope), "/offline"];
  const discoveredAssets = new Set<string>(collectLoadedStaticAssetsFromPerformance());

  let cachedPages = 0;
  let cachedAssets = 0;

  try {
    const pagesCache = await window.caches.open(PWA_STAFF_PAGES_CACHE_NAME);
    const assetsCache = await window.caches.open(PWA_ASSETS_CACHE_NAME);

    // Step A: Fetch and persist every dashboard route HTML + extract its static chunk URLs
    const routeBatchSize = 4;
    let processedRoutes = 0;
    const totalRouteSteps = routes.length;

    for (let i = 0; i < routes.length; i += routeBatchSize) {
      if (!navigator.onLine) break;
      const batch = routes.slice(i, i + routeBatchSize);

      await Promise.allSettled(
        batch.map(async (route) => {
          try {
            const res = await fetch(route, {
              credentials: "same-origin",
              headers: { Accept: "text/html" },
            });
            if (res && res.ok) {
              const contentType = res.headers.get("content-type") || "";
              if (contentType.includes("text/html")) {
                await pagesCache.put(route, res.clone());
                cachedPages++;
                const html = await res.text();
                for (const assetUrl of extractNextStaticAssetUrls(html, origin)) {
                  discoveredAssets.add(assetUrl);
                }
              }
            }
          } catch {
            // Skip unreachable route gracefully
          } finally {
            processedRoutes++;
            onProgress?.(
              processedRoutes,
              totalRouteSteps + 1,
              `Caché PWA (${processedRoutes}/${totalRouteSteps})`
            );
          }
        })
      );
    }

    // Re-scan Performance entries right after route & module loads to catch any late chunks
    for (const url of collectLoadedStaticAssetsFromPerformance()) {
      discoveredAssets.add(url);
    }

    // Step B: Persist every discovered static JS/CSS/font chunk into Cache Storage
    const assetUrls = Array.from(discoveredAssets);
    const assetBatchSize = 8;
    for (let i = 0; i < assetUrls.length; i += assetBatchSize) {
      if (!navigator.onLine) break;
      const batch = assetUrls.slice(i, i + assetBatchSize);
      await Promise.allSettled(
        batch.map(async (assetUrl) => {
          try {
            const existing = await assetsCache.match(assetUrl);
            if (existing) {
              cachedAssets++;
              return;
            }
            const res = await fetch(assetUrl, { credentials: "same-origin" });
            if (res && res.ok) {
              await assetsCache.put(assetUrl, res.clone());
              const pathnameOnly = assetUrl.split("?")[0];
              if (pathnameOnly !== assetUrl) {
                await assetsCache.put(pathnameOnly, res.clone());
              }
              cachedAssets++;
            }
          } catch {
            // Skip individual asset errors gracefully
          }
        })
      );
    }

    onProgress?.(totalRouteSteps + 1, totalRouteSteps + 1, `Caché PWA lista (${cachedAssets} archivos)`);
  } catch (err) {
    console.warn("[PWA Cache] Warm-up error:", err);
  }

  return { cachedPages, cachedAssets };
}

/**
 * Clears cached staff dashboard HTML pages when an admin wipes local offline data.
 */
export async function clearStaffPwaPageCache(): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window)) return;
  try {
    await window.caches.delete(PWA_STAFF_PAGES_CACHE_NAME);
  } catch {
    // Ignore cache delete errors
  }
}

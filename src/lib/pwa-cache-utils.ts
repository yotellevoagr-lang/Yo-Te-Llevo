/**
 * Pure utilities for Staff Offline PWA caching, static asset discovery,
 * and unified download+preload progress calculation.
 */

export const PWA_ASSETS_CACHE_NAME = "ytl-pwa-assets-v3";
export const PWA_STAFF_PAGES_CACHE_NAME = "ytl-pwa-staff-pages-v3";

const STATIC_ASSET_REGEX =
  /(?:src|href)=["']((?:https?:\/\/[^"']+)?\/_next\/static\/[^"'?#]+(?:\?[^"']*)?)["']/gi;

const INLINE_CHUNK_REGEX =
  /["'](\/_next\/static\/(?:chunks|css|media)\/[^"'\\]+)["']/gi;

/**
 * Extracts deduplicated same-origin `/_next/static/*` asset URLs from an HTML document.
 */
export function extractNextStaticAssetUrls(html: string, origin = ""): string[] {
  if (!html) return [];
  const found = new Set<string>();

  const normalize = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (trimmed.startsWith("/_next/static/")) {
      found.add(trimmed);
      return;
    }
    if (origin && trimmed.startsWith(`${origin}/_next/static/`)) {
      found.add(trimmed.slice(origin.length));
    }
  };

  let match: RegExpExecArray | null;
  STATIC_ASSET_REGEX.lastIndex = 0;
  while ((match = STATIC_ASSET_REGEX.exec(html)) !== null) {
    if (match[1]) normalize(match[1]);
  }

  INLINE_CHUNK_REGEX.lastIndex = 0;
  while ((match = INLINE_CHUNK_REGEX.exec(html)) !== null) {
    if (match[1]) normalize(match[1]);
  }

  return Array.from(found);
}

/**
 * Returns true if a URL pathname is a static Next.js or PWA shell asset safe to cache persistently.
 */
export function isStaffOfflineCacheableAsset(pathname: string): boolean {
  if (!pathname) return false;
  if (pathname.startsWith("/_next/static/")) return true;
  if (pathname.startsWith("/icons/")) return true;
  if (pathname === "/manifest.json" || pathname === "/favicon.ico") return true;
  if (/^\/logo[^/]*\.(png|svg|webp|ico)$/i.test(pathname)) return true;
  return false;
}

/**
 * Returns true if a URL pathname belongs to the Admin or Employee dashboards.
 */
export function isStaffDashboardPath(pathname: string): boolean {
  return (
    pathname === "/admin/dashboard" ||
    pathname.startsWith("/admin/dashboard/") ||
    pathname === "/employee/dashboard" ||
    pathname.startsWith("/employee/dashboard/")
  );
}

/**
 * Returns the root shell route for a staff dashboard path, or null for non-staff routes.
 */
export function getStaffFallbackShellRoute(pathname: string): string | null {
  if (pathname === "/admin/dashboard" || pathname.startsWith("/admin/dashboard/")) {
    return "/admin/dashboard";
  }
  if (pathname === "/employee/dashboard" || pathname.startsWith("/employee/dashboard/")) {
    return "/employee/dashboard";
  }
  return null;
}

export type OfflineDownloadPhase = "data" | "modules" | "pwa_cache";

/**
 * Maps three sequential download phases onto a single monotonic 0..100 progress bar:
 * - data: 0% -> 50%
 * - modules (JS page & dialog bundles): 50% -> 82%
 * - pwa_cache (HTML + static chunks in Cache Storage): 82% -> 100%
 */
export function computeUnifiedDownloadPercent(
  phase: OfflineDownloadPhase,
  current: number,
  total: number
): number {
  const safeTotal = Math.max(1, total);
  const ratio = Math.max(0, Math.min(1, current / safeTotal));

  if (phase === "data") {
    return Math.round(ratio * 50);
  }
  if (phase === "modules") {
    return Math.round(50 + ratio * 32);
  }
  return Math.round(82 + ratio * 18);
}

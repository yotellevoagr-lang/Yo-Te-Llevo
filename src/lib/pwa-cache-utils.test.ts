import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  extractNextStaticAssetUrls,
  isStaffOfflineCacheableAsset,
  isStaffDashboardPath,
  getStaffFallbackShellRoute,
  computeUnifiedDownloadPercent,
} from "./pwa-cache-utils";

describe("pwa-cache-utils", () => {
  it("extracts and deduplicates /_next/static JS, CSS, and font URLs from HTML", () => {
    const html = `
      <html>
        <head>
          <link rel="stylesheet" href="/_next/static/css/app.css" />
          <script src="/_next/static/chunks/webpack-123.js"></script>
          <script src="https://yotellevo.cc/_next/static/chunks/main-abc.js"></script>
          <script src="/_next/static/chunks/webpack-123.js"></script>
          <script src="https://external.example.com/_next/static/chunks/nope.js"></script>
        </head>
        <body>
          <script>self.__next_f.push([1,"/_next/static/chunks/page-xyz.js"])</script>
        </body>
      </html>
    `;
    const urls = extractNextStaticAssetUrls(html, "https://yotellevo.cc");
    assert.deepEqual(urls, [
      "/_next/static/css/app.css",
      "/_next/static/chunks/webpack-123.js",
      "/_next/static/chunks/main-abc.js",
      "/_next/static/chunks/page-xyz.js",
    ]);
  });

  it("identifies cacheable static PWA assets vs API/dynamic paths", () => {
    assert.equal(isStaffOfflineCacheableAsset("/_next/static/chunks/app/admin/page.js"), true);
    assert.equal(isStaffOfflineCacheableAsset("/_next/static/css/main.css"), true);
    assert.equal(isStaffOfflineCacheableAsset("/icons/icon-192x192.png"), true);
    assert.equal(isStaffOfflineCacheableAsset("/manifest.json"), true);
    assert.equal(isStaffOfflineCacheableAsset("/logo-ytl.png"), true);
    assert.equal(isStaffOfflineCacheableAsset("/api/chat"), false);
    assert.equal(isStaffOfflineCacheableAsset("/admin/dashboard"), false);
  });

  it("detects staff dashboard paths and resolves fallback shell routes", () => {
    assert.equal(isStaffDashboardPath("/admin/dashboard"), true);
    assert.equal(isStaffDashboardPath("/admin/dashboard/reservations"), true);
    assert.equal(isStaffDashboardPath("/employee/dashboard/trips"), true);
    assert.equal(isStaffDashboardPath("/tours"), false);

    assert.equal(getStaffFallbackShellRoute("/admin/dashboard/reservations"), "/admin/dashboard");
    assert.equal(getStaffFallbackShellRoute("/employee/dashboard/tickets"), "/employee/dashboard");
    assert.equal(getStaffFallbackShellRoute("/login"), null);
  });

  it("computes monotonic unified progress percentages across all 3 download phases", () => {
    assert.equal(computeUnifiedDownloadPercent("data", 0, 10), 0);
    assert.equal(computeUnifiedDownloadPercent("data", 10, 10), 50);
    assert.equal(computeUnifiedDownloadPercent("modules", 0, 21), 50);
    assert.equal(computeUnifiedDownloadPercent("modules", 21, 21), 82);
    assert.equal(computeUnifiedDownloadPercent("pwa_cache", 0, 21), 82);
    assert.equal(computeUnifiedDownloadPercent("pwa_cache", 21, 21), 100);
  });
});

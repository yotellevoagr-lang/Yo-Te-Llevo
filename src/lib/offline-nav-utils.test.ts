import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_DASHBOARD_ROUTES,
  EMPLOYEE_DASHBOARD_ROUTES,
  normalizeDashboardPath,
  isSupportedOfflineStaffRoute,
  resolveOfflineViewportTarget,
  shouldInterceptOfflineDashboardLink,
} from "./offline-nav-utils";

describe("offline-nav-utils", () => {
  it("normalizes relative paths, trailing slashes, and query strings cleanly", () => {
    assert.equal(normalizeDashboardPath("/admin/dashboard/reservations/"), "/admin/dashboard/reservations");
    assert.equal(
      normalizeDashboardPath("/admin/dashboard/reservations?trip=123#top"),
      "/admin/dashboard/reservations"
    );
    assert.equal(
      normalizeDashboardPath("https://yotellevo.cc/employee/dashboard/tickets"),
      "/employee/dashboard/tickets"
    );
    assert.equal(normalizeDashboardPath("#section"), null);
    assert.equal(normalizeDashboardPath("mailto:test@example.com"), null);
  });

  it("matches all supported admin and employee dashboard routes and rejects cross-scope or public routes", () => {
    assert.equal(ADMIN_DASHBOARD_ROUTES.length, 21);
    assert.equal(EMPLOYEE_DASHBOARD_ROUTES.length, 11);

    assert.equal(
      isSupportedOfflineStaffRoute("admin", "/admin/dashboard/reservations"),
      "/admin/dashboard/reservations"
    );
    assert.equal(isSupportedOfflineStaffRoute("admin", "/employee/dashboard/tickets"), null);
    assert.equal(isSupportedOfflineStaffRoute("admin", "/tours"), null);

    assert.equal(
      isSupportedOfflineStaffRoute("employee", "/employee/dashboard/passengers?q=juan"),
      "/employee/dashboard/passengers"
    );
    assert.equal(isSupportedOfflineStaffRoute("employee", "/admin/dashboard/billing"), null);
  });

  it("intercepts internal dashboard links ONLY when offline and not opening a new tab", () => {
    // Online: never intercept (let normal Next.js router work)
    assert.equal(
      shouldInterceptOfflineDashboardLink({
        scope: "admin",
        isOnline: true,
        href: "/admin/dashboard/reservations",
      }),
      null
    );

    // Offline: intercept supported dashboard route
    assert.equal(
      shouldInterceptOfflineDashboardLink({
        scope: "admin",
        isOnline: false,
        href: "/admin/dashboard/reservations",
      }),
      "/admin/dashboard/reservations"
    );

    // Offline with target="_blank" or modified click (Ctrl+click): do not intercept
    assert.equal(
      shouldInterceptOfflineDashboardLink({
        scope: "admin",
        isOnline: false,
        href: "/admin/dashboard/reservations",
        target: "_blank",
      }),
      null
    );
    assert.equal(
      shouldInterceptOfflineDashboardLink({
        scope: "admin",
        isOnline: false,
        href: "/admin/dashboard/reservations",
        isModifiedClick: true,
      }),
      null
    );

    // Offline external or public site link: do not intercept into admin viewport
    assert.equal(
      shouldInterceptOfflineDashboardLink({
        scope: "admin",
        isOnline: false,
        href: "/",
      }),
      null
    );
  });

  it("mounts offline component when clicking another section even after pushState mutates URL", () => {
    // User started on /reservations, went offline, and clicked /employees
    assert.deepEqual(
      resolveOfflineViewportTarget({
        offlinePath: "/admin/dashboard/employees",
        mountedChildrenRoute: "/admin/dashboard/reservations",
      }),
      { mode: "offline_component", route: "/admin/dashboard/employees" }
    );

    // User clicks back to the originally mounted /reservations page -> reuse {children}
    assert.deepEqual(
      resolveOfflineViewportTarget({
        offlinePath: "/admin/dashboard/reservations",
        mountedChildrenRoute: "/admin/dashboard/reservations",
      }),
      { mode: "children" }
    );

    // Online normal navigation (offlinePath is null) -> reuse {children}
    assert.deepEqual(
      resolveOfflineViewportTarget({
        offlinePath: null,
        mountedChildrenRoute: "/admin/dashboard/reservations",
      }),
      { mode: "children" }
    );
  });
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAdminSectionShortcuts,
  buildEmployeeSectionShortcuts,
  buildShortcutHref,
  searchNavAndShortcuts,
  type SearchableAdminNavItem,
} from "./admin-nav-utils";
import {
  DEFAULT_EMPLOYEE_TIER_PERMISSIONS,
  FULL_ADMIN_TRIP_PERMISSIONS,
} from "./employee-permissions";

const SAMPLE_ADMIN_NAV: SearchableAdminNavItem[] = [
  { href: "/admin/dashboard", label: "Panel Principal", group: "operacion", keywords: ["inicio"] },
  { href: "/admin/dashboard/trips", label: "Viajes", group: "operacion", keywords: ["tours"] },
  { href: "/admin/dashboard/reservations", label: "Reservas", group: "operacion", keywords: ["asientos"] },
  { href: "/admin/dashboard/passengers", label: "Pasajeros", group: "operacion", keywords: ["dni"] },
  { href: "/admin/dashboard/employees", label: "Empleados", group: "sistema", keywords: ["staff"] },
  { href: "/admin/dashboard/settings", label: "Configuración", group: "sistema", keywords: ["ajustes"] },
];

test("searchNavAndShortcuts finds specific settings inside Configuración with deep-link highlight targets", () => {
  const shortcuts = buildAdminSectionShortcuts({});
  const result = searchNavAndShortcuts(SAMPLE_ADMIN_NAV, shortcuts, "puntos embarque");

  assert.ok(result.shortcuts.length >= 1);
  assert.equal(result.shortcuts[0].id, "adm-set-boarding");
  assert.equal(result.shortcuts[0].sectionHref, "/admin/dashboard/settings");
  assert.equal(
    buildShortcutHref(result.shortcuts[0]),
    "/admin/dashboard/settings?notifHighlight=settings%3Aboarding-points"
  );
});

test("searchNavAndShortcuts strictly excludes shortcuts whose parent section is hidden by configuration", () => {
  const shortcuts = buildAdminSectionShortcuts({ showBilling: true });
  // SAMPLE_ADMIN_NAV does NOT include /admin/dashboard/billing
  const resultHidden = searchNavAndShortcuts(SAMPLE_ADMIN_NAV, shortcuts, "factura afip");
  assert.equal(resultHidden.shortcuts.length, 0);

  const navWithBilling: SearchableAdminNavItem[] = [
    ...SAMPLE_ADMIN_NAV,
    { href: "/admin/dashboard/billing", label: "Facturación ARCA", group: "finanzas", keywords: ["afip"] },
  ];
  const resultVisible = searchNavAndShortcuts(navWithBilling, shortcuts, "factura afip");
  assert.equal(resultVisible.shortcuts.length, 1);
  assert.equal(resultVisible.shortcuts[0].sectionHref, "/admin/dashboard/billing");
});

test("buildEmployeeSectionShortcuts respects employee tier permissions and module visibility", () => {
  const employeeVisibleNav: SearchableAdminNavItem[] = [
    { href: "/employee/dashboard", label: "Panel", keywords: ["inicio"] },
    { href: "/employee/dashboard/trips", label: "Viajes", keywords: ["tours"] },
    { href: "/employee/dashboard/reservations", label: "Reservas", keywords: ["ventas"] },
    { href: "/employee/dashboard/passengers", label: "Pasajeros", keywords: ["dni"] },
    { href: "/employee/dashboard/settings", label: "Configuración", keywords: ["perfil"] },
    // Community and Benefits intentionally hidden by featureVisibility
  ];

  const commonShortcuts = buildEmployeeSectionShortcuts({
    perms: DEFAULT_EMPLOYEE_TIER_PERMISSIONS.common,
    devFlags: { coordinatorCheckinLink: false },
  });

  // Common employee should NOT see internal costs or hidden community/benefits shortcuts
  assert.equal(
    searchNavAndShortcuts(employeeVisibleNav, commonShortcuts, "costos internos").shortcuts.length,
    0
  );
  assert.equal(
    searchNavAndShortcuts(employeeVisibleNav, commonShortcuts, "cupones").shortcuts.length,
    0
  );
  // Common employee SHOULD find password / 2FA settings and jubilados
  const passSearch = searchNavAndShortcuts(employeeVisibleNav, commonShortcuts, "contraseña");
  assert.equal(passSearch.shortcuts.length, 1);
  assert.equal(passSearch.shortcuts[0].highlightTarget, "emp-password");

  // Total employee SHOULD find internal costs and global policy
  const totalShortcuts = buildEmployeeSectionShortcuts({
    perms: FULL_ADMIN_TRIP_PERMISSIONS,
    devFlags: { coordinatorCheckinLink: true },
  });
  const costSearch = searchNavAndShortcuts(employeeVisibleNav, totalShortcuts, "costos internos");
  assert.equal(costSearch.shortcuts.length, 1);
  assert.equal(costSearch.shortcuts[0].id, "emp-trips-costs");

  const checkinSearch = searchNavAndShortcuts(employeeVisibleNav, totalShortcuts, "check-in qr");
  assert.equal(checkinSearch.shortcuts.length, 1);
  assert.equal(checkinSearch.shortcuts[0].id, "emp-res-checkin");
});

test("searchNavAndShortcuts handles accents and multi-word queries across titles and keywords", () => {
  const shortcuts = buildAdminSectionShortcuts({});
  const res = searchNavAndShortcuts(SAMPLE_ADMIN_NAV, shortcuts, "habitacion triple");
  assert.ok(res.shortcuts.some((s) => s.id === "adm-set-rooms"));

  const planes = searchNavAndShortcuts(SAMPLE_ADMIN_NAV, shortcuts, "micros semicama");
  assert.ok(planes.shortcuts.some((s) => s.id === "adm-set-vehicles"));
});

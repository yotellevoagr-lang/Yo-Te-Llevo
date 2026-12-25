import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_EMPLOYEE_TIER_PERMISSIONS,
  FULL_ADMIN_TRIP_PERMISSIONS,
  applyTripPermissionsOnSave,
  getEmployeeAccessLevel,
  hasAnyRestrictedTripFormPermission,
  resolveEffectiveEmployeePermissions,
  resolveEmployeeTierPermissions,
  validatePassengerRequiredFields,
} from "./employee-permissions";
import type { Tour } from "./types";

test("getEmployeeAccessLevel defaults to common when missing or unrecognized", () => {
  assert.equal(getEmployeeAccessLevel(null), "common");
  assert.equal(getEmployeeAccessLevel({}), "common");
  assert.equal(getEmployeeAccessLevel({ accessLevel: "common" }), "common");
  assert.equal(getEmployeeAccessLevel({ accessLevel: "total" }), "total");
});

test("resolveEffectiveEmployeePermissions gives admin full access regardless of config", () => {
  const perms = resolveEffectiveEmployeePermissions(
    "admin",
    { accessLevel: "common" },
    {
      employeeTierPermissions: {
        common: { ...DEFAULT_EMPLOYEE_TIER_PERMISSIONS.common, canEditTripGallery: false },
        total: { ...DEFAULT_EMPLOYEE_TIER_PERMISSIONS.total, canEditTripPrices: false },
      },
    }
  );
  assert.deepEqual(perms, FULL_ADMIN_TRIP_PERMISSIONS);
  assert.equal(hasAnyRestrictedTripFormPermission(perms), false);
});

test("resolveEffectiveEmployeePermissions respects granular common vs total defaults", () => {
  const commonPerms = resolveEffectiveEmployeePermissions("employee", { accessLevel: "common" }, null);
  assert.equal(commonPerms.canEditTripPrices, false);
  assert.equal(commonPerms.canEditTripCosts, false);
  assert.equal(commonPerms.canEditTripVisibility, false);
  assert.equal(commonPerms.canEditTripTransport, true);
  assert.equal(commonPerms.canEditTripGallery, true);
  assert.equal(commonPerms.canEditTripTicketInfo, true);
  assert.equal(commonPerms.canDeleteTrips, false);
  assert.equal(hasAnyRestrictedTripFormPermission(commonPerms), true);

  const totalPerms = resolveEffectiveEmployeePermissions("employee", { accessLevel: "total" }, null);
  assert.deepEqual(totalPerms, FULL_ADMIN_TRIP_PERMISSIONS);
  assert.equal(hasAnyRestrictedTripFormPermission(totalPerms), false);
});

test("resolveEffectiveEmployeePermissions honors admin overrides per tier and ignores legacy keys safely", () => {
  const settings = {
    employeeTierPermissions: {
      common: {
        ...DEFAULT_EMPLOYEE_TIER_PERMISSIONS.common,
        canEditTripPrices: true,
        canEditTripCosts: false,
      },
      total: {
        ...DEFAULT_EMPLOYEE_TIER_PERMISSIONS.total,
        canEditTripCosts: false,
        canDeleteTrips: false,
      },
    },
  };

  const common = resolveEffectiveEmployeePermissions("employee", { accessLevel: "common" }, settings);
  assert.equal(common.canEditTripPrices, true);
  assert.equal(common.canEditTripCosts, false);

  const total = resolveEffectiveEmployeePermissions("employee", { accessLevel: "total" }, settings);
  assert.equal(total.canEditTripCosts, false);
  assert.equal(total.canDeleteTrips, false);
  assert.equal(total.canEditTripPrices, true);
});

test("resolveEmployeeTierPermissions fills legacy or partial saved configs with safe defaults", () => {
  const resolved = resolveEmployeeTierPermissions({
    common: { canViewTrips: true, canCreateTrips: false } as any,
  });
  assert.equal(resolved.common.canEditTripPrices, false);
  assert.equal(resolved.common.canEditTripGallery, true);
  assert.equal(resolved.total.canEditTripCosts, true);
});

test("applyTripPermissionsOnSave preserves locked fields when editing an existing trip", () => {
  const originalTour: Tour = {
    id: "tour-1",
    destination: "Bariloche",
    date: new Date("2026-08-10"),
    price: 350000,
    currency: "ARS",
    isPublic: true,
    isFeatured: true,
    showAsPopup: true,
    pricingTiers: [{ id: "t1", name: "Jubilado", price: 300000, currency: "ARS" }],
    costs: {
      hotel: { amount: 120000, currency: "ARS" },
      transport: [{ unitId: 1, category: "vehicles", amount: 80000, currency: "ARS" }],
      extras: [{ id: "e1", description: "Seguro", amount: 15000, currency: "ARS" }],
    },
    transportUnits: [{ id: 1, category: "vehicles", type: "bus-60", count: 1 }],
    gallery: [{ id: "g1", url: "https://example.com/1.jpg", type: "image" }],
    backgroundImage: "https://example.com/1.jpg",
    origin: "Rosario",
    days: 5,
    nights: 3,
    allowClientSeatSelection: true,
    enableOnlinePayment: true,
    onlineDepositPercent: 50,
    onlinePaymentLink: "https://mpago.la/test",
  };

  const tamperedDraft: Tour = {
    ...originalTour,
    destination: "Bariloche Nieve 2026",
    price: 100,
    currency: "USD",
    isPublic: false,
    isFeatured: false,
    showAsPopup: false,
    pricingTiers: [],
    costs: { hotel: { amount: 0, currency: "ARS" }, transport: [], extras: [] },
    allowClientSeatSelection: false,
    enableOnlinePayment: false,
  };

  const saved = applyTripPermissionsOnSave(
    tamperedDraft,
    originalTour,
    DEFAULT_EMPLOYEE_TIER_PERMISSIONS.common
  );

  // Allowed field updates cleanly
  assert.equal(saved.destination, "Bariloche Nieve 2026");
  // Locked fields are preserved untouched from originalTour
  assert.equal(saved.price, 350000);
  assert.equal(saved.currency, "ARS");
  assert.deepEqual(saved.pricingTiers, originalTour.pricingTiers);
  assert.deepEqual(saved.costs, originalTour.costs);
  assert.equal(saved.isPublic, true);
  assert.equal(saved.isFeatured, true);
  assert.equal(saved.showAsPopup, true);
  assert.equal(saved.allowClientSeatSelection, true);
  assert.equal(saved.enableOnlinePayment, true);
});

test("applyTripPermissionsOnSave forces private draft defaults when creating without visibility/price permission", () => {
  const draft: Tour = {
    id: "",
    destination: "Mendoza",
    date: new Date("2026-09-15"),
    price: 999999,
    currency: "ARS",
    isPublic: true,
    isFeatured: true,
    showAsPopup: true,
    transportUnits: [{ id: 1, category: "vehicles", type: "bus-45", count: 1 }],
  };

  const saved = applyTripPermissionsOnSave(
    draft,
    null,
    DEFAULT_EMPLOYEE_TIER_PERMISSIONS.common
  );

  assert.equal(saved.destination, "Mendoza");
  assert.equal(saved.price, 0);
  assert.equal(saved.isPublic, false);
  assert.equal(saved.isFeatured, false);
  assert.equal(saved.showAsPopup, false);
  assert.equal(saved.transportUnits?.length, 1);
});

test("validatePassengerRequiredFields requires Nombre, Apellido, DNI, Nacionalidad, Provincia and allows empty boarding point or phone", () => {
  const validMinimal = validatePassengerRequiredFields({
    firstName: "María",
    lastName: "Gómez",
    dni: "25123456",
    nationality: "Argentina",
    province: "Buenos Aires",
  });
  assert.equal(validMinimal.valid, true);
  assert.deepEqual(validMinimal.missingFields, []);

  const missingGeo = validatePassengerRequiredFields({
    firstName: "Juan",
    lastName: "Pérez",
    dni: "30111222",
    nationality: "",
    province: "",
  });
  assert.equal(missingGeo.valid, false);
  assert.deepEqual(missingGeo.missingFields, ["Nacionalidad", "Provincia"]);

  const singleWordFullName = validatePassengerRequiredFields({
    fullName: "Juan",
    dni: "30111222",
    nationality: "Argentina",
    province: "Córdoba",
  });
  assert.equal(singleWordFullName.valid, false);
  assert.deepEqual(singleWordFullName.missingFields, ["Apellido"]);
});

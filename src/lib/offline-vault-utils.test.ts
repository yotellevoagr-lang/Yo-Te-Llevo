import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  resolveOfflineAccess,
  mergeOfflineSyncQueue,
  describeOfflineMutation,
  formatVaultBytes,
  detectFriendlyDeviceInfo,
  getOfflineCollectionsForRole,
  type OfflineSyncMutation,
} from "./offline-vault-utils";
import type { AuthorizedOfflineDevice } from "./types";

const companyPc: AuthorizedOfflineDevice = {
  deviceId: "pc-empresa-001",
  label: "PC Recepción Oficina",
  deviceInfo: "Chrome · Windows",
  allowedForEmployees: true,
  authorizedAt: "2026-12-18T10:00:00.000Z",
  authorizedBy: "Admin Principal",
};

describe("offline-vault-utils", () => {
  it("always blocks clients and unauthenticated users from offline vault", () => {
    const clientRes = resolveOfflineAccess({
      role: "client",
      deviceId: "pc-empresa-001",
      localAdminEnabled: true,
      authorizedDevices: [companyPc],
      cachedCompanyDeviceGrant: companyPc,
      hasRemotePolicyLoaded: true,
    });
    assert.equal(clientRes.vaultActive, false);
    assert.equal(clientRes.canTogglePersonal, false);
    assert.equal(clientRes.canManageCompanyDevices, false);

    const anonRes = resolveOfflineAccess({
      role: null,
      deviceId: "pc-empresa-001",
      localAdminEnabled: true,
      authorizedDevices: [companyPc],
      cachedCompanyDeviceGrant: companyPc,
      hasRemotePolicyLoaded: true,
    });
    assert.equal(anonRes.vaultActive, false);
  });

  it("allows admin to enable offline mode on any personal device", () => {
    const offRes = resolveOfflineAccess({
      role: "admin",
      deviceId: "admin-phone-999",
      localAdminEnabled: false,
      authorizedDevices: [companyPc],
      cachedCompanyDeviceGrant: null,
      hasRemotePolicyLoaded: true,
    });
    assert.equal(offRes.vaultActive, false);
    assert.equal(offRes.canTogglePersonal, true);
    assert.equal(offRes.canManageCompanyDevices, true);

    const onRes = resolveOfflineAccess({
      role: "admin",
      deviceId: "admin-phone-999",
      localAdminEnabled: true,
      authorizedDevices: [companyPc],
      cachedCompanyDeviceGrant: null,
      hasRemotePolicyLoaded: true,
    });
    assert.equal(onRes.vaultActive, true);
    assert.equal(onRes.mode, "admin_personal");
  });

  it("allows employees ONLY on an Admin-authorized company PC and blocks personal phones", () => {
    const companyRes = resolveOfflineAccess({
      role: "employee",
      deviceId: "pc-empresa-001",
      localAdminEnabled: false,
      authorizedDevices: [companyPc],
      cachedCompanyDeviceGrant: null,
      hasRemotePolicyLoaded: true,
    });
    assert.equal(companyRes.vaultActive, true);
    assert.equal(companyRes.mode, "company_pc");
    assert.equal(companyRes.isAuthorizedCompanyPc, true);
    assert.equal(companyRes.canTogglePersonal, false);
    assert.equal(companyRes.canManageCompanyDevices, false);

    const personalPhoneRes = resolveOfflineAccess({
      role: "employee",
      deviceId: "emp-personal-phone",
      localAdminEnabled: true, // even if local flag were tampered, employees cannot self-enable
      authorizedDevices: [companyPc],
      cachedCompanyDeviceGrant: null,
      hasRemotePolicyLoaded: true,
    });
    assert.equal(personalPhoneRes.vaultActive, false);
    assert.equal(personalPhoneRes.mode, "disabled");
    assert.equal(personalPhoneRes.isAuthorizedCompanyPc, false);
  });

  it("preserves company PC access offline via cached grant and detects remote revocation online", () => {
    // Booting offline before remote policy loads
    const offlineBoot = resolveOfflineAccess({
      role: "employee",
      deviceId: "pc-empresa-001",
      localAdminEnabled: false,
      authorizedDevices: [],
      cachedCompanyDeviceGrant: companyPc,
      hasRemotePolicyLoaded: false,
    });
    assert.equal(offlineBoot.vaultActive, true);
    assert.equal(offlineBoot.revokedNow, false);

    // Back online after Admin remotely revoked this PC
    const revokedOnline = resolveOfflineAccess({
      role: "employee",
      deviceId: "pc-empresa-001",
      localAdminEnabled: false,
      authorizedDevices: [{ ...companyPc, revoked: true }],
      cachedCompanyDeviceGrant: companyPc,
      hasRemotePolicyLoaded: true,
    });
    assert.equal(revokedOnline.vaultActive, false);
    assert.equal(revokedOnline.revokedNow, true);
  });

  it("coalesces offline mutations by merging fields on consecutive saves and letting delete supersede save", () => {
    const first: OfflineSyncMutation = {
      id: "m1",
      action: "save",
      collectionName: "reservations",
      docId: "res-10",
      data: { paymentStatus: "Pagado", paidAmount: 50000 },
      timestamp: 1000,
    };
    const second: OfflineSyncMutation = {
      id: "m2",
      action: "save",
      collectionName: "reservations",
      docId: "res-10",
      data: { checkedInPassengerIds: ["p1"], notes: "Subió en terminal" },
      timestamp: 2000,
    };

    const merged = mergeOfflineSyncQueue([first], second);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].data?.paymentStatus, "Pagado");
    assert.equal(merged[0].data?.paidAmount, 50000);
    assert.deepEqual(merged[0].data?.checkedInPassengerIds, ["p1"]);
    assert.equal(merged[0].data?.notes, "Subió en terminal");

    const deleted = mergeOfflineSyncQueue(merged, {
      id: "m3",
      action: "delete",
      collectionName: "reservations",
      docId: "res-10",
      timestamp: 3000,
    });
    assert.equal(deleted.length, 1);
    assert.equal(deleted[0].action, "delete");
    assert.equal(deleted[0].data, undefined);
  });

  it("returns full collections for admin, operational subset for company PC employee, and none for unauthorized", () => {
    const adminCols = getOfflineCollectionsForRole("admin", false);
    assert.ok(adminCols.includes("invoices"));
    assert.ok(adminCols.includes("transactions"));
    assert.ok(adminCols.includes("reservations"));

    const empCompanyCols = getOfflineCollectionsForRole("employee", true);
    assert.ok(empCompanyCols.includes("reservations"));
    assert.ok(empCompanyCols.includes("passengers"));
    assert.ok(!empCompanyCols.includes("invoices"));
    assert.ok(!empCompanyCols.includes("transactions"));

    assert.deepEqual(getOfflineCollectionsForRole("employee", false), []);
    assert.deepEqual(getOfflineCollectionsForRole("client", true), []);
  });

  it("formats labels, bytes, and friendly browser/OS names", () => {
    assert.equal(
      describeOfflineMutation("reservations", "save", { passenger: "María Gómez" }, "r1"),
      "Guardar Reserva · María Gómez"
    );
    assert.equal(formatVaultBytes(0), "0 KB");
    assert.equal(formatVaultBytes(2048), "2.0 KB");
    assert.equal(formatVaultBytes(2.5 * 1024 * 1024), "2.50 MB");
    assert.equal(
      detectFriendlyDeviceInfo("Mozilla/5.0 (Windows NT 10.0) Chrome/128.0.0.0 Safari/537.36"),
      "Chrome · Windows"
    );
  });
});

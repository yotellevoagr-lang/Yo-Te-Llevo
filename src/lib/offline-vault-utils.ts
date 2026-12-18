import type { AuthorizedOfflineDevice } from "./types";

export type OfflineUserRole = "admin" | "employee" | "client" | null;

export interface OfflineSyncMutation {
  id: string;
  action: "save" | "delete";
  collectionName: string;
  docId: string;
  data?: Record<string, any>;
  timestamp: number;
  label?: string;
  authorName?: string;
  authorRole?: "admin" | "employee" | "client";
  status?: "pending" | "error";
  retryCount?: number;
  lastError?: string;
}

export interface OfflineAccessInput {
  role: OfflineUserRole;
  deviceId: string;
  localAdminEnabled: boolean;
  authorizedDevices?: AuthorizedOfflineDevice[] | null;
  cachedCompanyDeviceGrant?: AuthorizedOfflineDevice | null;
  hasRemotePolicyLoaded: boolean;
}

export interface OfflineAccessDecision {
  /** Whether this device is allowed to store/use the local IndexedDB staff offline vault right now */
  vaultActive: boolean;
  /** Whether this user can turn personal offline mode ON/OFF on the current device */
  canTogglePersonal: boolean;
  /** Whether this user can authorize/revoke this PC for employees */
  canManageCompanyDevices: boolean;
  /** Why offline mode is active or inactive */
  mode: "admin_personal" | "company_pc" | "disabled";
  /** Matched authorized company device record, if any */
  companyDevice: AuthorizedOfflineDevice | null;
  /** True when the remote policy proves a previously cached company grant was revoked/removed */
  revokedNow: boolean;
  /** Whether employees are allowed to use offline downloads on this exact device */
  isAuthorizedCompanyPc: boolean;
}

export const ADMIN_OFFLINE_COLLECTIONS = [
  "tours",
  "reservations",
  "passengers",
  "boarding_points",
  "pensions",
  "room_types",
  "sellers",
  "employees",
  "flyers",
  "tickets",
  "benefits",
  "raffles",
  "community_posts",
  "transactions",
  "custom_expenses",
  "external_commissions",
  "excursion_incomes",
  "invoices",
] as const;

export const COMPANY_PC_EMPLOYEE_COLLECTIONS = [
  "tours",
  "reservations",
  "passengers",
  "boarding_points",
  "pensions",
  "room_types",
  "sellers",
  "employees",
  "flyers",
  "tickets",
  "benefits",
  "raffles",
  "community_posts",
] as const;

export const STAFF_OFFLINE_SETTINGS_DOCS = [
  "general",
  "layouts",
  "geo",
  "commissions",
  "domains",
  "arca",
] as const;

export const COLLECTION_LABELS_ES: Record<string, string> = {
  tours: "Viaje",
  reservations: "Reserva",
  passengers: "Pasajero",
  boarding_points: "Embarque",
  pensions: "Pensión",
  room_types: "Habitación",
  sellers: "Vendedor",
  employees: "Empleado",
  flyers: "Flyer",
  tickets: "Pasaje",
  benefits: "Beneficio",
  raffles: "Sorteo",
  community_posts: "Comunidad",
  transactions: "Movimiento",
  custom_expenses: "Gasto",
  external_commissions: "Comisión externa",
  excursion_incomes: "Ingreso excursión",
  invoices: "Factura",
  settings: "Configuración",
};

/**
 * Pure authorization resolver for Staff Offline Mode:
 * - Clients NEVER get offline vault access.
 * - Admins can enable/use offline mode on ANY device AND manage company PCs.
 * - Employees can ONLY use offline mode on an active, non-revoked company PC authorized by an Admin.
 */
export function resolveOfflineAccess(input: OfflineAccessInput): OfflineAccessDecision {
  const {
    role,
    deviceId,
    localAdminEnabled,
    authorizedDevices,
    cachedCompanyDeviceGrant,
    hasRemotePolicyLoaded,
  } = input;

  if (!deviceId || role === "client" || role === null) {
    return {
      vaultActive: false,
      canTogglePersonal: false,
      canManageCompanyDevices: false,
      mode: "disabled",
      companyDevice: null,
      revokedNow: false,
      isAuthorizedCompanyPc: false,
    };
  }

  const remoteList = Array.isArray(authorizedDevices) ? authorizedDevices : [];
  const remoteMatch = remoteList.find((d) => d.deviceId === deviceId) ?? null;

  const isRemoteActive = Boolean(
    remoteMatch && remoteMatch.allowedForEmployees && !remoteMatch.revoked
  );
  const isCachedActive = Boolean(
    !hasRemotePolicyLoaded &&
      cachedCompanyDeviceGrant &&
      cachedCompanyDeviceGrant.deviceId === deviceId &&
      cachedCompanyDeviceGrant.allowedForEmployees &&
      !cachedCompanyDeviceGrant.revoked
  );

  const activeCompanyDevice = isRemoteActive
    ? remoteMatch
    : isCachedActive
      ? cachedCompanyDeviceGrant ?? null
      : null;

  const isAuthorizedCompanyPc = Boolean(activeCompanyDevice);

  const revokedNow = Boolean(
    hasRemotePolicyLoaded &&
      cachedCompanyDeviceGrant &&
      cachedCompanyDeviceGrant.deviceId === deviceId &&
      !isRemoteActive
  );

  if (role === "admin") {
    if (isAuthorizedCompanyPc) {
      return {
        vaultActive: true,
        canTogglePersonal: true,
        canManageCompanyDevices: true,
        mode: localAdminEnabled ? "admin_personal" : "company_pc",
        companyDevice: activeCompanyDevice,
        revokedNow: false,
        isAuthorizedCompanyPc: true,
      };
    }

    return {
      vaultActive: Boolean(localAdminEnabled),
      canTogglePersonal: true,
      canManageCompanyDevices: true,
      mode: localAdminEnabled ? "admin_personal" : "disabled",
      companyDevice: null,
      revokedNow,
      isAuthorizedCompanyPc: false,
    };
  }

  // role === "employee"
  if (isAuthorizedCompanyPc) {
    return {
      vaultActive: true,
      canTogglePersonal: false,
      canManageCompanyDevices: false,
      mode: "company_pc",
      companyDevice: activeCompanyDevice,
      revokedNow: false,
      isAuthorizedCompanyPc: true,
    };
  }

  return {
    vaultActive: false,
    canTogglePersonal: false,
    canManageCompanyDevices: false,
    mode: "disabled",
    companyDevice: null,
    revokedNow,
    isAuthorizedCompanyPc: false,
  };
}

/**
 * Coalesces offline mutations targeting the same (collectionName, docId).
 * - Two saves on the same doc merge fields cleanly (so check-in + payment updates never clobber each other).
 * - A delete supersedes any prior pending save on the same doc.
 * - A new save supersedes a prior pending delete.
 */
export function mergeOfflineSyncQueue(
  existing: OfflineSyncMutation[],
  incoming: OfflineSyncMutation
): OfflineSyncMutation[] {
  const next = [...existing];
  const idx = next.findIndex(
    (item) =>
      item.collectionName === incoming.collectionName && item.docId === incoming.docId
  );

  if (idx === -1) {
    next.push({
      ...incoming,
      status: incoming.status || "pending",
      retryCount: incoming.retryCount ?? 0,
    });
    return next;
  }

  const prev = next[idx];
  if (incoming.action === "delete") {
    next[idx] = {
      ...incoming,
      data: undefined,
      status: "pending",
      retryCount: 0,
      lastError: undefined,
    };
    return next;
  }

  if (prev.action === "save" && prev.data && incoming.data) {
    next[idx] = {
      ...prev,
      ...incoming,
      data: {
        ...prev.data,
        ...incoming.data,
      },
      status: "pending",
      retryCount: 0,
      lastError: undefined,
    };
    return next;
  }

  next[idx] = {
    ...incoming,
    status: "pending",
    retryCount: 0,
    lastError: undefined,
  };
  return next;
}

export function describeOfflineMutation(
  collectionName: string,
  action: "save" | "delete",
  data?: Record<string, any>,
  docId?: string
): string {
  const base = COLLECTION_LABELS_ES[collectionName] || collectionName;
  const verb = action === "delete" ? "Eliminar" : "Guardar";

  const detail =
    data?.passenger ||
    data?.destination ||
    data?.fullName ||
    data?.name ||
    data?.title ||
    data?.description ||
    (data?.dni ? `DNI ${data.dni}` : null) ||
    (docId ? `#${String(docId).slice(0, 8)}` : null);

  return detail ? `${verb} ${base} · ${String(detail).slice(0, 48)}` : `${verb} ${base}`;
}

export function formatVaultBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function detectFriendlyDeviceInfo(userAgent: string): string {
  const ua = userAgent || "";
  const browser = /Edg\//i.test(ua)
    ? "Edge"
    : /Chrome\//i.test(ua) && !/Edg\//i.test(ua)
      ? "Chrome"
      : /Firefox\//i.test(ua)
        ? "Firefox"
        : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
          ? "Safari"
          : "Navegador";

  const os = /Windows/i.test(ua)
    ? "Windows"
    : /Android/i.test(ua)
      ? "Android"
      : /iPhone|iPad|iPod/i.test(ua)
        ? "iOS"
        : /Mac OS X/i.test(ua)
          ? "macOS"
          : /Linux/i.test(ua)
            ? "Linux"
            : "Dispositivo";

  return `${browser} · ${os}`;
}

export function getOfflineCollectionsForRole(
  role: OfflineUserRole,
  isAuthorizedCompanyPc: boolean
): readonly string[] {
  if (role === "admin") return ADMIN_OFFLINE_COLLECTIONS;
  if (role === "employee" && isAuthorizedCompanyPc) return COMPANY_PC_EMPLOYEE_COLLECTIONS;
  return [];
}

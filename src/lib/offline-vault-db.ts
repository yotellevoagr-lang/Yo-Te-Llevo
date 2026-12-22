/**
 * Native IndexedDB Staff Offline Vault (`ytl_staff_offline_vault_v1`).
 * Stores full collections, documents, device identity, company-PC grant, and the persistent sync queue
 * without hitting the 5 MB browser localStorage quota limit.
 * Strictly used only on Admin devices or Admin-authorized Company PCs.
 */

import type { AuthorizedOfflineDevice } from "./types";
import type { OfflineSyncMutation } from "./offline-vault-utils";

const DB_NAME = "ytl_staff_offline_vault_v1";
const DB_VERSION = 1;
const STORE_COLLECTIONS = "collections";
const STORE_DOCS = "docs";
const STORE_META = "meta";

const DEVICE_ID_LS_KEY = "ytl_staff_device_id";
const ADMIN_LOCAL_OFFLINE_LS_KEY = "ytl_admin_local_offline_enabled";
const COMPANY_GRANT_LS_KEY = "ytl_company_device_grant";
const VAULT_ACTIVE_LS_KEY = "ytl_staff_vault_active";

export interface VaultCollectionRecord {
  name: string;
  items: any[];
  updatedAt: number;
  count: number;
  approxBytes: number;
}

export interface VaultDocRecord {
  key: string;
  collectionName: string;
  docId: string;
  data: any;
  updatedAt: number;
}

export interface VaultStats {
  collectionCount: number;
  totalRecords: number;
  totalBytes: number;
  lastDownloadAt: number | null;
  lastDownloadScope: "admin" | "company_pc" | null;
  collectionsSummary: Array<{ name: string; count: number; updatedAt: number; approxBytes: number }>;
}

const isBrowser = () => typeof window !== "undefined";

let openDbPromise: Promise<IDBDatabase | null> | null = null;

function openVaultDb(): Promise<IDBDatabase | null> {
  if (!isBrowser() || typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (openDbPromise) return openDbPromise;

  openDbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_COLLECTIONS)) {
          db.createObjectStore(STORE_COLLECTIONS, { keyPath: "name" });
        }
        if (!db.objectStoreNames.contains(STORE_DOCS)) {
          db.createObjectStore(STORE_DOCS, { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: "key" });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          openDbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        openDbPromise = null;
        resolve(null);
      };
    } catch {
      openDbPromise = null;
      resolve(null);
    }
  });

  return openDbPromise;
}

function attachDateCompat(val: any): any {
  if (val instanceof Date) {
    if (typeof (val as any).toDate !== "function") {
      Object.defineProperty(val, "toDate", {
        value: () => val,
        enumerable: false,
        configurable: true,
      });
    }
    return val;
  }
  return val;
}

function serializeForVault(obj: any): any {
  if (obj === null || obj === undefined) return null;
  if (obj instanceof Date) return { __ytlDate: obj.toISOString() };
  if (typeof obj === "object" && typeof obj.toDate === "function") {
    try {
      return { __ytlDate: obj.toDate().toISOString() };
    } catch {
      return null;
    }
  }
  if (
    typeof obj === "object" &&
    typeof obj.seconds === "number" &&
    typeof obj.nanoseconds === "number"
  ) {
    return { __ytlDate: new Date(obj.seconds * 1000).toISOString() };
  }
  if (Array.isArray(obj)) return obj.map(serializeForVault);
  if (typeof obj === "object") {
    const out: Record<string, any> = {};
    for (const k of Object.keys(obj)) {
      if (obj[k] !== undefined && typeof obj[k] !== "function") {
        out[k] = serializeForVault(obj[k]);
      }
    }
    return out;
  }
  return obj;
}

function deserializeFromVault(obj: any): any {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) return obj.map(deserializeFromVault);
  if (typeof obj === "object") {
    if (typeof obj.__ytlDate === "string") {
      return attachDateCompat(new Date(obj.__ytlDate));
    }
    const out: Record<string, any> = {};
    for (const k of Object.keys(obj)) {
      out[k] = deserializeFromVault(obj[k]);
    }
    return out;
  }
  return obj;
}

function generateUuid(): string {
  if (isBrowser() && typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

// --- Device Identity & Fast Local Flags (synced between localStorage & IndexedDB) ---

export function getOrCreateStaffDeviceId(): string {
  if (!isBrowser()) return "";
  try {
    let existing = localStorage.getItem(DEVICE_ID_LS_KEY);
    if (existing && existing.length >= 8) return existing;
    existing = generateUuid();
    localStorage.setItem(DEVICE_ID_LS_KEY, existing);
    void vaultSetMeta("device_id", existing);
    return existing;
  } catch {
    return generateUuid();
  }
}

export async function restoreStaffDeviceIdFromVault(): Promise<string> {
  if (!isBrowser()) return "";
  const lsId = localStorage.getItem(DEVICE_ID_LS_KEY);
  if (lsId && lsId.length >= 8) {
    void vaultSetMeta("device_id", lsId);
    return lsId;
  }
  const dbId = await vaultGetMeta<string>("device_id");
  if (dbId && dbId.length >= 8) {
    try {
      localStorage.setItem(DEVICE_ID_LS_KEY, dbId);
    } catch {}
    return dbId;
  }
  return getOrCreateStaffDeviceId();
}

export function getAdminLocalOfflineEnabled(): boolean {
  if (!isBrowser()) return false;
  try {
    return localStorage.getItem(ADMIN_LOCAL_OFFLINE_LS_KEY) === "1";
  } catch {
    return false;
  }
}

export function setAdminLocalOfflineEnabled(enabled: boolean): void {
  if (!isBrowser()) return;
  try {
    if (enabled) localStorage.setItem(ADMIN_LOCAL_OFFLINE_LS_KEY, "1");
    else localStorage.removeItem(ADMIN_LOCAL_OFFLINE_LS_KEY);
  } catch {}
  void vaultSetMeta("admin_local_offline_enabled", enabled);
}

export function getCachedCompanyDeviceGrant(): AuthorizedOfflineDevice | null {
  if (!isBrowser()) return null;
  try {
    const raw = localStorage.getItem(COMPANY_GRANT_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthorizedOfflineDevice;
    return parsed && parsed.deviceId ? parsed : null;
  } catch {
    return null;
  }
}

export function setCachedCompanyDeviceGrant(grant: AuthorizedOfflineDevice | null): void {
  if (!isBrowser()) return;
  try {
    if (grant) localStorage.setItem(COMPANY_GRANT_LS_KEY, JSON.stringify(grant));
    else localStorage.removeItem(COMPANY_GRANT_LS_KEY);
  } catch {}
  void vaultSetMeta("cached_company_grant", grant);
}

export function isStaffOfflineVaultActiveSync(): boolean {
  if (!isBrowser()) return false;
  try {
    const role = localStorage.getItem("ytl_auth_role");
    if (role !== "admin" && role !== "employee") return false;
    return localStorage.getItem(VAULT_ACTIVE_LS_KEY) === "1";
  } catch {
    return false;
  }
}

export function setStaffOfflineVaultActiveFlag(active: boolean): void {
  if (!isBrowser()) return;
  try {
    if (active) localStorage.setItem(VAULT_ACTIVE_LS_KEY, "1");
    else localStorage.removeItem(VAULT_ACTIVE_LS_KEY);
  } catch {}
}

// --- Meta Store Operations ---

export async function vaultGetMeta<T = any>(key: string): Promise<T | null> {
  const db = await openVaultDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_META, "readonly");
      const req = tx.objectStore(STORE_META).get(key);
      req.onsuccess = () => resolve(req.result ? (req.result.value as T) : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function vaultSetMeta(key: string, value: any): Promise<void> {
  const db = await openVaultDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_META, "readwrite");
      tx.objectStore(STORE_META).put({ key, value, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// --- Collections Store Operations ---

export async function vaultGetCollectionWithMeta<T = any>(
  collectionName: string
): Promise<{ items: T[]; updatedAt: number } | null> {
  const db = await openVaultDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_COLLECTIONS, "readonly");
      const req = tx.objectStore(STORE_COLLECTIONS).get(collectionName);
      req.onsuccess = () => {
        const rec = req.result as VaultCollectionRecord | undefined;
        if (!rec || !Array.isArray(rec.items)) {
          resolve(null);
          return;
        }
        resolve({
          items: deserializeFromVault(rec.items) as T[],
          updatedAt: typeof rec.updatedAt === "number" ? rec.updatedAt : 0,
        });
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function vaultGetCollection<T = any>(collectionName: string): Promise<T[] | null> {
  const rec = await vaultGetCollectionWithMeta<T>(collectionName);
  return rec ? rec.items : null;
}

export async function vaultDeleteCollection(collectionName: string): Promise<void> {
  const db = await openVaultDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_COLLECTIONS, "readwrite");
      tx.objectStore(STORE_COLLECTIONS).delete(collectionName);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function vaultSetCollection(collectionName: string, items: any[]): Promise<void> {
  const db = await openVaultDb();
  if (!db) return;
  const serialized = serializeForVault(items);
  let approxBytes = 0;
  try {
    approxBytes = JSON.stringify(serialized).length * 2;
  } catch {
    approxBytes = items.length * 512;
  }
  const record: VaultCollectionRecord = {
    name: collectionName,
    items: serialized,
    updatedAt: Date.now(),
    count: items.length,
    approxBytes,
  };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_COLLECTIONS, "readwrite");
      tx.objectStore(STORE_COLLECTIONS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// --- Docs Store Operations ---

export async function vaultGetDoc<T = any>(collectionName: string, docId: string): Promise<T | null> {
  const db = await openVaultDb();
  if (!db) return null;
  const key = `${collectionName}__${docId}`;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DOCS, "readonly");
      const req = tx.objectStore(STORE_DOCS).get(key);
      req.onsuccess = () => {
        const rec = req.result as VaultDocRecord | undefined;
        if (!rec) {
          resolve(null);
          return;
        }
        resolve(deserializeFromVault(rec.data) as T);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function vaultSetDoc(collectionName: string, docId: string, data: any): Promise<void> {
  const db = await openVaultDb();
  if (!db) return;
  const key = `${collectionName}__${docId}`;
  const serialized = serializeForVault({ id: docId, ...data });
  const record: VaultDocRecord = {
    key,
    collectionName,
    docId,
    data: serialized,
    updatedAt: Date.now(),
  };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DOCS, "readwrite");
      tx.objectStore(STORE_DOCS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function vaultUpsertDocInCollection(
  collectionName: string,
  docId: string,
  partialData: Record<string, any>
): Promise<void> {
  const vaultActive = isStaffOfflineVaultActiveSync();
  try {
    if (vaultActive) {
      const existingDoc = await vaultGetDoc<Record<string, any>>(collectionName, docId);
      const mergedDoc = { ...(existingDoc || {}), ...partialData, id: docId };
      await vaultSetDoc(collectionName, docId, mergedDoc);
    }

    const existingCol = await vaultGetCollection<any>(collectionName);
    if (existingCol) {
      const idx = existingCol.findIndex((item) => item && item.id === docId);
      if (idx >= 0) {
        existingCol[idx] = { ...existingCol[idx], ...partialData, id: docId };
      } else {
        existingCol.push({ ...partialData, id: docId });
      }
      await vaultSetCollection(collectionName, existingCol);
    }
  } catch {
    // Best-effort local vault mirror
  }
}

export async function vaultRemoveDocFromCollection(
  collectionName: string,
  docId: string
): Promise<void> {
  const vaultActive = isStaffOfflineVaultActiveSync();
  const db = await openVaultDb();
  if (!db) return;
  try {
    if (vaultActive) {
      const key = `${collectionName}__${docId}`;
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_DOCS, "readwrite");
          tx.objectStore(STORE_DOCS).delete(key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }

    const existingCol = await vaultGetCollection<any>(collectionName);
    if (existingCol) {
      const next = existingCol.filter((item) => item && item.id !== docId);
      if (next.length !== existingCol.length) {
        await vaultSetCollection(collectionName, next);
      }
    }
  } catch {
    // Best-effort
  }
}

// --- Persistent Sync Queue in IndexedDB ---

export async function vaultGetSyncQueue(): Promise<OfflineSyncMutation[]> {
  const queue = await vaultGetMeta<OfflineSyncMutation[]>("sync_queue");
  return Array.isArray(queue) ? queue : [];
}

export async function vaultSetSyncQueue(queue: OfflineSyncMutation[]): Promise<void> {
  await vaultSetMeta("sync_queue", serializeForVault(queue));
}

// --- Vault Stats, Backup Export, and Secure Wipe ---

export async function vaultGetStats(): Promise<VaultStats> {
  const db = await openVaultDb();
  const lastDownloadAt = await vaultGetMeta<number>("last_download_at");
  const lastDownloadScope = await vaultGetMeta<"admin" | "company_pc">("last_download_scope");

  if (!db) {
    return {
      collectionCount: 0,
      totalRecords: 0,
      totalBytes: 0,
      lastDownloadAt,
      lastDownloadScope,
      collectionsSummary: [],
    };
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_COLLECTIONS, "readonly");
      const req = tx.objectStore(STORE_COLLECTIONS).getAll();
      req.onsuccess = () => {
        const rows = (req.result || []) as VaultCollectionRecord[];
        const summary = rows
          .map((r) => ({
            name: r.name,
            count: r.count || (Array.isArray(r.items) ? r.items.length : 0),
            updatedAt: r.updatedAt || 0,
            approxBytes: r.approxBytes || 0,
          }))
          .sort((a, b) => b.count - a.count);

        resolve({
          collectionCount: summary.length,
          totalRecords: summary.reduce((s, r) => s + r.count, 0),
          totalBytes: summary.reduce((s, r) => s + r.approxBytes, 0),
          lastDownloadAt,
          lastDownloadScope,
          collectionsSummary: summary,
        });
      };
      req.onerror = () =>
        resolve({
          collectionCount: 0,
          totalRecords: 0,
          totalBytes: 0,
          lastDownloadAt,
          lastDownloadScope,
          collectionsSummary: [],
        });
    } catch {
      resolve({
        collectionCount: 0,
        totalRecords: 0,
        totalBytes: 0,
        lastDownloadAt,
        lastDownloadScope,
        collectionsSummary: [],
      });
    }
  });
}

export async function vaultClearDataStores(options?: { keepDeviceIdentity?: boolean }): Promise<void> {
  const keepId = options?.keepDeviceIdentity !== false;
  const savedDeviceId = keepId ? getOrCreateStaffDeviceId() : null;
  const db = await openVaultDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction([STORE_COLLECTIONS, STORE_DOCS, STORE_META], "readwrite");
        tx.objectStore(STORE_COLLECTIONS).clear();
        tx.objectStore(STORE_DOCS).clear();
        tx.objectStore(STORE_META).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  if (savedDeviceId) {
    await vaultSetMeta("device_id", savedDeviceId);
  }
  setStaffOfflineVaultActiveFlag(false);
}

export async function exportOfflineVaultBackupJson(): Promise<string> {
  const db = await openVaultDb();
  const payload: Record<string, any> = {
    exportedAt: new Date().toISOString(),
    deviceId: getOrCreateStaffDeviceId(),
    collections: {},
    docs: {},
  };

  if (db) {
    const cols = await new Promise<VaultCollectionRecord[]>((resolve) => {
      try {
        const tx = db.transaction(STORE_COLLECTIONS, "readonly");
        const req = tx.objectStore(STORE_COLLECTIONS).getAll();
        req.onsuccess = () => resolve((req.result || []) as VaultCollectionRecord[]);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
    for (const c of cols) {
      payload.collections[c.name] = c.items;
    }

    const docs = await new Promise<VaultDocRecord[]>((resolve) => {
      try {
        const tx = db.transaction(STORE_DOCS, "readonly");
        const req = tx.objectStore(STORE_DOCS).getAll();
        req.onsuccess = () => resolve((req.result || []) as VaultDocRecord[]);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
    for (const d of docs) {
      payload.docs[d.key] = d.data;
    }
  }

  return JSON.stringify(payload, null, 2);
}

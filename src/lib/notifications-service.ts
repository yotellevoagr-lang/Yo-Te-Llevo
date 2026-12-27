import { collection, addDoc, getDocs, query, orderBy, limit, deleteDoc, doc } from 'firebase/firestore';
import { db } from './firebase';
import type { ManualNotificationDoc } from './notifications-utils';
import { recordFirestoreOp } from './dev-telemetry';
import { schedulePublicCatalogPublish } from './public-catalog-sync';

const NOTIFICATIONS_COLLECTION = 'notifications';

export interface NotificationLocalState {
  readIds: string[];
  dismissedIds: string[];
}

function getStorageKey(scope: string): string {
  return `ytl_notif_state_v1_${scope}`;
}

export function loadNotificationState(scope: string): NotificationLocalState {
  if (typeof window === 'undefined') return { readIds: [], dismissedIds: [] };
  try {
    const raw = localStorage.getItem(getStorageKey(scope));
    if (!raw) return { readIds: [], dismissedIds: [] };
    const parsed = JSON.parse(raw);
    return {
      readIds: Array.isArray(parsed.readIds) ? parsed.readIds.slice(-200) : [],
      dismissedIds: Array.isArray(parsed.dismissedIds) ? parsed.dismissedIds.slice(-200) : [],
    };
  } catch {
    return { readIds: [], dismissedIds: [] };
  }
}

export function saveNotificationState(scope: string, state: NotificationLocalState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      getStorageKey(scope),
      JSON.stringify({
        readIds: state.readIds.slice(-200),
        dismissedIds: state.dismissedIds.slice(-200),
      })
    );
  } catch {}
}

const MANUAL_NOTIF_CACHE_TTL_MS = 5 * 60_000;
const MANUAL_NOTIF_LS_KEY = 'ytl_cache_manual_notifs_v1';
let manualNotifCache: { data: ManualNotificationDoc[]; ts: number; maxItems: number } | null = null;
let inFlightManualNotifFetch: { promise: Promise<ManualNotificationDoc[]>; maxItems: number } | null = null;

function readManualNotifsFromLocalStorage(
  maxItems: number
): { data: ManualNotificationDoc[]; ts: number; maxItems: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(MANUAL_NOTIF_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      data?: ManualNotificationDoc[];
      ts?: number;
      maxItems?: number;
    };
    if (
      !Array.isArray(parsed.data) ||
      typeof parsed.ts !== 'number' ||
      typeof parsed.maxItems !== 'number'
    ) {
      return null;
    }
    if (parsed.maxItems < maxItems) return null;
    if (Date.now() - parsed.ts >= MANUAL_NOTIF_CACHE_TTL_MS) return null;
    return { data: parsed.data, ts: parsed.ts, maxItems: parsed.maxItems };
  } catch {
    return null;
  }
}

function writeManualNotifsToLocalStorage(
  data: ManualNotificationDoc[],
  ts: number,
  maxItems: number
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(MANUAL_NOTIF_LS_KEY, JSON.stringify({ data, ts, maxItems }));
  } catch {}
}

function clearManualNotifsCache(): void {
  manualNotifCache = null;
  inFlightManualNotifFetch = null;
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(MANUAL_NOTIF_LS_KEY);
    } catch {}
  }
}

export async function fetchManualNotifications(
  maxItems = 25,
  forceRefresh = false
): Promise<ManualNotificationDoc[]> {
  if (!db) return [];
  if (
    !forceRefresh &&
    manualNotifCache &&
    manualNotifCache.maxItems >= maxItems &&
    Date.now() - manualNotifCache.ts < MANUAL_NOTIF_CACHE_TTL_MS
  ) {
    recordFirestoreOp({
      kind: 'cache_hit_ram',
      collection: NOTIFICATIONS_COLLECTION,
      source: 'fetchManualNotifications',
      docCount: manualNotifCache.data.length,
    });
    return manualNotifCache.data.slice(0, maxItems);
  }

  if (!forceRefresh) {
    const lsCached = readManualNotifsFromLocalStorage(maxItems);
    if (lsCached) {
      manualNotifCache = lsCached;
      recordFirestoreOp({
        kind: 'cache_hit_ls',
        collection: NOTIFICATIONS_COLLECTION,
        source: 'fetchManualNotifications',
        docCount: lsCached.data.length,
      });
      return lsCached.data.slice(0, maxItems);
    }
  }

  // Deduplicate simultaneous calls (e.g. desktop + mobile notification bells mounting together)
  if (!forceRefresh && inFlightManualNotifFetch && inFlightManualNotifFetch.maxItems >= maxItems) {
    const shared = await inFlightManualNotifFetch.promise;
    return shared.slice(0, maxItems);
  }

  const fetchLimit = Math.max(maxItems, 25);
  const promise = (async (): Promise<ManualNotificationDoc[]> => {
    try {
      const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const q = query(
        collection(db, NOTIFICATIONS_COLLECTION),
        orderBy('createdAt', 'desc'),
        limit(fetchLimit)
      );
      const snap = await getDocs(q);
      const rows = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ManualNotificationDoc, 'id'>),
      }));
      recordFirestoreOp({
        kind: 'network_read',
        collection: NOTIFICATIONS_COLLECTION,
        source: 'fetchManualNotifications',
        docCount: snap.docs.length,
        durationMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt),
        forceRefresh,
      });
      const now = Date.now();
      manualNotifCache = { data: rows, ts: now, maxItems: fetchLimit };
      writeManualNotifsToLocalStorage(rows, now, fetchLimit);
      return rows;
    } catch {
      return manualNotifCache?.data ?? [];
    }
  })();

  inFlightManualNotifFetch = { promise, maxItems: fetchLimit };
  try {
    const result = await promise;
    return result.slice(0, maxItems);
  } finally {
    if (inFlightManualNotifFetch?.promise === promise) {
      inFlightManualNotifFetch = null;
    }
  }
}

export async function publishManualNotification(
  payload: Omit<ManualNotificationDoc, 'id' | 'createdAt'>
): Promise<ManualNotificationDoc> {
  if (!db) throw new Error('Base de datos no disponible.');
  const cleanPayload: Omit<ManualNotificationDoc, 'id'> = {
    target: payload.target,
    category: payload.category,
    priority: payload.priority,
    title: payload.title.trim().slice(0, 120),
    description: payload.description.trim().slice(0, 400),
    href: payload.href?.trim() || undefined,
    actionLabel: payload.actionLabel?.trim() || undefined,
    expiresAt: payload.expiresAt || undefined,
    createdBy: payload.createdBy || 'Administrador',
    createdAt: new Date().toISOString(),
  };
  // Strip undefined keys before Firestore write
  const firestoreData = Object.fromEntries(
    Object.entries(cleanPayload).filter(([, v]) => v !== undefined)
  );
  const ref = await addDoc(collection(db, NOTIFICATIONS_COLLECTION), firestoreData);
  clearManualNotifsCache();
  if (cleanPayload.target === 'clients' || cleanPayload.target === 'all') {
    schedulePublicCatalogPublish('create:notifications');
  }
  return { id: ref.id, ...cleanPayload };
}

export async function deleteManualNotification(id: string): Promise<void> {
  if (!db) return;
  try {
    await deleteDoc(doc(db, NOTIFICATIONS_COLLECTION, id));
    clearManualNotifsCache();
    schedulePublicCatalogPublish('delete:notifications');
  } catch {}
}

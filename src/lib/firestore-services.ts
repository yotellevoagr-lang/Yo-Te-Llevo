import { db, auth, hasValidFirebaseConfig } from './firebase';
import { collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, query, where, writeBatch, addDoc, limit, startAfter, orderBy, documentId, getCountFromServer, type QueryDocumentSnapshot, type DocumentData } from 'firebase/firestore';
import { createUserWithEmailAndPassword, sendEmailVerification, signInWithEmailAndPassword, signInWithPopup, GoogleAuthProvider, User as FirebaseAuthUser } from 'firebase/auth';
import type { Tour, Passenger, Reservation, Seller, Employee, CommissionSettings, GeneralSettings, ChatbotNode, AccountTwoFactorConfig } from "./types";
import { normalizeTwoFactorConfigForSave } from "./two-factor-shared";
import {
    FRESH_IDB_TTL_MS,
    FRESH_LOCALSTORAGE_TTL_MS,
    FRESH_MEMORY_TTL_MS,
    MAX_LOCALSTORAGE_COLLECTION_CHARS,
    MAX_LOCALSTORAGE_DOC_CHARS,
    STALE_IDB_TTL_MS,
    STALE_MEMORY_TTL_MS,
    canPersistCollectionToIndexedDb,
    evaluateCacheReadStrategy,
    evaluateIndexedDbCacheDecision,
    safePersistLocalStorageEntry,
    shouldSkipBackgroundPrefetch,
} from "./cache-budget-utils";
import {
    isStaffOfflineVaultActiveSync,
    vaultDeleteCollection,
    vaultGetCollection,
    vaultGetCollectionWithMeta,
    vaultSetCollection,
    vaultGetDoc,
    vaultSetDoc,
    vaultUpsertDocInCollection,
    vaultRemoveDocFromCollection,
    vaultGetSyncQueue,
    vaultSetSyncQueue,
    vaultSetMeta,
} from "./offline-vault-db";
import {
    describeOfflineMutation,
    mergeOfflineSyncQueue,
    getOfflineCollectionsForRole,
    STAFF_OFFLINE_SETTINGS_DOCS,
    COLLECTION_LABELS_ES,
    type OfflineSyncMutation,
    type OfflineUserRole,
} from "./offline-vault-utils";
import { recordFirestoreOp } from "./dev-telemetry";
import { isPublicCatalogTarget } from "./public-catalog-schema";
import { schedulePublicCatalogPublish } from "./public-catalog-sync";

// --- Offline Cache & Sync Queue Engine ---

const COL_CACHE_PREFIX = 'ytl_cache_col_';
const DOC_CACHE_PREFIX = 'ytl_cache_doc_';
const COL_TS_PREFIX = 'ytl_cache_ts_col_';
const DOC_TS_PREFIX = 'ytl_cache_ts_doc_';
const SYNC_QUEUE_KEY = 'ytl_offline_sync_queue';
const NETWORK_TIMEOUT_MS = 2500;
const PERMISSION_DENIED_BACKOFF_MS = 5 * 60_000;
const oversizedLocalStorageCollections = new Set<string>();
const deniedCollectionsCache = new Map<string, number>();
const deniedDocsCache = new Map<string, number>();

function getLocalStorageAgeMs(tsKey: string): number | null {
    if (!isBrowser()) return null;
    try {
        const raw = localStorage.getItem(tsKey);
        if (!raw) return null;
        const ts = Number(raw);
        if (!Number.isFinite(ts) || ts <= 0) return null;
        return Math.max(0, Date.now() - ts);
    } catch {
        return null;
    }
}

function markLocalStorageTimestamp(tsKey: string): void {
    if (!isBrowser()) return;
    try {
        localStorage.setItem(tsKey, String(Date.now()));
    } catch {}
}

export type OfflineQueueItem = OfflineSyncMutation;

const isBrowser = () => typeof window !== 'undefined';
const isOffline = () => isBrowser() && !window.navigator.onLine;

// Attach a .toDate() helper onto Date instances or timestamp-like objects so code expecting Firestore Timestamp or Date works identically
function attachTimestampCompatibility(val: any): any {
    if (val instanceof Date) {
        if (typeof (val as any).toDate !== 'function') {
            Object.defineProperty(val, 'toDate', {
                value: () => val,
                enumerable: false,
                configurable: true,
            });
        }
        return val;
    }
    return val;
}

function serializeForCache(obj: any): any {
    if (obj === null || obj === undefined) return null;
    if (obj instanceof Date) {
        return { __ytlDate: obj.toISOString() };
    }
    if (typeof obj === 'object' && typeof obj.toDate === 'function') {
        try {
            return { __ytlDate: obj.toDate().toISOString() };
        } catch {
            return null;
        }
    }
    if (typeof obj === 'object' && typeof obj.seconds === 'number' && typeof obj.nanoseconds === 'number') {
        return { __ytlDate: new Date(obj.seconds * 1000).toISOString() };
    }
    if (Array.isArray(obj)) {
        return obj.map(serializeForCache);
    }
    if (typeof obj === 'object') {
        const res: Record<string, any> = {};
        for (const key of Object.keys(obj)) {
            if (obj[key] !== undefined && typeof obj[key] !== 'function') {
                res[key] = serializeForCache(obj[key]);
            }
        }
        return res;
    }
    return obj;
}

function deserializeFromCache(obj: any): any {
    if (obj === null || obj === undefined) return obj;
    if (Array.isArray(obj)) {
        return obj.map(deserializeFromCache);
    }
    if (typeof obj === 'object') {
        if (typeof obj.__ytlDate === 'string') {
            const d = new Date(obj.__ytlDate);
            return attachTimestampCompatibility(d);
        }
        if (typeof obj.seconds === 'number' && typeof obj.nanoseconds === 'number') {
            const d = new Date(obj.seconds * 1000);
            return attachTimestampCompatibility(d);
        }
        const res: Record<string, any> = {};
        for (const key of Object.keys(obj)) {
            res[key] = deserializeFromCache(obj[key]);
        }
        return res;
    }
    return obj;
}

function pruneOldCaches(): void {
    if (!isBrowser()) return;
    try {
        const toRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && key.startsWith(DOC_CACHE_PREFIX)) {
                toRemove.push(key);
            }
        }
        for (const k of toRemove) {
            localStorage.removeItem(k);
        }
    } catch {}
}

function mergeWithOfflineQueue<T extends { id: string }>(collectionName: string, items: T[]): T[] {
    const queue = getOfflineQueue().filter(q => q.collectionName === collectionName);
    if (!queue || queue.length === 0) return items;

    const itemMap = new Map<string, T>();
    for (const item of items) {
        itemMap.set(item.id, item);
    }
    for (const qItem of queue) {
        if (qItem.action === 'save' && qItem.data) {
            const existing = itemMap.get(qItem.docId) || ({} as T);
            itemMap.set(qItem.docId, {
                ...existing,
                ...deserializeFromCache(qItem.data),
                id: qItem.docId,
            });
        } else if (qItem.action === 'delete') {
            itemMap.delete(qItem.docId);
        }
    }
    return Array.from(itemMap.values());
}

function isStaffSession(): boolean {
    if (!isBrowser()) return false;
    try {
        const role = localStorage.getItem('ytl_auth_role');
        return role === 'admin' || role === 'employee';
    } catch {
        return false;
    }
}

function isTourAvailableForClient(tour: any): boolean {
    if (!tour || !tour.isPublic || !tour.date) return false;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    let tourDate: Date;
    if (tour.date instanceof Date) {
        tourDate = tour.date;
    } else if (typeof tour.date?.toDate === 'function') {
        tourDate = tour.date.toDate();
    } else if (typeof tour.date?.__ytlDate === 'string') {
        tourDate = new Date(tour.date.__ytlDate);
    } else if (typeof tour.date?.seconds === 'number') {
        tourDate = new Date(tour.date.seconds * 1000);
    } else {
        tourDate = new Date(tour.date);
    }
    return !isNaN(tourDate.getTime()) && tourDate >= startOfToday;
}

function extractMediaUrlsFromItem(item: any): string[] {
    if (!item || typeof item !== 'object') return [];
    const urls: string[] = [];
    if (typeof item.backgroundImage === 'string' && item.backgroundImage) {
        urls.push(item.backgroundImage);
    }
    if (typeof item.url === 'string' && item.url) {
        urls.push(item.url);
    }
    if (Array.isArray(item.gallery)) {
        for (const g of item.gallery) {
            if (typeof g?.url === 'string' && g.url) {
                urls.push(g.url);
            }
        }
    }
    return urls;
}

function purgeObsoletePwaMediaCache(removedUrls: string[]): void {
    if (!isBrowser() || removedUrls.length === 0 || typeof window.caches === 'undefined') return;
    const urlSet = new Set(removedUrls);
    window.caches.keys().then(cacheNames => {
        for (const name of cacheNames) {
            window.caches.open(name).then(cache => {
                for (const url of urlSet) {
                    cache.delete(url).catch(() => {});
                }
            }).catch(() => {});
        }
    }).catch(() => {});
}

function purgeStaleDocEntriesForCollection(collectionName: string, activeIds: Set<string>): void {
    if (!isBrowser()) return;
    try {
        const prefix = `${DOC_CACHE_PREFIX}${collectionName}_`;
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && key.startsWith(prefix)) {
                const docId = key.slice(prefix.length);
                if (!activeIds.has(docId)) {
                    keysToRemove.push(key);
                }
            }
        }
        for (const k of keysToRemove) {
            localStorage.removeItem(k);
        }
    } catch {}
}

function filterItemsForActiveCache<T extends { id: string }>(collectionName: string, items: T[]): T[] {
    if (isStaffSession()) {
        return items;
    }
    if (collectionName === 'tours') {
        return items.filter(isTourAvailableForClient);
    }
    if (collectionName === 'flyers') {
        const memTours = memoryColCache.get('tours')?.data as any[] | undefined;
        const cachedTours = memTours || (oversizedLocalStorageCollections.has('tours') ? null : getCachedCollection<any>('tours'));
        if (cachedTours && cachedTours.length > 0) {
            const activeTourIds = new Set(cachedTours.filter(isTourAvailableForClient).map(t => t.id));
            return items.filter((f: any) => f.isGeneralPromotion || !f.tourId || activeTourIds.has(f.tourId));
        }
    }
    return items;
}

function getCachedCollection<T extends { id: string }>(collectionName: string): T[] | null {
    if (!isBrowser()) return null;
    try {
        const raw = localStorage.getItem(`${COL_CACHE_PREFIX}${collectionName}`);
        if (!raw) return null;
        const parsed = deserializeFromCache(JSON.parse(raw)) as T[];
        if (!isStaffSession() && collectionName === 'tours') {
            const available = parsed.filter(isTourAvailableForClient);
            if (available.length !== parsed.length) {
                const activeIds = new Set(available.map(i => i.id));
                purgeStaleDocEntriesForCollection('tours', activeIds);
                try {
                    localStorage.setItem(`${COL_CACHE_PREFIX}${collectionName}`, JSON.stringify(serializeForCache(available)));
                } catch {}
            }
            return available;
        }
        return parsed;
    } catch {
        return null;
    }
}

function setCachedCollection<T extends { id: string }>(collectionName: string, items: T[]): void {
    if (!isBrowser()) return;
    try {
        const memPrev = memoryColCache.get(collectionName)?.data as T[] | undefined;
        const previousItems = memPrev || (oversizedLocalStorageCollections.has(collectionName) ? [] : (getCachedCollection<T>(collectionName) || []));
        const merged = mergeWithOfflineQueue(collectionName, items);
        const filteredForCache = filterItemsForActiveCache(collectionName, merged);

        // 1. Purge any doc-level cache entries (ytl_cache_doc_<col>_<id>) that are no longer in the active collection
        const activeIds = new Set(filteredForCache.map(item => item.id));
        purgeStaleDocEntriesForCollection(collectionName, activeIds);

        // 2. If tours or flyers were removed/expired, also delete their media URLs from PWA CacheStorage so cache never bloats
        if (collectionName === 'tours' || collectionName === 'flyers') {
            const activeMediaUrls = new Set(filteredForCache.flatMap(extractMediaUrlsFromItem));
            const removedMediaUrls = previousItems
                .flatMap(extractMediaUrlsFromItem)
                .filter(url => !activeMediaUrls.has(url));
            if (removedMediaUrls.length > 0) {
                purgeObsoletePwaMediaCache(removedMediaUrls);
            }
        }

        const serialized = JSON.stringify(serializeForCache(filteredForCache));
        const persistResult = safePersistLocalStorageEntry(
            localStorage,
            `${COL_CACHE_PREFIX}${collectionName}`,
            serialized,
            {
                maxChars: MAX_LOCALSTORAGE_COLLECTION_CHARS,
                onQuotaExceededPrune: pruneOldCaches,
            }
        );

        if (persistResult === 'skipped_oversized' || persistResult === 'failed') {
            oversizedLocalStorageCollections.add(collectionName);
        } else {
            oversizedLocalStorageCollections.delete(collectionName);
            markLocalStorageTimestamp(`${COL_TS_PREFIX}${collectionName}`);
        }
    } catch {
        // Keep full fidelity in memoryColCache silently
        oversizedLocalStorageCollections.add(collectionName);
    }
}

function getCachedDoc<T>(collectionName: string, id: string): T | null {
    if (!isBrowser() || !id) return null;
    try {
        const rawDoc = localStorage.getItem(`${DOC_CACHE_PREFIX}${collectionName}_${id}`);
        if (rawDoc) {
            const parsedDoc = deserializeFromCache(JSON.parse(rawDoc)) as T;
            if (!isStaffSession() && collectionName === 'tours' && !isTourAvailableForClient(parsedDoc)) {
                localStorage.removeItem(`${DOC_CACHE_PREFIX}${collectionName}_${id}`);
                return null;
            }
            return parsedDoc;
        }
        const memCol = memoryColCache.get(collectionName)?.data as Array<{ id: string }> | undefined;
        if (memCol) {
            const foundInMem = memCol.find(item => item.id === id);
            if (foundInMem) return foundInMem as unknown as T;
        }
        if (!oversizedLocalStorageCollections.has(collectionName)) {
            const col = getCachedCollection<{ id: string }>(collectionName);
            if (col) {
                const found = col.find(item => item.id === id);
                if (found) return found as unknown as T;
            }
        }
        if (collectionName === 'settings' && id === 'general') {
            const legacy = localStorage.getItem('ytl_general_settings');
            if (legacy) return deserializeFromCache(JSON.parse(legacy)) as T;
        }
        return null;
    } catch {
        return null;
    }
}

function setCachedDoc<T>(collectionName: string, id: string, data: T): void {
    if (!isBrowser() || !id) return;
    try {
        if (!isStaffSession() && collectionName === 'tours' && !isTourAvailableForClient(data)) {
            localStorage.removeItem(`${DOC_CACHE_PREFIX}${collectionName}_${id}`);
            return;
        }
        const docWithId = { ...(data as any), id };
        const serialized = JSON.stringify(serializeForCache(docWithId));
        const persistRes = safePersistLocalStorageEntry(
            localStorage,
            `${DOC_CACHE_PREFIX}${collectionName}_${id}`,
            serialized,
            {
                maxChars: MAX_LOCALSTORAGE_DOC_CHARS,
                onQuotaExceededPrune: pruneOldCaches,
            }
        );
        if (persistRes === 'stored' || persistRes === 'pruned_and_stored') {
            markLocalStorageTimestamp(`${DOC_TS_PREFIX}${collectionName}_${id}`);
        }
    } catch {
        // ignore quota errors silently
    }
}

function upsertCachedDoc(collectionName: string, id: string, data: any): void {
    if (!isBrowser() || !id) return;
    try {
        const existingDoc = getCachedDoc<any>(collectionName, id) || {};
        const mergedDoc = { ...existingDoc, ...data, id };
        setCachedDoc(collectionName, id, mergedDoc);

        if (oversizedLocalStorageCollections.has(collectionName)) {
            return;
        }

        const col = getCachedCollection<any>(collectionName);
        // CRITICAL FIX: Only update the collection cache if the collection was already cached!
        // Never overwrite ytl_cache_col_ with a 1-item array if the collection was not in cache,
        // because that causes all other items in the collection to disappear!
        if (col && Array.isArray(col) && col.length > 0) {
            const idx = col.findIndex((item: any) => item.id === id);
            let updatedCol: any[];
            if (idx >= 0) {
                updatedCol = [...col];
                updatedCol[idx] = { ...updatedCol[idx], ...data, id };
            } else {
                updatedCol = [...col, mergedDoc];
            }
            const serialized = JSON.stringify(serializeForCache(updatedCol));
            const persistResult = safePersistLocalStorageEntry(
                localStorage,
                `${COL_CACHE_PREFIX}${collectionName}`,
                serialized,
                {
                    maxChars: MAX_LOCALSTORAGE_COLLECTION_CHARS,
                    onQuotaExceededPrune: pruneOldCaches,
                }
            );
            if (persistResult === 'skipped_oversized' || persistResult === 'failed') {
                oversizedLocalStorageCollections.add(collectionName);
            }
        }
    } catch {
        // Silent fallback: live memory cache holds the latest document
    }
}

function removeCachedDoc(collectionName: string, id: string): void {
    if (!isBrowser() || !id) return;
    try {
        localStorage.removeItem(`${DOC_CACHE_PREFIX}${collectionName}_${id}`);
        if (oversizedLocalStorageCollections.has(collectionName)) {
            return;
        }
        const col = getCachedCollection<any>(collectionName);
        if (col) {
            const filtered = col.filter((item: any) => item.id !== id);
            const serialized = JSON.stringify(serializeForCache(filtered));
            const persistResult = safePersistLocalStorageEntry(
                localStorage,
                `${COL_CACHE_PREFIX}${collectionName}`,
                serialized,
                {
                    maxChars: MAX_LOCALSTORAGE_COLLECTION_CHARS,
                    onQuotaExceededPrune: pruneOldCaches,
                }
            );
            if (persistResult === 'skipped_oversized' || persistResult === 'failed') {
                oversizedLocalStorageCollections.add(collectionName);
            }
        }
    } catch {
        // Silent fallback
    }
}

export function getOfflineQueue(): OfflineQueueItem[] {
    if (!isBrowser()) return [];
    try {
        const raw = localStorage.getItem(SYNC_QUEUE_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch {
        return [];
    }
}

function setOfflineQueue(queue: OfflineQueueItem[]): void {
    if (!isBrowser()) return;
    try {
        localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(queue));
    } catch (e) {
        console.warn('[OfflineQueue] Error saving sync queue to localStorage:', e);
    }
    void vaultSetSyncQueue(queue);
    window.dispatchEvent(new CustomEvent('ytl-sync-status', { detail: { pendingCount: queue.length } }));
}

function enqueueOfflineMutation(action: 'save' | 'delete', collectionName: string, docId: string, data?: any): void {
    if (!isBrowser()) return;
    const queue = getOfflineQueue();
    const serializedData = data ? serializeForCache(data) : undefined;
    const role = (localStorage.getItem('ytl_auth_role') as 'admin' | 'employee' | 'client' | null) || undefined;

    const incoming: OfflineQueueItem = {
        id: `${collectionName}_${docId}_${Date.now()}`,
        action,
        collectionName,
        docId,
        data: serializedData,
        timestamp: Date.now(),
        label: describeOfflineMutation(collectionName, action, data, docId),
        authorRole: role,
        status: 'pending',
        retryCount: 0,
    };

    const nextQueue = mergeOfflineSyncQueue(queue, incoming);
    setOfflineQueue(nextQueue);
}

function removeOfflineQueueItem(collectionName: string, docId: string): void {
    if (!isBrowser()) return;
    const queue = getOfflineQueue();
    const next = queue.filter(item => !(item.collectionName === collectionName && item.docId === docId));
    if (next.length !== queue.length) {
        setOfflineQueue(next);
    }
}

export function discardOfflineQueueItem(itemId: string): void {
    if (!isBrowser()) return;
    const queue = getOfflineQueue();
    const next = queue.filter(item => item.id !== itemId);
    if (next.length !== queue.length) {
        setOfflineQueue(next);
    }
}

export async function hydrateOfflineQueueFromVault(): Promise<OfflineQueueItem[]> {
    if (!isBrowser()) return [];
    const lsQueue = getOfflineQueue();
    if (lsQueue.length > 0) return lsQueue;
    const idbQueue = await vaultGetSyncQueue();
    if (idbQueue.length > 0) {
        setOfflineQueue(idbQueue);
        return idbQueue;
    }
    return [];
}

export function getPendingSyncCount(): number {
    return getOfflineQueue().length;
}

let isSyncingQueue = false;

export async function syncOfflineQueue(): Promise<{ synced: number; remaining: number; failed: number }> {
    if (!isBrowser() || isOffline() || !hasValidFirebaseConfig || !db) {
        return { synced: 0, remaining: getPendingSyncCount(), failed: 0 };
    }
    if (isSyncingQueue) {
        return { synced: 0, remaining: getPendingSyncCount(), failed: 0 };
    }

    const queue = await hydrateOfflineQueueFromVault();
    if (queue.length === 0) {
        return { synced: 0, remaining: 0, failed: 0 };
    }

    isSyncingQueue = true;
    window.dispatchEvent(new CustomEvent('ytl-sync-status', { detail: { syncing: true, pendingCount: queue.length } }));

    let syncedCount = 0;
    let failedCount = 0;
    const remainingQueue: OfflineQueueItem[] = [];
    const touchedCollections = new Set<string>();

    for (const item of queue) {
        if (isOffline()) {
            remainingQueue.push(item);
            continue;
        }
        try {
            const docRef = doc(db, item.collectionName, item.docId);
            if (item.action === 'save' && item.data) {
                const revivedData = removeUndefined(deserializeFromCache(item.data));
                delete revivedData.id;
                const res = await raceTimeout(setDoc(docRef, revivedData, { merge: true }), 8000);
                if (res === TIMEOUT_SYMBOL) {
                    remainingQueue.push({
                        ...item,
                        status: 'error',
                        retryCount: (item.retryCount || 0) + 1,
                        lastError: 'Tiempo de espera agotado al conectar con Firestore',
                    });
                    failedCount++;
                    continue;
                }
            } else if (item.action === 'delete') {
                const res = await raceTimeout(deleteDoc(docRef), 8000);
                if (res === TIMEOUT_SYMBOL) {
                    remainingQueue.push({
                        ...item,
                        status: 'error',
                        retryCount: (item.retryCount || 0) + 1,
                        lastError: 'Tiempo de espera agotado al eliminar',
                    });
                    failedCount++;
                    continue;
                }
            }
            touchedCollections.add(item.collectionName);
            syncedCount++;
        } catch (err: any) {
            failedCount++;
            remainingQueue.push({
                ...item,
                status: 'error',
                retryCount: (item.retryCount || 0) + 1,
                lastError: err?.message || 'Error al sincronizar',
            });
        }
    }

    setOfflineQueue(remainingQueue);
    isSyncingQueue = false;

    if (syncedCount > 0) {
        void vaultSetMeta('last_sync_at', Date.now());
        for (const col of touchedCollections) {
            invalidateMemoryCache(col);
        }
    }

    window.dispatchEvent(
        new CustomEvent('ytl-sync-status', {
            detail: {
                syncing: false,
                syncedCount,
                failedCount,
                pendingCount: remainingQueue.length,
            },
        })
    );

    if (syncedCount > 0) {
        window.dispatchEvent(new Event('storage'));
    }

    return { synced: syncedCount, remaining: remainingQueue.length, failed: failedCount };
}

/**
 * On-demand snapshot downloader for authorized Staff devices (Admin on any device, or Employee on an Admin-authorized Company PC).
 * Downloads full collections into IndexedDB without wasting background reads on normal page views.
 */
export async function downloadStaffOfflineSnapshot(params: {
    role: OfflineUserRole;
    isAuthorizedCompanyPc: boolean;
    suppressVaultEvent?: boolean;
    onProgress?: (info: { current: number; total: number; label: string }) => void;
}): Promise<{ ok: boolean; downloadedCollections: number; totalRecords: number; error?: string }> {
    if (!isBrowser()) return { ok: false, downloadedCollections: 0, totalRecords: 0, error: 'Solo disponible en navegador.' };
    if (isOffline() || !hasValidFirebaseConfig || !db) {
        return { ok: false, downloadedCollections: 0, totalRecords: 0, error: 'Necesitás conexión a internet para descargar la copia offline.' };
    }

    const cols = getOfflineCollectionsForRole(params.role, params.isAuthorizedCompanyPc);
    if (cols.length === 0) {
        return { ok: false, downloadedCollections: 0, totalRecords: 0, error: 'Este dispositivo no está autorizado para descargas offline.' };
    }

    // Sync any pending changes first so our downloaded snapshot includes latest server truth
    await syncOfflineQueue().catch(() => {});

    const totalSteps = cols.length + STAFF_OFFLINE_SETTINGS_DOCS.length;
    let current = 0;
    let totalRecords = 0;
    let downloadedCollections = 0;

    for (const col of cols) {
        current++;
        params.onProgress?.({
            current,
            total: totalSteps,
            label: COLLECTION_LABELS_ES[col] || col,
        });
        try {
            const rows = await getAllFromCollection<any>(col, { forceRefresh: true });
            await vaultSetCollection(col, rows);
            totalRecords += rows.length;
            downloadedCollections++;
        } catch {
            // Skip restricted or unavailable collections gracefully
        }
    }

    for (const docId of STAFF_OFFLINE_SETTINGS_DOCS) {
        current++;
        params.onProgress?.({
            current,
            total: totalSteps,
            label: `Configuración (${docId})`,
        });
        try {
            const data = await getDocumentById<any>('settings', docId, { forceRefresh: true });
            if (data) {
                await vaultSetDoc('settings', docId, data);
                totalRecords++;
            }
        } catch {
            // Best-effort settings doc
        }
    }

    const vaultScope = params.role === 'admin' ? 'admin' : 'company_pc';
    await vaultSetMeta('last_download_at', Date.now());
    await vaultSetMeta('last_download_scope', vaultScope);

    if (!params.suppressVaultEvent) {
        window.dispatchEvent(new CustomEvent('ytl-vault-updated', { detail: { totalRecords, downloadedCollections } }));
    }

    return { ok: true, downloadedCollections, totalRecords };
}

let isPrefetchScheduled = false;

export async function prefetchCoreDataForOffline(): Promise<void> {
    if (!isBrowser() || isOffline() || !hasValidFirebaseConfig || !db) return;
    if (isPrefetchScheduled) return;
    isPrefetchScheduled = true;

    // Delay background warm-up so active page queries complete first without WebChannel contention
    setTimeout(async () => {
        try {
            if (isOffline()) return;

            const publicCollections = ['tours', 'boarding_points', 'pensions', 'room_types'];
            const publicSettings = ['general', 'layouts', 'geo'];

            const pendingPublicCols = publicCollections.filter((col) =>
                !shouldSkipBackgroundPrefetch({
                    hasMemoryEntry: memoryColCache.has(col),
                    isOversizedInMemory: oversizedLocalStorageCollections.has(col),
                    hasLocalStorageEntry: Boolean(localStorage.getItem(`${COL_CACHE_PREFIX}${col}`)),
                })
            );
            const pendingPublicDocs = publicSettings.filter((docId) =>
                !shouldSkipBackgroundPrefetch({
                    hasMemoryEntry: memoryDocCache.has(`settings_${docId}`),
                    isOversizedInMemory: false,
                    hasLocalStorageEntry: Boolean(localStorage.getItem(`${DOC_CACHE_PREFIX}settings_${docId}`)),
                })
            );

            if (pendingPublicCols.length > 0 || pendingPublicDocs.length > 0) {
                await Promise.allSettled([
                    ...pendingPublicCols.map((col) => getAllFromCollection_client(col)),
                    ...pendingPublicDocs.map((docId) => getDocumentById('settings', docId)),
                ]);
            }

            if (isOffline()) return;

            const role = localStorage.getItem('ytl_auth_role');
            if (role === 'admin' || role === 'employee') {
                const staffCollections = [
                    'reservations',
                    'passengers',
                    'sellers',
                    'employees',
                    'custom_expenses',
                    'external_commissions',
                    'excursion_incomes',
                ];
                const pendingStaffCols = staffCollections.filter((col) =>
                    !shouldSkipBackgroundPrefetch({
                        hasMemoryEntry: memoryColCache.has(col),
                        isOversizedInMemory: oversizedLocalStorageCollections.has(col),
                        hasLocalStorageEntry: Boolean(localStorage.getItem(`${COL_CACHE_PREFIX}${col}`)),
                    })
                );
                const pendingStaffDocs = ['commissions', 'domains', 'arca'].filter((docId) =>
                    !shouldSkipBackgroundPrefetch({
                        hasMemoryEntry: memoryDocCache.has(`settings_${docId}`),
                        isOversizedInMemory: false,
                        hasLocalStorageEntry: Boolean(localStorage.getItem(`${DOC_CACHE_PREFIX}settings_${docId}`)),
                    })
                );

                if (pendingStaffCols.length > 0 || pendingStaffDocs.length > 0) {
                    await Promise.allSettled([
                        ...pendingStaffCols.map((col) => getAllFromCollection_client(col)),
                        ...pendingStaffDocs.map((docId) => getDocumentById('settings', docId)),
                    ]);
                }
            }
        } catch {
            // Silent background warm-up
        } finally {
            isPrefetchScheduled = false;
        }
    }, 3500);
}

const TIMEOUT_SYMBOL = Symbol('FIRESTORE_TIMEOUT');

function raceTimeout<T>(promise: Promise<T>, ms: number): Promise<T | typeof TIMEOUT_SYMBOL> {
    return new Promise((resolve) => {
        const timer = setTimeout(() => {
            resolve(TIMEOUT_SYMBOL);
        }, ms);
        promise
            .then(val => {
                clearTimeout(timer);
                resolve(val);
            })
            .catch(() => {
                clearTimeout(timer);
                resolve(TIMEOUT_SYMBOL);
            });
    });
}

// --- Generic Firestore Functions ---

// Helper function to recursively remove undefined values from an object
const removeUndefined = (obj: any): any => {
    if (obj === null || obj === undefined) {
        return null;
    }
    if (obj instanceof Date) {
        return obj;
    }
    if (typeof obj === 'object' && typeof obj.toDate === 'function') {
        return obj.toDate();
    }
    if (Array.isArray(obj)) {
        return obj.map(removeUndefined);
    }
    if (typeof obj === 'object' && obj.constructor === Object) {
        const newObj: { [key: string]: any } = {};
        for (const key in obj) {
            if (Object.prototype.hasOwnProperty.call(obj, key)) {
                const value = obj[key];
                if (value !== undefined) {
                    newObj[key] = removeUndefined(value);
                }
            }
        }
        return newObj;
    }
    return obj;
};

export function getCachedCollectionSync<T extends { id: string }>(collectionName: string): T[] | null {
    const mem = memoryColCache.get(collectionName);
    if (mem) return mem.data as T[];
    return getCachedCollection<T>(collectionName);
}

export function getCachedDocSync<T>(collectionName: string, id: string): T | null {
    if (!id) return null;
    const mem = memoryDocCache.get(`${collectionName}_${id}`);
    if (mem) return mem.data as T;
    return getCachedDoc<T>(collectionName, id);
}

const MEMORY_CACHE_TTL_MS = FRESH_MEMORY_TTL_MS;
const memoryColCache = new Map<string, { data: any[]; timestamp: number }>();
const memoryDocCache = new Map<string, { data: any; timestamp: number }>();
const inFlightColFetches = new Map<string, Promise<any[]>>();
const inFlightDocFetches = new Map<string, Promise<any>>();

function invalidateMemoryCache(collectionName: string, docId?: string) {
    memoryColCache.delete(collectionName);
    inFlightColFetches.delete(collectionName);
    if (collectionName === 'reservations') {
        targetedTripReservationsCache.clear();
        targetedTripReservationsInFlight.clear();
    }
    if (docId) {
        memoryDocCache.delete(`${collectionName}_${docId}`);
        inFlightDocFetches.delete(`${collectionName}_${docId}`);
    }
}

function upsertMemoryCacheEntry(collectionName: string, docId: string, data: any) {
    const now = Date.now();
    const cacheKey = `${collectionName}_${docId}`;
    const existingDoc = memoryDocCache.get(cacheKey)?.data || {};
    const mergedDoc = { ...existingDoc, ...data, id: docId };
    memoryDocCache.set(cacheKey, { data: mergedDoc, timestamp: now });
    inFlightDocFetches.delete(cacheKey);
    if (collectionName === 'reservations') {
        if (mergedDoc.tripId) {
            targetedTripReservationsCache.delete(mergedDoc.tripId);
        } else {
            targetedTripReservationsCache.clear();
        }
    }

    const existingCol = memoryColCache.get(collectionName);
    if (existingCol && Array.isArray(existingCol.data)) {
        const idx = existingCol.data.findIndex((item: any) => item.id === docId);
        const nextItems = [...existingCol.data];
        if (idx >= 0) {
            nextItems[idx] = { ...nextItems[idx], ...data, id: docId };
        } else {
            nextItems.push(mergedDoc);
        }
        memoryColCache.set(collectionName, { data: nextItems, timestamp: now });
    }
    inFlightColFetches.delete(collectionName);
}

function removeMemoryCacheEntry(collectionName: string, docId: string) {
    const cacheKey = `${collectionName}_${docId}`;
    memoryDocCache.delete(cacheKey);
    inFlightDocFetches.delete(cacheKey);
    if (collectionName === 'reservations') {
        targetedTripReservationsCache.clear();
    }

    const existingCol = memoryColCache.get(collectionName);
    if (existingCol && Array.isArray(existingCol.data)) {
        memoryColCache.set(collectionName, {
            data: existingCol.data.filter((item: any) => item.id !== docId),
            timestamp: Date.now(),
        });
    }
    inFlightColFetches.delete(collectionName);
}

function startCollectionNetworkFetch<T extends { id: string }>(
    collectionName: string,
    forceRefresh: boolean
): Promise<T[]> {
    if (!forceRefresh) {
        const deniedAt = deniedCollectionsCache.get(collectionName);
        if (deniedAt && Date.now() - deniedAt < PERMISSION_DENIED_BACKOFF_MS) {
            return Promise.resolve([]);
        }
    } else {
        deniedCollectionsCache.delete(collectionName);
        inFlightColFetches.delete(collectionName);
    }

    let fetchPromise = inFlightColFetches.get(collectionName) as Promise<T[]> | undefined;
    if (!fetchPromise) {
        const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
        fetchPromise = getDocs(collection(db, collectionName)).then(querySnapshot => {
            deniedCollectionsCache.delete(collectionName);
            const items = querySnapshot.docs.map(d => ({ id: d.id, ...d.data() } as T));
            const durationMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt);
            recordFirestoreOp({
                kind: 'network_read',
                collection: collectionName,
                source: 'getAllFromCollection',
                docCount: querySnapshot.docs.length,
                durationMs,
                forceRefresh,
            });
            const merged = mergeWithOfflineQueue(collectionName, items);
            memoryColCache.set(collectionName, { data: merged, timestamp: Date.now() });
            setCachedCollection(collectionName, merged);
            const staff = isStaffSession();
            const vaultActive = isStaffOfflineVaultActiveSync();
            if (canPersistCollectionToIndexedDb(collectionName, staff, vaultActive)) {
                const shouldPersistToIdb =
                    vaultActive ||
                    oversizedLocalStorageCollections.has(collectionName) ||
                    collectionName === 'tours' ||
                    collectionName === 'reservations' ||
                    collectionName === 'passengers';
                if (shouldPersistToIdb) {
                    if (staff || vaultActive) {
                        void vaultSetCollection(collectionName, merged);
                    } else {
                        // Public/client cache uses a separate namespace so staff never receive client-filtered rows
                        const publicFiltered = filterItemsForActiveCache(collectionName, merged);
                        void vaultSetCollection(`${collectionName}__public`, publicFiltered);
                    }
                }
            }
            return merged;
        }).catch(err => {
            const code = err?.code || err?.message || String(err);
            const durationMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt);
            recordFirestoreOp({
                kind: 'error',
                collection: collectionName,
                source: 'getAllFromCollection',
                docCount: 0,
                durationMs,
                forceRefresh,
                errorMessage: String(code),
            });
            if (code === 'permission-denied') {
                deniedCollectionsCache.set(collectionName, Date.now());
                return [] as T[];
            }
            console.warn(`[Firestore] Failed to fetch collection "${collectionName}":`, code);
            throw err;
        }).finally(() => {
            inFlightColFetches.delete(collectionName);
        });
        fetchPromise.catch(() => {});
        inFlightColFetches.set(collectionName, fetchPromise);
    }
    return fetchPromise;
}

function startDocNetworkFetch<T>(
    collectionName: string,
    id: string,
    forceRefresh: boolean
): Promise<T | null> {
    const cacheKey = `${collectionName}_${id}`;
    if (!forceRefresh) {
        const deniedAt = deniedDocsCache.get(cacheKey);
        if (deniedAt && Date.now() - deniedAt < PERMISSION_DENIED_BACKOFF_MS) {
            return Promise.resolve(null);
        }
    } else {
        deniedDocsCache.delete(cacheKey);
        inFlightDocFetches.delete(cacheKey);
    }

    let fetchPromise = inFlightDocFetches.get(cacheKey) as Promise<T | null> | undefined;
    if (!fetchPromise) {
        const docRef = doc(db, collectionName, id);
        const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
        fetchPromise = getDoc(docRef).then(docSnap => {
            deniedDocsCache.delete(cacheKey);
            const durationMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt);
            recordFirestoreOp({
                kind: 'network_read',
                collection: collectionName,
                docId: id,
                source: 'getDocumentById',
                docCount: docSnap.exists() ? 1 : 0,
                durationMs,
                forceRefresh,
            });
            if (docSnap.exists()) {
                const data = { id: docSnap.id, ...docSnap.data() } as T;
                memoryDocCache.set(cacheKey, { data, timestamp: Date.now() });
                setCachedDoc(collectionName, id, data);
                if (isStaffOfflineVaultActiveSync()) {
                    void vaultSetDoc(collectionName, id, data);
                }
                if (collectionName === 'settings' && id === 'general' && isBrowser()) {
                    try {
                        safePersistLocalStorageEntry(
                            localStorage,
                            'ytl_general_settings',
                            JSON.stringify(serializeForCache(data)),
                            { maxChars: MAX_LOCALSTORAGE_DOC_CHARS, onQuotaExceededPrune: pruneOldCaches }
                        );
                    } catch {}
                }
                return data;
            }
            memoryDocCache.delete(cacheKey);
            removeCachedDoc(collectionName, id);
            return null;
        }).catch(err => {
            const code = err?.code || err?.message || String(err);
            const durationMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt);
            recordFirestoreOp({
                kind: 'error',
                collection: collectionName,
                docId: id,
                source: 'getDocumentById',
                docCount: 0,
                durationMs,
                forceRefresh,
                errorMessage: String(code),
            });
            if (code === 'permission-denied') {
                deniedDocsCache.set(cacheKey, Date.now());
                return null;
            }
            console.warn(`[Firestore] Failed to fetch doc "${collectionName}/${id}":`, code);
            throw err;
        }).finally(() => {
            inFlightDocFetches.delete(cacheKey);
        });
        fetchPromise.catch(() => {});
        inFlightDocFetches.set(cacheKey, fetchPromise);
    }
    return fetchPromise;
}

export async function getAllFromCollection<T extends { id: string }>(
    collectionName: string,
    options?: { forceRefresh?: boolean }
): Promise<T[]> {
    const forceRefresh = Boolean(options?.forceRefresh);
    const mem = memoryColCache.get(collectionName);
    const memoryAgeMs = mem ? Date.now() - mem.timestamp : null;
    const isOfflineOrUnavailable = !hasValidFirebaseConfig || !db || isOffline();

    // Avoid parsing localStorage when RAM already has a valid fresh or stale entry
    const cached = !forceRefresh && !mem && !oversizedLocalStorageCollections.has(collectionName)
        ? getCachedCollection<T>(collectionName)
        : null;
    const localStorageAgeMs = cached ? getLocalStorageAgeMs(`${COL_TS_PREFIX}${collectionName}`) : null;

    const strategy = evaluateCacheReadStrategy({
        forceRefresh,
        isOfflineOrUnavailable,
        memoryAgeMs,
        hasLocalStorageValue: Boolean(cached && cached.length > 0),
        localStorageAgeMs,
        freshTtlMs: MEMORY_CACHE_TTL_MS,
        freshLocalStorageTtlMs: FRESH_LOCALSTORAGE_TTL_MS,
        staleTtlMs: STALE_MEMORY_TTL_MS,
    });

    if (strategy === 'offline_fallback') {
        if (mem) return mem.data as T[];
        const lsData = cached || getCachedCollection<T>(collectionName);
        if (lsData && lsData.length > 0) return lsData;
        const staff = isStaffSession();
        const vaultActive = isStaffOfflineVaultActiveSync();
        if (canPersistCollectionToIndexedDb(collectionName, staff, vaultActive)) {
            const idbKey = staff || vaultActive ? collectionName : `${collectionName}__public`;
            const idbData = await vaultGetCollection<T>(idbKey);
            if (idbData && idbData.length > 0) {
                const merged = mergeWithOfflineQueue(collectionName, idbData);
                memoryColCache.set(collectionName, { data: merged, timestamp: Date.now() });
                return merged;
            }
        }
        return [];
    }

    if (strategy === 'memory_fresh' && mem) {
        recordFirestoreOp({
            kind: 'cache_hit_ram',
            collection: collectionName,
            source: 'getAllFromCollection',
            docCount: mem.data.length,
        });
        return mem.data as T[];
    }

    if (strategy === 'localstorage_fresh' && cached && cached.length > 0) {
        // Hydrate RAM without hitting Firestore (zero reads on reload/tab switch within 5 min)
        memoryColCache.set(collectionName, {
            data: cached,
            timestamp: Date.now() - (localStorageAgeMs ?? 0),
        });
        recordFirestoreOp({
            kind: 'cache_hit_ls',
            collection: collectionName,
            source: 'getAllFromCollection',
            docCount: cached.length,
        });
        return cached;
    }

    if (strategy === 'swr_memory' && mem) {
        // Instant 0ms return + silent background revalidation
        startCollectionNetworkFetch<T>(collectionName, false);
        return mem.data as T[];
    }

    if (strategy === 'swr_localstorage' && cached && cached.length > 0) {
        // Hydrate RAM and return instantly (0ms), while refreshing in the background
        memoryColCache.set(collectionName, { data: cached, timestamp: Date.now() - MEMORY_CACHE_TTL_MS });
        startCollectionNetworkFetch<T>(collectionName, false);
        return cached;
    }

    // Check IndexedDB persistent cache before going to Firestore (critical for >650KB collections
    // like `tours`, `reservations`, and `passengers` that exceed localStorage limits)
    let idbFallbackItems: T[] | null = null;
    if (!forceRefresh && isBrowser()) {
        const staff = isStaffSession();
        const vaultActive = isStaffOfflineVaultActiveSync();
        if (canPersistCollectionToIndexedDb(collectionName, staff, vaultActive)) {
            const idbKey = staff || vaultActive ? collectionName : `${collectionName}__public`;
            const idbRec = await vaultGetCollectionWithMeta<T>(idbKey);
            if (idbRec && idbRec.items.length > 0) {
                const ageMs = Math.max(0, Date.now() - idbRec.updatedAt);
                const idbDecision = evaluateIndexedDbCacheDecision({
                    forceRefresh,
                    isOfflineOrUnavailable,
                    hasValue: true,
                    ageMs,
                    freshTtlMs: FRESH_IDB_TTL_MS,
                    staleTtlMs: STALE_IDB_TTL_MS,
                });
                const mergedIdb = mergeWithOfflineQueue(collectionName, idbRec.items);
                const finalIdb =
                    !staff && collectionName === 'tours'
                        ? (mergedIdb.filter(isTourAvailableForClient) as T[])
                        : mergedIdb;
                idbFallbackItems = finalIdb;

                if (idbDecision === 'idb_fresh' && finalIdb.length > 0) {
                    memoryColCache.set(collectionName, {
                        data: finalIdb,
                        timestamp: idbRec.updatedAt,
                    });
                    recordFirestoreOp({
                        kind: 'cache_hit_vault',
                        collection: collectionName,
                        source: 'getAllFromCollection',
                        docCount: finalIdb.length,
                    });
                    return finalIdb;
                }

                if (idbDecision === 'swr_idb' && finalIdb.length > 0) {
                    memoryColCache.set(collectionName, {
                        data: finalIdb,
                        timestamp: Date.now() - MEMORY_CACHE_TTL_MS,
                    });
                    recordFirestoreOp({
                        kind: 'cache_hit_vault',
                        collection: collectionName,
                        source: 'getAllFromCollection',
                        docCount: finalIdb.length,
                    });
                    startCollectionNetworkFetch<T>(collectionName, false);
                    return finalIdb;
                }
            }
        }
    }

    const fetchPromise = startCollectionNetworkFetch<T>(collectionName, forceRefresh);
    const fallbackData = mem?.data || cached || idbFallbackItems || null;
    const timeoutMs = !forceRefresh && fallbackData && fallbackData.length > 0 ? 2500 : 12000;
    const result = await raceTimeout(fetchPromise, timeoutMs);
    if (result === TIMEOUT_SYMBOL) {
        if (fallbackData && fallbackData.length > 0) return fallbackData as T[];
        if (isStaffOfflineVaultActiveSync()) {
            const idbData = await vaultGetCollection<T>(collectionName);
            if (idbData && idbData.length > 0) {
                return mergeWithOfflineQueue(collectionName, idbData);
            }
        }
        return [];
    }
    return result;
}

export async function getAllFromCollection_client<T extends { id: string }>(
    collectionName: string,
    options?: { forceRefresh?: boolean }
): Promise<T[]> {
    return getAllFromCollection<T>(collectionName, options);
}

const targetedTripReservationsCache = new Map<string, { data: Reservation[]; ts: number }>();
const targetedTripReservationsInFlight = new Map<string, Promise<Reservation[]>>();
const targetedUserPassengersCache = new Map<string, { data: Passenger[]; ts: number }>();

/**
 * Targeted query for reservations belonging to a single tripId (avoids scanning the entire reservations collection).
 * Checks warm RAM cache first (0 reads), deduplicates in-flight queries, and merges local offline mutations.
 */
export async function getReservationsByTripId(
    tripId: string,
    options?: { forceRefresh?: boolean }
): Promise<Reservation[]> {
    if (!tripId) return [];
    const force = Boolean(options?.forceRefresh);

    // 1. If full reservations collection is already warm in RAM, filter in-memory (0 reads!)
    const fullMem = memoryColCache.get('reservations');
    if (!force && fullMem && Date.now() - fullMem.timestamp < MEMORY_CACHE_TTL_MS) {
        recordFirestoreOp({
            kind: 'cache_hit_ram',
            collection: 'reservations',
            docId: `tripId=${tripId}`,
            source: 'getReservationsByTripId',
            docCount: 0,
        });
        return (fullMem.data as Reservation[]).filter(r => r.tripId === tripId);
    }

    // 2. Check targeted per-trip RAM cache (0 reads!)
    const cached = targetedTripReservationsCache.get(tripId);
    if (!force && cached && Date.now() - cached.ts < MEMORY_CACHE_TTL_MS) {
        recordFirestoreOp({
            kind: 'cache_hit_ram',
            collection: 'reservations',
            docId: `tripId=${tripId}`,
            source: 'getReservationsByTripId',
            docCount: 0,
        });
        return mergeWithOfflineQueue('reservations', cached.data).filter(r => r.tripId === tripId);
    }

    // 3. Offline / unavailable fallback using cached collection or IndexedDB vault
    if (!hasValidFirebaseConfig || !db || isOffline()) {
        if (cached) return mergeWithOfflineQueue('reservations', cached.data).filter(r => r.tripId === tripId);
        if (isBrowser() && (isStaffSession() || isStaffOfflineVaultActiveSync())) {
            const idbRes = await vaultGetCollection<Reservation>('reservations');
            if (idbRes && idbRes.length > 0) {
                return mergeWithOfflineQueue('reservations', idbRes).filter(r => r.tripId === tripId);
            }
        }
        return [];
    }

    // 4. Deduplicate concurrent in-flight requests for the same tripId
    if (!force) {
        const existingFlight = targetedTripReservationsInFlight.get(tripId);
        if (existingFlight) return existingFlight;
    }

    const request = (async () => {
        try {
            const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
            const q = query(collection(db, 'reservations'), where('tripId', '==', tripId));
            const snap = await getDocs(q);
            const rows = snap.docs.map(d => ({ id: d.id, ...d.data() } as Reservation));
            recordFirestoreOp({
                kind: 'network_read',
                collection: 'reservations',
                docId: `tripId=${tripId}`,
                source: 'getReservationsByTripId',
                docCount: snap.docs.length,
                durationMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt),
                forceRefresh: force,
            });
            const merged = mergeWithOfflineQueue('reservations', rows).filter(r => r.tripId === tripId);
            targetedTripReservationsCache.set(tripId, { data: merged, ts: Date.now() });
            return merged;
        } catch {
            return cached?.data ?? [];
        } finally {
            targetedTripReservationsInFlight.delete(tripId);
        }
    })();

    targetedTripReservationsInFlight.set(tripId, request);
    return request;
}

/**
 * Targeted batch query for specific passenger IDs (avoids scanning the entire passengers collection).
 * Checks warm RAM collection cache and per-doc RAM cache first (0 reads), then fetches only missing IDs
 * in Firestore `documentId() in [...]` chunks of 30.
 */
export async function getPassengersByIds(
    passengerIds: string[],
    options?: { forceRefresh?: boolean }
): Promise<Passenger[]> {
    const uniqueIds = Array.from(new Set(passengerIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)));
    if (uniqueIds.length === 0) return [];
    const force = Boolean(options?.forceRefresh);
    const now = Date.now();

    // 1. If full passengers collection is already fresh in RAM, resolve in-memory (0 reads!)
    const fullMem = memoryColCache.get('passengers');
    if (!force && fullMem && now - fullMem.timestamp < MEMORY_CACHE_TTL_MS) {
        const idSet = new Set(uniqueIds);
        recordFirestoreOp({
            kind: 'cache_hit_ram',
            collection: 'passengers',
            docId: `batch(${uniqueIds.length})`,
            source: 'getPassengersByIds',
            docCount: 0,
        });
        return (fullMem.data as Passenger[]).filter(p => idSet.has(p.id));
    }

    // 2. Check per-doc RAM cache for each requested passenger
    const resolved = new Map<string, Passenger>();
    const missingIds: string[] = [];

    for (const id of uniqueIds) {
        if (!force) {
            const docEntry = memoryDocCache.get(`passengers_${id}`);
            if (docEntry && now - docEntry.timestamp < MEMORY_CACHE_TTL_MS && docEntry.data) {
                resolved.set(id, docEntry.data as Passenger);
                continue;
            }
        }
        missingIds.push(id);
    }

    if (missingIds.length === 0) {
        recordFirestoreOp({
            kind: 'cache_hit_ram',
            collection: 'passengers',
            docId: `batch(${uniqueIds.length})`,
            source: 'getPassengersByIds',
            docCount: 0,
        });
        return Array.from(resolved.values());
    }

    // 3. Offline fallback from IndexedDB vault if available
    if (!hasValidFirebaseConfig || !db || isOffline()) {
        if (isBrowser() && (isStaffSession() || isStaffOfflineVaultActiveSync())) {
            const idbPax = await vaultGetCollection<Passenger>('passengers');
            if (idbPax && idbPax.length > 0) {
                const missingSet = new Set(missingIds);
                for (const p of mergeWithOfflineQueue('passengers', idbPax)) {
                    if (missingSet.has(p.id)) resolved.set(p.id, p);
                }
            }
        }
        return Array.from(resolved.values());
    }

    // 4. Fetch only missing IDs in Firestore `in` chunks of 30
    const CHUNK_SIZE = 30;
    const chunks: string[][] = [];
    for (let i = 0; i < missingIds.length; i += CHUNK_SIZE) {
        chunks.push(missingIds.slice(i, i + CHUNK_SIZE));
    }

    try {
        const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
        let totalReadDocs = 0;
        const snapshots = await Promise.all(
            chunks.map((chunk) =>
                getDocs(query(collection(db, 'passengers'), where(documentId(), 'in', chunk)))
            )
        );
        const fetchedAt = Date.now();
        for (const snap of snapshots) {
            totalReadDocs += snap.docs.length;
            for (const d of snap.docs) {
                const pax = { id: d.id, ...d.data() } as Passenger;
                resolved.set(pax.id, pax);
                memoryDocCache.set(`passengers_${pax.id}`, { data: pax, timestamp: fetchedAt });
            }
        }
        recordFirestoreOp({
            kind: 'network_read',
            collection: 'passengers',
            docId: `batch(${missingIds.length})`,
            source: 'getPassengersByIds',
            docCount: totalReadDocs,
            durationMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt),
            forceRefresh: force,
        });
    } catch (err) {
        console.warn('[Firestore] Targeted getPassengersByIds failed:', err);
    }

    return mergeWithOfflineQueue('passengers', Array.from(resolved.values()));
}


/**
 * Targeted query for a logged-in passenger and their family members (avoids scanning the entire passengers collection).
 */
export async function getPassengersForUser(
    userId: string,
    options?: { forceRefresh?: boolean }
): Promise<Passenger[]> {
    if (!userId || !hasValidFirebaseConfig || !db) return [];
    const force = Boolean(options?.forceRefresh);

    const fullMem = memoryColCache.get('passengers');
    if (!force && fullMem && Date.now() - fullMem.timestamp < MEMORY_CACHE_TTL_MS) {
        return (fullMem.data as Passenger[]).filter(p => p.id === userId || p.familyOwner === userId);
    }

    const cached = targetedUserPassengersCache.get(userId);
    if (!force && cached && Date.now() - cached.ts < FRESH_LOCALSTORAGE_TTL_MS) {
        return cached.data;
    }

    try {
        const [selfDoc, famSnap] = await Promise.all([
            getDocumentById<Passenger>('passengers', userId, options),
            getDocs(query(collection(db, 'passengers'), where('familyOwner', '==', userId))),
        ]);
        const byId = new Map<string, Passenger>();
        if (selfDoc) byId.set(selfDoc.id, selfDoc);
        famSnap.docs.forEach(d => {
            byId.set(d.id, { id: d.id, ...d.data() } as Passenger);
        });
        const list = Array.from(byId.values());
        targetedUserPassengersCache.set(userId, { data: list, ts: Date.now() });
        return list;
    } catch {
        return cached?.data ?? [];
    }
}

const targetedPassengerReservationsCache = new Map<string, { data: Reservation[]; ts: number }>();

/**
 * Targeted query for reservations belonging to a specific passengerId (avoids scanning the entire reservations collection).
 */
export async function getReservationsForPassenger(
    passengerId: string,
    options?: { forceRefresh?: boolean }
): Promise<Reservation[]> {
    if (!passengerId || !hasValidFirebaseConfig || !db) return [];
    const force = Boolean(options?.forceRefresh);

    const fullMem = memoryColCache.get('reservations');
    if (!force && fullMem && Date.now() - fullMem.timestamp < MEMORY_CACHE_TTL_MS) {
        return (fullMem.data as Reservation[]).filter(
            r => Array.isArray(r.passengerIds) && r.passengerIds.includes(passengerId)
        );
    }

    const cached = targetedPassengerReservationsCache.get(passengerId);
    if (!force && cached && Date.now() - cached.ts < FRESH_LOCALSTORAGE_TTL_MS) {
        return cached.data;
    }

    try {
        const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const q = query(
            collection(db, 'reservations'),
            where('passengerIds', 'array-contains', passengerId)
        );
        const snap = await getDocs(q);
        const rows = snap.docs.map(d => ({ id: d.id, ...d.data() } as Reservation));
        recordFirestoreOp({
            kind: 'network_read',
            collection: 'reservations',
            docId: `passenger=${passengerId}`,
            source: 'getReservationsForPassenger',
            docCount: snap.docs.length,
            durationMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt),
            forceRefresh: force,
        });
        targetedPassengerReservationsCache.set(passengerId, { data: rows, ts: Date.now() });
        return rows;
    } catch {
        return cached?.data ?? [];
    }
}

/**
 * Targeted lookup for passengers matching a small list of DNIs (chunks of 10).
 * Avoids scanning the entire `passengers` collection during public checkout.
 */
export async function getPassengersByDnis(dnis: string[]): Promise<Passenger[]> {
    const cleanDnis = Array.from(
        new Set(dnis.map(d => String(d || '').trim()).filter(Boolean))
    );
    if (cleanDnis.length === 0 || !hasValidFirebaseConfig || !db) return [];

    const fullMem = memoryColCache.get('passengers');
    if (fullMem && Date.now() - fullMem.timestamp < MEMORY_CACHE_TTL_MS) {
        const dniSet = new Set(cleanDnis);
        return (fullMem.data as Passenger[]).filter(p => p.dni && dniSet.has(String(p.dni).trim()));
    }

    const byId = new Map<string, Passenger>();
    for (let i = 0; i < cleanDnis.length; i += 10) {
        const chunk = cleanDnis.slice(i, i + 10);
        try {
            const q = query(collection(db, 'passengers'), where('dni', 'in', chunk));
            const snap = await getDocs(q);
            snap.docs.forEach(d => {
                byId.set(d.id, { id: d.id, ...d.data() } as Passenger);
            });
        } catch {
            // Skip failed chunk without scanning full collection
        }
    }
    return Array.from(byId.values());
}

export async function getDocumentById<T>(
    collectionName: string,
    id: string,
    options?: { forceRefresh?: boolean }
): Promise<T | null> {
    if (!id) return null;
    const forceRefresh = Boolean(options?.forceRefresh);
    const cacheKey = `${collectionName}_${id}`;
    const mem = memoryDocCache.get(cacheKey);
    const memoryAgeMs = mem ? Date.now() - mem.timestamp : null;
    const isOfflineOrUnavailable = !hasValidFirebaseConfig || !db || isOffline();

    const cached = !forceRefresh && !mem ? getCachedDoc<T>(collectionName, id) : null;
    const localStorageAgeMs =
        cached !== null ? getLocalStorageAgeMs(`${DOC_TS_PREFIX}${collectionName}_${id}`) : null;

    const strategy = evaluateCacheReadStrategy({
        forceRefresh,
        isOfflineOrUnavailable,
        memoryAgeMs,
        hasLocalStorageValue: cached !== null,
        localStorageAgeMs,
        freshTtlMs: MEMORY_CACHE_TTL_MS,
        freshLocalStorageTtlMs: FRESH_LOCALSTORAGE_TTL_MS,
        staleTtlMs: STALE_MEMORY_TTL_MS,
    });

    if (strategy === 'offline_fallback') {
        if (mem) return mem.data as T | null;
        const lsDoc = cached ?? getCachedDoc<T>(collectionName, id);
        if (lsDoc !== null) return lsDoc;
        if (isStaffOfflineVaultActiveSync()) {
            const idbDoc = await vaultGetDoc<T>(collectionName, id);
            if (idbDoc !== null) {
                memoryDocCache.set(cacheKey, { data: idbDoc, timestamp: Date.now() });
                return idbDoc;
            }
        }
        return null;
    }

    if (strategy === 'memory_fresh' && mem) {
        recordFirestoreOp({
            kind: 'cache_hit_ram',
            collection: collectionName,
            docId: id,
            source: 'getDocumentById',
            docCount: 1,
        });
        return mem.data as T | null;
    }

    if (strategy === 'localstorage_fresh' && cached !== null) {
        memoryDocCache.set(cacheKey, {
            data: cached,
            timestamp: Date.now() - (localStorageAgeMs ?? 0),
        });
        recordFirestoreOp({
            kind: 'cache_hit_ls',
            collection: collectionName,
            docId: id,
            source: 'getDocumentById',
            docCount: 1,
        });
        return cached;
    }

    if (strategy === 'swr_memory' && mem) {
        startDocNetworkFetch<T>(collectionName, id, false);
        return mem.data as T | null;
    }

    if (strategy === 'swr_localstorage' && cached !== null) {
        memoryDocCache.set(cacheKey, { data: cached, timestamp: Date.now() - MEMORY_CACHE_TTL_MS });
        startDocNetworkFetch<T>(collectionName, id, false);
        return cached;
    }

    const fetchPromise = startDocNetworkFetch<T>(collectionName, id, forceRefresh);
    const fallbackDoc = (mem?.data as T | null | undefined) ?? cached ?? null;
    const timeoutMs = !forceRefresh && fallbackDoc !== null ? 2500 : 12000;
    const result = await raceTimeout(fetchPromise, timeoutMs);
    if (result === TIMEOUT_SYMBOL) {
        if (fallbackDoc !== null) return fallbackDoc;
        if (isStaffOfflineVaultActiveSync()) {
            return vaultGetDoc<T>(collectionName, id);
        }
        return null;
    }
    return result;
}

function generateDocumentId(collectionName: string): string {
    try {
        if (db) {
            return doc(collection(db, collectionName)).id;
        }
    } catch {
        // Fallback if db is unavailable
    }
    return `local_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
}

export async function saveDocument<T extends object>(collectionName: string, data: T, docId?: string): Promise<string> {
    const dataWithoutId = { ...data };
    if ('id' in dataWithoutId) {
        delete (dataWithoutId as any).id;
    }

    const cleanedData = removeUndefined(dataWithoutId);
    const finalId = docId || (data as any)?.id || generateDocumentId(collectionName);

    // 1. Optimistically update RAM, localStorage & IndexedDB immediately so subsequent reads are 0ms
    upsertMemoryCacheEntry(collectionName, finalId, cleanedData);
    upsertCachedDoc(collectionName, finalId, cleanedData);
    void vaultUpsertDocInCollection(collectionName, finalId, cleanedData);
    if (collectionName === 'tours' || collectionName === 'flyers') {
        void vaultDeleteCollection(`${collectionName}__public`);
    }

    // 2. If offline or no valid Firebase config, queue for sync and return immediately without blocking
    if (!hasValidFirebaseConfig || !db || isOffline()) {
        enqueueOfflineMutation('save', collectionName, finalId, cleanedData);
        if (db && hasValidFirebaseConfig) {
            const docRef = doc(db, collectionName, finalId);
            setDoc(docRef, cleanedData, { merge: true }).catch(() => {});
        }
        return finalId;
    }

    // 3. Online: try to persist to Firestore with a fast timeout so flaky connections never hang the UI
    const docRef = doc(db, collectionName, finalId);
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const writePromise = setDoc(docRef, cleanedData, { merge: true });
    writePromise.catch(() => {});

    const result = await raceTimeout(writePromise, NETWORK_TIMEOUT_MS);
    const durationMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt);
    recordFirestoreOp({
        kind: 'write',
        collection: collectionName,
        docId: finalId,
        source: 'saveDocument',
        docCount: 1,
        durationMs,
    });
    if (result === TIMEOUT_SYMBOL) {
        enqueueOfflineMutation('save', collectionName, finalId, cleanedData);
    } else {
        removeOfflineQueueItem(collectionName, finalId);
        if (isPublicCatalogTarget(collectionName, finalId)) {
            schedulePublicCatalogPublish(`save:${collectionName}:${finalId}`);
        }
    }

    return finalId;
}

/**
 * Purges cached user profile documents (admin / employees / passengers) from memory and localStorage
 * so logout or 2FA updates can never serve stale authentication state on the next sign-in.
 */
export function clearCachedUserProfiles(userId?: string): void {
    const userCollections: Array<'admin' | 'employees' | 'passengers'> = ['admin', 'employees', 'passengers'];
    for (const col of userCollections) {
        memoryColCache.delete(col);
        inFlightColFetches.delete(col);
        if (userId) {
            memoryDocCache.delete(`${col}_${userId}`);
            inFlightDocFetches.delete(`${col}_${userId}`);
        } else {
            for (const key of Array.from(memoryDocCache.keys())) {
                if (key.startsWith(`${col}_`)) memoryDocCache.delete(key);
            }
            for (const key of Array.from(inFlightDocFetches.keys())) {
                if (key.startsWith(`${col}_`)) inFlightDocFetches.delete(key);
            }
        }
    }

    if (!isBrowser()) return;
    try {
        const toRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (!key) continue;
            for (const col of userCollections) {
                const exactPrefix = userId
                    ? `${DOC_CACHE_PREFIX}${col}_${userId}`
                    : `${DOC_CACHE_PREFIX}${col}_`;
                if (userId ? key === exactPrefix : key.startsWith(exactPrefix)) {
                    toRemove.push(key);
                }
            }
        }
        for (const k of toRemove) {
            localStorage.removeItem(k);
        }
        // On full logout (no specific userId), wipe cached staff PII collections from IndexedDB
        // unless this device explicitly has an authorized Staff Offline Vault active.
        if (!userId && !isStaffOfflineVaultActiveSync()) {
            const piiCols = [
                'reservations',
                'passengers',
                'employees',
                'admin',
                'sellers',
                'custom_expenses',
                'external_commissions',
                'excursion_incomes',
            ];
            for (const col of piiCols) {
                void vaultDeleteCollection(col);
            }
        }
    } catch {
        // Ignore storage access errors
    }
}

/**
 * Persists a user's 2FA configuration directly to Firestore by atomically replacing the
 * entire `twoFactor` map (no deep-merge ghost keys and no silent timeout/error swallowing).
 * Also synchronizes sibling role documents (admin / employees / passengers) for the same UID
 * so multi-role accounts or Google Sign-In never resurrect an older 2FA configuration.
 */
export async function saveAccountTwoFactorConfig(params: {
    collectionName: 'admin' | 'employees' | 'passengers';
    userId: string;
    twoFactor: Partial<AccountTwoFactorConfig>;
    syncSiblingCollections?: boolean;
}): Promise<AccountTwoFactorConfig> {
    if (!hasValidFirebaseConfig || !db) {
        throw new Error('Firebase no está configurado para guardar los cambios de seguridad.');
    }
    if (isOffline()) {
        throw new Error('Necesitás conexión a internet para activar o desactivar 2FA.');
    }

    const normalized = normalizeTwoFactorConfigForSave(params.twoFactor);
    const cleanedTwoFactor = removeUndefined(normalized);

    const writeExactTwoFactor = async (col: 'admin' | 'employees' | 'passengers', id: string) => {
        const ref = doc(db, col, id);
        try {
            await updateDoc(ref, { twoFactor: cleanedTwoFactor });
        } catch (err: any) {
            if (err?.code === 'not-found') {
                await setDoc(ref, { twoFactor: cleanedTwoFactor }, { mergeFields: ['twoFactor'] });
            } else {
                throw err;
            }
        }
        removeOfflineQueueItem(col, id);
        invalidateMemoryCache(col, id);
        upsertCachedDoc(col, id, { twoFactor: cleanedTwoFactor });
    };

    // Primary write MUST succeed — propagate real errors to the caller instead of silently succeeding
    await writeExactTwoFactor(params.collectionName, params.userId);

    // Keep sibling role documents for the same UID in sync (e.g., admin/employee also having a passenger profile)
    if (params.syncSiblingCollections !== false) {
        const allCols: Array<'admin' | 'employees' | 'passengers'> = ['admin', 'employees', 'passengers'];
        const siblings = allCols.filter((c) => c !== params.collectionName);
        await Promise.all(
            siblings.map(async (siblingCol) => {
                try {
                    const siblingRef = doc(db, siblingCol, params.userId);
                    const snap = await getDoc(siblingRef);
                    if (snap.exists()) {
                        await updateDoc(siblingRef, { twoFactor: cleanedTwoFactor });
                        removeOfflineQueueItem(siblingCol, params.userId);
                        invalidateMemoryCache(siblingCol, params.userId);
                        upsertCachedDoc(siblingCol, params.userId, { twoFactor: cleanedTwoFactor });
                    }
                } catch {
                    // Best-effort sync for sibling collections (ignore if user lacks permission or doc doesn't exist)
                }
            })
        );
    }

    if (isBrowser()) {
        window.dispatchEvent(
            new CustomEvent('ytl-user-twofactor-updated', {
                detail: { userId: params.userId, twoFactor: normalized },
            })
        );
    }

    return normalized;
}

export async function deleteDocument(collectionName: string, id: string): Promise<void> {
    if (!id) return;

    // 1. Optimistically remove from RAM, localStorage and IndexedDB immediately
    removeMemoryCacheEntry(collectionName, id);
    removeCachedDoc(collectionName, id);
    void vaultRemoveDocFromCollection(collectionName, id);
    if (collectionName === 'tours' || collectionName === 'flyers') {
        void vaultDeleteCollection(`${collectionName}__public`);
    }

    // 2. If offline, enqueue deletion and return immediately
    if (!hasValidFirebaseConfig || !db || isOffline()) {
        enqueueOfflineMutation('delete', collectionName, id);
        if (db && hasValidFirebaseConfig) {
            const docRef = doc(db, collectionName, id);
            deleteDoc(docRef).catch(() => {});
        }
        return;
    }

    // 3. Online: attempt delete with fast timeout
    const docRef = doc(db, collectionName, id);
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const delPromise = deleteDoc(docRef);
    delPromise.catch(() => {});

    const result = await raceTimeout(delPromise, NETWORK_TIMEOUT_MS);
    const durationMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt);
    recordFirestoreOp({
        kind: 'delete',
        collection: collectionName,
        docId: id,
        source: 'deleteDocument',
        docCount: 1,
        durationMs,
    });
    if (result === TIMEOUT_SYMBOL) {
        enqueueOfflineMutation('delete', collectionName, id);
    } else {
        removeOfflineQueueItem(collectionName, id);
        if (isPublicCatalogTarget(collectionName, id)) {
            schedulePublicCatalogPublish(`delete:${collectionName}:${id}`);
        }
    }
}

export interface RamCacheEntryInfo {
    key: string;
    type: 'collection' | 'document';
    itemCount: number;
    ageSeconds: number;
    status: 'fresh' | 'stale' | 'expired';
    oversizedForLocalStorage: boolean;
}

export function getFirestoreCacheDiagnostics(): {
    entries: RamCacheEntryInfo[];
    inFlightRequests: number;
    deniedCollections: string[];
} {
    const now = Date.now();
    const entries: RamCacheEntryInfo[] = [];

    for (const [col, val] of memoryColCache.entries()) {
        const ageMs = Math.max(0, now - val.timestamp);
        entries.push({
            key: col,
            type: 'collection',
            itemCount: Array.isArray(val.data) ? val.data.length : 0,
            ageSeconds: Math.round(ageMs / 1000),
            status: ageMs < MEMORY_CACHE_TTL_MS ? 'fresh' : ageMs < STALE_MEMORY_TTL_MS ? 'stale' : 'expired',
            oversizedForLocalStorage: oversizedLocalStorageCollections.has(col),
        });
    }

    for (const [docKey, val] of memoryDocCache.entries()) {
        const ageMs = Math.max(0, now - val.timestamp);
        entries.push({
            key: docKey,
            type: 'document',
            itemCount: val.data ? 1 : 0,
            ageSeconds: Math.round(ageMs / 1000),
            status: ageMs < MEMORY_CACHE_TTL_MS ? 'fresh' : ageMs < STALE_MEMORY_TTL_MS ? 'stale' : 'expired',
            oversizedForLocalStorage: false,
        });
    }

    entries.sort((a, b) => a.ageSeconds - b.ageSeconds);
    return {
        entries,
        inFlightRequests: inFlightColFetches.size + inFlightDocFetches.size,
        deniedCollections: Array.from(deniedCollectionsCache.keys()),
    };
}

export function clearFirestoreRamAndLocalCache(): number {
    memoryColCache.clear();
    memoryDocCache.clear();
    inFlightColFetches.clear();
    inFlightDocFetches.clear();
    deniedCollectionsCache.clear();
    deniedDocsCache.clear();
    targetedTripReservationsCache.clear();
    targetedUserPassengersCache.clear();
    targetedPassengerReservationsCache.clear();

    let removedLsKeys = 0;
    if (isBrowser()) {
        try {
            const toRemove: string[] = [];
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (
                    k &&
                    (k.startsWith(COL_CACHE_PREFIX) ||
                        k.startsWith(DOC_CACHE_PREFIX) ||
                        k.startsWith(COL_TS_PREFIX) ||
                        k.startsWith(DOC_TS_PREFIX))
                ) {
                    toRemove.push(k);
                }
            }
            toRemove.forEach((k) => {
                localStorage.removeItem(k);
                removedLsKeys++;
            });
            // Also clear transient IndexedDB collection cache when Staff Offline Vault is not active
            if (!isStaffOfflineVaultActiveSync()) {
                const transientIdbCols = [
                    'tours',
                    'tours__public',
                    'flyers',
                    'flyers__public',
                    'reservations',
                    'passengers',
                    'employees',
                    'sellers',
                ];
                for (const col of transientIdbCols) {
                    void vaultDeleteCollection(col);
                }
            }
        } catch {}
    }
    return removedLsKeys;
}


// --- Specific Logic ---

export async function getChatbotNode(nodeId: string): Promise<ChatbotNode | null> {
    return getDocumentById<ChatbotNode>('chatbot_flows', nodeId);
}

export async function isUsernameUnique(username: string, currentUserId?: string): Promise<boolean> {
    if (!username) return false;

    const checkCachedCollection = (colName: string): boolean => {
        const cached = getCachedCollection<any>(colName) || [];
        const matches = cached.filter(item => item.username === username);
        if (matches.length === 0) return true;
        return matches.every(item => item.id === currentUserId);
    };

    if (isOffline() || !hasValidFirebaseConfig || !db) {
        return (
            checkCachedCollection('passengers') &&
            checkCachedCollection('employees') &&
            checkCachedCollection('admin')
        );
    }

    const checkCollection = async (colName: string) => {
        const q = query(collection(db, colName), where("username", "==", username));
        const querySnapshot = await raceTimeout(getDocs(q), 6000);
        if (querySnapshot === TIMEOUT_SYMBOL) {
            return checkCachedCollection(colName);
        }
        if (querySnapshot.empty) return true;
        return querySnapshot.docs.every(d => d.id === currentUserId);
    };

    const isUniqueInPassengers = await checkCollection('passengers');
    const isUniqueInEmployees = await checkCollection('employees');
    const isUniqueInAdmin = await checkCollection('admin');

    return isUniqueInPassengers && isUniqueInEmployees && isUniqueInAdmin;
}

export async function isDniUnique(dni: string, currentUserId?: string): Promise<boolean> {
    if (!dni || dni.trim() === '') return true;

    const checkCached = (): boolean => {
        const cachedPassengers = getCachedCollection<Passenger>('passengers') || [];
        const matching = cachedPassengers.filter(p => p.dni === dni);
        if (matching.length === 0) return true;
        if (currentUserId && matching.every(p => p.id === currentUserId)) return true;
        for (const passenger of matching) {
            if (passenger.id !== currentUserId && passenger.email && passenger.email.trim() !== '') {
                return false;
            }
        }
        return true;
    };

    if (isOffline() || !hasValidFirebaseConfig || !db) {
        return checkCached();
    }

    const q = query(collection(db, 'passengers'), where('dni', '==', dni));
    const querySnapshot = await raceTimeout(getDocs(q), 6000);
    if (querySnapshot === TIMEOUT_SYMBOL) {
        return checkCached();
    }

    if (querySnapshot.empty) {
        return true;
    }

    if (currentUserId && querySnapshot.docs.every(d => d.id === currentUserId)) {
        return true;
    }
    
    for (const d of querySnapshot.docs) {
        const passenger = d.data() as Passenger;
        if (d.id !== currentUserId && passenger.email && passenger.email.trim() !== '') {
            return false; 
        }
    }
    
    return true;
}


// --- Authentication Logic ---

type UserRole = 'client' | 'admin' | 'employee';

type HandleLoginResponse = {
  user: Passenger | Employee;
  firebaseUser: FirebaseAuthUser;
  availableRoles: UserRole[];
  primaryRole: UserRole;
  profilesToSelect?: { user: Passenger | Employee; role: UserRole }[];
};


export async function handleLogin(identifier: string, password_provided: string): Promise<HandleLoginResponse> {
    if (isOffline()) {
        throw new Error("El inicio de sesión requiere conexión a internet.");
    }

    let allFoundRecords: { user: Passenger | Employee, role: UserRole }[] = [];
    const foundUserIds = new Set<string>();

    const collectionsToSearch: { name: 'admin' | 'employees' | 'passengers', role: 'admin' | 'employee' | 'client'}[] = [
        { name: 'passengers', role: 'client' },
        { name: 'employees', role: 'employee' },
        { name: 'admin', role: 'admin' }
    ];
    
    for (const colInfo of collectionsToSearch) {
        const queries = [
            query(collection(db, colInfo.name), where("email", "==", identifier)),
            query(collection(db, colInfo.name), where("dni", "==", identifier)),
            query(collection(db, colInfo.name), where("username", "==", identifier))
        ];

        for (const q of queries) {
            const querySnapshot = await getDocs(q);
            if (!querySnapshot.empty) {
                querySnapshot.docs.forEach(userDoc => {
                    if (!foundUserIds.has(userDoc.id)) {
                        const userData = { id: userDoc.id, ...userDoc.data() } as Passenger | Employee;
                        if ((userData as any).email) {
                            allFoundRecords.push({ user: userData, role: colInfo.role });
                            foundUserIds.add(userDoc.id);
                        }
                    }
                });
            }
        }
    }
    
    const uniqueRecords = allFoundRecords.filter((v,i,a)=>a.findIndex(t=>(t.user.id === v.user.id && t.role === v.role))===i)


    if (uniqueRecords.length === 0) {
        throw new Error("Credenciales incorrectas o la cuenta no existe.");
    }

    const validProfiles: { user: Passenger | Employee, role: UserRole, firebaseUser: FirebaseAuthUser }[] = [];
    
    for (const record of uniqueRecords) {
        try {
            if ((record.user as any).email) {
                const credential = await signInWithEmailAndPassword(auth, (record.user as any).email, password_provided);
                if (credential.user) {
                     if (!credential.user.emailVerified) {
                        const error = new Error("Por favor, verifica tu correo electrónico antes de iniciar sesión.");
                        (error as any).code = 'auth/email-not-verified';
                        throw error;
                    }
                    validProfiles.push({ ...record, firebaseUser: credential.user });
                }
            }
        } catch (error: any) {
            if (error.code === 'auth/email-not-verified') throw error;
        }
    }


    if (validProfiles.length === 0) {
        throw new Error("La contraseña es incorrecta o la cuenta no está verificada.");
    }
    
    if (validProfiles.length > 1) {
        return {
            user: validProfiles[0].user,
            firebaseUser: validProfiles[0].firebaseUser,
            availableRoles: [],
            primaryRole: 'client',
            profilesToSelect: validProfiles.map(p => ({ user: p.user, role: p.role }))
        };
    }

    const authenticatedProfile = validProfiles[0];
    const { user: mainUser, firebaseUser } = authenticatedProfile;

    const [adminUser, employeeUser, passengerUser] = await Promise.all([
        getDocumentById<Employee>('admin', firebaseUser.uid, { forceRefresh: true }),
        getDocumentById<Employee>('employees', firebaseUser.uid, { forceRefresh: true }),
        getDocumentById<Passenger>('passengers', firebaseUser.uid, { forceRefresh: true })
    ]);
    
    const finalUserRecords: { user: Passenger | Employee, role: UserRole }[] = [];
    if (adminUser) finalUserRecords.push({ user: adminUser, role: 'admin'});
    if (employeeUser) finalUserRecords.push({ user: employeeUser, role: 'employee'});
    if (passengerUser) finalUserRecords.push({ user: passengerUser, role: 'client'});

    const availableRoles = [...new Set(finalUserRecords.map(r => r.role))];
    const primaryRecord = finalUserRecords.find(r => r.role === 'admin') || finalUserRecords.find(r => r.role === 'employee') || finalUserRecords.find(r => r.user.id === mainUser.id) || finalUserRecords[0];
    
    if (!primaryRecord) {
        throw new Error("No se pudo encontrar un perfil para el usuario autenticado.");
    }

    return { user: primaryRecord.user, firebaseUser, availableRoles, primaryRole: primaryRecord.role };
}


export async function resendVerificationEmail(identifier: string, password_provided: string): Promise<void> {
    const actionCodeSettings = {
        url: `${window.location.origin}/auth/action`,
        handleCodeInApp: true,
    };
    
    try {
        await handleLogin(identifier, password_provided);
    } catch (error: any) {
        if (error.code === 'auth/email-not-verified') {
            let emailToSend: string | undefined;
             const collectionsToSearch: ('admin' | 'employees' | 'passengers')[] = ['admin', 'employees', 'passengers'];
            for (const colName of collectionsToSearch) {
                const queries = [
                    query(collection(db, colName), where("email", "==", identifier)),
                    query(collection(db, colName), where("dni", "==", identifier)),
                    query(collection(db, colName), where("username", "==", identifier))
                ];
                for (const q of queries) {
                    const snapshot = await getDocs(q);
                    const userDoc = snapshot.docs[0];
                    if (userDoc?.data()?.email) {
                        emailToSend = userDoc.data().email;
                        break;
                    }
                }
                if (emailToSend) break;
            }
            
            if (!emailToSend) {
                throw new Error("No se pudo encontrar un correo asociado a este usuario para reenviar la verificación.");
            }
            const userCredential = await signInWithEmailAndPassword(auth, emailToSend, password_provided);
            if (userCredential.user && !userCredential.user.emailVerified) {
                 await sendEmailVerification(userCredential.user, actionCodeSettings);
            }
        } else {
            throw error;
        }
    }
}


export async function registerPassenger(formData: { username: string; firstName: string; lastName: string; email: string; password: string; dni: string; }): Promise<void> {
    if (isOffline()) {
        throw new Error("El registro de nuevas cuentas requiere conexión a internet.");
    }
    if (!formData.username || !formData.firstName || !formData.lastName || !formData.email || !formData.password || !formData.dni) {
        throw new Error("Todos los campos son obligatorios.");
    }
    const passError = validatePassword(formData.password);
    if (passError) throw new Error(passError);

    const isUniqueUser = await isUsernameUnique(formData.username);
    if (!isUniqueUser) throw new Error("El nombre de usuario ya está en uso.");
    
    const isDniAvailable = await isDniUnique(formData.dni);
    if (!isDniAvailable) {
        throw new Error("Este DNI ya está registrado con una cuenta de correo electrónico. Por favor, inicia sesión.");
    }
    
    const dniQuery = query(collection(db, "passengers"), where("dni", "==", formData.dni));
    const querySnapshot = await getDocs(dniQuery);
    const existingPassengerDoc = querySnapshot.docs.find(d => !d.data().email);

    const baseFamilyName = `Familia ${formData.lastName}`.trim();
    let familyName = baseFamilyName;
    let suffix = 2;
    while (true) {
        const fq = query(collection(db, 'passengers'), where('family', '==', familyName));
        const fsnap = await getDocs(fq);
        if (fsnap.empty) break;
        const hasConflict = fsnap.docs.some(d => {
            const data = d.data();
            return data.familyOwner && data.familyOwner !== existingPassengerDoc?.id;
        });
        if (!hasConflict) break;
        familyName = `${baseFamilyName} ${suffix}`;
        suffix++;
    }

    const userCredential = await createUserWithEmailAndPassword(auth, formData.email, formData.password);
    const authUser = userCredential.user;
    
    if (existingPassengerDoc) {
        const batch = writeBatch(db);
        const newDocRef = doc(db, "passengers", authUser.uid);
        batch.set(newDocRef, {
            ...existingPassengerDoc.data(),
            id: authUser.uid,
            fullName: `${formData.firstName} ${formData.lastName}`.trim(),
            firstName: formData.firstName,
            lastName: formData.lastName,
            username: formData.username,
            email: formData.email,
            family: existingPassengerDoc.data().family || familyName,
            familyOwner: authUser.uid,
        });
        batch.delete(doc(db, "passengers", existingPassengerDoc.id));
        await batch.commit();
    } else {
        await saveDocument('passengers', {
            id: authUser.uid,
            fullName: `${formData.firstName} ${formData.lastName}`.trim(),
            firstName: formData.firstName,
            lastName: formData.lastName,
            dni: formData.dni,
            email: formData.email,
            username: formData.username,
            family: familyName,
            familyOwner: authUser.uid,
            nationality: 'Argentina',
            tierId: 'adult',
        }, authUser.uid);
    }
    
    const actionCodeSettings = {
        url: `${window.location.origin}/auth/action`,
        handleCodeInApp: true,
    };
    await sendEmailVerification(authUser, actionCodeSettings);

    const verificationCode = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await setDoc(doc(db, 'verification_codes', authUser.uid), {
        code: verificationCode,
        expiresAt,
        email: formData.email,
        createdAt: new Date(),
    });
}


// --- Google OAuth ---

export async function signInWithGoogle(): Promise<{
    isNewUser: boolean;
    firebaseUser: FirebaseAuthUser;
    firestoreProfile: Passenger | Employee | null;
    availableRoles: string[];
}> {
    if (isOffline()) {
        throw new Error("El inicio de sesión con Google requiere conexión a internet.");
    }
    const provider = new GoogleAuthProvider();
    const result = await signInWithPopup(auth, provider);
    const firebaseUser = result.user;

    const [adminProfile, employeeProfile, passengerProfile] = await Promise.all([
        getDocumentById<Employee>('admin', firebaseUser.uid, { forceRefresh: true }),
        getDocumentById<Employee>('employees', firebaseUser.uid, { forceRefresh: true }),
        getDocumentById<Passenger>('passengers', firebaseUser.uid, { forceRefresh: true }),
    ]);

    const availableRoles: string[] = [];
    if (adminProfile) availableRoles.push('admin');
    if (employeeProfile) availableRoles.push('employee');
    if (passengerProfile) availableRoles.push('client');

    const primaryProfile = adminProfile || employeeProfile || passengerProfile || null;

    return {
        isNewUser: availableRoles.length === 0,
        firebaseUser,
        firestoreProfile: primaryProfile,
        availableRoles,
    };
}

export async function completeGoogleRegistration(
    firebaseUser: FirebaseAuthUser,
    profileData: { username: string; firstName: string; lastName: string; dni: string; phone?: string; }
): Promise<void> {
    if (!profileData.username || !profileData.firstName || !profileData.lastName || !profileData.dni) {
        throw new Error("Todos los campos son obligatorios.");
    }

    const isUniqueUser = await isUsernameUnique(profileData.username);
    if (!isUniqueUser) throw new Error("El nombre de usuario ya está en uso.");

    const isDniAvailable = await isDniUnique(profileData.dni);
    if (!isDniAvailable) throw new Error("Este DNI ya está registrado con otra cuenta.");

    const baseFamilyName = `Familia ${profileData.lastName}`.trim();
    let familyName = baseFamilyName;
    let suffix = 2;
    while (true) {
        const fq = query(collection(db, 'passengers'), where('family', '==', familyName));
        const fsnap = await getDocs(fq);
        if (fsnap.empty) break;
        const hasConflict = fsnap.docs.some(d => {
            const data = d.data();
            return data.familyOwner && data.familyOwner !== firebaseUser.uid;
        });
        if (!hasConflict) break;
        familyName = `${baseFamilyName} ${suffix}`;
        suffix++;
    }

    const dniQuery = query(collection(db, 'passengers'), where('dni', '==', profileData.dni));
    const existingSnap = await getDocs(dniQuery);
    const existingDoc = existingSnap.docs.find(d => !d.data().email);

    if (existingDoc) {
        const batch = writeBatch(db);
        batch.set(doc(db, 'passengers', firebaseUser.uid), {
            ...existingDoc.data(),
            id: firebaseUser.uid,
            fullName: `${profileData.firstName} ${profileData.lastName}`.trim(),
            firstName: profileData.firstName,
            lastName: profileData.lastName,
            username: profileData.username,
            email: firebaseUser.email || '',
            phone: profileData.phone || existingDoc.data().phone || '',
            family: existingDoc.data().family || familyName,
            familyOwner: firebaseUser.uid,
        });
        batch.delete(doc(db, 'passengers', existingDoc.id));
        await batch.commit();
    } else {
        await saveDocument('passengers', {
            id: firebaseUser.uid,
            fullName: `${profileData.firstName} ${profileData.lastName}`.trim(),
            firstName: profileData.firstName,
            lastName: profileData.lastName,
            dni: profileData.dni,
            email: firebaseUser.email || '',
            phone: profileData.phone || '',
            username: profileData.username,
            family: familyName,
            familyOwner: firebaseUser.uid,
            nationality: 'Argentina',
            tierId: 'adult',
        }, firebaseUser.uid);
    }
}


export const validatePassword = (pass: string) => {
    if (pass.length < 8) return "Debe tener al menos 8 caracteres.";
    if (!/[A-Z]/.test(pass)) return "Debe incluir al menos una mayúscula.";
    if (!/[a-z]/.test(pass)) return "Debe incluir al menos una minúscula.";
    if (!/\d/.test(pass)) return "Debe incluir al menos un número.";
    if (!/[^A-Za-z0-9]/.test(pass)) return "Debe incluir al menos un símbolo (ej. !@#$).";
    return null;
}

export async function seedInitialAdmin() {
    if (isOffline() || !hasValidFirebaseConfig || !db) return;
    try {
        const adminEmail = 'admin@yotellevo.com';
        const q = query(collection(db, 'admin'), where('email', '==', adminEmail));
        const adminSnapshot = await raceTimeout(getDocs(q), 8000);
        if (adminSnapshot === TIMEOUT_SYMBOL) return;

        if (adminSnapshot.empty) {
            const adminData: Partial<Employee> = {
                name: 'Administrador',
                username: 'admin',
                email: adminEmail,
            };
            await addDoc(collection(db, "admin"), adminData);
        }
    } catch {
        // Ignore when offline or unauthenticated
    }
}


// --- New Employee Registration Service ---
interface EmployeeRegistrationData {
  tempEmployeeId: string;
  tempEmployeeData: Employee;
  email: string;
  password: string;
  username: string;
  phone: string;
}

export async function handleEmployeeRegistration(data: EmployeeRegistrationData): Promise<HandleLoginResponse> {
  if (isOffline()) {
    throw new Error("El registro de empleados requiere conexión a internet.");
  }
  const { tempEmployeeId, tempEmployeeData, email, password, username, phone } = data;

  const userCredential = await createUserWithEmailAndPassword(auth, email, password);
  const authUser = userCredential.user;

  if (!authUser) {
    throw new Error("La creación del usuario en Firebase Authentication ha fallado.");
  }
  
  const actionCodeSettings = {
    url: `${window.location.origin}/auth/action`,
    handleCodeInApp: true,
  };
  await sendEmailVerification(authUser, actionCodeSettings);

  const batch = writeBatch(db);

  const employeeDocRef = doc(db, 'employees', authUser.uid);
  const employeeData: Employee = {
    ...tempEmployeeData,
    id: authUser.uid,
    email: email,
    username: username,
    phone: phone || tempEmployeeData.phone || '',
  };
  delete (employeeData as any).password;
  batch.set(employeeDocRef, employeeData);

  const nameParts = tempEmployeeData.name.trim().split(' ');
  const firstName = nameParts[0] || '';
  const lastName = nameParts.slice(1).join(' ');

  const passengerDocRef = doc(db, 'passengers', authUser.uid);
  const passengerData: Passenger = {
    id: authUser.uid,
    fullName: tempEmployeeData.name,
    firstName,
    lastName,
    dni: tempEmployeeData.dni,
    email: email,
    username: username,
    phone: phone || tempEmployeeData.phone || '',
    nationality: "Argentina",
    tierId: "adult",
  };
  batch.set(passengerDocRef, passengerData);

  const tempDocRef = doc(db, "employees", tempEmployeeId);
  batch.delete(tempDocRef);

  await batch.commit();

  const loginResponse = await handleLogin(email, password);
  
  return loginResponse;
}


// --- Specific Functions ---
export const getTourById = (id: string): Promise<Tour | null> => getDocumentById<Tour>('tours', id);
export const saveTour = (tour: Partial<Tour>, id?: string): Promise<string> => saveDocument<Tour>('tours', tour as Tour, id);
export const saveReservation = (reservation: Partial<Reservation>, id?: string): Promise<string> => saveDocument<Reservation>('reservations', reservation as Reservation, id);

export const savePassenger = async (passengerData: Partial<Passenger>, id?: string, collectionName: 'passengers' | 'employees' = 'passengers'): Promise<string> => {
    const finalId = id || passengerData.id;
    
    let dobValue: Date | null = null;
    if (passengerData.dob) {
        const dob = passengerData.dob as any;
        if (dob instanceof Date) {
            dobValue = dob;
        } else if (typeof dob.toDate === 'function') {
            dobValue = dob.toDate();
        } else if (typeof dob === 'string' || typeof dob === 'number') {
            const parsedDate = new Date(dob);
            if (!isNaN(parsedDate.getTime())) {
                dobValue = parsedDate;
            }
        }
    }
    
    const dataToSave: Partial<Passenger> = { ...passengerData };
    if (dobValue) {
        dataToSave.dob = dobValue;
    }

    return saveDocument(collectionName, dataToSave, finalId);
};

export const saveCommissionSettings = (settings: CommissionSettings): Promise<string> => saveDocument<CommissionSettings>('settings', settings, 'commissions');

// --- Cursor-Based Firestore Pagination & Aggregation Helpers ---

export interface PaginatedFirestoreResult<T> {
    items: T[];
    lastDoc: QueryDocumentSnapshot<DocumentData> | null;
    hasMore: boolean;
}

export async function getPaginatedCollection<T extends { id: string }>(
    collectionName: string,
    options?: {
        pageSize?: number;
        cursor?: QueryDocumentSnapshot<DocumentData> | null;
        orderByField?: string;
        direction?: 'asc' | 'desc';
    }
): Promise<PaginatedFirestoreResult<T>> {
    const pageSize = Math.max(1, Math.min(options?.pageSize ?? 25, 100));
    if (!hasValidFirebaseConfig || !db || isOffline()) {
        const cached = getCachedCollectionSync<T>(collectionName) || [];
        return {
            items: cached.slice(0, pageSize),
            lastDoc: null,
            hasMore: cached.length > pageSize,
        };
    }

    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const orderConstraint = options?.orderByField
        ? orderBy(options.orderByField, options.direction ?? 'desc')
        : orderBy(documentId(), options?.direction ?? 'asc');

    const constraints = options?.cursor
        ? [orderConstraint, startAfter(options.cursor), limit(pageSize + 1)]
        : [orderConstraint, limit(pageSize + 1)];

    const snap = await getDocs(query(collection(db, collectionName), ...constraints));
    const hasMore = snap.docs.length > pageSize;
    const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    const items = docs.map((d) => ({ id: d.id, ...d.data() } as T));
    const durationMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt);

    recordFirestoreOp({
        kind: 'network_read',
        collection: collectionName,
        source: 'getPaginatedCollection',
        docCount: snap.docs.length,
        durationMs,
    });

    return {
        items,
        lastDoc: docs.length > 0 ? docs[docs.length - 1] : null,
        hasMore,
    };
}

export async function getCollectionCount(collectionName: string): Promise<number> {
    if (!hasValidFirebaseConfig || !db || isOffline()) {
        return getCachedCollectionSync(collectionName)?.length ?? 0;
    }
    try {
        const snap = await getCountFromServer(collection(db, collectionName));
        recordFirestoreOp({
            kind: 'network_read',
            collection: collectionName,
            source: 'getCollectionCount',
            docCount: 1,
            durationMs: 0,
        });
        return snap.data().count;
    } catch {
        return getCachedCollectionSync(collectionName)?.length ?? 0;
    }
}


import { collection, addDoc, getDocs, query, orderBy, limit } from 'firebase/firestore';
import { db } from './firebase';
import type { SecurityAuditLog } from './types';
import { recordFirestoreOp } from './dev-telemetry';

const SECURITY_LOGS_COLLECTION = 'security_logs';

const SECURITY_LOGS_CACHE_TTL_MS = 5 * 60_000;
const SECURITY_LOGS_LS_KEY = 'ytl_cache_security_logs_v1';
let securityLogsCache: { data: SecurityAuditLog[]; ts: number; maxItems: number } | null = null;
let inFlightSecurityLogsFetch: { promise: Promise<SecurityAuditLog[]>; maxItems: number } | null = null;

function readSecurityLogsFromLocalStorage(
  maxItems: number
): { data: SecurityAuditLog[]; ts: number; maxItems: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SECURITY_LOGS_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      data?: SecurityAuditLog[];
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
    if (Date.now() - parsed.ts >= SECURITY_LOGS_CACHE_TTL_MS) return null;
    return { data: parsed.data, ts: parsed.ts, maxItems: parsed.maxItems };
  } catch {
    return null;
  }
}

function writeSecurityLogsToLocalStorage(
  data: SecurityAuditLog[],
  ts: number,
  maxItems: number
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SECURITY_LOGS_LS_KEY, JSON.stringify({ data, ts, maxItems }));
  } catch {}
}

function clearSecurityLogsCache(): void {
  securityLogsCache = null;
  inFlightSecurityLogsFetch = null;
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(SECURITY_LOGS_LS_KEY);
    } catch {}
  }
}

export async function recordSecurityEvent(
  event: Omit<SecurityAuditLog, 'id' | 'timestamp' | 'userAgent'>
): Promise<void> {
  if (!db) return;
  try {
    const payload: Omit<SecurityAuditLog, 'id'> = {
      ...event,
      timestamp: new Date().toISOString(),
      userAgent:
        typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 180) : undefined,
    };
    await addDoc(collection(db, SECURITY_LOGS_COLLECTION), payload);
    clearSecurityLogsCache();
  } catch {
    // Best-effort audit logging: never block user actions if offline or rules reject
  }
}

export async function fetchRecentSecurityLogs(
  maxItems = 50,
  forceRefresh = false
): Promise<SecurityAuditLog[]> {
  if (!db) return [];
  if (
    !forceRefresh &&
    securityLogsCache &&
    securityLogsCache.maxItems >= maxItems &&
    Date.now() - securityLogsCache.ts < SECURITY_LOGS_CACHE_TTL_MS
  ) {
    recordFirestoreOp({
      kind: 'cache_hit_ram',
      collection: SECURITY_LOGS_COLLECTION,
      source: 'fetchRecentSecurityLogs',
      docCount: securityLogsCache.data.length,
    });
    return securityLogsCache.data.slice(0, maxItems);
  }

  if (!forceRefresh) {
    const lsCached = readSecurityLogsFromLocalStorage(maxItems);
    if (lsCached) {
      securityLogsCache = lsCached;
      recordFirestoreOp({
        kind: 'cache_hit_ls',
        collection: SECURITY_LOGS_COLLECTION,
        source: 'fetchRecentSecurityLogs',
        docCount: lsCached.data.length,
      });
      return lsCached.data.slice(0, maxItems);
    }
  }

  // Deduplicate simultaneous requests from desktop + mobile admin headers
  if (!forceRefresh && inFlightSecurityLogsFetch && inFlightSecurityLogsFetch.maxItems >= maxItems) {
    const shared = await inFlightSecurityLogsFetch.promise;
    return shared.slice(0, maxItems);
  }

  const fetchLimit = Math.max(maxItems, 50);
  const promise = (async (): Promise<SecurityAuditLog[]> => {
    try {
      const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const q = query(
        collection(db, SECURITY_LOGS_COLLECTION),
        orderBy('timestamp', 'desc'),
        limit(fetchLimit)
      );
      const snap = await getDocs(q);
      const rows = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<SecurityAuditLog, 'id'>),
      }));
      recordFirestoreOp({
        kind: 'network_read',
        collection: SECURITY_LOGS_COLLECTION,
        source: 'fetchRecentSecurityLogs',
        docCount: snap.docs.length,
        durationMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt),
        forceRefresh,
      });
      const now = Date.now();
      securityLogsCache = { data: rows, ts: now, maxItems: fetchLimit };
      writeSecurityLogsToLocalStorage(rows, now, fetchLimit);
      return rows;
    } catch {
      return securityLogsCache?.data ?? [];
    }
  })();

  inFlightSecurityLogsFetch = { promise, maxItems: fetchLimit };
  try {
    const result = await promise;
    return result.slice(0, maxItems);
  } finally {
    if (inFlightSecurityLogsFetch?.promise === promise) {
      inFlightSecurityLogsFetch = null;
    }
  }
}

import { collection, addDoc, getDocs, query, orderBy, limit } from 'firebase/firestore';
import { db } from './firebase';
import type { SecurityAuditLog } from './types';

const SECURITY_LOGS_COLLECTION = 'security_logs';

const SECURITY_LOGS_CACHE_TTL_MS = 5 * 60_000;
let securityLogsCache: { data: SecurityAuditLog[]; ts: number; maxItems: number } | null = null;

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
    securityLogsCache = null;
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
    return securityLogsCache.data.slice(0, maxItems);
  }
  try {
    const q = query(
      collection(db, SECURITY_LOGS_COLLECTION),
      orderBy('timestamp', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SecurityAuditLog, 'id'>),
    }));
    securityLogsCache = { data: rows, ts: Date.now(), maxItems };
    return rows;
  } catch {
    return securityLogsCache?.data.slice(0, maxItems) ?? [];
  }
}

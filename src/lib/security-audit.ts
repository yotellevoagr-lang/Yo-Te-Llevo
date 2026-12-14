import { collection, addDoc, getDocs, query, orderBy, limit } from 'firebase/firestore';
import { db } from './firebase';
import type { SecurityAuditLog } from './types';

const SECURITY_LOGS_COLLECTION = 'security_logs';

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
  } catch {
    // Best-effort audit logging: never block user actions if offline or rules reject
  }
}

export async function fetchRecentSecurityLogs(maxItems = 50): Promise<SecurityAuditLog[]> {
  if (!db) return [];
  try {
    const q = query(
      collection(db, SECURITY_LOGS_COLLECTION),
      orderBy('timestamp', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SecurityAuditLog, 'id'>),
    }));
  } catch {
    return [];
  }
}

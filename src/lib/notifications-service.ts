import { collection, addDoc, getDocs, query, orderBy, limit, deleteDoc, doc } from 'firebase/firestore';
import { db } from './firebase';
import type { ManualNotificationDoc } from './notifications-utils';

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

export async function fetchManualNotifications(maxItems = 25): Promise<ManualNotificationDoc[]> {
  if (!db) return [];
  try {
    const q = query(
      collection(db, NOTIFICATIONS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ManualNotificationDoc, 'id'>),
    }));
  } catch {
    return [];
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
  return { id: ref.id, ...cleanPayload };
}

export async function deleteManualNotification(id: string): Promise<void> {
  if (!db) return;
  try {
    await deleteDoc(doc(db, NOTIFICATIONS_COLLECTION, id));
  } catch {}
}

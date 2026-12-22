"use client";

import { db } from "@/lib/firebase";
import { recordFirestoreOp, trackActiveListener } from "@/lib/dev-telemetry";
import {
  collection,
  doc,
  setDoc,
  serverTimestamp,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  Timestamp,
  getDocs,
  deleteDoc,
  getCountFromServer,
} from "firebase/firestore";
import {
  normalizeReferrerSource,
  parseBrowserName,
  parseDeviceType,
  type DeviceType,
} from "@/lib/analytics-utils";

export interface PresenceData {
  sessionId: string;
  userId?: string | null;
  role?: string;
  path: string;
  lastSeen: Timestamp;
  userAgent?: string;
  deviceType?: DeviceType;
  browser?: string;
  source?: string;
}

export interface PageViewData {
  id: string;
  path: string;
  timestamp: Timestamp;
  userId?: string | null;
  role?: string;
  sessionId?: string;
  deviceType?: DeviceType;
  browser?: string;
  source?: string;
  referrer?: string;
  utmSource?: string;
}

export interface LiveTrafficSummary {
  activeUsersCount: number;
  viewsTodayCount: number;
}

// Keep backward-compatible aliases
export type ActiveUserSession = PresenceData;
export type PageViewEvent = PageViewData;

const ACTIVE_WINDOW_MS = 5 * 60 * 1000;
const RANGE_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedSessionId: string | null = null;
const rangeViewsCache = new Map<string, { data: PageViewData[]; ts: number }>();

function getSessionId(): string {
  if (!cachedSessionId && typeof window !== "undefined") {
    try {
      cachedSessionId =
        sessionStorage.getItem("ytl_session_id") ||
        `s-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem("ytl_session_id", cachedSessionId);
    } catch {
      cachedSessionId = `s-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
  }
  return cachedSessionId || `s-${Date.now()}`;
}

function collectClientContext(): {
  userAgent: string;
  deviceType: DeviceType;
  browser: string;
  source: string;
  referrer: string;
  utmSource: string | null;
} {
  if (typeof window === "undefined") {
    return {
      userAgent: "",
      deviceType: "desktop",
      browser: "Otro",
      source: "Directo",
      referrer: "",
      utmSource: null,
    };
  }
  const ua = (navigator.userAgent || "").slice(0, 140);
  const deviceType = parseDeviceType(ua, window.innerWidth);
  const browser = parseBrowserName(ua);
  const rawReferrer = (document.referrer || "").slice(0, 180);
  let utmSource: string | null = null;
  try {
    const params = new URLSearchParams(window.location.search);
    const rawUtm = params.get("utm_source") || params.get("ref");
    if (rawUtm) {
      utmSource = rawUtm.trim().slice(0, 40);
    }
  } catch {
    utmSource = null;
  }
  const source = normalizeReferrerSource(rawReferrer, utmSource, window.location.hostname);
  return {
    userAgent: ua,
    deviceType,
    browser,
    source,
    referrer: rawReferrer,
    utmSource,
  };
}

export async function updatePresence(path: string, userId?: string, role?: string) {
  if (typeof window === "undefined") return;
  if (typeof document !== "undefined" && document.hidden) return;
  try {
    const sid = getSessionId();
    const ctx = collectClientContext();
    const ref = doc(db, "presence", sid);
    await setDoc(
      ref,
      {
        sessionId: sid,
        userId: userId || null,
        role: role || "visitor",
        path: (path || "/").slice(0, 180),
        lastSeen: serverTimestamp(),
        userAgent: ctx.userAgent.slice(0, 100),
        deviceType: ctx.deviceType,
        browser: ctx.browser,
        source: ctx.source,
      },
      { merge: true }
    );
  } catch {
    // Non-blocking telemetry
  }
}

export async function trackPageView(path: string, userId?: string, role?: string) {
  if (typeof window === "undefined") return;
  const cleanPath = (path || "/").slice(0, 180);
  // Skip writing page_views for internal admin routes to avoid inflating Firestore writes & reads
  if (cleanPath.startsWith("/admin")) return;
  try {
    const sid = getSessionId();
    const ctx = collectClientContext();
    const ref = doc(collection(db, "page_views"));
    await setDoc(ref, {
      path: cleanPath,
      timestamp: serverTimestamp(),
      userId: userId || null,
      role: role || "visitor",
      sessionId: sid,
      deviceType: ctx.deviceType,
      browser: ctx.browser,
      source: ctx.source,
      referrer: ctx.referrer || null,
      utmSource: ctx.utmSource,
    });
  } catch {
    // Non-blocking telemetry
  }
}

/**
 * Ultra-low-cost aggregate summary using Firestore getCountFromServer (only 2 read units total,
 * instead of permanent onSnapshot listeners or reading hundreds of documents).
 */
export async function getLiveTrafficSummary(): Promise<LiveTrafficSummary> {
  try {
    const fiveMinutesAgo = Timestamp.fromMillis(Date.now() - ACTIVE_WINDOW_MS);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayTs = Timestamp.fromDate(todayStart);

    const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    const [activeSnap, viewsSnap] = await Promise.all([
      getCountFromServer(
        query(collection(db, "presence"), where("lastSeen", ">=", fiveMinutesAgo))
      ),
      getCountFromServer(
        query(collection(db, "page_views"), where("timestamp", ">=", todayTs))
      ),
    ]);
    const durationMs = Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - startedAt);
    recordFirestoreOp({
      kind: "aggregate_read",
      collection: "presence+page_views",
      source: "getLiveTrafficSummary",
      docCount: 2,
      durationMs,
    });

    return {
      activeUsersCount: activeSnap.data().count || 0,
      viewsTodayCount: viewsSnap.data().count || 0,
    };
  } catch {
    return { activeUsersCount: 0, viewsTodayCount: 0 };
  }
}

/**
 * Subscribes to active sessions seen within the last 5 minutes (bounded to 50 docs for quota efficiency).
 */
export function subscribeToActiveUsers(
  callback: (users: PresenceData[]) => void,
  onError?: (error: Error) => void
): () => void {
  if (typeof callback !== "function") {
    return () => {};
  }
  const fiveMinutesAgo = Timestamp.fromMillis(Date.now() - ACTIVE_WINDOW_MS);
  const q = query(
    collection(db, "presence"),
    where("lastSeen", ">=", fiveMinutesAgo),
    orderBy("lastSeen", "desc"),
    limit(50)
  );
  const tracker = trackActiveListener("presence", "subscribeToActiveUsers");
  const unsub = onSnapshot(
    q,
    (snap) => {
      tracker.recordPush(snap.docs.length);
      const cutoff = Date.now() - ACTIVE_WINDOW_MS;
      const active = snap.docs
        .map((d) => ({ ...d.data(), sessionId: d.id } as PresenceData))
        .filter((u) => {
          const ms = u.lastSeen?.toMillis?.();
          return typeof ms !== "number" || ms >= cutoff;
        });
      callback(active);
    },
    (err) => {
      recordFirestoreOp({
        kind: "error",
        collection: "presence",
        source: "subscribeToActiveUsers",
        errorMessage: err?.message || String(err),
      });
      onError?.(err);
      callback([]);
    }
  );
  return () => {
    tracker.detach();
    unsub();
  };
}

/**
 * Subscribes to the most recent page_views in real time (bounded to 30 docs by default for quota efficiency).
 */
export function subscribeToRecentPageViews(
  callback: (views: PageViewData[]) => void,
  limitCount = 30,
  onError?: (error: Error) => void
): () => void {
  if (typeof callback !== "function") {
    return () => {};
  }
  const safeLimit = Math.max(1, Math.min(80, Number(limitCount) || 30));
  const q = query(
    collection(db, "page_views"),
    orderBy("timestamp", "desc"),
    limit(safeLimit)
  );
  const tracker = trackActiveListener("page_views", "subscribeToRecentPageViews");
  const unsub = onSnapshot(
    q,
    (snap) => {
      tracker.recordPush(snap.docs.length);
      callback(snap.docs.map((d) => ({ ...d.data(), id: d.id } as PageViewData)));
    },
    (err) => {
      recordFirestoreOp({
        kind: "error",
        collection: "page_views",
        source: "subscribeToRecentPageViews",
        errorMessage: err?.message || String(err),
      });
      onError?.(err);
      callback([]);
    }
  );
  return () => {
    tracker.detach();
    unsub();
  };
}

/**
 * Fetches page views for a lookback window with 5-minute RAM caching and tight bounds for Firestore quota safety.
 */
export async function getPageViewsInRange(
  days = 7,
  maxDocs = 800,
  options?: { forceRefresh?: boolean }
): Promise<PageViewData[]> {
  const safeDays = Math.max(1, Math.min(180, Number(days) || 7));
  const safeLimit = Math.max(50, Math.min(1500, Number(maxDocs) || 800));
  const cacheKey = `${safeDays}:${safeLimit}`;

  if (!options?.forceRefresh) {
    const cached = rangeViewsCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < RANGE_CACHE_TTL_MS) {
      return cached.data;
    }
  }

  try {
    const since = Timestamp.fromMillis(Date.now() - safeDays * 24 * 60 * 60 * 1000);
    const q = query(
      collection(db, "page_views"),
      where("timestamp", ">=", since),
      orderBy("timestamp", "desc"),
      limit(safeLimit)
    );
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => ({ ...d.data(), id: d.id } as PageViewData));
    rangeViewsCache.set(cacheKey, { data: rows, ts: Date.now() });
    return rows;
  } catch {
    return rangeViewsCache.get(cacheKey)?.data ?? [];
  }
}

export async function getPageViewStats(days = 7): Promise<Record<string, number>> {
  const views = await getPageViewsInRange(days, 800);
  const counts: Record<string, number> = {};
  for (const view of views) {
    const path = view.path || "/";
    counts[path] = (counts[path] || 0) + 1;
  }
  return counts;
}

export async function cleanupOldPresence(): Promise<number> {
  try {
    const tenMinutesAgo = Timestamp.fromMillis(Date.now() - 10 * 60 * 1000);
    const q = query(
      collection(db, "presence"),
      where("lastSeen", "<", tenMinutesAgo),
      limit(100)
    );
    const snap = await getDocs(q);
    if (snap.empty) return 0;
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
    return snap.size;
  } catch {
    return 0;
  }
}

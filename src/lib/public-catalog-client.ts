"use client";

import type {
  Benefit,
  CommunityPost,
  Flyer,
  Raffle,
  Tour,
} from "./types";
import type {
  PublicCatalogSnapshot,
  SerializedBenefit,
  SerializedCommunityPost,
  SerializedRaffle,
  SerializedTour,
} from "./public-catalog-schema";

const CATALOG_LS_KEY = "ytl_cf_public_catalog_v1";
const CATALOG_LS_TS_KEY = "ytl_cf_public_catalog_ts_v1";
const MEMORY_TTL_MS = 5 * 60_000;
const FETCH_TIMEOUT_MS = 8_000;

let memoryCatalog: { data: PublicCatalogSnapshot; fetchedAt: number } | null = null;
let inFlightCatalogPromise: Promise<PublicCatalogSnapshot | null> | null = null;

/**
 * Resolves the public Cloudflare R2 catalog URL.
 * Supports BOTH:
 *  - `CF_PUBLIC_CATALOG_URL` (server env injected via `<meta name="ytl-catalog-url">` in RootLayout)
 *  - `NEXT_PUBLIC_CF_PUBLIC_CATALOG_URL` (build/client env)
 */
export function getPublicCatalogUrl(): string {
  if (typeof document !== "undefined") {
    const meta = document.querySelector('meta[name="ytl-catalog-url"]');
    const metaVal = meta?.getAttribute("content")?.trim();
    if (metaVal && /^https?:\/\//i.test(metaVal)) {
      return metaVal;
    }
  }
  const envUrl = (process.env.NEXT_PUBLIC_CF_PUBLIC_CATALOG_URL || "").trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl;
  }
  return "";
}

export function isPublicCatalogConfigured(): boolean {
  return getPublicCatalogUrl().length > 0;
}

function attachDateCompat(d: Date): Date {
  if (typeof (d as any).toDate !== "function") {
    Object.defineProperty(d, "toDate", {
      value: () => d,
      enumerable: false,
      configurable: true,
    });
  }
  return d;
}

function parseDateSafe(val: unknown, fallback?: Date): Date {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return attachDateCompat(val);
  }
  if (typeof val === "string" || typeof val === "number") {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return attachDateCompat(d);
  }
  return attachDateCompat(fallback || new Date(0));
}

export function hydrateCatalogTours(serialized: SerializedTour[] | undefined): Tour[] {
  if (!Array.isArray(serialized)) return [];
  return serialized.map((t) => ({
    ...t,
    date: parseDateSafe(t.date),
  }));
}

export function hydrateCatalogFlyers(serialized: Flyer[] | undefined): Flyer[] {
  if (!Array.isArray(serialized)) return [];
  return serialized;
}

export function hydrateCatalogCommunityPosts(
  serialized: SerializedCommunityPost[] | undefined
): CommunityPost[] {
  if (!Array.isArray(serialized)) return [];
  return serialized.map((p) => ({
    ...p,
    createdAt: parseDateSafe(p.createdAt, new Date()),
    updatedAt: parseDateSafe(p.updatedAt, new Date()),
  }));
}

export function hydrateCatalogBenefits(
  serialized: SerializedBenefit[] | undefined
): Benefit[] {
  if (!Array.isArray(serialized)) return [];
  return serialized.map((b) => ({
    ...b,
    selectedPassengerIds: [],
    createdBy: "admin",
    validFrom: parseDateSafe(b.validFrom, new Date()),
    validUntil: parseDateSafe(b.validUntil, new Date()),
    createdAt: parseDateSafe(b.createdAt, new Date()),
  }));
}

export function hydrateCatalogRaffles(
  serialized: SerializedRaffle[] | undefined
): Raffle[] {
  if (!Array.isArray(serialized)) return [];
  return serialized.map((r) => ({
    ...r,
    createdBy: "",
    startsAt: parseDateSafe(r.startsAt, new Date()),
    endsAt: parseDateSafe(r.endsAt, new Date()),
    drawScheduledAt: r.drawScheduledAt ? parseDateSafe(r.drawScheduledAt) : undefined,
    drawnAt: r.drawnAt ? parseDateSafe(r.drawnAt) : undefined,
    createdAt: parseDateSafe(r.createdAt, new Date()),
    updatedAt: r.updatedAt ? parseDateSafe(r.updatedAt) : undefined,
    winners: Array.isArray(r.winners)
      ? r.winners.map((w) => ({
          ...w,
          drawnAt: parseDateSafe(w.drawnAt, new Date()),
        }))
      : [],
  }));
}

export function getCachedPublicCatalogSync(): PublicCatalogSnapshot | null {
  if (memoryCatalog) return memoryCatalog.data;
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CATALOG_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PublicCatalogSnapshot;
    if (parsed && typeof parsed === "object" && Array.isArray(parsed.tours)) {
      const ts = Number(localStorage.getItem(CATALOG_LS_TS_KEY) || "0");
      memoryCatalog = { data: parsed, fetchedAt: Number.isFinite(ts) && ts > 0 ? ts : 0 };
      return parsed;
    }
  } catch {
    // Ignore corrupt local cache
  }
  return null;
}

function persistLocalCatalog(snapshot: PublicCatalogSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(snapshot);
    // Guard against exceeding localStorage budget (~2.5 MB max)
    if (serialized.length < 2_500_000) {
      localStorage.setItem(CATALOG_LS_KEY, serialized);
      localStorage.setItem(CATALOG_LS_TS_KEY, String(Date.now()));
    }
    if (snapshot.settings?.general) {
      let mergedGeneral: Record<string, any> = snapshot.settings.general;
      try {
        const prevRaw = localStorage.getItem("ytl_general_settings");
        if (prevRaw) {
          const prev = JSON.parse(prevRaw);
          if (prev && typeof prev === "object") {
            mergedGeneral = {
              ...prev,
              ...snapshot.settings.general,
              featureVisibility: {
                ...(prev.featureVisibility || {}),
                ...(snapshot.settings.general.featureVisibility || {}),
              },
            };
          }
        }
      } catch {}
      localStorage.setItem("ytl_general_settings", JSON.stringify(mergedGeneral));
    }
  } catch {
    // Silent quota fallback; RAM cache still holds the latest snapshot
  }
}

export function invalidatePublicCatalogCache(): void {
  memoryCatalog = null;
  inFlightCatalogPromise = null;
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(CATALOG_LS_KEY);
      localStorage.removeItem(CATALOG_LS_TS_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

/**
 * Fetches `catalogo.json` directly from Cloudflare R2 (0 Firestore reads).
 * Deduplicates concurrent callers, caches in memory for 60s, and falls back to
 * localStorage when offline or on transient network errors.
 *
 * Returns `null` ONLY when the Cloudflare R2 URL is not configured yet (or if the fetch fails with no cache).
 */
export async function getPublicCatalog(options?: {
  forceRefresh?: boolean;
}): Promise<PublicCatalogSnapshot | null> {
  const url = getPublicCatalogUrl();
  if (!url) return null;

  const force = Boolean(options?.forceRefresh);
  if (!force) {
    getCachedPublicCatalogSync();
    if (memoryCatalog && Date.now() - memoryCatalog.fetchedAt < MEMORY_TTL_MS) {
      return memoryCatalog.data;
    }
  }

  if (!force && inFlightCatalogPromise) {
    return inFlightCatalogPromise;
  }

  const fetchUrl = force
    ? `${url}${url.includes("?") ? "&" : "?"}t=${Date.now()}`
    : url;

  const request = (async () => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      const res = await fetch(fetchUrl, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: force ? "no-store" : "default",
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!res.ok) {
        return getCachedPublicCatalogSync();
      }
      const data = (await res.json()) as PublicCatalogSnapshot;
      const isValidSnapshot =
        Boolean(data) &&
        typeof data === "object" &&
        typeof data.version === "number" &&
        typeof data.generatedAt === "string" &&
        Array.isArray(data.tours) &&
        Array.isArray(data.flyers) &&
        Boolean(data.settings && typeof data.settings === "object");

      if (!isValidSnapshot) {
        return getCachedPublicCatalogSync();
      }

      // Guard against an unexpectedly empty/broken payload wiping a known-good local catalog
      const prevCached = getCachedPublicCatalogSync();
      if (!data.settings?.general && prevCached?.settings?.general) {
        return prevCached;
      }

      memoryCatalog = { data, fetchedAt: Date.now() };
      persistLocalCatalog(data);
      return data;
    } catch {
      return getCachedPublicCatalogSync();
    } finally {
      inFlightCatalogPromise = null;
    }
  })();

  if (!force) {
    inFlightCatalogPromise = request;
  }
  return request;
}

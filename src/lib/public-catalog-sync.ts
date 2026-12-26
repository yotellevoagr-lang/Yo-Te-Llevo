"use client";

import { auth } from "./firebase";
import { invalidatePublicCatalogCache } from "./public-catalog-client";

export type CatalogSyncPhase = "idle" | "queued" | "syncing" | "published" | "unconfigured" | "error";

export interface CatalogPublishResult {
  ok: boolean;
  publishedAt?: string;
  sizeBytes?: number;
  r2Configured?: boolean;
  missingEnvVars?: string[];
  counts?: {
    tours: number;
    flyers: number;
    boardingPoints: number;
    communityPosts: number;
    benefits: number;
    raffles: number;
    chatbotFlows: number;
  };
  error?: string;
}

export interface CatalogSyncStatusDetail {
  phase: CatalogSyncPhase;
  publishedAt?: string;
  reason?: string;
  error?: string;
  counts?: CatalogPublishResult["counts"];
}

export const CATALOG_SYNC_EVENT = "ytl:catalog-sync-status";
const LAST_PUBLISH_STORAGE_KEY = "ytl_last_catalog_publish_at";
const AUTO_SYNC_DEBOUNCE_MS = 2500;

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let pendingReason: string | undefined;
let activePublishPromise: Promise<CatalogPublishResult> | null = null;

function emitStatus(detail: CatalogSyncStatusDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<CatalogSyncStatusDetail>(CATALOG_SYNC_EVENT, { detail }));
}

export function getLastCatalogPublishAt(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(LAST_PUBLISH_STORAGE_KEY);
  } catch {
    return null;
  }
}

function isAdminBrowserSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem("ytl_auth_role") === "admin" && Boolean(auth.currentUser);
  } catch {
    return false;
  }
}

/**
 * Triggers an immediate protected server-side snapshot build & upload to Cloudflare R2.
 */
export async function publishPublicCatalogNow(reason?: string): Promise<CatalogPublishResult> {
  if (typeof window === "undefined") {
    return { ok: false, error: "Solo disponible en navegador." };
  }

  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }

  if (activePublishPromise) {
    return activePublishPromise;
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    const res: CatalogPublishResult = {
      ok: false,
      error: "Iniciá sesión como administrador para publicar el catálogo.",
    };
    emitStatus({ phase: "error", reason, error: res.error });
    return res;
  }

  emitStatus({ phase: "syncing", reason });

  const run = (async (): Promise<CatalogPublishResult> => {
    try {
      const idToken = await currentUser.getIdToken();
      const response = await fetch("/api/catalog/publish", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ reason: reason || "manual" }),
      });

      const payload = (await response.json().catch(() => ({}))) as CatalogPublishResult;

      if (response.status === 503 && payload.r2Configured === false) {
        emitStatus({
          phase: "unconfigured",
          reason,
          error: payload.error,
        });
        return payload;
      }

      if (!response.ok || !payload.ok) {
        const errorMsg = payload.error || "No se pudo publicar el catálogo público.";
        emitStatus({ phase: "error", reason, error: errorMsg });
        return { ok: false, error: errorMsg };
      }

      invalidatePublicCatalogCache();
      if (payload.publishedAt) {
        try {
          localStorage.setItem(LAST_PUBLISH_STORAGE_KEY, payload.publishedAt);
        } catch {
          // Ignore storage errors
        }
      }

      emitStatus({
        phase: "published",
        publishedAt: payload.publishedAt,
        counts: payload.counts,
        reason,
      });
      return payload;
    } catch (err: any) {
      const errorMsg = err?.message || "Error de red al publicar cambios en Cloudflare R2.";
      emitStatus({ phase: "error", reason, error: errorMsg });
      return { ok: false, error: errorMsg };
    } finally {
      activePublishPromise = null;
    }
  })();

  activePublishPromise = run;
  return run;
}

/**
 * Schedules a debounced background publish to Cloudflare R2 whenever an authenticated Admin
 * creates, edits, or deletes a public item. Multiple rapid writes coalesce into 1 upload.
 */
export function schedulePublicCatalogPublish(reason?: string): void {
  if (!isAdminBrowserSession()) return;
  if (typeof window !== "undefined" && !window.navigator.onLine) return;

  pendingReason = reason || pendingReason;
  emitStatus({ phase: "queued", reason: pendingReason });

  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }

  debounceTimer = setTimeout(() => {
    const r = pendingReason || "auto";
    pendingReason = undefined;
    debounceTimer = null;
    void publishPublicCatalogNow(r);
  }, AUTO_SYNC_DEBOUNCE_MS);
}

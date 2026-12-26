"use client";

import { useState, useEffect, useCallback } from "react";
import { usePathname } from "next/navigation";
import { getDocumentById, saveDocument } from "@/lib/firestore-services";
import {
  getPublicCatalog,
  invalidatePublicCatalogCache,
  isPublicCatalogConfigured,
} from "@/lib/public-catalog-client";
import { publishPublicCatalogNow } from "@/lib/public-catalog-sync";
import type { GeneralSettings } from "@/lib/types";
import {
  DEFAULT_FEATURE_VISIBILITY,
  resolveFeatureVisibility,
  type FeatureVisibilityConfig,
} from "@/lib/admin-nav-utils";

const SETTINGS_CACHE_KEY = "ytl_general_settings";
export const FEATURE_VISIBILITY_EVENT = "ytl:feature-visibility-updated";

function readCachedVisibility(): FeatureVisibilityConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const cached = localStorage.getItem(SETTINGS_CACHE_KEY);
    if (!cached) return null;
    const parsed = JSON.parse(cached) as GeneralSettings;
    if (!parsed?.featureVisibility) return null;
    return resolveFeatureVisibility(parsed.featureVisibility);
  } catch {
    return null;
  }
}

function writeCachedVisibility(
  nextVisibility: FeatureVisibilityConfig,
  fullSettings?: GeneralSettings | null
): void {
  if (typeof window === "undefined") return;
  try {
    const cachedRaw = localStorage.getItem(SETTINGS_CACHE_KEY);
    const cachedObj = cachedRaw ? JSON.parse(cachedRaw) : {};
    const merged = {
      ...(cachedObj && typeof cachedObj === "object" ? cachedObj : {}),
      ...(fullSettings && typeof fullSettings === "object" ? fullSettings : {}),
      featureVisibility: nextVisibility,
    };
    localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(merged));
    window.dispatchEvent(
      new CustomEvent<FeatureVisibilityConfig>(FEATURE_VISIBILITY_EVENT, {
        detail: nextVisibility,
      })
    );
    window.dispatchEvent(new Event("storage"));
  } catch {
    // Ignore storage quota errors
  }
}

export async function saveFeatureVisibilityPatch(
  patch: Partial<FeatureVisibilityConfig>
): Promise<FeatureVisibilityConfig> {
  // Always read fresh from Firestore so we never clobber concurrent Admin changes
  const existing =
    (await getDocumentById<GeneralSettings>("settings", "general", {
      forceRefresh: true,
    }).catch(() => null)) || {};

  const nextVisibility = resolveFeatureVisibility({
    ...existing.featureVisibility,
    ...patch,
  });

  const nextSettings: GeneralSettings = {
    ...existing,
    featureVisibility: nextVisibility,
  };

  await saveDocument("settings", nextSettings, "general");

  // Clear local catalog cache & push fresh catalogo.json immediately to Cloudflare R2
  invalidatePublicCatalogCache();
  writeCachedVisibility(nextVisibility, nextSettings);
  void publishPublicCatalogNow("feature_visibility").catch(() => {});

  return nextVisibility;
}

export function useFeatureVisibility() {
  const pathname = usePathname();
  const [visibility, setVisibility] = useState<FeatureVisibilityConfig>(
    DEFAULT_FEATURE_VISIBILITY
  );
  const [loaded, setLoaded] = useState(false);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const currentPath =
        pathname || (typeof window !== "undefined" ? window.location.pathname : "/");
      const isStaffRoute =
        currentPath.startsWith("/admin") ||
        currentPath.startsWith("/employee") ||
        currentPath.startsWith("/dev");

      let settings: GeneralSettings | null = null;
      if (!isStaffRoute && isPublicCatalogConfigured()) {
        const catalog = await getPublicCatalog();
        settings = catalog?.settings?.general ?? null;
        if (!settings) {
          // Graceful fallback if R2 catalog is temporarily unavailable
          settings = await getDocumentById<GeneralSettings>("settings", "general").catch(
            () => null
          );
        }
      } else {
        // Staff routes always read fresh Firestore settings so employees immediately
        // respect Admin visibility toggles without waiting on stale local caches.
        settings = await getDocumentById<GeneralSettings>("settings", "general", {
          forceRefresh: isStaffRoute,
        });
      }

      if (settings) {
        const resolved = resolveFeatureVisibility(settings.featureVisibility);
        setVisibility(resolved);
        writeCachedVisibility(resolved, settings);
      } else {
        const cached = readCachedVisibility();
        if (cached) setVisibility(cached);
      }
    } catch {
      const cached = readCachedVisibility();
      if (cached) setVisibility(cached);
    } finally {
      setLoaded(true);
      setReady(true);
    }
  }, [pathname]);

  useEffect(() => {
    const cached = readCachedVisibility();
    if (cached) {
      setVisibility(cached);
      setReady(true);
    }
    void refresh();

    const onStorage = () => {
      const nextCached = readCachedVisibility();
      if (nextCached) {
        setVisibility(nextCached);
        setReady(true);
      }
    };
    const onCustom = (event: Event) => {
      const detail = (event as CustomEvent<FeatureVisibilityConfig>).detail;
      if (detail) {
        setVisibility(resolveFeatureVisibility(detail));
        setReady(true);
      }
    };

    window.addEventListener("storage", onStorage);
    window.addEventListener(FEATURE_VISIBILITY_EVENT, onCustom);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(FEATURE_VISIBILITY_EVENT, onCustom);
    };
  }, [refresh]);

  const updateVisibility = useCallback(
    async (patch: Partial<FeatureVisibilityConfig>) => {
      const prev = visibility;
      const optimistic = resolveFeatureVisibility({ ...visibility, ...patch });
      setVisibility(optimistic);
      setReady(true);
      try {
        const saved = await saveFeatureVisibilityPatch(patch);
        setVisibility(saved);
        return saved;
      } catch (err) {
        setVisibility(prev);
        throw err;
      }
    },
    [visibility]
  );

  return { visibility, loaded, ready, updateVisibility, refresh };
}

"use client";

import { useState, useEffect, useCallback } from 'react';
import { getDocumentById, saveDocument } from '@/lib/firestore-services';
import { getPublicCatalog, isPublicCatalogConfigured } from '@/lib/public-catalog-client';
import type { GeneralSettings } from '@/lib/types';
import {
  DEFAULT_FEATURE_VISIBILITY,
  resolveFeatureVisibility,
  type FeatureVisibilityConfig,
} from '@/lib/admin-nav-utils';

const SETTINGS_CACHE_KEY = 'ytl_general_settings';

function readCachedVisibility(): FeatureVisibilityConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const cached = localStorage.getItem(SETTINGS_CACHE_KEY);
    if (!cached) return null;
    const parsed = JSON.parse(cached) as GeneralSettings;
    return resolveFeatureVisibility(parsed?.featureVisibility);
  } catch {
    return null;
  }
}

export async function saveFeatureVisibilityPatch(
  patch: Partial<FeatureVisibilityConfig>
): Promise<FeatureVisibilityConfig> {
  const existing =
    (await getDocumentById<GeneralSettings>('settings', 'general').catch(() => null)) || {};
  const nextVisibility = resolveFeatureVisibility({
    ...existing.featureVisibility,
    ...patch,
  });

  const nextSettings: GeneralSettings = {
    ...existing,
    featureVisibility: nextVisibility,
  };

  await saveDocument('settings', nextSettings, 'general');

  if (typeof window !== 'undefined') {
    try {
      const cachedRaw = localStorage.getItem(SETTINGS_CACHE_KEY);
      const cachedObj = cachedRaw ? JSON.parse(cachedRaw) : {};
      localStorage.setItem(
        SETTINGS_CACHE_KEY,
        JSON.stringify({ ...cachedObj, featureVisibility: nextVisibility })
      );
      window.dispatchEvent(new Event('storage'));
    } catch {
      // Ignore storage quota errors
    }
  }

  return nextVisibility;
}

export function useFeatureVisibility() {
  const [visibility, setVisibility] = useState<FeatureVisibilityConfig>(
    DEFAULT_FEATURE_VISIBILITY
  );
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
      const isStaffRoute =
        pathname.startsWith('/admin') ||
        pathname.startsWith('/employee') ||
        pathname.startsWith('/dev');

      let settings: GeneralSettings | null = null;
      if (!isStaffRoute && isPublicCatalogConfigured()) {
        const catalog = await getPublicCatalog();
        settings = catalog?.settings?.general ?? null;
      } else {
        settings = await getDocumentById<GeneralSettings>('settings', 'general');
      }

      const resolved = resolveFeatureVisibility(settings?.featureVisibility);
      setVisibility(resolved);
      if (typeof window !== 'undefined' && settings) {
        try {
          localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings));
        } catch {
          // Ignore storage quota errors
        }
      }
    } catch {
      const cached = readCachedVisibility();
      if (cached) setVisibility(cached);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    const cached = readCachedVisibility();
    if (cached) setVisibility(cached);
    refresh();
    const onStorage = () => {
      const nextCached = readCachedVisibility();
      if (nextCached) setVisibility(nextCached);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refresh]);

  const updateVisibility = useCallback(
    async (patch: Partial<FeatureVisibilityConfig>) => {
      const prev = visibility;
      const optimistic = resolveFeatureVisibility({ ...visibility, ...patch });
      setVisibility(optimistic);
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

  return { visibility, loaded, updateVisibility, refresh };
}

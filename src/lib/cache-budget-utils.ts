export const MAX_LOCALSTORAGE_COLLECTION_CHARS = 650_000;
export const MAX_LOCALSTORAGE_DOC_CHARS = 250_000;
export const FRESH_MEMORY_TTL_MS = 10 * 60_000; // 10 minutes in RAM with zero Firestore reads
export const FRESH_LOCALSTORAGE_TTL_MS = 5 * 60_000; // 5 minutes across page reloads/tabs with zero reads
export const STALE_MEMORY_TTL_MS = 30 * 60_000; // 30 minutes SWR window

export type LocalStoragePersistResult =
  | 'stored'
  | 'pruned_and_stored'
  | 'skipped_oversized'
  | 'failed';

export interface StorageLike {
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function canPersistPayloadToLocalStorage(
  serialized: string,
  maxChars: number = MAX_LOCALSTORAGE_COLLECTION_CHARS
): boolean {
  return typeof serialized === 'string' && serialized.length <= maxChars;
}

/**
 * Safely persists a serialized cache entry to localStorage without throwing or spamming warnings.
 * - Pre-checks byte/char budget BEFORE calling setItem so oversized collections (e.g. tours with
 *   large media payloads) stay cleanly in RAM without triggering QuotaExceededError loops.
 * - If a QuotaExceededError still occurs due to cumulative storage usage, runs `onQuotaExceededPrune`
 *   once and retries. If it still cannot fit, removes the stale key so partial/old data is never served.
 */
export function safePersistLocalStorageEntry(
  storage: StorageLike,
  key: string,
  serialized: string,
  options?: {
    maxChars?: number;
    onQuotaExceededPrune?: () => void;
  }
): LocalStoragePersistResult {
  const maxChars = options?.maxChars ?? MAX_LOCALSTORAGE_COLLECTION_CHARS;

  if (!canPersistPayloadToLocalStorage(serialized, maxChars)) {
    try {
      storage.removeItem(key);
    } catch {
      // ignore storage cleanup errors
    }
    return 'skipped_oversized';
  }

  try {
    storage.setItem(key, serialized);
    return 'stored';
  } catch {
    // QuotaExceededError or browser privacy mode: prune stale doc entries once and retry
    try {
      options?.onQuotaExceededPrune?.();
      storage.setItem(key, serialized);
      return 'pruned_and_stored';
    } catch {
      try {
        storage.removeItem(key);
      } catch {
        // ignore storage cleanup errors
      }
      return 'failed';
    }
  }
}

export type CacheReadStrategy =
  | 'memory_fresh'
  | 'localstorage_fresh'
  | 'swr_memory'
  | 'swr_localstorage'
  | 'network_wait'
  | 'offline_fallback';

export interface CacheReadInput {
  forceRefresh: boolean;
  isOfflineOrUnavailable: boolean;
  memoryAgeMs: number | null;
  hasLocalStorageValue: boolean;
  localStorageAgeMs?: number | null;
  freshTtlMs?: number;
  freshLocalStorageTtlMs?: number;
  staleTtlMs?: number;
}

/**
 * Determines how a Firestore read should be fulfilled while preventing quota spikes:
 * - `forceRefresh: true` ALWAYS bypasses caches and waits for live Firestore (critical for auth & 2FA).
 * - Fresh RAM cache (< 10m) returns immediately (0ms) with ZERO network reads.
 * - Fresh localStorage cache (< 5m) hydrates RAM and returns immediately (0ms) with ZERO network reads on page reload.
 * - Stale RAM cache (10m–30m) or older localStorage returns immediately (0ms) and triggers background revalidation (SWR).
 * - Cold cache waits for Firestore.
 */
export function evaluateCacheReadStrategy(input: CacheReadInput): CacheReadStrategy {
  const freshTtl = input.freshTtlMs ?? FRESH_MEMORY_TTL_MS;
  const freshLsTtl = input.freshLocalStorageTtlMs ?? FRESH_LOCALSTORAGE_TTL_MS;
  const staleTtl = input.staleTtlMs ?? STALE_MEMORY_TTL_MS;

  if (input.isOfflineOrUnavailable) {
    return 'offline_fallback';
  }

  if (input.forceRefresh) {
    return 'network_wait';
  }

  if (input.memoryAgeMs !== null) {
    if (input.memoryAgeMs >= 0 && input.memoryAgeMs < freshTtl) {
      return 'memory_fresh';
    }
    if (input.memoryAgeMs >= 0 && input.memoryAgeMs < staleTtl) {
      return 'swr_memory';
    }
  }

  if (input.hasLocalStorageValue) {
    if (
      typeof input.localStorageAgeMs === 'number' &&
      input.localStorageAgeMs >= 0 &&
      input.localStorageAgeMs < freshLsTtl
    ) {
      return 'localstorage_fresh';
    }
    return 'swr_localstorage';
  }

  return 'network_wait';
}

export function shouldSkipBackgroundPrefetch(params: {
  hasMemoryEntry: boolean;
  isOversizedInMemory: boolean;
  hasLocalStorageEntry: boolean;
}): boolean {
  return params.hasMemoryEntry || params.isOversizedInMemory || params.hasLocalStorageEntry;
}

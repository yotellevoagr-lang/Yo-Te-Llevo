import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_LOCALSTORAGE_COLLECTION_CHARS,
  FRESH_MEMORY_TTL_MS,
  FRESH_LOCALSTORAGE_TTL_MS,
  FRESH_IDB_TTL_MS,
  STALE_IDB_TTL_MS,
  canPersistPayloadToLocalStorage,
  safePersistLocalStorageEntry,
  evaluateCacheReadStrategy,
  evaluateIndexedDbCacheDecision,
  canPersistCollectionToIndexedDb,
  shouldSkipBackgroundPrefetch,
  type StorageLike,
} from './cache-budget-utils';

class MockStorage implements StorageLike {
  map = new Map<string, string>();
  maxTotalChars: number;

  constructor(maxTotalChars = Number.POSITIVE_INFINITY) {
    this.maxTotalChars = maxTotalChars;
  }

  setItem(key: string, value: string): void {
    let total = value.length;
    for (const [k, v] of this.map.entries()) {
      if (k !== key) total += v.length;
    }
    if (total > this.maxTotalChars) {
      const err = new Error('QuotaExceededError');
      err.name = 'QuotaExceededError';
      throw err;
    }
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

test('skips localStorage write and removes stale key when collection exceeds budget', () => {
  const storage = new MockStorage();
  storage.setItem('ytl_cache_col_tours', '[{"id":"old"}]');

  const hugePayload = 'x'.repeat(MAX_LOCALSTORAGE_COLLECTION_CHARS + 10);
  assert.equal(canPersistPayloadToLocalStorage(hugePayload), false);

  const result = safePersistLocalStorageEntry(storage, 'ytl_cache_col_tours', hugePayload);
  assert.equal(result, 'skipped_oversized');
  assert.equal(storage.map.has('ytl_cache_col_tours'), false);
});

test('prunes old doc caches once and succeeds when browser quota is tight', () => {
  const storage = new MockStorage(200);
  storage.setItem('ytl_cache_doc_old_1', 'a'.repeat(150));

  const payload = 'b'.repeat(120);
  let pruned = false;
  const result = safePersistLocalStorageEntry(storage, 'ytl_cache_col_tours', payload, {
    maxChars: 500,
    onQuotaExceededPrune: () => {
      pruned = true;
      storage.removeItem('ytl_cache_doc_old_1');
    },
  });

  assert.equal(pruned, true);
  assert.equal(result, 'pruned_and_stored');
  assert.equal(storage.map.get('ytl_cache_col_tours'), payload);
});

test('fails cleanly and clears stale key when quota still exceeded after prune', () => {
  const storage = new MockStorage(50);
  storage.map.set('ytl_cache_col_tours', 'old');

  const result = safePersistLocalStorageEntry(storage, 'ytl_cache_col_tours', 'b'.repeat(100), {
    maxChars: 500,
  });

  assert.equal(result, 'failed');
  assert.equal(storage.map.has('ytl_cache_col_tours'), false);
});

test('evaluateCacheReadStrategy honors forceRefresh strictly for auth/2FA safety', () => {
  assert.equal(
    evaluateCacheReadStrategy({
      forceRefresh: true,
      isOfflineOrUnavailable: false,
      memoryAgeMs: 100,
      hasLocalStorageValue: true,
      localStorageAgeMs: 100,
    }),
    'network_wait'
  );
});

test('evaluateCacheReadStrategy serves fresh memory, fresh localStorage (0 reads), SWR memory, and stale localStorage', () => {
  assert.equal(
    evaluateCacheReadStrategy({
      forceRefresh: false,
      isOfflineOrUnavailable: false,
      memoryAgeMs: FRESH_MEMORY_TTL_MS - 10_000,
      hasLocalStorageValue: true,
    }),
    'memory_fresh'
  );

  assert.equal(
    evaluateCacheReadStrategy({
      forceRefresh: false,
      isOfflineOrUnavailable: false,
      memoryAgeMs: null,
      hasLocalStorageValue: true,
      localStorageAgeMs: FRESH_LOCALSTORAGE_TTL_MS - 10_000,
    }),
    'localstorage_fresh'
  );

  assert.equal(
    evaluateCacheReadStrategy({
      forceRefresh: false,
      isOfflineOrUnavailable: false,
      memoryAgeMs: FRESH_MEMORY_TTL_MS + 60_000,
      hasLocalStorageValue: false,
    }),
    'swr_memory'
  );

  assert.equal(
    evaluateCacheReadStrategy({
      forceRefresh: false,
      isOfflineOrUnavailable: false,
      memoryAgeMs: null,
      hasLocalStorageValue: true,
      localStorageAgeMs: FRESH_LOCALSTORAGE_TTL_MS + 60_000,
    }),
    'swr_localstorage'
  );

  assert.equal(
    evaluateCacheReadStrategy({
      forceRefresh: false,
      isOfflineOrUnavailable: false,
      memoryAgeMs: null,
      hasLocalStorageValue: false,
    }),
    'network_wait'
  );
});

test('shouldSkipBackgroundPrefetch skips collections already cached in RAM or marked oversized', () => {
  assert.equal(
    shouldSkipBackgroundPrefetch({
      hasMemoryEntry: true,
      isOversizedInMemory: false,
      hasLocalStorageEntry: false,
    }),
    true
  );
  assert.equal(
    shouldSkipBackgroundPrefetch({
      hasMemoryEntry: false,
      isOversizedInMemory: true,
      hasLocalStorageEntry: false,
    }),
    true
  );
  assert.equal(
    shouldSkipBackgroundPrefetch({
      hasMemoryEntry: false,
      isOversizedInMemory: false,
      hasLocalStorageEntry: false,
    }),
    false
  );
});

test('evaluateIndexedDbCacheDecision serves fresh IDB (0 reads), SWR IDB, and honors forceRefresh', () => {
  assert.equal(
    evaluateIndexedDbCacheDecision({
      forceRefresh: false,
      isOfflineOrUnavailable: false,
      hasValue: true,
      ageMs: FRESH_IDB_TTL_MS - 5_000,
    }),
    'idb_fresh'
  );

  assert.equal(
    evaluateIndexedDbCacheDecision({
      forceRefresh: false,
      isOfflineOrUnavailable: false,
      hasValue: true,
      ageMs: FRESH_IDB_TTL_MS + 60_000,
    }),
    'swr_idb'
  );

  assert.equal(
    evaluateIndexedDbCacheDecision({
      forceRefresh: false,
      isOfflineOrUnavailable: false,
      hasValue: true,
      ageMs: STALE_IDB_TTL_MS + 1_000,
    }),
    'network_wait'
  );

  assert.equal(
    evaluateIndexedDbCacheDecision({
      forceRefresh: true,
      isOfflineOrUnavailable: false,
      hasValue: true,
      ageMs: 1_000,
    }),
    'network_wait'
  );

  assert.equal(
    evaluateIndexedDbCacheDecision({
      forceRefresh: false,
      isOfflineOrUnavailable: true,
      hasValue: true,
      ageMs: STALE_IDB_TTL_MS + 999_999,
    }),
    'offline_fallback'
  );
});

test('canPersistCollectionToIndexedDb isolates staff PII from public visitors', () => {
  assert.equal(canPersistCollectionToIndexedDb('tours', false, false), true);
  assert.equal(canPersistCollectionToIndexedDb('flyers', false, false), true);
  assert.equal(canPersistCollectionToIndexedDb('passengers', false, false), false);
  assert.equal(canPersistCollectionToIndexedDb('reservations', false, false), false);
  assert.equal(canPersistCollectionToIndexedDb('passengers', true, false), true);
  assert.equal(canPersistCollectionToIndexedDb('reservations', true, false), true);
  assert.equal(canPersistCollectionToIndexedDb('reservations', false, true), true);
});


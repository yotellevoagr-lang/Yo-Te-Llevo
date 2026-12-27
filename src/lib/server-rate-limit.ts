import type { NextRequest } from "next/server";

interface RateLimitBucket {
  timestamps: number[];
  blockedUntil: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

const MAX_BUCKETS = 10_000;

const globalRateStore = globalThis as typeof globalThis & {
  __ytlServerRateLimits?: Map<string, RateLimitBucket>;
};

function getStore(): Map<string, RateLimitBucket> {
  if (!globalRateStore.__ytlServerRateLimits) {
    globalRateStore.__ytlServerRateLimits = new Map();
  }
  return globalRateStore.__ytlServerRateLimits;
}

function pruneStore(store: Map<string, RateLimitBucket>, now: number, maxWindowMs: number): void {
  if (store.size < MAX_BUCKETS) return;
  for (const [k, b] of store.entries()) {
    const newest = b.timestamps.length > 0 ? b.timestamps[b.timestamps.length - 1] : 0;
    if (b.blockedUntil <= now && now - newest > maxWindowMs) {
      store.delete(k);
    }
    if (store.size < MAX_BUCKETS * 0.8) break;
  }
  if (store.size >= MAX_BUCKETS) {
    const firstKey = store.keys().next().value;
    if (firstKey) store.delete(firstKey);
  }
}

/**
 * Sliding-window in-memory rate limiter with optional lockout penalty.
 */
export function checkServerRateLimit(params: {
  key: string;
  maxRequests: number;
  windowMs: number;
  blockDurationMs?: number;
  nowMs?: number;
}): RateLimitResult {
  const now = params.nowMs ?? Date.now();
  const store = getStore();
  pruneStore(store, now, Math.max(params.windowMs, params.blockDurationMs ?? 0));

  const bucket = store.get(params.key) ?? { timestamps: [], blockedUntil: 0 };

  if (bucket.blockedUntil > now) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil((bucket.blockedUntil - now) / 1000)),
    };
  }

  const recent = bucket.timestamps.filter((ts) => now - ts < params.windowMs);
  if (recent.length >= params.maxRequests) {
    const oldest = recent[0] ?? now;
    const retryMs = params.blockDurationMs ?? Math.max(1000, params.windowMs - (now - oldest));
    bucket.timestamps = recent;
    if (params.blockDurationMs) {
      bucket.blockedUntil = now + params.blockDurationMs;
    }
    store.set(params.key, bucket);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil(retryMs / 1000)),
    };
  }

  recent.push(now);
  bucket.timestamps = recent;
  bucket.blockedUntil = 0;
  store.set(params.key, bucket);

  return {
    allowed: true,
    remaining: Math.max(0, params.maxRequests - recent.length),
    retryAfterSec: 0,
  };
}

export function resetServerRateLimit(key: string): void {
  getStore().delete(key);
}

/**
 * Extracts a normalized client IP address, preferring trusted proxy headers
 * (Cloudflare CF-Connecting-IP, Google Cloud rightmost/single X-Forwarded-For, X-Real-IP).
 */
export function getTrustedClientIp(request: NextRequest | Request): string {
  const headers = request.headers;
  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp && cfIp.length <= 64) {
    return cfIp;
  }

  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    // On Cloud Run / Firebase App Hosting behind GFE, the last non-empty entry appended by the proxy
    // (or second-to-last when behind GCLB) is harder for clients to spoof than parts[0].
    if (parts.length === 1) {
      return parts[0].slice(0, 64);
    }
    if (parts.length >= 2) {
      return parts[parts.length - 1].slice(0, 64);
    }
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp && realIp.length <= 64) {
    return realIp;
  }

  return "unknown";
}

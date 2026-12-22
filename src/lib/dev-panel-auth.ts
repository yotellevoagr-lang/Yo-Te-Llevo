import crypto from "crypto";

export interface DevPasswordHashRecord {
  version: 1;
  salt: string;
  hash: string;
  createdAt: string;
  updatedAt: string;
}

export interface DevSessionPayload {
  uid: string;
  iat: number;
  exp: number;
  nonce: string;
}

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
const DEFAULT_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export const MIN_DEV_PASSWORD_LENGTH = 8;
export const MAX_DEV_PASSWORD_LENGTH = 128;

// Process-scoped fallback signing key when DEV_PANEL_SESSION_SECRET env var is unset
const globalForDevAuth = globalThis as typeof globalThis & {
  __ytlDevSessionSecret?: string;
  __ytlDevFallbackHashRecord?: DevPasswordHashRecord | null;
};

export function getDevSessionSecret(): string {
  const envSecret = process.env.DEV_PANEL_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 24) {
    return envSecret;
  }
  if (!globalForDevAuth.__ytlDevSessionSecret) {
    globalForDevAuth.__ytlDevSessionSecret = crypto.randomBytes(32).toString("hex");
  }
  return globalForDevAuth.__ytlDevSessionSecret;
}

export function getServerMemoryHashRecord(): DevPasswordHashRecord | null {
  return globalForDevAuth.__ytlDevFallbackHashRecord ?? null;
}

export function setServerMemoryHashRecord(record: DevPasswordHashRecord | null): void {
  globalForDevAuth.__ytlDevFallbackHashRecord = record;
}

export function validateNewDevPassword(password: unknown): string | null {
  if (typeof password !== "string") {
    return "La contraseña debe ser un texto válido.";
  }
  if (password.length < MIN_DEV_PASSWORD_LENGTH) {
    return `La contraseña debe tener al menos ${MIN_DEV_PASSWORD_LENGTH} caracteres.`;
  }
  if (password.length > MAX_DEV_PASSWORD_LENGTH) {
    return `La contraseña no puede superar ${MAX_DEV_PASSWORD_LENGTH} caracteres.`;
  }
  if (!password.trim()) {
    return "La contraseña no puede estar compuesta solo por espacios.";
  }
  return null;
}

export function isValidHashRecord(value: unknown): value is DevPasswordHashRecord {
  if (!value || typeof value !== "object") return false;
  const r = value as Partial<DevPasswordHashRecord>;
  return (
    r.version === 1 &&
    typeof r.salt === "string" &&
    r.salt.length >= 16 &&
    /^[0-9a-f]+$/i.test(r.salt) &&
    typeof r.hash === "string" &&
    r.hash.length === SCRYPT_KEYLEN * 2 &&
    /^[0-9a-f]+$/i.test(r.hash)
  );
}

export function hashDevPassword(
  password: string,
  existingCreatedAt?: string
): DevPasswordHashRecord {
  const validationError = validateNewDevPassword(password);
  if (validationError) {
    throw new Error(validationError);
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
  const now = new Date().toISOString();
  return {
    version: 1,
    salt,
    hash: derived.toString("hex"),
    createdAt: existingCreatedAt || now,
    updatedAt: now,
  };
}

export function verifyDevPassword(
  candidatePassword: string,
  record: DevPasswordHashRecord
): boolean {
  if (typeof candidatePassword !== "string" || !candidatePassword) return false;
  if (!isValidHashRecord(record)) return false;
  try {
    const derived = crypto.scryptSync(
      candidatePassword,
      record.salt,
      SCRYPT_KEYLEN,
      SCRYPT_PARAMS
    );
    const expected = Buffer.from(record.hash, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function verifyConstantTimeSecret(candidate: string, expected: string): boolean {
  if (typeof candidate !== "string" || typeof expected !== "string" || !expected) {
    return false;
  }
  const a = crypto.createHash("sha256").update(candidate).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export function issueDevSessionToken(
  uid: string,
  ttlMs: number = DEFAULT_SESSION_TTL_MS,
  secretOverride?: string
): { token: string; expiresAt: number } {
  const now = Date.now();
  const exp = now + Math.max(60_000, ttlMs);
  const payload: DevSessionPayload = {
    uid: uid || "admin",
    iat: now,
    exp,
    nonce: crypto.randomBytes(12).toString("hex"),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const secret = secretOverride || getDevSessionSecret();
  const sig = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");
  return {
    token: `${encoded}.${sig}`,
    expiresAt: exp,
  };
}

export function verifyDevSessionToken(
  token: string,
  nowMs: number = Date.now(),
  secretOverride?: string
): DevSessionPayload | null {
  if (typeof token !== "string" || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  try {
    const secret = secretOverride || getDevSessionSecret();
    const expectedSig = crypto
      .createHmac("sha256", secret)
      .update(encoded)
      .digest("base64url");

    const a = Buffer.from(providedSig, "utf8");
    const b = Buffer.from(expectedSig, "utf8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as Partial<DevSessionPayload>;

    if (
      typeof parsed.uid !== "string" ||
      typeof parsed.exp !== "number" ||
      typeof parsed.iat !== "number"
    ) {
      return null;
    }

    if (nowMs >= parsed.exp) {
      return null;
    }

    return parsed as DevSessionPayload;
  } catch {
    return null;
  }
}

interface RateLimitBucket {
  failures: number[];
  lockedUntil: number;
}

export class DevAuthRateLimiter {
  private buckets = new Map<string, RateLimitBucket>();
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private readonly lockoutMs: number;

  constructor(options?: {
    maxAttempts?: number;
    windowMs?: number;
    lockoutMs?: number;
  }) {
    this.maxAttempts = options?.maxAttempts ?? 5;
    this.windowMs = options?.windowMs ?? 5 * 60_000;
    this.lockoutMs = options?.lockoutMs ?? 5 * 60_000;
  }

  check(key: string, nowMs: number = Date.now()): { allowed: boolean; retryAfterSec: number } {
    const bucket = this.buckets.get(key);
    if (!bucket) return { allowed: true, retryAfterSec: 0 };
    if (bucket.lockedUntil > nowMs) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((bucket.lockedUntil - nowMs) / 1000)),
      };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  recordFailure(key: string, nowMs: number = Date.now()): { locked: boolean; retryAfterSec: number } {
    const bucket = this.buckets.get(key) ?? { failures: [], lockedUntil: 0 };
    const recent = bucket.failures.filter((ts) => nowMs - ts < this.windowMs);
    recent.push(nowMs);
    bucket.failures = recent;
    if (recent.length >= this.maxAttempts) {
      bucket.lockedUntil = nowMs + this.lockoutMs;
      bucket.failures = [];
      this.buckets.set(key, bucket);
      return { locked: true, retryAfterSec: Math.ceil(this.lockoutMs / 1000) };
    }
    this.buckets.set(key, bucket);
    return { locked: false, retryAfterSec: 0 };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }
}

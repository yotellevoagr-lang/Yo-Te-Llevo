import dns from "node:dns/promises";
import net from "node:net";
import type { NextRequest } from "next/server";
import { getFirebaseAdminDb } from "./firebase-admin";

const ALLOWED_LOCAL_DEV_HOSTS = new Set(["localhost", "127.0.0.1"]);

/**
 * Checks whether an IPv4 or IPv6 address belongs to a private, loopback, link-local,
 * multicast, or cloud metadata range (SSRF protection).
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!clean) return true;

  // Handle IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:169.254.169.254)
  if (clean.startsWith("::ffff:")) {
    const v4Part = clean.slice("::ffff:".length);
    if (net.isIPv4(v4Part)) {
      return isPrivateOrReservedIp(v4Part);
    }
  }

  if (net.isIPv4(clean)) {
    const parts = clean.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
    if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(clean)) {
    if (clean === "::" || clean === "::1") return true;
    if (clean.startsWith("fc") || clean.startsWith("fd")) return true; // fc00::/7 ULA
    if (clean.startsWith("fe8") || clean.startsWith("fe9") || clean.startsWith("fea") || clean.startsWith("feb")) {
      return true; // fe80::/10 link-local
    }
    if (clean.startsWith("ff")) return true; // multicast
    return false;
  }

  return true;
}

export function isHostInAllowlist(hostname: string, allowlist: readonly string[]): boolean {
  const lower = hostname.trim().toLowerCase();
  if (!lower) return false;
  return allowlist.some((allowed) => {
    const clean = allowed.trim().toLowerCase();
    return lower === clean || lower.endsWith(`.${clean}`);
  });
}

/**
 * Validates an outbound external URL against SSRF vectors:
 * - Requires HTTPS (blocks http, file, javascript, data, etc.)
 * - Rejects embedded credentials, non-standard ports, and literal private IPs
 * - Enforces optional hostname allowlist
 * - Resolves DNS and rejects private/loopback/metadata IP targets
 */
export async function validateSafeOutboundHttpsUrl(
  rawUrl: string,
  options?: {
    allowedHosts?: readonly string[];
    resolveDns?: boolean;
  }
): Promise<{ ok: true; url: URL } | { ok: false; reason: string }> {
  if (!rawUrl || typeof rawUrl !== "string") {
    return { ok: false, reason: "URL vacía." };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: "URL inválida." };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "Solo se permiten enlaces HTTPS." };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: "La URL no puede contener credenciales embebidas." };
  }

  if (parsed.port && parsed.port !== "443") {
    return { ok: false, reason: "Puerto no permitido." };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return { ok: false, reason: "Host interno no permitido." };
  }

  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    return { ok: false, reason: "Dirección IP privada o reservada no permitida." };
  }

  if (options?.allowedHosts && !isHostInAllowlist(host, options.allowedHosts)) {
    return { ok: false, reason: "Dominio fuera de la lista permitida." };
  }

  if (options?.resolveDns !== false && !net.isIP(host)) {
    try {
      const records = await dns.lookup(host, { all: true, verbatim: true });
      if (!records || records.length === 0) {
        return { ok: false, reason: "No se pudo resolver el dominio." };
      }
      for (const rec of records) {
        if (isPrivateOrReservedIp(rec.address)) {
          return { ok: false, reason: "El dominio resuelve a una IP interna no permitida." };
        }
      }
    } catch {
      return { ok: false, reason: "Error al resolver DNS del dominio." };
    }
  }

  return { ok: true, url: parsed };
}

/**
 * Reads an HTTP response body up to `maxBytes` safely without buffering unbounded payloads into RAM.
 */
export async function readBoundedResponseBuffer(
  response: Response,
  maxBytes: number
): Promise<{ ok: true; buffer: Buffer } | { ok: false; reason: string }> {
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return { ok: false, reason: "El recurso supera el tamaño máximo permitido." };
    }
  }

  if (!response.body) {
    return { ok: true, buffer: Buffer.alloc(0) };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          return { ok: false, reason: "El recurso supera el tamaño máximo permitido." };
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return { ok: true, buffer: Buffer.concat(chunks) };
}

/**
 * Validates a URL intended for rendering in UI links or redirects (blocks javascript:, data:, vbscript:, //evil.com).
 */
export function isSafeUiLinkUrl(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.startsWith("/\\")) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "mailto:" || parsed.protocol === "tel:";
  } catch {
    return false;
  }
}

/**
 * Resolves the canonical public application origin without trusting spoofable X-Forwarded-Host headers
 * when APP_URL or NEXT_PUBLIC_APP_URL is configured.
 */
export function resolveSafeAppOrigin(request?: NextRequest | Request): string {
  const configured =
    process.env.APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim();

  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "https:" || ALLOWED_LOCAL_DEV_HOSTS.has(parsed.hostname)) {
        return `${parsed.protocol}//${parsed.host}`;
      }
    } catch {
      // fall through
    }
  }

  if (request) {
    try {
      const parsed = new URL(request.url);
      if (parsed.protocol === "https:" || ALLOWED_LOCAL_DEV_HOSTS.has(parsed.hostname)) {
        return `${parsed.protocol}//${parsed.host}`;
      }
    } catch {
      // fall through
    }
  }

  return "https://yotellevo.cc";
}

/**
 * Returns the list of allowed origins for WebAuthn / same-origin checks.
 */
export function getAllowedAppOrigins(request?: NextRequest | Request): Set<string> {
  const allowed = new Set<string>();

  const envCandidates = [
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.ALLOWED_ORIGINS,
  ];

  for (const raw of envCandidates) {
    if (!raw) continue;
    for (const part of raw.split(",")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      try {
        const u = new URL(trimmed);
        allowed.add(`${u.protocol}//${u.host}`);
      } catch {
        // ignore
      }
    }
  }

  if (request) {
    try {
      const reqUrl = new URL(request.url);
      allowed.add(`${reqUrl.protocol}//${reqUrl.host}`);
    } catch {
      // ignore
    }

    const hostHeader = (request.headers.get("host") || "").trim();
    const protoHeader = (request.headers.get("x-forwarded-proto") || "https").split(",")[0].trim();
    if (hostHeader && /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(hostHeader)) {
      const safeProto = protoHeader === "http" ? "http" : "https";
      allowed.add(`${safeProto}://${hostHeader}`);
    }
  }

  return allowed;
}

/**
 * Writes an authoritative security audit event from server routes using Firebase Admin SDK.
 * Never throws so audit failures never crash critical responses (logs to stderr as backup).
 */
export async function writeServerSecurityLog(entry: {
  role: "admin" | "employee" | "client" | "system";
  actorId?: string;
  actorEmail?: string;
  actorName?: string;
  action: string;
  detail: string;
  severity: "info" | "warning" | "critical";
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const record = {
    timestamp: new Date().toISOString(),
    role: entry.role === "system" ? "admin" : entry.role,
    actorId: entry.actorId || "",
    actorEmail: entry.actorEmail || "",
    actorName: entry.actorName || "",
    action: entry.action,
    detail: entry.detail.slice(0, 600),
    severity: entry.severity,
    ...(entry.metadata ? { metadata: entry.metadata } : {}),
  };

  try {
    const db = getFirebaseAdminDb();
    if (db) {
      await db.collection("security_logs").add(record);
      return;
    }
  } catch (err) {
    console.warn("[SecurityAudit] Failed writing to Firestore:", err instanceof Error ? err.message : String(err));
  }

  console.info("[SecurityAudit]", JSON.stringify(record));
}

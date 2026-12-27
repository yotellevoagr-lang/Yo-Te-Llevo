import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import { requireAdminCaller, type VerifiedStaffCaller } from "@/lib/server-auth";
import { checkServerRateLimit } from "@/lib/server-rate-limit";
import { writeServerSecurityLog } from "@/lib/server-security-utils";
import { getCertAndKey, getCertMetadata } from "@/lib/arca-service";
import { validateCuit } from "@/lib/arca-utils";
import { firebaseConfig } from "@/lib/firebase";

export interface AuthoritativeArcaConfig {
  cuit: string | null;
  mode: "homo" | "prod" | null;
  puntoVenta: number | null;
  certCuit: string | null;
}

export interface AuthorizedArcaContext {
  admin: VerifiedStaffCaller;
  creds: { certPem: string; keyPem: string };
  config: AuthoritativeArcaConfig;
}

export function extractCuitFromCertSubject(subject: string): string | null {
  const match = String(subject || "").match(/CUIT\s*([0-9]{11})/i);
  if (!match?.[1]) return null;
  const check = validateCuit(match[1]);
  return check.valid ? check.clean : null;
}

async function loadAuthoritativeArcaSettings(idToken: string): Promise<{
  cuit: string | null;
  mode: "homo" | "prod" | null;
  puntoVenta: number | null;
}> {
  const adminDb = getFirebaseAdminDb();
  if (adminDb) {
    try {
      const snap = await adminDb.collection("settings").doc("arca").get();
      if (snap.exists) {
        const d = snap.data() || {};
        const cuitCheck = typeof d.cuit === "string" ? validateCuit(d.cuit) : null;
        return {
          cuit: cuitCheck?.valid ? cuitCheck.clean : null,
          mode: d.mode === "prod" ? "prod" : d.mode === "homo" ? "homo" : null,
          puntoVenta: Number.isInteger(Number(d.puntoVenta)) ? Number(d.puntoVenta) : null,
        };
      }
    } catch {
      // fall through
    }
  }

  // Fallback to authenticated Firestore REST read using Admin's verified ID token
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || firebaseConfig.projectId || "yo-te-llevo-1021c";
  try {
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/settings/arca`,
      {
        headers: { Authorization: `Bearer ${idToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return { cuit: null, mode: null, puntoVenta: null };
    const raw = await res.json();
    const f = raw?.fields || {};
    const rawCuit = f.cuit?.stringValue || "";
    const cuitCheck = rawCuit ? validateCuit(rawCuit) : null;
    const rawMode = f.mode?.stringValue;
    const rawPv = Number(f.puntoVenta?.integerValue ?? f.puntoVenta?.doubleValue ?? 0);
    return {
      cuit: cuitCheck?.valid ? cuitCheck.clean : null,
      mode: rawMode === "prod" ? "prod" : rawMode === "homo" ? "homo" : null,
      puntoVenta: Number.isInteger(rawPv) && rawPv > 0 ? rawPv : null,
    };
  } catch {
    return { cuit: null, mode: null, puntoVenta: null };
  }
}

/**
 * Authorizes an ARCA API request:
 * 1. Verifies Firebase Admin identity (`requireAdminCaller`).
 * 2. Applies per-admin rate limiting.
 * 3. Loads server-side `ARCA_CERT` / `ARCA_PRIVATE_KEY` and authoritative `settings/arca`.
 */
export async function authorizeArcaAdmin(
  req: NextRequest,
  options: {
    operation: string;
    requireCert?: boolean;
    maxPerMinute?: number;
  }
): Promise<
  | { ok: true; ctx: AuthorizedArcaContext }
  | { ok: false; status: number; error: string; code?: string }
> {
  const adminRes = await requireAdminCaller(req);
  if (!adminRes.ok) {
    return { ok: false, status: adminRes.status, error: adminRes.error };
  }

  const rate = checkServerRateLimit({
    key: `arca_${options.operation}:${adminRes.user.uid}`,
    maxRequests: options.maxPerMinute ?? 30,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return {
      ok: false,
      status: 429,
      error: `Demasiadas operaciones ARCA. Esperá ${rate.retryAfterSec} segundos.`,
    };
  }

  const creds = getCertAndKey();
  if (options.requireCert !== false && !creds) {
    return {
      ok: false,
      status: 400,
      code: "NO_CERT",
      error: "Certificado digital ARCA no configurado en variables de entorno del servidor.",
    };
  }

  const certMeta = creds ? getCertMetadata(creds.certPem) : null;
  const certCuit = certMeta ? extractCuitFromCertSubject(certMeta.subject) : null;
  const settings = await loadAuthoritativeArcaSettings(adminRes.user.idToken);

  return {
    ok: true,
    ctx: {
      admin: adminRes.user,
      creds: creds || { certPem: "", keyPem: "" },
      config: {
        cuit: settings.cuit,
        mode: settings.mode,
        puntoVenta: settings.puntoVenta,
        certCuit,
      },
    },
  };
}

/**
 * Validates that the requested CUIT and mode are authorized for the configured commerce & certificate.
 */
export function validateAuthorizedCuitAndMode(params: {
  requestedCuit: string;
  requestedMode: "homo" | "prod";
  config: AuthoritativeArcaConfig;
  allowModeOverrideForTest?: boolean;
}): { ok: true; cleanCuit: string } | { ok: false; status: number; error: string } {
  const cuitCheck = validateCuit(params.requestedCuit);
  if (!cuitCheck.valid) {
    return { ok: false, status: 400, error: cuitCheck.reason || "CUIT emisor inválido." };
  }

  const cleanCuit = cuitCheck.clean;

  // Enforce commerce CUIT match against Firestore settings/arca
  if (params.config.cuit && params.config.cuit !== cleanCuit) {
    return {
      ok: false,
      status: 403,
      error: "El CUIT solicitado no coincide con el CUIT configurado para este comercio.",
    };
  }

  // Enforce certificate CUIT match when certificate includes serialNumber=CUIT ...
  if (params.config.certCuit && params.config.certCuit !== cleanCuit) {
    return {
      ok: false,
      status: 403,
      error: "El CUIT solicitado no coincide con el titular del certificado digital ARCA.",
    };
  }

  // Prevent emitting in production if the agency settings are explicitly configured in homologación
  if (
    !params.allowModeOverrideForTest &&
    params.requestedMode === "prod" &&
    params.config.mode === "homo"
  ) {
    return {
      ok: false,
      status: 403,
      error:
        "El comercio está configurado en modo Homologación. Cambiá la configuración fiscal a Producción antes de emitir comprobantes reales.",
    };
  }

  return { ok: true, cleanCuit };
}

// --- Idempotency & Replay Protection for ARCA Invoice Emission ---

interface IdempotencyEntry {
  status: "in_progress" | "completed";
  createdAtMs: number;
  response?: Record<string, unknown>;
}

const globalIdempotency = globalThis as typeof globalThis & {
  __ytlArcaIdempotency?: Map<string, IdempotencyEntry>;
};

function getMemIdempotency(): Map<string, IdempotencyEntry> {
  if (!globalIdempotency.__ytlArcaIdempotency) {
    globalIdempotency.__ytlArcaIdempotency = new Map();
  }
  return globalIdempotency.__ytlArcaIdempotency;
}

export function buildArcaIdempotencyKey(params: {
  explicitKey?: string;
  cuit: string;
  mode: string;
  puntoVenta: number;
  tipoComprobante: number;
  docTipo: number;
  docNro: string;
  impTotal: number;
  fecha: string;
  reservationId?: string;
}): string {
  const raw = params.explicitKey?.trim()
    ? `explicit:${params.cuit}:${params.explicitKey.trim().slice(0, 120)}`
    : params.reservationId?.trim()
    ? `res:${params.cuit}:${params.mode}:${params.tipoComprobante}:${params.reservationId.trim().slice(0, 80)}`
    : `payload:${params.cuit}:${params.mode}:${params.puntoVenta}:${params.tipoComprobante}:${params.docTipo}:${params.docNro}:${params.impTotal.toFixed(2)}:${params.fecha}`;
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 48);
}

const LOCK_TTL_MS = 2 * 60_000; // 2 minutes for in-flight lock
const COMPLETED_TTL_MS = 24 * 60 * 60_000; // 24 hours replay guard

export async function acquireArcaIdempotencyLock(
  key: string
): Promise<
  | { state: "acquired" }
  | { state: "in_progress" }
  | { state: "completed"; response: Record<string, unknown> }
> {
  const now = Date.now();
  const adminDb = getFirebaseAdminDb();

  if (adminDb) {
    const docRef = adminDb.collection("arca_idempotency").doc(key);
    return adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (snap.exists) {
        const d = snap.data() || {};
        const createdAtMs = typeof d.createdAtMs === "number" ? d.createdAtMs : 0;
        if (d.status === "completed" && d.response && now - createdAtMs < COMPLETED_TTL_MS) {
          return { state: "completed" as const, response: d.response as Record<string, unknown> };
        }
        if (d.status === "in_progress" && now - createdAtMs < LOCK_TTL_MS) {
          return { state: "in_progress" as const };
        }
      }
      tx.set(docRef, {
        status: "in_progress",
        createdAtMs: now,
        updatedAt: new Date(now).toISOString(),
      });
      return { state: "acquired" as const };
    });
  }

  const mem = getMemIdempotency();
  const existing = mem.get(key);
  if (existing) {
    if (existing.status === "completed" && existing.response && now - existing.createdAtMs < COMPLETED_TTL_MS) {
      return { state: "completed", response: existing.response };
    }
    if (existing.status === "in_progress" && now - existing.createdAtMs < LOCK_TTL_MS) {
      return { state: "in_progress" };
    }
  }
  mem.set(key, { status: "in_progress", createdAtMs: now });
  return { state: "acquired" };
}

export async function completeArcaIdempotencyLock(
  key: string,
  response: Record<string, unknown>
): Promise<void> {
  const now = Date.now();
  const adminDb = getFirebaseAdminDb();
  if (adminDb) {
    await adminDb
      .collection("arca_idempotency")
      .doc(key)
      .set({
        status: "completed",
        createdAtMs: now,
        updatedAt: new Date(now).toISOString(),
        response,
      })
      .catch(() => {});
  }
  getMemIdempotency().set(key, { status: "completed", createdAtMs: now, response });
}

export async function releaseArcaIdempotencyLock(key: string): Promise<void> {
  const adminDb = getFirebaseAdminDb();
  if (adminDb) {
    await adminDb.collection("arca_idempotency").doc(key).delete().catch(() => {});
  }
  getMemIdempotency().delete(key);
}

export async function auditArcaOperation(params: {
  admin: VerifiedStaffCaller;
  action: string;
  detail: string;
  severity?: "info" | "warning" | "critical";
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await writeServerSecurityLog({
    role: "admin",
    actorId: params.admin.uid,
    actorEmail: params.admin.email,
    actorName: params.admin.name,
    action: params.action,
    detail: params.detail,
    severity: params.severity || "info",
    metadata: params.metadata,
  });
}

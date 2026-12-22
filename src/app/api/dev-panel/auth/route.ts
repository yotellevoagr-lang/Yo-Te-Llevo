import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  DevAuthRateLimiter,
  hashDevPassword,
  isValidHashRecord,
  issueDevSessionToken,
  validateNewDevPassword,
  verifyConstantTimeSecret,
  verifyDevPassword,
  verifyDevSessionToken,
  getServerMemoryHashRecord,
  setServerMemoryHashRecord,
  type DevPasswordHashRecord,
} from "@/lib/dev-panel-auth";
import { firebaseConfig } from "@/lib/firebase";

export const runtime = "nodejs";

const ADMIN_VERIFY_CACHE_TTL_MS = 3 * 60_000;

const globalRateLimiter = globalThis as typeof globalThis & {
  __ytlDevRateLimiter?: DevAuthRateLimiter;
  __ytlDevVerifiedAdminCache?: Map<string, { uid: string; email: string; expiresAt: number }>;
};

function getVerifiedAdminCache(): Map<string, { uid: string; email: string; expiresAt: number }> {
  if (!globalRateLimiter.__ytlDevVerifiedAdminCache) {
    globalRateLimiter.__ytlDevVerifiedAdminCache = new Map();
  }
  return globalRateLimiter.__ytlDevVerifiedAdminCache;
}

function getRateLimiter(): DevAuthRateLimiter {
  if (!globalRateLimiter.__ytlDevRateLimiter) {
    globalRateLimiter.__ytlDevRateLimiter = new DevAuthRateLimiter({
      maxAttempts: 5,
      windowMs: 5 * 60_000,
      lockoutMs: 5 * 60_000,
    });
  }
  return globalRateLimiter.__ytlDevRateLimiter;
}

function getEnvOverridePassword(): string | null {
  const val = process.env.DEV_PANEL_PASSWORD?.trim();
  return val && val.length >= 4 ? val : null;
}

function extractBearerToken(req: NextRequest): string | null {
  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 20 ? token : null;
}

interface VerifiedAdminIdentity {
  uid: string;
  email: string;
  idToken: string;
}

/**
 * Verifies the caller's Firebase Auth ID token via Identity Toolkit and confirms
 * the caller has an Admin document in Firestore (/admin/{uid}).
 */
async function verifyFirebaseAdminCaller(
  req: NextRequest
): Promise<VerifiedAdminIdentity | null> {
  const idToken = extractBearerToken(req);
  if (!idToken) return null;

  const tokenHash = createHash("sha256").update(idToken).digest("hex");
  const cache = getVerifiedAdminCache();
  const cached = cache.get(tokenHash);
  if (cached && cached.expiresAt > Date.now()) {
    return { uid: cached.uid, email: cached.email, idToken };
  }

  const apiKey = firebaseConfig.apiKey;
  const projectId = firebaseConfig.projectId || "yo-te-llevo-1021c";
  if (!apiKey || !projectId) return null;

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!lookupRes.ok) return null;
    const lookupJson = await lookupRes.json();
    const user = Array.isArray(lookupJson?.users) ? lookupJson.users[0] : null;
    const uid = typeof user?.localId === "string" ? user.localId : "";
    const email = typeof user?.email === "string" ? user.email : "";
    if (!uid) return null;

    // Verify uid exists in /admin/{uid} collection
    const adminDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/admin/${encodeURIComponent(uid)}`;
    const adminRes = await fetch(adminDocUrl, {
      headers: { Authorization: `Bearer ${idToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!adminRes.ok) return null;

    if (cache.size >= 40) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
    cache.set(tokenHash, { uid, email, expiresAt: Date.now() + ADMIN_VERIFY_CACHE_TTL_MS });

    return { uid, email, idToken };
  } catch {
    return null;
  }
}

const VAULT_DOC_PATH = "dev_panel_auth/credentials";

async function readHashFromFirestore(
  idToken: string
): Promise<{ record: DevPasswordHashRecord | null; permissionDenied: boolean }> {
  const projectId = firebaseConfig.projectId || "yo-te-llevo-1021c";
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${VAULT_DOC_PATH}`;
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (res.status === 404) {
      return { record: null, permissionDenied: false };
    }
    if (res.status === 403) {
      return { record: null, permissionDenied: true };
    }
    if (!res.ok) {
      return { record: null, permissionDenied: false };
    }
    const data = await res.json();
    const f = data?.fields;
    if (!f) return { record: null, permissionDenied: false };

    const candidate: DevPasswordHashRecord = {
      version: Number(f.version?.integerValue ?? f.version?.doubleValue ?? 1) as 1,
      salt: String(f.salt?.stringValue || ""),
      hash: String(f.hash?.stringValue || ""),
      createdAt: String(f.createdAt?.stringValue || ""),
      updatedAt: String(f.updatedAt?.stringValue || ""),
    };
    if (isValidHashRecord(candidate)) {
      setServerMemoryHashRecord(candidate);
      return { record: candidate, permissionDenied: false };
    }
    return { record: null, permissionDenied: false };
  } catch {
    return { record: null, permissionDenied: false };
  }
}

async function writeHashToFirestore(
  idToken: string,
  record: DevPasswordHashRecord
): Promise<boolean> {
  const projectId = firebaseConfig.projectId || "yo-te-llevo-1021c";
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${VAULT_DOC_PATH}`;
  try {
    const res = await fetch(url, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${idToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        fields: {
          version: { integerValue: String(record.version) },
          salt: { stringValue: record.salt },
          hash: { stringValue: record.hash },
          createdAt: { stringValue: record.createdAt },
          updatedAt: { stringValue: record.updatedAt },
        },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * GET /api/dev-panel/auth
 * Checks whether a developer panel password has been configured yet.
 * Requires Admin Firebase Bearer token.
 */
export async function GET(req: NextRequest) {
  // Also allow validating an existing in-memory session token
  const devSessionToken = req.headers.get("x-dev-session");
  if (devSessionToken) {
    const payload = verifyDevSessionToken(devSessionToken);
    if (!payload) {
      return NextResponse.json({ valid: false }, { status: 401 });
    }
    return NextResponse.json({
      valid: true,
      uid: payload.uid,
      expiresAt: payload.exp,
    });
  }

  const caller = await verifyFirebaseAdminCaller(req);
  if (!caller) {
    return NextResponse.json({ error: "Acceso restringido a administradores." }, { status: 401 });
  }

  if (getEnvOverridePassword()) {
    return NextResponse.json({ configured: true, source: "env" });
  }

  const memRecord = getServerMemoryHashRecord();
  if (memRecord) {
    return NextResponse.json({ configured: true, source: "firestore" });
  }

  const fsResult = await readHashFromFirestore(caller.idToken);
  if (fsResult.record) {
    return NextResponse.json({ configured: true, source: "firestore" });
  }

  return NextResponse.json({
    configured: false,
    source: "none",
    firestoreRulesPending: fsResult.permissionDenied,
  });
}

/**
 * POST /api/dev-panel/auth
 * Actions:
 *  - "setup": First-time password creation (locked once a password exists)
 *  - "verify": Subsequent login verification (rate-limited, scrypt + timingSafeEqual)
 *  - "change": Change existing password (requires valid session token + current password)
 */
export async function POST(req: NextRequest) {
  const caller = await verifyFirebaseAdminCaller(req);
  if (!caller) {
    return NextResponse.json({ error: "Acceso restringido a administradores." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action : "";
  const rateLimiter = getRateLimiter();
  const rateKey = `dev_auth_${caller.uid}`;
  const envPassword = getEnvOverridePassword();

  // --- ACTION: SETUP (First-time password claim) ---
  if (action === "setup") {
    if (envPassword) {
      return NextResponse.json(
        { error: "Ya existe una contraseña configurada en el entorno del servidor." },
        { status: 409 }
      );
    }

    const fsExisting = await readHashFromFirestore(caller.idToken);
    if (fsExisting.record || getServerMemoryHashRecord()) {
      return NextResponse.json(
        { error: "La contraseña del programador ya fue configurada. Iniciá sesión con tu clave." },
        { status: 409 }
      );
    }

    const password = typeof body.password === "string" ? body.password : "";
    const confirmPassword =
      typeof body.confirmPassword === "string" ? body.confirmPassword : "";

    const validationError = validateNewDevPassword(password);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }
    if (password !== confirmPassword) {
      return NextResponse.json({ error: "Las contraseñas no coinciden." }, { status: 400 });
    }

    const record = hashDevPassword(password);
    setServerMemoryHashRecord(record);
    const persistedToFirestore = await writeHashToFirestore(caller.idToken, record);
    rateLimiter.reset(rateKey);

    const session = issueDevSessionToken(caller.uid);
    return NextResponse.json({
      ok: true,
      sessionToken: session.token,
      expiresAt: session.expiresAt,
      persistedToFirestore,
    });
  }

  // --- ACTION: VERIFY (Subsequent login) ---
  if (action === "verify") {
    const limitStatus = rateLimiter.check(rateKey);
    if (!limitStatus.allowed) {
      return NextResponse.json(
        {
          error: `Demasiados intentos fallidos. Esperá ${limitStatus.retryAfterSec}s antes de volver a intentar.`,
          retryAfterSec: limitStatus.retryAfterSec,
        },
        { status: 429 }
      );
    }

    const password = typeof body.password === "string" ? body.password : "";
    if (!password) {
      return NextResponse.json({ error: "Ingresá tu contraseña." }, { status: 400 });
    }

    let isMatch = false;
    if (envPassword) {
      isMatch = verifyConstantTimeSecret(password, envPassword);
    } else {
      let storedRecord = getServerMemoryHashRecord();
      if (!storedRecord) {
        const fsResult = await readHashFromFirestore(caller.idToken);
        storedRecord = fsResult.record;
      }
      if (!storedRecord) {
        return NextResponse.json(
          { error: "Todavía no se configuró una contraseña.", needsSetup: true },
          { status: 404 }
        );
      }
      isMatch = verifyDevPassword(password, storedRecord);
    }

    if (!isMatch) {
      const failResult = rateLimiter.recordFailure(rateKey);
      return NextResponse.json(
        {
          error: failResult.locked
            ? `Acceso bloqueado temporalmente por ${failResult.retryAfterSec}s.`
            : "Contraseña incorrecta.",
          retryAfterSec: failResult.retryAfterSec,
        },
        { status: failResult.locked ? 429 : 401 }
      );
    }

    rateLimiter.reset(rateKey);
    const session = issueDevSessionToken(caller.uid);
    return NextResponse.json({
      ok: true,
      sessionToken: session.token,
      expiresAt: session.expiresAt,
    });
  }

  // --- ACTION: CHANGE PASSWORD (Inside authenticated Dev Panel) ---
  if (action === "change") {
    const devSessionToken = req.headers.get("x-dev-session") || "";
    const sessionPayload = verifyDevSessionToken(devSessionToken);
    if (!sessionPayload) {
      return NextResponse.json({ error: "Sesión de programador inválida o expirada." }, { status: 401 });
    }
    if (envPassword) {
      return NextResponse.json(
        {
          error:
            "La contraseña está fijada por variable de entorno (DEV_PANEL_PASSWORD) y no puede cambiarse desde la interfaz.",
        },
        { status: 400 }
      );
    }

    const currentPassword =
      typeof body.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    const confirmPassword =
      typeof body.confirmPassword === "string" ? body.confirmPassword : "";

    const fsResult = await readHashFromFirestore(caller.idToken);
    const storedRecord = fsResult.record || getServerMemoryHashRecord();
    if (!storedRecord || !verifyDevPassword(currentPassword, storedRecord)) {
      return NextResponse.json({ error: "La contraseña actual es incorrecta." }, { status: 401 });
    }

    const validationError = validateNewDevPassword(newPassword);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }
    if (newPassword !== confirmPassword) {
      return NextResponse.json({ error: "Las nuevas contraseñas no coinciden." }, { status: 400 });
    }

    const nextRecord = hashDevPassword(newPassword, storedRecord.createdAt);
    setServerMemoryHashRecord(nextRecord);
    const persistedToFirestore = await writeHashToFirestore(caller.idToken, nextRecord);

    return NextResponse.json({
      ok: true,
      persistedToFirestore,
      updatedAt: nextRecord.updatedAt,
    });
  }

  return NextResponse.json({ error: "Acción no soportada." }, { status: 400 });
}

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
import { extractBearerToken, requireAdminCaller } from "@/lib/server-auth";

export const runtime = "nodejs";

const globalRateLimiter = globalThis as typeof globalThis & {
  __ytlDevRateLimiter?: DevAuthRateLimiter;
};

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

interface VerifiedAdminIdentity {
  uid: string;
  email: string;
  idToken: string;
}

async function verifyFirebaseAdminCaller(
  req: NextRequest
): Promise<VerifiedAdminIdentity | null> {
  const idToken = extractBearerToken(req);
  if (!idToken) return null;
  const authResult = await requireAdminCaller(req);
  if (!authResult.ok) return null;
  return {
    uid: authResult.user.uid,
    email: authResult.user.email || "",
    idToken,
  };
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

export async function GET(req: NextRequest) {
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

  const fsResult = await readHashFromFirestore(caller.idToken);
  if (fsResult.record) {
    return NextResponse.json({ configured: true, source: "firestore" });
  }

  const memRecord = getServerMemoryHashRecord();
  if (memRecord) {
    return NextResponse.json({ configured: true, source: "firestore" });
  }

  return NextResponse.json({
    configured: false,
    source: "none",
    firestoreRulesPending: fsResult.permissionDenied,
  });
}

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
    const persistedToFirestore = await writeHashToFirestore(caller.idToken, record);
    if (!persistedToFirestore) {
      return NextResponse.json(
        { error: "No se pudo guardar la contraseña en Firestore. Verificá permisos e intentá nuevamente." },
        { status: 503 }
      );
    }
    setServerMemoryHashRecord(record);
    rateLimiter.reset(rateKey);

    const session = issueDevSessionToken(caller.uid);
    return NextResponse.json({
      ok: true,
      sessionToken: session.token,
      expiresAt: session.expiresAt,
      persistedToFirestore: true,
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
      const fsResult = await readHashFromFirestore(caller.idToken);
      const storedRecord = fsResult.record || getServerMemoryHashRecord();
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

    const devSessionToken = req.headers.get("x-dev-session") || "";
    const sessionPayload = verifyDevSessionToken(devSessionToken);
    if (!sessionPayload || sessionPayload.uid !== caller.uid) {
      return NextResponse.json(
        { error: "Sesión de programador inválida o expirada." },
        { status: 401 }
      );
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
      const failResult = rateLimiter.recordFailure(rateKey);
      return NextResponse.json(
        {
          error: failResult.locked
            ? `Acceso bloqueado temporalmente por ${failResult.retryAfterSec}s.`
            : "La contraseña actual es incorrecta.",
          retryAfterSec: failResult.retryAfterSec,
        },
        { status: failResult.locked ? 429 : 401 }
      );
    }

    const validationError = validateNewDevPassword(newPassword);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }
    if (newPassword !== confirmPassword) {
      return NextResponse.json({ error: "Las nuevas contraseñas no coinciden." }, { status: 400 });
    }

    const nextRecord = hashDevPassword(newPassword, storedRecord.createdAt);
    const persistedToFirestore = await writeHashToFirestore(caller.idToken, nextRecord);
    if (!persistedToFirestore) {
      return NextResponse.json(
        { error: "No se pudo actualizar la contraseña en Firestore." },
        { status: 503 }
      );
    }
    setServerMemoryHashRecord(nextRecord);
    rateLimiter.reset(rateKey);

    return NextResponse.json({
      ok: true,
      persistedToFirestore: true,
      updatedAt: nextRecord.updatedAt,
    });
  }

  return NextResponse.json({ error: "Acción no soportada." }, { status: 400 });
}

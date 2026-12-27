import type { NextRequest } from "next/server";
import { firebaseConfig } from "./firebase";
import { getFirebaseAdminAuth, getFirebaseAdminDb } from "./firebase-admin";

export interface AuthenticatedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
  idToken: string;
}

export interface VerifiedStaffCaller extends AuthenticatedFirebaseUser {
  role: "admin" | "employee";
  accessLevel?: "common" | "total";
  name?: string;
}

export type AuthCheckResult<T> =
  | { ok: true; user: T }
  | { ok: false; status: 401 | 403; error: string };

export function extractBearerToken(request: NextRequest | Request): string | null {
  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) return null;
  const token = authHeader.slice(7).trim();
  return token.length >= 20 ? token : null;
}

/**
 * Verifies a Firebase Auth ID token using Firebase Admin SDK when configured,
 * falling back to Firebase Identity Toolkit `accounts:lookup` (which always checks live token validity & disabled state).
 */
export async function verifyFirebaseBearerToken(
  request: NextRequest | Request,
  options?: { requireEmailVerified?: boolean }
): Promise<AuthCheckResult<AuthenticatedFirebaseUser>> {
  const idToken = extractBearerToken(request);
  if (!idToken) {
    return { ok: false, status: 401, error: "Falta el token de sesión del usuario." };
  }

  // Path 1: Firebase Admin SDK (authoritative cryptographic verification + revocation check)
  const adminAuth = getFirebaseAdminAuth();
  if (adminAuth) {
    try {
      const decoded = await adminAuth.verifyIdToken(idToken, true);
      if (options?.requireEmailVerified && !decoded.email_verified) {
        return {
          ok: false,
          status: 403,
          error: "Debés verificar tu correo electrónico antes de continuar.",
        };
      }
      return {
        ok: true,
        user: {
          uid: decoded.uid,
          email: String(decoded.email || ""),
          emailVerified: Boolean(decoded.email_verified),
          displayName: typeof decoded.name === "string" ? decoded.name : undefined,
          idToken,
        },
      };
    } catch {
      return { ok: false, status: 401, error: "Sesión expirada, revocada o token inválido." };
    }
  }

  // Path 2: Firebase Identity Toolkit live verification (no stale cache!)
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() || firebaseConfig.apiKey;
  if (!apiKey) {
    return { ok: false, status: 401, error: "Falta configuración de Firebase en el servidor." };
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!res.ok) {
      return { ok: false, status: 401, error: "Sesión expirada o token inválido." };
    }
    const data = await res.json();
    const user = Array.isArray(data?.users) ? data.users[0] : null;
    if (!user?.localId) {
      return { ok: false, status: 401, error: "No se pudo verificar la identidad del usuario." };
    }
    if (user.disabled === true) {
      return { ok: false, status: 403, error: "La cuenta se encuentra deshabilitada." };
    }
    const emailVerified = Boolean(user.emailVerified);
    if (options?.requireEmailVerified && !emailVerified) {
      return {
        ok: false,
        status: 403,
        error: "Debés verificar tu correo electrónico antes de continuar.",
      };
    }
    return {
      ok: true,
      user: {
        uid: String(user.localId),
        email: String(user.email || ""),
        emailVerified,
        displayName: user.displayName ? String(user.displayName) : undefined,
        idToken,
      },
    };
  } catch {
    return { ok: false, status: 401, error: "Error al verificar la sesión con Firebase." };
  }
}

async function fetchRoleDoc(
  collectionName: "admin" | "employees",
  uid: string,
  idToken: string
): Promise<Record<string, unknown> | null> {
  const adminDb = getFirebaseAdminDb();
  if (adminDb) {
    try {
      const snap = await adminDb.collection(collectionName).doc(uid).get();
      if (!snap.exists) return null;
      return (snap.data() as Record<string, unknown>) || {};
    } catch {
      return null;
    }
  }

  const projectId =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ||
    firebaseConfig.projectId ||
    "yo-te-llevo-1021c";

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${collectionName}/${encodeURIComponent(uid)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const raw = await res.json();
    const fields = raw?.fields || {};
    return {
      suspended: fields.suspended?.booleanValue === true,
      accessLevel: fields.accessLevel?.stringValue,
      name: fields.name?.stringValue,
      email: fields.email?.stringValue,
    };
  } catch {
    return null;
  }
}

/**
 * Verifies the caller is an active, non-suspended Admin (`/admin/{uid}`).
 */
export async function requireAdminCaller(
  request: NextRequest | Request
): Promise<AuthCheckResult<VerifiedStaffCaller>> {
  const authResult = await verifyFirebaseBearerToken(request);
  if (!authResult.ok) return authResult;

  const adminDoc = await fetchRoleDoc("admin", authResult.user.uid, authResult.user.idToken);
  if (!adminDoc) {
    return {
      ok: false,
      status: 403,
      error: "Acceso restringido únicamente a administradores autenticados.",
    };
  }
  if (adminDoc.suspended === true) {
    return {
      ok: false,
      status: 403,
      error: "La cuenta de administrador se encuentra suspendida.",
    };
  }

  return {
    ok: true,
    user: {
      ...authResult.user,
      role: "admin",
      accessLevel: "total",
      name: typeof adminDoc.name === "string" ? adminDoc.name : authResult.user.displayName,
    },
  };
}

/**
 * Verifies the caller is either an active Admin or an active, non-suspended Employee.
 */
export async function requireStaffCaller(
  request: NextRequest | Request
): Promise<AuthCheckResult<VerifiedStaffCaller>> {
  const authResult = await verifyFirebaseBearerToken(request);
  if (!authResult.ok) return authResult;

  const [adminDoc, employeeDoc] = await Promise.all([
    fetchRoleDoc("admin", authResult.user.uid, authResult.user.idToken),
    fetchRoleDoc("employees", authResult.user.uid, authResult.user.idToken),
  ]);

  if (adminDoc && adminDoc.suspended !== true) {
    return {
      ok: true,
      user: {
        ...authResult.user,
        role: "admin",
        accessLevel: "total",
        name: typeof adminDoc.name === "string" ? adminDoc.name : authResult.user.displayName,
      },
    };
  }

  if (employeeDoc) {
    if (employeeDoc.suspended === true) {
      return {
        ok: false,
        status: 403,
        error: "Tu cuenta de empleado se encuentra suspendida.",
      };
    }
    return {
      ok: true,
      user: {
        ...authResult.user,
        role: "employee",
        accessLevel: employeeDoc.accessLevel === "total" ? "total" : "common",
        name: typeof employeeDoc.name === "string" ? employeeDoc.name : authResult.user.displayName,
      },
    };
  }

  return {
    ok: false,
    status: 403,
    error: "Acceso restringido al equipo de administración o empleados autorizados.",
  };
}

import { NextRequest } from "next/server";
import type { TwoFactorPasskey } from "@/lib/types";

export interface VerifiedFirebaseUser {
  ok: true;
  uid: string;
  email: string;
  displayName?: string;
  idToken: string;
}

export interface UnverifiedFirebaseUser {
  ok: false;
  reason: string;
}

/**
 * Verifies a Firebase ID token sent in Authorization: Bearer <token>.
 * Returns the authoritative uid and email from Firebase Identity Toolkit.
 */
export async function verifyFirebaseUserBearer(
  request: NextRequest
): Promise<VerifiedFirebaseUser | UnverifiedFirebaseUser> {
  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return { ok: false, reason: "Falta el token de sesión del usuario." };
  }
  const idToken = authHeader.slice("Bearer ".length).trim();
  if (!idToken || idToken.length < 20) {
    return { ok: false, reason: "Token de sesión inválido." };
  }

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) {
    return { ok: false, reason: "Falta configuración de Firebase en el servidor." };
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
      return { ok: false, reason: "Sesión expirada o token inválido." };
    }
    const data = await res.json();
    const user = data?.users?.[0];
    if (!user?.localId) {
      return { ok: false, reason: "No se pudo verificar la identidad del usuario." };
    }
    return {
      ok: true,
      uid: String(user.localId),
      email: String(user.email || ""),
      displayName: user.displayName ? String(user.displayName) : undefined,
      idToken,
    };
  } catch {
    return { ok: false, reason: "Error al verificar la sesión con Firebase." };
  }
}

/**
 * Resolves the safe browser origin & WebAuthn RP ID (hostname) from the request.
 */
export function resolveWebAuthnOriginAndRpId(request: NextRequest): {
  origin: string;
  rpId: string;
} {
  const originHeader = (request.headers.get("origin") || "").trim();
  if (originHeader) {
    try {
      const parsed = new URL(originHeader);
      if (parsed.protocol === "https:" || parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
        return {
          origin: `${parsed.protocol}//${parsed.host}`,
          rpId: parsed.hostname,
        };
      }
    } catch {
      // Fallback below
    }
  }

  const forwardedHost = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "").trim();
  const forwardedProto = request.headers.get("x-forwarded-proto") || "https";
  if (forwardedHost) {
    try {
      const parsed = new URL(`${forwardedProto}://${forwardedHost}`);
      return {
        origin: `${parsed.protocol}//${parsed.host}`,
        rpId: parsed.hostname,
      };
    } catch {
      // Fallback below
    }
  }

  return {
    origin: request.nextUrl.origin,
    rpId: request.nextUrl.hostname,
  };
}

/**
 * Reads the authenticated user's stored Passkeys directly from Firestore REST API
 * so the server verifies WebAuthn signatures against authoritative public keys.
 */
export async function fetchStoredUserPasskeys(params: {
  collectionName: "admin" | "employees" | "passengers";
  uid: string;
  idToken: string;
}): Promise<TwoFactorPasskey[]> {
  const allowedCollections = new Set(["admin", "employees", "passengers"]);
  if (!allowedCollections.has(params.collectionName)) return [];

  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "yo-te-llevo-1021c";
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${params.collectionName}/${encodeURIComponent(params.uid)}`;

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${params.idToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const rawPasskeys =
      data?.fields?.twoFactor?.mapValue?.fields?.passkeys?.arrayValue?.values || [];

    const passkeys: TwoFactorPasskey[] = [];
    for (const item of rawPasskeys) {
      const f = item?.mapValue?.fields;
      if (!f) continue;
      const id = f.id?.stringValue;
      const publicKeySpki = f.publicKeySpki?.stringValue;
      const algorithm = Number(f.algorithm?.integerValue ?? -7);
      if (!id || !publicKeySpki) continue;
      passkeys.push({
        id,
        publicKeySpki,
        algorithm,
        label: f.label?.stringValue || "Llave de seguridad",
        createdAt: f.createdAt?.stringValue || new Date().toISOString(),
        lastUsedAt: f.lastUsedAt?.stringValue || undefined,
        transports:
          f.transports?.arrayValue?.values
            ?.map((v: any) => v?.stringValue)
            .filter((s: unknown): s is string => typeof s === "string") || undefined,
      });
    }
    return passkeys;
  } catch {
    return [];
  }
}

export function getFreeEmailProviderConfig(): {
  provider: "resend" | "brevo" | null;
  apiKey: string | null;
  fromEmail: string;
} {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const brevoKey = process.env.BREVO_API_KEY?.trim();
  const fromEmail =
    process.env.EMAIL_FROM?.trim() || "YO TE LLEVO <onboarding@resend.dev>";

  if (resendKey && resendKey.length >= 10) {
    return { provider: "resend", apiKey: resendKey, fromEmail };
  }
  if (brevoKey && brevoKey.length >= 10) {
    return { provider: "brevo", apiKey: brevoKey, fromEmail };
  }
  return { provider: null, apiKey: null, fromEmail };
}

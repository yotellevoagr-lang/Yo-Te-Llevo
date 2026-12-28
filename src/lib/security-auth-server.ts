import { NextRequest } from "next/server";
import type { TwoFactorPasskey } from "@/lib/types";
import { verifyFirebaseBearerToken } from "@/lib/server-auth";
import { getAllowedAppOrigins } from "@/lib/server-security-utils";
import { getFirebaseAdminDb } from "@/lib/firebase-admin";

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
 * Delegates to centralized `verifyFirebaseBearerToken` (checks disabled/revoked state).
 */
export async function verifyFirebaseUserBearer(
  request: NextRequest
): Promise<VerifiedFirebaseUser | UnverifiedFirebaseUser> {
  const res = await verifyFirebaseBearerToken(request);
  if (!res.ok) {
    return { ok: false, reason: res.error };
  }
  return {
    ok: true,
    uid: res.user.uid,
    email: res.user.email,
    displayName: res.user.displayName,
    idToken: res.user.idToken,
  };
}

/**
 * Resolves the safe browser origin & WebAuthn RP ID (hostname) from the request,
 * strictly validated against configured/expected application origins (never trusting arbitrary Origin headers).
 */
export function resolveWebAuthnOriginAndRpId(request: NextRequest): {
  origin: string;
  rpId: string;
} {
  const allowedOrigins = getAllowedAppOrigins(request);
  const originHeader = (request.headers.get("origin") || "").trim();

  if (originHeader) {
    try {
      const parsed = new URL(originHeader);
      const canonical = `${parsed.protocol}//${parsed.host}`;
      if (
        allowedOrigins.has(canonical) &&
        (parsed.protocol === "https:" || parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
      ) {
        return {
          origin: canonical,
          rpId: parsed.hostname,
        };
      }
    } catch {
      // Fall through to canonical request origin
    }
  }

  return {
    origin: request.nextUrl.origin,
    rpId: request.nextUrl.hostname,
  };
}

/**
 * Reads the authenticated user's stored Passkeys directly from Firestore
 * (preferring Admin SDK, falling back to authenticated REST) so the server verifies
 * WebAuthn signatures against authoritative public keys.
 */
export async function fetchStoredUserPasskeys(params: {
  collectionName: "admin" | "employees" | "passengers";
  uid: string;
  idToken: string;
}): Promise<TwoFactorPasskey[]> {
  const allowedCollections = new Set(["admin", "employees", "passengers"]);
  if (!allowedCollections.has(params.collectionName)) return [];

  const adminDb = getFirebaseAdminDb();
  if (adminDb) {
    try {
      const snap = await adminDb.collection(params.collectionName).doc(params.uid).get();
      if (snap.exists) {
        const raw = snap.data()?.twoFactor?.passkeys;
        if (Array.isArray(raw)) {
          return raw.filter(
            (pk: any): pk is TwoFactorPasskey =>
              Boolean(pk && typeof pk.id === "string" && typeof pk.publicKeySpki === "string")
          );
        }
      }
      return [];
    } catch {
      return [];
    }
  }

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
  const envFrom = process.env.EMAIL_FROM?.trim();

  if (resendKey && resendKey.length >= 10) {
    return {
      provider: "resend",
      apiKey: resendKey,
      fromEmail: envFrom || "YO TE LLEVO <onboarding@resend.dev>",
    };
  }
  if (brevoKey && brevoKey.length >= 10) {
    return {
      provider: "brevo",
      apiKey: brevoKey,
      fromEmail: envFrom || "YO TE LLEVO <soporte@yotellevo.cc>",
    };
  }
  return {
    provider: null,
    apiKey: null,
    fromEmail: envFrom || "YO TE LLEVO <soporte@yotellevo.cc>",
  };
}

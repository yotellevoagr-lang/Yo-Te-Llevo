import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import {
  base64UrlDecode,
  base64UrlEncode,
  validateSpkiPublicKey,
  verifyAuthenticatorDataForRp,
  verifyWebAuthnAssertionSignature,
  verifyWebAuthnClientData,
} from "@/lib/two-factor-utils";
import {
  fetchStoredUserPasskeys,
  resolveWebAuthnOriginAndRpId,
  verifyFirebaseUserBearer,
} from "@/lib/security-auth-server";
import type { TwoFactorPasskey } from "@/lib/types";

export const runtime = "nodejs";

interface WebAuthnChallengeRecord {
  challenge: string;
  uid: string;
  origin: string;
  rpId: string;
  purpose: "register" | "auth";
  expiresAt: number;
}

const CHALLENGE_TTL_MS = 3 * 60 * 1000; // 3 minutes

const globalForWebAuthn = globalThis as unknown as {
  __ytlWebAuthnChallenges?: Map<string, WebAuthnChallengeRecord>;
};

function getChallengeStore(): Map<string, WebAuthnChallengeRecord> {
  if (!globalForWebAuthn.__ytlWebAuthnChallenges) {
    globalForWebAuthn.__ytlWebAuthnChallenges = new Map();
  }
  return globalForWebAuthn.__ytlWebAuthnChallenges;
}

function storeChallenge(record: WebAuthnChallengeRecord): void {
  const store = getChallengeStore();
  const now = Date.now();
  // Clean up expired entries opportunistically
  for (const [key, val] of store.entries()) {
    if (val.expiresAt < now) store.delete(key);
  }
  store.set(`${record.uid}:${record.purpose}`, record);
}

function consumeChallenge(
  uid: string,
  purpose: "register" | "auth"
): WebAuthnChallengeRecord | null {
  const store = getChallengeStore();
  const key = `${uid}:${purpose}`;
  const rec = store.get(key) || null;
  store.delete(key); // Single-use anti-replay
  if (!rec || rec.expiresAt < Date.now()) return null;
  return rec;
}

export async function POST(request: NextRequest) {
  const user = await verifyFirebaseUserBearer(request);
  if (!user.ok) {
    return NextResponse.json({ ok: false, error: user.reason }, { status: 401 });
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }

  const action = String(body?.action || "");
  const { origin, rpId } = resolveWebAuthnOriginAndRpId(request);

  // 1. Begin Passkey registration
  if (action === "register_options") {
    const existingIds: string[] = Array.isArray(body?.existingCredentialIds)
      ? body.existingCredentialIds.filter((s: unknown): s is string => typeof s === "string")
      : [];

    const challenge = base64UrlEncode(crypto.randomBytes(32));
    storeChallenge({
      challenge,
      uid: user.uid,
      origin,
      rpId,
      purpose: "register",
      expiresAt: Date.now() + CHALLENGE_TTL_MS,
    });

    return NextResponse.json({
      ok: true,
      options: {
        challenge,
        rp: {
          name: "YO TE LLEVO",
          id: rpId,
        },
        user: {
          id: base64UrlEncode(Buffer.from(user.uid, "utf8")),
          name: user.email || user.uid,
          displayName: user.displayName || user.email || "Usuario YO TE LLEVO",
        },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 }, // ES256
          { type: "public-key", alg: -257 }, // RS256
        ],
        timeout: 60000,
        attestation: "none",
        authenticatorSelection: {
          residentKey: "preferred",
          userVerification: "preferred",
        },
        excludeCredentials: existingIds.map((id) => ({
          id,
          type: "public-key",
        })),
      },
    });
  }

  // 2. Verify Passkey registration and return verified public key record
  if (action === "register_verify") {
    const expected = consumeChallenge(user.uid, "register");
    if (!expected) {
      return NextResponse.json(
        { ok: false, error: "El registro de llave expiró. Intentá de nuevo." },
        { status: 400 }
      );
    }

    const credentialId = String(body?.id || "").trim();
    const clientDataJSON = String(body?.clientDataJSON || "").trim();
    const authenticatorData = String(body?.authenticatorData || "").trim();
    const publicKeySpki = String(body?.publicKeySpki || "").trim();
    const algorithm = Number(body?.algorithm);
    const rawLabel = String(body?.label || "").trim().slice(0, 60);
    const transports = Array.isArray(body?.transports)
      ? body.transports
          .filter((t: unknown): t is string => typeof t === "string")
          .slice(0, 6)
      : undefined;

    if (!credentialId || !clientDataJSON || !authenticatorData || !publicKeySpki) {
      return NextResponse.json(
        { ok: false, error: "Faltan datos de la llave de seguridad del navegador." },
        { status: 400 }
      );
    }

    const clientCheck = verifyWebAuthnClientData({
      clientDataJSONBase64Url: clientDataJSON,
      expectedType: "webauthn.create",
      expectedChallenge: expected.challenge,
      expectedOrigin: expected.origin,
    });
    if (!clientCheck.ok) {
      return NextResponse.json({ ok: false, error: clientCheck.error }, { status: 400 });
    }

    const authDataCheck = verifyAuthenticatorDataForRp(
      base64UrlDecode(authenticatorData),
      expected.rpId
    );
    if (!authDataCheck.ok) {
      return NextResponse.json({ ok: false, error: authDataCheck.error }, { status: 400 });
    }

    if (!validateSpkiPublicKey(publicKeySpki, algorithm)) {
      return NextResponse.json(
        {
          ok: false,
          error: "La clave pública del dispositivo no es compatible (se requiere ES256 o RS256).",
        },
        { status: 400 }
      );
    }

    const passkey: TwoFactorPasskey = {
      id: credentialId,
      publicKeySpki,
      algorithm,
      label: rawLabel || "Dispositivo biométrico / Llave",
      createdAt: new Date().toISOString(),
      transports,
    };

    return NextResponse.json({ ok: true, passkey });
  }

  // 3. Begin Passkey authentication challenge (at login)
  if (action === "auth_options") {
    const collectionName = String(body?.collectionName || "") as
      | "admin"
      | "employees"
      | "passengers";
    const storedPasskeys = await fetchStoredUserPasskeys({
      collectionName,
      uid: user.uid,
      idToken: user.idToken,
    });

    if (storedPasskeys.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Esta cuenta no tiene Passkeys registradas." },
        { status: 404 }
      );
    }

    const challenge = base64UrlEncode(crypto.randomBytes(32));
    storeChallenge({
      challenge,
      uid: user.uid,
      origin,
      rpId,
      purpose: "auth",
      expiresAt: Date.now() + CHALLENGE_TTL_MS,
    });

    return NextResponse.json({
      ok: true,
      options: {
        challenge,
        rpId,
        timeout: 60000,
        userVerification: "preferred",
        allowCredentials: storedPasskeys.map((pk) => ({
          id: pk.id,
          type: "public-key",
          ...(pk.transports && pk.transports.length > 0 ? { transports: pk.transports } : {}),
        })),
      },
    });
  }

  // 4. Verify Passkey assertion cryptographically against Firestore-stored public key
  if (action === "auth_verify") {
    const expected = consumeChallenge(user.uid, "auth");
    if (!expected) {
      return NextResponse.json(
        { ok: false, error: "La verificación biométrica expiró. Intentá nuevamente." },
        { status: 400 }
      );
    }

    const collectionName = String(body?.collectionName || "") as
      | "admin"
      | "employees"
      | "passengers";
    const credentialId = String(body?.id || "").trim();
    const clientDataJSON = String(body?.clientDataJSON || "").trim();
    const authenticatorData = String(body?.authenticatorData || "").trim();
    const signature = String(body?.signature || "").trim();

    if (!credentialId || !clientDataJSON || !authenticatorData || !signature) {
      return NextResponse.json(
        { ok: false, error: "Respuesta de llave incompleta." },
        { status: 400 }
      );
    }

    // Always read authoritative stored public keys from Firestore on the server
    const storedPasskeys = await fetchStoredUserPasskeys({
      collectionName,
      uid: user.uid,
      idToken: user.idToken,
    });
    const matched = storedPasskeys.find((pk) => pk.id === credentialId);
    if (!matched) {
      return NextResponse.json(
        { ok: false, error: "Esta llave no está registrada para tu cuenta." },
        { status: 403 }
      );
    }

    const sigCheck = verifyWebAuthnAssertionSignature({
      publicKeySpkiBase64Url: matched.publicKeySpki,
      algorithm: matched.algorithm,
      authenticatorDataBase64Url: authenticatorData,
      clientDataJSONBase64Url: clientDataJSON,
      signatureBase64Url: signature,
      expectedChallenge: expected.challenge,
      expectedOrigin: expected.origin,
      expectedRpId: expected.rpId,
    });

    if (!sigCheck.ok) {
      return NextResponse.json({ valid: false, ok: false, error: sigCheck.error }, { status: 401 });
    }

    return NextResponse.json({
      ok: true,
      valid: true,
      method: "passkey",
      credentialId: matched.id,
      label: matched.label,
    });
  }

  return NextResponse.json({ ok: false, error: "Acción WebAuthn no soportada." }, { status: 400 });
}

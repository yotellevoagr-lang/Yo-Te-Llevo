import crypto from "node:crypto";
export {
  isTotpActive,
  getActiveTwoFactorMethods,
  hasActiveTwoFactor,
  getDefaultTwoFactorMethod,
  normalizeTwoFactorConfigForSave,
  shouldRequireTwoFactorAtLogin,
} from "./two-factor-shared";

export function base64UrlEncode(input: Buffer | Uint8Array): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function base64UrlDecode(input: string): Buffer {
  const clean = String(input || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = clean.length % 4 === 0 ? "" : "=".repeat(4 - (clean.length % 4));
  return Buffer.from(clean + pad, "base64");
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(String(a), "utf8");
  const bufB = Buffer.from(String(b), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface ParsedAuthenticatorData {
  rpIdHash: Buffer;
  flags: number;
  userPresent: boolean;
  userVerified: boolean;
  signCount: number;
}

/**
 * Parses the binary WebAuthn authenticatorData structure (min 37 bytes).
 */
export function parseAuthenticatorData(authData: Buffer): ParsedAuthenticatorData | null {
  if (!Buffer.isBuffer(authData) || authData.length < 37) {
    return null;
  }
  const rpIdHash = authData.subarray(0, 32);
  const flags = authData[32];
  const signCount = authData.readUInt32BE(33);
  return {
    rpIdHash,
    flags,
    userPresent: (flags & 0x01) !== 0,
    userVerified: (flags & 0x04) !== 0,
    signCount,
  };
}

/**
 * Verifies WebAuthn clientDataJSON fields (type, challenge, origin).
 */
export function verifyWebAuthnClientData(params: {
  clientDataJSONBase64Url: string;
  expectedType: "webauthn.create" | "webauthn.get";
  expectedChallenge: string;
  expectedOrigin: string;
}): { ok: true; clientDataHash: Buffer } | { ok: false; error: string } {
  try {
    const rawBuf = base64UrlDecode(params.clientDataJSONBase64Url);
    const parsed = JSON.parse(rawBuf.toString("utf8"));

    if (parsed?.type !== params.expectedType) {
      return { ok: false, error: "Tipo de respuesta WebAuthn inválido." };
    }
    if (
      typeof parsed?.challenge !== "string" ||
      !timingSafeEqualStr(parsed.challenge, params.expectedChallenge)
    ) {
      return { ok: false, error: "El desafío criptográfico no coincide o expiró." };
    }
    if (
      typeof parsed?.origin !== "string" ||
      parsed.origin.replace(/\/+$/, "") !== params.expectedOrigin.replace(/\/+$/, "")
    ) {
      return { ok: false, error: "El origen de la credencial no coincide con este sitio." };
    }

    const clientDataHash = crypto.createHash("sha256").update(rawBuf).digest();
    return { ok: true, clientDataHash };
  } catch {
    return { ok: false, error: "clientDataJSON malformado." };
  }
}

/**
 * Verifies rpIdHash and User-Present bit in authenticatorData.
 */
export function verifyAuthenticatorDataForRp(
  authDataBuf: Buffer,
  expectedRpId: string
): { ok: true; parsed: ParsedAuthenticatorData } | { ok: false; error: string } {
  const parsed = parseAuthenticatorData(authDataBuf);
  if (!parsed) {
    return { ok: false, error: "Datos del autenticador incompletos." };
  }
  const expectedRpHash = crypto.createHash("sha256").update(expectedRpId, "utf8").digest();
  if (!crypto.timingSafeEqual(parsed.rpIdHash, expectedRpHash)) {
    return { ok: false, error: "El dominio (RP ID) del autenticador no coincide." };
  }
  if (!parsed.userPresent) {
    return { ok: false, error: "No se confirmó presencia del usuario en el dispositivo." };
  }
  return { ok: true, parsed };
}

/**
 * Verifies a WebAuthn assertion signature (ES256 or RS256) against a stored SPKI public key.
 */
export function verifyWebAuthnAssertionSignature(params: {
  publicKeySpkiBase64Url: string;
  algorithm: number;
  authenticatorDataBase64Url: string;
  clientDataJSONBase64Url: string;
  signatureBase64Url: string;
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRpId: string;
}): { ok: true; signCount: number } | { ok: false; error: string } {
  const clientRes = verifyWebAuthnClientData({
    clientDataJSONBase64Url: params.clientDataJSONBase64Url,
    expectedType: "webauthn.get",
    expectedChallenge: params.expectedChallenge,
    expectedOrigin: params.expectedOrigin,
  });
  if (!clientRes.ok) return clientRes;

  const authDataBuf = base64UrlDecode(params.authenticatorDataBase64Url);
  const authRes = verifyAuthenticatorDataForRp(authDataBuf, params.expectedRpId);
  if (!authRes.ok) return authRes;

  if (params.algorithm !== -7 && params.algorithm !== -257) {
    return { ok: false, error: "Algoritmo de llave no soportado." };
  }

  try {
    const spkiBuf = base64UrlDecode(params.publicKeySpkiBase64Url);
    const publicKey = crypto.createPublicKey({
      key: spkiBuf,
      format: "der",
      type: "spki",
    });

    const signedData = Buffer.concat([authDataBuf, clientRes.clientDataHash]);
    const signatureBuf = base64UrlDecode(params.signatureBase64Url);

    const isValid = crypto.verify("sha256", signedData, publicKey, signatureBuf);
    if (!isValid) {
      return { ok: false, error: "La firma criptográfica de la llave de seguridad es inválida." };
    }

    return { ok: true, signCount: authRes.parsed.signCount };
  } catch {
    return { ok: false, error: "No se pudo validar la clave pública de la Passkey." };
  }
}

/**
 * Validates that a base64url-encoded SPKI buffer is a valid EC (P-256) or RSA public key.
 */
export function validateSpkiPublicKey(
  publicKeySpkiBase64Url: string,
  algorithm: number
): boolean {
  if (algorithm !== -7 && algorithm !== -257) return false;
  try {
    const spkiBuf = base64UrlDecode(publicKeySpkiBase64Url);
    if (spkiBuf.length < 32 || spkiBuf.length > 2048) return false;
    const keyObj = crypto.createPublicKey({
      key: spkiBuf,
      format: "der",
      type: "spki",
    });
    if (algorithm === -7 && keyObj.asymmetricKeyType !== "ec") return false;
    if (algorithm === -257 && keyObj.asymmetricKeyType !== "rsa") return false;
    return true;
  } catch {
    return false;
  }
}

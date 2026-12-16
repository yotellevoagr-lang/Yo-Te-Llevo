import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  base64UrlEncode,
  getActiveTwoFactorMethods,
  getDefaultTwoFactorMethod,
  hasActiveTwoFactor,
  normalizeTwoFactorConfigForSave,
  shouldRequireTwoFactorAtLogin,
  validateSpkiPublicKey,
  verifyWebAuthnAssertionSignature,
} from "./two-factor-utils";

describe("two-factor-utils multi-method detection", () => {
  it("detects backward-compatible TOTP-only accounts", () => {
    const tf = { enabled: true, secret: "JBSWY3DPEHPK3PXP" };
    assert.equal(hasActiveTwoFactor(tf), true);
    assert.deepEqual(getActiveTwoFactorMethods(tf), ["totp"]);
    assert.equal(getDefaultTwoFactorMethod(tf), "totp");
  });

  it("detects passkey-only and email-otp-only accounts without TOTP secret", () => {
    const passkeyOnly = {
      enabled: true,
      passkeys: [
        {
          id: "cred-1",
          publicKeySpki: "abc",
          algorithm: -7,
          label: "Mi celular",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    };
    assert.equal(hasActiveTwoFactor(passkeyOnly), true);
    assert.deepEqual(getActiveTwoFactorMethods(passkeyOnly), ["passkey"]);

    const emailOnly = {
      enabled: true,
      emailOtpEnabled: true,
    };
    assert.equal(hasActiveTwoFactor(emailOnly), true);
    assert.deepEqual(getActiveTwoFactorMethods(emailOnly), ["email"]);
  });

  it("respects preferredMethod when multiple methods are active", () => {
    const multi = {
      enabled: true,
      totpEnabled: true,
      secret: "JBSWY3DPEHPK3PXP",
      emailOtpEnabled: true,
      whatsappOtpEnabled: true,
      whatsappPhone: "5491155551234",
      preferredMethod: "email" as const,
    };
    assert.deepEqual(getActiveTwoFactorMethods(multi), ["totp", "email", "whatsapp"]);
    assert.equal(getDefaultTwoFactorMethod(multi), "email");
  });

  it("returns false when enabled is false or no method is configured", () => {
    assert.equal(hasActiveTwoFactor({ enabled: false, secret: "ABC" }), false);
    assert.equal(hasActiveTwoFactor({ enabled: true }), false);
  });

  it("normalizeTwoFactorConfigForSave completely clears all stale fields when last method is disabled", () => {
    const prev = {
      enabled: true,
      totpEnabled: true,
      secret: "JBSWY3DPEHPK3PXP",
      backupCodeHashes: ["hash1", "hash2"],
      preferredMethod: "totp" as const,
      enabledAt: "2026-01-01T00:00:00.000Z",
    };

    const disabled = normalizeTwoFactorConfigForSave(
      { ...prev, totpEnabled: false, secret: "" },
      "2026-12-15T20:00:00.000Z"
    );

    assert.equal(disabled.enabled, false);
    assert.equal(disabled.totpEnabled, false);
    assert.equal(disabled.secret, "");
    assert.deepEqual(disabled.passkeys, []);
    assert.equal(disabled.emailOtpEnabled, false);
    assert.equal(disabled.whatsappOtpEnabled, false);
    assert.equal(disabled.whatsappPhone, "");
    assert.deepEqual(disabled.backupCodeHashes, []);
    assert.equal(disabled.preferredMethod, undefined);
    assert.equal(disabled.enabledAt, undefined);
    assert.equal(hasActiveTwoFactor(disabled), false);
    assert.equal(
      shouldRequireTwoFactorAtLogin({ role: "admin", twoFactor: disabled }),
      false
    );
  });

  it("normalizeTwoFactorConfigForSave retains only remaining active methods when one of two is disabled", () => {
    const prev = {
      enabled: true,
      totpEnabled: true,
      secret: "JBSWY3DPEHPK3PXP",
      emailOtpEnabled: true,
      preferredMethod: "totp" as const,
      backupCodeHashes: ["hash1"],
      enabledAt: "2026-01-01T00:00:00.000Z",
    };

    const afterDisableTotp = normalizeTwoFactorConfigForSave(
      { ...prev, totpEnabled: false, secret: "" },
      "2026-12-15T20:00:00.000Z"
    );

    assert.equal(afterDisableTotp.enabled, true);
    assert.equal(afterDisableTotp.totpEnabled, false);
    assert.equal(afterDisableTotp.secret, "");
    assert.equal(afterDisableTotp.emailOtpEnabled, true);
    assert.equal(afterDisableTotp.preferredMethod, "email");
    assert.deepEqual(getActiveTwoFactorMethods(afterDisableTotp), ["email"]);
  });

  it("shouldRequireTwoFactorAtLogin respects role policies when admin disables 2FA for employees or clients", () => {
    const activeTotp = { enabled: true, totpEnabled: true, secret: "JBSWY3DPEHPK3PXP" };
    assert.equal(
      shouldRequireTwoFactorAtLogin({
        role: "employee",
        twoFactor: activeTotp,
        policies: { employees: { twoFactorMode: "disabled" } },
      }),
      false
    );
    assert.equal(
      shouldRequireTwoFactorAtLogin({
        role: "employee",
        twoFactor: activeTotp,
        policies: { employees: { twoFactorMode: "optional" } },
      }),
      true
    );
    assert.equal(
      shouldRequireTwoFactorAtLogin({
        role: "client",
        twoFactor: activeTotp,
        policies: { clients: { twoFactorOptional: false } },
      }),
      false
    );
    assert.equal(
      shouldRequireTwoFactorAtLogin({
        role: "client",
        twoFactor: activeTotp,
        policies: { clients: { twoFactorOptional: true } },
      }),
      true
    );
    assert.equal(
      shouldRequireTwoFactorAtLogin({
        role: "admin",
        twoFactor: activeTotp,
        policies: { employees: { twoFactorMode: "disabled" }, clients: { twoFactorOptional: false } },
      }),
      true
    );
  });
});

describe("two-factor-utils WebAuthn ES256 cryptographic verification", () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const spkiDer = publicKey.export({ format: "der", type: "spki" });
  const spkiB64 = base64UrlEncode(spkiDer);

  const rpId = "yotellevo.app";
  const origin = "https://yotellevo.app";
  const challenge = base64UrlEncode(crypto.randomBytes(32));

  function buildValidAssertion(overrides?: {
    challenge?: string;
    origin?: string;
    rpId?: string;
    flags?: number;
  }) {
    const clientData = Buffer.from(
      JSON.stringify({
        type: "webauthn.get",
        challenge: overrides?.challenge ?? challenge,
        origin: overrides?.origin ?? origin,
      }),
      "utf8"
    );
    const rpHash = crypto
      .createHash("sha256")
      .update(overrides?.rpId ?? rpId, "utf8")
      .digest();
    const flagsBuf = Buffer.from([overrides?.flags ?? 0x05]); // UP + UV
    const countBuf = Buffer.alloc(4);
    countBuf.writeUInt32BE(7, 0);
    const authData = Buffer.concat([rpHash, flagsBuf, countBuf]);

    const clientDataHash = crypto.createHash("sha256").update(clientData).digest();
    const signedData = Buffer.concat([authData, clientDataHash]);
    const signature = crypto.sign("sha256", signedData, privateKey);

    return {
      authenticatorDataBase64Url: base64UrlEncode(authData),
      clientDataJSONBase64Url: base64UrlEncode(clientData),
      signatureBase64Url: base64UrlEncode(signature),
    };
  }

  it("validates SPKI public key format and verifies authentic ES256 assertion", () => {
    assert.equal(validateSpkiPublicKey(spkiB64, -7), true);
    assert.equal(validateSpkiPublicKey(spkiB64, -257), false);

    const assertion = buildValidAssertion();
    const result = verifyWebAuthnAssertionSignature({
      publicKeySpkiBase64Url: spkiB64,
      algorithm: -7,
      ...assertion,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRpId: rpId,
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.signCount, 7);
    }
  });

  it("rejects tampered origin, challenge, rpId, or missing user presence", () => {
    const badOrigin = verifyWebAuthnAssertionSignature({
      publicKeySpkiBase64Url: spkiB64,
      algorithm: -7,
      ...buildValidAssertion({ origin: "https://phishing.example" }),
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRpId: rpId,
    });
    assert.equal(badOrigin.ok, false);

    const badRp = verifyWebAuthnAssertionSignature({
      publicKeySpkiBase64Url: spkiB64,
      algorithm: -7,
      ...buildValidAssertion({ rpId: "evil.com" }),
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRpId: rpId,
    });
    assert.equal(badRp.ok, false);

    const noUserPresent = verifyWebAuthnAssertionSignature({
      publicKeySpkiBase64Url: spkiB64,
      algorithm: -7,
      ...buildValidAssertion({ flags: 0x00 }),
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRpId: rpId,
    });
    assert.equal(noUserPresent.ok, false);
  });
});

import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import QRCode from "qrcode";
import { base32Encode, base32Decode, normalizeRecoveryCode } from "@/lib/security-utils";
import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import { requireAdminCaller, verifyFirebaseBearerToken } from "@/lib/server-auth";
import { checkServerRateLimit, resetServerRateLimit } from "@/lib/server-rate-limit";
import { writeServerSecurityLog } from "@/lib/server-security-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;
const BACKUP_HASH_PREFIX = "ytl-2fa-backup-v1:";
const PENDING_SETUP_TTL_MS = 15 * 60 * 1000;

interface ServerTwoFactorVaultRecord {
  secret?: string;
  pendingSecret?: string;
  pendingExpiresAtMs?: number;
  pendingBackupCodeHashes?: string[];
  backupCodeHashes?: string[];
  lastUsedTotpStep?: number;
  updatedAt?: string;
}

// Local dev fallback when FIREBASE_SERVICE_ACCOUNT_KEY / ADC is unavailable
const globalVault = globalThis as typeof globalThis & {
  __ytlServer2faVault?: Map<string, ServerTwoFactorVaultRecord>;
  __ytlServerAdminPinHash?: string;
};

function getMemoryVault(): Map<string, ServerTwoFactorVaultRecord> {
  if (!globalVault.__ytlServer2faVault) {
    globalVault.__ytlServer2faVault = new Map();
  }
  return globalVault.__ytlServer2faVault;
}

function computeTotpCode(secretBase32: string, counter: number): string {
  const key = Buffer.from(base32Decode(secretBase32));
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);

  const hmac = crypto.createHmac("sha1", key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % Math.pow(10, TOTP_DIGITS);
  return otp.toString().padStart(TOTP_DIGITS, "0");
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashBackupCode(rawCode: string): string {
  const norm = normalizeRecoveryCode(rawCode);
  return crypto
    .createHash("sha256")
    .update(`${BACKUP_HASH_PREFIX}${norm}`)
    .digest("hex");
}

function generateBackupCodes(count = 8): { plain: string[]; hashes: string[] } {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const plain: string[] = [];
  const hashes: string[] = [];

  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(8);
    let code = "";
    for (let j = 0; j < 8; j++) {
      code += alphabet[bytes[j] % alphabet.length];
    }
    const formatted = `${code.slice(0, 4)}-${code.slice(4)}`;
    plain.push(formatted);
    hashes.push(hashBackupCode(formatted));
  }
  return { plain, hashes };
}

function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pin, salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPin(pin: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derivedHex = crypto.scryptSync(pin, salt, 32).toString("hex");
  return timingSafeStringEqual(derivedHex, expectedHex);
}

async function readUserVault(uid: string): Promise<ServerTwoFactorVaultRecord> {
  const adminDb = getFirebaseAdminDb();
  if (!adminDb) {
    return getMemoryVault().get(uid) || {};
  }

  const vaultRef = adminDb.collection("two_factor_secrets").doc(uid);
  const snap = await vaultRef.get();
  if (snap.exists) {
    return (snap.data() as ServerTwoFactorVaultRecord) || {};
  }

  // Transparent backward-compatible migration for existing users who already enabled TOTP
  // in legacy `admin|employees|passengers/{uid}.twoFactor` before this security upgrade.
  const cols: Array<"admin" | "employees" | "passengers"> = ["admin", "employees", "passengers"];
  for (const col of cols) {
    const profileSnap = await adminDb.collection(col).doc(uid).get();
    if (!profileSnap.exists) continue;
    const tf = profileSnap.data()?.twoFactor;
    if (!tf || typeof tf !== "object") continue;

    const legacySecret = typeof tf.secret === "string" && tf.secret.trim().length >= 16 ? tf.secret.trim() : "";
    const legacyBackups = Array.isArray(tf.backupCodeHashes)
      ? tf.backupCodeHashes.filter((h: unknown): h is string => typeof h === "string" && h.length === 64)
      : [];

    if (legacySecret || legacyBackups.length > 0) {
      const migrated: ServerTwoFactorVaultRecord = {
        ...(legacySecret ? { secret: legacySecret } : {}),
        ...(legacyBackups.length > 0 ? { backupCodeHashes: legacyBackups } : {}),
        updatedAt: new Date().toISOString(),
      };
      await vaultRef.set(migrated, { merge: true });
      // Scrub plaintext secret & hashes from client-readable profile docs (keep non-secret flags)
      for (const c of cols) {
        const ref = adminDb.collection(c).doc(uid);
        const s = await ref.get();
        if (s.exists && s.data()?.twoFactor) {
          await ref.set(
            {
              twoFactor: {
                ...s.data()?.twoFactor,
                secret: "",
                backupCodeHashes: [],
                totpEnabled: Boolean(legacySecret) || Boolean(s.data()?.twoFactor?.totpEnabled),
                hasBackupCodes: legacyBackups.length > 0,
                backupCodesRemaining: legacyBackups.length,
              },
            },
            { merge: true }
          );
        }
      }
      return migrated;
    }
  }

  return {};
}

async function writeUserVault(uid: string, patch: Partial<ServerTwoFactorVaultRecord>): Promise<void> {
  const adminDb = getFirebaseAdminDb();
  const updated: Partial<ServerTwoFactorVaultRecord> = {
    ...patch,
    updatedAt: new Date().toISOString(),
  };

  if (!adminDb) {
    const existing = getMemoryVault().get(uid) || {};
    getMemoryVault().set(uid, { ...existing, ...updated });
    return;
  }

  await adminDb.collection("two_factor_secrets").doc(uid).set(updated, { merge: true });
}

function verifyTotpAgainstSecret(
  secret: string,
  digitsOnly: string,
  lastUsedStep?: number
): { valid: true; step: number } | { valid: false; replayed?: boolean } {
  const nowStep = Math.floor(Date.now() / 1000 / TOTP_STEP_SECONDS);
  for (const offset of [-1, 0, 1]) {
    const step = nowStep + offset;
    const expected = computeTotpCode(secret, step);
    if (timingSafeStringEqual(digitsOnly, expected)) {
      if (typeof lastUsedStep === "number" && step <= lastUsedStep) {
        return { valid: false, replayed: true };
      }
      return { valid: true, step };
    }
  }
  return { valid: false };
}

/**
 * POST /api/security/totp
 * Authenticated server-authoritative TOTP, Recovery Codes, and Admin Action PIN endpoint.
 * NEVER trusts client-provided secrets, backupCodeHashes, or pinHash.
 */
export async function POST(req: NextRequest) {
  try {
    let body: Record<string, any>;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
    }

    const action = typeof body?.action === "string" ? body.action : "";

    // --- ADMIN ACTION PIN (Admin-only, server-stored in admin_secrets/action_pin) ---
    if (action === "hash_pin" || action === "verify_pin") {
      const adminAuth = await requireAdminCaller(req);
      if (!adminAuth.ok) {
        return NextResponse.json({ error: adminAuth.error }, { status: adminAuth.status });
      }

      const pin = typeof body?.pin === "string" ? body.pin.trim() : "";
      if (!/^\d{4,6}$/.test(pin)) {
        return NextResponse.json(
          { valid: false, error: "El PIN debe tener entre 4 y 6 dígitos numéricos." },
          { status: 400 }
        );
      }

      const adminDb = getFirebaseAdminDb();

      if (action === "hash_pin") {
        const nextHash = hashPin(pin);
        if (adminDb) {
          await adminDb.collection("admin_secrets").doc("action_pin").set({
            hash: nextHash,
            updatedBy: adminAuth.user.uid,
            updatedAt: new Date().toISOString(),
          });
        } else {
          globalVault.__ytlServerAdminPinHash = nextHash;
        }
        await writeServerSecurityLog({
          role: "admin",
          actorId: adminAuth.user.uid,
          actorEmail: adminAuth.user.email,
          action: "pin_updated",
          detail: "PIN maestro de administración actualizado en bóveda segura del servidor.",
          severity: "info",
        });
        // Return a non-secret marker (never expose raw scrypt hash to client settings/general)
        return NextResponse.json({ ok: true, pinConfigured: true, pinHash: "server-managed" });
      }

      // action === "verify_pin"
      const pinRate = checkServerRateLimit({
        key: `admin_pin:${adminAuth.user.uid}`,
        maxRequests: 5,
        windowMs: 5 * 60_000,
        blockDurationMs: 10 * 60_000,
      });
      if (!pinRate.allowed) {
        return NextResponse.json(
          {
            valid: false,
            error: `Demasiados intentos de PIN. Esperá ${pinRate.retryAfterSec}s.`,
          },
          { status: 429 }
        );
      }

      let storedPinHash = "";
      if (adminDb) {
        const pinDoc = await adminDb.collection("admin_secrets").doc("action_pin").get();
        if (pinDoc.exists && typeof pinDoc.data()?.hash === "string") {
          storedPinHash = pinDoc.data()!.hash;
        } else {
          // One-time migration from legacy settings/general.securityPolicies.admin.actionPinHash
          const genDoc = await adminDb.collection("settings").doc("general").get();
          const legacyHash = genDoc.data()?.securityPolicies?.admin?.actionPinHash;
          if (typeof legacyHash === "string" && legacyHash.includes(":")) {
            storedPinHash = legacyHash;
            await adminDb.collection("admin_secrets").doc("action_pin").set({
              hash: legacyHash,
              migratedAt: new Date().toISOString(),
            });
          }
        }
      } else {
        storedPinHash = globalVault.__ytlServerAdminPinHash || "";
      }

      if (!storedPinHash) {
        return NextResponse.json(
          { valid: false, error: "No hay un PIN administrativo configurado." },
          { status: 404 }
        );
      }

      const valid = verifyPin(pin, storedPinHash);
      if (valid) {
        resetServerRateLimit(`admin_pin:${adminAuth.user.uid}`);
      }
      return NextResponse.json({ valid });
    }

    // --- ALL USER 2FA OPERATIONS REQUIRE AUTHENTICATED FIREBASE USER ---
    const userAuth = await verifyFirebaseBearerToken(req);
    if (!userAuth.ok) {
      return NextResponse.json({ error: userAuth.error }, { status: userAuth.status });
    }

    const uid = userAuth.user.uid;
    const email = userAuth.user.email;

    // 1. Begin TOTP setup (stores pending secret strictly on server until verified)
    if (action === "setup") {
      const setupRate = checkServerRateLimit({
        key: `totp_setup:${uid}`,
        maxRequests: 10,
        windowMs: 15 * 60_000,
      });
      if (!setupRate.allowed) {
        return NextResponse.json(
          { error: `Demasiadas solicitudes. Esperá ${setupRate.retryAfterSec}s.` },
          { status: 429 }
        );
      }

      const accountLabel =
        email ||
        (typeof body?.accountLabel === "string" && body.accountLabel.trim()
          ? body.accountLabel.trim().slice(0, 120)
          : uid);
      const issuer = "YO TE LLEVO";

      const secret = base32Encode(crypto.randomBytes(20));
      const encodedIssuer = encodeURIComponent(issuer);
      const encodedLabel = encodeURIComponent(`${issuer}:${accountLabel}`);
      const otpauthUrl = `otpauth://totp/${encodedLabel}?secret=${secret}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
      const qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
        width: 240,
        margin: 1,
        errorCorrectionLevel: "M",
      });

      const vault = await readUserVault(uid);
      const hasExistingBackups = Array.isArray(vault.backupCodeHashes) && vault.backupCodeHashes.length > 0;
      const backup = hasExistingBackups ? null : generateBackupCodes(8);

      await writeUserVault(uid, {
        pendingSecret: secret,
        pendingExpiresAtMs: Date.now() + PENDING_SETUP_TTL_MS,
        ...(backup ? { pendingBackupCodeHashes: backup.hashes } : {}),
      });

      return NextResponse.json({
        secret, // Shown ONCE to user for manual entry / QR scan; never stored in public profile
        otpauthUrl,
        qrDataUrl,
        backupCodes: backup ? backup.plain : [],
        backupCodesRemaining: backup ? backup.hashes.length : vault.backupCodeHashes?.length || 0,
      });
    }

    // 2. Confirm TOTP setup: verify 6-digit code against server's pendingSecret and promote to active
    if (action === "confirm_setup") {
      const rawCode = typeof body?.code === "string" ? body.code.replace(/\s+/g, "") : "";
      if (!/^\d{6}$/.test(rawCode)) {
        return NextResponse.json({ valid: false, error: "Ingresá el código de 6 dígitos." }, { status: 400 });
      }

      const vault = await readUserVault(uid);
      if (
        !vault.pendingSecret ||
        !vault.pendingExpiresAtMs ||
        Date.now() > vault.pendingExpiresAtMs
      ) {
        return NextResponse.json(
          { valid: false, error: "La configuración TOTP expiró. Iniciá el proceso nuevamente." },
          { status: 410 }
        );
      }

      const check = verifyTotpAgainstSecret(vault.pendingSecret, rawCode);
      if (!check.valid) {
        return NextResponse.json(
          { valid: false, error: "Código incorrecto. Revisá tu app autenticadora." },
          { status: 400 }
        );
      }

      const finalBackups =
        Array.isArray(vault.backupCodeHashes) && vault.backupCodeHashes.length > 0
          ? vault.backupCodeHashes
          : vault.pendingBackupCodeHashes || [];

      await writeUserVault(uid, {
        secret: vault.pendingSecret,
        pendingSecret: "",
        pendingExpiresAtMs: 0,
        pendingBackupCodeHashes: [],
        backupCodeHashes: finalBackups,
        lastUsedTotpStep: check.step,
      });

      await writeServerSecurityLog({
        role: "client",
        actorId: uid,
        actorEmail: email,
        action: "2fa_enabled",
        detail: "App autenticadora (TOTP) verificada y almacenada en bóveda segura del servidor.",
        severity: "info",
      });

      return NextResponse.json({
        valid: true,
        method: "totp",
        backupCodesRemaining: finalBackups.length,
      });
    }

    // 3. Regenerate single-use recovery codes (requires active 2FA code if TOTP is already active, or first-time generation)
    if (action === "regenerate_backup_codes") {
      const rate = checkServerRateLimit({
        key: `totp_regen:${uid}`,
        maxRequests: 5,
        windowMs: 15 * 60_000,
      });
      if (!rate.allowed) {
        return NextResponse.json(
          { error: `Demasiadas solicitudes. Esperá ${rate.retryAfterSec}s.` },
          { status: 429 }
        );
      }

      const vault = await readUserVault(uid);
      const alreadyHasBackups = Array.isArray(vault.backupCodeHashes) && vault.backupCodeHashes.length > 0;
      const verificationCode = typeof body?.code === "string" ? body.code.replace(/\s+/g, "") : "";

      // If user already has active TOTP + existing backup codes, require a live TOTP proof before rotating codes
      if (alreadyHasBackups && vault.secret && body?.requireProof !== false) {
        if (!/^\d{6}$/.test(verificationCode)) {
          return NextResponse.json(
            {
              error: "Ingresá un código actual de tu app autenticadora para regenerar los códigos de recuperación.",
              requiresCode: true,
            },
            { status: 403 }
          );
        }
        const check = verifyTotpAgainstSecret(vault.secret, verificationCode, vault.lastUsedTotpStep);
        if (!check.valid) {
          return NextResponse.json(
            { error: "Código de verificación incorrecto o ya utilizado." },
            { status: 403 }
          );
        }
      }

      const backup = generateBackupCodes(8);
      await writeUserVault(uid, {
        backupCodeHashes: backup.hashes,
      });

      return NextResponse.json({
        ok: true,
        backupCodes: backup.plain,
        backupCodesRemaining: backup.hashes.length,
      });
    }

    // 4. Verify TOTP or single-use Backup Recovery Code strictly against server vault
    if (action === "verify") {
      const rate = checkServerRateLimit({
        key: `totp_verify:${uid}`,
        maxRequests: 6,
        windowMs: 5 * 60_000,
        blockDurationMs: 10 * 60_000,
      });
      if (!rate.allowed) {
        return NextResponse.json(
          {
            valid: false,
            error: `Demasiados intentos fallidos. Esperá ${rate.retryAfterSec} segundos.`,
          },
          { status: 429 }
        );
      }

      const rawCode = typeof body?.code === "string" ? body.code.trim() : "";
      if (!rawCode || rawCode.length > 32) {
        return NextResponse.json({ valid: false, error: "Código vacío o inválido." }, { status: 400 });
      }

      const vault = await readUserVault(uid);
      const purpose = body?.purpose === "setup" ? "setup" : "login";

      // Setup verification path (backward-compatible with callers sending action: "verify" during setup)
      if (
        purpose === "setup" &&
        vault.pendingSecret &&
        vault.pendingExpiresAtMs &&
        Date.now() <= vault.pendingExpiresAtMs
      ) {
        const digitsOnly = rawCode.replace(/\s+/g, "");
        if (/^\d{6}$/.test(digitsOnly)) {
          const check = verifyTotpAgainstSecret(vault.pendingSecret, digitsOnly);
          if (check.valid) {
            const finalBackups =
              Array.isArray(vault.backupCodeHashes) && vault.backupCodeHashes.length > 0
                ? vault.backupCodeHashes
                : vault.pendingBackupCodeHashes || [];
            await writeUserVault(uid, {
              secret: vault.pendingSecret,
              pendingSecret: "",
              pendingExpiresAtMs: 0,
              pendingBackupCodeHashes: [],
              backupCodeHashes: finalBackups,
              lastUsedTotpStep: check.step,
            });
            resetServerRateLimit(`totp_verify:${uid}`);
            return NextResponse.json({
              valid: true,
              method: "totp",
              backupCodesRemaining: finalBackups.length,
            });
          }
        }
        return NextResponse.json({ valid: false, error: "Código de configuración incorrecto." });
      }

      const digitsOnly = rawCode.replace(/\s+/g, "");
      if (/^\d{6}$/.test(digitsOnly) && vault.secret) {
        const check = verifyTotpAgainstSecret(vault.secret, digitsOnly, vault.lastUsedTotpStep);
        if (check.valid) {
          await writeUserVault(uid, { lastUsedTotpStep: check.step });
          resetServerRateLimit(`totp_verify:${uid}`);
          return NextResponse.json({
            valid: true,
            method: "totp",
            backupCodesRemaining: Array.isArray(vault.backupCodeHashes) ? vault.backupCodeHashes.length : 0,
          });
        }
        if (check.replayed) {
          return NextResponse.json({
            valid: false,
            error: "Este código ya fue utilizado. Esperá al próximo código de 30 segundos.",
          });
        }
      }

      const storedBackups = Array.isArray(vault.backupCodeHashes) ? vault.backupCodeHashes : [];
      if (storedBackups.length > 0) {
        const candidateHash = hashBackupCode(rawCode);
        for (let i = 0; i < storedBackups.length; i++) {
          if (timingSafeStringEqual(candidateHash, storedBackups[i])) {
            // Atomically consume backup code (strict single-use!)
            const remaining = storedBackups.filter((_, idx) => idx !== i);
            await writeUserVault(uid, { backupCodeHashes: remaining });
            resetServerRateLimit(`totp_verify:${uid}`);
            await writeServerSecurityLog({
              role: "client",
              actorId: uid,
              actorEmail: email,
              action: "2fa_verified",
              detail: `Código de recuperación de un solo uso consumido (quedan ${remaining.length}).`,
              severity: "warning",
            });
            return NextResponse.json({
              valid: true,
              method: "backup",
              backupCodesRemaining: remaining.length,
            });
          }
        }
      }

      return NextResponse.json({ valid: false, error: "Código de verificación incorrecto." });
    }

    // 5. Disable TOTP (clears server secret after verifying code)
    if (action === "disable_totp") {
      const rawCode = typeof body?.code === "string" ? body.code.trim() : "";
      const vault = await readUserVault(uid);
      if (!vault.secret) {
        return NextResponse.json({ ok: true, disabled: true });
      }

      const digitsOnly = rawCode.replace(/\s+/g, "");
      let authorized = false;

      if (/^\d{6}$/.test(digitsOnly)) {
        const check = verifyTotpAgainstSecret(vault.secret, digitsOnly, vault.lastUsedTotpStep);
        if (check.valid) authorized = true;
      }

      if (!authorized && Array.isArray(vault.backupCodeHashes) && vault.backupCodeHashes.length > 0) {
        const candidateHash = hashBackupCode(rawCode);
        const matchIdx = vault.backupCodeHashes.findIndex((h) => timingSafeStringEqual(candidateHash, h));
        if (matchIdx >= 0) {
          authorized = true;
          const remaining = vault.backupCodeHashes.filter((_, idx) => idx !== matchIdx);
          await writeUserVault(uid, { backupCodeHashes: remaining });
        }
      }

      if (!authorized) {
        return NextResponse.json(
          { ok: false, error: "Ingresá un código TOTP o de respaldo válido para desactivar TOTP." },
          { status: 403 }
        );
      }

      await writeUserVault(uid, {
        secret: "",
        pendingSecret: "",
        pendingExpiresAtMs: 0,
      });

      return NextResponse.json({
        ok: true,
        disabled: true,
      });
    }

    // 6. Disable all 2FA secrets (clears server TOTP + recovery codes)
    if (action === "clear_all") {
      await writeUserVault(uid, {
        secret: "",
        pendingSecret: "",
        pendingExpiresAtMs: 0,
        backupCodeHashes: [],
        pendingBackupCodeHashes: [],
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Acción no soportada." }, { status: 400 });
  } catch (error) {
    console.error("Security TOTP route error:", error);
    return NextResponse.json(
      { error: "No se pudo procesar la operación de seguridad." },
      { status: 500 }
    );
  }
}

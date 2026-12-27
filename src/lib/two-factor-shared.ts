import type { AccountTwoFactorConfig, TwoFactorMethod } from "./types";

/**
 * Checks whether TOTP is active on a user's 2FA config (backward-compatible).
 */
export function isTotpActive(tf?: AccountTwoFactorConfig | null): boolean {
  if (!tf?.enabled) return false;
  if (tf.totpEnabled === false) return false;
  if (tf.totpEnabled === true) return true;
  return Boolean(tf.secret && tf.secret.trim().length > 0);
}

/**
 * Returns the list of active primary 2FA methods configured on an account.
 */
export function getActiveTwoFactorMethods(
  tf?: AccountTwoFactorConfig | null
): Array<Exclude<TwoFactorMethod, "backup">> {
  if (!tf?.enabled) return [];
  const methods: Array<Exclude<TwoFactorMethod, "backup">> = [];
  if (Array.isArray(tf.passkeys) && tf.passkeys.length > 0) {
    methods.push("passkey");
  }
  if (isTotpActive(tf)) {
    methods.push("totp");
  }
  if (tf.emailOtpEnabled === true) {
    methods.push("email");
  }
  if (tf.whatsappOtpEnabled === true && tf.whatsappPhone?.trim()) {
    methods.push("whatsapp");
  }
  return methods;
}

/**
 * Returns true if the account has at least one active 2FA method configured.
 */
export function hasActiveTwoFactor(tf?: AccountTwoFactorConfig | null): boolean {
  return getActiveTwoFactorMethods(tf).length > 0;
}

/**
 * Selects the best default verification method to display first at login.
 */
export function getDefaultTwoFactorMethod(
  tf?: AccountTwoFactorConfig | null
): Exclude<TwoFactorMethod, "backup"> | null {
  const active = getActiveTwoFactorMethods(tf);
  if (active.length === 0) return null;
  if (tf?.preferredMethod && active.includes(tf.preferredMethod)) {
    return tf.preferredMethod;
  }
  return active[0];
}

/**
 * Produces a complete, Firestore-safe AccountTwoFactorConfig where every disabled method
 * is explicitly cleared so replacing the `twoFactor` map never leaves stale keys behind.
 */
export function normalizeTwoFactorConfigForSave(
  draft?: Partial<AccountTwoFactorConfig> | null,
  nowIso: string = new Date().toISOString()
): AccountTwoFactorConfig {
  const safeDraft: AccountTwoFactorConfig = {
    enabled: true,
    totpEnabled: draft?.totpEnabled,
    secret: draft?.secret,
    passkeys: Array.isArray(draft?.passkeys) ? draft.passkeys : [],
    emailOtpEnabled: Boolean(draft?.emailOtpEnabled),
    whatsappOtpEnabled: Boolean(draft?.whatsappOtpEnabled),
    whatsappPhone: draft?.whatsappPhone,
    preferredMethod: draft?.preferredMethod,
    backupCodeHashes: Array.isArray(draft?.backupCodeHashes) ? draft.backupCodeHashes : [],
    hasBackupCodes: draft?.hasBackupCodes,
    backupCodesRemaining: draft?.backupCodesRemaining,
    enabledAt: draft?.enabledAt,
    lastVerifiedAt: draft?.lastVerifiedAt,
  };

  // If the caller explicitly disabled 2FA wholesale (enabled === false and no explicit re-enable),
  // compute active methods against the remaining configured fields unless all are cleared.
  const stillActive =
    draft?.enabled === false &&
    draft?.totpEnabled === false &&
    !draft?.emailOtpEnabled &&
    !draft?.whatsappOtpEnabled &&
    (!draft?.passkeys || draft.passkeys.length === 0)
      ? []
      : getActiveTwoFactorMethods(safeDraft);

  if (stillActive.length === 0) {
    return {
      enabled: false,
      totpEnabled: false,
      secret: "",
      passkeys: [],
      emailOtpEnabled: false,
      whatsappOtpEnabled: false,
      whatsappPhone: "",
      backupCodeHashes: [],
      hasBackupCodes: false,
      backupCodesRemaining: 0,
      lastVerifiedAt: nowIso,
    };
  }

  const hasTotp = stillActive.includes("totp");
  const hasPasskey = stillActive.includes("passkey");
  const hasEmail = stillActive.includes("email");
  const hasWhatsapp = stillActive.includes("whatsapp");
  const preferredMethod =
    draft?.preferredMethod && stillActive.includes(draft.preferredMethod)
      ? draft.preferredMethod
      : stillActive[0];
  const hashes = Array.isArray(draft?.backupCodeHashes) ? draft.backupCodeHashes : [];
  const remainingCount =
    typeof draft?.backupCodesRemaining === "number"
      ? Math.max(0, Math.floor(draft.backupCodesRemaining))
      : hashes.length;
  const hasBackups =
    typeof draft?.hasBackupCodes === "boolean"
      ? draft.hasBackupCodes
      : remainingCount > 0;

  return {
    enabled: true,
    totpEnabled: hasTotp,
    // Keep secret empty when server-managed; preserve if legacy caller passes non-empty string
    secret: hasTotp ? (draft?.secret || "").trim() : "",
    passkeys: hasPasskey && Array.isArray(draft?.passkeys) ? draft.passkeys : [],
    emailOtpEnabled: hasEmail,
    whatsappOtpEnabled: hasWhatsapp,
    whatsappPhone: hasWhatsapp ? (draft?.whatsappPhone || "").trim() : "",
    preferredMethod,
    backupCodeHashes: hashes,
    hasBackupCodes: hasBackups,
    backupCodesRemaining: remainingCount,
    enabledAt: draft?.enabledAt || nowIso,
    lastVerifiedAt: nowIso,
  };
}

export interface TwoFactorLoginPolicyContext {
  employees?: { twoFactorMode?: "disabled" | "optional" | "required" | string };
  clients?: { twoFactorOptional?: boolean };
}

/**
 * Determines whether login must challenge the user with 2FA, honoring both the user's
 * authoritative 2FA config and the active role security policies.
 */
export function shouldRequireTwoFactorAtLogin(params: {
  role: "admin" | "employee" | "client";
  twoFactor?: AccountTwoFactorConfig | null;
  policies?: TwoFactorLoginPolicyContext | null;
}): boolean {
  if (!hasActiveTwoFactor(params.twoFactor)) return false;
  if (params.role === "employee" && params.policies?.employees?.twoFactorMode === "disabled") {
    return false;
  }
  if (params.role === "client" && params.policies?.clients?.twoFactorOptional === false) {
    return false;
  }
  return true;
}


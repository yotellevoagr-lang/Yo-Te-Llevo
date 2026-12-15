import type { AccountTwoFactorConfig, TwoFactorMethod } from "./types";

/**
 * Checks whether TOTP is active on a user's 2FA config (backward-compatible).
 */
export function isTotpActive(tf?: AccountTwoFactorConfig | null): boolean {
  if (!tf?.enabled) return false;
  if (tf.totpEnabled === false) return false;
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

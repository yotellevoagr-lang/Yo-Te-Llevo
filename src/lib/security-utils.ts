import type {
  SecurityPoliciesConfig,
  AdminSecurityPolicy,
  EmployeeSecurityPolicy,
  ClientSecurityPolicy,
} from './types';

export interface NormalizedSecurityPolicies {
  admin: Required<Omit<AdminSecurityPolicy, 'actionPinHash' | 'forceLogoutAfter'>> & {
    actionPinHash?: string;
    forceLogoutAfter?: string;
  };
  employees: Required<Omit<EmployeeSecurityPolicy, 'forceLogoutAfter'>> & {
    forceLogoutAfter?: string;
  };
  clients: Required<Omit<ClientSecurityPolicy, 'forceLogoutAfter'>> & {
    forceLogoutAfter?: string;
  };
}

export const DEFAULT_SECURITY_POLICIES: NormalizedSecurityPolicies = {
  admin: {
    twoFactorEnabled: false,
    actionPinEnabled: false,
    actionPinHash: undefined,
    sessionTimeoutMinutes: 60,
    maxFailedLoginAttempts: 5,
    lockoutMinutes: 15,
    requireStrongPasswords: true,
    minPasswordLength: 10,
    notifyOnNewLogin: true,
    notifyOnFailedAttempts: true,
    restrictAccessHours: false,
    accessHoursStart: '07:00',
    accessHoursEnd: '23:00',
    blockGoogleLoginForAdmin: false,
    requireReauthForCriticalChanges: true,
    auditLogEnabled: true,
    allowedAdminEmails: [],
    forceLogoutAfter: undefined,
  },
  employees: {
    twoFactorMode: 'optional',
    sessionTimeoutMinutes: 120,
    maxFailedLoginAttempts: 5,
    lockoutMinutes: 15,
    requireStrongPasswords: true,
    minPasswordLength: 8,
    passwordRotationDays: 0,
    restrictWorkSchedule: false,
    workDays: [1, 2, 3, 4, 5, 6],
    workHoursStart: '08:00',
    workHoursEnd: '21:00',
    allowEmployeeExports: true,
    allowDeleteReservations: false,
    allowModifyPrices: false,
    allowAccessBilling: false,
    allowViewFinancialReports: false,
    maskClientContactInfo: false,
    auditEmployeeActions: true,
    forceLogoutAfter: undefined,
  },
  clients: {
    twoFactorOptional: true,
    allowSelfRegistration: true,
    allowGoogleAuth: true,
    requireEmailVerification: true,
    requireDniUnique: true,
    requireStrongPasswords: true,
    minPasswordLength: 8,
    maxFailedLoginAttempts: 5,
    lockoutMinutes: 15,
    sessionTimeoutMinutes: 0,
    allowDniEditInProfile: false,
    maskPiiOnPublicTickets: true,
    allowSelfCancelBooking: false,
    antiSpamDelaySeconds: 3,
    notifyOnPasswordChange: true,
    forceLogoutAfter: undefined,
  },
};

export function normalizeSecurityPolicies(
  raw?: SecurityPoliciesConfig | null
): NormalizedSecurityPolicies {
  const r = raw || {};
  const legacyAdminTimeout = r.sessionTimeoutMinutes;
  const legacyStrong = r.requireStrongPasswords;
  const legacyExports = r.allowEmployeeExports;
  const legacyAudit = r.auditLogEnabled;
  const legacyEmails = r.allowedAdminEmails;

  return {
    admin: {
      ...DEFAULT_SECURITY_POLICIES.admin,
      ...(legacyAdminTimeout !== undefined ? { sessionTimeoutMinutes: legacyAdminTimeout } : {}),
      ...(legacyStrong !== undefined ? { requireStrongPasswords: legacyStrong } : {}),
      ...(legacyAudit !== undefined ? { auditLogEnabled: legacyAudit } : {}),
      ...(legacyEmails !== undefined ? { allowedAdminEmails: legacyEmails } : {}),
      ...(r.admin || {}),
    },
    employees: {
      ...DEFAULT_SECURITY_POLICIES.employees,
      ...(legacyStrong !== undefined ? { requireStrongPasswords: legacyStrong } : {}),
      ...(legacyExports !== undefined ? { allowEmployeeExports: legacyExports } : {}),
      ...(r.employees || {}),
    },
    clients: {
      ...DEFAULT_SECURITY_POLICIES.clients,
      ...(legacyStrong !== undefined ? { requireStrongPasswords: legacyStrong } : {}),
      ...(r.clients || {}),
    },
  };
}

export interface PasswordEvaluation {
  valid: boolean;
  errors: string[];
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Muy débil' | 'Débil' | 'Media' | 'Fuerte' | 'Muy fuerte';
}

export function evaluatePasswordStrength(
  password: string,
  options?: { minLength?: number; requireStrong?: boolean }
): PasswordEvaluation {
  const minLength = Math.max(6, options?.minLength ?? 8);
  const requireStrong = options?.requireStrong !== false;
  const errors: string[] = [];

  const hasMinLen = password.length >= minLength;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);

  if (!hasMinLen) errors.push(`Debe tener al menos ${minLength} caracteres.`);
  if (requireStrong) {
    if (!hasUpper) errors.push('Debe incluir al menos una letra mayúscula.');
    if (!hasLower) errors.push('Debe incluir al menos una letra minúscula.');
    if (!hasDigit) errors.push('Debe incluir al menos un número.');
    if (!hasSymbol) errors.push('Debe incluir al menos un símbolo (ej. !@#$).');
  }

  let points = 0;
  if (hasMinLen) points++;
  if (hasUpper && hasLower) points++;
  if (hasDigit) points++;
  if (hasSymbol) points++;
  if (password.length >= Math.max(12, minLength + 2)) points++;

  const score = Math.min(4, password.length === 0 ? 0 : points) as 0 | 1 | 2 | 3 | 4;
  const labels: Record<0 | 1 | 2 | 3 | 4, PasswordEvaluation['label']> = {
    0: 'Muy débil',
    1: 'Débil',
    2: 'Media',
    3: 'Fuerte',
    4: 'Muy fuerte',
  };

  return {
    valid: errors.length === 0,
    errors,
    score,
    label: labels[score],
  };
}

function parseTimeToMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export interface ScheduleCheckResult {
  allowed: boolean;
  reason?: string;
}

export function isWithinAllowedSchedule(
  now: Date,
  config: {
    enabled: boolean;
    allowedDays?: number[];
    startTime: string;
    endTime: string;
  }
): ScheduleCheckResult {
  if (!config.enabled) return { allowed: true };

  const day = now.getDay();
  if (config.allowedDays && config.allowedDays.length > 0 && !config.allowedDays.includes(day)) {
    return {
      allowed: false,
      reason: 'El acceso no está habilitado para este día de la semana según la política de seguridad.',
    };
  }

  const startMin = parseTimeToMinutes(config.startTime);
  const endMin = parseTimeToMinutes(config.endTime);
  if (startMin === null || endMin === null || startMin === endMin) {
    return { allowed: true };
  }

  const currentMin = now.getHours() * 60 + now.getMinutes();

  const inRange =
    startMin < endMin
      ? currentMin >= startMin && currentMin <= endMin
      : currentMin >= startMin || currentMin <= endMin;

  if (!inRange) {
    return {
      allowed: false,
      reason: `Acceso permitido únicamente en el horario de ${config.startTime} a ${config.endTime}.`,
    };
  }

  return { allowed: true };
}

export interface BruteForceRecord {
  failedAttempts: number;
  lockedUntilMs?: number;
  lastAttemptMs?: number;
}

export interface BruteForceEvaluation {
  locked: boolean;
  remainingAttempts: number;
  remainingLockoutSeconds: number;
}

export function evaluateBruteForceState(
  record: BruteForceRecord | null | undefined,
  nowMs: number,
  maxAttempts: number,
  lockoutMinutes: number
): BruteForceEvaluation {
  if (maxAttempts <= 0) {
    return { locked: false, remainingAttempts: 99, remainingLockoutSeconds: 0 };
  }
  const current = record || { failedAttempts: 0 };
  if (current.lockedUntilMs && current.lockedUntilMs > nowMs) {
    return {
      locked: true,
      remainingAttempts: 0,
      remainingLockoutSeconds: Math.ceil((current.lockedUntilMs - nowMs) / 1000),
    };
  }
  // If lockout expired, reset effectively
  const effectiveFailed =
    current.lockedUntilMs && current.lockedUntilMs <= nowMs ? 0 : current.failedAttempts || 0;
  const remainingAttempts = Math.max(0, maxAttempts - effectiveFailed);
  return {
    locked: false,
    remainingAttempts,
    remainingLockoutSeconds: 0,
  };
}

export function recordFailedAttempt(
  record: BruteForceRecord | null | undefined,
  nowMs: number,
  maxAttempts: number,
  lockoutMinutes: number
): BruteForceRecord {
  if (maxAttempts <= 0) {
    return { failedAttempts: 0, lastAttemptMs: nowMs };
  }
  const current = record || { failedAttempts: 0 };
  const wasExpired = Boolean(current.lockedUntilMs && current.lockedUntilMs <= nowMs);
  const nextCount = (wasExpired ? 0 : current.failedAttempts || 0) + 1;
  if (nextCount >= maxAttempts) {
    return {
      failedAttempts: nextCount,
      lockedUntilMs: nowMs + Math.max(1, lockoutMinutes) * 60 * 1000,
      lastAttemptMs: nowMs,
    };
  }
  return {
    failedAttempts: nextCount,
    lastAttemptMs: nowMs,
  };
}

export function shouldForceLogout(
  sessionStartedAtIso?: string | null,
  forceLogoutAfterIso?: string | null
): boolean {
  if (!forceLogoutAfterIso) return false;
  const cutoff = Date.parse(forceLogoutAfterIso);
  if (Number.isNaN(cutoff)) return false;
  if (!sessionStartedAtIso) return true;
  const started = Date.parse(sessionStartedAtIso);
  if (Number.isNaN(started)) return true;
  return started < cutoff;
}

export function maskDni(dni?: string | null): string {
  const clean = (dni || '').replace(/\D/g, '');
  if (clean.length <= 4) return clean ? '••••' : '';
  return `${'•'.repeat(Math.max(2, clean.length - 3))}${clean.slice(-3)}`;
}

export function maskEmail(email?: string | null): string {
  if (!email || !email.includes('@')) return '';
  const [local, domain] = email.split('@');
  if (local.length <= 2) return `${local[0] || '*'}*@${domain}`;
  return `${local.slice(0, 2)}${'•'.repeat(Math.min(5, local.length - 2))}@${domain}`;
}

export function maskPhone(phone?: string | null): string {
  const clean = (phone || '').replace(/\s+/g, '');
  if (clean.length <= 4) return clean ? '••••' : '';
  return `${clean.slice(0, 3)}••••${clean.slice(-3)}`;
}

export function isValidTotpCodeFormat(code: string): boolean {
  return /^\d{6}$/.test((code || '').replace(/\s+/g, ''));
}

export function normalizeRecoveryCode(code: string): string {
  return (code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Uint8Array {
  const clean = (input || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export interface SecurityPostureSummary {
  score: number;
  level: 'Bajo' | 'Medio' | 'Alto' | 'Óptimo';
  recommendations: string[];
}

export function computeSecurityPosture(
  policies: NormalizedSecurityPolicies,
  adminHas2fa: boolean
): SecurityPostureSummary {
  let score = 0;
  const recommendations: string[] = [];

  // Admin checks (45 pts)
  if (adminHas2fa || policies.admin.twoFactorEnabled) {
    score += 20;
  } else {
    recommendations.push('Activá la autenticación en dos pasos (2FA) para el administrador.');
  }
  if (policies.admin.actionPinEnabled) {
    score += 8;
  } else {
    recommendations.push('Configurá un PIN opcional para proteger acciones críticas del panel.');
  }
  if (policies.admin.sessionTimeoutMinutes > 0 && policies.admin.sessionTimeoutMinutes <= 120) {
    score += 7;
  } else {
    recommendations.push('Definí un cierre automático de sesión admin de 120 minutos o menos.');
  }
  if (policies.admin.maxFailedLoginAttempts > 0 && policies.admin.maxFailedLoginAttempts <= 5) {
    score += 5;
  }
  if (policies.admin.auditLogEnabled) {
    score += 5;
  }

  // Employee checks (30 pts)
  if (policies.employees.twoFactorMode !== 'disabled') {
    score += 10;
  } else {
    recommendations.push('Habilitá 2FA opcional u obligatorio para empleados.');
  }
  if (policies.employees.requireStrongPasswords) score += 6;
  if (policies.employees.maxFailedLoginAttempts > 0) score += 5;
  if (!policies.employees.allowDeleteReservations) score += 5;
  if (policies.employees.auditEmployeeActions) score += 4;

  // Client checks (25 pts)
  if (policies.clients.requireEmailVerification) score += 7;
  if (policies.clients.requireStrongPasswords) score += 5;
  if (policies.clients.maxFailedLoginAttempts > 0) score += 5;
  if (policies.clients.twoFactorOptional) score += 4;
  if (policies.clients.maskPiiOnPublicTickets) score += 4;

  const finalScore = Math.min(100, score);
  const level: SecurityPostureSummary['level'] =
    finalScore >= 85 ? 'Óptimo' : finalScore >= 65 ? 'Alto' : finalScore >= 40 ? 'Medio' : 'Bajo';

  return {
    score: finalScore,
    level,
    recommendations: recommendations.slice(0, 4),
  };
}

export const DAY_OF_WEEK_LABELS: { value: number; short: string; label: string }[] = [
  { value: 1, short: 'L', label: 'Lunes' },
  { value: 2, short: 'M', label: 'Martes' },
  { value: 3, short: 'X', label: 'Miércoles' },
  { value: 4, short: 'J', label: 'Jueves' },
  { value: 5, short: 'V', label: 'Viernes' },
  { value: 6, short: 'S', label: 'Sábado' },
  { value: 0, short: 'D', label: 'Domingo' },
];

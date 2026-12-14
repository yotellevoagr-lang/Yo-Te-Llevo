import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  normalizeSecurityPolicies,
  evaluatePasswordStrength,
  isWithinAllowedSchedule,
  evaluateBruteForceState,
  recordFailedAttempt,
  shouldForceLogout,
  maskDni,
  maskEmail,
  maskPhone,
  base32Encode,
  base32Decode,
  computeSecurityPosture,
  isValidTotpCodeFormat,
  normalizeRecoveryCode,
} from './security-utils';

describe('security-utils', () => {
  it('normalizes legacy security policies while keeping defaults for Admin, Employees, and Clients', () => {
    const normalized = normalizeSecurityPolicies({
      sessionTimeoutMinutes: 30,
      requireStrongPasswords: false,
      allowEmployeeExports: false,
      auditLogEnabled: true,
      allowedAdminEmails: ['sec@agencia.com'],
    });

    assert.equal(normalized.admin.sessionTimeoutMinutes, 30);
    assert.equal(normalized.admin.requireStrongPasswords, false);
    assert.deepEqual(normalized.admin.allowedAdminEmails, ['sec@agencia.com']);
    assert.equal(normalized.employees.allowEmployeeExports, false);
    assert.equal(normalized.employees.twoFactorMode, 'optional');
    assert.equal(normalized.clients.requireEmailVerification, true);
    assert.equal(normalized.clients.twoFactorOptional, true);
  });

  it('evaluates password strength according to policy options', () => {
    const weak = evaluatePasswordStrength('abc', { minLength: 8, requireStrong: true });
    assert.equal(weak.valid, false);
    assert.ok(weak.errors.length >= 3);

    const strong = evaluatePasswordStrength('ViajeSeguro#2026', {
      minLength: 10,
      requireStrong: true,
    });
    assert.equal(strong.valid, true);
    assert.equal(strong.score, 4);

    const relaxed = evaluatePasswordStrength('abcdefgh', {
      minLength: 8,
      requireStrong: false,
    });
    assert.equal(relaxed.valid, true);
  });

  it('enforces allowed schedule windows and workdays accurately', () => {
    // Monday 10:30 local
    const mondayMorning = new Date(2026, 3, 6, 10, 30, 0); // April 6 2026 is Monday
    assert.equal(
      isWithinAllowedSchedule(mondayMorning, {
        enabled: true,
        allowedDays: [1, 2, 3, 4, 5],
        startTime: '08:00',
        endTime: '20:00',
      }).allowed,
      true
    );

    // Sunday 10:30 local
    const sundayMorning = new Date(2026, 3, 5, 10, 30, 0);
    assert.equal(
      isWithinAllowedSchedule(sundayMorning, {
        enabled: true,
        allowedDays: [1, 2, 3, 4, 5],
        startTime: '08:00',
        endTime: '20:00',
      }).allowed,
      false
    );

    // Monday 22:15 outside 08:00-20:00
    const mondayNight = new Date(2026, 3, 6, 22, 15, 0);
    assert.equal(
      isWithinAllowedSchedule(mondayNight, {
        enabled: true,
        allowedDays: [1, 2, 3, 4, 5],
        startTime: '08:00',
        endTime: '20:00',
      }).allowed,
      false
    );
  });

  it('tracks brute-force failed attempts and expires lockouts cleanly', () => {
    let rec = recordFailedAttempt(null, 1000, 3, 15);
    assert.equal(rec.failedAttempts, 1);
    assert.equal(evaluateBruteForceState(rec, 1500, 3, 15).locked, false);

    rec = recordFailedAttempt(rec, 2000, 3, 15);
    rec = recordFailedAttempt(rec, 3000, 3, 15);
    const lockedEval = evaluateBruteForceState(rec, 4000, 3, 15);
    assert.equal(lockedEval.locked, true);
    assert.ok(lockedEval.remainingLockoutSeconds > 800);

    // After 16 minutes, lockout should be expired
    const afterExpiry = evaluateBruteForceState(rec, 3000 + 16 * 60 * 1000, 3, 15);
    assert.equal(afterExpiry.locked, false);
    assert.equal(afterExpiry.remainingAttempts, 3);
  });

  it('detects forced logout timestamps', () => {
    assert.equal(
      shouldForceLogout('2026-04-06T10:00:00.000Z', '2026-04-06T10:05:00.000Z'),
      true
    );
    assert.equal(
      shouldForceLogout('2026-04-06T10:10:00.000Z', '2026-04-06T10:05:00.000Z'),
      false
    );
    assert.equal(shouldForceLogout('2026-04-06T10:00:00.000Z', undefined), false);
  });

  it('masks sensitive PII properly', () => {
    assert.equal(maskDni('38456789'), '•••••789');
    assert.equal(maskEmail('marcelo@agencia.com'), 'ma•••••@agencia.com');
    assert.equal(maskPhone('+5491155551234'), '+54••••234');
  });

  it('round-trips Base32 encoding/decoding cleanly for RFC 6238 TOTP secrets', () => {
    const raw = crypto.randomBytes(20);
    const encoded = base32Encode(raw);
    const decoded = base32Decode(encoded);
    assert.deepEqual(Buffer.from(decoded), raw);

    // RFC 4648 known test vector: "12345678901234567890" -> GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ
    const rfcSecret = Buffer.from('12345678901234567890', 'ascii');
    assert.equal(base32Encode(rfcSecret), 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  });

  it('computes higher security posture when Admin 2FA and Action PIN are enabled', () => {
    const base = normalizeSecurityPolicies({});
    const low = computeSecurityPosture(base, false);
    base.admin.twoFactorEnabled = true;
    base.admin.actionPinEnabled = true;
    const high = computeSecurityPosture(base, true);
    assert.ok(high.score > low.score);
    assert.equal(high.level, 'Óptimo');
  });

  it('validates TOTP code format and recovery code normalization', () => {
    assert.equal(isValidTotpCodeFormat('123456'), true);
    assert.equal(isValidTotpCodeFormat('123 456'), true);
    assert.equal(isValidTotpCodeFormat('12345'), false);
    assert.equal(normalizeRecoveryCode('ab12-cd34'), 'AB12CD34');
  });
});

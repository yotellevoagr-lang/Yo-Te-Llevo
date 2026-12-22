import test from "node:test";
import assert from "node:assert/strict";
import {
  DevAuthRateLimiter,
  hashDevPassword,
  isValidHashRecord,
  issueDevSessionToken,
  validateNewDevPassword,
  verifyConstantTimeSecret,
  verifyDevPassword,
  verifyDevSessionToken,
} from "./dev-panel-auth";
import {
  isSecretDevShortcut,
  setInMemoryDevSession,
  getInMemoryDevSession,
  clearInMemoryDevSession,
} from "./dev-panel-shortcut";

test("hashDevPassword generates unique random salts and verifies accurately", () => {
  const recA = hashDevPassword("MiClaveSegura#2026");
  const recB = hashDevPassword("MiClaveSegura#2026");

  assert.equal(isValidHashRecord(recA), true);
  assert.notEqual(recA.salt, recB.salt);
  assert.notEqual(recA.hash, recB.hash);
  assert.equal(verifyDevPassword("MiClaveSegura#2026", recA), true);
  assert.equal(verifyDevPassword("MiClaveSegura#2026", recB), true);
  assert.equal(verifyDevPassword("OtraClave12345", recA), false);
  assert.equal(verifyDevPassword("", recA), false);
});

test("validateNewDevPassword enforces minimum length and rejects whitespace-only", () => {
  assert.notEqual(validateNewDevPassword("short"), null);
  assert.notEqual(validateNewDevPassword("        "), null);
  assert.equal(validateNewDevPassword("ValidPass123"), null);
});

test("verifyConstantTimeSecret compares arbitrary length strings accurately", () => {
  assert.equal(verifyConstantTimeSecret("alpha-1234", "alpha-1234"), true);
  assert.equal(verifyConstantTimeSecret("alpha-1234", "alpha-1235"), false);
  assert.equal(verifyConstantTimeSecret("short", "much-longer-secret"), false);
});

test("issueDevSessionToken and verifyDevSessionToken enforce signature and expiry", () => {
  const secret = "test-signing-secret-with-enough-length-123456";
  const { token, expiresAt } = issueDevSessionToken("admin_uid_1", 60_000, secret);

  const valid = verifyDevSessionToken(token, Date.now(), secret);
  assert.ok(valid);
  assert.equal(valid.uid, "admin_uid_1");

  // Tampered token fails
  assert.equal(verifyDevSessionToken(`${token}x`, Date.now(), secret), null);
  // Wrong secret fails
  assert.equal(verifyDevSessionToken(token, Date.now(), "wrong-secret-000000000000000"), null);
  // Expired token fails
  assert.equal(verifyDevSessionToken(token, expiresAt + 1000, secret), null);
});

test("DevAuthRateLimiter locks out after 5 consecutive failures and resets on success", () => {
  const limiter = new DevAuthRateLimiter({
    maxAttempts: 5,
    windowMs: 60_000,
    lockoutMs: 300_000,
  });
  const t0 = 1_700_000_000_000;

  for (let i = 0; i < 4; i++) {
    assert.equal(limiter.check("admin1", t0 + i * 1000).allowed, true);
    assert.equal(limiter.recordFailure("admin1", t0 + i * 1000).locked, false);
  }
  const fifth = limiter.recordFailure("admin1", t0 + 5000);
  assert.equal(fifth.locked, true);
  assert.equal(limiter.check("admin1", t0 + 10_000).allowed, false);
  assert.equal(limiter.check("admin1", t0 + 310_000).allowed, true);

  limiter.reset("admin1");
  assert.equal(limiter.check("admin1", t0 + 10_000).allowed, true);
});

test("isSecretDevShortcut matches ONLY Ctrl + Alt + Shift + B", () => {
  assert.equal(
    isSecretDevShortcut({ ctrlKey: true, altKey: true, shiftKey: true, code: "KeyB", key: "B" }),
    true
  );
  assert.equal(
    isSecretDevShortcut({ ctrlKey: true, altKey: true, shiftKey: true, code: "KeyB", key: "b" }),
    true
  );
  // Missing any modifier or wrong key must fail
  assert.equal(
    isSecretDevShortcut({ ctrlKey: true, altKey: false, shiftKey: true, code: "KeyB", key: "B" }),
    false
  );
  assert.equal(
    isSecretDevShortcut({ ctrlKey: true, altKey: true, shiftKey: false, code: "KeyB", key: "b" }),
    false
  );
  assert.equal(
    isSecretDevShortcut({ ctrlKey: false, altKey: true, shiftKey: true, code: "KeyB", key: "B" }),
    false
  );
  assert.equal(
    isSecretDevShortcut({ ctrlKey: true, altKey: true, shiftKey: true, code: "KeyA", key: "A" }),
    false
  );
  assert.equal(
    isSecretDevShortcut({ ctrlKey: true, altKey: true, shiftKey: true, metaKey: true, code: "KeyB", key: "B" }),
    false
  );
});

test("in-memory dev session lifecycle works and respects expiry", () => {
  clearInMemoryDevSession();
  assert.equal(getInMemoryDevSession(), null);

  setInMemoryDevSession("tok_abc", Date.now() + 60_000);
  assert.equal(getInMemoryDevSession()?.token, "tok_abc");

  setInMemoryDevSession("tok_expired", Date.now() - 1000);
  assert.equal(getInMemoryDevSession(), null);

  clearInMemoryDevSession();
});

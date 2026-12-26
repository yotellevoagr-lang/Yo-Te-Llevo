import test from "node:test";
import assert from "node:assert/strict";
import {
  DEV_LAB_FLAGS,
  DEV_SYSTEM_MODULES,
  DEFAULT_RESOLVED_DEV_FLAGS,
  resolveFeatureFlags,
  isFlagGraduated,
  graduateFeatureFlag,
} from "./dev-feature-flags";

test("all 7 lab flags default to OFF when settings are empty or undefined", () => {
  assert.equal(DEV_LAB_FLAGS.length, 7);
  assert.equal(DEV_SYSTEM_MODULES.length, 3);
  assert.deepEqual(resolveFeatureFlags(undefined), DEFAULT_RESOLVED_DEV_FLAGS);
  assert.deepEqual(resolveFeatureFlags(null), DEFAULT_RESOLVED_DEV_FLAGS);
  assert.deepEqual(resolveFeatureFlags({}), DEFAULT_RESOLVED_DEV_FLAGS);
  assert.equal(DEFAULT_RESOLVED_DEV_FLAGS.groupedAdminSections, false);
});

test("enabling and disabling individual flags only affects the toggled flag", () => {
  const active = resolveFeatureFlags({
    realtimeSeatSelection: true,
    compactAdminDensity: true,
    proTripManifest: false,
  });

  assert.equal(active.realtimeSeatSelection, true);
  assert.equal(active.compactAdminDensity, true);
  assert.equal(active.proTripManifest, false);
  assert.equal(active.onlinePaymentGateway, false);
  assert.equal(active.coordinatorCheckinLink, false);
  assert.equal(active.passenger360Drawer, false);
  assert.equal(active.groupedAdminSections, false);

  const withGrouped = resolveFeatureFlags({ groupedAdminSections: true });
  assert.equal(withGrouped.groupedAdminSections, true);
});

test("graduateFeatureFlag rejects empty or mismatched confirmation words", () => {
  const resEmpty = graduateFeatureFlag({}, "proTripManifest", "");
  assert.equal(resEmpty.ok, false);
  assert.ok(resEmpty.error);

  const resWrong = graduateFeatureFlag({}, "proTripManifest", "BORRAR");
  assert.equal(resWrong.ok, false);
});

test("graduateFeatureFlag accepts exact confirmation word (case-insensitive) and permanently locks feature ON", () => {
  const res = graduateFeatureFlag(
    { showCommunity: true, proTripManifest: false },
    "proTripManifest",
    "  fijar "
  );
  assert.equal(res.ok, true);
  assert.ok(res.nextDevFeatures);
  assert.equal(res.nextDevFeatures.showCommunity, true);
  assert.equal(res.nextDevFeatures.proTripManifest, true);
  assert.equal(isFlagGraduated(res.nextDevFeatures, "proTripManifest"), true);
  assert.equal(isFlagGraduated(res.nextDevFeatures, "onlinePaymentGateway"), false);

  // Even if someone tries to set the flag to false, graduatedFlags keeps it permanently ON
  const resolved = resolveFeatureFlags({
    ...res.nextDevFeatures,
    proTripManifest: false,
  });
  assert.equal(resolved.proTripManifest, true);
});

test("graduateFeatureFlag supports permanently graduating classic system modules (Comunidad, Beneficios, Facturación ARCA)", () => {
  const r1 = graduateFeatureFlag({}, "showCommunity", "FIJAR");
  assert.equal(r1.ok, true);
  assert.equal(r1.nextDevFeatures?.showCommunity, true);
  assert.equal(isFlagGraduated(r1.nextDevFeatures, "showCommunity"), true);

  const r2 = graduateFeatureFlag(r1.nextDevFeatures, "showBenefits", "fijar");
  assert.equal(r2.ok, true);
  assert.equal(r2.nextDevFeatures?.showBenefits, true);
  assert.equal(isFlagGraduated(r2.nextDevFeatures, "showBenefits"), true);

  const r3 = graduateFeatureFlag(r2.nextDevFeatures, "showBilling", "FIJAR");
  assert.equal(r3.ok, true);
  assert.equal(r3.nextDevFeatures?.showBilling, true);
  assert.equal(isFlagGraduated(r3.nextDevFeatures, "showBilling"), true);
  assert.equal(isFlagGraduated(r3.nextDevFeatures, "showCommunity"), true);
});

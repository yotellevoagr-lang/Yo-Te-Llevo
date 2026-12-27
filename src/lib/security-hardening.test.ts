import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  computeAuthoritativeTripPricing,
  isTrustedPaymentLinkUrl,
  verifyMercadoPagoWebhookSignature,
} from "./payment-pricing-server";
import {
  extractCuitFromCertSubject,
  validateAuthorizedCuitAndMode,
  buildArcaIdempotencyKey,
  acquireArcaIdempotencyLock,
  completeArcaIdempotencyLock,
  releaseArcaIdempotencyLock,
} from "./arca-server-guard";
import { buildFECAESolicitar } from "./arca-service";
import {
  sanitizeSafePublicUrl,
  sanitizePublicTombolaLive,
  validatePublicCatalogSnapshot,
  buildPublicCatalogSnapshot,
} from "./public-catalog-schema";
import {
  isPrivateOrReservedIp,
  isHostInAllowlist,
  isSafeUiLinkUrl,
  resolveSafeAppOrigin,
} from "./server-security-utils";
import {
  checkServerRateLimit,
  resetServerRateLimit,
  getTrustedClientIp,
} from "./server-rate-limit";
import {
  isTotpActive,
  hasActiveTwoFactor,
  normalizeTwoFactorConfigForSave,
} from "./two-factor-shared";
import { verifyMetaSignature } from "./whatsapp-bot-utils";
import { isStorageUrl } from "./storage-service";
import { exportWeatherRegistryCsv } from "./weather-service";

describe("Mercado Pago server-authoritative pricing & webhook security", () => {
  it("computes reservation total and deposit strictly from server tour pricing tiers and insurance", () => {
    const result = computeAuthoritativeTripPricing({
      tour: {
        price: 100000,
        currency: "ARS",
        onlineDepositPercent: 30,
        insurance: { active: true, cost: 15000, minAge: 0, maxAge: 99 },
        pricingTiers: [
          { id: "child", name: "Menor", price: 60000, minAge: 2, maxAge: 10 },
        ],
      },
      passengers: [
        { dob: "1990-05-10", hasInsurance: true },
        { dob: "2020-05-10", hasInsurance: true },
      ],
      now: new Date("2026-06-01T00:00:00Z"),
    });

    assert.equal(result.baseSubtotal, 160000);
    assert.equal(result.insuranceSubtotal, 30000);
    assert.equal(result.totalPrice, 190000);
    assert.equal(result.depositPercent, 30);
    assert.equal(result.onlineAmount, 57000);
    assert.equal(result.currency, "ARS");
  });

  it("clamps onlineDepositPercent safely between 10% and 100%", () => {
    const tooLow = computeAuthoritativeTripPricing({
      tour: { price: 100000, currency: "ARS", onlineDepositPercent: 0 },
      passengers: [{}],
    });
    assert.equal(tooLow.depositPercent, 10);
    assert.equal(tooLow.onlineAmount, 10000);

    const tooHigh = computeAuthoritativeTripPricing({
      tour: { price: 100000, currency: "ARS", onlineDepositPercent: 250 },
      passengers: [{}],
    });
    assert.equal(tooHigh.depositPercent, 100);
    assert.equal(tooHigh.onlineAmount, 100000);
  });

  it("allows only HTTPS payment links on trusted provider domains", () => {
    assert.equal(isTrustedPaymentLinkUrl("https://mpago.la/2AbCdEf"), true);
    assert.equal(
      isTrustedPaymentLinkUrl("https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=123"),
      true
    );
    assert.equal(isTrustedPaymentLinkUrl("http://mpago.la/2AbCdEf"), false);
    assert.equal(isTrustedPaymentLinkUrl("https://evil.com/mpago.la"), false);
    assert.equal(isTrustedPaymentLinkUrl("https://mpago.la.evil.com/pay"), false);
    assert.equal(isTrustedPaymentLinkUrl("javascript:alert(1)"), false);
    assert.equal(isTrustedPaymentLinkUrl("https://user:pass@mpago.la/abc"), false);
  });

  it("verifies Mercado Pago x-signature HMAC-SHA256 fail-closed with replay tolerance", () => {
    const secret = "mp-webhook-secret-super-strong-1234";
    const nowSec = 1_750_000_000;
    const dataId = "987654321";
    const reqId = "req-abc-123";
    const manifest = `id:${dataId};request-id:${reqId};ts:${nowSec};`;
    const validHmac = crypto
      .createHmac("sha256", secret)
      .update(manifest)
      .digest("hex");

    const ok = verifyMercadoPagoWebhookSignature({
      xSignatureHeader: `ts=${nowSec},v1=${validHmac}`,
      xRequestIdHeader: reqId,
      dataId,
      webhookSecret: secret,
      nowSec: nowSec + 30,
    });
    assert.equal(ok.ok, true);

    // Reject missing secret (fail-closed)
    const noSecret = verifyMercadoPagoWebhookSignature({
      xSignatureHeader: `ts=${nowSec},v1=${validHmac}`,
      xRequestIdHeader: reqId,
      dataId,
      webhookSecret: "",
      nowSec,
    });
    assert.equal(noSecret.ok, false);

    // Reject tampered signature
    const badHmac = verifyMercadoPagoWebhookSignature({
      xSignatureHeader: `ts=${nowSec},v1=${"0".repeat(64)}`,
      xRequestIdHeader: reqId,
      dataId,
      webhookSecret: secret,
      nowSec,
    });
    assert.equal(badHmac.ok, false);

    // Reject expired signature (older than 15 minutes)
    const expired = verifyMercadoPagoWebhookSignature({
      xSignatureHeader: `ts=${nowSec - 3600},v1=${validHmac}`,
      xRequestIdHeader: reqId,
      dataId,
      webhookSecret: secret,
      nowSec,
    });
    assert.equal(expired.ok, false);
  });
});

describe("ARCA commerce authorization, idempotency, and XML injection defense", () => {
  it("extracts CUIT from X.509 certificate subject and rejects unauthorized CUIT or prod-while-homo", () => {
    assert.equal(
      extractCuitFromCertSubject("CN=YoTeLlevo, serialNumber=CUIT 20301234563, O=Agencia"),
      "20301234563"
    );

    const cfg = {
      cuit: "20301234563",
      mode: "homo" as const,
      puntoVenta: 1,
      certCuit: "20301234563",
    };

    const allowed = validateAuthorizedCuitAndMode({
      requestedCuit: "20-30123456-3",
      requestedMode: "homo",
      config: cfg,
    });
    assert.equal(allowed.ok, true);

    const wrongCuit = validateAuthorizedCuitAndMode({
      requestedCuit: "27201234560",
      requestedMode: "homo",
      config: cfg,
    });
    assert.equal(wrongCuit.ok, false);
    if (!wrongCuit.ok) assert.equal(wrongCuit.status, 403);

    const wrongMode = validateAuthorizedCuitAndMode({
      requestedCuit: "20301234563",
      requestedMode: "prod",
      config: cfg,
    });
    assert.equal(wrongMode.ok, false);
    if (!wrongMode.ok) assert.equal(wrongMode.status, 403);
  });

  it("prevents duplicate ARCA invoice submissions via idempotency locks", async () => {
    const key = buildArcaIdempotencyKey({
      cuit: "20301234563",
      mode: "homo",
      puntoVenta: 1,
      tipoComprobante: 11,
      docTipo: 96,
      docNro: "30123456",
      impTotal: 50000,
      fecha: "20260715",
      reservationId: `res-test-${Date.now()}`,
    });

    const first = await acquireArcaIdempotencyLock(key);
    assert.equal(first.state, "acquired");

    const duplicateInFlight = await acquireArcaIdempotencyLock(key);
    assert.equal(duplicateInFlight.state, "in_progress");

    await completeArcaIdempotencyLock(key, { cae: "75000000000001", voucherNumber: 99 });
    const replay = await acquireArcaIdempotencyLock(key);
    assert.equal(replay.state, "completed");
    if (replay.state === "completed") {
      assert.equal(replay.response.cae, "75000000000001");
    }

    await releaseArcaIdempotencyLock(key);
  });

  it("strips non-digit characters to prevent SOAP XML injection in buildFECAESolicitar", () => {
    const xml = buildFECAESolicitar(
      {
        token: "TOK&<1>",
        sign: "SIG&<2>",
        cuit: "20-30123456-3</Cuit><Evil/>",
      },
      {
        puntoVenta: 1,
        tipoComprobante: 11,
        desde: 42,
        hasta: 42,
        concepto: 2,
        docTipo: 96,
        docNro: "30123456</DocNro><Injected/>",
        fecha: "20260715<x/>",
        impTotal: 15000,
        impNeto: 15000,
        impIVA: 0,
        impTrib: 0,
        impTotConc: 0,
        impOpEx: 0,
        monId: "PES",
        monCotiz: 1,
      }
    );

    assert.ok(!xml.includes("<Evil/>"));
    assert.ok(!xml.includes("<Injected/>"));
    assert.ok(xml.includes("20301234563"));
    assert.ok(xml.includes("30123456"));
    assert.ok(xml.includes("TOK&amp;&lt;1&gt;"));
  });
});

describe("Cloudflare R2 public catalog validation & privacy enforcement", () => {
  it("sanitizes unsafe URLs and tombola broadcast fields", () => {
    assert.equal(sanitizeSafePublicUrl("javascript:alert(1)"), undefined);
    assert.equal(sanitizeSafePublicUrl("https://cdn.example.com/img.png"), "https://cdn.example.com/img.png");
    assert.equal(sanitizeSafePublicUrl("/images/travel/hero.webp"), "/images/travel/hero.webp");

    const tombola = sanitizePublicTombolaLive({
      streamId: "live-1",
      status: "live",
      siteLogoUrl: "javascript:alert(1)",
      prizeImageUrl: "https://cdn.example.com/prize.png",
      winners: [{ rank: 1, ticketNumber: 7, passengerName: "Ana", email: "secret@x.com" }],
    });
    assert.ok(tombola);
    assert.equal((tombola as unknown as Record<string, unknown>).siteLogoUrl, undefined);
    assert.equal((tombola as unknown as Record<string, unknown>).prizeImageUrl, "https://cdn.example.com/prize.png");
    assert.equal(JSON.stringify(tombola).includes("secret@x.com"), false);
  });

  it("rejects incomplete catalog snapshots missing required settings.general or containing private keys", () => {
    const emptySnapshot = buildPublicCatalogSnapshot({
      tours: [],
      flyers: [],
      generalSettings: null,
    });
    const invalidMissing = validatePublicCatalogSnapshot(emptySnapshot, {
      requireGeneralSettings: true,
    });
    assert.equal(invalidMissing.ok, false);

    const validSnapshot = buildPublicCatalogSnapshot({
      tours: [],
      flyers: [],
      generalSettings: { siteName: "YO TE LLEVO" },
    });
    const validResult = validatePublicCatalogSnapshot(validSnapshot, {
      requireGeneralSettings: true,
    });
    assert.equal(validResult.ok, true);

    const leakedSnapshot = {
      ...validSnapshot,
      settings: {
        ...validSnapshot.settings,
        general: {
          ...(validSnapshot.settings.general || {}),
          actionPinHash: "leaked-hash",
        } as unknown as typeof validSnapshot.settings.general,
      },
    };
    const leakedResult = validatePublicCatalogSnapshot(leakedSnapshot);
    assert.equal(leakedResult.ok, false);
  });
});

describe("SSRF defense, UI link validation, rate limiting, 2FA, WhatsApp, Storage, and CSV safety", () => {
  it("blocks private, loopback, link-local, and IPv6 ULA/mapped IP ranges", () => {
    assert.equal(isPrivateOrReservedIp("127.0.0.1"), true);
    assert.equal(isPrivateOrReservedIp("10.0.0.5"), true);
    assert.equal(isPrivateOrReservedIp("169.254.169.254"), true);
    assert.equal(isPrivateOrReservedIp("172.16.5.4"), true);
    assert.equal(isPrivateOrReservedIp("192.168.1.1"), true);
    assert.equal(isPrivateOrReservedIp("::1"), true);
    assert.equal(isPrivateOrReservedIp("fe80::1"), true);
    assert.equal(isPrivateOrReservedIp("::ffff:127.0.0.1"), true);
    assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);
    assert.equal(isHostInAllowlist("firebasestorage.googleapis.com", ["firebasestorage.googleapis.com"]), true);
    assert.equal(isHostInAllowlist("firebasestorage.googleapis.com.evil.com", ["firebasestorage.googleapis.com"]), false);
  });

  it("blocks unsafe UI links and spoofed X-Forwarded-Host origins", () => {
    assert.equal(isSafeUiLinkUrl("/tours"), true);
    assert.equal(isSafeUiLinkUrl("https://wa.me/5491155551234"), true);
    assert.equal(isSafeUiLinkUrl("javascript:alert(1)"), false);
    assert.equal(isSafeUiLinkUrl("//evil.com/phish"), false);
    assert.equal(isSafeUiLinkUrl("/\\evil.com"), false);

    const fakeReq = new Request("https://yotellevo.com.ar/api/test", {
      headers: { "x-forwarded-host": "evil-phisher.com" },
    });
    const origin = resolveSafeAppOrigin(fakeReq);
    assert.equal(origin.includes("evil-phisher.com"), false);
  });

  it("enforces sliding-window rate limits and extracts trusted client IPs", () => {
    const key = `test-rl-${Date.now()}`;
    resetServerRateLimit(key);
    assert.equal(checkServerRateLimit({ key, maxRequests: 2, windowMs: 60_000 }).allowed, true);
    assert.equal(checkServerRateLimit({ key, maxRequests: 2, windowMs: 60_000 }).allowed, true);
    const blocked = checkServerRateLimit({ key, maxRequests: 2, windowMs: 60_000 });
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 1);
    resetServerRateLimit(key);

    const req = new Request("https://yotellevo.com.ar/api/test", {
      headers: {
        "cf-connecting-ip": "203.0.113.10",
        "x-forwarded-for": "1.2.3.4, 203.0.113.10",
      },
    });
    assert.equal(getTrustedClientIp(req), "203.0.113.10");
  });

  it("recognizes server-managed 2FA TOTP without plaintext secret in Firestore profile", () => {
    const serverManagedConfig = {
      enabled: true,
      totpEnabled: true,
      hasBackupCodes: true,
      backupCodesRemaining: 8,
    };
    assert.equal(isTotpActive(serverManagedConfig), true);
    assert.equal(hasActiveTwoFactor(serverManagedConfig), true);

    const normalized = normalizeTwoFactorConfigForSave({
      ...serverManagedConfig,
      secret: "SHOULD_NOT_BE_REQUIRED",
    });
    assert.equal(normalized.totpEnabled, true);
    assert.equal(normalized.enabled, true);
  });

  it("enforces fail-closed Meta WhatsApp webhook signature validation", () => {
    assert.equal(verifyMetaSignature('{"entry":[]}', null, undefined), false);
    assert.equal(verifyMetaSignature('{"entry":[]}', null, ""), false);
    assert.equal(verifyMetaSignature('{"entry":[]}', "sha256=deadbeef", "secret123"), false);
  });

  it("validates Firebase Storage URLs strictly by exact hostname", () => {
    assert.equal(
      isStorageUrl("https://firebasestorage.googleapis.com/v0/b/yo-te-llevo-1021c.appspot.com/o/trips%2Fa.jpg"),
      true
    );
    assert.equal(
      isStorageUrl("https://evil.com/?redirect=firebasestorage.googleapis.com"),
      false
    );
  });

  it("neutralizes spreadsheet formula injection in weather CSV exports", () => {
    const csv = exportWeatherRegistryCsv(
      [
        {
          id: "w1",
          savedAt: "2026-07-10",
          location: {
            id: 1,
            name: "=CMD|' /C calc'!A0",
            country: "Argentina",
            latitude: -34.6,
            longitude: -58.4,
          },
          linkedTourName: "+1+1",
          note: "@SUM(1,2)",
          currentSnapshot: {
            time: "2026-07-10T12:00",
            temperature: 20,
            apparentTemperature: 19,
            humidity: 50,
            windSpeed: 10,
            windDirection: 90,
            windGusts: 15,
            weatherCode: 0,
            isDay: true,
            precipitation: 0,
            rain: 0,
            showers: 0,
            snowfall: 0,
            cloudCover: 10,
            pressureMsl: 1013,
            surfacePressure: 1010,
          },
          summary16d: {
            startDate: "2026-07-10",
            endDate: "2026-07-25",
            daysCount: 16,
            minTemp16d: 10,
            maxTemp16d: 25,
            avgTempMax: 22,
            avgTempMin: 12,
            totalPrecipitationMm: 0,
            rainyDaysCount: 0,
            maxWindKmh: 20,
            maxGustKmh: 30,
            maxUvIndex: 6,
            warmestDay: { date: "2026-07-15", tempMax: 25 },
            coldestDay: { date: "2026-07-12", tempMin: 10 },
            rainiestDay: { date: "2026-07-10", precipitationSum: 0, precipProbabilityMax: 0 },
          },
          dailyPreview: [],
        },
      ],
      "es"
    );

    assert.ok(csv.includes("'=CMD"));
    assert.ok(csv.includes("'+1+1"));
    assert.ok(csv.includes("'@SUM(1,2)"));
  });
});

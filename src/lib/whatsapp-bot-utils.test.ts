import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  buildDeterministicWhatsAppReply,
  buildMetaCloudMessagePayload,
  buildWhatsAppTripCardText,
  normalizeWhatsAppPhone,
  verifyMetaSignature,
  verifyWebhookToken,
  type PublicTourSummary,
} from "./whatsapp-bot-utils";

const SAMPLE_TOURS: PublicTourSummary[] = [
  {
    id: "tour-bari",
    destination: "Bariloche Nieve",
    date: "2026-07-18T12:00:00.000Z",
    price: 420000,
    currency: "ARS",
    days: 7,
    nights: 5,
    category: "nacional",
    departurePoint: "Terminal San Lorenzo",
    departureTime: "20:00 hs",
    availableSeats: 14,
    description: "Bus mix, 5 noches con media pensión y coordinador.",
  },
  {
    id: "tour-tigre",
    destination: "Delta del Tigre",
    date: "2026-06-28T12:00:00.000Z",
    price: 75000,
    currency: "ARS",
    days: 1,
    category: "miniturismo",
  },
];

describe("whatsapp-bot-utils security & phone normalization", () => {
  it("normalizes Argentine and international phone numbers safely", () => {
    assert.equal(normalizeWhatsAppPhone("+54 9 11 5555-1234"), "5491155551234");
    assert.equal(normalizeWhatsAppPhone("11 5555-1234"), "5491155551234");
    assert.equal(normalizeWhatsAppPhone("0341-555-1234"), "5493415551234");
    assert.equal(normalizeWhatsAppPhone("12345"), null);
  });

  it("verifies webhook token and Meta HMAC-SHA256 signatures in constant time", () => {
    assert.equal(verifyWebhookToken("secret-123", "secret-123"), true);
    assert.equal(verifyWebhookToken("wrong", "secret-123"), false);
    assert.equal(verifyWebhookToken("", ""), false);

    const rawBody = JSON.stringify({ object: "whatsapp_business_account" });
    const secret = "my-meta-app-secret";
    const validSig =
      "sha256=" +
      crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");

    assert.equal(verifyMetaSignature(rawBody, validSig, secret), true);
    assert.equal(verifyMetaSignature(rawBody, "sha256=deadbeef", secret), false);
    assert.equal(verifyMetaSignature(rawBody, null, secret), false);
  });
});

describe("whatsapp-bot-utils travel responses & Meta payloads", () => {
  it("responds with interactive welcome menu on greeting", () => {
    const reply = buildDeterministicWhatsAppReply({
      messageText: "Hola!",
      tours: SAMPLE_TOURS,
      boardingPoints: ["Terminal San Lorenzo"],
      appUrl: "https://yotellevo.test",
    });

    assert.equal(reply.intent, "menu");
    assert.ok(reply.buttons && reply.buttons.length === 3);

    const payload = buildMetaCloudMessagePayload("5491155551234", reply) as any;
    assert.equal(payload.type, "interactive");
    assert.equal(payload.interactive.type, "button");
  });

  it("returns full trip card when user asks for a specific destination or taps list row", () => {
    const byText = buildDeterministicWhatsAppReply({
      messageText: "quiero info de bariloche",
      tours: SAMPLE_TOURS,
      boardingPoints: [],
      appUrl: "https://yotellevo.test",
    });
    assert.equal(byText.intent, "tour_detail");
    assert.match(byText.text, /Bariloche Nieve/);
    assert.match(byText.text, /420\.000/);
    assert.match(byText.text, /https:\/\/yotellevo\.test\/booking\/tour-bari/);

    const byInteractive = buildDeterministicWhatsAppReply({
      interactiveId: "tour:tour-tigre",
      tours: SAMPLE_TOURS,
      boardingPoints: [],
      appUrl: "https://yotellevo.test",
    });
    assert.equal(byInteractive.intent, "tour_detail");
    assert.match(byInteractive.text, /Delta del Tigre/);
  });

  it("builds valid Meta interactive list payload when browsing categories", () => {
    const reply = buildDeterministicWhatsAppReply({
      messageText: "miniturismo",
      tours: SAMPLE_TOURS,
      boardingPoints: [],
      appUrl: "https://yotellevo.test",
    });
    assert.equal(reply.intent, "category");
    assert.equal(reply.listRows?.length, 1);

    const payload = buildMetaCloudMessagePayload("5491155551234", reply) as any;
    assert.equal(payload.type, "interactive");
    assert.equal(payload.interactive.type, "list");
    assert.equal(payload.interactive.action.sections[0].rows[0].id, "tour:tour-tigre");
  });

  it("formats trip card respecting config flags", () => {
    const text = buildWhatsAppTripCardText(
      SAMPLE_TOURS[0],
      "https://yotellevo.test",
      { includePrices: false, includeBookingLinks: false }
    );
    assert.doesNotMatch(text, /420\.000/);
    assert.doesNotMatch(text, /booking\/tour-bari/);
  });
});

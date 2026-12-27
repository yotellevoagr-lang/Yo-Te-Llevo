import crypto from "node:crypto";
import type { PricingTier, Tour } from "./types";

export interface AuthoritativePassengerInput {
  dob?: string | Date | { toDate?: () => Date; seconds?: number } | null;
  tierId?: string;
  hasInsurance?: boolean;
}

export interface ComputedTripPricing {
  totalPrice: number;
  onlineAmount: number;
  depositPercent: number;
  currency: "ARS" | "USD";
  paxCount: number;
  baseSubtotal: number;
  insuranceSubtotal: number;
}

const ALLOWED_PAYMENT_LINK_HOSTS = [
  "mercadopago.com",
  "mercadopago.com.ar",
  "mpago.la",
  "link.mercadopago.com.ar",
  "mobbex.com",
  "modo.com.ar",
  "pagos.modo.com.ar",
  "checkout.stripe.com",
  "pay.stripe.com",
  "ualabis.com.ar",
  "pagos.uala.com.ar",
  "nave.galicia.ar",
  "pagar.nave.galicia.ar",
] as const;

export function parseDobToAgeYears(dob: AuthoritativePassengerInput["dob"], now: Date = new Date()): number | null {
  if (!dob) return null;
  let birthDate: Date | null = null;
  if (dob instanceof Date) {
    birthDate = dob;
  } else if (typeof dob === "string") {
    birthDate = new Date(dob);
  } else if (typeof dob === "object") {
    if (typeof dob.toDate === "function") {
      try {
        birthDate = dob.toDate();
      } catch {
        birthDate = null;
      }
    } else if (typeof dob.seconds === "number") {
      birthDate = new Date(dob.seconds * 1000);
    }
  }
  if (!birthDate || Number.isNaN(birthDate.getTime())) return null;
  let age = now.getFullYear() - birthDate.getFullYear();
  const m = now.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birthDate.getDate())) {
    age -= 1;
  }
  return age >= 0 && age <= 130 ? age : null;
}

function resolveUnitPriceForPassenger(
  tour: Pick<Tour, "price" | "pricingTiers">,
  passenger: AuthoritativePassengerInput,
  now: Date
): number {
  const defaultPrice = Math.max(0, Number(tour.price) || 0);
  const tiers: PricingTier[] = Array.isArray(tour.pricingTiers) ? tour.pricingTiers : [];

  if (passenger.tierId) {
    const explicitTier = tiers.find((t) => t.id === passenger.tierId);
    if (explicitTier && Number.isFinite(Number(explicitTier.price)) && Number(explicitTier.price) >= 0) {
      return Number(explicitTier.price);
    }
  }

  const age = parseDobToAgeYears(passenger.dob, now);
  if (age !== null && age < 12) {
    const childTier = tiers.find(
      (t) =>
        t.name.toLowerCase().includes("menor") ||
        t.name.toLowerCase().includes("niñ") ||
        t.name.toLowerCase().includes("child") ||
        (typeof t.maxAge === "number" && age <= t.maxAge)
    );
    if (childTier && Number.isFinite(Number(childTier.price)) && Number(childTier.price) >= 0) {
      return Number(childTier.price);
    }
  }

  return defaultPrice;
}

/**
 * Computes authoritative trip reservation total and online checkout deposit strictly from server Tour data.
 */
export function computeAuthoritativeTripPricing(params: {
  tour: Pick<Tour, "price" | "currency" | "pricingTiers" | "insurance" | "onlineDepositPercent">;
  passengers: AuthoritativePassengerInput[];
  now?: Date;
}): ComputedTripPricing {
  const now = params.now ?? new Date();
  const currency: "ARS" | "USD" = params.tour.currency === "USD" ? "USD" : "ARS";
  const passengers = Array.isArray(params.passengers) && params.passengers.length > 0
    ? params.passengers
    : [{}];

  let baseSubtotal = 0;
  let insuranceSubtotal = 0;
  const insuranceActive = Boolean(params.tour.insurance?.active);
  const insuranceCost = insuranceActive ? Math.max(0, Number(params.tour.insurance?.cost) || 0) : 0;

  for (const pax of passengers) {
    baseSubtotal += resolveUnitPriceForPassenger(params.tour, pax, now);
    if (insuranceActive && pax.hasInsurance) {
      insuranceSubtotal += insuranceCost;
    }
  }

  const totalPrice = Math.round((baseSubtotal + insuranceSubtotal) * 100) / 100;
  const rawPct = Number(params.tour.onlineDepositPercent ?? 100);
  const depositPercent = Number.isFinite(rawPct) ? Math.min(100, Math.max(10, Math.round(rawPct))) : 100;
  const onlineAmount = Math.round(totalPrice * (depositPercent / 100) * 100) / 100;

  return {
    totalPrice,
    onlineAmount,
    depositPercent,
    currency,
    paxCount: passengers.length,
    baseSubtotal: Math.round(baseSubtotal * 100) / 100,
    insuranceSubtotal: Math.round(insuranceSubtotal * 100) / 100,
  };
}

/**
 * Validates that a per-trip custom payment link is an HTTPS URL on a trusted payment provider domain.
 * Never accepts arbitrary browser-supplied links.
 */
export function isTrustedPaymentLinkUrl(raw?: string | null): boolean {
  if (!raw || typeof raw !== "string") return false;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== "443") return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_PAYMENT_LINK_HOSTS.some(
      (allowed) => host === allowed || host.endsWith(`.${allowed}`)
    );
  } catch {
    return false;
  }
}

/**
 * Verifies Mercado Pago's `x-signature` HMAC-SHA256 webhook header.
 * Manifest format (per Mercado Pago docs): `id:<dataId>;request-id:<xRequestId>;ts:<ts>;`
 */
export function verifyMercadoPagoWebhookSignature(params: {
  xSignatureHeader: string | null;
  xRequestIdHeader: string | null;
  dataId: string;
  webhookSecret: string;
  nowSec?: number;
  maxAgeSec?: number;
}): { ok: boolean; reason?: string } {
  const { xSignatureHeader, xRequestIdHeader, dataId, webhookSecret } = params;
  if (!webhookSecret || webhookSecret.trim().length < 8) {
    return { ok: false, reason: "MERCADOPAGO_WEBHOOK_SECRET no configurado." };
  }
  if (!xSignatureHeader || !dataId) {
    return { ok: false, reason: "Faltan encabezados de firma de Mercado Pago." };
  }

  let ts = "";
  let v1 = "";
  for (const segment of xSignatureHeader.split(",")) {
    const [k, ...rest] = segment.split("=");
    const key = (k || "").trim().toLowerCase();
    const val = rest.join("=").trim();
    if (key === "ts") ts = val;
    if (key === "v1") v1 = val;
  }

  if (!ts || !v1 || !/^[a-f0-9]{64}$/i.test(v1)) {
    return { ok: false, reason: "Formato de x-signature inválido." };
  }

  // Optional replay timestamp tolerance (default 15 minutes)
  const tsNum = Number(ts);
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const maxAgeSec = params.maxAgeSec ?? 900;
  if (Number.isFinite(tsNum) && tsNum > 1_000_000_000) {
    const tsSeconds = tsNum > 1e12 ? Math.floor(tsNum / 1000) : tsNum;
    if (Math.abs(nowSec - tsSeconds) > maxAgeSec) {
      return { ok: false, reason: "Firma de webhook expirada." };
    }
  }

  // Build canonical manifest per Mercado Pago spec (only non-empty components included)
  const cleanDataId = String(dataId).trim().toLowerCase();
  const manifestParts: string[] = [];
  if (cleanDataId) manifestParts.push(`id:${cleanDataId};`);
  if (xRequestIdHeader && xRequestIdHeader.trim()) {
    manifestParts.push(`request-id:${xRequestIdHeader.trim()};`);
  }
  manifestParts.push(`ts:${ts};`);
  const manifest = manifestParts.join("");

  const expectedHex = crypto
    .createHmac("sha256", webhookSecret.trim())
    .update(manifest)
    .digest("hex");

  const a = Buffer.from(v1.toLowerCase(), "utf8");
  const b = Buffer.from(expectedHex.toLowerCase(), "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: "Firma HMAC de Mercado Pago inválida." };
  }

  return { ok: true };
}

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Flyer, Tour } from "./types";
import {
  buildClientInquiryText,
  buildSafeFileName,
  buildStaffShareText,
  buildWhatsAppUrl,
  computeStaffFlyerStats,
  filterClientFlyers,
  filterStaffFlyers,
  getDaysUntilExpiration,
  getFlyerStatus,
  isFlyerExpired,
  isFlyerVisibleToClient,
  sortFlyersForDisplay,
} from "./flyers-utils";

const NOW = new Date(2026, 5, 15, 12, 0, 0); // 2026-06-15

function makeTour(overrides: Partial<Tour> = {}): Tour {
  return {
    id: "tour-1",
    destination: "Bariloche",
    date: new Date(2026, 6, 20), // 2026-07-20
    price: 350000,
    currency: "ARS",
    isPublic: true,
    category: "nacional",
    nights: 5,
    ...overrides,
  };
}

function makeFlyer(overrides: Partial<Flyer> = {}): Flyer {
  return {
    id: "flyer-1",
    name: "Invierno en Bariloche",
    url: "https://example.com/flyer.jpg",
    type: "image",
    tourId: "tour-1",
    isGeneralPromotion: false,
    ...overrides,
  };
}

describe("flyers-utils status & visibility", () => {
  it("treats legacy flyers without isActive as active & live when linked tour is public and upcoming", () => {
    const tour = makeTour();
    const flyer = makeFlyer();
    assert.equal(getFlyerStatus(flyer, tour, NOW), "live");
    assert.equal(isFlyerVisibleToClient(flyer, tour, NOW), true);
  });

  it("hides flyers marked inactive", () => {
    const tour = makeTour();
    const flyer = makeFlyer({ isActive: false });
    assert.equal(getFlyerStatus(flyer, tour, NOW), "hidden");
    assert.equal(isFlyerVisibleToClient(flyer, tour, NOW), false);
  });

  it("hides expired flyers while keeping flyers valid through the end of their validUntil date", () => {
    const expiredFlyer = makeFlyer({ tourId: null, isGeneralPromotion: true, validUntil: "2026-06-14" });
    const todayFlyer = makeFlyer({ tourId: null, isGeneralPromotion: true, validUntil: "2026-06-15" });
    assert.equal(isFlyerExpired(expiredFlyer, NOW), true);
    assert.equal(getFlyerStatus(expiredFlyer, null, NOW), "expired");
    assert.equal(isFlyerExpired(todayFlyer, NOW), false);
    assert.equal(getFlyerStatus(todayFlyer, null, NOW), "live");
    assert.equal(getDaysUntilExpiration("2026-06-15", NOW), 0);
    assert.equal(getDaysUntilExpiration("2026-06-18", NOW), 3);
  });

  it("hides flyers linked to private, past, or deleted tours from clients", () => {
    const privateTour = makeTour({ isPublic: false });
    const pastTour = makeTour({ date: new Date(2026, 4, 1) });
    const flyer = makeFlyer();

    assert.equal(getFlyerStatus(flyer, privateTour, NOW), "tour_private");
    assert.equal(getFlyerStatus(flyer, pastTour, NOW), "tour_past");
    assert.equal(getFlyerStatus(flyer, undefined, NOW), "tour_missing");
    assert.equal(isFlyerVisibleToClient(flyer, privateTour, NOW), false);
    assert.equal(isFlyerVisibleToClient(flyer, pastTour, NOW), false);
    assert.equal(isFlyerVisibleToClient(flyer, undefined, NOW), false);
  });
});

describe("flyers-utils filtering, sorting & KPIs", () => {
  const tourMap: Record<string, Tour> = {
    "t-bariloche": makeTour({ id: "t-bariloche", destination: "Bariloche", date: new Date(2026, 7, 10), price: 420000, category: "nacional" }),
    "t-tigre": makeTour({ id: "t-tigre", destination: "Delta del Tigre", date: new Date(2026, 6, 5), price: 65000, category: "miniturismo" }),
    "t-privado": makeTour({ id: "t-privado", destination: "Salida Privada", date: new Date(2026, 7, 1), isPublic: false }),
    "t-pasado": makeTour({ id: "t-pasado", destination: "Mar del Plata Verano", date: new Date(2026, 1, 10), isPublic: true }),
  };

  const flyers: Flyer[] = [
    makeFlyer({ id: "f1", name: "Bariloche Nieve", tourId: "t-bariloche", promoLabel: "Últimos cupos" }),
    makeFlyer({ id: "f2", name: "Escapada Tigre", tourId: "t-tigre", type: "video", isPinned: true }),
    makeFlyer({ id: "f3", name: "Promo 2x1 General", tourId: null, isGeneralPromotion: true, promoLabel: "2x1" }),
    makeFlyer({ id: "f4", name: "Privado", tourId: "t-privado" }),
    makeFlyer({ id: "f5", name: "Pasado", tourId: "t-pasado" }),
    makeFlyer({ id: "f6", name: "Oculto", tourId: "t-bariloche", isActive: false }),
    makeFlyer({ id: "f7", name: "Vencido", tourId: null, isGeneralPromotion: true, validUntil: "2026-06-01" }),
  ];

  it("filters client flyers to only live items and respects categories & search", () => {
    const allClient = filterClientFlyers({ flyers, tourMap, category: "all", now: NOW });
    assert.deepEqual(allClient.map((f) => f.id), ["f2", "f3", "f1"]);

    const videosOnly = filterClientFlyers({ flyers, tourMap, category: "videos", now: NOW });
    assert.deepEqual(videosOnly.map((f) => f.id), ["f2"]);

    const promosOnly = filterClientFlyers({ flyers, tourMap, category: "promo", now: NOW });
    assert.deepEqual(promosOnly.map((f) => f.id), ["f3", "f1"]);

    const searched = filterClientFlyers({ flyers, tourMap, category: "all", query: "bariloche", now: NOW });
    assert.deepEqual(searched.map((f) => f.id), ["f1"]);
  });

  it("sorts flyers by price ascending and soonest departure", () => {
    const live = filterClientFlyers({ flyers, tourMap, category: "all", now: NOW });
    const byPrice = sortFlyersForDisplay(live, tourMap, "price_asc");
    assert.deepEqual(byPrice.map((f) => f.id), ["f2", "f1", "f3"]);

    const bySoonest = sortFlyersForDisplay(live, tourMap, "soonest");
    assert.deepEqual(bySoonest.map((f) => f.id), ["f2", "f1", "f3"]);
  });

  it("computes staff KPIs and staff attention filter accurately", () => {
    const stats = computeStaffFlyerStats(flyers, tourMap, NOW);
    assert.deepEqual(stats, {
      total: 7,
      live: 3,
      hidden: 1,
      attention: 3,
      promos: 3,
      videos: 1,
      pinned: 1,
    });

    const attention = filterStaffFlyers({ flyers, tourMap, filter: "attention", now: NOW });
    assert.deepEqual(
      attention.map((f) => f.id).sort(),
      ["f4", "f5", "f7"]
    );
  });
});

describe("flyers-utils sharing helpers", () => {
  it("builds formatted WhatsApp texts and URLs cleanly", () => {
    const tour = makeTour({ destination: "Cataratas del Iguazú", price: 290000, nights: 4 });
    const flyer = makeFlyer({ name: "Promo Otoño", promoLabel: "Cuotas sin interés", description: "Incluye bus mix y hotel" });

    const staffText = buildStaffShareText(flyer, tour, "https://app.test/flyers?flyer=flyer-1");
    assert.match(staffText, /Cataratas del Iguazú/);
    assert.match(staffText, /Cuotas sin interés/);
    assert.match(staffText, /290\.000/);
    assert.match(staffText, /https:\/\/app\.test\/flyers\?flyer=flyer-1/);

    const clientText = buildClientInquiryText(flyer, tour, "https://app.test/flyers?flyer=flyer-1");
    assert.match(clientText, /Cataratas del Iguazú/);

    const waUrl = buildWhatsAppUrl("+54 9 11-5555-1234", staffText);
    assert.ok(waUrl.startsWith("https://wa.me/5491155551234?text="));

    assert.equal(buildSafeFileName(flyer, tour), "promo-otono.jpg");
  });
});

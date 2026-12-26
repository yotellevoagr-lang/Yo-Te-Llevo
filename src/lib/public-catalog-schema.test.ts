import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPublicCatalogSnapshot,
  isPublicCatalogTarget,
  parseFirestoreRestDocument,
  PUBLIC_CATALOG_CACHE_CONTROL,
  sanitizePublicGeneralSettings,
  sanitizePublicNotification,
  sanitizePublicRaffle,
  sanitizePublicTour,
} from "./public-catalog-schema";

test("PUBLIC_CATALOG_CACHE_CONTROL matches required Cloudflare caching header", () => {
  assert.equal(PUBLIC_CATALOG_CACHE_CONTROL, "public, max-age=60, s-maxage=300");
});

test("sanitizePublicTour strips internal costs, coordinator phone, and excludes non-public/archived tours", () => {
  const privateTour = sanitizePublicTour({
    id: "t-priv",
    destination: "Secreto",
    date: "2026-10-10T00:00:00.000Z",
    price: 100000,
    isPublic: false,
  });
  assert.equal(privateTour, null);

  const archivedTour = sanitizePublicTour({
    id: "t-arch",
    destination: "Pasado",
    date: "2026-10-10T00:00:00.000Z",
    price: 100000,
    isPublic: true,
    isArchived: true,
  });
  assert.equal(archivedTour, null);

  const publicTour = sanitizePublicTour({
    id: "t-1",
    destination: "Bariloche",
    date: "2026-11-15T12:00:00.000Z",
    price: 450000,
    currency: "ARS",
    isPublic: true,
    isFeatured: true,
    costs: {
      hotel: { amount: 180000, currency: "ARS" },
      transport: [{ unitId: 1, category: "vehicles", amount: 90000, currency: "ARS" }],
      extras: [],
    },
    coordinator: "Juan Interno",
    coordinatorPhone: "+5491155551234",
    internalNotes: "No mostrar al cliente",
    transportUnits: [
      {
        id: 1,
        category: "vehicles",
        type: "bus_58",
        count: 1,
        coordinator: "Chofer Privado",
        coordinatorPhone: "5491199999999",
      },
    ],
  });

  assert.ok(publicTour);
  assert.equal(publicTour.id, "t-1");
  assert.equal(publicTour.destination, "Bariloche");
  assert.equal((publicTour as any).costs, undefined);
  assert.equal((publicTour as any).coordinator, undefined);
  assert.equal((publicTour as any).coordinatorPhone, undefined);
  assert.equal((publicTour as any).internalNotes, undefined);
  assert.equal(publicTour.transportUnits?.length, 1);
  assert.equal((publicTour.transportUnits?.[0] as any).coordinator, undefined);
  assert.equal((publicTour.transportUnits?.[0] as any).coordinatorPhone, undefined);
});

test("sanitizePublicGeneralSettings strips admin policies, offlineConfig, employee permissions, and tokens", () => {
  const sanitized = sanitizePublicGeneralSettings({
    logoUrl: "https://cdn.example.com/logo.png",
    mainWhatsappNumber: "+5493415040710",
    contact: {
      email: "hola@yotellevo.com",
      instagram: "https://instagram.com/yotellevo",
    },
    whatsappApiConfig: {
      displayPhoneNumber: "+54 9 341 504-0710",
      accessToken: "EAAG-SECRET-TOKEN",
      verifyToken: "SECRET-VERIFY",
    },
    offlineConfig: {
      authorizedDevices: [{ deviceId: "pc-1", label: "Caja", allowedForEmployees: true }],
    },
    employeeTierPermissions: { common: { canDeleteTrips: false } },
    moduleVisibility: { simplifiedNav: false },
    whatsappTemplates: { bookingConfirmation: "privado" },
    securityPolicies: {
      allowedAdminEmails: ["boss@agency.com"],
      admin: { actionPinHash: "hash-123", twoFactorEnabled: true },
      employees: { allowDeleteReservations: false },
      clients: { allowSelfRegistration: true, allowGoogleAuth: true },
    },
    devFeatures: {
      showCommunity: true,
      showBilling: true,
      groupedAdminSections: false,
      realtimeSeatSelection: true,
      graduatedFlags: ["showCommunity", "showBilling"],
    },
    featureVisibility: {
      communityClients: false,
      communityEmployees: false,
      benefitsClients: true,
      benefitsEmployees: false,
      rafflesClients: false,
      rafflesEmployees: true,
    },
  });

  assert.ok(sanitized);
  assert.equal(sanitized.logoUrl, "https://cdn.example.com/logo.png");
  assert.equal((sanitized as any).offlineConfig, undefined);
  assert.equal((sanitized as any).employeeTierPermissions, undefined);
  assert.equal((sanitized as any).moduleVisibility, undefined);
  assert.equal((sanitized as any).whatsappTemplates, undefined);
  assert.equal((sanitized.whatsappApiConfig as any)?.accessToken, undefined);
  assert.equal(sanitized.whatsappApiConfig?.displayPhoneNumber, "+54 9 341 504-0710");
  assert.equal((sanitized.securityPolicies as any)?.admin, undefined);
  assert.equal((sanitized.securityPolicies as any)?.employees, undefined);
  assert.equal((sanitized.securityPolicies as any)?.allowedAdminEmails, undefined);
  assert.equal(sanitized.securityPolicies?.clients?.allowSelfRegistration, true);
  assert.equal((sanitized.devFeatures as any)?.showBilling, undefined);
  assert.equal((sanitized.devFeatures as any)?.groupedAdminSections, undefined);
  assert.equal(sanitized.devFeatures?.showCommunity, true);
  assert.deepEqual(sanitized.devFeatures?.graduatedFlags, ["showCommunity"]);
  assert.deepEqual(sanitized.featureVisibility, {
    communityClients: false,
    communityEmployees: false,
    benefitsClients: true,
    benefitsEmployees: false,
    rafflesClients: false,
    rafflesEmployees: true,
  });
});

test("sanitizePublicRaffle hides secretCodes, trivia answers, drawSeed, and winner passengerIds", () => {
  assert.equal(sanitizePublicRaffle({ id: "r-draft", status: "draft" }), null);
  assert.equal(sanitizePublicRaffle({ id: "r-cancel", status: "cancelled" }), null);

  const raffle = sanitizePublicRaffle({
    id: "r-1",
    title: "Sorteo Verano",
    description: "Viaje gratis",
    prizeCategory: "trip",
    prizeName: "Mendoza",
    status: "active",
    allowedMethods: ["points", "code", "trivia_question"],
    secretCodes: [{ code: "SUPERSECRETO", ticketsGranted: 5 }],
    triviaQuestion: "¿En qué provincia está Bariloche?",
    triviaAcceptedAnswers: ["Rio Negro", "Río Negro"],
    drawSeed: "private-seed-xyz",
    drawnBy: "admin-uid",
    createdBy: "admin-uid",
    startsAt: "2026-01-01T00:00:00.000Z",
    endsAt: "2026-12-31T00:00:00.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
    winners: [
      {
        rank: 1,
        ticketNumber: 42,
        entryId: "entry-secret",
        passengerId: "pax-uid-secret",
        passengerName: "María G.",
        passengerDniMasked: "***456",
        prizeLabel: "Mendoza",
        drawnAt: "2026-06-01T00:00:00.000Z",
        verificationHash: "abc123",
      },
    ],
  });

  assert.ok(raffle);
  assert.equal(raffle.hasSecretCodes, true);
  assert.equal(raffle.hasTriviaAnswers, true);
  assert.deepEqual(raffle.secretCodes, []);
  assert.deepEqual(raffle.triviaAcceptedAnswers, []);
  assert.equal((raffle as any).drawSeed, undefined);
  assert.equal((raffle as any).drawnBy, undefined);
  assert.equal((raffle as any).createdBy, undefined);
  assert.equal(raffle.winners[0].passengerId, "");
  assert.equal(raffle.winners[0].entryId, "");
  assert.equal(raffle.winners[0].passengerName, "María G.");
});

test("buildPublicCatalogSnapshot filters community posts and benefits strictly to public active records", () => {
  const snapshot = buildPublicCatalogSnapshot({
    communityPosts: [
      {
        id: "p-pub",
        content: "Hola comunidad!",
        status: "active",
        visibility: "public",
        createdBy: { uid: "admin-uid-999", role: "admin", name: "Equipo YTL" },
        createdAt: "2026-05-01T10:00:00.000Z",
      },
      {
        id: "p-reg",
        content: "Solo registrados",
        status: "active",
        visibility: "registered",
        createdBy: { uid: "admin-uid-999", role: "admin", name: "Equipo YTL" },
        createdAt: "2026-05-02T10:00:00.000Z",
      },
      {
        id: "p-arch",
        content: "Archivado",
        status: "archived",
        visibility: "public",
        createdBy: { uid: "admin-uid-999", role: "admin", name: "Equipo YTL" },
        createdAt: "2026-05-03T10:00:00.000Z",
      },
    ],
    benefits: [
      {
        id: "b-pub",
        code: "VERANO10",
        title: "10% OFF",
        description: "Promo pública",
        discountType: "percentage",
        discountValue: 10,
        status: "active",
        visibilityScope: "public",
        eligibleAudience: "all",
        selectedPassengerIds: ["uid-1", "uid-2"],
        validFrom: "2026-01-01T00:00:00.000Z",
        validUntil: "2026-12-31T00:00:00.000Z",
      },
      {
        id: "b-priv",
        code: "VIP50",
        title: "Solo VIP",
        description: "Privado",
        discountType: "percentage",
        discountValue: 50,
        status: "active",
        visibilityScope: "private",
        eligibleAudience: "selected",
        selectedPassengerIds: ["uid-1"],
      },
    ],
  });

  assert.equal(snapshot.communityPosts.length, 1);
  assert.equal(snapshot.communityPosts[0].id, "p-pub");
  assert.equal(snapshot.communityPosts[0].createdBy.uid, "");
  assert.equal(snapshot.benefits.length, 1);
  assert.equal(snapshot.benefits[0].code, "VERANO10");
  assert.equal((snapshot.benefits[0] as any).selectedPassengerIds, undefined);
});

test("parseFirestoreRestDocument converts REST field types accurately", () => {
  const parsed = parseFirestoreRestDocument({
    name: "projects/yo-te-llevo-1021c/databases/(default)/documents/tours/tour-abc",
    fields: {
      destination: { stringValue: "Cataratas" },
      price: { integerValue: "250000" },
      rating: { doubleValue: 4.9 },
      isPublic: { booleanValue: true },
      date: { timestampValue: "2026-09-20T03:00:00Z" },
      tags: {
        arrayValue: {
          values: [{ stringValue: "naturaleza" }, { stringValue: "norte" }],
        },
      },
      meta: {
        mapValue: {
          fields: {
            nested: { stringValue: "ok" },
            empty: { nullValue: null },
          },
        },
      },
    },
  });

  assert.deepEqual(parsed, {
    id: "tour-abc",
    destination: "Cataratas",
    price: 250000,
    rating: 4.9,
    isPublic: true,
    date: "2026-09-20T03:00:00Z",
    tags: ["naturaleza", "norte"],
    meta: { nested: "ok", empty: null },
  });
});

test("isPublicCatalogTarget allows only public collections and public settings documents", () => {
  assert.equal(isPublicCatalogTarget("tours"), true);
  assert.equal(isPublicCatalogTarget("flyers"), true);
  assert.equal(isPublicCatalogTarget("community_posts"), true);
  assert.equal(isPublicCatalogTarget("raffles"), true);
  assert.equal(isPublicCatalogTarget("settings", "general"), true);
  assert.equal(isPublicCatalogTarget("settings", "layouts"), true);
  assert.equal(isPublicCatalogTarget("settings", "tombola_live"), true);

  // Private collections & settings must ALWAYS return false
  assert.equal(isPublicCatalogTarget("reservations"), false);
  assert.equal(isPublicCatalogTarget("passengers"), false);
  assert.equal(isPublicCatalogTarget("employees"), false);
  assert.equal(isPublicCatalogTarget("sellers"), false);
  assert.equal(isPublicCatalogTarget("admin"), false);
  assert.equal(isPublicCatalogTarget("arca_invoices"), false);
  assert.equal(isPublicCatalogTarget("settings", "arca"), false);
  assert.equal(isPublicCatalogTarget("settings", "commissions"), false);
  assert.equal(isPublicCatalogTarget("settings", "domains"), false);
});

test("sanitizePublicNotification keeps only clients/all announcements and strips createdBy", () => {
  assert.equal(
    sanitizePublicNotification({
      id: "n-admin",
      target: "admin",
      title: "Solo admin",
      description: "Dato interno",
    }),
    null
  );
  assert.equal(
    sanitizePublicNotification({
      id: "n-emp",
      target: "employees",
      title: "Solo empleados",
      description: "Interno",
    }),
    null
  );
  assert.equal(
    sanitizePublicNotification({
      id: "n-staff",
      target: "all_staff",
      title: "Solo staff",
      description: "Interno",
    }),
    null
  );

  const clientNotif = sanitizePublicNotification({
    id: "n-cli",
    target: "clients",
    category: "promo",
    priority: "high",
    title: "Promo Primavera",
    description: "20% OFF en salidas seleccionadas",
    href: "/tours",
    actionLabel: "Ver viajes",
    createdBy: "admin@interno.com",
    createdAt: "2026-09-01T12:00:00.000Z",
  });

  assert.ok(clientNotif);
  assert.equal(clientNotif.id, "n-cli");
  assert.equal(clientNotif.target, "clients");
  assert.equal((clientNotif as any).createdBy, undefined);

  const snap = buildPublicCatalogSnapshot({
    notifications: [
      { id: "n-1", target: "all", title: "Aviso general", description: "Hola" },
      { id: "n-2", target: "admin", title: "Privado", description: "Secreto" },
    ],
  });
  assert.equal(snap.notifications.length, 1);
  assert.equal(snap.notifications[0].id, "n-1");
});


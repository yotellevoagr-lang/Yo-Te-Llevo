import type {
  Benefit,
  BoardingPoint,
  ChatbotNode,
  CommunityPost,
  CustomLayoutConfig,
  Flyer,
  GeneralSettings,
  GeoSettings,
  LayoutCategory,
  Pension,
  Raffle,
  RoomType,
  Tour,
  TravelPointsConfig,
} from "./types";
import type { LiveBroadcastState } from "./tombola-live-utils";
import type { ManualNotificationDoc } from "./notifications-utils";

export const PUBLIC_CATALOG_SCHEMA_VERSION = 1;
export const PUBLIC_CATALOG_CACHE_CONTROL = "public, max-age=60, s-maxage=300";
export const DEFAULT_R2_CATALOG_KEY = "catalogo.json";

export type PublicCatalogCollectionName =
  | "tours"
  | "flyers"
  | "boarding_points"
  | "pensions"
  | "room_types"
  | "chatbot_flows"
  | "community_posts"
  | "benefits"
  | "raffles"
  | "notifications";

export const PUBLIC_CATALOG_COLLECTIONS: readonly PublicCatalogCollectionName[] = [
  "tours",
  "flyers",
  "boarding_points",
  "pensions",
  "room_types",
  "chatbot_flows",
  "community_posts",
  "benefits",
  "raffles",
  "notifications",
] as const;

export const PUBLIC_CATALOG_SETTINGS_DOCS = [
  "general",
  "layouts",
  "geo",
  "raffle_points",
  "tombola_live",
] as const;

export type PublicCatalogSettingsDocId = (typeof PUBLIC_CATALOG_SETTINGS_DOCS)[number];

const PUBLIC_COLLECTION_SET = new Set<string>(PUBLIC_CATALOG_COLLECTIONS);
const PUBLIC_SETTINGS_DOC_SET = new Set<string>(PUBLIC_CATALOG_SETTINGS_DOCS);

/**
 * Returns true ONLY when a Firestore write/delete affects data mirrored inside `catalogo.json`.
 * Guarantees private collections (`reservations`, `passengers`, `employees`, `sellers`, `admin`, etc.)
 * never trigger unnecessary catalog republishing.
 */
export function isPublicCatalogTarget(collectionName: string, docId?: string): boolean {
  if (PUBLIC_COLLECTION_SET.has(collectionName)) {
    return true;
  }
  if (collectionName === "settings" && docId && PUBLIC_SETTINGS_DOC_SET.has(docId)) {
    return true;
  }
  return false;
}

export type SerializedTour = Omit<Tour, "date" | "costs" | "coordinator" | "coordinatorPhone"> & {
  date: string;
};

export type SerializedFlyer = Omit<Flyer, "createdBy">;

export type SerializedCommunityPost = Omit<CommunityPost, "createdAt" | "updatedAt" | "createdBy"> & {
  createdBy: {
    uid: string;
    role: "admin" | "employee";
    name: string;
  };
  createdAt: string;
  updatedAt: string;
};

export type SerializedBenefit = Omit<
  Benefit,
  "validFrom" | "validUntil" | "createdAt" | "selectedPassengerIds" | "createdBy"
> & {
  validFrom: string;
  validUntil: string;
  createdAt: string;
};

export type SerializedRaffle = Omit<
  Raffle,
  | "startsAt"
  | "endsAt"
  | "drawScheduledAt"
  | "drawnAt"
  | "createdAt"
  | "updatedAt"
  | "drawSeed"
  | "drawnBy"
  | "createdBy"
  | "winners"
> & {
  startsAt: string;
  endsAt: string;
  drawScheduledAt?: string;
  drawnAt?: string;
  createdAt: string;
  updatedAt?: string;
  hasSecretCodes: boolean;
  hasTriviaAnswers: boolean;
  winners: Array<{
    rank: number;
    ticketNumber: number;
    entryId: string;
    passengerId: string;
    passengerName: string;
    passengerDniMasked?: string;
    prizeLabel: string;
    drawnAt: string;
    verificationHash: string;
    isAlternate?: boolean;
  }>;
};

export interface PublicTripAvailabilitySummary {
  occupiedCount: number;
  capacity: number;
  available: number;
}

export interface PublicCatalogSnapshot {
  version: number;
  generatedAt: string;
  tours: SerializedTour[];
  flyers: SerializedFlyer[];
  boardingPoints: BoardingPoint[];
  pensions: Pension[];
  roomTypes: RoomType[];
  chatbotFlows: ChatbotNode[];
  communityPosts: SerializedCommunityPost[];
  benefits: SerializedBenefit[];
  raffles: SerializedRaffle[];
  notifications: ManualNotificationDoc[];
  tripAvailability?: Record<string, PublicTripAvailabilitySummary>;
  settings: {
    general: GeneralSettings | null;
    layouts: Record<LayoutCategory, Record<string, CustomLayoutConfig>> | null;
    geo: GeoSettings | null;
    travelPointsConfig: TravelPointsConfig | null;
    tombolaLive: LiveBroadcastState | null;
  };
}

export interface RawPublicCatalogInput {
  tours?: Record<string, any>[];
  flyers?: Record<string, any>[];
  boardingPoints?: Record<string, any>[];
  pensions?: Record<string, any>[];
  roomTypes?: Record<string, any>[];
  chatbotFlows?: Record<string, any>[];
  communityPosts?: Record<string, any>[];
  benefits?: Record<string, any>[];
  raffles?: Record<string, any>[];
  notifications?: Record<string, any>[];
  tripAvailability?: Record<string, PublicTripAvailabilitySummary>;
  generalSettings?: Record<string, any> | null;
  layoutsSettings?: Record<string, any> | null;
  geoSettings?: Record<string, any> | null;
  travelPointsConfig?: Record<string, any> | null;
  tombolaLive?: Record<string, any> | null;
  generatedAt?: string;
}

export function toIsoStringSafe(value: unknown, fallbackIso?: string): string {
  if (!value) return fallbackIso ?? new Date(0).toISOString();
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? (fallbackIso ?? new Date(0).toISOString()) : value.toISOString();
  }
  if (typeof value === "object" && value !== null) {
    const obj = value as Record<string, unknown>;
    if (typeof obj.toDate === "function") {
      try {
        const d = (obj.toDate as () => Date)();
        if (d instanceof Date && !Number.isNaN(d.getTime())) return d.toISOString();
      } catch {
        // fall through
      }
    }
    if (typeof obj.__ytlDate === "string") {
      const d = new Date(obj.__ytlDate);
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    }
    if (typeof obj.seconds === "number") {
      const d = new Date(obj.seconds * 1000);
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    }
  }
  if (typeof value === "string" || typeof value === "number") {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return fallbackIso ?? new Date(0).toISOString();
}

function asOptionalString(v: unknown): string | undefined {
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

function asOptionalNumber(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function asOptionalBoolean(v: unknown): boolean | undefined {
  return typeof v === "boolean" ? v : undefined;
}

/**
 * Strict allowlist sanitizer for a single public Tour.
 * Returns null if the tour is private or archived.
 * Explicitly strips agency costs, internal notes, coordinator phone/name, and any unknown private fields.
 */
export function sanitizePublicTour(raw: Record<string, any>): SerializedTour | null {
  if (!raw || typeof raw !== "object") return null;
  if (raw.isPublic !== true || raw.isArchived === true) return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!id) return null;

  const gallery = Array.isArray(raw.gallery)
    ? raw.gallery
        .filter((g: any) => g && typeof g.url === "string" && g.url.trim().length > 0)
        .map((g: any, idx: number) => ({
          id: typeof g.id === "string" && g.id ? g.id : `media-${idx}`,
          url: String(g.url),
          type: (g.type === "video" ? "video" : "image") as "image" | "video",
        }))
    : undefined;

  const pricingTiers = Array.isArray(raw.pricingTiers)
    ? raw.pricingTiers
        .filter((pt: any) => pt && typeof pt.name === "string")
        .map((pt: any, idx: number) => ({
          id: typeof pt.id === "string" && pt.id ? pt.id : `tier-${idx}`,
          name: String(pt.name),
          price: Number(pt.price) || 0,
          ...(pt.currency === "USD" || pt.currency === "ARS" ? { currency: pt.currency } : {}),
          ...(asOptionalNumber(pt.minAge) !== undefined ? { minAge: asOptionalNumber(pt.minAge) } : {}),
          ...(asOptionalNumber(pt.maxAge) !== undefined ? { maxAge: asOptionalNumber(pt.maxAge) } : {}),
        }))
    : undefined;

  // Strip coordinator & coordinatorPhone from transport units
  const transportUnits = Array.isArray(raw.transportUnits)
    ? raw.transportUnits
        .filter((u: any) => u && typeof u.category === "string" && typeof u.type === "string")
        .map((u: any, idx: number) => ({
          id: Number(u.id) || idx + 1,
          category: u.category as LayoutCategory,
          type: String(u.type),
          count: Math.max(1, Number(u.count) || 1),
        }))
    : undefined;

  const insurance =
    raw.insurance && typeof raw.insurance === "object"
      ? {
          active: Boolean(raw.insurance.active),
          cost: Number(raw.insurance.cost) || 0,
          minAge: Number(raw.insurance.minAge) || 0,
          maxAge: Number(raw.insurance.maxAge) || 99,
        }
      : undefined;

  const tags = Array.isArray(raw.tags)
    ? raw.tags.filter((t: unknown): t is string => typeof t === "string" && t.trim().length > 0)
    : undefined;

  const rawMapLoc = raw.mapLocation;
  const mapLocation =
    rawMapLoc &&
    typeof rawMapLoc === "object" &&
    typeof rawMapLoc.lat === "number" &&
    Number.isFinite(rawMapLoc.lat) &&
    rawMapLoc.lat >= -90 &&
    rawMapLoc.lat <= 90 &&
    typeof rawMapLoc.lng === "number" &&
    Number.isFinite(rawMapLoc.lng) &&
    rawMapLoc.lng >= -180 &&
    rawMapLoc.lng <= 180
      ? {
          lat: Number(rawMapLoc.lat.toFixed(6)),
          lng: Number(rawMapLoc.lng.toFixed(6)),
          ...(typeof rawMapLoc.label === "string" && rawMapLoc.label.trim()
            ? { label: rawMapLoc.label.trim().slice(0, 120) }
            : {}),
        }
      : undefined;

  return {
    id,
    destination: String(raw.destination || "Sin destino"),
    ...(mapLocation ? { mapLocation } : {}),
    date: toIsoStringSafe(raw.date),
    price: Number(raw.price) || 0,
    currency: raw.currency === "USD" ? "USD" : "ARS",
    ...(raw.category === "miniturismo" || raw.category === "nacional" || raw.category === "internacional"
      ? { category: raw.category }
      : {}),
    isPublic: true,
    ...(asOptionalBoolean(raw.isFeatured) !== undefined ? { isFeatured: Boolean(raw.isFeatured) } : {}),
    ...(asOptionalBoolean(raw.showAsPopup) !== undefined ? { showAsPopup: Boolean(raw.showAsPopup) } : {}),
    ...(tags && tags.length > 0 ? { tags } : {}),
    ...(asOptionalString(raw.backgroundImage) ? { backgroundImage: raw.backgroundImage } : {}),
    ...(gallery && gallery.length > 0 ? { gallery } : {}),
    ...(asOptionalString(raw.description) ? { description: raw.description } : {}),
    ...(asOptionalString(raw.origin) ? { origin: raw.origin } : {}),
    ...(asOptionalNumber(raw.days) !== undefined ? { days: asOptionalNumber(raw.days) } : {}),
    ...(asOptionalNumber(raw.nights) !== undefined ? { nights: asOptionalNumber(raw.nights) } : {}),
    ...(asOptionalString(raw.departurePoint) ? { departurePoint: raw.departurePoint } : {}),
    ...(asOptionalString(raw.platform) ? { platform: raw.platform } : {}),
    ...(asOptionalString(raw.presentationTime) ? { presentationTime: raw.presentationTime } : {}),
    ...(asOptionalString(raw.departureTime) ? { departureTime: raw.departureTime } : {}),
    ...(asOptionalString(raw.bus) ? { bus: raw.bus } : {}),
    ...(asOptionalString(raw.roomType) ? { roomType: raw.roomType } : {}),
    ...(insurance ? { insurance } : {}),
    ...(pricingTiers && pricingTiers.length > 0 ? { pricingTiers } : {}),
    ...(asOptionalString(raw.observations) ? { observations: raw.observations } : {}),
    ...(asOptionalString(raw.cancellationPolicy) ? { cancellationPolicy: raw.cancellationPolicy } : {}),
    ...(transportUnits && transportUnits.length > 0 ? { transportUnits } : {}),
    ...(asOptionalBoolean(raw.allowClientSeatSelection) !== undefined
      ? { allowClientSeatSelection: Boolean(raw.allowClientSeatSelection) }
      : {}),
    ...(asOptionalBoolean(raw.enableOnlinePayment) !== undefined
      ? { enableOnlinePayment: Boolean(raw.enableOnlinePayment) }
      : {}),
    ...(asOptionalNumber(raw.onlineDepositPercent) !== undefined
      ? { onlineDepositPercent: asOptionalNumber(raw.onlineDepositPercent) }
      : {}),
    ...(asOptionalString(raw.onlinePaymentLink) ? { onlinePaymentLink: raw.onlinePaymentLink } : {}),
  };
}

/**
 * Strict allowlist sanitizer for active public Flyers.
 */
export function sanitizePublicFlyer(raw: Record<string, any>): SerializedFlyer | null {
  if (!raw || typeof raw !== "object") return null;
  if (raw.isActive === false) return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const url = typeof raw.url === "string" ? raw.url.trim() : "";
  if (!id || !url) return null;

  return {
    id,
    name: String(raw.name || ""),
    url,
    type: raw.type === "video" ? "video" : "image",
    tourId: typeof raw.tourId === "string" && raw.tourId.trim().length > 0 ? raw.tourId : null,
    isGeneralPromotion: Boolean(raw.isGeneralPromotion),
    ...(asOptionalString(raw.description) ? { description: raw.description } : {}),
    ...(asOptionalString(raw.promoLabel) ? { promoLabel: raw.promoLabel } : {}),
    isActive: true,
    ...(asOptionalBoolean(raw.isPinned) !== undefined ? { isPinned: Boolean(raw.isPinned) } : {}),
    ...(asOptionalNumber(raw.order) !== undefined ? { order: asOptionalNumber(raw.order) } : {}),
    ...(raw.validUntil === null || typeof raw.validUntil === "string" ? { validUntil: raw.validUntil } : {}),
    ...(asOptionalString(raw.ctaLabel) ? { ctaLabel: raw.ctaLabel } : {}),
    ...(raw.createdAt ? { createdAt: toIsoStringSafe(raw.createdAt) } : {}),
    ...(raw.updatedAt ? { updatedAt: toIsoStringSafe(raw.updatedAt) } : {}),
  };
}

/**
 * Strict allowlist sanitizer for `settings/general`.
 * Explicitly strips: offlineConfig, employeeTierPermissions, moduleVisibility, whatsappTemplates,
 * internal admin/employee security policies, actionPinHash, allowedAdminEmails, whatsapp tokens/keys, etc.
 */
export function sanitizePublicGeneralSettings(
  raw: Record<string, any> | null | undefined
): GeneralSettings | null {
  if (!raw || typeof raw !== "object") return null;

  const contact =
    raw.contact && typeof raw.contact === "object"
      ? {
          ...(asOptionalString(raw.contact.address) ? { address: raw.contact.address } : {}),
          ...(asOptionalString(raw.contact.addressLink) ? { addressLink: raw.contact.addressLink } : {}),
          ...(asOptionalString(raw.contact.phone) ? { phone: raw.contact.phone } : {}),
          ...(asOptionalString(raw.contact.emergencyPhone)
            ? { emergencyPhone: raw.contact.emergencyPhone }
            : {}),
          ...(asOptionalString(raw.contact.email) ? { email: raw.contact.email } : {}),
          ...(asOptionalString(raw.contact.supportEmail) ? { supportEmail: raw.contact.supportEmail } : {}),
          ...(asOptionalString(raw.contact.hours) ? { hours: raw.contact.hours } : {}),
          ...(asOptionalString(raw.contact.instagram) ? { instagram: raw.contact.instagram } : {}),
          ...(asOptionalString(raw.contact.facebook) ? { facebook: raw.contact.facebook } : {}),
          ...(asOptionalString(raw.contact.tiktok) ? { tiktok: raw.contact.tiktok } : {}),
          ...(asOptionalString(raw.contact.youtube) ? { youtube: raw.contact.youtube } : {}),
          ...(asOptionalString(raw.contact.whatsappChannel)
            ? { whatsappChannel: raw.contact.whatsappChannel }
            : {}),
          ...(asOptionalString(raw.contact.legajoEvyt) ? { legajoEvyt: raw.contact.legajoEvyt } : {}),
          ...(asOptionalString(raw.contact.website) ? { website: raw.contact.website } : {}),
        }
      : undefined;

  const bookingDefaults =
    raw.bookingDefaults && typeof raw.bookingDefaults === "object"
      ? {
          ...(asOptionalBoolean(raw.bookingDefaults.customPaymentParamsEnabled) !== undefined
            ? { customPaymentParamsEnabled: Boolean(raw.bookingDefaults.customPaymentParamsEnabled) }
            : {}),
          ...(raw.bookingDefaults.defaultCurrency === "USD" || raw.bookingDefaults.defaultCurrency === "ARS"
            ? { defaultCurrency: raw.bookingDefaults.defaultCurrency }
            : {}),
          ...(asOptionalNumber(raw.bookingDefaults.defaultDepositPercent) !== undefined
            ? { defaultDepositPercent: asOptionalNumber(raw.bookingDefaults.defaultDepositPercent) }
            : {}),
          ...(asOptionalNumber(raw.bookingDefaults.maxInstallments) !== undefined
            ? { maxInstallments: asOptionalNumber(raw.bookingDefaults.maxInstallments) }
            : {}),
          ...(asOptionalNumber(raw.bookingDefaults.minAgeWithoutAdult) !== undefined
            ? { minAgeWithoutAdult: asOptionalNumber(raw.bookingDefaults.minAgeWithoutAdult) }
            : {}),
          ...(asOptionalBoolean(raw.bookingDefaults.allowDirectBooking) !== undefined
            ? { allowDirectBooking: Boolean(raw.bookingDefaults.allowDirectBooking) }
            : {}),
          ...(asOptionalBoolean(raw.bookingDefaults.requireDniForBooking) !== undefined
            ? { requireDniForBooking: Boolean(raw.bookingDefaults.requireDniForBooking) }
            : {}),
          ...(asOptionalString(raw.bookingDefaults.whatsappWelcomeTemplate)
            ? { whatsappWelcomeTemplate: raw.bookingDefaults.whatsappWelcomeTemplate }
            : {}),
          ...(asOptionalBoolean(raw.bookingDefaults.maintenanceMode) !== undefined
            ? { maintenanceMode: Boolean(raw.bookingDefaults.maintenanceMode) }
            : {}),
          ...(asOptionalString(raw.bookingDefaults.maintenanceMessage)
            ? { maintenanceMessage: raw.bookingDefaults.maintenanceMessage }
            : {}),
        }
      : undefined;

  const publicGraduatedFlags = Array.isArray(raw.devFeatures?.graduatedFlags)
    ? raw.devFeatures.graduatedFlags.filter((f: unknown): f is string =>
        typeof f === "string" &&
        ["showCommunity", "showBenefits", "realtimeSeatSelection", "onlinePaymentGateway"].includes(f)
      )
    : undefined;

  const devFeatures =
    raw.devFeatures && typeof raw.devFeatures === "object"
      ? {
          ...(asOptionalBoolean(raw.devFeatures.showCommunity) !== undefined
            ? { showCommunity: Boolean(raw.devFeatures.showCommunity) }
            : {}),
          ...(asOptionalBoolean(raw.devFeatures.showBenefits) !== undefined
            ? { showBenefits: Boolean(raw.devFeatures.showBenefits) }
            : {}),
          ...(asOptionalBoolean(raw.devFeatures.realtimeSeatSelection) !== undefined
            ? { realtimeSeatSelection: Boolean(raw.devFeatures.realtimeSeatSelection) }
            : {}),
          ...(asOptionalBoolean(raw.devFeatures.onlinePaymentGateway) !== undefined
            ? { onlinePaymentGateway: Boolean(raw.devFeatures.onlinePaymentGateway) }
            : {}),
          ...(publicGraduatedFlags && publicGraduatedFlags.length > 0
            ? { graduatedFlags: publicGraduatedFlags }
            : {}),
        }
      : undefined;

  const featureVisibility =
    raw.featureVisibility && typeof raw.featureVisibility === "object"
      ? {
          ...(asOptionalBoolean(raw.featureVisibility.communityClients) !== undefined
            ? { communityClients: Boolean(raw.featureVisibility.communityClients) }
            : {}),
          ...(asOptionalBoolean(raw.featureVisibility.communityEmployees) !== undefined
            ? { communityEmployees: Boolean(raw.featureVisibility.communityEmployees) }
            : {}),
          ...(asOptionalBoolean(raw.featureVisibility.benefitsClients) !== undefined
            ? { benefitsClients: Boolean(raw.featureVisibility.benefitsClients) }
            : {}),
          ...(asOptionalBoolean(raw.featureVisibility.benefitsEmployees) !== undefined
            ? { benefitsEmployees: Boolean(raw.featureVisibility.benefitsEmployees) }
            : {}),
          ...(asOptionalBoolean(raw.featureVisibility.rafflesClients) !== undefined
            ? { rafflesClients: Boolean(raw.featureVisibility.rafflesClients) }
            : {}),
          ...(asOptionalBoolean(raw.featureVisibility.rafflesEmployees) !== undefined
            ? { rafflesEmployees: Boolean(raw.featureVisibility.rafflesEmployees) }
            : {}),
        }
      : undefined;

  const clientSecurity =
    raw.securityPolicies?.clients && typeof raw.securityPolicies.clients === "object"
      ? {
          clients: {
            ...(asOptionalBoolean(raw.securityPolicies.clients.allowSelfRegistration) !== undefined
              ? { allowSelfRegistration: Boolean(raw.securityPolicies.clients.allowSelfRegistration) }
              : {}),
            ...(asOptionalBoolean(raw.securityPolicies.clients.allowGoogleAuth) !== undefined
              ? { allowGoogleAuth: Boolean(raw.securityPolicies.clients.allowGoogleAuth) }
              : {}),
            ...(asOptionalBoolean(raw.securityPolicies.clients.requireStrongPasswords) !== undefined
              ? { requireStrongPasswords: Boolean(raw.securityPolicies.clients.requireStrongPasswords) }
              : {}),
            ...(asOptionalNumber(raw.securityPolicies.clients.minPasswordLength) !== undefined
              ? { minPasswordLength: asOptionalNumber(raw.securityPolicies.clients.minPasswordLength) }
              : {}),
            ...(asOptionalNumber(raw.securityPolicies.clients.sessionTimeoutMinutes) !== undefined
              ? {
                  sessionTimeoutMinutes: asOptionalNumber(
                    raw.securityPolicies.clients.sessionTimeoutMinutes
                  ),
                }
              : {}),
            ...(asOptionalBoolean(raw.securityPolicies.clients.allowDniEditInProfile) !== undefined
              ? { allowDniEditInProfile: Boolean(raw.securityPolicies.clients.allowDniEditInProfile) }
              : {}),
            ...(asOptionalBoolean(raw.securityPolicies.clients.maskPiiOnPublicTickets) !== undefined
              ? { maskPiiOnPublicTickets: Boolean(raw.securityPolicies.clients.maskPiiOnPublicTickets) }
              : {}),
            ...(asOptionalBoolean(raw.securityPolicies.clients.allowSelfCancelBooking) !== undefined
              ? { allowSelfCancelBooking: Boolean(raw.securityPolicies.clients.allowSelfCancelBooking) }
              : {}),
          },
        }
      : undefined;

  const whatsappApiConfig =
    raw.whatsappApiConfig &&
    typeof raw.whatsappApiConfig === "object" &&
    asOptionalString(raw.whatsappApiConfig.displayPhoneNumber)
      ? { displayPhoneNumber: String(raw.whatsappApiConfig.displayPhoneNumber) }
      : undefined;

  const fallbackCarouselImages = Array.isArray(raw.fallbackCarouselImages)
    ? raw.fallbackCarouselImages
        .filter((img: any) => img && typeof img.url === "string" && img.url.trim().length > 0)
        .map((img: any, idx: number) => ({
          id: typeof img.id === "string" && img.id ? img.id : `slide-${idx}`,
          url: String(img.url),
          ...(asOptionalString(img.title) ? { title: img.title } : {}),
          ...(asOptionalString(img.subtitle) ? { subtitle: img.subtitle } : {}),
          ...(asOptionalString(img.linkUrl) ? { linkUrl: img.linkUrl } : {}),
        }))
    : undefined;

  const themeColors =
    raw.themeColors && typeof raw.themeColors === "object"
      ? {
          ...(asOptionalString(raw.themeColors.primaryHex)
            ? { primaryHex: raw.themeColors.primaryHex }
            : {}),
          ...(asOptionalString(raw.themeColors.darkPrimaryHex)
            ? { darkPrimaryHex: raw.themeColors.darkPrimaryHex }
            : {}),
        }
      : undefined;

  const announcementBanner =
    raw.announcementBanner && typeof raw.announcementBanner === "object"
      ? {
          enabled: Boolean(raw.announcementBanner.enabled),
          ...(asOptionalString(raw.announcementBanner.text) ? { text: raw.announcementBanner.text } : {}),
          ...(asOptionalString(raw.announcementBanner.bgColor)
            ? { bgColor: raw.announcementBanner.bgColor }
            : {}),
          ...(asOptionalString(raw.announcementBanner.textColor)
            ? { textColor: raw.announcementBanner.textColor }
            : {}),
          ...(asOptionalString(raw.announcementBanner.linkUrl)
            ? { linkUrl: raw.announcementBanner.linkUrl }
            : {}),
        }
      : undefined;

  const seo =
    raw.seo && typeof raw.seo === "object"
      ? {
          ...(asOptionalString(raw.seo.metaTitle) ? { metaTitle: raw.seo.metaTitle } : {}),
          ...(asOptionalString(raw.seo.metaDescription)
            ? { metaDescription: raw.seo.metaDescription }
            : {}),
        }
      : undefined;

  return {
    ...(asOptionalString(raw.mainWhatsappNumber) ? { mainWhatsappNumber: raw.mainWhatsappNumber } : {}),
    ...(whatsappApiConfig ? { whatsappApiConfig } : {}),
    ...(contact && Object.keys(contact).length > 0 ? { contact } : {}),
    ...(asOptionalString(raw.observations) ? { observations: raw.observations } : {}),
    ...(asOptionalString(raw.cancellationPolicy) ? { cancellationPolicy: raw.cancellationPolicy } : {}),
    ...(asOptionalString(raw.logoUrl) ? { logoUrl: raw.logoUrl } : {}),
    ...(asOptionalString(raw.pwaIconUrl) ? { pwaIconUrl: raw.pwaIconUrl } : {}),
    ...(Array.isArray(raw.pwaScreenshots)
      ? {
          pwaScreenshots: raw.pwaScreenshots.filter(
            (s: unknown): s is string => typeof s === "string" && s.length > 0
          ),
        }
      : {}),
    ...(Array.isArray(raw.availableTags)
      ? {
          availableTags: raw.availableTags.filter(
            (t: unknown): t is string => typeof t === "string" && t.length > 0
          ),
        }
      : {}),
    ...(asOptionalString(raw.companySlogan) ? { companySlogan: raw.companySlogan } : {}),
    ...(announcementBanner ? { announcementBanner } : {}),
    ...(seo && Object.keys(seo).length > 0 ? { seo } : {}),
    ...(bookingDefaults && Object.keys(bookingDefaults).length > 0 ? { bookingDefaults } : {}),
    ...(raw.tagMetadata && typeof raw.tagMetadata === "object" ? { tagMetadata: raw.tagMetadata } : {}),
    ...(raw.aboutUsMedia && typeof raw.aboutUsMedia === "object" && asOptionalString(raw.aboutUsMedia.url)
      ? {
          aboutUsMedia: {
            url: String(raw.aboutUsMedia.url),
            type: raw.aboutUsMedia.type === "video" ? "video" : "image",
          },
        }
      : {}),
    ...(raw.aboutUsText && typeof raw.aboutUsText === "object" ? { aboutUsText: raw.aboutUsText } : {}),
    ...(raw.aboutUsStyle && typeof raw.aboutUsStyle === "object" ? { aboutUsStyle: raw.aboutUsStyle } : {}),
    ...(devFeatures && Object.keys(devFeatures).length > 0 ? { devFeatures } : {}),
    ...(featureVisibility && Object.keys(featureVisibility).length > 0 ? { featureVisibility } : {}),
    ...(themeColors && Object.keys(themeColors).length > 0 ? { themeColors } : {}),
    ...(fallbackCarouselImages && fallbackCarouselImages.length > 0 ? { fallbackCarouselImages } : {}),
    ...(clientSecurity ? { securityPolicies: clientSecurity } : {}),
  };
}

/**
 * Strict allowlist sanitizer for active PUBLIC community posts.
 * Drops archived posts, registered-only posts, and author UIDs/emails.
 */
export function sanitizePublicCommunityPost(
  raw: Record<string, any>
): SerializedCommunityPost | null {
  if (!raw || typeof raw !== "object") return null;
  if (raw.status !== "active" || raw.visibility !== "public") return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!id) return null;

  const media = Array.isArray(raw.media)
    ? raw.media
        .filter((m: any) => m && typeof m.url === "string" && m.url.trim().length > 0)
        .map((m: any) => ({
          url: String(m.url),
          type: (m.type === "video" ? "video" : "image") as "image" | "video",
        }))
    : undefined;

  const poll =
    raw.poll && typeof raw.poll === "object" && Array.isArray(raw.poll.options)
      ? {
          question: String(raw.poll.question || ""),
          options: raw.poll.options.map((o: any, idx: number) => ({
            id: typeof o.id === "string" && o.id ? o.id : `opt-${idx}`,
            label: String(o.label || ""),
            votes: Math.max(0, Number(o.votes) || 0),
          })),
          totalVotes: Math.max(0, Number(raw.poll.totalVotes) || 0),
          closesAt: raw.poll.closesAt ? toIsoStringSafe(raw.poll.closesAt) : null,
        }
      : null;

  const summary = raw.reactionSummary && typeof raw.reactionSummary === "object" ? raw.reactionSummary : {};

  return {
    id,
    ...(asOptionalString(raw.title) ? { title: raw.title } : {}),
    content: String(raw.content || ""),
    category: raw.category || "novedad",
    pinned: Boolean(raw.pinned),
    commentsEnabled: raw.commentsEnabled !== false,
    ...(media && media.length > 0 ? { media } : {}),
    ...(asOptionalString(raw.benefitId) ? { benefitId: raw.benefitId } : {}),
    ...(asOptionalString(raw.tripId) ? { tripId: raw.tripId } : {}),
    ...(poll ? { poll } : {}),
    visibility: "public",
    status: "active",
    createdBy: {
      uid: "",
      role: raw.createdBy?.role === "employee" ? "employee" : "admin",
      name: String(raw.createdBy?.name || "Yo Te Llevo"),
    },
    createdAt: toIsoStringSafe(raw.createdAt),
    updatedAt: toIsoStringSafe(raw.updatedAt ?? raw.createdAt),
    reactionSummary: {
      likes: Math.max(0, Number(summary.likes) || 0),
      loves: Math.max(0, Number(summary.loves) || 0),
      fires: Math.max(0, Number(summary.fires) || 0),
      parties: Math.max(0, Number(summary.parties) || 0),
    },
    commentCount: Math.max(0, Number(raw.commentCount) || 0),
  };
}

/**
 * Strict allowlist sanitizer for public Benefits (only active, public-scope, audience=all).
 * Explicitly strips `selectedPassengerIds` and `createdBy`.
 */
export function sanitizePublicBenefit(raw: Record<string, any>): SerializedBenefit | null {
  if (!raw || typeof raw !== "object") return null;
  if (raw.status !== "active" || raw.visibilityScope !== "public" || raw.eligibleAudience !== "all") {
    return null;
  }
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const code = typeof raw.code === "string" ? raw.code.trim() : "";
  if (!id || !code) return null;

  return {
    id,
    code,
    title: String(raw.title || ""),
    description: String(raw.description || ""),
    ...(asOptionalString(raw.category) ? { category: raw.category } : {}),
    discountType: raw.discountType === "fixed" ? "fixed" : "percentage",
    discountValue: Number(raw.discountValue) || 0,
    ...(asOptionalNumber(raw.minPurchaseAmount) !== undefined
      ? { minPurchaseAmount: asOptionalNumber(raw.minPurchaseAmount) }
      : {}),
    ...(asOptionalNumber(raw.minPassengers) !== undefined
      ? { minPassengers: asOptionalNumber(raw.minPassengers) }
      : {}),
    ...(Array.isArray(raw.applicableCategories)
      ? { applicableCategories: raw.applicableCategories.filter((c: unknown): c is string => typeof c === "string") }
      : {}),
    ...(asOptionalBoolean(raw.stackable) !== undefined ? { stackable: Boolean(raw.stackable) } : {}),
    ...(asOptionalBoolean(raw.featured) !== undefined ? { featured: Boolean(raw.featured) } : {}),
    ...(asOptionalString(raw.terms) ? { terms: raw.terms } : {}),
    maxUsesTotal: Math.max(0, Number(raw.maxUsesTotal) || 0),
    currentUsesTotal: Math.max(0, Number(raw.currentUsesTotal) || 0),
    maxUsesPerPassenger: Math.max(1, Number(raw.maxUsesPerPassenger) || 1),
    maxPassengersPerUse: Math.max(1, Number(raw.maxPassengersPerUse) || 1),
    applicableTripIds: Array.isArray(raw.applicableTripIds)
      ? raw.applicableTripIds.filter((t: unknown): t is string => typeof t === "string")
      : [],
    eligibleAudience: "all",
    visibilityScope: "public",
    status: "active",
    validFrom: toIsoStringSafe(raw.validFrom),
    validUntil: toIsoStringSafe(raw.validUntil),
    ...(asOptionalBoolean(raw.autoApply) !== undefined ? { autoApply: Boolean(raw.autoApply) } : {}),
    ...(raw.design && typeof raw.design === "object" ? { design: raw.design } : {}),
    createdAt: toIsoStringSafe(raw.createdAt),
  };
}

/**
 * Strict allowlist sanitizer for public Raffles.
 * Drops `draft` and `cancelled` raffles.
 * Explicitly STRIPS raw `secretCodes`, `triviaAcceptedAnswers`, `drawSeed`, `drawnBy`, `createdBy`,
 * and strips private `passengerId` / `entryId` from winners!
 */
export function sanitizePublicRaffle(raw: Record<string, any>): SerializedRaffle | null {
  if (!raw || typeof raw !== "object") return null;
  if (raw.status === "draft" || raw.status === "cancelled") return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!id) return null;

  const winners = Array.isArray(raw.winners)
    ? raw.winners.map((w: any, idx: number) => ({
        rank: Number(w.rank) || idx + 1,
        ticketNumber: Number(w.ticketNumber) || 1,
        entryId: "",
        passengerId: "",
        passengerName: String(w.passengerName || "Ganador"),
        ...(asOptionalString(w.passengerDniMasked)
          ? { passengerDniMasked: w.passengerDniMasked }
          : {}),
        prizeLabel: String(w.prizeLabel || raw.prizeName || ""),
        drawnAt: toIsoStringSafe(w.drawnAt),
        verificationHash: String(w.verificationHash || ""),
        ...(asOptionalBoolean(w.isAlternate) !== undefined ? { isAlternate: Boolean(w.isAlternate) } : {}),
      }))
    : [];

  const hasSecretCodes = Array.isArray(raw.secretCodes) && raw.secretCodes.length > 0;
  const hasTriviaAnswers =
    Array.isArray(raw.triviaAcceptedAnswers) && raw.triviaAcceptedAnswers.length > 0;

  return {
    id,
    title: String(raw.title || ""),
    ...(asOptionalString(raw.subtitle) ? { subtitle: raw.subtitle } : {}),
    description: String(raw.description || ""),
    prizeCategory: raw.prizeCategory || "custom",
    prizeName: String(raw.prizeName || ""),
    ...(asOptionalString(raw.prizeValueLabel) ? { prizeValueLabel: raw.prizeValueLabel } : {}),
    ...(asOptionalString(raw.prizeImageUrl) ? { prizeImageUrl: raw.prizeImageUrl } : {}),
    ...(asOptionalString(raw.linkedTripId) ? { linkedTripId: raw.linkedTripId } : {}),
    ...(asOptionalString(raw.linkedTripDestination)
      ? { linkedTripDestination: raw.linkedTripDestination }
      : {}),
    ...(asOptionalString(raw.linkedBenefitId) ? { linkedBenefitId: raw.linkedBenefitId } : {}),
    ...(asOptionalString(raw.linkedBenefitCode) ? { linkedBenefitCode: raw.linkedBenefitCode } : {}),
    accentColor: asOptionalString(raw.accentColor) || "#E95289",
    featured: Boolean(raw.featured),
    allowedMethods: Array.isArray(raw.allowedMethods) ? raw.allowedMethods : ["points"],
    pointsPerTicket: Number(raw.pointsPerTicket) || 100,
    freeTicketsPerUser: Number(raw.freeTicketsPerUser) || 1,
    tripHolderMinTrips: Number(raw.tripHolderMinTrips) || 1,
    ...(asOptionalString(raw.tripHolderRequiredTripId)
      ? { tripHolderRequiredTripId: raw.tripHolderRequiredTripId }
      : {}),
    tripHolderTicketsGranted: Number(raw.tripHolderTicketsGranted) || 1,
    paidReservationMinCount: Number(raw.paidReservationMinCount) || 1,
    paidReservationTicketsGranted: Number(raw.paidReservationTicketsGranted) || 2,
    minSpendAmount: Number(raw.minSpendAmount) || 200000,
    minSpendTicketsGranted: Number(raw.minSpendTicketsGranted) || 2,
    requiredLoyaltyTier: raw.requiredLoyaltyTier || "viajero",
    loyaltyTierTicketsGranted: Number(raw.loyaltyTierTicketsGranted) || 3,
    ...(asOptionalString(raw.triviaQuestion) ? { triviaQuestion: raw.triviaQuestion } : {}),
    // Never expose raw answers or secret codes in public JSON
    triviaAcceptedAnswers: [],
    ...(asOptionalString(raw.triviaHint) ? { triviaHint: raw.triviaHint } : {}),
    triviaTicketsGranted: Number(raw.triviaTicketsGranted) || 1,
    birthdayTicketsGranted: Number(raw.birthdayTicketsGranted) || 2,
    inviteFriendTicketsGranted: Number(raw.inviteFriendTicketsGranted) || 2,
    inviteFriendMaxPerUser: Number(raw.inviteFriendMaxPerUser) || 3,
    secretCodes: [],
    hasSecretCodes,
    hasTriviaAnswers,
    ...(asOptionalString(raw.missionTitle) ? { missionTitle: raw.missionTitle } : {}),
    ...(asOptionalString(raw.missionInstructions)
      ? { missionInstructions: raw.missionInstructions }
      : {}),
    missionTicketsGranted: Number(raw.missionTicketsGranted) || 1,
    ...(asOptionalString(raw.customMethodTitle) ? { customMethodTitle: raw.customMethodTitle } : {}),
    ...(asOptionalString(raw.customMethodInstructions)
      ? { customMethodInstructions: raw.customMethodInstructions }
      : {}),
    ...(asOptionalString(raw.customMethodInputPlaceholder)
      ? { customMethodInputPlaceholder: raw.customMethodInputPlaceholder }
      : {}),
    customMethodTicketsGranted: Number(raw.customMethodTicketsGranted) || 1,
    maxTicketsPerUser: Number(raw.maxTicketsPerUser) || 0,
    maxTotalTickets: Number(raw.maxTotalTickets) || 0,
    winnersCount: Math.max(1, Number(raw.winnersCount) || 1),
    allowMultipleWinsPerUser: Boolean(raw.allowMultipleWinsPerUser),
    startsAt: toIsoStringSafe(raw.startsAt),
    endsAt: toIsoStringSafe(raw.endsAt),
    ...(raw.drawScheduledAt ? { drawScheduledAt: toIsoStringSafe(raw.drawScheduledAt) } : {}),
    ...(asOptionalString(raw.terms) ? { terms: raw.terms } : {}),
    status: raw.status === "closed" || raw.status === "drawn" ? raw.status : "active",
    totalTicketsIssued: Number(raw.totalTicketsIssued) || 0,
    uniqueParticipantsCount: Number(raw.uniqueParticipantsCount) || 0,
    lastTicketNumber: Number(raw.lastTicketNumber) || 0,
    winners,
    ...(asOptionalString(raw.drawVerificationCode)
      ? { drawVerificationCode: raw.drawVerificationCode }
      : {}),
    ...(raw.drawnAt ? { drawnAt: toIsoStringSafe(raw.drawnAt) } : {}),
    createdAt: toIsoStringSafe(raw.createdAt),
    ...(raw.updatedAt ? { updatedAt: toIsoStringSafe(raw.updatedAt) } : {}),
  };
}

export function sanitizeBoardingPoint(raw: Record<string, any>): BoardingPoint | null {
  if (!raw || typeof raw !== "object") return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!id || !name) return null;
  return {
    id,
    name,
    ...(asOptionalString(raw.address) ? { address: raw.address } : {}),
    ...(asOptionalString(raw.city) ? { city: raw.city } : {}),
    ...(asOptionalString(raw.reference) ? { reference: raw.reference } : {}),
    ...(asOptionalNumber(raw.defaultTimeOffsetMinutes) !== undefined
      ? { defaultTimeOffsetMinutes: asOptionalNumber(raw.defaultTimeOffsetMinutes) }
      : {}),
    ...(asOptionalString(raw.mapsUrl) ? { mapsUrl: raw.mapsUrl } : {}),
    active: raw.active !== false,
  };
}

export function sanitizePension(raw: Record<string, any>): Pension | null {
  if (!raw || typeof raw !== "object") return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!id || !name) return null;
  return {
    id,
    name,
    description: String(raw.description || ""),
    ...(asOptionalString(raw.code) ? { code: raw.code } : {}),
    ...(raw.includedMeals && typeof raw.includedMeals === "object"
      ? { includedMeals: raw.includedMeals }
      : {}),
    ...(asOptionalNumber(raw.surchargePerDay) !== undefined
      ? { surchargePerDay: asOptionalNumber(raw.surchargePerDay) }
      : {}),
    ...(asOptionalBoolean(raw.isDefault) !== undefined ? { isDefault: Boolean(raw.isDefault) } : {}),
  };
}

export function sanitizeRoomType(raw: Record<string, any>): RoomType | null {
  if (!raw || typeof raw !== "object") return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!id || !name) return null;
  return {
    id,
    name,
    ...(asOptionalNumber(raw.capacity) !== undefined ? { capacity: asOptionalNumber(raw.capacity) } : {}),
    ...(asOptionalString(raw.bedsDescription) ? { bedsDescription: raw.bedsDescription } : {}),
    ...(asOptionalNumber(raw.surchargePercent) !== undefined
      ? { surchargePercent: asOptionalNumber(raw.surchargePercent) }
      : {}),
    ...(asOptionalString(raw.category) ? { category: raw.category } : {}),
    ...(asOptionalString(raw.notes) ? { notes: raw.notes } : {}),
  };
}

export function sanitizeChatbotNode(raw: Record<string, any>): ChatbotNode | null {
  if (!raw || typeof raw !== "object") return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!id) return null;
  return {
    id,
    message: String(raw.message || ""),
    options: Array.isArray(raw.options)
      ? raw.options
          .filter((o: any) => o && typeof o.text === "string")
          .map((o: any) => ({
            text: String(o.text),
            next: String(o.next || ""),
            ...(o.action ? { action: o.action } : {}),
            ...(o.actionContext !== undefined ? { actionContext: o.actionContext } : {}),
            ...(typeof o.requiresAuth === "boolean" ? { requiresAuth: o.requiresAuth } : {}),
            ...(typeof o.isExternalLink === "boolean" ? { isExternalLink: o.isExternalLink } : {}),
          }))
      : [],
    ...(typeof raw.isUserInput === "boolean" ? { isUserInput: raw.isUserInput } : {}),
    ...(raw.action ? { action: raw.action } : {}),
  };
}

export function sanitizeGeoSettings(raw: Record<string, any> | null | undefined): GeoSettings | null {
  if (!raw || typeof raw !== "object") return null;
  const lat = asOptionalNumber(raw.latitude);
  const lng = asOptionalNumber(raw.longitude);
  const radiusKm = asOptionalNumber(raw.radiusKm);
  if (lat === undefined || lng === undefined || radiusKm === undefined) return null;
  return {
    latitude: lat,
    longitude: lng,
    radiusKm,
    ...(asOptionalString(raw.zoneName) ? { zoneName: raw.zoneName } : {}),
    ...(asOptionalString(raw.restrictedMessage) ? { restrictedMessage: raw.restrictedMessage } : {}),
    ...(asOptionalBoolean(raw.allowOutsideInquiry) !== undefined
      ? { allowOutsideInquiry: Boolean(raw.allowOutsideInquiry) }
      : {}),
    ...(Array.isArray(raw.coveredProvinces)
      ? {
          coveredProvinces: raw.coveredProvinces.filter(
            (p: unknown): p is string => typeof p === "string" && p.length > 0
          ),
        }
      : {}),
  };
}

export function sanitizeTravelPointsConfig(
  raw: Record<string, any> | null | undefined
): TravelPointsConfig | null {
  if (!raw || typeof raw !== "object") return null;
  return {
    pointsPerConfirmedTrip: Number(raw.pointsPerConfirmedTrip) || 100,
    pointsPerPaidReservationBonus: Number(raw.pointsPerPaidReservationBonus) || 50,
    pointsPerSpentStep: Number(raw.pointsPerSpentStep) || 10,
    pointsPerSpentUnit: Math.max(1, Number(raw.pointsPerSpentUnit) || 10000),
    welcomePoints: Number(raw.welcomePoints) || 25,
  };
}

export function sanitizeSafePublicUrl(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const trimmed = v.trim();
  if (!trimmed || trimmed.length > 2048) return undefined;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.startsWith("/\\")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") return trimmed;
  } catch {
    return undefined;
  }
  return undefined;
}

export function sanitizePublicTombolaLive(
  raw: Record<string, any> | null | undefined
): LiveBroadcastState | null {
  if (!raw || typeof raw !== "object" || !raw.streamId) return null;
  const status =
    raw.status === "lobby" || raw.status === "spinning" || raw.status === "revealed" || raw.status === "ended"
      ? raw.status
      : "idle";
  const streamId = String(raw.streamId).trim().slice(0, 80);
  if (!streamId) return null;

  const visualBalls = Array.isArray(raw.visualBalls)
    ? raw.visualBalls
        .slice(0, 60)
        .filter((b: any) => b && typeof b === "object")
        .map((b: any) => ({
          ticketNumber: Math.max(0, Number(b.ticketNumber) || 0),
          passengerName: String(b.passengerName || "Participante").slice(0, 80),
          color: typeof b.color === "string" ? b.color.slice(0, 32) : "#E95289",
        }))
    : [];

  const winners = Array.isArray(raw.winners)
    ? raw.winners
        .slice(0, 20)
        .filter((w: any) => w && typeof w === "object")
        .map((w: any, idx: number) => ({
          rank: Math.max(1, Number(w.rank) || idx + 1),
          ticketNumber: Math.max(0, Number(w.ticketNumber) || 0),
          passengerName: String(w.passengerName || "Ganador").slice(0, 80),
          ...(asOptionalString(w.passengerDniMasked)
            ? { passengerDniMasked: String(w.passengerDniMasked).slice(0, 24) }
            : {}),
          prizeLabel: String(w.prizeLabel || "").slice(0, 120),
          verificationHash: String(w.verificationHash || "").slice(0, 128),
          isAlternate: Boolean(w.isAlternate),
        }))
    : [];

  const safeLogoUrl = sanitizeSafePublicUrl(raw.siteLogoUrl);
  const safePrizeImg = sanitizeSafePublicUrl(raw.prizeImageUrl);

  return {
    streamId,
    status,
    mode: raw.mode === "social" ? "social" : "platform",
    raffleId: String(raw.raffleId || "").slice(0, 80),
    raffleTitle: String(raw.raffleTitle || "").slice(0, 140),
    prizeName: String(raw.prizeName || "").slice(0, 140),
    ...(safePrizeImg ? { prizeImageUrl: safePrizeImg } : {}),
    ...(safeLogoUrl ? { siteLogoUrl: safeLogoUrl } : {}),
    accentColor: asOptionalString(raw.accentColor)?.slice(0, 32) || "#E95289",
    totalParticipants: Math.max(0, Number(raw.totalParticipants) || 0),
    totalTickets: Math.max(0, Number(raw.totalTickets) || 0),
    visualBalls,
    ...(raw.startedAt ? { startedAt: toIsoStringSafe(raw.startedAt) } : {}),
    ...(raw.spinStartedAt ? { spinStartedAt: toIsoStringSafe(raw.spinStartedAt) } : {}),
    ...(asOptionalNumber(raw.spinDurationMs) !== undefined
      ? { spinDurationMs: Math.min(60_000, Math.max(500, asOptionalNumber(raw.spinDurationMs)!)) }
      : {}),
    ...(asOptionalNumber(raw.currentStepIndex) !== undefined
      ? { currentStepIndex: Math.max(0, asOptionalNumber(raw.currentStepIndex)!) }
      : {}),
    ...(asOptionalNumber(raw.totalWinnersPlanned) !== undefined
      ? { totalWinnersPlanned: Math.max(1, asOptionalNumber(raw.totalWinnersPlanned)!) }
      : {}),
    winners,
    ...(asOptionalString(raw.drawVerificationCode)
      ? { drawVerificationCode: String(raw.drawVerificationCode).slice(0, 64) }
      : {}),
    updatedAt: toIsoStringSafe(raw.updatedAt),
  } as unknown as LiveBroadcastState;
}

export function sanitizePublicLayouts(
  raw: Record<string, any> | null | undefined
): Record<LayoutCategory, Record<string, CustomLayoutConfig>> | null {
  if (!raw || typeof raw !== "object") return null;
  const result: Record<string, Record<string, CustomLayoutConfig>> = {};
  for (const category of ["vehicles", "airplanes", "cruises"] as const) {
    if (raw[category] && typeof raw[category] === "object") {
      const cleanCat: Record<string, CustomLayoutConfig> = {};
      for (const [key, cfg] of Object.entries(raw[category] as Record<string, any>)) {
        if (!cfg || typeof cfg !== "object" || typeof cfg.name !== "string") continue;
        cleanCat[key] = {
          name: String(cfg.name).slice(0, 100),
          capacity: Math.max(0, Number(cfg.capacity) || 0),
          layout: cfg.layout,
        };
      }
      if (Object.keys(cleanCat).length > 0) {
        result[category] = cleanCat;
      }
    }
  }
  return Object.keys(result).length > 0
    ? (result as Record<LayoutCategory, Record<string, CustomLayoutConfig>>)
    : null;
}

export function sanitizePublicNotification(
  raw: Record<string, any>
): ManualNotificationDoc | null {
  if (!raw || typeof raw !== "object") return null;
  if (raw.target !== "clients" && raw.target !== "all") return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (!id || !title) return null;

  const safeHref = sanitizeSafePublicUrl(raw.href);

  return {
    id,
    target: raw.target,
    category: raw.category || "announcement",
    priority: raw.priority === "urgent" || raw.priority === "important" ? raw.priority : "info",
    title,
    description: String(raw.description || ""),
    ...(safeHref ? { href: safeHref } : {}),
    ...(asOptionalString(raw.actionLabel) ? { actionLabel: raw.actionLabel } : {}),
    createdAt: toIsoStringSafe(raw.createdAt),
    ...(raw.expiresAt ? { expiresAt: toIsoStringSafe(raw.expiresAt) } : {}),
  };
}

/**
 * Validates that a built `PublicCatalogSnapshot` is structurally complete,
 * free of private/secret keys, and safe to upload to Cloudflare R2.
 */
export function validatePublicCatalogSnapshot(
  snapshot: PublicCatalogSnapshot,
  options?: { requireGeneralSettings?: boolean }
): { ok: true } | { ok: false; errors: string[] } {
  const errors: string[] = [];

  if (!snapshot || typeof snapshot !== "object") {
    return { ok: false, errors: ["Snapshot nulo o inválido."] };
  }
  if (snapshot.version !== PUBLIC_CATALOG_SCHEMA_VERSION) {
    errors.push(`Versión de esquema inválida: ${String(snapshot.version)}`);
  }
  if (!snapshot.generatedAt || Number.isNaN(new Date(snapshot.generatedAt).getTime())) {
    errors.push("Timestamp generatedAt inválido.");
  }

  const requiredArrays: Array<keyof PublicCatalogSnapshot> = [
    "tours",
    "flyers",
    "boardingPoints",
    "pensions",
    "roomTypes",
    "chatbotFlows",
    "communityPosts",
    "benefits",
    "raffles",
    "notifications",
  ];
  for (const key of requiredArrays) {
    if (!Array.isArray(snapshot[key])) {
      errors.push(`La sección '${String(key)}' no es un arreglo válido.`);
    }
  }

  if (!snapshot.settings || typeof snapshot.settings !== "object") {
    errors.push("Falta el objeto settings en el snapshot.");
  } else if (options?.requireGeneralSettings && !snapshot.settings.general) {
    errors.push("Falta settings.general en el catálogo público (posible fallo de lectura).");
  }

  // Defense-in-depth: verify no forbidden private keys leaked anywhere into the serialized JSON
  const serialized = JSON.stringify(snapshot);
  const forbiddenFragments = [
    '"actionPinHash"',
    '"allowedAdminEmails"',
    '"authorizedDevices"',
    '"employeeTierPermissions"',
    '"twoFactor"',
    '"fixedSalary"',
    '"drawSeed"',
    '"selectedPassengerIds"',
    '"ARCA_PRIVATE_KEY"',
    '"R2_SECRET_ACCESS_KEY"',
  ];
  for (const frag of forbiddenFragments) {
    if (serialized.includes(frag)) {
      errors.push(`Se detectó un campo privado prohibido en el catálogo: ${frag}`);
    }
  }

  const sizeBytes = Buffer.byteLength(serialized, "utf8");
  if (sizeBytes > 15 * 1024 * 1024) {
    errors.push(`El catálogo excede el tamaño máximo permitido (${sizeBytes} bytes).`);
  }

  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

function sanitizePublicTripAvailability(
  raw: Record<string, PublicTripAvailabilitySummary> | undefined,
  publicTourIds: Set<string>
): Record<string, PublicTripAvailabilitySummary> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Record<string, PublicTripAvailabilitySummary> = {};
  let count = 0;
  for (const [tripId, entry] of Object.entries(raw)) {
    if (!publicTourIds.has(tripId) || !entry || typeof entry !== "object") continue;
    const occupiedCount = Math.max(0, Math.floor(Number(entry.occupiedCount) || 0));
    const capacity = Math.max(0, Math.floor(Number(entry.capacity) || 0));
    const available = Math.max(0, capacity > 0 ? capacity - occupiedCount : Math.floor(Number(entry.available) || 0));
    out[tripId] = { occupiedCount, capacity, available };
    count += 1;
  }
  return count > 0 ? out : undefined;
}

/**
 * Builds the complete, stripped, strictly public `catalogo.json` snapshot.
 */
export function buildPublicCatalogSnapshot(input: RawPublicCatalogInput): PublicCatalogSnapshot {
  const tours = (input.tours || [])
    .map(sanitizePublicTour)
    .filter((t): t is SerializedTour => t !== null)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const publicTourIds = new Set(tours.map((t) => t.id));
  const tripAvailability = sanitizePublicTripAvailability(input.tripAvailability, publicTourIds);

  const flyers = (input.flyers || [])
    .map(sanitizePublicFlyer)
    .filter((f): f is SerializedFlyer => f !== null)
    .sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      return (a.order ?? 9999) - (b.order ?? 9999);
    });

  const boardingPoints = (input.boardingPoints || [])
    .map(sanitizeBoardingPoint)
    .filter((b): b is BoardingPoint => b !== null);

  const pensions = (input.pensions || [])
    .map(sanitizePension)
    .filter((p): p is Pension => p !== null);

  const roomTypes = (input.roomTypes || [])
    .map(sanitizeRoomType)
    .filter((r): r is RoomType => r !== null);

  const chatbotFlows = (input.chatbotFlows || [])
    .map(sanitizeChatbotNode)
    .filter((n): n is ChatbotNode => n !== null);

  const communityPosts = (input.communityPosts || [])
    .map(sanitizePublicCommunityPost)
    .filter((p): p is SerializedCommunityPost => p !== null)
    .sort((a, b) => {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  const benefits = (input.benefits || [])
    .map(sanitizePublicBenefit)
    .filter((b): b is SerializedBenefit => b !== null);

  const raffles = (input.raffles || [])
    .map(sanitizePublicRaffle)
    .filter((r): r is SerializedRaffle => r !== null)
    .sort((a, b) => {
      if (a.featured && !b.featured) return -1;
      if (!a.featured && b.featured) return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  const notifications = (input.notifications || [])
    .map(sanitizePublicNotification)
    .filter((n): n is ManualNotificationDoc => n !== null)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 25);

  const tombolaLive = sanitizePublicTombolaLive(input.tombolaLive);

  return {
    version: PUBLIC_CATALOG_SCHEMA_VERSION,
    generatedAt: input.generatedAt || new Date().toISOString(),
    tours,
    flyers,
    boardingPoints,
    pensions,
    roomTypes,
    chatbotFlows,
    communityPosts,
    benefits,
    raffles,
    notifications,
    ...(tripAvailability ? { tripAvailability } : {}),
    settings: {
      general: sanitizePublicGeneralSettings(input.generalSettings),
      layouts: sanitizePublicLayouts(input.layoutsSettings),
      geo: sanitizeGeoSettings(input.geoSettings),
      travelPointsConfig: sanitizeTravelPointsConfig(input.travelPointsConfig),
      tombolaLive,
    },
  };
}

/**
 * Pure converter for Firestore REST API typed value objects.
 */
export function parseFirestoreRestValue(value: any): any {
  if (!value || typeof value !== "object") return undefined;
  if ("nullValue" in value) return null;
  if ("booleanValue" in value) return Boolean(value.booleanValue);
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("stringValue" in value) return String(value.stringValue);
  if ("timestampValue" in value) return String(value.timestampValue);
  if ("referenceValue" in value) return String(value.referenceValue);
  if ("arrayValue" in value) {
    const values = value.arrayValue?.values;
    if (!Array.isArray(values)) return [];
    return values.map(parseFirestoreRestValue);
  }
  if ("mapValue" in value) {
    const fields = value.mapValue?.fields;
    if (!fields || typeof fields !== "object") return {};
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = parseFirestoreRestValue(v);
    }
    return out;
  }
  return undefined;
}

/**
 * Parses a Firestore REST document payload `{ name, fields }` into a plain JS object with `id`.
 */
export function parseFirestoreRestDocument(doc: any): Record<string, any> | null {
  if (!doc || typeof doc !== "object") return null;
  const name = typeof doc.name === "string" ? doc.name : "";
  const id = name ? name.split("/").pop() || "" : "";
  const out: Record<string, any> = id ? { id } : {};
  const fields = doc.fields;
  if (fields && typeof fields === "object") {
    for (const [k, v] of Object.entries(fields)) {
      out[k] = parseFirestoreRestValue(v);
    }
  }
  return out;
}

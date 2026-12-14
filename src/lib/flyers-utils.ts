import type { Flyer, GeneralSettings, Tour, TourCategory } from "./types";

export type FlyerPublicationStatus =
  | "live"
  | "hidden"
  | "expired"
  | "tour_private"
  | "tour_past"
  | "tour_missing";

export type ClientFlyerFilter = "all" | "promo" | "videos" | TourCategory;
export type ClientFlyerSort = "featured" | "soonest" | "price_asc" | "newest";

export type StaffFlyerFilter =
  | "all"
  | "live"
  | "hidden"
  | "attention"
  | "promo"
  | "linked"
  | "video"
  | "image";

export const CATEGORY_LABELS: Record<TourCategory, string> = {
  miniturismo: "Miniturismo",
  nacional: "Nacional",
  internacional: "Internacional",
};

export const PROMO_LABEL_PRESETS = [
  "Últimos cupos",
  "2x1",
  "Cuotas sin interés",
  "Promo lanzamiento",
  "Descuento efectivo",
  "Salida garantizada",
  "Nuevo destino",
] as const;

/**
 * Safely converts Date, ISO string, YYYY-MM-DD string, or Firestore Timestamp into a Date.
 */
export function toSafeDate(input: unknown): Date | null {
  if (!input) return null;
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  if (typeof input === "object" && input !== null) {
    const maybeTs = input as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === "function") {
      const d = maybeTs.toDate();
      return Number.isNaN(d.getTime()) ? null : d;
    }
    if (typeof maybeTs.seconds === "number") {
      const d = new Date(maybeTs.seconds * 1000);
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return null;
    // Handle YYYY-MM-DD as local calendar date so timezone shifts don't expire a day early
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (dateOnlyMatch) {
      const year = Number(dateOnlyMatch[1]);
      const month = Number(dateOnlyMatch[2]) - 1;
      const day = Number(dateOnlyMatch[3]);
      const d = new Date(year, month, day, 23, 59, 59, 999);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function getStartOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

export function isFlyerActive(flyer: Flyer): boolean {
  return flyer.isActive !== false;
}

export function isFlyerExpired(flyer: Flyer, now: Date = new Date()): boolean {
  if (!flyer.validUntil) return false;
  const expiry = toSafeDate(flyer.validUntil);
  if (!expiry) return false;
  return expiry.getTime() < getStartOfDay(now).getTime();
}

export function getDaysUntilExpiration(
  validUntil?: string | null,
  now: Date = new Date()
): number | null {
  if (!validUntil) return null;
  const expiry = toSafeDate(validUntil);
  if (!expiry) return null;
  const startToday = getStartOfDay(now).getTime();
  const expiryDay = getStartOfDay(expiry).getTime();
  return Math.round((expiryDay - startToday) / (1000 * 60 * 60 * 24));
}

export function isTourUpcoming(
  tour: Tour | undefined | null,
  now: Date = new Date()
): boolean {
  if (!tour || !tour.date) return false;
  const tourDate = toSafeDate(tour.date);
  if (!tourDate) return false;
  return tourDate.getTime() >= getStartOfDay(now).getTime();
}

export function isTourPublicAndUpcoming(
  tour: Tour | undefined | null,
  now: Date = new Date()
): boolean {
  return Boolean(tour && tour.isPublic === true && isTourUpcoming(tour, now));
}

export function getFlyerStatus(
  flyer: Flyer,
  tour: Tour | undefined | null,
  now: Date = new Date()
): FlyerPublicationStatus {
  if (!isFlyerActive(flyer)) return "hidden";
  if (isFlyerExpired(flyer, now)) return "expired";
  if (flyer.tourId) {
    if (!tour) return "tour_missing";
    if (!isTourUpcoming(tour, now)) return "tour_past";
    if (tour.isPublic !== true) return "tour_private";
  }
  return "live";
}

export function getFlyerStatusMeta(status: FlyerPublicationStatus): {
  label: string;
  shortLabel: string;
  tone: "positive" | "muted" | "warning" | "danger";
  clientVisible: boolean;
} {
  switch (status) {
    case "live":
      return {
        label: "Visible para clientes",
        shortLabel: "Activo",
        tone: "positive",
        clientVisible: true,
      };
    case "hidden":
      return {
        label: "Oculto manualmente",
        shortLabel: "Oculto",
        tone: "muted",
        clientVisible: false,
      };
    case "expired":
      return {
        label: "Promoción vencida",
        shortLabel: "Vencido",
        tone: "danger",
        clientVisible: false,
      };
    case "tour_private":
      return {
        label: "Viaje no público",
        shortLabel: "Viaje oculto",
        tone: "warning",
        clientVisible: false,
      };
    case "tour_past":
      return {
        label: "Viaje finalizado",
        shortLabel: "Viaje pasado",
        tone: "muted",
        clientVisible: false,
      };
    case "tour_missing":
      return {
        label: "Viaje eliminado",
        shortLabel: "Sin viaje",
        tone: "danger",
        clientVisible: false,
      };
  }
}

export function isFlyerVisibleToClient(
  flyer: Flyer,
  tour: Tour | undefined | null,
  now: Date = new Date()
): boolean {
  return getFlyerStatus(flyer, tour, now) === "live";
}

export function formatShortDate(dateLike: unknown): string | null {
  const date = toSafeDate(dateLike);
  if (!date) return null;
  return date.toLocaleDateString("es-AR", {
    day: "numeric",
    month: "short",
  });
}

export function formatFullDate(dateLike: unknown): string | null {
  const date = toSafeDate(dateLike);
  if (!date) return null;
  return date.toLocaleDateString("es-AR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function formatTourPrice(tour?: Tour | null): string | null {
  if (!tour || typeof tour.price !== "number" || tour.price <= 0) return null;
  const prefix = tour.currency === "USD" ? "USD " : "$";
  return `${prefix}${Number(tour.price).toLocaleString("es-AR")}`;
}

export function sortFlyersForDisplay(
  flyers: Flyer[],
  tourMap: Record<string, Tour>,
  sortBy: ClientFlyerSort = "featured"
): Flyer[] {
  const list = [...flyers];

  if (sortBy === "soonest") {
    return list.sort((a, b) => {
      const tourA = a.tourId ? tourMap[a.tourId] : undefined;
      const tourB = b.tourId ? tourMap[b.tourId] : undefined;
      const timeA = tourA ? (toSafeDate(tourA.date)?.getTime() ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
      const timeB = tourB ? (toSafeDate(tourB.date)?.getTime() ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
      if (timeA !== timeB) return timeA - timeB;
      return (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
    });
  }

  if (sortBy === "price_asc") {
    return list.sort((a, b) => {
      const tourA = a.tourId ? tourMap[a.tourId] : undefined;
      const tourB = b.tourId ? tourMap[b.tourId] : undefined;
      const priceA = tourA && tourA.price > 0 ? tourA.price : Number.MAX_SAFE_INTEGER;
      const priceB = tourB && tourB.price > 0 ? tourB.price : Number.MAX_SAFE_INTEGER;
      if (priceA !== priceB) return priceA - priceB;
      return (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
    });
  }

  if (sortBy === "newest") {
    return list.sort((a, b) => {
      const tA = toSafeDate(a.updatedAt || a.createdAt)?.getTime() ?? 0;
      const tB = toSafeDate(b.updatedAt || b.createdAt)?.getTime() ?? 0;
      if (tA !== tB) return tB - tA;
      return (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
    });
  }

  // Default: featured (pinned first -> explicit order -> promo -> upcoming date -> createdAt desc)
  return list.sort((a, b) => {
    const pinDiff = (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
    if (pinDiff !== 0) return pinDiff;

    const orderA = typeof a.order === "number" ? a.order : Number.MAX_SAFE_INTEGER;
    const orderB = typeof b.order === "number" ? b.order : Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) return orderA - orderB;

    const promoDiff = (b.isGeneralPromotion ? 1 : 0) - (a.isGeneralPromotion ? 1 : 0);
    if (promoDiff !== 0) return promoDiff;

    const tourA = a.tourId ? tourMap[a.tourId] : undefined;
    const tourB = b.tourId ? tourMap[b.tourId] : undefined;
    const timeA = tourA ? (toSafeDate(tourA.date)?.getTime() ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
    const timeB = tourB ? (toSafeDate(tourB.date)?.getTime() ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
    if (timeA !== timeB) return timeA - timeB;

    const createdA = toSafeDate(a.createdAt)?.getTime() ?? 0;
    const createdB = toSafeDate(b.createdAt)?.getTime() ?? 0;
    if (createdA !== createdB) return createdB - createdA;

    return (a.name || "").localeCompare(b.name || "", "es");
  });
}

export function matchesFlyerQuery(
  flyer: Flyer,
  tour: Tour | undefined | null,
  rawQuery: string
): boolean {
  const q = (rawQuery || "").trim().toLowerCase();
  if (!q) return true;

  const haystack = [
    flyer.name || "",
    flyer.description || "",
    flyer.promoLabel || "",
    tour?.destination || "",
    tour?.origin || "",
    tour?.category ? CATEGORY_LABELS[tour.category] : "",
    ...(Array.isArray(tour?.tags) ? tour.tags : []),
  ]
    .join(" ")
    .toLowerCase();

  return haystack.includes(q);
}

export function filterClientFlyers(params: {
  flyers: Flyer[];
  tourMap: Record<string, Tour>;
  category: ClientFlyerFilter;
  query?: string;
  sortBy?: ClientFlyerSort;
  now?: Date;
}): Flyer[] {
  const { flyers, tourMap, category, query = "", sortBy = "featured", now = new Date() } = params;

  const visible = flyers.filter((flyer) => {
    const tour = flyer.tourId ? tourMap[flyer.tourId] : undefined;
    if (!isFlyerVisibleToClient(flyer, tour, now)) return false;
    if (!matchesFlyerQuery(flyer, tour, query)) return false;

    if (category === "all") return true;
    if (category === "promo") return Boolean(flyer.isGeneralPromotion || flyer.promoLabel);
    if (category === "videos") return flyer.type === "video";
    return tour?.category === category;
  });

  return sortFlyersForDisplay(visible, tourMap, sortBy);
}

export function filterStaffFlyers(params: {
  flyers: Flyer[];
  tourMap: Record<string, Tour>;
  filter: StaffFlyerFilter;
  tourIdFilter?: string;
  query?: string;
  now?: Date;
}): Flyer[] {
  const {
    flyers,
    tourMap,
    filter,
    tourIdFilter = "all",
    query = "",
    now = new Date(),
  } = params;

  const filtered = flyers.filter((flyer) => {
    const tour = flyer.tourId ? tourMap[flyer.tourId] : undefined;
    const status = getFlyerStatus(flyer, tour, now);

    if (!matchesFlyerQuery(flyer, tour, query)) return false;

    if (tourIdFilter === "none" && flyer.tourId) return false;
    if (tourIdFilter !== "all" && tourIdFilter !== "none" && flyer.tourId !== tourIdFilter) {
      return false;
    }

    switch (filter) {
      case "all":
        return true;
      case "live":
        return status === "live";
      case "hidden":
        return status === "hidden";
      case "attention":
        return status === "expired" || status === "tour_private" || status === "tour_past" || status === "tour_missing";
      case "promo":
        return Boolean(flyer.isGeneralPromotion || flyer.promoLabel);
      case "linked":
        return Boolean(flyer.tourId);
      case "video":
        return flyer.type === "video";
      case "image":
        return flyer.type === "image";
    }
  });

  return sortFlyersForDisplay(filtered, tourMap, "featured");
}

export interface StaffFlyerStats {
  total: number;
  live: number;
  hidden: number;
  attention: number;
  promos: number;
  videos: number;
  pinned: number;
}

export function computeStaffFlyerStats(
  flyers: Flyer[],
  tourMap: Record<string, Tour>,
  now: Date = new Date()
): StaffFlyerStats {
  let live = 0;
  let hidden = 0;
  let attention = 0;
  let promos = 0;
  let videos = 0;
  let pinned = 0;

  for (const flyer of flyers) {
    const tour = flyer.tourId ? tourMap[flyer.tourId] : undefined;
    const status = getFlyerStatus(flyer, tour, now);
    if (status === "live") live += 1;
    else if (status === "hidden") hidden += 1;
    else attention += 1;

    if (flyer.isGeneralPromotion || flyer.promoLabel) promos += 1;
    if (flyer.type === "video") videos += 1;
    if (flyer.isPinned) pinned += 1;
  }

  return {
    total: flyers.length,
    live,
    hidden,
    attention,
    promos,
    videos,
    pinned,
  };
}

export function normalizeWhatsAppDigits(raw?: string | null): string {
  if (!raw) return "";
  return raw.replace(/\D/g, "");
}

export function getAgencyWhatsAppDigits(settings?: GeneralSettings | null): string {
  return normalizeWhatsAppDigits(
    settings?.mainWhatsappNumber ||
      settings?.whatsappApiNumber ||
      settings?.contact?.phone ||
      ""
  );
}

export function buildStaffShareText(
  flyer: Flyer,
  tour: Tour | undefined | null,
  shareUrl: string
): string {
  const lines: string[] = [];
  const headline = tour?.destination
    ? `${tour.destination}${flyer.promoLabel ? ` — ${flyer.promoLabel}` : ""}`
    : flyer.name || "Nueva promoción disponible";

  lines.push(`*${headline}*`);

  if (flyer.name && tour?.destination && flyer.name.toLowerCase() !== tour.destination.toLowerCase()) {
    lines.push(flyer.name);
  }
  if (flyer.description?.trim()) {
    lines.push(flyer.description.trim());
  }
  if (tour) {
    const dateText = formatFullDate(tour.date);
    const priceText = formatTourPrice(tour);
    const details = [
      dateText ? `Salida: ${dateText}` : null,
      tour.nights ? `${tour.nights} ${tour.nights === 1 ? "noche" : "noches"}` : null,
      priceText ? `Desde ${priceText}` : null,
    ].filter(Boolean);
    if (details.length > 0) {
      lines.push(details.join(" · "));
    }
  }
  if (flyer.validUntil) {
    const validStr = formatShortDate(flyer.validUntil);
    if (validStr) lines.push(`Válido hasta el ${validStr}`);
  }
  if (shareUrl) {
    lines.push("");
    lines.push(`Ver flyer y reservar: ${shareUrl}`);
  }

  return lines.join("\n");
}

export function buildClientInquiryText(
  flyer: Flyer,
  tour: Tour | undefined | null,
  shareUrl: string
): string {
  const subject = tour?.destination
    ? `el viaje a ${tour.destination}${formatShortDate(tour.date) ? ` (${formatShortDate(tour.date)})` : ""}`
    : flyer.name
      ? `la promoción "${flyer.name}"`
      : "un flyer publicado en la web";

  const parts = [`¡Hola! Quiero consultar por ${subject}.`];
  if (shareUrl) {
    parts.push(`Enlace: ${shareUrl}`);
  }
  return parts.join("\n");
}

export function buildWhatsAppUrl(phoneDigits: string, text: string): string {
  const cleanPhone = normalizeWhatsAppDigits(phoneDigits);
  const encoded = encodeURIComponent(text);
  return cleanPhone ? `https://wa.me/${cleanPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildSafeFileName(flyer: Flyer, tour?: Tour | null): string {
  const base = (flyer.name || tour?.destination || "flyer")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9-_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
  const ext = flyer.type === "video" ? "mp4" : "jpg";
  return `${base || "flyer"}.${ext}`;
}

export function openExternalSafely(url: string): void {
  if (typeof document === "undefined") return;
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export async function downloadMediaAsset(url: string, filename: string): Promise<void> {
  if (typeof document === "undefined") return;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error("fetch failed");
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  } catch {
    // Fallback for CORS-restricted external URLs
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  }
}

import type { Reservation, Tour } from "./types";
import type { ValiOutfit } from "./client-experience-utils";
import { resolveCityCoordinates } from "./zone-votes-utils";

export interface SeasonalOutfitMatch {
  outfit: ValiOutfit;
  label: string;
  reason: string;
}

export interface UpcomingTripGreeting {
  tour: Tour;
  reservation: Reservation;
  daysUntil: number;
  destination: string;
}

export interface GroupBudgetEstimate {
  tour: Tour;
  paxCount: number;
  installments: number;
  unitPrice: number;
  totalPrice: number;
  depositTotal: number;
  depositPerPerson: number;
  balanceTotal: number;
  installmentTotal: number;
  installmentPerPerson: number;
  currencySymbol: string;
  summaryText: string;
}

export interface TripSavingsPlan {
  daysUntil: number;
  weeksUntil: number;
  monthsUntil: number;
  perDay: number;
  perWeek: number;
  perMonth: number;
  deposit30: number;
  currencySymbol: string;
  shortLabel: string;
}

export type TourUrgencyBadgeKind = "sold_out" | "low_seats" | "closing_soon";

export interface TourUrgencyBadge {
  kind: TourUrgencyBadgeKind;
  label: string;
}

export type MapRegion =
  | "patagonia"
  | "cuyo"
  | "norte"
  | "litoral"
  | "centro"
  | "costa"
  | "internacional";

export type MapClimate = "nieve" | "playa" | "termas" | "ciudad" | "naturaleza";

export interface DestinationMapPoint {
  x: number;
  y: number;
  lat: number;
  lng: number;
  region: MapRegion;
  climate: MapClimate;
  label: string;
  country: string;
}

function normalizeText(input: string): string {
  return String(input || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseDateSafe(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  if (typeof raw === "object" && raw !== null && typeof (raw as any).toDate === "function") {
    try {
      const d = (raw as any).toDate();
      return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
    } catch {
      return null;
    }
  }
  if (typeof raw === "object" && raw !== null && typeof (raw as any).seconds === "number") {
    const d = new Date((raw as any).seconds * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof raw === "string" || typeof raw === "number") {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function startOfDay(d: Date): Date {
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  return out;
}

function diffDays(target: Date, now: Date): number {
  const ms = startOfDay(target).getTime() - startOfDay(now).getTime();
  return Math.round(ms / 86_400_000);
}

function formatMoney(amount: number, currencySymbol: string): string {
  return `${currencySymbol}${Math.round(amount).toLocaleString("es-AR")}`;
}

/**
 * Vali #2 — Automatic Seasonal Outfits for Argentina (Southern Hemisphere).
 * Returns null in neutral shoulder-season dates so Vali falls back to route-based looks.
 */
export function resolveSeasonalValiOutfit(now: Date = new Date()): SeasonalOutfitMatch | null {
  const month = now.getMonth() + 1; // 1..12
  const day = now.getDate(); // 1..31

  // Festive year-end window: Dec 15 – Dec 31
  if (month === 12 && day >= 15) {
    return { outfit: "festive", label: "Fiestas", reason: "Especial Fiestas de Fin de Año" };
  }

  // Patriotic / Argentina cheer dates: May 25, Jul 9, or Jun 11 – Jul 19 (World Cup window)
  if (
    (month === 5 && day === 25) ||
    (month === 7 && day === 9) ||
    (month === 6 && day >= 11) ||
    (month === 7 && day <= 19)
  ) {
    // Allow Jul 9 & May 25 & June-July tournament window to shine with Argentine jersey
    return { outfit: "argentina", label: "Selección", reason: "Fecha Patria / Aliento Argentino" };
  }

  // Southern Hemisphere Winter: Jun 21 – Sep 20
  if (
    (month === 6 && day >= 21) ||
    month === 7 ||
    month === 8 ||
    (month === 9 && day <= 20)
  ) {
    return { outfit: "winter", label: "Invierno", reason: "Temporada de Invierno" };
  }

  // Southern Hemisphere Summer: Dec 21 – Mar 20
  if (
    (month === 12 && day >= 21) ||
    month === 1 ||
    month === 2 ||
    (month === 3 && day <= 20)
  ) {
    return { outfit: "beach", label: "Verano", reason: "Temporada de Verano" };
  }

  return null;
}

/**
 * Vali #3 — Find closest upcoming trip for a signed-in passenger within `maxDays` days.
 */
export function findUpcomingTripWithinDays(
  reservations: Reservation[],
  tours: Tour[],
  maxDays = 7,
  now: Date = new Date()
): UpcomingTripGreeting | null {
  if (!Array.isArray(reservations) || !Array.isArray(tours) || reservations.length === 0 || tours.length === 0) {
    return null;
  }

  const tourById = new Map<string, Tour>();
  for (const t of tours) {
    if (t && t.id) tourById.set(t.id, t);
  }

  let best: UpcomingTripGreeting | null = null;
  for (const r of reservations) {
    if (!r || !r.tripId) continue;
    const status = String(r.status || "").toLowerCase();
    if (status.includes("cancel") || status.includes("anul")) continue;
    const tour = tourById.get(r.tripId);
    if (!tour) continue;
    const dep = parseDateSafe(tour.date);
    if (!dep) continue;
    const daysUntil = diffDays(dep, now);
    if (daysUntil < 0 || daysUntil > maxDays) continue;
    if (!best || daysUntil < best.daysUntil) {
      best = {
        tour,
        reservation: r,
        daysUntil,
        destination: tour.destination || "tu destino",
      };
    }
  }

  return best;
}

/**
 * Vali #4 — Instant Group Budget Estimator from natural Spanish queries
 * e.g. "somos 4 para Mendoza en 6 cuotas", "para 3 personas a Bariloche", "2 personas carlos paz".
 */
export function estimateGroupTripBudget(
  input: string,
  tours: Tour[],
  now: Date = new Date()
): GroupBudgetEstimate | null {
  const norm = normalizeText(input);
  if (!norm || !Array.isArray(tours) || tours.length === 0) return null;

  const paxMatch =
    norm.match(/\bsomos\s+(\d{1,2})\b/) ||
    norm.match(/\bpara\s+(\d{1,2})\s*(?:personas?|pasajeros?|pax|amigos?|adultos?|viajeros?)?\b/) ||
    norm.match(/\b(\d{1,2})\s*(?:personas?|pasajeros?|pax|amigos?|adultos?|viajeros?)\b/);

  if (!paxMatch) return null;
  const paxCount = Math.min(50, Math.max(1, parseInt(paxMatch[1], 10) || 0));
  if (!Number.isFinite(paxCount) || paxCount < 1) return null;

  const cuotasMatch = norm.match(/\b(\d{1,2})\s*cuotas?\b/);
  const asksCuotas = /\bcuotas?\b/.test(norm);
  const installments = cuotasMatch
    ? Math.min(24, Math.max(1, parseInt(cuotasMatch[1], 10) || 3))
    : asksCuotas
      ? 3
      : 3;

  const upcomingPublic = tours.filter((t) => {
    if (!t || t.isPublic === false || (t as { isArchived?: boolean }).isArchived) return false;
    if (!t.price || t.price <= 0) return false;
    const dep = parseDateSafe(t.date);
    return dep ? diffDays(dep, now) >= 0 : true;
  });

  if (upcomingPublic.length === 0) return null;

  const stopWords = new Set([
    "somos", "para", "en", "con", "los", "las", "del", "por", "que", "sale",
    "cuesta", "saldria", "cuanto", "cuotas", "cuota", "persona", "personas",
    "pasajero", "pasajeros", "pax", "viaje", "viajar", "ir", "al", "la", "el",
    "un", "una", "y", "a", "de", "amigos", "adultos", "viajeros", "presupuesto",
    "precio", "total", "sena", "quiero", "queremos", "me", "nos", "podes", "calcular",
  ]);

  const queryTokens = norm
    .split(" ")
    .filter((w) => w.length >= 3 && !stopWords.has(w) && !/^\d+$/.test(w));

  let bestTour: Tour | null = null;
  let bestScore = 0;

  for (const tour of upcomingPublic) {
    const destNorm = normalizeText(tour.destination || "");
    const tagsNorm = Array.isArray(tour.tags) ? normalizeText(tour.tags.join(" ")) : "";
    const haystack = `${destNorm} ${tagsNorm}`;
    let score = 0;
    for (const token of queryTokens) {
      if (destNorm.includes(token)) score += 3;
      else if (haystack.includes(token)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestTour = tour;
    }
  }

  if (!bestTour || bestScore <= 0) return null;

  const unitPrice = Math.max(0, Number(bestTour.price) || 0);
  const totalPrice = unitPrice * paxCount;
  const depositTotal = Math.round(totalPrice * 0.3);
  const depositPerPerson = Math.round(unitPrice * 0.3);
  const balanceTotal = totalPrice - depositTotal;
  const installmentTotal = Math.ceil(totalPrice / installments);
  const installmentPerPerson = Math.ceil(unitPrice / installments);
  const currencySymbol = bestTour.currency === "USD" ? "U$S" : "$";

  const summaryText = [
    `🧮 **Presupuesto estimado para ${paxCount} ${paxCount === 1 ? "persona" : "personas"} — ${bestTour.destination}**`,
    `• Valor por persona: **${formatMoney(unitPrice, currencySymbol)}**`,
    `• Total del grupo: **${formatMoney(totalPrice, currencySymbol)}**`,
    `• Seña (30%) para congelar lugar: **${formatMoney(depositTotal, currencySymbol)}** (${formatMoney(depositPerPerson, currencySymbol)} c/u)`,
    `• En **${installments} cuotas** de referencia: **${formatMoney(installmentTotal, currencySymbol)}/mes** (${formatMoney(installmentPerPerson, currencySymbol)} por persona)`,
  ].join("\n");

  return {
    tour: bestTour,
    paxCount,
    installments,
    unitPrice,
    totalPrice,
    depositTotal,
    depositPerPerson,
    balanceTotal,
    installmentTotal,
    installmentPerPerson,
    currencySymbol,
    summaryText,
  };
}

/**
 * Web #4 — Savings plan calculator ("Equivale a $X por semana/día hasta la salida").
 */
export function calculateTripSavingsPlan(
  price: number,
  departureDate: Date | string,
  currency: string = "ARS",
  now: Date = new Date()
): TripSavingsPlan | null {
  const numericPrice = Number(price) || 0;
  if (numericPrice <= 0) return null;
  const dep = parseDateSafe(departureDate);
  if (!dep) return null;

  const daysUntil = diffDays(dep, now);
  if (daysUntil < 7) return null;

  const weeksUntil = Math.max(1, Math.ceil(daysUntil / 7));
  const monthsUntil = Math.max(1, Math.round((daysUntil / 30.44) * 10) / 10);
  const perDay = Math.ceil(numericPrice / daysUntil);
  const perWeek = Math.ceil(numericPrice / weeksUntil);
  const perMonth = Math.ceil(numericPrice / Math.max(1, Math.ceil(daysUntil / 30)));
  const deposit30 = Math.round(numericPrice * 0.3);
  const currencySymbol = currency === "USD" ? "U$S" : "$";

  return {
    daysUntil,
    weeksUntil,
    monthsUntil,
    perDay,
    perWeek,
    perMonth,
    deposit30,
    currencySymbol,
    shortLabel: `Equivale a ${formatMoney(perWeek, currencySymbol)}/sem hasta la salida`,
  };
}

/**
 * Web #5 — Real urgency badges for TourCard derived from live availability + departure date.
 */
export function computeTourUrgencyBadges(
  tour: Pick<Tour, "date">,
  availability?: { available: number; capacity: number },
  now: Date = new Date()
): TourUrgencyBadge[] {
  const badges: TourUrgencyBadge[] = [];

  if (availability && availability.capacity > 0) {
    if (availability.available <= 0) {
      badges.push({ kind: "sold_out", label: "Completo" });
      return badges;
    }
    if (availability.available <= 6) {
      badges.push({
        kind: "low_seats",
        label:
          availability.available === 1
            ? "¡Último lugar!"
            : `¡Últimos ${availability.available} lugares!`,
      });
    }
  }

  const dep = parseDateSafe(tour.date);
  if (dep) {
    const daysUntil = diffDays(dep, now);
    if (daysUntil >= 1 && daysUntil <= 7) {
      badges.push({
        kind: "closing_soon",
        label: daysUntil === 1 ? "¡Sale mañana!" : `Cierra en ${daysUntil} días`,
      });
    }
  }

  return badges.slice(0, 2);
}

const DESTINATION_MAP_CATALOG: Array<{
  keywords: string[];
  point: DestinationMapPoint;
}> = [
  { keywords: ["ushuaia", "tierra del fuego"], point: { x: 255, y: 668, lat: -54.8019, lng: -68.3030, region: "patagonia", climate: "nieve", label: "Ushuaia", country: "Argentina" } },
  { keywords: ["calafate", "glaciar", "perito moreno", "chalten"], point: { x: 200, y: 600, lat: -50.3379, lng: -72.2648, region: "patagonia", climate: "nieve", label: "El Calafate", country: "Argentina" } },
  { keywords: ["puerto madryn", "madryn", "peninsula valdes"], point: { x: 300, y: 486, lat: -42.7692, lng: -65.0385, region: "patagonia", climate: "naturaleza", label: "Puerto Madryn", country: "Argentina" } },
  { keywords: ["bariloche", "cerro catedral", "bolson"], point: { x: 185, y: 446, lat: -41.1335, lng: -71.3103, region: "patagonia", climate: "nieve", label: "Bariloche", country: "Argentina" } },
  { keywords: ["san martin de los andes", "villa la angostura", "neuquen"], point: { x: 192, y: 410, lat: -40.1579, lng: -71.3534, region: "patagonia", climate: "nieve", label: "San Martín de los Andes", country: "Argentina" } },
  { keywords: ["las grutas"], point: { x: 295, y: 432, lat: -40.8080, lng: -65.0870, region: "costa", climate: "playa", label: "Las Grutas", country: "Argentina" } },
  { keywords: ["mar del plata", "mardel", "mdq"], point: { x: 356, y: 374, lat: -38.0055, lng: -57.5426, region: "costa", climate: "playa", label: "Mar del Plata", country: "Argentina" } },
  { keywords: ["villa gesell", "pinamar", "san bernardo", "mar de ajo", "costa"], point: { x: 370, y: 356, lat: -37.2639, lng: -56.9730, region: "costa", climate: "playa", label: "Costa Atlántica", country: "Argentina" } },
  { keywords: ["buenos aires", "caba", "tigre", "capital"], point: { x: 355, y: 320, lat: -34.6037, lng: -58.3816, region: "centro", climate: "ciudad", label: "Buenos Aires", country: "Argentina" } },
  { keywords: ["rosario", "santa fe"], point: { x: 325, y: 278, lat: -32.9442, lng: -60.6505, region: "litoral", climate: "ciudad", label: "Rosario", country: "Argentina" } },
  { keywords: ["federacion", "colon", "entre rios", "concordia", "chajari"], point: { x: 358, y: 252, lat: -30.9889, lng: -57.9192, region: "litoral", climate: "termas", label: "Termas de Entre Ríos", country: "Argentina" } },
  { keywords: ["termas de rio hondo", "rio hondo", "santiago del estero"], point: { x: 266, y: 185, lat: -27.4936, lng: -64.8597, region: "norte", climate: "termas", label: "Termas de Río Hondo", country: "Argentina" } },
  { keywords: ["carlos paz", "villa carlos paz", "cordoba", "villa general belgrano", "mina clavero", "sierras", "calamuchita", "cosquin", "la falda"], point: { x: 262, y: 268, lat: -31.4241, lng: -64.4978, region: "centro", climate: "naturaleza", label: "Sierras de Córdoba", country: "Argentina" } },
  { keywords: ["merlo", "san luis", "potrero de los funes"], point: { x: 228, y: 288, lat: -32.3429, lng: -65.0140, region: "cuyo", climate: "naturaleza", label: "Merlo / San Luis", country: "Argentina" } },
  { keywords: ["mendoza", "san rafael", "potrerillos", "bodega", "malargue"], point: { x: 188, y: 300, lat: -32.8895, lng: -68.8458, region: "cuyo", climate: "naturaleza", label: "Mendoza", country: "Argentina" } },
  { keywords: ["san juan", "ischigualasto", "talampaya"], point: { x: 196, y: 245, lat: -31.5375, lng: -68.5364, region: "cuyo", climate: "naturaleza", label: "San Juan / Valle", country: "Argentina" } },
  { keywords: ["tucuman", "tafi del valle"], point: { x: 242, y: 170, lat: -26.8083, lng: -65.2176, region: "norte", climate: "naturaleza", label: "Tucumán", country: "Argentina" } },
  { keywords: ["salta", "cafayate", "cachi"], point: { x: 238, y: 140, lat: -24.7821, lng: -65.4232, region: "norte", climate: "naturaleza", label: "Salta", country: "Argentina" } },
  { keywords: ["jujuy", "purmamarca", "tilcara", "humahuaca", "salinas"], point: { x: 232, y: 112, lat: -23.7469, lng: -65.4997, region: "norte", climate: "naturaleza", label: "Jujuy", country: "Argentina" } },
  { keywords: ["cataratas", "iguazu", "misiones", "puerto iguazu"], point: { x: 405, y: 170, lat: -25.6953, lng: -54.4367, region: "litoral", climate: "naturaleza", label: "Cataratas del Iguazú", country: "Argentina" } },
  { keywords: ["punta del este", "montevideo", "colonia", "uruguay"], point: { x: 404, y: 318, lat: -34.9667, lng: -54.9500, region: "internacional", climate: "playa", label: "Uruguay", country: "Uruguay" } },
  { keywords: ["florianopolis", "floripa", "canasvieiras", "bombas", "bombinhas"], point: { x: 486, y: 215, lat: -27.5954, lng: -48.5480, region: "internacional", climate: "playa", label: "Florianópolis", country: "Brasil" } },
  { keywords: ["camboriu", "balneario camboriu", "torres", "brasil", "brazil"], point: { x: 492, y: 190, lat: -26.9906, lng: -48.6348, region: "internacional", climate: "playa", label: "Balneario Camboriú", country: "Brasil" } },
  { keywords: ["rio de janeiro", "buzios", "arraial", "maceio", "porto de galinhas", "natal", "bahia", "salvador"], point: { x: 506, y: 138, lat: -22.9068, lng: -43.1729, region: "internacional", climate: "playa", label: "Brasil Playas", country: "Brasil" } },
  { keywords: ["santiago", "chile", "vina del mar", "valparaiso"], point: { x: 148, y: 312, lat: -33.4489, lng: -70.6693, region: "internacional", climate: "ciudad", label: "Santiago de Chile", country: "Chile" } },
  { keywords: ["cusco", "machu picchu", "peru", "lima"], point: { x: 172, y: 58, lat: -13.5319, lng: -71.9675, region: "internacional", climate: "naturaleza", label: "Cusco / Perú", country: "Perú" } },
];

/**
 * Web #3 — Projects a destination name onto real GPS coords (for Leaflet) + SVG fallback coords.
 */
export function resolveDestinationMapPoint(destination: string): DestinationMapPoint {
  const norm = normalizeText(destination);
  for (const entry of DESTINATION_MAP_CATALOG) {
    if (entry.keywords.some((kw) => norm.includes(kw))) {
      return entry.point;
    }
  }

  // Fallback using existing coordinate resolver projected onto our regional map box
  const coords = resolveCityCoordinates("", destination);
  const clampedLat = Math.max(-56, Math.min(-12, coords.lat));
  const clampedLng = Math.max(-75, Math.min(-42, coords.lng));
  const x = Math.round(((clampedLng - -75) / (-42 - -75)) * 420 + 70);
  const y = Math.round(((-12 - clampedLat) / (-12 - -56)) * 600 + 60);

  return {
    x: Math.max(40, Math.min(520, x)),
    y: Math.max(45, Math.min(680, y)),
    lat: coords.lat,
    lng: coords.lng,
    region: clampedLat < -38 ? "patagonia" : clampedLng > -52 ? "internacional" : "centro",
    climate: clampedLat < -40 ? "nieve" : "ciudad",
    label: destination.split("-")[0]?.trim() || destination || "Destino",
    country: clampedLng > -52 ? "Regional" : "Argentina",
  };
}

export interface DepartureDayWeatherSummaryExact {
  mode: "departure_day";
  dateIso: string;
  min: number;
  max: number;
  rainProb: number;
  code: number;
  summary: string;
}

export interface DepartureDayWeatherSummaryCurrent {
  mode: "current";
  temp: number;
  code: number;
  summary: string;
}

export type DepartureDayWeatherSummary =
  | DepartureDayWeatherSummaryExact
  | DepartureDayWeatherSummaryCurrent;

export function isValidTourMapLocation(
  loc: unknown
): loc is { lat: number; lng: number; label?: string } {
  if (!loc || typeof loc !== "object") return false;
  const candidate = loc as { lat?: unknown; lng?: unknown };
  return (
    typeof candidate.lat === "number" &&
    Number.isFinite(candidate.lat) &&
    candidate.lat >= -90 &&
    candidate.lat <= 90 &&
    typeof candidate.lng === "number" &&
    Number.isFinite(candidate.lng) &&
    candidate.lng >= -180 &&
    candidate.lng <= 180
  );
}

/**
 * Resolves a Tour's map point, preferring the exact `tour.mapLocation` coordinates
 * selected in Admin/Employee TripForm over heuristic destination name matching.
 */
export function resolveTourMapPoint(
  tour: Pick<Tour, "destination" | "mapLocation">
): DestinationMapPoint {
  const base = resolveDestinationMapPoint(tour?.destination || "");
  if (!isValidTourMapLocation(tour?.mapLocation)) {
    return base;
  }

  const lat = Number(tour.mapLocation.lat.toFixed(6));
  const lng = Number(tour.mapLocation.lng.toFixed(6));
  const clampedLat = Math.max(-56, Math.min(-12, lat));
  const clampedLng = Math.max(-75, Math.min(-42, lng));
  const x = Math.round(((clampedLng - -75) / (-42 - -75)) * 420 + 70);
  const y = Math.round(((-12 - clampedLat) / (-12 - -56)) * 600 + 60);
  const customLabel =
    typeof tour.mapLocation.label === "string" ? tour.mapLocation.label.trim() : "";

  return {
    ...base,
    x: Math.max(40, Math.min(520, x)),
    y: Math.max(45, Math.min(680, y)),
    lat,
    lng,
    label: customLabel || base.label,
  };
}

/**
 * Pure WMO weather code description in Spanish (safe for client & Node tests without Firebase imports).
 */
export function describeWeatherCodeEs(code: number): string {
  switch (Math.round(code)) {
    case 0:
      return "Despejado";
    case 1:
      return "Mayormente despejado";
    case 2:
      return "Parcialmente nublado";
    case 3:
      return "Nublado";
    case 45:
    case 48:
      return "Niebla";
    case 51:
    case 53:
    case 55:
      return "Llovizna";
    case 56:
    case 57:
      return "Llovizna helada";
    case 61:
      return "Lluvia débil";
    case 63:
      return "Lluvia moderada";
    case 65:
      return "Lluvia fuerte";
    case 66:
    case 67:
      return "Lluvia helada";
    case 71:
    case 73:
    case 75:
    case 77:
      return "Nieve";
    case 80:
    case 81:
    case 82:
      return "Chaparrones";
    case 85:
    case 86:
      return "Chaparrones de nieve";
    case 95:
    case 96:
    case 99:
      return "Tormenta eléctrica";
    default:
      return "Clima variable";
  }
}

function toIsoDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Extracts weather for the exact trip departure date from an Open-Meteo `/v1/forecast` payload
 * when the date is within the forecast window (up to 16 days); otherwise returns current weather.
 */
export function extractDepartureDayWeather(
  forecastJson: any,
  departureDate: Date | string | null | undefined
): DepartureDayWeatherSummary | null {
  if (!forecastJson || typeof forecastJson !== "object") return null;

  const dep = parseDateSafe(departureDate);
  const daily = forecastJson.daily;
  if (dep && daily && Array.isArray(daily.time)) {
    // Support both UTC YYYY-MM-DD strings and local Date instances
    const isoTarget =
      typeof departureDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(departureDate.trim())
        ? departureDate.trim().slice(0, 10)
        : toIsoDateKey(dep);

    const idx = daily.time.findIndex((t: unknown) => String(t).slice(0, 10) === isoTarget);
    if (idx >= 0) {
      const min = Math.round(Number(daily.temperature_2m_min?.[idx] ?? 0));
      const max = Math.round(Number(daily.temperature_2m_max?.[idx] ?? 0));
      const rainProb = Math.round(Number(daily.precipitation_probability_max?.[idx] ?? 0));
      const code = Number(daily.weather_code?.[idx] ?? 0);
      return {
        mode: "departure_day",
        dateIso: isoTarget,
        min,
        max,
        rainProb: Math.max(0, Math.min(100, rainProb)),
        code,
        summary: describeWeatherCodeEs(code),
      };
    }
  }

  const current = forecastJson.current;
  if (current && typeof current === "object" && current.temperature_2m !== undefined) {
    const temp = Math.round(Number(current.temperature_2m));
    const code = Number(current.weather_code ?? 0);
    if (Number.isFinite(temp)) {
      return {
        mode: "current",
        temp,
        code,
        summary: describeWeatherCodeEs(code),
      };
    }
  }

  return null;
}


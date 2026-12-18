import type {
  BoardingPoint,
  GeoSettings,
  LocationVote,
  ZoneExpansionMeta,
  ZoneExpansionSettings,
  ZoneExpansionStatus,
} from "./types";

export type ZoneTimeframe = "all" | "7d" | "30d" | "90d";

export interface ZoneCityCluster {
  key: string;
  city: string;
  province: string;
  votesCount: number;
  recentVotes30d: number;
  estimatedPassengers: number;
  contactableVoters: number;
  lastVoteAt: Date | null;
  firstVoteAt: Date | null;
  status: ZoneExpansionStatus;
  targetVotes: number;
  goalProgressPct: number;
  goalReached: boolean;
  notes: string;
  boardingPointId?: string;
  matchedBoardingPointName?: string;
  distanceFromHubKm: number | null;
  coordinates: { lat: number; lng: number; isApproximate: boolean };
  topDestinations: { name: string; count: number }[];
  suggestedNeighborhoods: { name: string; count: number }[];
  frequencyBreakdown: Record<"escapada" | "vacaciones" | "frecuente", number>;
  votes: (LocationVote & { id: string })[];
}

export interface ZoneProvinceSummary {
  province: string;
  provinceKey: string;
  votesCount: number;
  estimatedPassengers: number;
  citiesCount: number;
  contactableVoters: number;
  goalReachedCount: number;
  cities: ZoneCityCluster[];
}

export interface ZoneVotesAnalytics {
  totalVotes: number;
  totalEstimatedPassengers: number;
  votesLast30d: number;
  votesPrevious30d: number;
  growthPct30d: number | null;
  uniqueCities: number;
  uniqueProvinces: number;
  zonesMeetingGoal: number;
  enabledZonesCount: number;
  contactableVoters: number;
  cities: ZoneCityCluster[];
  provinces: ZoneProvinceSummary[];
  monthlySeries: { monthKey: string; label: string; votes: number; passengers: number }[];
  topDesiredDestinations: { name: string; count: number }[];
  statusCounts: Record<ZoneExpansionStatus, number>;
}

export const ZONE_STATUS_META: Record<
  ZoneExpansionStatus,
  { label: string; shortLabel: string; colorHex: string; dotClass: string; textClass: string }
> = {
  new: {
    label: "Nueva demanda",
    shortLabel: "Nueva",
    colorHex: "#64748b",
    dotClass: "bg-slate-500",
    textClass: "text-slate-600 dark:text-slate-300",
  },
  evaluating: {
    label: "En evaluación",
    shortLabel: "Evaluando",
    colorHex: "#d97706",
    dotClass: "bg-amber-500",
    textClass: "text-amber-700 dark:text-amber-400",
  },
  planned: {
    label: "Próxima apertura",
    shortLabel: "Planificada",
    colorHex: "#2563eb",
    dotClass: "bg-blue-600",
    textClass: "text-blue-700 dark:text-blue-400",
  },
  enabled: {
    label: "Zona habilitada",
    shortLabel: "Habilitada",
    colorHex: "#059669",
    dotClass: "bg-emerald-600",
    textClass: "text-emerald-700 dark:text-emerald-400",
  },
  dismissed: {
    label: "Descartada",
    shortLabel: "Descartada",
    colorHex: "#dc2626",
    dotClass: "bg-rose-500",
    textClass: "text-rose-700 dark:text-rose-400",
  },
};

export const DEFAULT_ZONE_EXPANSION_SETTINGS: ZoneExpansionSettings = {
  defaultTargetVotes: 10,
  zones: {},
};

const PROVINCE_COORDINATES: Record<string, { lat: number; lng: number }> = {
  "buenos aires": { lat: -36.6769, lng: -60.5588 },
  "ciudad autonoma de buenos aires": { lat: -34.6037, lng: -58.3816 },
  "capital federal": { lat: -34.6037, lng: -58.3816 },
  catamarca: { lat: -28.4696, lng: -65.7795 },
  chaco: { lat: -27.4514, lng: -58.9867 },
  chubut: { lat: -43.2934, lng: -65.1115 },
  cordoba: { lat: -31.4201, lng: -64.1888 },
  corrientes: { lat: -27.4692, lng: -58.8306 },
  "entre rios": { lat: -31.7413, lng: -60.5115 },
  formosa: { lat: -26.1849, lng: -58.1731 },
  jujuy: { lat: -24.1858, lng: -65.2995 },
  "la pampa": { lat: -36.6167, lng: -64.2833 },
  "la rioja": { lat: -29.4131, lng: -66.8558 },
  mendoza: { lat: -32.8895, lng: -68.8458 },
  misiones: { lat: -27.3671, lng: -55.8961 },
  neuquen: { lat: -38.9516, lng: -68.0591 },
  "rio negro": { lat: -40.8135, lng: -62.9967 },
  salta: { lat: -24.7821, lng: -65.4232 },
  "san juan": { lat: -31.5375, lng: -68.5364 },
  "san luis": { lat: -33.3017, lng: -66.3378 },
  "santa cruz": { lat: -51.6226, lng: -69.2181 },
  "santa fe": { lat: -31.6333, lng: -60.7 },
  "santiago del estero": { lat: -27.7951, lng: -64.2615 },
  "tierra del fuego": { lat: -54.8019, lng: -68.303 },
  tucuman: { lat: -26.8083, lng: -65.2176 },
};

const CITY_COORDINATES: Record<string, { lat: number; lng: number }> = {
  // Santa Fe & Gran Rosario corridor
  "santa fe::rosario": { lat: -32.9442, lng: -60.6505 },
  "santa fe::san lorenzo": { lat: -32.7495, lng: -60.7336 },
  "santa fe::puerto general san martin": { lat: -32.7167, lng: -60.7333 },
  "santa fe::fray luis beltran": { lat: -32.7903, lng: -60.7278 },
  "santa fe::capitan bermudez": { lat: -32.8167, lng: -60.7167 },
  "santa fe::granadero baigorria": { lat: -32.8617, lng: -60.7064 },
  "santa fe::villa gobernador galvez": { lat: -33.0258, lng: -60.6336 },
  "santa fe::funes": { lat: -32.9175, lng: -60.8117 },
  "santa fe::roldan": { lat: -32.8989, lng: -60.9058 },
  "santa fe::perez": { lat: -32.9992, lng: -60.7681 },
  "santa fe::arroyo seco": { lat: -33.1544, lng: -60.5089 },
  "santa fe::villa constitucion": { lat: -33.2281, lng: -60.3292 },
  "santa fe::casilda": { lat: -33.0442, lng: -61.1681 },
  "santa fe::canada de gomez": { lat: -32.8164, lng: -61.3947 },
  "santa fe::carcarana": { lat: -32.8542, lng: -61.1525 },
  "santa fe::timbues": { lat: -32.6656, lng: -60.7908 },
  "santa fe::oliveros": { lat: -32.5767, lng: -60.8547 },
  "santa fe::maciel": { lat: -32.4586, lng: -60.8886 },
  "santa fe::barranquitas": { lat: -31.6167, lng: -60.7333 },
  "santa fe::coronda": { lat: -31.9711, lng: -60.9197 },
  "santa fe::galvez": { lat: -32.0294, lng: -61.2211 },
  "santa fe::santo tome": { lat: -31.6628, lng: -60.7653 },
  "santa fe::santa fe": { lat: -31.6107, lng: -60.6973 },
  "santa fe::esperanza": { lat: -31.4488, lng: -60.9317 },
  "santa fe::rafaela": { lat: -31.2503, lng: -61.4867 },
  "santa fe::sunchales": { lat: -30.9442, lng: -61.5608 },
  "santa fe::venado tuerto": { lat: -33.7456, lng: -61.9688 },
  "santa fe::firmat": { lat: -33.4553, lng: -61.4869 },
  "santa fe::rufino": { lat: -34.2683, lng: -62.7125 },
  "santa fe::reconquista": { lat: -29.15, lng: -59.65 },
  "santa fe::avellaneda": { lat: -29.1175, lng: -59.6583 },
  "santa fe::san justo": { lat: -30.7892, lng: -60.5919 },
  "santa fe::las rosas": { lat: -32.4767, lng: -61.5803 },
  "santa fe::el trebol": { lat: -32.2008, lng: -61.7014 },
  "santa fe::san jorge": { lat: -31.8961, lng: -61.8597 },
  "santa fe::totoras": { lat: -32.5844, lng: -61.1694 },
  "santa fe::armstrong": { lat: -32.7825, lng: -61.6022 },
  // Buenos Aires & CABA
  "buenos aires::san nicolas de los arroyos": { lat: -33.3358, lng: -60.2252 },
  "buenos aires::san nicolas": { lat: -33.3358, lng: -60.2252 },
  "buenos aires::ramallo": { lat: -33.4856, lng: -60.0047 },
  "buenos aires::san pedro": { lat: -33.6794, lng: -59.667 },
  "buenos aires::pergamino": { lat: -33.8899, lng: -60.5736 },
  "buenos aires::junin": { lat: -34.5838, lng: -60.9433 },
  "buenos aires::zarate": { lat: -34.0981, lng: -59.0286 },
  "buenos aires::campana": { lat: -34.1633, lng: -58.9592 },
  "buenos aires::la plata": { lat: -34.9205, lng: -57.9536 },
  "buenos aires::mar del plata": { lat: -38.0055, lng: -57.5426 },
  "buenos aires::bahia blanca": { lat: -38.7183, lng: -62.2663 },
  "buenos aires::tandil": { lat: -37.3217, lng: -59.1332 },
  "buenos aires::olavarria": { lat: -36.8927, lng: -60.3225 },
  "buenos aires::lujan": { lat: -34.5703, lng: -59.105 },
  "buenos aires::pilar": { lat: -34.4587, lng: -58.9142 },
  "buenos aires::tigre": { lat: -34.426, lng: -58.5796 },
  "buenos aires::moron": { lat: -34.6534, lng: -58.6198 },
  "buenos aires::quilmes": { lat: -34.7206, lng: -58.2546 },
  "buenos aires::lomas de zamora": { lat: -34.7609, lng: -58.4063 },
  "buenos aires::avellaneda": { lat: -34.6625, lng: -58.3679 },
  "buenos aires::san isidro": { lat: -34.4708, lng: -58.5286 },
  "buenos aires::vicente lopez": { lat: -34.5252, lng: -58.4728 },
  "buenos aires::mercedes": { lat: -34.6515, lng: -59.4307 },
  "buenos aires::chivilcoy": { lat: -34.8957, lng: -60.0167 },
  "buenos aires::necochea": { lat: -38.5545, lng: -58.7396 },
  // Entre Rios
  "entre rios::parana": { lat: -31.732, lng: -60.5238 },
  "entre rios::victoria": { lat: -32.6184, lng: -60.1548 },
  "entre rios::gualeguaychu": { lat: -33.0094, lng: -58.5172 },
  "entre rios::gualeguay": { lat: -33.1416, lng: -59.3097 },
  "entre rios::concordia": { lat: -31.393, lng: -58.0209 },
  "entre rios::concepcion del uruguay": { lat: -32.4846, lng: -58.2321 },
  "entre rios::colon": { lat: -32.2233, lng: -58.1411 },
  "entre rios::diamante": { lat: -32.0665, lng: -60.6384 },
  "entre rios::nogoya": { lat: -32.3939, lng: -59.7897 },
  "entre rios::villaguay": { lat: -31.8653, lng: -59.0269 },
  // Cordoba
  "cordoba::cordoba": { lat: -31.4201, lng: -64.1888 },
  "cordoba::villa carlos paz": { lat: -31.4241, lng: -64.4978 },
  "cordoba::rio cuarto": { lat: -33.1232, lng: -64.3493 },
  "cordoba::villa maria": { lat: -32.4075, lng: -63.2402 },
  "cordoba::san francisco": { lat: -31.428, lng: -62.0827 },
  "cordoba::marcos juarez": { lat: -32.6978, lng: -62.1067 },
  "cordoba::bell ville": { lat: -32.6259, lng: -62.6887 },
  "cordoba::alta gracia": { lat: -31.6529, lng: -64.4283 },
  "cordoba::jesus maria": { lat: -30.9815, lng: -64.0942 },
  "cordoba::rio tercero": { lat: -32.173, lng: -64.1141 },
  "cordoba::villa dolores": { lat: -31.9459, lng: -65.1896 },
  // Other major national cities
  "mendoza::mendoza": { lat: -32.8895, lng: -68.8458 },
  "mendoza::san rafael": { lat: -34.6177, lng: -68.3301 },
  "mendoza::godoy cruz": { lat: -32.9287, lng: -68.8447 },
  "mendoza::guaymallen": { lat: -32.8977, lng: -68.7867 },
  "tucuman::san miguel de tucuman": { lat: -26.8083, lng: -65.2176 },
  "salta::salta": { lat: -24.7821, lng: -65.4232 },
  "misiones::posadas": { lat: -27.3671, lng: -55.8961 },
  "misiones::puerto iguazu": { lat: -25.5991, lng: -54.5736 },
  "corrientes::corrientes": { lat: -27.4692, lng: -58.8306 },
  "chaco::resistencia": { lat: -27.4514, lng: -58.9867 },
  "neuquen::neuquen": { lat: -38.9516, lng: -68.0591 },
  "rio negro::san carlos de bariloche": { lat: -41.1335, lng: -71.3103 },
  "rio negro::bariloche": { lat: -41.1335, lng: -71.3103 },
  "san luis::san luis": { lat: -33.3017, lng: -66.3378 },
  "san luis::merlo": { lat: -32.3429, lng: -65.014 },
  "san juan::san juan": { lat: -31.5375, lng: -68.5364 },
  "jujuy::san salvador de jujuy": { lat: -24.1858, lng: -65.2995 },
  "la pampa::santa rosa": { lat: -36.6167, lng: -64.2833 },
  "chubut::puerto madryn": { lat: -42.7692, lng: -65.0385 },
  "chubut::comodoro rivadavia": { lat: -45.8656, lng: -67.4822 },
  "santa cruz::el calafate": { lat: -50.3379, lng: -72.2648 },
  "tierra del fuego::ushuaia": { lat: -54.8019, lng: -68.303 },
};

export function normalizeText(value: string): string {
  return (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeZoneKey(province: string, city: string): string {
  return `${normalizeText(province)}::${normalizeText(city)}`;
}

export function parseVoteDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw;
  }
  if (typeof raw === "object" && raw !== null && "toDate" in raw && typeof (raw as { toDate: () => Date }).toDate === "function") {
    const d = (raw as { toDate: () => Date }).toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof raw === "object" && raw !== null && "seconds" in raw && typeof (raw as { seconds: number }).seconds === "number") {
    const d = new Date((raw as { seconds: number }).seconds * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof raw === "string" || typeof raw === "number") {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function hashStringOffset(input: string): { dLat: number; dLng: number } {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  const latNorm = (((hash & 0xff) / 255) - 0.5) * 0.45;
  const lngNorm = ((((hash >> 8) & 0xff) / 255) - 0.5) * 0.45;
  return { dLat: latNorm, dLng: lngNorm };
}

export function resolveCityCoordinates(
  province: string,
  city: string,
  explicitLat?: number,
  explicitLng?: number
): { lat: number; lng: number; isApproximate: boolean } {
  if (
    typeof explicitLat === "number" &&
    typeof explicitLng === "number" &&
    Number.isFinite(explicitLat) &&
    Number.isFinite(explicitLng)
  ) {
    return { lat: explicitLat, lng: explicitLng, isApproximate: false };
  }

  const key = normalizeZoneKey(province, city);
  const exact = CITY_COORDINATES[key];
  if (exact) {
    return { lat: exact.lat, lng: exact.lng, isApproximate: false };
  }

  const provKey = normalizeText(province);
  const provCenter = PROVINCE_COORDINATES[provKey] || { lat: -32.9442, lng: -60.6505 };
  const offset = hashStringOffset(key);
  return {
    lat: Number((provCenter.lat + offset.dLat).toFixed(4)),
    lng: Number((provCenter.lng + offset.dLng).toFixed(4)),
    isApproximate: true,
  };
}

export function filterRawVotesByTimeframe<T extends LocationVote>(
  votes: T[],
  timeframe: ZoneTimeframe,
  now: Date = new Date()
): T[] {
  if (timeframe === "all") return votes;
  const days = timeframe === "7d" ? 7 : timeframe === "30d" ? 30 : 90;
  const cutoff = now.getTime() - days * 24 * 60 * 60 * 1000;
  return votes.filter((v) => {
    const parsed = parseVoteDate(v.createdAt);
    return parsed ? parsed.getTime() >= cutoff : false;
  });
}

function matchBoardingPoint(
  city: string,
  boardingPoints: BoardingPoint[]
): BoardingPoint | undefined {
  const normCity = normalizeText(city);
  if (!normCity || normCity.length < 3) return undefined;
  return boardingPoints.find((bp) => {
    const bpName = normalizeText(bp.name || "");
    const bpCity = normalizeText(bp.city || "");
    if (!bpName && !bpCity) return false;
    return (
      bpCity === normCity ||
      bpName === normCity ||
      bpName.includes(normCity) ||
      (bpCity.length >= 3 && normCity.includes(bpCity))
    );
  });
}

const MONTH_LABELS_ES = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
];

export function aggregateZoneVotes(
  rawVotes: (LocationVote & { id: string })[],
  options: {
    expansionSettings?: ZoneExpansionSettings | null;
    boardingPoints?: BoardingPoint[];
    geoSettings?: GeoSettings | null;
    now?: Date;
  } = {}
): ZoneVotesAnalytics {
  const now = options.now ?? new Date();
  const settings = options.expansionSettings ?? DEFAULT_ZONE_EXPANSION_SETTINGS;
  const defaultTarget = Math.max(1, settings.defaultTargetVotes || 10);
  const boardingPoints = options.boardingPoints ?? [];
  const geoSettings = options.geoSettings ?? null;

  const ms30d = 30 * 24 * 60 * 60 * 1000;
  const cutoff30d = now.getTime() - ms30d;
  const cutoff60d = now.getTime() - ms30d * 2;

  let votesLast30d = 0;
  let votesPrevious30d = 0;
  let totalEstimatedPassengers = 0;
  let totalContactableVoters = 0;

  const destinationGlobalMap = new Map<string, { label: string; count: number }>();
  const monthlyMap = new Map<string, { label: string; votes: number; passengers: number }>();

  // Seed last 6 months so trend chart always has clean continuous points
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = `${MONTH_LABELS_ES[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
    monthlyMap.set(monthKey, { label, votes: 0, passengers: 0 });
  }

  interface CityAccumulator {
    key: string;
    cityCounts: Map<string, number>;
    provinceCounts: Map<string, number>;
    votes: (LocationVote & { id: string })[];
    recentVotes30d: number;
    estimatedPassengers: number;
    contactableVoters: number;
    lastVoteAt: Date | null;
    firstVoteAt: Date | null;
    explicitLat?: number;
    explicitLng?: number;
    destinations: Map<string, { label: string; count: number }>;
    neighborhoods: Map<string, { label: string; count: number }>;
    frequencyBreakdown: Record<"escapada" | "vacaciones" | "frecuente", number>;
  }

  const cityMap = new Map<string, CityAccumulator>();

  for (const vote of rawVotes) {
    const rawProvince = (vote.province || "Sin provincia").trim();
    const rawCity = (vote.city || "Sin localidad").trim();
    const key = normalizeZoneKey(rawProvince, rawCity);
    const pax = Math.max(1, Math.min(50, Number(vote.estimatedPassengers) || 1));
    const parsedDate = parseVoteDate(vote.createdAt);
    const hasContact = Boolean(vote.voterWhatsapp?.trim() || vote.voterEmail?.trim());

    totalEstimatedPassengers += pax;
    if (hasContact) totalContactableVoters += 1;

    if (parsedDate) {
      const ts = parsedDate.getTime();
      if (ts >= cutoff30d) {
        votesLast30d += 1;
      } else if (ts >= cutoff60d) {
        votesPrevious30d += 1;
      }

      const monthKey = `${parsedDate.getFullYear()}-${String(parsedDate.getMonth() + 1).padStart(2, "0")}`;
      const existingMonth = monthlyMap.get(monthKey);
      if (existingMonth) {
        existingMonth.votes += 1;
        existingMonth.passengers += pax;
      }
    }

    let acc = cityMap.get(key);
    if (!acc) {
      acc = {
        key,
        cityCounts: new Map(),
        provinceCounts: new Map(),
        votes: [],
        recentVotes30d: 0,
        estimatedPassengers: 0,
        contactableVoters: 0,
        lastVoteAt: null,
        firstVoteAt: null,
        destinations: new Map(),
        neighborhoods: new Map(),
        frequencyBreakdown: { escapada: 0, vacaciones: 0, frecuente: 0 },
      };
      cityMap.set(key, acc);
    }

    acc.cityCounts.set(rawCity, (acc.cityCounts.get(rawCity) || 0) + 1);
    acc.provinceCounts.set(rawProvince, (acc.provinceCounts.get(rawProvince) || 0) + 1);
    acc.votes.push(vote);
    acc.estimatedPassengers += pax;
    if (hasContact) acc.contactableVoters += 1;

    if (parsedDate) {
      if (parsedDate.getTime() >= cutoff30d) acc.recentVotes30d += 1;
      if (!acc.lastVoteAt || parsedDate > acc.lastVoteAt) acc.lastVoteAt = parsedDate;
      if (!acc.firstVoteAt || parsedDate < acc.firstVoteAt) acc.firstVoteAt = parsedDate;
    }

    if (typeof vote.latitude === "number" && typeof vote.longitude === "number") {
      acc.explicitLat = vote.latitude;
      acc.explicitLng = vote.longitude;
    }

    if (vote.desiredDestination?.trim()) {
      const cleanDest = vote.desiredDestination.trim();
      const destKey = normalizeText(cleanDest);
      const localEntry = acc.destinations.get(destKey);
      if (localEntry) localEntry.count += 1;
      else acc.destinations.set(destKey, { label: cleanDest, count: 1 });

      const globalEntry = destinationGlobalMap.get(destKey);
      if (globalEntry) globalEntry.count += 1;
      else destinationGlobalMap.set(destKey, { label: cleanDest, count: 1 });
    }

    if (vote.neighborhood?.trim()) {
      const cleanNb = vote.neighborhood.trim();
      const nbKey = normalizeText(cleanNb);
      const nbEntry = acc.neighborhoods.get(nbKey);
      if (nbEntry) nbEntry.count += 1;
      else acc.neighborhoods.set(nbKey, { label: cleanNb, count: 1 });
    }

    if (
      vote.preferredFrequency === "escapada" ||
      vote.preferredFrequency === "vacaciones" ||
      vote.preferredFrequency === "frecuente"
    ) {
      acc.frequencyBreakdown[vote.preferredFrequency] += 1;
    }
  }

  const pickCanonicalName = (counts: Map<string, number>, fallback: string) => {
    let best = fallback;
    let bestCount = -1;
    counts.forEach((count, label) => {
      if (count > bestCount || (count === bestCount && label.length > best.length)) {
        best = label;
        bestCount = count;
      }
    });
    return best;
  };

  const statusCounts: Record<ZoneExpansionStatus, number> = {
    new: 0,
    evaluating: 0,
    planned: 0,
    enabled: 0,
    dismissed: 0,
  };

  const cities: ZoneCityCluster[] = [];

  cityMap.forEach((acc) => {
    const city = pickCanonicalName(acc.cityCounts, "Sin localidad");
    const province = pickCanonicalName(acc.provinceCounts, "Sin provincia");
    const meta: ZoneExpansionMeta | undefined = settings.zones?.[acc.key];
    const matchedBp =
      (meta?.boardingPointId
        ? boardingPoints.find((bp) => bp.id === meta.boardingPointId)
        : undefined) || matchBoardingPoint(city, boardingPoints);

    const status: ZoneExpansionStatus =
      meta?.status ?? (matchedBp ? "enabled" : "new");
    statusCounts[status] += 1;

    const targetVotes = Math.max(1, meta?.targetVotes ?? defaultTarget);
    const votesCount = acc.votes.length;
    const goalProgressPct = Math.min(100, Math.round((votesCount / targetVotes) * 100));
    const goalReached = votesCount >= targetVotes;

    const coordinates = resolveCityCoordinates(
      province,
      city,
      acc.explicitLat,
      acc.explicitLng
    );

    const distanceFromHubKm =
      geoSettings &&
      typeof geoSettings.latitude === "number" &&
      typeof geoSettings.longitude === "number"
        ? haversineDistanceKm(
            geoSettings.latitude,
            geoSettings.longitude,
            coordinates.lat,
            coordinates.lng
          )
        : null;

    const sortedVotes = [...acc.votes].sort((a, b) => {
      const da = parseVoteDate(a.createdAt)?.getTime() ?? 0;
      const db = parseVoteDate(b.createdAt)?.getTime() ?? 0;
      return db - da;
    });

    cities.push({
      key: acc.key,
      city,
      province,
      votesCount,
      recentVotes30d: acc.recentVotes30d,
      estimatedPassengers: acc.estimatedPassengers,
      contactableVoters: acc.contactableVoters,
      lastVoteAt: acc.lastVoteAt,
      firstVoteAt: acc.firstVoteAt,
      status,
      targetVotes,
      goalProgressPct,
      goalReached,
      notes: meta?.notes || "",
      boardingPointId: meta?.boardingPointId || matchedBp?.id,
      matchedBoardingPointName: matchedBp?.name,
      distanceFromHubKm,
      coordinates,
      topDestinations: Array.from(acc.destinations.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 5)
        .map((d) => ({ name: d.label, count: d.count })),
      suggestedNeighborhoods: Array.from(acc.neighborhoods.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 5)
        .map((n) => ({ name: n.label, count: n.count })),
      frequencyBreakdown: acc.frequencyBreakdown,
      votes: sortedVotes,
    });
  });

  cities.sort(
    (a, b) =>
      b.votesCount - a.votesCount ||
      b.estimatedPassengers - a.estimatedPassengers ||
      a.city.localeCompare(b.city, "es")
  );

  // Province rollup
  const provinceMap = new Map<string, ZoneProvinceSummary>();
  for (const cluster of cities) {
    const provKey = normalizeText(cluster.province);
    let summary = provinceMap.get(provKey);
    if (!summary) {
      summary = {
        province: cluster.province,
        provinceKey: provKey,
        votesCount: 0,
        estimatedPassengers: 0,
        citiesCount: 0,
        contactableVoters: 0,
        goalReachedCount: 0,
        cities: [],
      };
      provinceMap.set(provKey, summary);
    }
    summary.votesCount += cluster.votesCount;
    summary.estimatedPassengers += cluster.estimatedPassengers;
    summary.citiesCount += 1;
    summary.contactableVoters += cluster.contactableVoters;
    if (cluster.goalReached) summary.goalReachedCount += 1;
    summary.cities.push(cluster);
  }

  const provinces = Array.from(provinceMap.values()).sort(
    (a, b) => b.votesCount - a.votesCount || a.province.localeCompare(b.province, "es")
  );

  const growthPct30d =
    votesPrevious30d > 0
      ? Math.round(((votesLast30d - votesPrevious30d) / votesPrevious30d) * 100)
      : votesLast30d > 0
        ? 100
        : null;

  return {
    totalVotes: rawVotes.length,
    totalEstimatedPassengers,
    votesLast30d,
    votesPrevious30d,
    growthPct30d,
    uniqueCities: cities.length,
    uniqueProvinces: provinces.length,
    zonesMeetingGoal: cities.filter((c) => c.goalReached && c.status !== "dismissed").length,
    enabledZonesCount: statusCounts.enabled,
    contactableVoters: totalContactableVoters,
    cities,
    provinces,
    monthlySeries: Array.from(monthlyMap.entries()).map(([monthKey, val]) => ({
      monthKey,
      ...val,
    })),
    topDesiredDestinations: Array.from(destinationGlobalMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 8)
      .map((d) => ({ name: d.label, count: d.count })),
    statusCounts,
  };
}

export function normalizeArgentineWhatsAppNumber(phone: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("549")) return digits;
  if (digits.startsWith("54")) return `549${digits.slice(2)}`;
  if (digits.startsWith("0")) return `549${digits.slice(1)}`;
  return `549${digits}`;
}

export function buildZoneOpeningWhatsAppUrl(params: {
  phone: string;
  voterName?: string;
  city: string;
  province: string;
  boardingPointName?: string;
  customMessage?: string;
}): string | null {
  const formattedPhone = normalizeArgentineWhatsAppNumber(params.phone);
  if (!formattedPhone) return null;

  const greeting = params.voterName?.trim() ? `¡Hola ${params.voterName.trim()}!` : "¡Hola!";
  const message =
    params.customMessage?.trim() ||
    (params.boardingPointName
      ? `${greeting} ¡Buenas noticias! Gracias a tu voto habilitamos salidas desde ${params.city}, ${params.province} (punto de embarque: ${params.boardingPointName}). ¿Querés que te pasemos los próximos viajes disponibles?`
      : `${greeting} Te escribimos porque votaste para que sumemos salidas desde ${params.city}, ${params.province}. Estamos evaluando abrir el recorrido y queríamos saber qué destinos te interesan.`);

  return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`;
}

export function buildZoneSummaryWhatsAppText(
  analytics: ZoneVotesAnalytics,
  votePageUrl?: string
): string {
  const topCities = analytics.cities.slice(0, 5);
  const lines = [
    `*Resumen de Demanda por Zona*`,
    `Total: ${analytics.totalVotes} votos (${analytics.totalEstimatedPassengers} pasajeros estimados) en ${analytics.uniqueCities} localidades.`,
    "",
    "*Top localidades más votadas:*",
    ...topCities.map(
      (c, idx) =>
        `${idx + 1}. ${c.city} (${c.province}) — ${c.votesCount} votos · ${ZONE_STATUS_META[c.status].shortLabel}`
    ),
  ];

  if (votePageUrl) {
    lines.push("", `Link para sumar nuevos votos: ${votePageUrl}`);
  }

  return lines.join("\n");
}

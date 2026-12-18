import type { Reservation, Tour } from "./types";

export type AnalyticsRange = "24h" | "7d" | "30d" | "90d";
export type DeviceType = "mobile" | "tablet" | "desktop";

export interface AnalyticsPresenceLike {
  sessionId: string;
  userId?: string | null;
  role?: string;
  path: string;
  lastSeen?: unknown;
  userAgent?: string;
  deviceType?: DeviceType;
  browser?: string;
  source?: string;
}

export interface AnalyticsPageViewLike {
  id: string;
  path: string;
  timestamp?: unknown;
  userId?: string | null;
  role?: string;
  sessionId?: string;
  deviceType?: DeviceType;
  browser?: string;
  source?: string;
  referrer?: string | null;
  utmSource?: string | null;
}

export interface AnalyticsKpis {
  activeNow: number;
  activePublicNow: number;
  activeStaffNow: number;
  totalViews: number;
  viewsDeltaPct: number | null;
  uniqueSessions: number;
  sessionsDeltaPct: number | null;
  pagesPerSession: number;
  bounceRatePct: number;
  uniquePagesCount: number;
  bookingPageViews: number;
  reservationsInPeriod: number;
  bookingConversionPct: number;
  viewsToday: number;
  adminViewsExcludedCount: number;
}

export interface TrafficTimePoint {
  key: string;
  label: string;
  views: number;
  sessions: number;
  bookingViews: number;
}

export interface HourlyActivityPoint {
  hour: number;
  label: string;
  views: number;
}

export interface TopPageRow {
  path: string;
  label: string;
  category: "public" | "booking" | "admin";
  views: number;
  uniqueSessions: number;
  sharePct: number;
}

export interface TopDestinationViewRow {
  tourId: string;
  destination: string;
  views: number;
  uniqueSessions: number;
  reservationsCount: number;
  conversionPct: number;
  path: string;
}

export interface BreakdownRow {
  key: string;
  label: string;
  count: number;
  sharePct: number;
}

export interface FunnelStep {
  id: string;
  label: string;
  description: string;
  count: number;
  shareFromTopPct: number;
  stepConversionPct: number | null;
}

export interface AnalyticsReport {
  range: AnalyticsRange;
  kpis: AnalyticsKpis;
  trafficSeries: TrafficTimePoint[];
  hourlyDistribution: HourlyActivityPoint[];
  topPages: TopPageRow[];
  topDestinations: TopDestinationViewRow[];
  sourcesBreakdown: BreakdownRow[];
  devicesBreakdown: BreakdownRow[];
  browsersBreakdown: BreakdownRow[];
  rolesBreakdown: BreakdownRow[];
  funnelSteps: FunnelStep[];
}

export interface ComputeAnalyticsInput {
  allViews: AnalyticsPageViewLike[];
  activeUsers: AnalyticsPresenceLike[];
  tours?: Tour[];
  reservations?: Reservation[];
  range: AnalyticsRange;
  includeAdminTraffic: boolean;
  now?: Date;
}

const MONTH_SHORT_ES = [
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

const STATIC_ROUTE_LABELS: Record<string, string> = {
  "/": "Inicio",
  "/trips": "Catálogo de Viajes",
  "/flyers": "Flyers y Promos",
  "/raffles": "Sorteos y Tómbola",
  "/community": "Comunidad",
  "/benefits": "Beneficios",
  "/contact": "Contacto",
  "/login": "Iniciar Sesión",
  "/register": "Registro",
  "/profile": "Perfil de Pasajero",
  "/admin/dashboard": "Admin · Panel Principal",
  "/admin/dashboard/analytics": "Admin · Analítica",
  "/admin/dashboard/reservations": "Admin · Reservas",
  "/admin/dashboard/trips": "Admin · Viajes",
  "/admin/dashboard/passengers": "Admin · Pasajeros",
  "/admin/dashboard/reports": "Admin · Reportes",
  "/admin/dashboard/billing": "Admin · Facturación ARCA",
  "/admin/dashboard/raffles": "Admin · Sorteos",
  "/admin/dashboard/sellers": "Admin · Vendedores",
  "/admin/dashboard/tickets": "Admin · Tickets",
  "/admin/dashboard/settings": "Admin · Configuración",
  "/admin/dashboard/votes": "Admin · Votos por Zona",
  "/admin/dashboard/flyers": "Admin · Flyers",
};

const ROLE_LABELS_ES: Record<string, string> = {
  visitor: "Visitante",
  passenger: "Pasajero",
  employee: "Empleado",
  admin: "Administrador",
};

const DEVICE_LABELS_ES: Record<DeviceType, string> = {
  mobile: "Móvil",
  tablet: "Tablet",
  desktop: "Escritorio",
};

export function toAnalyticsDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "object" && value !== null) {
    const ts = value as { toDate?: () => Date; seconds?: number };
    if (typeof ts.toDate === "function") {
      try {
        const d = ts.toDate();
        return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
      } catch {
        return null;
      }
    }
    if (typeof ts.seconds === "number") {
      const d = new Date(ts.seconds * 1000);
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
  if (typeof value === "string" || typeof value === "number") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function parseDeviceType(userAgent?: string, screenWidth?: number): DeviceType {
  const ua = (userAgent || "").toLowerCase();
  if (/ipad|tablet|playbook|silk|(android(?!.*mobi))/i.test(ua)) {
    return "tablet";
  }
  if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) {
    return "mobile";
  }
  if (typeof screenWidth === "number" && screenWidth > 0) {
    if (screenWidth < 768) return "mobile";
    if (screenWidth < 1024) return "tablet";
  }
  return "desktop";
}

export function parseBrowserName(userAgent?: string): string {
  const ua = userAgent || "";
  if (!ua) return "Desconocido";
  if (/Edg\//i.test(ua)) return "Edge";
  if (/OPR\/|Opera/i.test(ua)) return "Opera";
  if (/Firefox\//i.test(ua)) return "Firefox";
  if (/Instagram/i.test(ua)) return "Instagram WebView";
  if (/FBAN|FBAV/i.test(ua)) return "Facebook WebView";
  if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) return "Chrome";
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return "Safari";
  return "Otro";
}

export function normalizeReferrerSource(
  referrer?: string | null,
  utmSource?: string | null,
  currentHostname?: string
): string {
  const cleanUtm = (utmSource || "").trim().toLowerCase();
  if (cleanUtm) {
    if (cleanUtm.includes("insta") || cleanUtm === "ig") return "Instagram";
    if (cleanUtm.includes("face") || cleanUtm === "fb") return "Facebook";
    if (cleanUtm.includes("whats") || cleanUtm === "wa") return "WhatsApp";
    if (cleanUtm.includes("google")) return "Google";
    if (cleanUtm.includes("tiktok")) return "TikTok";
    if (cleanUtm.includes("youtube")) return "YouTube";
    return cleanUtm.charAt(0).toUpperCase() + cleanUtm.slice(1);
  }

  const rawRef = (referrer || "").trim();
  if (!rawRef) return "Directo";

  try {
    const parsed = new URL(rawRef);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const ownHost = (currentHostname || "").toLowerCase().replace(/^www\./, "");
    if (ownHost && host === ownHost) return "Directo";
    if (host.includes("instagram.com")) return "Instagram";
    if (host.includes("facebook.com") || host.includes("fb.com")) return "Facebook";
    if (host.includes("google.")) return "Google";
    if (host.includes("whatsapp.com") || host === "wa.me") return "WhatsApp";
    if (host.includes("tiktok.com")) return "TikTok";
    if (host.includes("youtube.com") || host === "youtu.be") return "YouTube";
    if (host.includes("t.co") || host.includes("x.com") || host.includes("twitter.com")) {
      return "X / Twitter";
    }
    if (host.includes("bing.com")) return "Bing";
    return host;
  } catch {
    return "Directo";
  }
}

export function isAdminPath(path: string): boolean {
  const clean = (path || "").trim();
  return clean.startsWith("/admin") || clean.startsWith("/employee");
}

export function extractBookingTourId(path: string): string | null {
  const match = (path || "").match(/^\/booking\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export function getFriendlyPathLabel(
  path: string,
  toursById?: Map<string, Tour>
): string {
  const normalized = (path || "/").split("?")[0] || "/";
  if (STATIC_ROUTE_LABELS[normalized]) {
    return STATIC_ROUTE_LABELS[normalized];
  }
  const bookingTourId = extractBookingTourId(normalized);
  if (bookingTourId) {
    const tour = toursById?.get(bookingTourId);
    return tour?.destination ? `Reserva · ${tour.destination}` : `Reserva · ${bookingTourId}`;
  }
  if (normalized.startsWith("/raffles/")) {
    return "Sorteo · Detalle / Vivo";
  }
  if (normalized.startsWith("/admin/dashboard/")) {
    const section = normalized.replace("/admin/dashboard/", "").split("/")[0];
    return `Admin · ${section.charAt(0).toUpperCase() + section.slice(1)}`;
  }
  return normalized;
}

export function getRoleLabelEs(role?: string | null): string {
  const key = (role || "visitor").toLowerCase();
  return ROLE_LABELS_ES[key] || role || "Visitante";
}

export function getRangeDays(range: AnalyticsRange): number {
  switch (range) {
    case "24h":
      return 1;
    case "7d":
      return 7;
    case "30d":
      return 30;
    case "90d":
      return 90;
  }
}

function getSessionKey(view: AnalyticsPageViewLike, timestamp: Date | null): string {
  if (view.sessionId) return view.sessionId;
  if (view.userId) return `u:${view.userId}`;
  // Fallback heuristic for legacy page_views without sessionId: group by role + 30-min bucket
  const bucket = timestamp ? Math.floor(timestamp.getTime() / (30 * 60 * 1000)) : 0;
  return `legacy:${view.role || "visitor"}:${bucket}`;
}

function calcDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0 && current <= 0) return null;
  if (previous <= 0) return 100;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function toBreakdownRows(
  map: Map<string, number>,
  total: number,
  labelResolver?: (key: string) => string
): BreakdownRow[] {
  return Array.from(map.entries())
    .map(([key, count]) => ({
      key,
      label: labelResolver ? labelResolver(key) : key,
      count,
      sharePct: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count);
}

export function computeAnalyticsReport(input: ComputeAnalyticsInput): AnalyticsReport {
  const now = input.now ?? new Date();
  const rangeMs = getRangeDays(input.range) * 24 * 60 * 60 * 1000;
  const currentStartMs = now.getTime() - rangeMs;
  const previousStartMs = currentStartMs - rangeMs;
  const todayStartMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const activeCutoffMs = now.getTime() - 5 * 60 * 1000;

  const toursById = new Map<string, Tour>();
  for (const t of input.tours ?? []) {
    toursById.set(t.id, t);
  }

  // Active users dynamically filtered to last 5 minutes
  const freshActiveUsers = input.activeUsers.filter((u) => {
    const dt = toAnalyticsDate(u.lastSeen);
    return !dt || dt.getTime() >= activeCutoffMs;
  });

  const activeStaffNow = freshActiveUsers.filter(
    (u) => u.role === "admin" || u.role === "employee" || isAdminPath(u.path)
  ).length;
  const activePublicNow = Math.max(0, freshActiveUsers.length - activeStaffNow);

  // Partition views into current period and previous comparison period
  const currentViews: Array<{ view: AnalyticsPageViewLike; date: Date; sessionKey: string }> = [];
  const previousViews: Array<{ view: AnalyticsPageViewLike; date: Date; sessionKey: string }> = [];
  let adminViewsExcludedCount = 0;

  for (const view of input.allViews) {
    const date = toAnalyticsDate(view.timestamp);
    if (!date) continue;
    const ms = date.getTime();
    if (ms > now.getTime() + 60_000) continue;

    const adminTraffic =
      isAdminPath(view.path) || view.role === "admin" || view.role === "employee";
    if (!input.includeAdminTraffic && adminTraffic) {
      if (ms >= currentStartMs) {
        adminViewsExcludedCount += 1;
      }
      continue;
    }

    const sessionKey = getSessionKey(view, date);
    if (ms >= currentStartMs) {
      currentViews.push({ view, date, sessionKey });
    } else if (ms >= previousStartMs) {
      previousViews.push({ view, date, sessionKey });
    }
  }

  // Session-level metrics (current & previous)
  const currentSessionCounts = new Map<string, number>();
  const previousSessionSet = new Set<string>();
  const uniquePathSet = new Set<string>();
  let viewsToday = 0;
  let bookingPageViews = 0;

  // Funnel session sets
  const funnelCatalogSessions = new Set<string>();
  const funnelTripsOrBookingSessions = new Set<string>();
  const funnelBookingSessions = new Set<string>();

  for (const item of currentViews) {
    currentSessionCounts.set(
      item.sessionKey,
      (currentSessionCounts.get(item.sessionKey) ?? 0) + 1
    );
    const cleanPath = (item.view.path || "/").split("?")[0] || "/";
    uniquePathSet.add(cleanPath);

    if (item.date.getTime() >= todayStartMs) {
      viewsToday += 1;
    }

    const isBooking = cleanPath.startsWith("/booking/");
    if (isBooking) {
      bookingPageViews += 1;
      funnelBookingSessions.add(item.sessionKey);
      funnelTripsOrBookingSessions.add(item.sessionKey);
      funnelCatalogSessions.add(item.sessionKey);
    } else if (
      cleanPath === "/trips" ||
      cleanPath === "/flyers" ||
      cleanPath === "/raffles"
    ) {
      funnelTripsOrBookingSessions.add(item.sessionKey);
      funnelCatalogSessions.add(item.sessionKey);
    } else if (!isAdminPath(cleanPath)) {
      funnelCatalogSessions.add(item.sessionKey);
    }
  }

  for (const item of previousViews) {
    previousSessionSet.add(item.sessionKey);
  }

  const uniqueSessions = currentSessionCounts.size;
  const totalViews = currentViews.length;
  const pagesPerSession =
    uniqueSessions > 0 ? Math.round((totalViews / uniqueSessions) * 10) / 10 : 0;

  let singlePageSessions = 0;
  for (const count of currentSessionCounts.values()) {
    if (count === 1) singlePageSessions += 1;
  }
  const bounceRatePct =
    uniqueSessions > 0 ? Math.round((singlePageSessions / uniqueSessions) * 1000) / 10 : 0;

  // Reservations in same period (real business conversions)
  const reservationsByTourInPeriod = new Map<string, number>();
  let reservationsInPeriod = 0;
  for (const res of input.reservations ?? []) {
    const r = res as Reservation & { createdAt?: unknown; date?: unknown };
    const rDate = toAnalyticsDate(r.createdAt) ?? toAnalyticsDate(r.date);
    if (rDate && rDate.getTime() >= currentStartMs && rDate.getTime() <= now.getTime()) {
      reservationsInPeriod += 1;
      if (res.tripId) {
        reservationsByTourInPeriod.set(
          res.tripId,
          (reservationsByTourInPeriod.get(res.tripId) ?? 0) + 1
        );
      }
    }
  }

  const bookingConversionPct =
    funnelBookingSessions.size > 0
      ? Math.min(
          100,
          Math.round((reservationsInPeriod / funnelBookingSessions.size) * 1000) / 10
        )
      : 0;

  // Traffic time series (hourly for 24h, daily for 7d/30d/90d)
  const seriesMap = new Map<
    string,
    { label: string; views: number; bookingViews: number; sessions: Set<string> }
  >();

  if (input.range === "24h") {
    for (let i = 23; i >= 0; i--) {
      const slot = new Date(now.getTime() - i * 60 * 60 * 1000);
      const key = `${slot.getFullYear()}-${slot.getMonth()}-${slot.getDate()}-${slot.getHours()}`;
      const label = `${String(slot.getHours()).padStart(2, "0")}:00`;
      seriesMap.set(key, { label, views: 0, bookingViews: 0, sessions: new Set() });
    }
    for (const item of currentViews) {
      const d = item.date;
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${d.getHours()}`;
      const bucket = seriesMap.get(key);
      if (!bucket) continue;
      bucket.views += 1;
      bucket.sessions.add(item.sessionKey);
      if ((item.view.path || "").startsWith("/booking/")) {
        bucket.bookingViews += 1;
      }
    }
  } else {
    const days = getRangeDays(input.range);
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate()
      ).padStart(2, "0")}`;
      const label = `${d.getDate()} ${MONTH_SHORT_ES[d.getMonth()]}`;
      seriesMap.set(key, { label, views: 0, bookingViews: 0, sessions: new Set() });
    }
    for (const item of currentViews) {
      const d = item.date;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate()
      ).padStart(2, "0")}`;
      const bucket = seriesMap.get(key);
      if (!bucket) continue;
      bucket.views += 1;
      bucket.sessions.add(item.sessionKey);
      if ((item.view.path || "").startsWith("/booking/")) {
        bucket.bookingViews += 1;
      }
    }
  }

  const trafficSeries: TrafficTimePoint[] = Array.from(seriesMap.entries()).map(
    ([key, b]) => ({
      key,
      label: b.label,
      views: b.views,
      sessions: b.sessions.size,
      bookingViews: b.bookingViews,
    })
  );

  // Hourly activity heatmap (0-23h)
  const hourlyCounts = new Array<number>(24).fill(0);
  for (const item of currentViews) {
    hourlyCounts[item.date.getHours()] += 1;
  }
  const hourlyDistribution: HourlyActivityPoint[] = hourlyCounts.map((views, hour) => ({
    hour,
    label: `${String(hour).padStart(2, "0")}h`,
    views,
  }));

  // Top pages + Top destinations viewed
  const pageAgg = new Map<string, { views: number; sessions: Set<string> }>();
  const tourAgg = new Map<string, { views: number; sessions: Set<string>; path: string }>();
  const sourceAgg = new Map<string, number>();
  const deviceAgg = new Map<string, number>();
  const browserAgg = new Map<string, number>();
  const roleAgg = new Map<string, number>();

  for (const item of currentViews) {
    const cleanPath = (item.view.path || "/").split("?")[0] || "/";
    let pEntry = pageAgg.get(cleanPath);
    if (!pEntry) {
      pEntry = { views: 0, sessions: new Set() };
      pageAgg.set(cleanPath, pEntry);
    }
    pEntry.views += 1;
    pEntry.sessions.add(item.sessionKey);

    const tourId = extractBookingTourId(cleanPath);
    if (tourId) {
      let tEntry = tourAgg.get(tourId);
      if (!tEntry) {
        tEntry = { views: 0, sessions: new Set(), path: cleanPath };
        tourAgg.set(tourId, tEntry);
      }
      tEntry.views += 1;
      tEntry.sessions.add(item.sessionKey);
    }

    const source =
      item.view.source ||
      normalizeReferrerSource(item.view.referrer, item.view.utmSource);
    sourceAgg.set(source, (sourceAgg.get(source) ?? 0) + 1);

    const device: DeviceType = item.view.deviceType || "desktop";
    deviceAgg.set(device, (deviceAgg.get(device) ?? 0) + 1);

    const browser = item.view.browser || "Desconocido";
    browserAgg.set(browser, (browserAgg.get(browser) ?? 0) + 1);

    const role = item.view.role || "visitor";
    roleAgg.set(role, (roleAgg.get(role) ?? 0) + 1);
  }

  const topPages: TopPageRow[] = Array.from(pageAgg.entries())
    .map(([path, agg]) => ({
      path,
      label: getFriendlyPathLabel(path, toursById),
      category: (isAdminPath(path)
        ? "admin"
        : path.startsWith("/booking/")
          ? "booking"
          : "public") as "public" | "booking" | "admin",
      views: agg.views,
      uniqueSessions: agg.sessions.size,
      sharePct: totalViews > 0 ? Math.round((agg.views / totalViews) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.views - a.views)
    .slice(0, 12);

  const topDestinations: TopDestinationViewRow[] = Array.from(tourAgg.entries())
    .map(([tourId, agg]) => {
      const tour = toursById.get(tourId);
      const resCount = reservationsByTourInPeriod.get(tourId) ?? 0;
      const uniqueSess = agg.sessions.size;
      return {
        tourId,
        destination: tour?.destination || `Viaje #${tourId.slice(0, 6)}`,
        views: agg.views,
        uniqueSessions: uniqueSess,
        reservationsCount: resCount,
        conversionPct:
          uniqueSess > 0 ? Math.min(100, Math.round((resCount / uniqueSess) * 1000) / 10) : 0,
        path: agg.path,
      };
    })
    .sort((a, b) => b.views - a.views)
    .slice(0, 10);

  // Travel agency conversion funnel
  const topFunnelCount = Math.max(
    funnelCatalogSessions.size,
    funnelTripsOrBookingSessions.size,
    funnelBookingSessions.size,
    reservationsInPeriod
  );
  const rawSteps = [
    {
      id: "landing",
      label: "Sesiones en el Sitio",
      description: "Visitantes únicos navegando páginas públicas",
      count: funnelCatalogSessions.size,
    },
    {
      id: "explore",
      label: "Exploración de Oferta",
      description: "Vieron catálogo de viajes, flyers o sorteos",
      count: funnelTripsOrBookingSessions.size,
    },
    {
      id: "booking-view",
      label: "Intención de Reserva",
      description: "Ingresaron a la ficha de reserva de un viaje",
      count: funnelBookingSessions.size,
    },
    {
      id: "booked",
      label: "Reservas Registradas",
      description: "Reservas creadas en el mismo período",
      count: reservationsInPeriod,
    },
  ];

  const funnelSteps: FunnelStep[] = rawSteps.map((step, index) => {
    const prevCount = index > 0 ? rawSteps[index - 1].count : null;
    const stepConversionPct =
      prevCount !== null && prevCount > 0
        ? Math.min(100, Math.round((step.count / prevCount) * 1000) / 10)
        : null;
    const shareFromTopPct =
      topFunnelCount > 0
        ? Math.min(100, Math.round((step.count / topFunnelCount) * 1000) / 10)
        : 0;
    return {
      ...step,
      shareFromTopPct,
      stepConversionPct,
    };
  });

  return {
    range: input.range,
    kpis: {
      activeNow: freshActiveUsers.length,
      activePublicNow,
      activeStaffNow,
      totalViews,
      viewsDeltaPct: calcDeltaPct(totalViews, previousViews.length),
      uniqueSessions,
      sessionsDeltaPct: calcDeltaPct(uniqueSessions, previousSessionSet.size),
      pagesPerSession,
      bounceRatePct,
      uniquePagesCount: uniquePathSet.size,
      bookingPageViews,
      reservationsInPeriod,
      bookingConversionPct,
      viewsToday,
      adminViewsExcludedCount,
    },
    trafficSeries,
    hourlyDistribution,
    topPages,
    topDestinations,
    sourcesBreakdown: toBreakdownRows(sourceAgg, totalViews),
    devicesBreakdown: toBreakdownRows(
      deviceAgg,
      totalViews,
      (k) => DEVICE_LABELS_ES[k as DeviceType] || k
    ),
    browsersBreakdown: toBreakdownRows(browserAgg, totalViews),
    rolesBreakdown: toBreakdownRows(roleAgg, totalViews, (k) => getRoleLabelEs(k)),
    funnelSteps,
  };
}

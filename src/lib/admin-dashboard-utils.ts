import type {
  ArcaInvoice,
  ArcaSettings,
  CommissionSettings,
  CustomLayoutConfig,
  Employee,
  Flyer,
  LayoutCategory,
  LocationVote,
  Passenger,
  PaymentMethod,
  Reservation,
  Seller,
  ExtraCost,
  Tour,
  TourCategory,
} from "./types";

export type DashboardPeriod = "7d" | "30d" | "90d" | "year" | "all";
export type DashboardCurrency = "ARS" | "USD";

export interface DashboardRaffleSummary {
  id: string;
  title?: string;
  status?: string;
  totalTicketsIssued?: number;
  uniqueParticipantsCount?: number;
  drawDate?: unknown;
  endDate?: unknown;
}

export interface DashboardInput {
  tours: Tour[];
  reservations: Reservation[];
  passengers: Passenger[];
  sellers: Seller[];
  employees?: Employee[];
  invoices?: Array<ArcaInvoice & { id?: string }>;
  arcaSettings?: ArcaSettings | null;
  raffles?: DashboardRaffleSummary[];
  locationVotes?: Array<LocationVote & { id?: string }>;
  flyers?: Flyer[];
  commissionSettings?: CommissionSettings | null;
  layoutsConfig?: Record<LayoutCategory, Record<string, CustomLayoutConfig>> | null;
  period: DashboardPeriod;
  currency: DashboardCurrency;
  now?: Date;
}

export interface DashboardKpis {
  currency: DashboardCurrency;
  secondaryCurrency: DashboardCurrency;
  committedRevenue: number;
  collectedRevenue: number;
  pendingReceivables: number;
  pendingReservationsCount: number;
  collectionRatePct: number;
  estimatedCosts: number;
  estimatedNetProfit: number;
  estimatedMarginPct: number;
  totalReservations: number;
  confirmedReservations: number;
  pendingConfirmationReservations: number;
  totalPax: number;
  totalRegisteredPassengers: number;
  upcomingTripsCount: number;
  avgUpcomingOccupancyPct: number;
  totalUpcomingOccupiedSeats: number;
  totalUpcomingCapacity: number;
  revenueDeltaPct: number | null;
  reservationsDeltaPct: number | null;
  secondaryCommittedRevenue: number;
  secondaryCollectedRevenue: number;
}

export interface MonthlyPerformancePoint {
  monthKey: string;
  label: string;
  committed: number;
  collected: number;
  estimatedCost: number;
  reservations: number;
  pax: number;
}

export interface CategoryPerformanceRow {
  category: TourCategory;
  label: string;
  tripsCount: number;
  reservationsCount: number;
  paxCount: number;
  committed: number;
  collected: number;
  estimatedCost: number;
  netProfit: number;
  marginPct: number;
}

export interface PaymentMethodSlice {
  method: PaymentMethod | "Sin especificar";
  amount: number;
  count: number;
  sharePct: number;
}

export interface PaymentStatusSlice {
  status: "Pagado" | "Parcial" | "Pendiente";
  count: number;
  amount: number;
  sharePct: number;
}

export interface UpcomingDepartureRow {
  tourId: string;
  destination: string;
  date: Date;
  daysUntil: number;
  category: TourCategory;
  currency: DashboardCurrency;
  capacity: number;
  occupied: number;
  availableSeats: number;
  occupancyPct: number;
  unitsCount: number;
  reservationsCount: number;
  confirmedCount: number;
  pendingCount: number;
  revenue: number;
  collected: number;
  pendingBalance: number;
  estimatedCost: number;
  marginPct: number;
  missingDataCount: number;
  isPublic: boolean;
  isFeatured: boolean;
}

export interface SellerLeaderboardRow {
  sellerId: string;
  name: string;
  reservationsCount: number;
  paxCount: number;
  committedRevenue: number;
  collectedRevenue: number;
  estimatedCommission: number;
  collectionRatePct: number;
}

export type AlertSeverity = "critical" | "warning" | "info";

export interface OperationalAlert {
  id: string;
  severity: AlertSeverity;
  title: string;
  detail: string;
  href: string;
  actionLabel: string;
  metric?: string;
}

export interface RecentReservationRow {
  id: string;
  passengerName: string;
  destination: string;
  tourId: string;
  paxCount: number;
  finalPrice: number;
  paidAmount: number;
  pendingAmount: number;
  currency: DashboardCurrency;
  status: "Confirmado" | "Pendiente";
  paymentStatus: "Pagado" | "Parcial" | "Pendiente";
  sellerName: string;
  createdAt: Date | null;
}

export interface ModulePulseSummary {
  invoicesThisMonthCount: number;
  invoicesThisMonthTotal: number;
  arcaConfigured: boolean;
  arcaEnvironment: "homologacion" | "produccion" | "unconfigured";
  activeRafflesCount: number;
  totalRaffleTickets: number;
  totalLocationVotes: number;
  topVotedLocation: string | null;
  topVotedCount: number;
  activeFlyersCount: number;
  totalEmployeesCount: number;
  activeSellersCount: number;
}

export interface AdminDashboardSnapshot {
  kpis: DashboardKpis;
  monthlySeries: MonthlyPerformancePoint[];
  categoryPerformance: CategoryPerformanceRow[];
  paymentMethodBreakdown: PaymentMethodSlice[];
  paymentStatusBreakdown: PaymentStatusSlice[];
  upcomingDepartures: UpcomingDepartureRow[];
  sellerLeaderboard: SellerLeaderboardRow[];
  operationalAlerts: OperationalAlert[];
  recentReservations: RecentReservationRow[];
  modulePulse: ModulePulseSummary;
}

export interface DashboardSearchResult {
  id: string;
  kind: "trip" | "reservation" | "passenger";
  title: string;
  subtitle: string;
  meta: string;
  href: string;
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

const CATEGORY_LABELS: Record<TourCategory, string> = {
  miniturismo: "Miniturismo",
  nacional: "Nacional",
  internacional: "Internacional",
};

const DEFAULT_CAPACITY_BY_CATEGORY: Record<LayoutCategory, number> = {
  vehicles: 46,
  airplanes: 160,
  cruises: 80,
};

export function toSafeDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === "object" && value !== null) {
    const maybeTs = value as { toDate?: () => Date; seconds?: number; nanoseconds?: number };
    if (typeof maybeTs.toDate === "function") {
      try {
        const d = maybeTs.toDate();
        return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
      } catch {
        return null;
      }
    }
    if (typeof maybeTs.seconds === "number") {
      const d = new Date(maybeTs.seconds * 1000);
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
  if (typeof value === "string" || typeof value === "number") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function formatDashboardCurrency(
  amount: number,
  currency: DashboardCurrency = "ARS"
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatCompactCurrency(
  amount: number,
  currency: DashboardCurrency = "ARS"
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const prefix = currency === "USD" ? "US$" : "$";
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  if (abs >= 1_000_000) return `${sign}${prefix}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${prefix}${Math.round(abs / 1_000)}k`;
  return `${sign}${prefix}${Math.round(abs)}`;
}

export function getTourCurrency(tour?: Tour | null): DashboardCurrency {
  return tour?.currency === "USD" ? "USD" : "ARS";
}

export function getReservationDate(reservation: Reservation, tour?: Tour | null): Date | null {
  const r = reservation as Reservation & {
    createdAt?: unknown;
    updatedAt?: unknown;
    date?: unknown;
  };
  return (
    toSafeDate(r.createdAt) ??
    toSafeDate(r.date) ??
    toSafeDate(r.updatedAt) ??
    toSafeDate(tour?.date)
  );
}

export function computeReservationPaidAmount(reservation: Reservation): number {
  const finalPrice = Math.max(0, Number(reservation.finalPrice) || 0);
  const details = reservation.installments?.details;

  if (Array.isArray(details) && details.length > 0) {
    const paidFromInstallments = details.reduce((sum, inst) => {
      if (!inst?.isPaid) return sum;
      return sum + Math.max(0, Number(inst.amount) || 0);
    }, 0);
    if (paidFromInstallments > 0) {
      return Math.min(finalPrice > 0 ? finalPrice : paidFromInstallments, paidFromInstallments);
    }
  }

  if (reservation.paymentStatus === "Pagado") {
    return finalPrice;
  }

  return 0;
}

export function calculateLayoutCapacity(config?: CustomLayoutConfig | null): number {
  if (!config) return 0;
  if (typeof config.capacity === "number" && config.capacity > 0) {
    return config.capacity;
  }
  const floors = config.layout?.floors;
  if (!floors || typeof floors !== "object") return 0;
  let total = 0;
  for (const floor of Object.values(floors)) {
    const cells = floor?.grid?.gridData;
    if (!Array.isArray(cells)) continue;
    for (const cell of cells) {
      if (cell.type === "seat") {
        total += 1;
      } else if (cell.type === "cabin") {
        total += Math.max(1, Number(cell.capacity) || 1);
      }
    }
  }
  return total;
}

export function calculateTourSeatCapacity(
  tour: Tour,
  layoutsConfig?: Record<LayoutCategory, Record<string, CustomLayoutConfig>> | null
): number {
  const units = tour.transportUnits;
  if (!Array.isArray(units) || units.length === 0) {
    return 0;
  }

  let total = 0;
  for (const unit of units) {
    const category: LayoutCategory = unit.category || "vehicles";
    const layoutCfg = layoutsConfig?.[category]?.[unit.type];
    const resolved = calculateLayoutCapacity(layoutCfg);
    if (resolved > 0) {
      total += resolved;
    } else {
      total += DEFAULT_CAPACITY_BY_CATEGORY[category] ?? 46;
    }
  }
  return total;
}

function sumCostItemsForCurrency(
  items: ExtraCost[] | undefined,
  defaultCurrency: DashboardCurrency,
  targetCurrency: DashboardCurrency
): number {
  if (!Array.isArray(items) || items.length === 0) return 0;
  return items.reduce((sum, item) => {
    const itemCurrency: DashboardCurrency =
      item?.currency === "USD" || item?.currency === "ARS" ? item.currency : defaultCurrency;
    if (itemCurrency !== targetCurrency) return sum;
    return sum + Math.max(0, Number(item?.amount) || 0);
  }, 0);
}

interface LegacyCostEntry {
  amount?: number;
  currency?: string;
  extraCost?: { amount?: number; currency?: string };
}

export function computeTourEstimatedCost(
  tour: Tour,
  targetCurrency: DashboardCurrency
): number {
  const costs = tour.costs;
  if (!costs) return 0;
  const tourCurrency = getTourCurrency(tour);
  let total = 0;

  const addEntry = (entry: LegacyCostEntry | undefined, fallbackCurrency: DashboardCurrency) => {
    if (!entry) return;
    const entryCurrency: DashboardCurrency =
      entry.currency === "USD" || entry.currency === "ARS"
        ? entry.currency
        : fallbackCurrency;
    if (entryCurrency === targetCurrency) {
      total += Math.max(0, Number(entry.amount) || 0);
    }
    if (entry.extraCost) {
      const extraCurr: DashboardCurrency =
        entry.extraCost.currency === "USD" || entry.extraCost.currency === "ARS"
          ? entry.extraCost.currency
          : entryCurrency;
      if (extraCurr === targetCurrency) {
        total += Math.max(0, Number(entry.extraCost.amount) || 0);
      }
    }
  };

  if (costs.transport) {
    if (Array.isArray(costs.transport)) {
      for (const item of costs.transport) {
        addEntry(item as LegacyCostEntry, tourCurrency);
      }
    } else {
      addEntry(costs.transport as unknown as LegacyCostEntry, tourCurrency);
    }
  }

  if (costs.hotel) {
    addEntry(costs.hotel as unknown as LegacyCostEntry, tourCurrency);
  }

  total += sumCostItemsForCurrency(costs.extras, tourCurrency, targetCurrency);
  return total;
}

export function computeCommissionRate(
  seller: Seller | undefined,
  saleAmount: number,
  commissionSettings?: CommissionSettings | null
): number {
  if (seller?.useFixedCommission && typeof seller.fixedCommissionRate === "number") {
    return Math.max(0, seller.fixedCommissionRate);
  }
  const rules = commissionSettings?.rules;
  if (Array.isArray(rules) && rules.length > 0) {
    for (const rule of rules) {
      const min = Number(rule.from) || 0;
      const max = rule.to === "infinite" ? Number.POSITIVE_INFINITY : Number(rule.to) || 0;
      if (saleAmount >= min && saleAmount <= max) {
        return Math.max(0, Number(rule.rate) || 0);
      }
    }
  }
  if (typeof seller?.fixedCommissionRate === "number" && seller.fixedCommissionRate > 0) {
    return seller.fixedCommissionRate;
  }
  return 0;
}

function getPeriodWindow(
  period: DashboardPeriod,
  now: Date
): { start: Date | null; prevStart: Date | null; prevEnd: Date | null } {
  const end = now;
  if (period === "all") {
    return { start: null, prevStart: null, prevEnd: null };
  }
  if (period === "year") {
    const start = new Date(now.getFullYear(), 0, 1);
    const prevStart = new Date(now.getFullYear() - 1, 0, 1);
    const prevEnd = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate(), 23, 59, 59);
    return { start, prevStart, prevEnd };
  }
  const days = period === "7d" ? 7 : period === "30d" ? 30 : 90;
  const ms = days * 24 * 60 * 60 * 1000;
  const start = new Date(end.getTime() - ms);
  const prevStart = new Date(start.getTime() - ms);
  const prevEnd = start;
  return { start, prevStart, prevEnd };
}

function isInRange(date: Date | null, start: Date | null, end: Date): boolean {
  if (!start) return true;
  if (!date) return false;
  return date.getTime() >= start.getTime() && date.getTime() <= end.getTime();
}

function calcDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0 && current <= 0) return null;
  if (previous <= 0) return 100;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function computeDashboardMetrics(input: DashboardInput): AdminDashboardSnapshot {
  const now = input.now ?? new Date();
  const todayStart = startOfDay(now);
  const { currency, period } = input;
  const secondaryCurrency: DashboardCurrency = currency === "ARS" ? "USD" : "ARS";

  const toursById = new Map<string, Tour>();
  for (const t of input.tours) {
    toursById.set(t.id, t);
  }

  const sellersById = new Map<string, Seller>();
  for (const s of input.sellers) {
    sellersById.set(s.id, s);
  }

  const passengersById = new Map<string, Passenger>();
  for (const p of input.passengers) {
    passengersById.set(p.id, p);
  }

  const { start: periodStart, prevStart, prevEnd } = getPeriodWindow(period, now);

  // Filter reservations by selected period and currency
  const reservationsInPeriodPrimary: Reservation[] = [];
  const reservationsInPrevPeriodPrimary: Reservation[] = [];
  const reservationsInPeriodSecondary: Reservation[] = [];

  for (const res of input.reservations) {
    const tour = toursById.get(res.tripId);
    const resCurrency = getTourCurrency(tour);
    const resDate = getReservationDate(res, tour);

    if (resCurrency === currency) {
      if (isInRange(resDate, periodStart, now)) {
        reservationsInPeriodPrimary.push(res);
      } else if (prevStart && prevEnd && isInRange(resDate, prevStart, prevEnd)) {
        reservationsInPrevPeriodPrimary.push(res);
      }
    } else if (resCurrency === secondaryCurrency) {
      if (isInRange(resDate, periodStart, now)) {
        reservationsInPeriodSecondary.push(res);
      }
    }
  }

  // Primary KPIs
  let committedRevenue = 0;
  let collectedRevenue = 0;
  let pendingReceivables = 0;
  let pendingReservationsCount = 0;
  let confirmedReservations = 0;
  let pendingConfirmationReservations = 0;
  let totalPax = 0;

  const primaryTourIdsInPeriod = new Set<string>();

  for (const res of reservationsInPeriodPrimary) {
    const finalPrice = Math.max(0, Number(res.finalPrice) || 0);
    const paid = computeReservationPaidAmount(res);
    const pending = Math.max(0, finalPrice - paid);

    committedRevenue += finalPrice;
    collectedRevenue += paid;
    pendingReceivables += pending;
    totalPax += Math.max(1, Number(res.paxCount) || 1);

    if (pending > 0 || res.paymentStatus !== "Pagado") {
      pendingReservationsCount += 1;
    }
    if (res.status === "Confirmado") {
      confirmedReservations += 1;
    } else {
      pendingConfirmationReservations += 1;
    }

    if (res.tripId) {
      primaryTourIdsInPeriod.add(res.tripId);
    }
  }

  let secondaryCommittedRevenue = 0;
  let secondaryCollectedRevenue = 0;
  for (const res of reservationsInPeriodSecondary) {
    secondaryCommittedRevenue += Math.max(0, Number(res.finalPrice) || 0);
    secondaryCollectedRevenue += computeReservationPaidAmount(res);
  }

  const prevCommittedRevenue = reservationsInPrevPeriodPrimary.reduce(
    (sum, r) => sum + Math.max(0, Number(r.finalPrice) || 0),
    0
  );

  let estimatedCosts = 0;
  for (const tourId of primaryTourIdsInPeriod) {
    const tour = toursById.get(tourId);
    if (tour) {
      estimatedCosts += computeTourEstimatedCost(tour, currency);
    }
  }

  const estimatedNetProfit = committedRevenue - estimatedCosts;
  const estimatedMarginPct =
    committedRevenue > 0 ? Math.round((estimatedNetProfit / committedRevenue) * 1000) / 10 : 0;
  const collectionRatePct =
    committedRevenue > 0
      ? Math.min(100, Math.round((collectedRevenue / committedRevenue) * 1000) / 10)
      : 0;

  // Monthly series (last 6 months for 7d/30d, 12 months for 90d/year/all)
  const monthsCount = period === "7d" || period === "30d" ? 6 : 12;
  const monthlyMap = new Map<string, MonthlyPerformancePoint>();
  const monthlyTourCostSeen = new Map<string, Set<string>>();

  for (let i = monthsCount - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = `${MONTH_SHORT_ES[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
    monthlyMap.set(key, {
      monthKey: key,
      label,
      committed: 0,
      collected: 0,
      estimatedCost: 0,
      reservations: 0,
      pax: 0,
    });
    monthlyTourCostSeen.set(key, new Set<string>());
  }

  for (const res of input.reservations) {
    const tour = toursById.get(res.tripId);
    if (getTourCurrency(tour) !== currency) continue;
    const resDate = getReservationDate(res, tour);
    if (!resDate) continue;
    const key = `${resDate.getFullYear()}-${String(resDate.getMonth() + 1).padStart(2, "0")}`;
    const bucket = monthlyMap.get(key);
    if (!bucket) continue;

    bucket.committed += Math.max(0, Number(res.finalPrice) || 0);
    bucket.collected += computeReservationPaidAmount(res);
    bucket.reservations += 1;
    bucket.pax += Math.max(1, Number(res.paxCount) || 1);

    if (tour) {
      const seenSet = monthlyTourCostSeen.get(key);
      if (seenSet && !seenSet.has(tour.id)) {
        seenSet.add(tour.id);
        bucket.estimatedCost += computeTourEstimatedCost(tour, currency);
      }
    }
  }

  const monthlySeries = Array.from(monthlyMap.values());

  // Category performance
  const categoryStats = new Map<TourCategory, CategoryPerformanceRow & { tourIds: Set<string> }>();
  const categories: TourCategory[] = ["miniturismo", "nacional", "internacional"];
  for (const cat of categories) {
    categoryStats.set(cat, {
      category: cat,
      label: CATEGORY_LABELS[cat],
      tripsCount: 0,
      reservationsCount: 0,
      paxCount: 0,
      committed: 0,
      collected: 0,
      estimatedCost: 0,
      netProfit: 0,
      marginPct: 0,
      tourIds: new Set<string>(),
    });
  }

  for (const res of reservationsInPeriodPrimary) {
    const tour = toursById.get(res.tripId);
    const cat: TourCategory = tour?.category || "nacional";
    const row = categoryStats.get(cat);
    if (!row) continue;

    row.reservationsCount += 1;
    row.paxCount += Math.max(1, Number(res.paxCount) || 1);
    row.committed += Math.max(0, Number(res.finalPrice) || 0);
    row.collected += computeReservationPaidAmount(res);

    if (tour && !row.tourIds.has(tour.id)) {
      row.tourIds.add(tour.id);
      row.tripsCount += 1;
      row.estimatedCost += computeTourEstimatedCost(tour, currency);
    }
  }

  const categoryPerformance: CategoryPerformanceRow[] = Array.from(categoryStats.values()).map(
    ({ tourIds: _ignored, ...row }) => {
      const netProfit = row.committed - row.estimatedCost;
      const marginPct =
        row.committed > 0 ? Math.round((netProfit / row.committed) * 1000) / 10 : 0;
      return {
        ...row,
        netProfit,
        marginPct,
      };
    }
  );

  // Payment method breakdown (from real paid installments or fallback)
  const methodAgg = new Map<PaymentMethod | "Sin especificar", { amount: number; count: number }>([
    ["Efectivo", { amount: 0, count: 0 }],
    ["Transferencia", { amount: 0, count: 0 }],
    ["Tarjeta", { amount: 0, count: 0 }],
    ["Sin especificar", { amount: 0, count: 0 }],
  ]);

  for (const res of reservationsInPeriodPrimary) {
    const details = res.installments?.details;
    let countedAnyInstallment = false;
    if (Array.isArray(details) && details.length > 0) {
      for (const inst of details) {
        if (!inst?.isPaid) continue;
        const amt = Math.max(0, Number(inst.amount) || 0);
        if (amt <= 0) continue;
        const key: PaymentMethod | "Sin especificar" =
          inst.paymentMethod === "Efectivo" ||
          inst.paymentMethod === "Transferencia" ||
          inst.paymentMethod === "Tarjeta"
            ? inst.paymentMethod
            : "Sin especificar";
        const bucket = methodAgg.get(key)!;
        bucket.amount += amt;
        bucket.count += 1;
        countedAnyInstallment = true;
      }
    }
    if (!countedAnyInstallment && res.paymentStatus === "Pagado") {
      const amt = Math.max(0, Number(res.finalPrice) || 0);
      if (amt > 0) {
        const bucket = methodAgg.get("Sin especificar")!;
        bucket.amount += amt;
        bucket.count += 1;
      }
    }
  }

  const totalMethodAmount = Array.from(methodAgg.values()).reduce((s, v) => s + v.amount, 0);
  const paymentMethodBreakdown: PaymentMethodSlice[] = Array.from(methodAgg.entries())
    .map(([method, data]) => ({
      method,
      amount: data.amount,
      count: data.count,
      sharePct:
        totalMethodAmount > 0 ? Math.round((data.amount / totalMethodAmount) * 1000) / 10 : 0,
    }))
    .filter((s) => s.amount > 0 || s.method !== "Sin especificar")
    .sort((a, b) => b.amount - a.amount);

  // Payment status breakdown
  const statusAgg: Record<"Pagado" | "Parcial" | "Pendiente", { count: number; amount: number }> = {
    Pagado: { count: 0, amount: 0 },
    Parcial: { count: 0, amount: 0 },
    Pendiente: { count: 0, amount: 0 },
  };
  for (const res of reservationsInPeriodPrimary) {
    const st: "Pagado" | "Parcial" | "Pendiente" =
      res.paymentStatus === "Pagado" || res.paymentStatus === "Parcial"
        ? res.paymentStatus
        : "Pendiente";
    statusAgg[st].count += 1;
    statusAgg[st].amount += Math.max(0, Number(res.finalPrice) || 0);
  }
  const totalStatusCount = reservationsInPeriodPrimary.length;
  const paymentStatusBreakdown: PaymentStatusSlice[] = (
    ["Pagado", "Parcial", "Pendiente"] as const
  ).map((status) => ({
    status,
    count: statusAgg[status].count,
    amount: statusAgg[status].amount,
    sharePct:
      totalStatusCount > 0
        ? Math.round((statusAgg[status].count / totalStatusCount) * 1000) / 10
        : 0,
  }));

  // Upcoming departures radar (across all upcoming tours, regardless of booking period)
  const reservationsByTour = new Map<string, Reservation[]>();
  for (const res of input.reservations) {
    const list = reservationsByTour.get(res.tripId) ?? [];
    list.push(res);
    reservationsByTour.set(res.tripId, list);
  }

  const upcomingDepartures: UpcomingDepartureRow[] = [];
  for (const tour of input.tours) {
    const tourDate = toSafeDate(tour.date);
    if (!tourDate) continue;
    const tourDay = startOfDay(tourDate);
    if (tourDay.getTime() < todayStart.getTime()) continue;

    const daysUntil = Math.round(
      (tourDay.getTime() - todayStart.getTime()) / (24 * 60 * 60 * 1000)
    );
    const tourRes = reservationsByTour.get(tour.id) ?? [];
    const tourCurrency = getTourCurrency(tour);
    const capacity = calculateTourSeatCapacity(tour, input.layoutsConfig);

    let occupied = 0;
    let confirmedCount = 0;
    let pendingCount = 0;
    let revenue = 0;
    let collected = 0;
    let pendingBalance = 0;
    let missingDataCount = 0;

    for (const r of tourRes) {
      const pax = Math.max(1, Number(r.paxCount) || 1);
      occupied += pax;
      if (r.status === "Confirmado") confirmedCount += 1;
      else pendingCount += 1;

      const price = Math.max(0, Number(r.finalPrice) || 0);
      const paid = computeReservationPaidAmount(r);
      revenue += price;
      collected += paid;
      pendingBalance += Math.max(0, price - paid);

      // Check passenger completeness (missing DNI or phone)
      const pIds = Array.isArray(r.passengerIds) ? r.passengerIds : [];
      for (const pid of pIds) {
        const p = passengersById.get(pid);
        if (p && (!p.dni?.trim() || !p.phone?.trim())) {
          missingDataCount += 1;
        }
      }
    }

    const availableSeats = Math.max(0, capacity - occupied);
    const occupancyPct =
      capacity > 0 ? Math.min(100, Math.round((occupied / capacity) * 1000) / 10) : 0;
    const estimatedCost = computeTourEstimatedCost(tour, tourCurrency);
    const marginPct =
      revenue > 0 ? Math.round(((revenue - estimatedCost) / revenue) * 1000) / 10 : 0;

    upcomingDepartures.push({
      tourId: tour.id,
      destination: tour.destination || "Destino sin nombre",
      date: tourDate,
      daysUntil,
      category: tour.category || "nacional",
      currency: tourCurrency,
      capacity,
      occupied,
      availableSeats,
      occupancyPct,
      unitsCount: Array.isArray(tour.transportUnits) ? tour.transportUnits.length : 0,
      reservationsCount: tourRes.length,
      confirmedCount,
      pendingCount,
      revenue,
      collected,
      pendingBalance,
      estimatedCost,
      marginPct,
      missingDataCount,
      isPublic: tour.isPublic !== false,
      isFeatured: Boolean(tour.isFeatured),
    });
  }

  upcomingDepartures.sort((a, b) => a.date.getTime() - b.date.getTime());

  let totalUpcomingCapacity = 0;
  let totalUpcomingOccupiedSeats = 0;
  for (const dep of upcomingDepartures) {
    if (dep.capacity > 0) {
      totalUpcomingCapacity += dep.capacity;
      totalUpcomingOccupiedSeats += Math.min(dep.occupied, dep.capacity);
    }
  }
  const avgUpcomingOccupancyPct =
    totalUpcomingCapacity > 0
      ? Math.round((totalUpcomingOccupiedSeats / totalUpcomingCapacity) * 1000) / 10
      : 0;

  // Seller leaderboard (in selected period & currency)
  const sellerMap = new Map<string, SellerLeaderboardRow>();
  for (const res of reservationsInPeriodPrimary) {
    const sellerId = res.sellerId || "unassigned";
    const seller = res.sellerId ? sellersById.get(res.sellerId) : undefined;
    const sellerName = seller?.name || (sellerId === "unassigned" ? "Venta directa / Web" : "Vendedor");

    let row = sellerMap.get(sellerId);
    if (!row) {
      row = {
        sellerId,
        name: sellerName,
        reservationsCount: 0,
        paxCount: 0,
        committedRevenue: 0,
        collectedRevenue: 0,
        estimatedCommission: 0,
        collectionRatePct: 0,
      };
      sellerMap.set(sellerId, row);
    }

    const price = Math.max(0, Number(res.finalPrice) || 0);
    const paid = computeReservationPaidAmount(res);
    row.reservationsCount += 1;
    row.paxCount += Math.max(1, Number(res.paxCount) || 1);
    row.committedRevenue += price;
    row.collectedRevenue += paid;

    if (seller) {
      const rate = computeCommissionRate(seller, price, input.commissionSettings);
      row.estimatedCommission += (price * rate) / 100;
    }
  }

  const sellerLeaderboard = Array.from(sellerMap.values())
    .map((row) => ({
      ...row,
      estimatedCommission: Math.round(row.estimatedCommission),
      collectionRatePct:
        row.committedRevenue > 0
          ? Math.min(100, Math.round((row.collectedRevenue / row.committedRevenue) * 1000) / 10)
          : 0,
    }))
    .sort((a, b) => b.committedRevenue - a.committedRevenue)
    .slice(0, 8);

  // Operational alerts (100% real data driven)
  const operationalAlerts: OperationalAlert[] = [];

  const urgentUnpaid = upcomingDepartures.filter(
    (d) => d.daysUntil <= 7 && d.pendingBalance > 0
  );
  if (urgentUnpaid.length > 0) {
    const first = urgentUnpaid[0];
    const totalUrgentBalance = urgentUnpaid
      .filter((d) => d.currency === currency)
      .reduce((s, d) => s + d.pendingBalance, 0);
    operationalAlerts.push({
      id: "urgent-unpaid-departures",
      severity: "critical",
      title: `${urgentUnpaid.length} ${urgentUnpaid.length === 1 ? "salida próxima" : "salidas próximas"} con saldo pendiente`,
      detail: `${first.destination} sale ${first.daysUntil === 0 ? "hoy" : first.daysUntil === 1 ? "mañana" : `en ${first.daysUntil} días`} con cobros sin completar.`,
      href: "/admin/dashboard/reservations",
      actionLabel: "Revisar cobros",
      metric:
        totalUrgentBalance > 0
          ? formatDashboardCurrency(totalUrgentBalance, currency)
          : `${urgentUnpaid.length} viajes`,
    });
  }

  const upcomingMissingData = upcomingDepartures.filter(
    (d) => d.daysUntil <= 10 && d.missingDataCount > 0
  );
  if (upcomingMissingData.length > 0) {
    const totalMissing = upcomingMissingData.reduce((s, d) => s + d.missingDataCount, 0);
    operationalAlerts.push({
      id: "upcoming-missing-pax-data",
      severity: "warning",
      title: `${totalMissing} ${totalMissing === 1 ? "pasajero" : "pasajeros"} sin DNI o teléfono`,
      detail: `Detectado en salidas de los próximos 10 días (${upcomingMissingData[0].destination}).`,
      href: "/admin/dashboard/passengers",
      actionLabel: "Completar fichas",
      metric: `${totalMissing} fichas`,
    });
  }

  const allPendingConfirmations = input.reservations.filter((r) => r.status === "Pendiente").length;
  if (allPendingConfirmations > 0) {
    operationalAlerts.push({
      id: "pending-confirmations",
      severity: "warning",
      title: `${allPendingConfirmations} ${allPendingConfirmations === 1 ? "reserva pendiente" : "reservas pendientes"} de confirmación`,
      detail: "Confirmá disponibilidad y asigná butacas para evitar sobreventa.",
      href: "/admin/dashboard/reservations",
      actionLabel: "Confirmar",
      metric: `${allPendingConfirmations}`,
    });
  }

  const almostFull = upcomingDepartures.filter(
    (d) => d.capacity > 0 && d.occupancyPct >= 85 && d.availableSeats > 0
  );
  if (almostFull.length > 0) {
    const top = almostFull[0];
    operationalAlerts.push({
      id: "almost-sold-out",
      severity: "info",
      title: `${top.destination} al ${top.occupancyPct}% de ocupación`,
      detail: `Quedan solo ${top.availableSeats} ${top.availableSeats === 1 ? "lugar" : "lugares"} disponibles. Considerá reforzar cupo o sumar unidad.`,
      href: "/admin/dashboard/trips",
      actionLabel: "Ver viaje",
      metric: `${top.occupied}/${top.capacity}`,
    });
  }

  const lowOccupancySoon = upcomingDepartures.filter(
    (d) => d.capacity > 0 && d.daysUntil <= 21 && d.occupancyPct < 30
  );
  if (lowOccupancySoon.length > 0) {
    const target = lowOccupancySoon[0];
    operationalAlerts.push({
      id: "low-occupancy-soon",
      severity: "info",
      title: `Baja ocupación en ${target.destination} (${target.occupancyPct}%)`,
      detail: `Sale en ${target.daysUntil} días con ${target.availableSeats} lugares libres. Ideal para campaña o flyer.`,
      href: "/admin/dashboard/flyers",
      actionLabel: "Impulsar difusión",
      metric: `${target.occupied}/${target.capacity}`,
    });
  }

  // Recent reservations (sorted most recent first)
  const recentReservations: RecentReservationRow[] = [...input.reservations]
    .map((res) => {
      const tour = toursById.get(res.tripId);
      const seller = res.sellerId ? sellersById.get(res.sellerId) : undefined;
      const finalPrice = Math.max(0, Number(res.finalPrice) || 0);
      const paidAmount = computeReservationPaidAmount(res);
      return {
        id: res.id,
        passengerName: res.passenger || "Pasajero sin nombre",
        destination: tour?.destination || "Viaje sin asignar",
        tourId: res.tripId,
        paxCount: Math.max(1, Number(res.paxCount) || 1),
        finalPrice,
        paidAmount,
        pendingAmount: Math.max(0, finalPrice - paidAmount),
        currency: getTourCurrency(tour),
        status: res.status === "Confirmado" ? ("Confirmado" as const) : ("Pendiente" as const),
        paymentStatus:
          res.paymentStatus === "Pagado" || res.paymentStatus === "Parcial"
            ? res.paymentStatus
            : ("Pendiente" as const),
        sellerName: seller?.name || "Directa",
        createdAt: getReservationDate(res, tour),
      };
    })
    .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))
    .slice(0, 8);

  // Module pulse summary (ARCA, Raffles, Votes, Flyers, Team)
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  let invoicesThisMonthCount = 0;
  let invoicesThisMonthTotal = 0;
  for (const inv of input.invoices ?? []) {
    const legacyInv = inv as ArcaInvoice & {
      status?: string;
      fechaComprobante?: string | Date;
      importeTotal?: number;
    };
    const invStatus = String(legacyInv.status || "");
    if (invStatus !== "authorized" && invStatus !== "emitida") continue;
    const invDate =
      toSafeDate(legacyInv.createdAt) ?? toSafeDate(legacyInv.fechaComprobante);
    if (invDate && invDate.getTime() >= monthStart.getTime()) {
      invoicesThisMonthCount += 1;
      invoicesThisMonthTotal += Math.max(
        0,
        Number(legacyInv.total ?? legacyInv.importeTotal) || 0
      );
    }
  }

  const legacyArca = input.arcaSettings as
    | (ArcaSettings & { enabled?: boolean; environment?: string })
    | null
    | undefined;
  const arcaConfigured = Boolean(
    legacyArca?.cuit && (legacyArca.enabled === undefined || legacyArca.enabled)
  );
  const arcaEnvironment: "homologacion" | "produccion" | "unconfigured" = !arcaConfigured
    ? "unconfigured"
    : legacyArca?.mode === "prod" || legacyArca?.environment === "produccion"
      ? "produccion"
      : "homologacion";

  const activeRaffles = (input.raffles ?? []).filter(
    (r) => r.status === "active" || r.status === "open"
  );
  const totalRaffleTickets = (input.raffles ?? []).reduce(
    (sum, r) => sum + Math.max(0, Number(r.totalTicketsIssued) || 0),
    0
  );

  const voteCounts = new Map<string, number>();
  for (const v of input.locationVotes ?? []) {
    const legacyVote = v as LocationVote & { location?: string };
    const label = (legacyVote.city || legacyVote.location || "").trim();
    if (!label) continue;
    voteCounts.set(label, (voteCounts.get(label) ?? 0) + 1);
  }
  let topVotedLocation: string | null = null;
  let topVotedCount = 0;
  for (const [loc, count] of voteCounts.entries()) {
    if (count > topVotedCount) {
      topVotedLocation = loc;
      topVotedCount = count;
    }
  }

  const modulePulse: ModulePulseSummary = {
    invoicesThisMonthCount,
    invoicesThisMonthTotal,
    arcaConfigured,
    arcaEnvironment,
    activeRafflesCount: activeRaffles.length,
    totalRaffleTickets,
    totalLocationVotes: (input.locationVotes ?? []).length,
    topVotedLocation,
    topVotedCount,
    activeFlyersCount: (input.flyers ?? []).length,
    totalEmployeesCount: (input.employees ?? []).length,
    activeSellersCount: input.sellers.length,
  };

  return {
    kpis: {
      currency,
      secondaryCurrency,
      committedRevenue,
      collectedRevenue,
      pendingReceivables,
      pendingReservationsCount,
      collectionRatePct,
      estimatedCosts,
      estimatedNetProfit,
      estimatedMarginPct,
      totalReservations: reservationsInPeriodPrimary.length,
      confirmedReservations,
      pendingConfirmationReservations,
      totalPax,
      totalRegisteredPassengers: input.passengers.length,
      upcomingTripsCount: upcomingDepartures.length,
      avgUpcomingOccupancyPct,
      totalUpcomingOccupiedSeats,
      totalUpcomingCapacity,
      revenueDeltaPct:
        period === "all" ? null : calcDeltaPct(committedRevenue, prevCommittedRevenue),
      reservationsDeltaPct:
        period === "all"
          ? null
          : calcDeltaPct(
              reservationsInPeriodPrimary.length,
              reservationsInPrevPeriodPrimary.length
            ),
      secondaryCommittedRevenue,
      secondaryCollectedRevenue,
    },
    monthlySeries,
    categoryPerformance,
    paymentMethodBreakdown,
    paymentStatusBreakdown,
    upcomingDepartures,
    sellerLeaderboard,
    operationalAlerts,
    recentReservations,
    modulePulse,
  };
}

export function searchDashboardEntities(
  rawQuery: string,
  data: {
    tours: Tour[];
    reservations: Reservation[];
    passengers: Passenger[];
  }
): DashboardSearchResult[] {
  const q = rawQuery.trim().toLowerCase();
  if (q.length < 2) return [];

  const results: DashboardSearchResult[] = [];
  const toursById = new Map<string, Tour>();
  for (const t of data.tours) toursById.set(t.id, t);

  // Match trips
  for (const tour of data.tours) {
    if (results.length >= 4) break;
    const dest = (tour.destination || "").toLowerCase();
    const cat = (tour.category || "").toLowerCase();
    if (dest.includes(q) || cat.includes(q)) {
      const date = toSafeDate(tour.date);
      results.push({
        id: `trip-${tour.id}`,
        kind: "trip",
        title: tour.destination,
        subtitle: CATEGORY_LABELS[tour.category || "nacional"],
        meta: date ? date.toLocaleDateString("es-AR") : "Sin fecha",
        href: "/admin/dashboard/trips",
      });
    }
  }

  // Match reservations
  let resMatches = 0;
  for (const res of data.reservations) {
    if (resMatches >= 4) break;
    const paxName = (res.passenger || "").toLowerCase();
    const tour = toursById.get(res.tripId);
    const dest = (tour?.destination || "").toLowerCase();
    if (paxName.includes(q) || dest.includes(q) || res.id.toLowerCase().includes(q)) {
      resMatches += 1;
      results.push({
        id: `res-${res.id}`,
        kind: "reservation",
        title: res.passenger || "Reserva",
        subtitle: tour?.destination || "Viaje",
        meta: `${res.paymentStatus} · ${formatDashboardCurrency(res.finalPrice, getTourCurrency(tour))}`,
        href: "/admin/dashboard/reservations",
      });
    }
  }

  // Match passengers
  let paxMatches = 0;
  for (const pax of data.passengers) {
    if (paxMatches >= 4) break;
    const name = (pax.fullName || "").toLowerCase();
    const dni = (pax.dni || "").toLowerCase();
    const phone = (pax.phone || "").toLowerCase();
    const email = (pax.email || "").toLowerCase();
    if (name.includes(q) || dni.includes(q) || phone.includes(q) || email.includes(q)) {
      paxMatches += 1;
      results.push({
        id: `pax-${pax.id}`,
        kind: "passenger",
        title: pax.fullName || "Pasajero",
        subtitle: pax.dni ? `DNI ${pax.dni}` : "Sin DNI",
        meta: pax.phone || pax.email || "Sin contacto",
        href: "/admin/dashboard/passengers",
      });
    }
  }

  return results;
}

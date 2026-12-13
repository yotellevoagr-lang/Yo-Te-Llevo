import type {
  CommissionSettings,
  CustomExpense,
  ExcursionIncome,
  ExternalCommission,
  PaymentMethod,
  Reservation,
  Seller,
  Tour,
  TourCosts,
} from "./types";
import { parseFirestoreDate } from "./reservation-utils";

export type CurrencyCode = "ARS" | "USD";
export type CurrencyTotal = { ARS: number; USD: number };

export const ZERO_CURRENCY_TOTAL: CurrencyTotal = { ARS: 0, USD: 0 };

export function addCurrencyTotals(a: CurrencyTotal, b: CurrencyTotal): CurrencyTotal {
  return { ARS: a.ARS + b.ARS, USD: a.USD + b.USD };
}

export function subtractCurrencyTotals(a: CurrencyTotal, b: CurrencyTotal): CurrencyTotal {
  return { ARS: a.ARS - b.ARS, USD: a.USD - b.USD };
}

export function formatReportCurrency(amount: number, currency: CurrencyCode = "ARS"): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatCompactAxisCurrency(value: number, currency: CurrencyCode = "ARS"): string {
  const prefix = currency === "USD" ? "US$" : "$";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}${prefix}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${prefix}${Math.round(abs / 1_000)}k`;
  return `${sign}${prefix}${Math.round(abs)}`;
}

export interface ReportsRawData {
  tours: Tour[];
  reservations: Reservation[];
  sellers: Seller[];
  commissionSettings: CommissionSettings | null;
  customExpenses: CustomExpense[];
  externalCommissions: ExternalCommission[];
  excursionIncomes: ExcursionIncome[];
}

export interface TripProfitabilityRow {
  tour: Tour;
  tourDate: Date | null;
  isFinished: boolean;
  paxCount: number;
  reservationCount: number;
  income: CurrencyTotal;
  incomeByMethod: Record<PaymentMethod, CurrencyTotal>;
  excursionIncome: CurrencyTotal;
  externalCommissionIncome: CurrencyTotal;
  hotelCost: CurrencyTotal;
  transportCost: CurrencyTotal;
  extrasCost: CurrencyTotal;
  commissionsPaid: CurrencyTotal;
  totalExpenses: CurrencyTotal;
  netProfit: CurrencyTotal;
  marginPercentARS: number;
  marginPercentUSD: number;
}

export interface TripGroupSummary {
  count: number;
  paxCount: number;
  reservationCount: number;
  income: CurrencyTotal;
  expenses: CurrencyTotal;
  netProfit: CurrencyTotal;
  marginPercentARS: number;
  marginPercentUSD: number;
}

export interface MonthlySeriesPoint {
  monthKey: string;
  label: string;
  incomeARS: number;
  expensesARS: number;
  profitARS: number;
  incomeUSD: number;
  expensesUSD: number;
  profitUSD: number;
}

export interface SellerPerformanceRow {
  sellerId: string;
  sellerName: string;
  reservationsCount: number;
  paxCount: number;
  salesTotal: CurrencyTotal;
  commissionTotal: CurrencyTotal;
}

export interface BreakdownSlice {
  id: string;
  name: string;
  color: string;
  amount: CurrencyTotal;
}

export interface ReportAnalyticsResult {
  totalIncome: CurrencyTotal;
  totalExpenses: CurrencyTotal;
  netProfit: CurrencyTotal;
  profitMarginARS: number;
  profitMarginUSD: number;
  totalReservationIncome: CurrencyTotal;
  totalExcursionIncome: CurrencyTotal;
  totalExternalCommissions: CurrencyTotal;
  incomeByMethod: Record<PaymentMethod, CurrencyTotal>;
  totalHotelCosts: CurrencyTotal;
  totalTransportCosts: CurrencyTotal;
  totalTourFixedCosts: CurrencyTotal;
  totalTourExtraCosts: CurrencyTotal;
  totalCommissionsPaid: CurrencyTotal;
  totalCustomExpenses: CurrencyTotal;
  tripReports: TripProfitabilityRow[];
  activeTripReports: TripProfitabilityRow[];
  finishedTripReports: TripProfitabilityRow[];
  activeTripsSummary: TripGroupSummary;
  finishedTripsSummary: TripGroupSummary;
  monthlySeries: MonthlySeriesPoint[];
  sellerPerformance: SellerPerformanceRow[];
  incomeBreakdown: BreakdownSlice[];
  expenseBreakdown: BreakdownSlice[];
  filteredCustomExpenses: CustomExpense[];
  filteredExternalCommissions: ExternalCommission[];
  filteredExcursionIncomes: ExcursionIncome[];
  totalPax: number;
  totalReservations: number;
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

function toMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split("-");
  const mIdx = Number(mStr) - 1;
  const shortYear = yStr ? yStr.slice(-2) : "";
  return `${MONTH_SHORT_ES[mIdx] || mStr} '${shortYear}`;
}

function toSafeArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === "object") {
    return Object.values(value as Record<string, T>);
  }
  return [];
}

export function normalizePaymentMethod(raw: unknown): PaymentMethod {
  if (typeof raw !== "string") return "Efectivo";
  const normalized = raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (
    normalized === "tarjeta" ||
    normalized.includes("tarj") ||
    normalized.includes("cred") ||
    normalized.includes("deb")
  ) {
    return "Tarjeta";
  }
  if (
    normalized === "transferencia" ||
    normalized.includes("transf") ||
    normalized.includes("banco") ||
    normalized.includes("cbu") ||
    normalized.includes("alias") ||
    normalized.includes("mercado")
  ) {
    return "Transferencia";
  }
  return "Efectivo";
}

export function isDirectSaleReservation(
  reservation: Reservation,
  sellers: Seller[]
): boolean {
  const rawId = typeof reservation.sellerId === "string" ? reservation.sellerId.trim() : "";
  if (!rawId) return true;

  const lowerId = rawId.toLowerCase();
  if (
    lowerId === "unassigned" ||
    lowerId === "__admin__" ||
    lowerId === "admin" ||
    lowerId === "direct" ||
    lowerId === "directa" ||
    lowerId === "venta directa" ||
    lowerId === "empresa" ||
    lowerId === "sin asignar" ||
    lowerId === "ninguno" ||
    lowerId === "none"
  ) {
    return true;
  }

  const seller = sellers.find((s) => s.id === rawId);
  if (!seller) return true;

  const sellerNameLower = (seller.name || "").trim().toLowerCase();
  if (
    sellerNameLower === "venta directa" ||
    sellerNameLower === "empresa" ||
    sellerNameLower === "directa" ||
    sellerNameLower === "administración" ||
    sellerNameLower === "administracion"
  ) {
    return true;
  }

  return false;
}

export function getReservationPaidEntries(
  reservation: Reservation,
  fallbackDate: Date | null
): Array<{ amount: number; method: PaymentMethod; date: Date | null }> {
  const details = toSafeArray<{
    amount?: unknown;
    isPaid?: unknown;
    paidAt?: unknown;
    paymentMethod?: unknown;
  }>(reservation.installments?.details);

  const paidDetails = details
    .filter((inst) => Boolean(inst?.isPaid))
    .map((inst) => ({
      amount: Number(inst.amount) || 0,
      method: normalizePaymentMethod(inst.paymentMethod),
      date: parseFirestoreDate(inst.paidAt) || fallbackDate,
    }))
    .filter((entry) => entry.amount > 0);

  if (paidDetails.length > 0) {
    return paidDetails;
  }

  // Fallback for reservations marked as "Pagado" without installment rows (e.g. quick-created or imported)
  if (details.length === 0 && reservation.paymentStatus === "Pagado") {
    const fallbackAmount = Number(reservation.finalPrice) || 0;
    if (fallbackAmount > 0) {
      return [
        {
          amount: fallbackAmount,
          method: "Efectivo",
          date: fallbackDate,
        },
      ];
    }
  }

  return [];
}

export function calculateReservationCommission(
  reservation: Reservation,
  tours: Tour[],
  sellers: Seller[],
  commissionSettings: CommissionSettings | null
): CurrencyTotal {
  const tour = tours.find((t) => t.id === reservation.tripId);
  if (!tour) return { ...ZERO_CURRENCY_TOTAL };

  // Direct company sales (no assigned seller / unassigned / admin) NEVER incur seller commission
  if (isDirectSaleReservation(reservation, sellers)) {
    return { ...ZERO_CURRENCY_TOTAL };
  }

  const seller = sellers.find((s) => s.id === reservation.sellerId);
  if (!seller) return { ...ZERO_CURRENCY_TOTAL };

  let rate = 0;

  if (seller.useFixedCommission) {
    rate = Number(seller.fixedCommissionRate) || 0;
  } else if (commissionSettings?.rules?.length) {
    const pax =
      Number(reservation.paxCount) ||
      (Array.isArray(reservation.passengerIds) ? reservation.passengerIds.length : 0);
    const rule = commissionSettings.rules.find((r) => {
      const fromVal = Number(r.from) || 0;
      const isInfinite = r.to === "infinite" || r.to === ("" as unknown) || r.to === null || r.to === undefined;
      const toVal = isInfinite ? Infinity : Number(r.to);
      return pax >= fromVal && pax <= toVal;
    });
    rate = rule ? Number(rule.rate) || 0 : 0;
  }

  if (rate <= 0) return { ...ZERO_CURRENCY_TOTAL };

  const tourDate = parseFirestoreDate(tour.date);
  const paidAmount = getReservationPaidEntries(reservation, tourDate).reduce(
    (sum, entry) => sum + entry.amount,
    0
  );
  const currency: CurrencyCode = tour.currency === "USD" ? "USD" : "ARS";
  return {
    ARS: currency === "ARS" ? paidAmount * (rate / 100) : 0,
    USD: currency === "USD" ? paidAmount * (rate / 100) : 0,
  };
}

function getEmptyMethodsMap(): Record<PaymentMethod, CurrencyTotal> {
  return {
    Transferencia: { ...ZERO_CURRENCY_TOTAL },
    Tarjeta: { ...ZERO_CURRENCY_TOTAL },
    Efectivo: { ...ZERO_CURRENCY_TOTAL },
  };
}

function isDateInRange(date: Date | null, from?: Date, to?: Date): boolean {
  if (!date) return false;
  if (from) {
    const start = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 0, 0, 0, 0);
    if (date < start) return false;
  }
  if (to) {
    const end = new Date(to.getFullYear(), to.getMonth(), to.getDate(), 23, 59, 59, 999);
    if (date > end) return false;
  }
  return true;
}

export function computeReportAnalytics(
  raw: ReportsRawData,
  options: {
    from?: Date;
    to?: Date;
    includePastTours?: boolean;
    now?: Date;
  } = {}
): ReportAnalyticsResult {
  const { from, to, includePastTours = true, now = new Date() } = options;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  const toursInPeriod = raw.tours.filter((t) => {
    const d = parseFirestoreDate(t.date);
    if (!d) return false;
    if (!includePastTours && d < startOfToday) return false;
    return isDateInRange(d, from, to);
  });

  const tourIdsInPeriod = new Set(toursInPeriod.map((t) => t.id));
  const reservationsInPeriod = raw.reservations.filter((r) => tourIdsInPeriod.has(r.tripId));

  const filteredCustomExpenses = raw.customExpenses.filter((item) =>
    isDateInRange(parseFirestoreDate(item.date), from, to)
  );
  const filteredExternalCommissions = raw.externalCommissions.filter((item) =>
    isDateInRange(parseFirestoreDate(item.date), from, to)
  );
  const filteredExcursionIncomes = raw.excursionIncomes.filter((item) =>
    isDateInRange(parseFirestoreDate(item.date), from, to)
  );

  const incomeByMethod = getEmptyMethodsMap();
  let totalReservationIncome: CurrencyTotal = { ...ZERO_CURRENCY_TOTAL };
  let totalCommissionsPaid: CurrencyTotal = { ...ZERO_CURRENCY_TOTAL };

  const monthlyMap = new Map<
    string,
    { income: CurrencyTotal; expenses: CurrencyTotal }
  >();
  const addMonthly = (
    date: Date | null,
    bucket: "income" | "expenses",
    amount: CurrencyTotal
  ) => {
    if (!date) return;
    const key = toMonthKey(date);
    const current = monthlyMap.get(key) || {
      income: { ...ZERO_CURRENCY_TOTAL },
      expenses: { ...ZERO_CURRENCY_TOTAL },
    };
    current[bucket] = addCurrencyTotals(current[bucket], amount);
    monthlyMap.set(key, current);
  };

  const sellerMap = new Map<string, SellerPerformanceRow>();
  const ensureSellerRow = (res: Reservation): SellerPerformanceRow => {
    const isDirect = isDirectSaleReservation(res, raw.sellers);
    const key = isDirect ? "__direct__" : res.sellerId;
    const existing = sellerMap.get(key);
    if (existing) return existing;
    const sellerObj = isDirect ? undefined : raw.sellers.find((s) => s.id === res.sellerId);
    const created: SellerPerformanceRow = {
      sellerId: key,
      sellerName: isDirect ? "Venta Directa (Empresa)" : sellerObj?.name || res.sellerId,
      reservationsCount: 0,
      paxCount: 0,
      salesTotal: { ...ZERO_CURRENCY_TOTAL },
      commissionTotal: { ...ZERO_CURRENCY_TOTAL },
    };
    sellerMap.set(key, created);
    return created;
  };

  reservationsInPeriod.forEach((res) => {
    const tour = toursInPeriod.find((t) => t.id === res.tripId);
    const currency: CurrencyCode = tour?.currency === "USD" ? "USD" : "ARS";
    const tourDate = parseFirestoreDate(tour?.date);

    let resPaid = 0;
    const paidEntries = getReservationPaidEntries(res, tourDate);
    paidEntries.forEach((entry) => {
      resPaid += entry.amount;
      incomeByMethod[entry.method] = addCurrencyTotals(incomeByMethod[entry.method], {
        ARS: currency === "ARS" ? entry.amount : 0,
        USD: currency === "USD" ? entry.amount : 0,
      });
      addMonthly(tourDate || entry.date, "income", {
        ARS: currency === "ARS" ? entry.amount : 0,
        USD: currency === "USD" ? entry.amount : 0,
      });
    });

    const resIncomeTotal: CurrencyTotal = {
      ARS: currency === "ARS" ? resPaid : 0,
      USD: currency === "USD" ? resPaid : 0,
    };
    totalReservationIncome = addCurrencyTotals(totalReservationIncome, resIncomeTotal);

    const comm = calculateReservationCommission(
      res,
      raw.tours,
      raw.sellers,
      raw.commissionSettings
    );
    totalCommissionsPaid = addCurrencyTotals(totalCommissionsPaid, comm);
    addMonthly(tourDate, "expenses", comm);

    const paxCount =
      Number(res.paxCount) ||
      (Array.isArray(res.passengerIds) ? res.passengerIds.length : 0);
    const sellerRow = ensureSellerRow(res);
    sellerRow.reservationsCount += 1;
    sellerRow.paxCount += paxCount;
    sellerRow.salesTotal = addCurrencyTotals(sellerRow.salesTotal, resIncomeTotal);
    sellerRow.commissionTotal = addCurrencyTotals(sellerRow.commissionTotal, comm);
  });

  const sumItems = (
    items: Array<{ amount: number; currency?: string; date?: unknown }>,
    bucket: "income" | "expenses"
  ): CurrencyTotal => {
    return items.reduce((acc, item) => {
      const currency: CurrencyCode = item.currency === "USD" ? "USD" : "ARS";
      const val: CurrencyTotal = {
        ARS: currency === "ARS" ? Number(item.amount) || 0 : 0,
        USD: currency === "USD" ? Number(item.amount) || 0 : 0,
      };
      addMonthly(parseFirestoreDate(item.date), bucket, val);
      return addCurrencyTotals(acc, val);
    }, { ...ZERO_CURRENCY_TOTAL });
  };

  const totalExcursionIncome = sumItems(filteredExcursionIncomes, "income");
  const totalExternalCommissions = sumItems(filteredExternalCommissions, "income");
  const totalCustomExpenses = sumItems(filteredCustomExpenses, "expenses");

  let totalHotelCosts: CurrencyTotal = { ...ZERO_CURRENCY_TOTAL };
  let totalTransportCosts: CurrencyTotal = { ...ZERO_CURRENCY_TOTAL };
  let totalTourExtraCosts: CurrencyTotal = { ...ZERO_CURRENCY_TOTAL };

  const tripReports: TripProfitabilityRow[] = toursInPeriod
    .map((tour) => {
      const tourDate = parseFirestoreDate(tour.date);
      const currency: CurrencyCode = tour.currency === "USD" ? "USD" : "ARS";
      const tourReservations = reservationsInPeriod.filter((r) => r.tripId === tour.id);

      const tourIncomeByMethod = getEmptyMethodsMap();
      tourReservations.forEach((res) => {
        getReservationPaidEntries(res, tourDate).forEach((entry) => {
          tourIncomeByMethod[entry.method] = addCurrencyTotals(tourIncomeByMethod[entry.method], {
            ARS: currency === "ARS" ? entry.amount : 0,
            USD: currency === "USD" ? entry.amount : 0,
          });
        });
      });

      const tourReservationIncome = Object.values(tourIncomeByMethod).reduce(
        addCurrencyTotals,
        { ...ZERO_CURRENCY_TOTAL }
      );

      const tourExcursionIncome = filteredExcursionIncomes
        .filter((i) => (i as ExcursionIncome & { tourId?: string }).tourId === tour.id)
        .reduce(
          (acc, i) =>
            addCurrencyTotals(acc, {
              ARS: i.currency === "USD" ? 0 : Number(i.amount) || 0,
              USD: i.currency === "USD" ? Number(i.amount) || 0 : 0,
            }),
          { ...ZERO_CURRENCY_TOTAL }
        );

      const tourExternalCommissionIncome = filteredExternalCommissions
        .filter((i) => (i as ExternalCommission & { tourId?: string }).tourId === tour.id)
        .reduce(
          (acc, i) =>
            addCurrencyTotals(acc, {
              ARS: i.currency === "USD" ? 0 : Number(i.amount) || 0,
              USD: i.currency === "USD" ? Number(i.amount) || 0 : 0,
            }),
          { ...ZERO_CURRENCY_TOTAL }
        );

      const income = addCurrencyTotals(
        tourReservationIncome,
        addCurrencyTotals(tourExcursionIncome, tourExternalCommissionIncome)
      );

      const costs: TourCosts = tour.costs || {
        transport: [],
        hotel: { amount: 0, currency: "ARS" },
        extras: [],
      };
      const rawHotel = costs.hotel as unknown;
      const hotelAmount =
        typeof rawHotel === "number"
          ? rawHotel
          : Number((rawHotel as { amount?: unknown } | undefined)?.amount) || 0;
      const hotelCurrency: CurrencyCode =
        (rawHotel as { currency?: string } | undefined)?.currency === "USD" ? "USD" : "ARS";
      const hotelCost: CurrencyTotal = {
        ARS: hotelCurrency === "ARS" ? hotelAmount : 0,
        USD: hotelCurrency === "USD" ? hotelAmount : 0,
      };
      const transportList = toSafeArray<{ amount?: unknown; currency?: string }>(costs.transport);
      const transportCost: CurrencyTotal = transportList.reduce(
        (acc, c) =>
          addCurrencyTotals(acc, {
            ARS: c?.currency === "USD" ? 0 : Number(c?.amount) || 0,
            USD: c?.currency === "USD" ? Number(c?.amount) || 0 : 0,
          }),
        { ...ZERO_CURRENCY_TOTAL }
      );
      const extrasList = toSafeArray<{ amount?: unknown; currency?: string }>(costs.extras);
      const extrasCost: CurrencyTotal = extrasList.reduce(
        (acc, e) =>
          addCurrencyTotals(acc, {
            ARS: e?.currency === "USD" ? 0 : Number(e?.amount) || 0,
            USD: e?.currency === "USD" ? Number(e?.amount) || 0 : 0,
          }),
        { ...ZERO_CURRENCY_TOTAL }
      );

      totalHotelCosts = addCurrencyTotals(totalHotelCosts, hotelCost);
      totalTransportCosts = addCurrencyTotals(totalTransportCosts, transportCost);
      totalTourExtraCosts = addCurrencyTotals(totalTourExtraCosts, extrasCost);

      addMonthly(
        tourDate,
        "expenses",
        addCurrencyTotals(addCurrencyTotals(hotelCost, transportCost), extrasCost)
      );

      const commissionsPaid = tourReservations.reduce(
        (acc, res) =>
          addCurrencyTotals(
            acc,
            calculateReservationCommission(res, raw.tours, raw.sellers, raw.commissionSettings)
          ),
        { ...ZERO_CURRENCY_TOTAL }
      );

      const totalExpenses = addCurrencyTotals(
        addCurrencyTotals(hotelCost, transportCost),
        addCurrencyTotals(extrasCost, commissionsPaid)
      );
      const netProfit = subtractCurrencyTotals(income, totalExpenses);

      const marginPercentARS =
        income.ARS > 0 ? (netProfit.ARS / income.ARS) * 100 : 0;
      const marginPercentUSD =
        income.USD > 0 ? (netProfit.USD / income.USD) * 100 : 0;

      return {
        tour: { ...tour, destination: tour.destination || "Viaje sin nombre" },
        tourDate,
        isFinished: Boolean(tourDate && tourDate < startOfToday),
        paxCount: tourReservations.reduce(
          (s, r) =>
            s +
            (Number(r.paxCount) ||
              (Array.isArray(r.passengerIds) ? r.passengerIds.length : 0)),
          0
        ),
        reservationCount: tourReservations.length,
        income,
        incomeByMethod: tourIncomeByMethod,
        excursionIncome: tourExcursionIncome,
        externalCommissionIncome: tourExternalCommissionIncome,
        hotelCost,
        transportCost,
        extrasCost,
        commissionsPaid,
        totalExpenses,
        netProfit,
        marginPercentARS,
        marginPercentUSD,
      };
    })
    .sort((a, b) => (b.tourDate?.getTime() || 0) - (a.tourDate?.getTime() || 0));

  const totalTourFixedCosts = addCurrencyTotals(totalHotelCosts, totalTransportCosts);
  const totalIncome = addCurrencyTotals(
    totalReservationIncome,
    addCurrencyTotals(totalExcursionIncome, totalExternalCommissions)
  );
  const totalExpenses = addCurrencyTotals(
    addCurrencyTotals(totalTourFixedCosts, totalTourExtraCosts),
    addCurrencyTotals(totalCommissionsPaid, totalCustomExpenses)
  );
  const netProfit = subtractCurrencyTotals(totalIncome, totalExpenses);

  const profitMarginARS = totalIncome.ARS > 0 ? (netProfit.ARS / totalIncome.ARS) * 100 : 0;
  const profitMarginUSD = totalIncome.USD > 0 ? (netProfit.USD / totalIncome.USD) * 100 : 0;

  const monthlySeries: MonthlySeriesPoint[] = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, vals]) => ({
      monthKey,
      label: formatMonthLabel(monthKey),
      incomeARS: Math.round(vals.income.ARS),
      expensesARS: Math.round(vals.expenses.ARS),
      profitARS: Math.round(vals.income.ARS - vals.expenses.ARS),
      incomeUSD: Math.round(vals.income.USD),
      expensesUSD: Math.round(vals.expenses.USD),
      profitUSD: Math.round(vals.income.USD - vals.expenses.USD),
    }));

  const sellerPerformance = Array.from(sellerMap.values()).sort(
    (a, b) => b.salesTotal.ARS + b.salesTotal.USD * 1000 - (a.salesTotal.ARS + a.salesTotal.USD * 1000)
  );

  const incomeBreakdown: BreakdownSlice[] = [
    { id: "transfer", name: "Transferencia", color: "#db2777", amount: incomeByMethod.Transferencia },
    { id: "card", name: "Tarjeta", color: "#9333ea", amount: incomeByMethod.Tarjeta },
    { id: "cash", name: "Efectivo", color: "#10b981", amount: incomeByMethod.Efectivo },
    { id: "excursions", name: "Excursiones", color: "#f59e0b", amount: totalExcursionIncome },
    { id: "ext-comm", name: "Comisiones Ext.", color: "#0ea5e9", amount: totalExternalCommissions },
  ];

  const expenseBreakdown: BreakdownSlice[] = [
    { id: "hotel", name: "Hotel / Alojamiento", color: "#e11d48", amount: totalHotelCosts },
    { id: "transport", name: "Transporte", color: "#9333ea", amount: totalTransportCosts },
    { id: "commissions", name: "Comisiones Vendedores", color: "#f59e0b", amount: totalCommissionsPaid },
    { id: "extras", name: "Costos Extras Viaje", color: "#0ea5e9", amount: totalTourExtraCosts },
    { id: "manual", name: "Gastos Manuales", color: "#64748b", amount: totalCustomExpenses },
  ];

  const summarizeTripGroup = (rows: TripProfitabilityRow[]): TripGroupSummary => {
    const income = rows.reduce(
      (acc, r) => addCurrencyTotals(acc, r.income),
      { ...ZERO_CURRENCY_TOTAL }
    );
    const expenses = rows.reduce(
      (acc, r) => addCurrencyTotals(acc, r.totalExpenses),
      { ...ZERO_CURRENCY_TOTAL }
    );
    const netProfit = subtractCurrencyTotals(income, expenses);
    return {
      count: rows.length,
      paxCount: rows.reduce((s, r) => s + r.paxCount, 0),
      reservationCount: rows.reduce((s, r) => s + r.reservationCount, 0),
      income,
      expenses,
      netProfit,
      marginPercentARS: income.ARS > 0 ? (netProfit.ARS / income.ARS) * 100 : 0,
      marginPercentUSD: income.USD > 0 ? (netProfit.USD / income.USD) * 100 : 0,
    };
  };

  const activeTripReports = tripReports.filter((tr) => !tr.isFinished);
  const finishedTripReports = tripReports.filter((tr) => tr.isFinished);
  const activeTripsSummary = summarizeTripGroup(activeTripReports);
  const finishedTripsSummary = summarizeTripGroup(finishedTripReports);

  return {
    totalIncome,
    totalExpenses,
    netProfit,
    profitMarginARS,
    profitMarginUSD,
    totalReservationIncome,
    totalExcursionIncome,
    totalExternalCommissions,
    incomeByMethod,
    totalHotelCosts,
    totalTransportCosts,
    totalTourFixedCosts,
    totalTourExtraCosts,
    totalCommissionsPaid,
    totalCustomExpenses,
    tripReports,
    activeTripReports,
    finishedTripReports,
    activeTripsSummary,
    finishedTripsSummary,
    monthlySeries,
    sellerPerformance,
    incomeBreakdown,
    expenseBreakdown,
    filteredCustomExpenses,
    filteredExternalCommissions,
    filteredExcursionIncomes,
    totalPax: reservationsInPeriod.reduce(
      (sum, r) =>
        sum +
        (Number(r.paxCount) ||
          (Array.isArray(r.passengerIds) ? r.passengerIds.length : 0)),
      0
    ),
    totalReservations: reservationsInPeriod.length,
  };
}

export function buildReportsCsv(
  analytics: ReportAnalyticsResult,
  currency: CurrencyCode
): string {
  const rows: string[][] = [
    [
      "Viaje",
      "Fecha",
      "Reservas",
      "Pasajeros",
      `Ingresos (${currency})`,
      `Hotel (${currency})`,
      `Transporte (${currency})`,
      `Extras (${currency})`,
      `Comisiones (${currency})`,
      `Gastos Totales (${currency})`,
      `Ganancia Neta (${currency})`,
      "Margen %",
    ],
  ];

  analytics.tripReports.forEach((tr) => {
    const margin = currency === "USD" ? tr.marginPercentUSD : tr.marginPercentARS;
    rows.push([
      tr.tour.destination,
      tr.tourDate ? tr.tourDate.toLocaleDateString("es-AR") : "",
      String(tr.reservationCount),
      String(tr.paxCount),
      String(Math.round(tr.income[currency])),
      String(Math.round(tr.hotelCost[currency])),
      String(Math.round(tr.transportCost[currency])),
      String(Math.round(tr.extrasCost[currency])),
      String(Math.round(tr.commissionsPaid[currency])),
      String(Math.round(tr.totalExpenses[currency])),
      String(Math.round(tr.netProfit[currency])),
      `${margin.toFixed(1)}%`,
    ]);
  });

  return rows
    .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\n");
}

"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { endOfMonth, startOfMonth, startOfYear, subMonths } from "date-fns";
import type { DateRange } from "react-day-picker";
import {
  Archive,
  Award,
  Banknote,
  BarChart3,
  Briefcase,
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  CreditCard,
  Download,
  Landmark,
  Loader2,
  PieChart as PieChartIcon,
  PlusCircle,
  RefreshCw,
  ShoppingCart,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { DatePicker } from "@/components/ui/date-picker";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/components/auth/auth-provider";
import { cn } from "@/lib/utils";
import {
  deleteDocument,
  getAllFromCollection_client,
  getDocumentById,
  saveDocument,
} from "@/lib/firestore-services";
import type {
  CommissionSettings,
  CustomExpense,
  ExcursionIncome,
  ExternalCommission,
  Reservation,
  Seller,
  Tour,
} from "@/lib/types";
import { parseFirestoreDate } from "@/lib/reservation-utils";
import {
  ZERO_CURRENCY_TOTAL,
  computeReportAnalytics,
  formatCompactAxisCurrency,
  formatReportCurrency,
  type CurrencyCode,
  type CurrencyTotal,
  type ReportsRawData,
} from "@/lib/reports-utils";
import { MonthlyReportArchive } from "./monthly-report-archive";
import {
  downloadPrettyCsv,
  downloadPrettyExcel,
  type ExportCellFormat,
  type ExportSheetConfig,
} from "@/lib/pretty-export";
import { ExportMenuButton } from "@/components/admin/export-menu-button";

type PeriodPreset = "this-month" | "last-3m" | "last-6m" | "this-year" | "all";
type ReportSectionKey = "trend" | "composition" | "trips" | "sellers";

function DualCurrencyValue({
  total,
  primaryCurrency,
  className,
}: {
  total: CurrencyTotal;
  primaryCurrency: CurrencyCode;
  className?: string;
}) {
  const secondaryCurrency: CurrencyCode = primaryCurrency === "ARS" ? "USD" : "ARS";
  const primaryVal = total[primaryCurrency];
  const secondaryVal = total[secondaryCurrency];

  return (
    <div className={cn("tabular-nums", className)}>
      <span>{formatReportCurrency(primaryVal, primaryCurrency)}</span>
      {secondaryVal !== 0 && (
        <span className="block text-xs font-medium text-muted-foreground mt-0.5">
          + {formatReportCurrency(secondaryVal, secondaryCurrency)}
        </span>
      )}
    </div>
  );
}

function CollapsibleReportSection({
  id,
  title,
  summary,
  icon: Icon,
  isOpen,
  onToggle,
  rightControls,
  children,
}: {
  id: string;
  title: string;
  summary: string;
  icon: React.ElementType;
  isOpen: boolean;
  onToggle: () => void;
  rightControls?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      id={`report-section-${id}`}
      className="rounded-2xl border border-border/80 bg-card shadow-xs overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-card">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          className="flex items-center gap-3 text-left flex-1 min-w-0 group"
        >
          <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Icon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold tracking-tight text-foreground group-hover:text-primary transition-colors">
              {title}
            </h3>
            <p className="text-xs text-muted-foreground truncate mt-0.5 tabular-nums">
              {summary}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {isOpen && rightControls}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onToggle}
            className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground gap-1 rounded-lg"
            aria-label={isOpen ? `Plegar ${title}` : `Desplegar ${title}`}
          >
            <span className="hidden sm:inline">{isOpen ? "Plegar" : "Desplegar"}</span>
            {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </Button>
        </div>
      </div>

      {isOpen && (
        <div className="border-t border-border/70 px-4 sm:px-5 py-4 sm:py-5">{children}</div>
      )}
    </section>
  );
}

function AddItemForm({
  onSave,
  type,
}: {
  onSave: (item: { description: string; amount: number; currency: CurrencyCode; date: Date }) => Promise<void>;
  type: "expense" | "income" | "commission";
}) {
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState<number | "">("");
  const [currency, setCurrency] = useState<CurrencyCode>("ARS");
  const [date, setDate] = useState<Date>(new Date());
  const [isLoading, setIsLoading] = useState(false);

  const titleMap = {
    expense: "Nuevo gasto manual",
    income: "Nuevo ingreso por excursión",
    commission: "Nueva comisión externa",
  };

  const handleSave = async () => {
    if (!description.trim() || !amount || Number(amount) <= 0) return;
    setIsLoading(true);
    try {
      await onSave({
        description: description.trim(),
        amount: Number(amount),
        currency,
        date,
      });
      setDescription("");
      setAmount("");
      setDate(new Date());
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-border/70 bg-muted/30 p-3 space-y-2">
      <p className="text-xs font-semibold text-foreground">{titleMap[type]}</p>
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <Input
          placeholder="Descripción"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="sm:col-span-4 h-9 text-xs rounded-lg"
        />
        <Input
          type="number"
          placeholder="Monto"
          value={amount}
          onChange={(e) => setAmount(e.target.value === "" ? "" : Number(e.target.value))}
          className="sm:col-span-2 h-9 text-xs font-mono tabular-nums rounded-lg"
        />
        <Select value={currency} onValueChange={(v) => setCurrency(v as CurrencyCode)}>
          <SelectTrigger className="sm:col-span-2 h-9 text-xs rounded-lg">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ARS">ARS</SelectItem>
            <SelectItem value="USD">USD</SelectItem>
          </SelectContent>
        </Select>
        <div className="sm:col-span-3">
          <DatePicker date={date} setDate={(d) => setDate(d || new Date())} className="h-9 w-full text-xs" />
        </div>
        <Button
          type="button"
          size="sm"
          onClick={handleSave}
          disabled={isLoading || !description.trim() || !amount}
          className="sm:col-span-1 h-9 rounded-lg"
          aria-label={`Guardar ${titleMap[type]}`}
        >
          {isLoading ? <Loader2 className="animate-spin w-4 h-4" /> : <PlusCircle className="w-4 h-4" />}
        </Button>
      </div>
    </div>
  );
}

function ChartTooltipContent({
  active,
  payload,
  label,
  currency,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string;
  currency: CurrencyCode;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-border bg-popover text-popover-foreground px-3 py-2 shadow-md text-xs space-y-1">
      {label && <p className="font-semibold text-foreground pb-1 border-b border-border/50">{label}</p>}
      {payload.map((entry, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4 tabular-nums">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: entry.color || "#db2777" }}
            />
            {entry.name}
          </span>
          <span className="font-mono font-semibold text-foreground">
            {formatReportCurrency(Number(entry.value || 0), currency)}
          </span>
        </div>
      ))}
    </div>
  );
}

export interface ReportsWorkspaceProps {
  /** Optional preloaded data for testing/preview; skips Firestore when passed */
  initialData?: ReportsRawData;
  initialDateRange?: DateRange;
}

export function ReportsWorkspace({ initialData, initialDateRange }: ReportsWorkspaceProps) {
  const { toast } = useToast();
  const { firebaseUser, loading: authLoading } = useAuth();
  const [isLoading, setIsLoading] = useState(!initialData);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [allData, setAllData] = useState<ReportsRawData | null>(initialData || null);

  const [currency, setCurrency] = useState<CurrencyCode>("ARS");
  const [activePreset, setActivePreset] = useState<PeriodPreset>(
    initialDateRange ? "all" : "this-month"
  );
  const [dateRange, setDateRange] = useState<DateRange | undefined>(
    initialDateRange || { from: startOfMonth(new Date()), to: endOfMonth(new Date()) }
  );
  const [includePastTours, setIncludePastTours] = useState(true);
  const [tripProfitabilityTab, setTripProfitabilityTab] = useState<"active" | "finished">("active");
  const [trendChartType, setTrendChartType] = useState<"bar" | "area">("bar");

  // Collapsible sections (all collapsed by default on initial open)
  const [openSections, setOpenSections] = useState<Record<ReportSectionKey, boolean>>({
    trend: false,
    composition: false,
    trips: false,
    sellers: false,
  });
  const [expandedTripIds, setExpandedTripIds] = useState<Record<string, boolean>>({});

  // Modals
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [isProfitModalOpen, setIsProfitModalOpen] = useState(false);
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);

  const fetchData = useCallback(
    async (options?: { manual?: boolean; background?: boolean }) => {
      if (initialData) return;
      if (options?.manual || options?.background) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      try {
        const refreshOpts = options?.manual ? { forceRefresh: true } : undefined;
        const canReadAdminCollections = Boolean(firebaseUser) || (typeof navigator !== "undefined" && !navigator.onLine);
        const [
          toursRes,
          reservationsRes,
          sellersRes,
          commissionRes,
          expensesRes,
          extCommissionsRes,
          excursionsRes,
        ] = await Promise.allSettled([
          getAllFromCollection_client<Tour>("tours", refreshOpts),
          getAllFromCollection_client<Reservation>("reservations", refreshOpts),
          getAllFromCollection_client<Seller>("sellers", refreshOpts),
          getDocumentById<CommissionSettings>("settings", "commissions", refreshOpts),
          canReadAdminCollections
            ? getAllFromCollection_client<CustomExpense>("custom_expenses", refreshOpts)
            : Promise.resolve([] as CustomExpense[]),
          canReadAdminCollections
            ? getAllFromCollection_client<ExternalCommission>("external_commissions", refreshOpts)
            : Promise.resolve([] as ExternalCommission[]),
          canReadAdminCollections
            ? getAllFromCollection_client<ExcursionIncome>("excursion_incomes", refreshOpts)
            : Promise.resolve([] as ExcursionIncome[]),
        ]);

        const toursData = toursRes.status === "fulfilled" ? toursRes.value : [];
        const reservationsData = reservationsRes.status === "fulfilled" ? reservationsRes.value : [];
        const sellersData = sellersRes.status === "fulfilled" ? sellersRes.value : [];
        const commissionData = commissionRes.status === "fulfilled" ? commissionRes.value : null;
        const expensesData = expensesRes.status === "fulfilled" ? expensesRes.value : [];
        const extCommissionsData =
          extCommissionsRes.status === "fulfilled" ? extCommissionsRes.value : [];
        const excursionsData = excursionsRes.status === "fulfilled" ? excursionsRes.value : [];

        setAllData({
          tours: toursData.map((t) => ({
            ...t,
            date: parseFirestoreDate(t.date) ?? t.date,
          })),
          reservations: reservationsData,
          sellers: sellersData,
          commissionSettings: commissionData || null,
          customExpenses: expensesData.map((e) => ({
            ...e,
            date: parseFirestoreDate(e.date) ?? e.date,
          })),
          externalCommissions: extCommissionsData.map((e) => ({
            ...e,
            date: parseFirestoreDate(e.date) ?? e.date,
          })),
          excursionIncomes: excursionsData.map((e) => ({
            ...e,
            date: parseFirestoreDate(e.date) ?? e.date,
          })),
        });

        if (options?.manual) {
          toast({
            title: "Datos actualizados",
            description: "Se sincronizaron los viajes, reservas y movimientos desde Firebase.",
          });
        }
      } catch (error) {
        console.error("Error loading reports data:", error);
        toast({
          title: "Error al cargar reportes",
          description: "No se pudieron obtener los datos financieros.",
          variant: "destructive",
        });
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [initialData, firebaseUser, toast]
  );

  // Fetch once auth settles AND automatically re-fetch as soon as Firebase Auth user token is ready
  // so admin-restricted collections (custom_expenses, external_commissions, excursion_incomes) always load cleanly.
  const firebaseUid = firebaseUser?.uid || null;
  useEffect(() => {
    if (initialData || authLoading) return;
    fetchData({ background: Boolean(allData) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialData, authLoading, firebaseUid]);

  // Keep reports fresh if report-related collections are updated in another admin tab (uses cache, 0 extra reads)
  useEffect(() => {
    if (initialData) return;
    const REPORT_STORAGE_KEYS = new Set([
      "ytl_cache_col_tours",
      "ytl_cache_col_reservations",
      "ytl_cache_col_sellers",
      "ytl_cache_col_custom_expenses",
      "ytl_cache_col_external_commissions",
      "ytl_cache_col_excursion_incomes",
      "ytl_cache_doc_settings_commissions",
    ]);
    const onStorageChange = (event: StorageEvent) => {
      if (event.key && !REPORT_STORAGE_KEYS.has(event.key)) return;
      fetchData({ background: true });
    };
    window.addEventListener("storage", onStorageChange);
    return () => window.removeEventListener("storage", onStorageChange);
  }, [initialData, fetchData]);

  const applyPeriodPreset = (preset: PeriodPreset) => {
    setActivePreset(preset);
    const now = new Date();
    if (preset === "this-month") {
      setDateRange({ from: startOfMonth(now), to: endOfMonth(now) });
    } else if (preset === "last-3m") {
      setDateRange({ from: startOfMonth(subMonths(now, 2)), to: endOfMonth(now) });
    } else if (preset === "last-6m") {
      setDateRange({ from: startOfMonth(subMonths(now, 5)), to: endOfMonth(now) });
    } else if (preset === "this-year") {
      setDateRange({ from: startOfYear(now), to: endOfMonth(now) });
    } else {
      setDateRange(undefined);
    }
  };

  const analytics = useMemo(() => {
    if (!allData) return null;
    return computeReportAnalytics(allData, {
      from: dateRange?.from,
      to: dateRange?.to,
      includePastTours,
    });
  }, [allData, dateRange, includePastTours]);

  const toggleSection = (key: ReportSectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const anySectionOpen = Object.values(openSections).some(Boolean);

  const handleToggleAllSections = (expand: boolean) => {
    setOpenSections({
      trend: expand,
      composition: expand,
      trips: expand,
      sellers: expand,
    });
    if (!expand) {
      setExpandedTripIds({});
    }
  };

  const handleSaveNewItem = async (
    item: { description: string; amount: number; currency: CurrencyCode; date: Date },
    kind: "expense" | "commission" | "excursion"
  ) => {
    const collectionMap = {
      expense: "custom_expenses",
      commission: "external_commissions",
      excursion: "excursion_incomes",
    };

    if (initialData) {
      const fakeId = `local-${Date.now()}`;
      setAllData((prev) => {
        if (!prev) return prev;
        if (kind === "expense") {
          return { ...prev, customExpenses: [...prev.customExpenses, { ...item, id: fakeId }] };
        }
        if (kind === "commission") {
          return {
            ...prev,
            externalCommissions: [...prev.externalCommissions, { ...item, id: fakeId }],
          };
        }
        return { ...prev, excursionIncomes: [...prev.excursionIncomes, { ...item, id: fakeId }] };
      });
      toast({ title: "Movimiento registrado" });
      return;
    }

    try {
      await saveDocument(collectionMap[kind], item);
      toast({ title: "Movimiento guardado", description: "Los reportes se actualizaron." });
      await fetchData({ background: true });
    } catch {
      toast({
        title: "Error al guardar",
        description: "No se pudo registrar el movimiento.",
        variant: "destructive",
      });
    }
  };

  const handleDeleteItem = async (id: string, kind: "expense" | "commission" | "excursion") => {
    const collectionMap = {
      expense: "custom_expenses",
      commission: "external_commissions",
      excursion: "excursion_incomes",
    };

    if (initialData) {
      setAllData((prev) => {
        if (!prev) return prev;
        if (kind === "expense") {
          return { ...prev, customExpenses: prev.customExpenses.filter((i) => i.id !== id) };
        }
        if (kind === "commission") {
          return {
            ...prev,
            externalCommissions: prev.externalCommissions.filter((i) => i.id !== id),
          };
        }
        return { ...prev, excursionIncomes: prev.excursionIncomes.filter((i) => i.id !== id) };
      });
      return;
    }

    try {
      await deleteDocument(collectionMap[kind], id);
      toast({ title: "Movimiento eliminado" });
      await fetchData({ background: true });
    } catch {
      toast({
        title: "Error al eliminar",
        description: "No se pudo eliminar el registro.",
        variant: "destructive",
      });
    }
  };

  const buildReportsExportSheets = (): ExportSheetConfig[] => {
    if (!analytics) return [];
    const moneyFmt: ExportCellFormat =
      currency === "USD" ? "currency_usd_int" : "currency_ars_int";
    const marginGlobal =
      currency === "USD" ? analytics.profitMarginUSD : analytics.profitMarginARS;
    const periodSubtitle =
      dateRange?.from && dateRange?.to
        ? `Período: ${dateRange.from.toLocaleDateString("es-AR")} al ${dateRange.to.toLocaleDateString("es-AR")} · Moneda: ${currency}`
        : `Período: Histórico completo · Moneda: ${currency}`;

    const tripRows = analytics.tripReports.map((tr) => {
      const margin = currency === "USD" ? tr.marginPercentUSD : tr.marginPercentARS;
      return {
        destination: tr.tour.destination,
        status: tr.isFinished ? "Finalizado" : "Activo",
        date: tr.tourDate ? tr.tourDate.toLocaleDateString("es-AR") : "Sin fecha",
        reservations: tr.reservationCount,
        pax: tr.paxCount,
        income: Math.round(tr.income[currency]),
        hotel: Math.round(tr.hotelCost[currency]),
        transport: Math.round(tr.transportCost[currency]),
        extras: Math.round(tr.extrasCost[currency]),
        commissions: Math.round(tr.commissionsPaid[currency]),
        totalExpenses: Math.round(tr.totalExpenses[currency]),
        netProfit: Math.round(tr.netProfit[currency]),
        margin: Number(margin.toFixed(1)),
      };
    });

    const sumTrip = <K extends keyof (typeof tripRows)[number]>(key: K): number =>
      tripRows.reduce((acc, r) => acc + (Number(r[key]) || 0), 0);

    const totalTripIncome = sumTrip("income");
    const totalTripNet = sumTrip("netProfit");
    const totalTripMargin = totalTripIncome > 0 ? (totalTripNet / totalTripIncome) * 100 : 0;

    const tripsSheet: ExportSheetConfig = {
      name: "Rentabilidad por Viaje",
      title: `Reporte Financiero — Rentabilidad por Viaje (${currency})`,
      subtitle: periodSubtitle,
      kpis: [
        {
          label: `Ingresos (${currency})`,
          value: formatReportCurrency(analytics.totalIncome[currency], currency),
          tone: "info",
        },
        {
          label: `Gastos (${currency})`,
          value: formatReportCurrency(analytics.totalExpenses[currency], currency),
          tone: "warning",
        },
        {
          label: `Ganancia Neta (${currency})`,
          value: formatReportCurrency(analytics.netProfit[currency], currency),
          tone: analytics.netProfit[currency] >= 0 ? "success" : "danger",
        },
        {
          label: "Margen Global",
          value: `${marginGlobal.toFixed(1)}%`,
          tone: marginGlobal >= 20 ? "success" : marginGlobal > 0 ? "info" : "danger",
        },
        {
          label: "Pasajeros / Reservas",
          value: `${analytics.totalPax.toLocaleString("es-AR")} pax (${analytics.totalReservations})`,
          tone: "neutral",
        },
      ],
      columns: [
        { key: "destination", header: "Viaje / Destino", minWidth: 24, maxWidth: 36 },
        {
          key: "status",
          header: "Estado",
          align: "center",
          minWidth: 12,
          tone: (v) => (v === "Activo" ? "info" : "neutral"),
        },
        { key: "date", header: "Fecha Salida", align: "center", minWidth: 13 },
        { key: "reservations", header: "Reservas", format: "integer", minWidth: 10 },
        { key: "pax", header: "Pasajeros", format: "integer", minWidth: 10 },
        { key: "income", header: `Ingresos (${currency})`, format: moneyFmt, minWidth: 16 },
        { key: "hotel", header: `Hotel (${currency})`, format: moneyFmt, minWidth: 14 },
        { key: "transport", header: `Transporte (${currency})`, format: moneyFmt, minWidth: 15 },
        { key: "extras", header: `Extras (${currency})`, format: moneyFmt, minWidth: 14 },
        { key: "commissions", header: `Comisiones (${currency})`, format: moneyFmt, minWidth: 15 },
        { key: "totalExpenses", header: `Gastos Totales (${currency})`, format: moneyFmt, minWidth: 16 },
        {
          key: "netProfit",
          header: `Ganancia Neta (${currency})`,
          format: moneyFmt,
          minWidth: 16,
          tone: (v) => (Number(v) > 0 ? "success" : Number(v) < 0 ? "danger" : "neutral"),
        },
        {
          key: "margin",
          header: "Margen %",
          format: "percent",
          minWidth: 11,
          tone: (v) => (Number(v) >= 20 ? "success" : Number(v) < 0 ? "danger" : undefined),
        },
      ],
      rows: tripRows,
      totalsRow:
        tripRows.length > 0
          ? {
              destination: "TOTALES VIAJES",
              status: `${tripRows.length} viajes`,
              date: "",
              reservations: sumTrip("reservations"),
              pax: sumTrip("pax"),
              income: totalTripIncome,
              hotel: sumTrip("hotel"),
              transport: sumTrip("transport"),
              extras: sumTrip("extras"),
              commissions: sumTrip("commissions"),
              totalExpenses: sumTrip("totalExpenses"),
              netProfit: totalTripNet,
              margin: Number(totalTripMargin.toFixed(1)),
            }
          : undefined,
    };

    const monthlyRows = analytics.monthlySeries.map((pt) => {
      const inc = currency === "USD" ? pt.incomeUSD : pt.incomeARS;
      const exp = currency === "USD" ? pt.expensesUSD : pt.expensesARS;
      const prof = currency === "USD" ? pt.profitUSD : pt.profitARS;
      const m = inc > 0 ? (prof / inc) * 100 : 0;
      return {
        month: pt.label,
        income: Math.round(inc),
        expenses: Math.round(exp),
        profit: Math.round(prof),
        margin: Number(m.toFixed(1)),
      };
    });

    const monthlyIncomeSum = monthlyRows.reduce((s, r) => s + r.income, 0);
    const monthlyExpSum = monthlyRows.reduce((s, r) => s + r.expenses, 0);
    const monthlyProfSum = monthlyRows.reduce((s, r) => s + r.profit, 0);

    const monthlySheet: ExportSheetConfig = {
      name: "Evolución Mensual",
      title: `Evolución Financiera Mensual (${currency})`,
      subtitle: periodSubtitle,
      columns: [
        { key: "month", header: "Mes", align: "center", minWidth: 14 },
        { key: "income", header: `Ingresos (${currency})`, format: moneyFmt, minWidth: 18 },
        { key: "expenses", header: `Gastos (${currency})`, format: moneyFmt, minWidth: 18 },
        {
          key: "profit",
          header: `Ganancia Neta (${currency})`,
          format: moneyFmt,
          minWidth: 18,
          tone: (v) => (Number(v) > 0 ? "success" : Number(v) < 0 ? "danger" : "neutral"),
        },
        { key: "margin", header: "Margen %", format: "percent", minWidth: 12 },
      ],
      rows: monthlyRows,
      totalsRow:
        monthlyRows.length > 0
          ? {
              month: "TOTALES",
              income: monthlyIncomeSum,
              expenses: monthlyExpSum,
              profit: monthlyProfSum,
              margin:
                monthlyIncomeSum > 0
                  ? Number(((monthlyProfSum / monthlyIncomeSum) * 100).toFixed(1))
                  : 0,
            }
          : undefined,
    };

    const sellerRows = analytics.sellerPerformance.map((s) => ({
      sellerName: s.sellerName,
      reservations: s.reservationsCount,
      pax: s.paxCount,
      sales: Math.round(s.salesTotal[currency]),
      commissions: Math.round(s.commissionTotal[currency]),
    }));

    const sellersSheet: ExportSheetConfig = {
      name: "Vendedores",
      title: `Rendimiento por Vendedor (${currency})`,
      subtitle: periodSubtitle,
      columns: [
        { key: "sellerName", header: "Vendedor / Canal", minWidth: 26 },
        { key: "reservations", header: "Reservas", format: "integer", minWidth: 12 },
        { key: "pax", header: "Pasajeros", format: "integer", minWidth: 12 },
        { key: "sales", header: `Ventas (${currency})`, format: moneyFmt, minWidth: 18 },
        { key: "commissions", header: `Comisiones (${currency})`, format: moneyFmt, minWidth: 18 },
      ],
      rows: sellerRows,
      totalsRow:
        sellerRows.length > 0
          ? {
              sellerName: "TOTALES",
              reservations: sellerRows.reduce((s, r) => s + r.reservations, 0),
              pax: sellerRows.reduce((s, r) => s + r.pax, 0),
              sales: sellerRows.reduce((s, r) => s + r.sales, 0),
              commissions: sellerRows.reduce((s, r) => s + r.commissions, 0),
            }
          : undefined,
    };

    return [tripsSheet, monthlySheet, sellersSheet];
  };

  const handleExportExcel = () => {
    const sheets = buildReportsExportSheets();
    if (sheets.length === 0) return;
    downloadPrettyExcel(
      `Reporte_Financiero_${currency}_${new Date().toISOString().slice(0, 10)}`,
      sheets
    );
    toast({
      title: "Excel financiero descargado",
      description: "Incluye 3 hojas con diseño: Rentabilidad, Evolución Mensual y Vendedores.",
    });
  };

  const handleExportCsv = () => {
    const sheets = buildReportsExportSheets();
    if (sheets.length === 0) return;
    downloadPrettyCsv(
      `Reporte_Financiero_${currency}_${new Date().toISOString().slice(0, 10)}`,
      sheets[0]
    );
    toast({
      title: "CSV prolijo exportado",
      description: "Columnas separadas y totales listos para Excel o Google Sheets.",
    });
  };

  if (isLoading || !analytics) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
        <Loader2 className="w-7 h-7 animate-spin text-primary" />
        <p className="text-sm">Calculando indicadores y gráficos financieros...</p>
      </div>
    );
  }

  const marginVal = currency === "USD" ? analytics.profitMarginUSD : analytics.profitMarginARS;
  const monthlyChartData = analytics.monthlySeries.map((pt) => ({
    label: pt.label,
    Ingresos: currency === "USD" ? pt.incomeUSD : pt.incomeARS,
    Gastos: currency === "USD" ? pt.expensesUSD : pt.expensesARS,
    Ganancia: currency === "USD" ? pt.profitUSD : pt.profitARS,
  }));

  const incomeSlices = analytics.incomeBreakdown
    .map((s) => ({ ...s, value: s.amount[currency] }))
    .filter((s) => s.value > 0);
  const totalIncomeForPie = incomeSlices.reduce((sum, s) => sum + s.value, 0);

  const expenseSlices = analytics.expenseBreakdown
    .map((s) => ({ ...s, value: s.amount[currency] }))
    .filter((s) => s.value > 0);
  const totalExpenseForPie = expenseSlices.reduce((sum, s) => sum + s.value, 0);

  const displayedTripReports = includePastTours
    ? tripProfitabilityTab === "active"
      ? analytics.activeTripReports
      : analytics.finishedTripReports
    : analytics.activeTripReports;

  const displayedTripSummary =
    includePastTours && tripProfitabilityTab === "finished"
      ? analytics.finishedTripsSummary
      : analytics.activeTripsSummary;

  const tripBarData = displayedTripReports.slice(0, 10).map((tr) => ({
    name:
      tr.tour.destination.length > 18
        ? `${tr.tour.destination.slice(0, 17)}…`
        : tr.tour.destination,
    Ingresos: Math.round(tr.income[currency]),
    Gastos: Math.round(tr.totalExpenses[currency]),
    Ganancia: Math.round(tr.netProfit[currency]),
  }));

  const maxSellerSales = Math.max(
    1,
    ...analytics.sellerPerformance.map((s) => s.salesTotal[currency])
  );

  return (
    <>
      {allData && (
        <MonthlyReportArchive
          isOpen={isArchiveOpen}
          onOpenChange={setIsArchiveOpen}
          allData={allData}
        />
      )}

      {/* Expenses Detail & CRUD Modal */}
      <Dialog open={isExpenseModalOpen} onOpenChange={setIsExpenseModalOpen}>
        <DialogContent className="max-w-2xl rounded-2xl">
          <DialogHeader>
            <DialogTitle>Desglose y Gestión de Gastos</DialogTitle>
            <DialogDescription>
              Costos de viajes, comisiones y gastos manuales dentro del período seleccionado.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[62vh] overflow-y-auto pr-1 space-y-3 text-sm">
            <div className="divide-y divide-border/55 rounded-xl border border-border/70 px-3.5">
              <div className="flex justify-between py-2.5">
                <span className="text-muted-foreground">Alojamiento / Hotel</span>
                <DualCurrencyValue
                  total={analytics.totalHotelCosts}
                  primaryCurrency={currency}
                  className="font-semibold text-right"
                />
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-muted-foreground">Transporte</span>
                <DualCurrencyValue
                  total={analytics.totalTransportCosts}
                  primaryCurrency={currency}
                  className="font-semibold text-right"
                />
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-muted-foreground">Comisiones a Vendedores</span>
                <DualCurrencyValue
                  total={analytics.totalCommissionsPaid}
                  primaryCurrency={currency}
                  className="font-semibold text-right"
                />
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-muted-foreground">Costos Extras de Viajes</span>
                <DualCurrencyValue
                  total={analytics.totalTourExtraCosts}
                  primaryCurrency={currency}
                  className="font-semibold text-right"
                />
              </div>
            </div>

            <Separator />
            <h4 className="font-semibold text-sm">
              Gastos Manuales ({analytics.filteredCustomExpenses.length})
            </h4>
            <div className="rounded-xl border border-border/70 overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Descripción</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead className="text-right">Monto</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {analytics.filteredCustomExpenses.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-medium">{item.description}</TableCell>
                      <TableCell className="tabular-nums text-xs text-muted-foreground">
                        {item.date ? new Date(item.date).toLocaleDateString("es-AR") : "—"}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums font-semibold">
                        {formatReportCurrency(item.amount, item.currency)}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => handleDeleteItem(item.id, "expense")}
                          aria-label={`Eliminar gasto ${item.description}`}
                        >
                          <Trash2 className="w-4 h-4 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {analytics.filteredCustomExpenses.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-muted-foreground py-6">
                        No hay gastos manuales en este período.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
            <AddItemForm onSave={(item) => handleSaveNewItem(item, "expense")} type="expense" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsExpenseModalOpen(false)}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Income Detail & CRUD Modal */}
      <Dialog open={isProfitModalOpen} onOpenChange={setIsProfitModalOpen}>
        <DialogContent className="max-w-2xl rounded-2xl">
          <DialogHeader>
            <DialogTitle>Desglose y Gestión de Ingresos</DialogTitle>
            <DialogDescription>
              Cobranzas de reservas, excursiones y comisiones externas del período.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[62vh] overflow-y-auto pr-1 space-y-4 text-sm">
            <div className="divide-y divide-border/55 rounded-xl border border-border/70 px-3.5">
              <div className="flex justify-between py-2.5">
                <span className="font-medium">Total Reservas Cobradas</span>
                <DualCurrencyValue
                  total={analytics.totalReservationIncome}
                  primaryCurrency={currency}
                  className="font-bold text-right text-emerald-600 dark:text-emerald-400"
                />
              </div>
              <div className="flex justify-between py-2 text-xs">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <Landmark className="w-3.5 h-3.5" /> Transferencia
                </span>
                <DualCurrencyValue
                  total={analytics.incomeByMethod.Transferencia || ZERO_CURRENCY_TOTAL}
                  primaryCurrency={currency}
                  className="font-semibold text-right"
                />
              </div>
              <div className="flex justify-between py-2 text-xs">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5" /> Tarjeta
                </span>
                <DualCurrencyValue
                  total={analytics.incomeByMethod.Tarjeta || ZERO_CURRENCY_TOTAL}
                  primaryCurrency={currency}
                  className="font-semibold text-right"
                />
              </div>
              <div className="flex justify-between py-2 text-xs">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <Banknote className="w-3.5 h-3.5" /> Efectivo
                </span>
                <DualCurrencyValue
                  total={analytics.incomeByMethod.Efectivo || ZERO_CURRENCY_TOTAL}
                  primaryCurrency={currency}
                  className="font-semibold text-right"
                />
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="font-semibold text-sm">
                Comisiones Externas ({analytics.filteredExternalCommissions.length})
              </h4>
              <div className="rounded-xl border border-border/70 overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Descripción</TableHead>
                      <TableHead>Fecha</TableHead>
                      <TableHead className="text-right">Monto</TableHead>
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {analytics.filteredExternalCommissions.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-medium">{item.description}</TableCell>
                        <TableCell className="tabular-nums text-xs text-muted-foreground">
                          {item.date ? new Date(item.date).toLocaleDateString("es-AR") : "—"}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums font-semibold">
                          {formatReportCurrency(item.amount, item.currency)}
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => handleDeleteItem(item.id, "commission")}
                            aria-label={`Eliminar comisión ${item.description}`}
                          >
                            <Trash2 className="w-4 h-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {analytics.filteredExternalCommissions.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center text-muted-foreground py-4">
                          No hay comisiones externas en este período.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              <AddItemForm
                onSave={(item) => handleSaveNewItem(item, "commission")}
                type="commission"
              />
            </div>

            <Separator />

            <div className="space-y-2">
              <h4 className="font-semibold text-sm">
                Ingresos por Excursiones ({analytics.filteredExcursionIncomes.length})
              </h4>
              <div className="rounded-xl border border-border/70 overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Descripción</TableHead>
                      <TableHead>Fecha</TableHead>
                      <TableHead className="text-right">Monto</TableHead>
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {analytics.filteredExcursionIncomes.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-medium">{item.description}</TableCell>
                        <TableCell className="tabular-nums text-xs text-muted-foreground">
                          {item.date ? new Date(item.date).toLocaleDateString("es-AR") : "—"}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums font-semibold">
                          {formatReportCurrency(item.amount, item.currency)}
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => handleDeleteItem(item.id, "excursion")}
                            aria-label={`Eliminar ingreso ${item.description}`}
                          >
                            <Trash2 className="w-4 h-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {analytics.filteredExcursionIncomes.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center text-muted-foreground py-4">
                          No hay ingresos por excursiones en este período.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              <AddItemForm onSave={(item) => handleSaveNewItem(item, "excursion")} type="income" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsProfitModalOpen(false)}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Main Reports Dashboard */}
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-foreground">
              Reportes Financieros
            </h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              Gráficos de evolución, rentabilidad por viaje, distribución de costos y rendimiento comercial.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!initialData && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 gap-1.5 rounded-xl text-xs"
                onClick={() => fetchData({ manual: true })}
                disabled={isRefreshing}
              >
                <RefreshCw className={cn("w-3.5 h-3.5", isRefreshing && "animate-spin")} />
                Actualizar
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 rounded-xl text-xs"
              onClick={() => handleToggleAllSections(!anySectionOpen)}
            >
              {anySectionOpen ? (
                <>
                  <ChevronsDownUp className="w-3.5 h-3.5" /> Plegar todo
                </>
              ) : (
                <>
                  <ChevronsUpDown className="w-3.5 h-3.5" /> Expandir todo
                </>
              )}
            </Button>
            <ExportMenuButton
              onExportExcel={handleExportExcel}
              onExportCsv={handleExportCsv}
              className="h-9 rounded-xl text-xs"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 rounded-xl text-xs"
              onClick={() => setIsArchiveOpen(true)}
            >
              <Archive className="w-3.5 h-3.5" /> Historial PDF
            </Button>
          </div>
        </div>

        {/* Filter & Currency Control Bar */}
        <div className="rounded-2xl border border-border/80 bg-card p-3.5 sm:p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3 shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap rounded-xl border border-border/70 bg-muted/40 p-1 gap-0.5">
              {(
                [
                  { id: "this-month", label: "Este mes" },
                  { id: "last-3m", label: "3 meses" },
                  { id: "last-6m", label: "6 meses" },
                  { id: "this-year", label: "Este año" },
                  { id: "all", label: "Todo" },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPeriodPreset(p.id)}
                  className={cn(
                    "px-2.5 py-1 text-xs font-medium rounded-lg transition-colors",
                    activePreset === p.id
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="w-full sm:w-auto">
              <DateRangePicker
                date={dateRange}
                setDate={(next) => {
                  setDateRange(next);
                  setActivePreset("all");
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 justify-between xl:justify-end">
            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
              <Switch checked={includePastTours} onCheckedChange={setIncludePastTours} />
              <span>Viajes finalizados</span>
            </label>

            <div className="inline-flex rounded-xl border border-border/70 bg-muted/40 p-1">
              {(["ARS", "USD"] as const).map((curr) => (
                <button
                  key={curr}
                  type="button"
                  onClick={() => setCurrency(curr)}
                  className={cn(
                    "px-3 py-1 text-xs font-semibold rounded-lg transition-colors",
                    currency === curr
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {curr}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 4 Executive KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {/* Ingresos */}
          <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">Ingresos Totales</span>
              <div className="w-8 h-8 rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <div>
              <DualCurrencyValue
                total={analytics.totalIncome}
                primaryCurrency={currency}
                className="text-2xl font-bold font-mono tracking-tight text-foreground"
              />
              <div className="flex items-center justify-between mt-2 pt-2 border-t border-border/50">
                <span className="text-xs text-muted-foreground tabular-nums">
                  {analytics.totalReservations} reservas · {analytics.totalPax} pax
                </span>
                <button
                  type="button"
                  onClick={() => setIsProfitModalOpen(true)}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  Gestionar
                </button>
              </div>
            </div>
          </div>

          {/* Gastos */}
          <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">Gastos Totales</span>
              <div className="w-8 h-8 rounded-lg bg-rose-500/12 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                <TrendingDown className="w-4 h-4" />
              </div>
            </div>
            <div>
              <DualCurrencyValue
                total={analytics.totalExpenses}
                primaryCurrency={currency}
                className="text-2xl font-bold font-mono tracking-tight text-foreground"
              />
              <div className="flex items-center justify-between mt-2 pt-2 border-t border-border/50">
                <span className="text-xs text-muted-foreground tabular-nums">
                  Hotel + Transp. + Comis.
                </span>
                <button
                  type="button"
                  onClick={() => setIsExpenseModalOpen(true)}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  Gestionar
                </button>
              </div>
            </div>
          </div>

          {/* Ganancia Neta */}
          <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">Ganancia Neta</span>
              <div className="w-8 h-8 rounded-lg bg-primary/12 text-primary flex items-center justify-center">
                <Wallet className="w-4 h-4" />
              </div>
            </div>
            <div>
              <DualCurrencyValue
                total={analytics.netProfit}
                primaryCurrency={currency}
                className={cn(
                  "text-2xl font-bold font-mono tracking-tight",
                  analytics.netProfit[currency] >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                )}
              />
              <div className="flex items-center justify-between mt-2 pt-2 border-t border-border/50">
                <span className="text-xs text-muted-foreground">Resultado neto del período</span>
                <span
                  className={cn(
                    "text-xs font-mono font-semibold tabular-nums",
                    marginVal >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  )}
                >
                  {marginVal.toFixed(1)}% margen
                </span>
              </div>
            </div>
          </div>

          {/* Viajes y Ticket Promedio */}
          <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">
                Actividad y Margen
              </span>
              <div className="w-8 h-8 rounded-lg bg-violet-500/12 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                <Briefcase className="w-4 h-4" />
              </div>
            </div>
            <div>
              <p className="text-2xl font-bold font-mono tracking-tight tabular-nums text-foreground">
                {analytics.tripReports.length}{" "}
                <span className="text-sm font-sans font-medium text-muted-foreground">
                  {analytics.tripReports.length === 1 ? "viaje" : "viajes"}
                </span>
              </p>
              <div className="flex items-center justify-between mt-2 pt-2 border-t border-border/50">
                <span className="text-xs text-muted-foreground">Ingreso prom. / pasajero</span>
                <span className="text-xs font-mono font-semibold tabular-nums text-foreground">
                  {formatReportCurrency(
                    analytics.totalPax > 0
                      ? analytics.totalReservationIncome[currency] / analytics.totalPax
                      : 0,
                    currency
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Split Comparison Strip: Viajes Actuales vs Viajes Finalizados (shown when includePastTours is active) */}
        {includePastTours && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {(
              [
                {
                  key: "active" as const,
                  title: "Viajes Actuales",
                  subtitle: "Próximas salidas y viajes en curso",
                  summary: analytics.activeTripsSummary,
                },
                {
                  key: "finished" as const,
                  title: "Viajes Finalizados",
                  subtitle: "Salidas ya realizadas en el período",
                  summary: analytics.finishedTripsSummary,
                },
              ] as const
            ).map((group) => {
              const groupMargin =
                currency === "USD"
                  ? group.summary.marginPercentUSD
                  : group.summary.marginPercentARS;
              const groupNet = group.summary.netProfit[currency];
              const isSelectedTab = tripProfitabilityTab === group.key;

              return (
                <div
                  key={group.key}
                  className={cn(
                    "rounded-2xl border bg-card p-4 space-y-3 transition-colors",
                    isSelectedTab ? "border-primary/45" : "border-border/80"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-foreground">{group.title}</h3>
                      <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
                        {group.summary.count}{" "}
                        {group.summary.count === 1 ? "viaje" : "viajes"} ·{" "}
                        {group.summary.reservationCount}{" "}
                        {group.summary.reservationCount === 1 ? "reserva" : "reservas"} ·{" "}
                        {group.summary.paxCount} pax
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTripProfitabilityTab(group.key);
                        setOpenSections((prev) => ({ ...prev, trips: true }));
                        document
                          .getElementById("report-section-trips")
                          ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                      }}
                      className="text-xs font-semibold text-primary hover:underline whitespace-nowrap shrink-0"
                    >
                      Ver detalle
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-border/60">
                    <div>
                      <p className="text-[11px] text-muted-foreground">Ingresos</p>
                      <p className="text-sm font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5 truncate">
                        {formatReportCurrency(group.summary.income[currency], currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Gastos</p>
                      <p className="text-sm font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400 mt-0.5 truncate">
                        {formatReportCurrency(group.summary.expenses[currency], currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">
                        Ganancia ({groupMargin.toFixed(0)}%)
                      </p>
                      <p
                        className={cn(
                          "text-sm font-mono font-bold tabular-nums mt-0.5 truncate",
                          groupNet >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        )}
                      >
                        {formatReportCurrency(groupNet, currency)}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* SECTION 1: Monthly Financial Evolution */}
        <CollapsibleReportSection
          id="trend"
          title="Evolución Financiera Mensual"
          summary={
            monthlyChartData.length > 0
              ? `${monthlyChartData.length} ${
                  monthlyChartData.length === 1 ? "mes registrado" : "meses registrados"
                } · Ingresos ${formatReportCurrency(
                  analytics.totalIncome[currency],
                  currency
                )} vs Gastos ${formatReportCurrency(analytics.totalExpenses[currency], currency)}`
              : "Sin movimientos registrados en el período"
          }
          icon={BarChart3}
          isOpen={openSections.trend}
          onToggle={() => toggleSection("trend")}
          rightControls={
            <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5">
              <button
                type="button"
                onClick={() => setTrendChartType("bar")}
                className={cn(
                  "px-2.5 py-1 text-xs font-medium rounded-md transition-colors",
                  trendChartType === "bar"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Barras
              </button>
              <button
                type="button"
                onClick={() => setTrendChartType("area")}
                className={cn(
                  "px-2.5 py-1 text-xs font-medium rounded-md transition-colors",
                  trendChartType === "area"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Curvas
              </button>
            </div>
          }
        >
          {monthlyChartData.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-10">
              No hay datos mensuales en el rango seleccionado.
            </p>
          ) : (
            <div className="h-[310px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                {trendChartType === "bar" ? (
                  <ComposedChart
                    data={monthlyChartData}
                    margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.6} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v) => formatCompactAxisCurrency(Number(v), currency)}
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                      axisLine={false}
                      tickLine={false}
                      width={68}
                    />
                    <Tooltip content={<ChartTooltipContent currency={currency} />} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="Ingresos" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={36} />
                    <Bar dataKey="Gastos" fill="#e11d48" radius={[6, 6, 0, 0]} maxBarSize={36} />
                    <Line
                      type="monotone"
                      dataKey="Ganancia"
                      stroke="#9333ea"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: "#9333ea" }}
                      activeDot={{ r: 6 }}
                    />
                  </ComposedChart>
                ) : (
                  <AreaChart
                    data={monthlyChartData}
                    margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
                  >
                    <defs>
                      <linearGradient id="gradIncome" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="gradExpense" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#e11d48" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#e11d48" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.6} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v) => formatCompactAxisCurrency(Number(v), currency)}
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                      axisLine={false}
                      tickLine={false}
                      width={68}
                    />
                    <Tooltip content={<ChartTooltipContent currency={currency} />} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Area
                      type="monotone"
                      dataKey="Ingresos"
                      stroke="#10b981"
                      strokeWidth={2.5}
                      fill="url(#gradIncome)"
                    />
                    <Area
                      type="monotone"
                      dataKey="Gastos"
                      stroke="#e11d48"
                      strokeWidth={2.5}
                      fill="url(#gradExpense)"
                    />
                    <Line
                      type="monotone"
                      dataKey="Ganancia"
                      stroke="#9333ea"
                      strokeWidth={2.5}
                      dot={{ r: 3.5 }}
                    />
                  </AreaChart>
                )}
              </ResponsiveContainer>
            </div>
          )}
        </CollapsibleReportSection>

        {/* SECTION 2: Income & Expense Composition (Donuts + Tables) */}
        <CollapsibleReportSection
          id="composition"
          title="Composición de Ingresos y Egresos"
          summary={`Distribución por medio de pago y estructura de costos en ${currency}`}
          icon={PieChartIcon}
          isOpen={openSections.composition}
          onToggle={() => toggleSection("composition")}
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Income Donut */}
            <div className="rounded-xl border border-border/70 bg-muted/15 p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-foreground">Origen de Ingresos</h4>
                <span className="text-xs font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatReportCurrency(totalIncomeForPie, currency)}
                </span>
              </div>

              {incomeSlices.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-10">
                  Sin ingresos en {currency} para este período.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                  <div className="sm:col-span-5 h-[190px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={incomeSlices}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={48}
                          outerRadius={76}
                          paddingAngle={2}
                        >
                          {incomeSlices.map((s) => (
                            <Cell key={s.id} fill={s.color} />
                          ))}
                        </Pie>
                        <Tooltip content={<ChartTooltipContent currency={currency} />} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="sm:col-span-7 space-y-2">
                    {incomeSlices.map((s) => {
                      const pct = totalIncomeForPie > 0 ? (s.value / totalIncomeForPie) * 100 : 0;
                      return (
                        <div key={s.id} className="space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="flex items-center gap-2 text-foreground font-medium truncate">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: s.color }}
                              />
                              {s.name}
                            </span>
                            <span className="font-mono tabular-nums text-foreground font-semibold shrink-0">
                              {formatReportCurrency(s.value, currency)}{" "}
                              <span className="text-muted-foreground font-normal">
                                ({pct.toFixed(0)}%)
                              </span>
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${Math.min(100, pct)}%`, backgroundColor: s.color }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Expense Donut */}
            <div className="rounded-xl border border-border/70 bg-muted/15 p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-foreground">Estructura de Egresos</h4>
                <span className="text-xs font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                  {formatReportCurrency(totalExpenseForPie, currency)}
                </span>
              </div>

              {expenseSlices.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-10">
                  Sin gastos registrados en {currency} para este período.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                  <div className="sm:col-span-5 h-[190px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={expenseSlices}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={48}
                          outerRadius={76}
                          paddingAngle={2}
                        >
                          {expenseSlices.map((s) => (
                            <Cell key={s.id} fill={s.color} />
                          ))}
                        </Pie>
                        <Tooltip content={<ChartTooltipContent currency={currency} />} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="sm:col-span-7 space-y-2">
                    {expenseSlices.map((s) => {
                      const pct =
                        totalExpenseForPie > 0 ? (s.value / totalExpenseForPie) * 100 : 0;
                      return (
                        <div key={s.id} className="space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="flex items-center gap-2 text-foreground font-medium truncate">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: s.color }}
                              />
                              {s.name}
                            </span>
                            <span className="font-mono tabular-nums text-foreground font-semibold shrink-0">
                              {formatReportCurrency(s.value, currency)}{" "}
                              <span className="text-muted-foreground font-normal">
                                ({pct.toFixed(0)}%)
                              </span>
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${Math.min(100, pct)}%`, backgroundColor: s.color }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </CollapsibleReportSection>

        {/* SECTION 3: Profitability by Trip */}
        <CollapsibleReportSection
          id="trips"
          title="Rentabilidad por Viaje"
          summary={
            includePastTours
              ? `${analytics.activeTripReports.length} ${
                  analytics.activeTripReports.length === 1 ? "viaje actual" : "viajes actuales"
                } · ${analytics.finishedTripReports.length} ${
                  analytics.finishedTripReports.length === 1
                    ? "viaje finalizado"
                    : "viajes finalizados"
                } · Hacé clic en cualquier viaje para desplegar su balance`
              : `${analytics.activeTripReports.length} ${
                  analytics.activeTripReports.length === 1
                    ? "viaje actual analizado"
                    : "viajes actuales analizados"
                } · Hacé clic en cualquier viaje para desplegar su balance detallado`
          }
          icon={ShoppingCart}
          isOpen={openSections.trips}
          onToggle={() => toggleSection("trips")}
          rightControls={
            includePastTours ? (
              <div
                role="tablist"
                aria-label="División de viajes por estado"
                className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={tripProfitabilityTab === "active"}
                  onClick={() => setTripProfitabilityTab("active")}
                  className={cn(
                    "px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap",
                    tripProfitabilityTab === "active"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Viajes Actuales ({analytics.activeTripReports.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tripProfitabilityTab === "finished"}
                  onClick={() => setTripProfitabilityTab("finished")}
                  className={cn(
                    "px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap",
                    tripProfitabilityTab === "finished"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Viajes Finalizados ({analytics.finishedTripReports.length})
                </button>
              </div>
            ) : undefined
          }
        >
          {includePastTours && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-4 border-b border-border/60 text-xs">
              <span className="font-semibold text-foreground">
                {tripProfitabilityTab === "active"
                  ? `Subtotal · Viajes Actuales (${displayedTripSummary.count})`
                  : `Subtotal · Viajes Finalizados (${displayedTripSummary.count})`}
              </span>
              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                <span className="text-muted-foreground">
                  Ingresos:{" "}
                  <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                    {formatReportCurrency(displayedTripSummary.income[currency], currency)}
                  </strong>
                </span>
                <span className="text-muted-foreground">
                  Gastos:{" "}
                  <strong className="font-mono text-rose-600 dark:text-rose-400">
                    {formatReportCurrency(displayedTripSummary.expenses[currency], currency)}
                  </strong>
                </span>
                <span className="text-muted-foreground">
                  Ganancia:{" "}
                  <strong
                    className={cn(
                      "font-mono",
                      displayedTripSummary.netProfit[currency] >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    )}
                  >
                    {formatReportCurrency(displayedTripSummary.netProfit[currency], currency)}
                  </strong>
                </span>
              </div>
            </div>
          )}

          {displayedTripReports.length === 0 ? (
            <div className="text-center py-10 space-y-2">
              <p className="text-sm text-muted-foreground">
                {includePastTours
                  ? tripProfitabilityTab === "active"
                    ? "No hay viajes actuales dentro del período seleccionado."
                    : "No hay viajes finalizados dentro del período seleccionado."
                  : "No hay viajes actuales dentro del período seleccionado."}
              </p>
              {includePastTours &&
                tripProfitabilityTab === "active" &&
                analytics.finishedTripReports.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-lg text-xs"
                    onClick={() => setTripProfitabilityTab("finished")}
                  >
                    Ver Viajes Finalizados ({analytics.finishedTripReports.length})
                  </Button>
                )}
              {includePastTours &&
                tripProfitabilityTab === "finished" &&
                analytics.activeTripReports.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-lg text-xs"
                    onClick={() => setTripProfitabilityTab("active")}
                  >
                    Ver Viajes Actuales ({analytics.activeTripReports.length})
                  </Button>
                )}
            </div>
          ) : (
            <div className="space-y-5">
              {/* Comparative Horizontal / Vertical Bar Chart */}
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={tripBarData}
                    margin={{ top: 8, right: 12, left: 4, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.6} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v) => formatCompactAxisCurrency(Number(v), currency)}
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                      axisLine={false}
                      tickLine={false}
                      width={68}
                    />
                    <Tooltip content={<ChartTooltipContent currency={currency} />} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="Ingresos" fill="#10b981" radius={[5, 5, 0, 0]} maxBarSize={28} />
                    <Bar dataKey="Gastos" fill="#e11d48" radius={[5, 5, 0, 0]} maxBarSize={28} />
                    <Bar dataKey="Ganancia" fill="#db2777" radius={[5, 5, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Per-Trip Expandable Rows */}
              <div className="space-y-2">
                {displayedTripReports.map((tr) => {
                  const isTripOpen = Boolean(expandedTripIds[tr.tour.id]);
                  const tripMargin =
                    currency === "USD" ? tr.marginPercentUSD : tr.marginPercentARS;
                  const netVal = tr.netProfit[currency];

                  return (
                    <div
                      key={tr.tour.id}
                      className="rounded-xl border border-border/75 bg-card overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTripIds((prev) => ({
                            ...prev,
                            [tr.tour.id]: !prev[tr.tour.id],
                          }))
                        }
                        aria-expanded={isTripOpen}
                        className="w-full flex flex-col md:flex-row md:items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted/35 transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground truncate">
                            {tr.tour.destination}
                          </p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {tr.tourDate ? tr.tourDate.toLocaleDateString("es-AR") : "Sin fecha"} ·{" "}
                            {tr.reservationCount}{" "}
                            {tr.reservationCount === 1 ? "reserva" : "reservas"} · {tr.paxCount}{" "}
                            {tr.paxCount === 1 ? "pasajero" : "pasajeros"}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-4 md:gap-6 shrink-0">
                          <div className="text-left md:text-right">
                            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                              Ingresos
                            </p>
                            <p className="text-xs font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                              {formatReportCurrency(tr.income[currency], currency)}
                            </p>
                          </div>
                          <div className="text-left md:text-right">
                            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                              Gastos
                            </p>
                            <p className="text-xs font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                              {formatReportCurrency(tr.totalExpenses[currency], currency)}
                            </p>
                          </div>
                          <div className="text-left md:text-right">
                            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                              Ganancia ({tripMargin.toFixed(0)}%)
                            </p>
                            <p
                              className={cn(
                                "text-sm font-mono font-bold tabular-nums",
                                netVal >= 0
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              )}
                            >
                              {formatReportCurrency(netVal, currency)}
                            </p>
                          </div>
                          {isTripOpen ? (
                            <ChevronUp className="w-4 h-4 text-muted-foreground" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-muted-foreground" />
                          )}
                        </div>
                      </button>

                      {isTripOpen && (
                        <div className="border-t border-border/60 bg-muted/20 px-4 py-3.5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                          <div className="space-y-1.5">
                            <p className="font-semibold text-emerald-700 dark:text-emerald-400 pb-1 border-b border-border/50">
                              Detalle de Ingresos
                            </p>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">Transferencia</span>
                              <span className="font-mono tabular-nums font-medium">
                                {formatReportCurrency(
                                  tr.incomeByMethod.Transferencia[currency],
                                  currency
                                )}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">Tarjeta</span>
                              <span className="font-mono tabular-nums font-medium">
                                {formatReportCurrency(tr.incomeByMethod.Tarjeta[currency], currency)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">Efectivo</span>
                              <span className="font-mono tabular-nums font-medium">
                                {formatReportCurrency(
                                  tr.incomeByMethod.Efectivo[currency],
                                  currency
                                )}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">Excursiones</span>
                              <span className="font-mono tabular-nums font-medium">
                                {formatReportCurrency(tr.excursionIncome[currency], currency)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">Comisiones externas</span>
                              <span className="font-mono tabular-nums font-medium">
                                {formatReportCurrency(
                                  tr.externalCommissionIncome[currency],
                                  currency
                                )}
                              </span>
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <p className="font-semibold text-rose-700 dark:text-rose-400 pb-1 border-b border-border/50">
                              Detalle de Costos y Egresos
                            </p>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">Alojamiento / Hotel</span>
                              <span className="font-mono tabular-nums font-medium">
                                {formatReportCurrency(tr.hotelCost[currency], currency)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">Transporte</span>
                              <span className="font-mono tabular-nums font-medium">
                                {formatReportCurrency(tr.transportCost[currency], currency)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">Costos extras del viaje</span>
                              <span className="font-mono tabular-nums font-medium">
                                {formatReportCurrency(tr.extrasCost[currency], currency)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">Comisiones a vendedores</span>
                              <span className="font-mono tabular-nums font-medium">
                                {formatReportCurrency(tr.commissionsPaid[currency], currency)}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </CollapsibleReportSection>

        {/* SECTION 4: Seller Leaderboard & Manual Movements (Collapsed by default) */}
        <CollapsibleReportSection
          id="sellers"
          title="Rendimiento por Vendedor y Movimientos Manuales"
          summary={`${analytics.sellerPerformance.length} ${
            analytics.sellerPerformance.length === 1 ? "vendedor activo" : "vendedores activos"
          } · Comisiones totales ${formatReportCurrency(
            analytics.totalCommissionsPaid[currency],
            currency
          )} · ${analytics.filteredCustomExpenses.length} gastos manuales`}
          icon={Award}
          isOpen={openSections.sellers}
          onToggle={() => toggleSection("sellers")}
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Seller Ranking */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Users className="w-4 h-4 text-primary" /> Ranking de Ventas
                </h4>
                <span className="text-xs text-muted-foreground">Cobrado en {currency}</span>
              </div>

              {analytics.sellerPerformance.length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  No hay ventas registradas en este período.
                </p>
              ) : (
                <div className="space-y-3">
                  {analytics.sellerPerformance.map((seller, idx) => {
                    const salesVal = seller.salesTotal[currency];
                    const commVal = seller.commissionTotal[currency];
                    const barPct = maxSellerSales > 0 ? (salesVal / maxSellerSales) * 100 : 0;

                    return (
                      <div
                        key={seller.sellerId}
                        className="rounded-xl border border-border/70 bg-muted/15 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-6 h-6 rounded-lg bg-primary/12 text-primary text-xs font-bold font-mono flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-foreground truncate">
                                {seller.sellerName}
                              </p>
                              <p className="text-xs text-muted-foreground tabular-nums">
                                {seller.reservationsCount}{" "}
                                {seller.reservationsCount === 1 ? "reserva" : "reservas"} ·{" "}
                                {seller.paxCount}{" "}
                                {seller.paxCount === 1 ? "pasajero" : "pasajeros"}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-sm font-mono font-bold tabular-nums text-foreground">
                              {formatReportCurrency(salesVal, currency)}
                            </p>
                            <p className="text-[11px] font-mono tabular-nums text-muted-foreground">
                              Comisión: {formatReportCurrency(commVal, currency)}
                            </p>
                          </div>
                        </div>
                        <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${Math.max(4, Math.min(100, barPct))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Manual Movements Summary */}
            <div className="lg:col-span-5 space-y-3">
              <h4 className="text-sm font-semibold text-foreground">Movimientos Extras</h4>
              <div className="space-y-2.5">
                <div className="rounded-xl border border-border/70 bg-muted/15 p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-foreground">Gastos Manuales</p>
                    <p className="text-xs text-muted-foreground">
                      {analytics.filteredCustomExpenses.length} registros en el período
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-mono font-bold tabular-nums text-rose-600 dark:text-rose-400">
                      {formatReportCurrency(analytics.totalCustomExpenses[currency], currency)}
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsExpenseModalOpen(true)}
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      Ver / Agregar
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-border/70 bg-muted/15 p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-foreground">Ingresos por Excursiones</p>
                    <p className="text-xs text-muted-foreground">
                      {analytics.filteredExcursionIncomes.length} registros en el período
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatReportCurrency(analytics.totalExcursionIncome[currency], currency)}
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsProfitModalOpen(true)}
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      Ver / Agregar
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-border/70 bg-muted/15 p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-foreground">Comisiones Externas</p>
                    <p className="text-xs text-muted-foreground">
                      {analytics.filteredExternalCommissions.length} registros en el período
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatReportCurrency(analytics.totalExternalCommissions[currency], currency)}
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsProfitModalOpen(true)}
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      Ver / Agregar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </CollapsibleReportSection>
      </div>
    </>
  );
}

"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowUpRight,
  Bus,
  ClipboardPaste,
  Clock,
  DollarSign,
  Download,
  History,
  Plane,
  Plus,
  RefreshCw,
  Search,
  Trophy,
  Upload,
  User,
  Users,
  Wallet,
  X,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/components/auth/auth-provider";
import { cn } from "@/lib/utils";
import {
  getAllFromCollection_client,
  getDocumentById,
} from "@/lib/firestore-services";
import {
  getLiveTrafficSummary,
  type LiveTrafficSummary,
} from "@/lib/analytics-service";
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
  Reservation,
  Seller,
  Tour,
} from "@/lib/types";
import {
  computeDashboardMetrics,
  formatDashboardCurrency,
  searchDashboardEntities,
  type DashboardCurrency,
  type DashboardPeriod,
  type DashboardRaffleSummary,
} from "@/lib/admin-dashboard-utils";
import { DashboardDeparturesRadar } from "@/components/admin/dashboard/dashboard-departures-radar";
import {
  DashboardAlertsStrip,
  DashboardModulePulse,
  DashboardTeamAndActivity,
} from "@/components/admin/dashboard/dashboard-operations-panels";

const DashboardCharts = dynamic(
  () =>
    import("@/components/admin/dashboard/dashboard-charts").then(
      (m) => m.DashboardCharts
    ),
  {
    ssr: false,
    loading: () => (
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Skeleton className="xl:col-span-8 h-[410px] rounded-xl" />
        <Skeleton className="xl:col-span-4 h-[410px] rounded-xl" />
      </div>
    ),
  }
);

const TemplateImporter = dynamic(
  () =>
    import("@/components/admin/template-importer").then(
      (m) => m.TemplateImporter
    ),
  { ssr: false }
);
const ReservationFromTextImporter = dynamic(
  () =>
    import("@/components/admin/reservation-from-text-importer").then(
      (m) => m.ReservationFromTextImporter
    ),
  { ssr: false }
);
const DataExporter = dynamic(
  () => import("./data-exporter").then((m) => m.DataExporter),
  { ssr: false }
);
const HistoryDashboard = dynamic(
  () =>
    import("@/components/admin/history-dashboard").then(
      (m) => m.HistoryDashboard
    ),
  { ssr: false }
);

interface RawDashboardData {
  tours: Tour[];
  reservations: Reservation[];
  passengers: Passenger[];
  sellers: Seller[];
  employees: Employee[];
  invoices: Array<ArcaInvoice & { id: string }>;
  arcaSettings: ArcaSettings | null;
  raffles: DashboardRaffleSummary[];
  locationVotes: Array<LocationVote & { id: string }>;
  flyers: Flyer[];
  commissionSettings: CommissionSettings | null;
  layoutsConfig: Record<LayoutCategory, Record<string, CustomLayoutConfig>> | null;
}

const EMPTY_DATA: RawDashboardData = {
  tours: [],
  reservations: [],
  passengers: [],
  sellers: [],
  employees: [],
  invoices: [],
  arcaSettings: null,
  raffles: [],
  locationVotes: [],
  flyers: [],
  commissionSettings: null,
  layoutsConfig: null,
};

const PERIOD_OPTIONS: Array<{ id: DashboardPeriod; label: string }> = [
  { id: "7d", label: "7D" },
  { id: "30d", label: "30D" },
  { id: "90d", label: "90D" },
  { id: "year", label: "Año" },
  { id: "all", label: "Todo" },
];

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Buenos días";
  if (hour < 20) return "Buenas tardes";
  return "Buenas noches";
}

function DeltaIndicator({ value }: { value: number | null }) {
  if (value === null) return null;
  const positive = value >= 0;
  const Icon = positive ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums",
        positive
          ? "text-emerald-600 dark:text-emerald-400"
          : "text-rose-600 dark:text-rose-400"
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {positive ? "+" : ""}
      {value}%
    </span>
  );
}

export default function DashboardPage() {
  const { user, firebaseUser } = useAuth();

  // Modal states (preserving all 4 existing workflow tools)
  const [isImporterOpen, setIsImporterOpen] = useState(false);
  const [isTextImporterOpen, setIsTextImporterOpen] = useState(false);
  const [isExporterOpen, setIsExporterOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  // Dashboard filters & search
  const [period, setPeriod] = useState<DashboardPeriod>("30d");
  const [currency, setCurrency] = useState<DashboardCurrency>("ARS");
  const [globalSearch, setGlobalSearch] = useState("");
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Real Firestore data + live analytics state
  const [rawData, setRawData] = useState<RawDashboardData>(EMPTY_DATA);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [trafficSummary, setTrafficSummary] = useState<LiveTrafficSummary>({
    activeUsersCount: 0,
    viewsTodayCount: 0,
  });

  const loadDashboardData = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }

    const opts = forceRefresh ? { forceRefresh: true } : undefined;

    try {
      const [
        tours,
        reservations,
        passengers,
        sellers,
        employees,
        invoices,
        arcaSettings,
        raffles,
        locationVotes,
        flyers,
        commissionSettings,
        layoutsConfig,
      ] = await Promise.all([
        getAllFromCollection_client<Tour>("tours", opts).catch(() => []),
        getAllFromCollection_client<Reservation>("reservations", opts).catch(() => []),
        getAllFromCollection_client<Passenger>("passengers", opts).catch(() => []),
        getAllFromCollection_client<Seller>("sellers", opts).catch(() => []),
        getAllFromCollection_client<Employee>("employees", opts).catch(() => []),
        getAllFromCollection_client<ArcaInvoice & { id: string }>("invoices", opts).catch(() => []),
        getDocumentById<ArcaSettings>("settings", "arca", opts).catch(() => null),
        getAllFromCollection_client<DashboardRaffleSummary>("raffles", opts).catch(() => []),
        getAllFromCollection_client<LocationVote & { id: string }>("location_votes", opts).catch(
          () => []
        ),
        getAllFromCollection_client<Flyer>("flyers", opts).catch(() => []),
        getDocumentById<CommissionSettings>("settings", "commissions", opts).catch(() => null),
        getDocumentById<Record<LayoutCategory, Record<string, CustomLayoutConfig>>>(
          "settings",
          "layouts",
          opts
        ).catch(() => null),
      ]);

      setRawData({
        tours,
        reservations,
        passengers,
        sellers,
        employees,
        invoices,
        arcaSettings,
        raffles,
        locationVotes,
        flyers,
        commissionSettings,
        layoutsConfig,
      });
      setLastUpdatedAt(new Date());
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboardData(false);
  }, [loadDashboardData]);

  // Ultra-low-cost aggregate traffic summary (2 aggregate reads instead of permanent onSnapshot listeners)
  useEffect(() => {
    if (!firebaseUser) return;
    let cancelled = false;
    getLiveTrafficSummary()
      .then((summary) => {
        if (!cancelled) setTrafficSummary(summary);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [firebaseUser]);

  // Close search dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setIsSearchFocused(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const snapshot = useMemo(
    () =>
      computeDashboardMetrics({
        ...rawData,
        period,
        currency,
      }),
    [rawData, period, currency]
  );

  const searchResults = useMemo(
    () =>
      searchDashboardEntities(globalSearch, {
        tours: rawData.tours,
        reservations: rawData.reservations,
        passengers: rawData.passengers,
      }),
    [globalSearch, rawData.tours, rawData.reservations, rawData.passengers]
  );

  const handleDataChanged = () => {
    void loadDashboardData(true);
  };

  const adminFirstName = useMemo(() => {
    const rawName = (user as { name?: string; fullName?: string } | null)?.name ||
      (user as { name?: string; fullName?: string } | null)?.fullName ||
      "Administrador";
    return rawName.trim().split(/\s+/)[0] || "Administrador";
  }, [user]);

  const formattedToday = useMemo(
    () =>
      new Date().toLocaleDateString("es-AR", {
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    []
  );

  const { kpis } = snapshot;

  return (
    <>
      <TemplateImporter
        isOpen={isImporterOpen}
        onOpenChange={(open) => {
          setIsImporterOpen(open);
          if (!open) handleDataChanged();
        }}
      />
      <ReservationFromTextImporter
        isOpen={isTextImporterOpen}
        onOpenChange={setIsTextImporterOpen}
        onReservationCreated={handleDataChanged}
      />
      <DataExporter isOpen={isExporterOpen} onOpenChange={setIsExporterOpen} />
      <HistoryDashboard isOpen={isHistoryOpen} onOpenChange={setIsHistoryOpen} />

      <div className="space-y-6 pb-8">
        {/* ------------------------------------------------------------------ */}
        {/* 1. Executive Command Header                                        */}
        {/* ------------------------------------------------------------------ */}
        <header className="flex flex-col gap-4 border-b border-border pb-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-xs font-medium capitalize text-muted-foreground">
                {formattedToday}
                {lastUpdatedAt && (
                  <span className="ml-2 font-normal">
                    · Actualizado{" "}
                    {lastUpdatedAt.toLocaleTimeString("es-AR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                )}
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground mt-0.5">
                {getGreeting()}, {adminFirstName}
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                Centro de control ejecutivo de YO TE LLEVO · finanzas, ocupación de flota y operación en tiempo real
              </p>
            </div>

            {/* Global Controls: Period + Currency + Refresh */}
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs"
                role="group"
                aria-label="Período de análisis"
              >
                {PERIOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPeriod(opt.id)}
                    className={cn(
                      "rounded-md px-2.5 py-1.5 font-medium transition-colors",
                      period === opt.id
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div
                className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs"
                role="group"
                aria-label="Moneda"
              >
                {(["ARS", "USD"] as const).map((curr) => (
                  <button
                    key={curr}
                    type="button"
                    onClick={() => setCurrency(curr)}
                    className={cn(
                      "rounded-md px-2.5 py-1.5 font-semibold transition-colors",
                      currency === curr
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {curr}
                  </button>
                ))}
              </div>

              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => loadDashboardData(true)}
                disabled={isRefreshing || isLoading}
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")}
                />
                Actualizar
              </Button>
            </div>
          </div>

          {/* Search & Quick Actions Strip */}
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            {/* Instant Cross-Entity Search */}
            <div ref={searchContainerRef} className="relative w-full xl:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                onFocus={() => setIsSearchFocused(true)}
                placeholder="Buscar viaje, pasajero, DNI o reserva..."
                className="h-9 pl-9 pr-8 text-xs sm:text-sm bg-card"
              />
              {globalSearch && (
                <button
                  type="button"
                  onClick={() => setGlobalSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Limpiar búsqueda"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}

              {isSearchFocused && globalSearch.trim().length >= 2 && (
                <div className="absolute left-0 right-0 top-full z-40 mt-1.5 rounded-xl border border-border bg-popover shadow-lg overflow-hidden">
                  {searchResults.length === 0 ? (
                    <div className="px-4 py-5 text-center text-xs text-muted-foreground">
                      No se encontraron viajes, reservas ni pasajeros para “{globalSearch}”.
                    </div>
                  ) : (
                    <div className="divide-y divide-border/70 max-h-80 overflow-y-auto">
                      {searchResults.map((item) => {
                        const Icon =
                          item.kind === "trip"
                            ? Plane
                            : item.kind === "reservation"
                              ? ClipboardPaste
                              : User;
                        const kindLabel =
                          item.kind === "trip"
                            ? "Viaje"
                            : item.kind === "reservation"
                              ? "Reserva"
                              : "Pasajero";
                        return (
                          <Link
                            key={item.id}
                            href={item.href}
                            onClick={() => setIsSearchFocused(false)}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-muted/50 transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Icon className="h-4 w-4 text-primary shrink-0" />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-foreground truncate">
                                  {item.title}
                                </p>
                                <p className="text-[11px] text-muted-foreground truncate">
                                  {kindLabel} · {item.subtitle}
                                </p>
                              </div>
                            </div>
                            <span className="text-[11px] font-medium text-muted-foreground tabular-nums shrink-0">
                              {item.meta}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Quick Workflow Actions (preserving all 4 existing modals + top shortcuts) */}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                className="h-9 text-xs gap-1.5"
                onClick={() => setIsTextImporterOpen(true)}
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                Reserva desde Texto
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-9 text-xs gap-1.5"
                onClick={() => setIsImporterOpen(true)}
              >
                <Upload className="h-3.5 w-3.5" />
                Importar Plantilla
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-9 text-xs gap-1.5"
                onClick={() => setIsExporterOpen(true)}
              >
                <Download className="h-3.5 w-3.5" />
                Exportar Datos
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-9 text-xs gap-1.5"
                onClick={() => setIsHistoryOpen(true)}
              >
                <History className="h-3.5 w-3.5" />
                Historial
              </Button>
              <Link
                href="/admin/dashboard/trips"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 h-9 text-xs font-medium text-foreground hover:bg-muted/60 transition-colors"
              >
                <Plus className="h-3.5 w-3.5 text-primary" />
                Viajes
              </Link>
              <Link
                href="/admin/dashboard/raffles"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 h-9 text-xs font-medium text-foreground hover:bg-muted/60 transition-colors"
              >
                <Trophy className="h-3.5 w-3.5 text-amber-500" />
                Tómbola
              </Link>
            </div>
          </div>
        </header>

        {/* ------------------------------------------------------------------ */}
        {/* 2. Primary Executive KPI Row (5 High-Signal Metric Cards)          */}
        {/* ------------------------------------------------------------------ */}
        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-[132px] rounded-xl" />
            ))}
          </div>
        ) : (
          <section
            aria-label="Indicadores clave de gestión"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
          >
            {/* KPI 1: Ventas Comprometidas */}
            <div className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  Ventas ({currency})
                </span>
                <DollarSign className="h-4 w-4 text-primary" />
              </div>
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                    {formatDashboardCurrency(kpis.committedRevenue, currency)}
                  </p>
                  <DeltaIndicator value={kpis.revenueDeltaPct} />
                </div>
                <p className="text-[11px] text-muted-foreground mt-1 tabular-nums">
                  {kpis.totalReservations} reservas · {kpis.totalPax} pax
                  {kpis.secondaryCommittedRevenue > 0 && (
                    <span className="block text-foreground/80 mt-0.5">
                      +{" "}
                      {formatDashboardCurrency(
                        kpis.secondaryCommittedRevenue,
                        kpis.secondaryCurrency
                      )}
                    </span>
                  )}
                </p>
              </div>
            </div>

            {/* KPI 2: Cobrado Efectivo */}
            <div className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  Cobrado Efectivo
                </span>
                <Wallet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                  {formatDashboardCurrency(kpis.collectedRevenue, currency)}
                </p>
                <div className="mt-2 space-y-1">
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="text-muted-foreground">Tasa de cobro</span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {kpis.collectionRatePct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${Math.min(100, kpis.collectionRatePct)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* KPI 3: Saldo Pendiente */}
            <Link
              href="/admin/dashboard/reservations"
              className="group rounded-xl border border-border bg-card p-4 hover:border-amber-500/45 transition-colors flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  Saldo por Cobrar
                </span>
                <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                  {formatDashboardCurrency(kpis.pendingReceivables, currency)}
                </p>
                <p className="text-[11px] text-muted-foreground mt-1 tabular-nums flex items-center justify-between">
                  <span>
                    {kpis.pendingReservationsCount}{" "}
                    {kpis.pendingReservationsCount === 1
                      ? "reserva con saldo"
                      : "reservas con saldo"}
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors" />
                </p>
              </div>
            </Link>

            {/* KPI 4: Ocupación Flota Próxima */}
            <Link
              href="/admin/dashboard/trips"
              className="group rounded-xl border border-border bg-card p-4 hover:border-primary/40 transition-colors flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  Ocupación Próxima
                </span>
                <Bus className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                    {kpis.avgUpcomingOccupancyPct}%
                  </p>
                  <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                    {kpis.upcomingTripsCount} salidas
                  </span>
                </div>
                <div className="mt-2 space-y-1">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-blue-500 transition-all"
                      style={{ width: `${Math.min(100, kpis.avgUpcomingOccupancyPct)}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground tabular-nums">
                    {kpis.totalUpcomingOccupiedSeats} / {kpis.totalUpcomingCapacity} butacas ocupadas
                  </p>
                </div>
              </div>
            </Link>

            {/* KPI 5: Margen Estimado / Base Pasajeros */}
            <Link
              href={
                kpis.estimatedCosts > 0
                  ? "/admin/dashboard/reports"
                  : "/admin/dashboard/passengers"
              }
              className="group rounded-xl border border-border bg-card p-4 hover:border-primary/40 transition-colors flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  {kpis.estimatedCosts > 0 ? "Resultado Estimado" : "Base de Pasajeros"}
                </span>
                {kpis.estimatedCosts > 0 ? (
                  <TrendingUp className="h-4 w-4 text-primary" />
                ) : (
                  <Users className="h-4 w-4 text-primary" />
                )}
              </div>
              <div>
                {kpis.estimatedCosts > 0 ? (
                  <>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                        {formatDashboardCurrency(kpis.estimatedNetProfit, currency)}
                      </p>
                      <span
                        className={cn(
                          "text-[11px] font-semibold tabular-nums",
                          kpis.estimatedMarginPct >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        )}
                      >
                        {kpis.estimatedMarginPct}%
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1 tabular-nums">
                      Costos base: {formatDashboardCurrency(kpis.estimatedCosts, currency)}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                        {kpis.totalRegisteredPassengers.toLocaleString("es-AR")}
                      </p>
                      <DeltaIndicator value={kpis.reservationsDeltaPct} />
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1 tabular-nums">
                      {kpis.confirmedReservations} conf. ·{" "}
                      {kpis.pendingConfirmationReservations} pend.
                    </p>
                  </>
                )}
              </div>
            </Link>
          </section>
        )}

        {/* ------------------------------------------------------------------ */}
        {/* 3. Smart Operational Alerts Strip                                  */}
        {/* ------------------------------------------------------------------ */}
        {!isLoading && <DashboardAlertsStrip alerts={snapshot.operationalAlerts} />}

        {/* ------------------------------------------------------------------ */}
        {/* 4. Financial Evolution & Breakdown Charts                          */}
        {/* ------------------------------------------------------------------ */}
        {isLoading ? (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <Skeleton className="xl:col-span-8 h-[410px] rounded-xl" />
            <Skeleton className="xl:col-span-4 h-[410px] rounded-xl" />
          </div>
        ) : (
          <DashboardCharts
            monthlySeries={snapshot.monthlySeries}
            categoryPerformance={snapshot.categoryPerformance}
            paymentMethodBreakdown={snapshot.paymentMethodBreakdown}
            paymentStatusBreakdown={snapshot.paymentStatusBreakdown}
            currency={currency}
          />
        )}

        {/* ------------------------------------------------------------------ */}
        {/* 5. Upcoming Departures & Fleet Occupancy Radar                     */}
        {/* ------------------------------------------------------------------ */}
        {isLoading ? (
          <Skeleton className="h-[340px] rounded-xl" />
        ) : (
          <DashboardDeparturesRadar departures={snapshot.upcomingDepartures} />
        )}

        {/* ------------------------------------------------------------------ */}
        {/* 6. Sales Team Leaderboard & Recent Reservations                    */}
        {/* ------------------------------------------------------------------ */}
        {isLoading ? (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <Skeleton className="xl:col-span-5 h-[320px] rounded-xl" />
            <Skeleton className="xl:col-span-7 h-[320px] rounded-xl" />
          </div>
        ) : (
          <DashboardTeamAndActivity
            sellers={snapshot.sellerLeaderboard}
            recentReservations={snapshot.recentReservations}
            currency={currency}
          />
        )}

        {/* ------------------------------------------------------------------ */}
        {/* 7. Agency Modules Pulse Strip                                      */}
        {/* ------------------------------------------------------------------ */}
        {!isLoading && (
          <DashboardModulePulse
            pulse={snapshot.modulePulse}
            activeOnlineUsers={trafficSummary.activeUsersCount}
            todayPageViews={trafficSummary.viewsTodayCount}
          />
        )}
      </div>
    </>
  );
}

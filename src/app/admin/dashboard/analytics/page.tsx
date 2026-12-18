"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Download,
  Eye,
  Layers,
  MousePointerClick,
  RefreshCw,
  Target,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/components/auth/auth-provider";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  cleanupOldPresence,
  getPageViewsInRange,
  subscribeToActiveUsers,
  subscribeToRecentPageViews,
  type PageViewData,
  type PresenceData,
} from "@/lib/analytics-service";
import { getAllFromCollection_client } from "@/lib/firestore-services";
import type { Reservation, Tour } from "@/lib/types";
import {
  computeAnalyticsReport,
  getRangeDays,
  type AnalyticsRange,
} from "@/lib/analytics-utils";
import { AnalyticsLivePanel } from "@/components/admin/analytics/analytics-live-panel";
import {
  downloadPrettyCsv,
  downloadPrettyExcel,
  type ExportSheetConfig,
} from "@/lib/pretty-export";

const AnalyticsCharts = dynamic(
  () =>
    import("@/components/admin/analytics/analytics-charts").then(
      (m) => m.AnalyticsCharts
    ),
  {
    ssr: false,
    loading: () => (
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Skeleton className="xl:col-span-8 h-[400px] rounded-xl" />
        <Skeleton className="xl:col-span-4 h-[400px] rounded-xl" />
      </div>
    ),
  }
);

const AnalyticsBreakdowns = dynamic(
  () =>
    import("@/components/admin/analytics/analytics-breakdowns").then(
      (m) => m.AnalyticsBreakdowns
    ),
  {
    ssr: false,
    loading: () => (
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Skeleton className="xl:col-span-7 h-[360px] rounded-xl" />
        <Skeleton className="xl:col-span-5 h-[360px] rounded-xl" />
      </div>
    ),
  }
);

const RANGE_OPTIONS: Array<{ id: AnalyticsRange; label: string }> = [
  { id: "24h", label: "24H" },
  { id: "7d", label: "7D" },
  { id: "30d", label: "30D" },
  { id: "90d", label: "90D" },
];

function DeltaBadge({
  value,
  invertGood = false,
}: {
  value: number | null;
  invertGood?: boolean;
}) {
  if (value === null) return null;
  const isUp = value >= 0;
  const isGood = invertGood ? !isUp : isUp;
  const Icon = isUp ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums",
        isGood
          ? "text-emerald-600 dark:text-emerald-400"
          : "text-rose-600 dark:text-rose-400"
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {isUp ? "+" : ""}
      {value}%
    </span>
  );
}

export default function AnalyticsPage() {
  const { firebaseUser, loading: authLoading } = useAuth();
  const { toast } = useToast();

  // Controls
  const [range, setRange] = useState<AnalyticsRange>("7d");
  const [includeAdminTraffic, setIncludeAdminTraffic] = useState(false);

  // Live & Historical Data
  const [activeUsers, setActiveUsers] = useState<PresenceData[]>([]);
  const [recentViews, setRecentViews] = useState<PageViewData[]>([]);
  const [rangeViews, setRangeViews] = useState<PageViewData[]>([]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isCleaningUp, setIsCleaningUp] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date());
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  // Lightweight 20s UI tick so stale presence sessions age out visually without extra Firestore reads
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 20_000);
    return () => clearInterval(id);
  }, []);

  // Real-time listeners (authenticated only)
  useEffect(() => {
    if (authLoading || !firebaseUser) return;

    const unsubPresence = subscribeToActiveUsers((users) => {
      setActiveUsers(users);
      setLastUpdate(new Date());
    });
    const unsubViews = subscribeToRecentPageViews((views) => {
      setRecentViews(views);
      setLastUpdate(new Date());
    }, 30);

    return () => {
      unsubPresence();
      unsubViews();
    };
  }, [authLoading, firebaseUser]);

  // Fetch historical page views (cached 5 min in RAM and tightly bounded for Firestore quota safety)
  const loadAnalyticsDataset = useCallback(
    async (selectedRange: AnalyticsRange, forceRefresh = false) => {
      if (!firebaseUser) return;
      if (forceRefresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      const lookbackDays = Math.min(180, getRangeDays(selectedRange) * 2);
      const maxDocs =
        selectedRange === "24h"
          ? 300
          : selectedRange === "7d"
            ? 600
            : selectedRange === "30d"
              ? 1000
              : 1200;
      const opts = forceRefresh ? { forceRefresh: true } : undefined;

      try {
        const [viewsData, toursData, reservationsData] = await Promise.all([
          getPageViewsInRange(lookbackDays, maxDocs, { forceRefresh }),
          getAllFromCollection_client<Tour>("tours", opts).catch(() => []),
          getAllFromCollection_client<Reservation>("reservations", opts).catch(() => []),
        ]);
        setRangeViews(viewsData);
        setTours(toursData);
        setReservations(reservationsData);
        setLastUpdate(new Date());
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [firebaseUser]
  );

  useEffect(() => {
    if (authLoading || !firebaseUser) return;
    void loadAnalyticsDataset(range, false);
  }, [authLoading, firebaseUser, range, loadAnalyticsDataset]);

  // Merge live recentViews with historical rangeViews (deduped by id) so KPIs & charts update live!
  const mergedViews = useMemo(() => {
    const map = new Map<string, PageViewData>();
    for (const v of rangeViews) map.set(v.id, v);
    for (const v of recentViews) map.set(v.id, v);
    return Array.from(map.values());
  }, [rangeViews, recentViews]);

  const toursById = useMemo(
    () => new Map<string, Tour>(tours.map((t) => [t.id, t])),
    [tours]
  );

  const report = useMemo(
    () =>
      computeAnalyticsReport({
        allViews: mergedViews,
        activeUsers,
        tours,
        reservations,
        range,
        includeAdminTraffic,
        now: new Date(nowTick),
      }),
    [mergedViews, activeUsers, tours, reservations, range, includeAdminTraffic, nowTick]
  );

  const handleCleanupPresence = async () => {
    setIsCleaningUp(true);
    try {
      const removed = await cleanupOldPresence();
      toast({
        title: "Sesiones limpiadas",
        description:
          removed > 0
            ? `Se eliminaron ${removed} sesiones inactivas de Firestore.`
            : "No había sesiones antiguas pendientes de limpieza.",
      });
    } finally {
      setIsCleaningUp(false);
    }
  };

  const buildExportSheets = (): ExportSheetConfig<Record<string, unknown>>[] => [
    {
      name: "Top Paginas",
      title: `Analítica Web — Páginas Más Visitadas (${range.toUpperCase()})`,
      subtitle: includeAdminTraffic
        ? "Incluye tráfico interno del panel de administración"
        : "Solo tráfico de clientes y sitio público",
      kpis: [
        { label: "Vistas Totales", value: report.kpis.totalViews.toLocaleString("es-AR") },
        { label: "Sesiones Únicas", value: report.kpis.uniqueSessions.toLocaleString("es-AR") },
        { label: "Páginas / Sesión", value: String(report.kpis.pagesPerSession) },
        { label: "Tasa de Rebote", value: `${report.kpis.bounceRatePct}%` },
        { label: "Conversión a Reserva", value: `${report.kpis.bookingConversionPct}%` },
      ],
      columns: [
        { key: "label", header: "Página", minWidth: 26 },
        { key: "path", header: "Ruta", minWidth: 24 },
        { key: "views", header: "Vistas", format: "integer", align: "right", minWidth: 11 },
        { key: "uniqueSessions", header: "Sesiones", format: "integer", align: "right", minWidth: 11 },
        { key: "sharePct", header: "Participación %", format: "percent", align: "right", minWidth: 14 },
      ],
      rows: report.topPages.map((p) => ({
        label: p.label,
        path: p.path,
        views: p.views,
        uniqueSessions: p.uniqueSessions,
        sharePct: p.sharePct,
      })),
    },
    {
      name: "Destinos Buscados",
      title: `Destinos Más Visitados vs. Reservas (${range.toUpperCase()})`,
      columns: [
        { key: "destination", header: "Destino", minWidth: 26 },
        { key: "views", header: "Vistas Ficha", format: "integer", align: "right", minWidth: 12 },
        { key: "uniqueSessions", header: "Sesiones", format: "integer", align: "right", minWidth: 11 },
        { key: "reservationsCount", header: "Reservas", format: "integer", align: "right", minWidth: 11 },
        { key: "conversionPct", header: "Conversión %", format: "percent", align: "right", minWidth: 14 },
      ],
      rows: report.topDestinations.map((d) => ({
        destination: d.destination,
        views: d.views,
        uniqueSessions: d.uniqueSessions,
        reservationsCount: d.reservationsCount,
        conversionPct: d.conversionPct,
      })),
    },
  ];

  const handleExportExcel = () => {
    downloadPrettyExcel(`analitica-web-${range}`, buildExportSheets());
  };

  const handleExportCsv = () => {
    downloadPrettyCsv(`analitica-web-${range}`, buildExportSheets()[0]);
  };

  const { kpis } = report;

  return (
    <div className="space-y-6 pb-8">
      {/* ------------------------------------------------------------------ */}
      {/* 1. Executive Analytics Header                                      */}
      {/* ------------------------------------------------------------------ */}
      <header className="flex flex-col gap-4 border-b border-border pb-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span>
                En vivo · actualizado{" "}
                {lastUpdate.toLocaleTimeString("es-AR", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}
              </span>
              {!includeAdminTraffic && kpis.adminViewsExcludedCount > 0 && (
                <span>
                  · {kpis.adminViewsExcludedCount} vistas internas filtradas
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground mt-1 flex items-center gap-2.5">
              <Activity className="h-6 w-6 text-primary" />
              Analítica Web y Conversión
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
              Tráfico en tiempo real, embudo de reservas, destinos más buscados y canales de adquisición
            </p>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Audience filter: Public Customers vs All including Admin */}
            <div
              className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs"
              role="group"
              aria-label="Filtro de audiencia"
            >
              <button
                type="button"
                onClick={() => setIncludeAdminTraffic(false)}
                className={cn(
                  "rounded-md px-2.5 py-1.5 font-medium transition-colors",
                  !includeAdminTraffic
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Solo Clientes
              </button>
              <button
                type="button"
                onClick={() => setIncludeAdminTraffic(true)}
                className={cn(
                  "rounded-md px-2.5 py-1.5 font-medium transition-colors",
                  includeAdminTraffic
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Todo (+ Admin)
              </button>
            </div>

            {/* Period Selector */}
            <div
              className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs"
              role="group"
              aria-label="Rango temporal"
            >
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  className={cn(
                    "rounded-md px-2.5 py-1.5 font-medium transition-colors",
                    range === opt.id
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5"
              onClick={handleExportExcel}
              disabled={isLoading || report.topPages.length === 0}
            >
              <Download className="h-3.5 w-3.5" />
              Excel
            </Button>

            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-xs text-muted-foreground"
              onClick={handleExportCsv}
              disabled={isLoading || report.topPages.length === 0}
            >
              CSV
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5"
              onClick={() => loadAnalyticsDataset(range, true)}
              disabled={isRefreshing || isLoading}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")} />
              Actualizar
            </Button>
          </div>
        </div>
      </header>

      {/* ------------------------------------------------------------------ */}
      {/* 2. Primary Web Analytics KPI Strip (6 Metrics)                     */}
      {/* ------------------------------------------------------------------ */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-[118px] rounded-xl" />
          ))}
        </div>
      ) : (
        <section
          aria-label="Métricas principales de tráfico"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
        >
          {/* KPI 1: En vivo ahora */}
          <div className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Activos Ahora</span>
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
              </span>
            </div>
            <div>
              <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                {includeAdminTraffic ? kpis.activeNow : kpis.activePublicNow}
              </p>
              <p className="text-[11px] text-muted-foreground mt-1 tabular-nums">
                {kpis.activePublicNow} clientes · {kpis.activeStaffNow} equipo
              </p>
            </div>
          </div>

          {/* KPI 2: Vistas Totales */}
          <div className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                Vistas ({range.toUpperCase()})
              </span>
              <Eye className="h-4 w-4 text-primary" />
            </div>
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                  {kpis.totalViews.toLocaleString("es-AR")}
                </p>
                <DeltaBadge value={kpis.viewsDeltaPct} />
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 tabular-nums">
                {kpis.viewsToday.toLocaleString("es-AR")} hoy · {kpis.uniquePagesCount} rutas
              </p>
            </div>
          </div>

          {/* KPI 3: Sesiones Únicas */}
          <div className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Sesiones Únicas</span>
              <Users className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                  {kpis.uniqueSessions.toLocaleString("es-AR")}
                </p>
                <DeltaBadge value={kpis.sessionsDeltaPct} />
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">
                vs. período anterior
              </p>
            </div>
          </div>

          {/* KPI 4: Páginas por Sesión */}
          <div className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Páginas / Sesión</span>
              <Layers className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                {kpis.pagesPerSession}
              </p>
              <p className="text-[11px] text-muted-foreground mt-1">
                Profundidad de navegación
              </p>
            </div>
          </div>

          {/* KPI 5: Tasa de Rebote */}
          <div className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Tasa de Rebote</span>
              <MousePointerClick className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                {kpis.bounceRatePct}%
              </p>
              <p className="text-[11px] text-muted-foreground mt-1">
                Sesiones de 1 sola vista
              </p>
            </div>
          </div>

          {/* KPI 6: Intención y Conversión */}
          <div className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                Conversión Reserva
              </span>
              <Target className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                {kpis.bookingConversionPct}%
              </p>
              <p className="text-[11px] text-muted-foreground mt-1 tabular-nums">
                {kpis.reservationsInPeriod} reservas / {kpis.bookingPageViews} vistas ficha
              </p>
            </div>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* 3. Traffic Trend, Peak Hours & Travel Conversion Funnel            */}
      {/* ------------------------------------------------------------------ */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <Skeleton className="xl:col-span-8 h-[400px] rounded-xl" />
          <Skeleton className="xl:col-span-4 h-[400px] rounded-xl" />
        </div>
      ) : (
        <AnalyticsCharts
          range={range}
          trafficSeries={report.trafficSeries}
          hourlyDistribution={report.hourlyDistribution}
          funnelSteps={report.funnelSteps}
        />
      )}

      {/* ------------------------------------------------------------------ */}
      {/* 4. Top Destinations, Top Pages & Acquisition / Tech Breakdown      */}
      {/* ------------------------------------------------------------------ */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <Skeleton className="xl:col-span-7 h-[360px] rounded-xl" />
          <Skeleton className="xl:col-span-5 h-[360px] rounded-xl" />
        </div>
      ) : (
        <AnalyticsBreakdowns
          topPages={report.topPages}
          topDestinations={report.topDestinations}
          sourcesBreakdown={report.sourcesBreakdown}
          devicesBreakdown={report.devicesBreakdown}
          browsersBreakdown={report.browsersBreakdown}
          rolesBreakdown={report.rolesBreakdown}
        />
      )}

      {/* ------------------------------------------------------------------ */}
      {/* 5. Live Active Sessions & Filterable Event Stream                  */}
      {/* ------------------------------------------------------------------ */}
      <AnalyticsLivePanel
        activeUsers={activeUsers}
        recentViews={recentViews}
        toursById={toursById}
        includeAdminTraffic={includeAdminTraffic}
        onCleanupPresence={handleCleanupPresence}
        isCleaningUp={isCleaningUp}
      />
    </div>
  );
}

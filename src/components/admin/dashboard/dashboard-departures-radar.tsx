"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  Bus,
  Calendar,
  Download,
  Search,
  Ticket,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  formatDashboardCurrency,
  type UpcomingDepartureRow,
} from "@/lib/admin-dashboard-utils";
import {
  downloadPrettyCsv,
  downloadPrettyExcel,
  type ExportSheetConfig,
} from "@/lib/pretty-export";

type DepartureFilter = "all" | "soon" | "unpaid" | "almost-full";

interface DashboardDeparturesRadarProps {
  departures: UpcomingDepartureRow[];
}

function formatCountdown(daysUntil: number): { label: string; toneClass: string } {
  if (daysUntil === 0) {
    return { label: "Hoy", toneClass: "text-rose-600 dark:text-rose-400 font-semibold" };
  }
  if (daysUntil === 1) {
    return { label: "Mañana", toneClass: "text-amber-600 dark:text-amber-400 font-semibold" };
  }
  if (daysUntil <= 7) {
    return {
      label: `En ${daysUntil} días`,
      toneClass: "text-amber-600 dark:text-amber-400 font-medium",
    };
  }
  return { label: `En ${daysUntil} días`, toneClass: "text-muted-foreground" };
}

function getOccupancyBarClass(pct: number, daysUntil: number): string {
  if (pct >= 85) return "bg-emerald-500";
  if (pct >= 50) return "bg-blue-500";
  if (daysUntil <= 14 && pct < 35) return "bg-rose-500";
  return "bg-amber-500";
}

export function DashboardDeparturesRadar({ departures }: DashboardDeparturesRadarProps) {
  const [filter, setFilter] = useState<DepartureFilter>("all");
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);

  const counts = useMemo(
    () => ({
      all: departures.length,
      soon: departures.filter((d) => d.daysUntil <= 14).length,
      unpaid: departures.filter((d) => d.pendingBalance > 0).length,
      almostFull: departures.filter((d) => d.capacity > 0 && d.occupancyPct >= 80).length,
    }),
    [departures]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return departures.filter((d) => {
      if (filter === "soon" && d.daysUntil > 14) return false;
      if (filter === "unpaid" && d.pendingBalance <= 0) return false;
      if (filter === "almost-full" && !(d.capacity > 0 && d.occupancyPct >= 80)) return false;
      if (q && !d.destination.toLowerCase().includes(q) && !d.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [departures, filter, query]);

  const visibleRows = showAll ? filtered : filtered.slice(0, 8);

  const buildExportSheet = (): ExportSheetConfig<Record<string, unknown>> => ({
    name: "Proximas Salidas",
    title: "Radar de Próximas Salidas y Ocupación",
    subtitle: `${filtered.length} salidas programadas`,
    columns: [
      { key: "destination", header: "Destino", minWidth: 24 },
      { key: "date", header: "Fecha Salida", format: "date", minWidth: 14 },
      { key: "daysUntil", header: "Días", format: "integer", align: "right", minWidth: 8 },
      { key: "category", header: "Categoría", minWidth: 14 },
      { key: "occupied", header: "Ocupados", format: "integer", align: "right", minWidth: 11 },
      { key: "capacity", header: "Capacidad", format: "integer", align: "right", minWidth: 11 },
      { key: "occupancyPct", header: "Ocupación %", format: "percent", align: "right", minWidth: 13 },
      { key: "revenue", header: "Vendido", format: "number", align: "right", minWidth: 15 },
      { key: "pendingBalance", header: "Saldo Pendiente", format: "number", align: "right", minWidth: 16 },
      { key: "currency", header: "Moneda", align: "center", minWidth: 9 },
    ],
    rows: filtered.map((d) => ({
      destination: d.destination,
      date: d.date,
      daysUntil: d.daysUntil,
      category: d.category,
      occupied: d.occupied,
      capacity: d.capacity,
      occupancyPct: d.occupancyPct,
      revenue: d.revenue,
      pendingBalance: d.pendingBalance,
      currency: d.currency,
    })),
  });

  const handleExportExcel = () => {
    downloadPrettyExcel("radar-proximas-salidas", [buildExportSheet()]);
  };

  const handleExportCsv = () => {
    downloadPrettyCsv("radar-proximas-salidas", buildExportSheet());
  };

  return (
    <section className="rounded-xl border border-border bg-card overflow-hidden">
      {/* Header */}
      <div className="p-5 pb-4 border-b border-border flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Bus className="h-4 w-4 text-primary" />
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              Radar de Próximas Salidas y Ocupación
            </h2>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Control operativo de cupos por unidad, cobranza pendiente y estado de embarque
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-52">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrar destino..."
              className="h-8 pl-8 text-xs"
            />
          </div>
          {filtered.length > 0 && (
            <>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1.5"
                onClick={handleExportExcel}
              >
                <Download className="h-3.5 w-3.5" />
                Excel
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 text-xs text-muted-foreground"
                onClick={handleExportCsv}
              >
                CSV
              </Button>
            </>
          )}
          <Link
            href="/admin/dashboard/trips"
            className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 h-8 text-xs font-medium text-foreground hover:bg-muted/60 transition-colors"
          >
            Gestionar viajes
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="px-5 py-2.5 border-b border-border/70 bg-muted/20 flex flex-wrap items-center gap-1.5 text-xs">
        {(
          [
            { id: "all", label: "Todas", count: counts.all },
            { id: "soon", label: "Próximos 14 días", count: counts.soon },
            { id: "unpaid", label: "Con saldo pendiente", count: counts.unpaid },
            { id: "almost-full", label: "Casi llenos (≥80%)", count: counts.almostFull },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={cn(
              "rounded-md px-2.5 py-1 font-medium transition-colors inline-flex items-center gap-1.5",
              filter === tab.id
                ? "bg-background text-foreground border border-border shadow-2xs"
                : "text-muted-foreground hover:text-foreground hover:bg-background/60"
            )}
          >
            <span>{tab.label}</span>
            <span className="tabular-nums text-[11px] opacity-75">{tab.count}</span>
          </button>
        ))}
      </div>

      {/* Table / Empty State */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
          <Calendar className="h-8 w-8 text-muted-foreground/45 mb-2" />
          <p className="text-sm font-medium text-foreground">
            {departures.length === 0
              ? "No hay salidas futuras programadas"
              : "Ninguna salida coincide con este filtro"}
          </p>
          <p className="text-xs text-muted-foreground mt-1 max-w-sm">
            {departures.length === 0
              ? "Creá un nuevo viaje en el módulo de Viajes para comenzar a monitorear ocupación y cobranza."
              : "Probá cambiando el filtro superior o limpiando la búsqueda."}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wider text-muted-foreground bg-muted/15">
                <th className="py-2.5 pl-5 pr-3">Destino y Flota</th>
                <th className="py-2.5 px-3">Salida</th>
                <th className="py-2.5 px-3 min-w-[180px]">Ocupación</th>
                <th className="py-2.5 px-3">Reservas</th>
                <th className="py-2.5 px-3 text-right">Vendido</th>
                <th className="py-2.5 px-3 text-right">Saldo Pendiente</th>
                <th className="py-2.5 pl-3 pr-5 text-right">Accesos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70 text-xs">
              {visibleRows.map((dep) => {
                const countdown = formatCountdown(dep.daysUntil);
                const barClass = getOccupancyBarClass(dep.occupancyPct, dep.daysUntil);
                return (
                  <tr
                    key={dep.tourId}
                    className="hover:bg-muted/30 transition-colors"
                  >
                    <td className="py-3 pl-5 pr-3">
                      <div className="font-semibold text-foreground leading-tight">
                        {dep.destination}
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground flex items-center gap-1.5">
                        <span className="capitalize">{dep.category}</span>
                        <span>·</span>
                        <span>
                          {dep.unitsCount > 0
                            ? `${dep.unitsCount} ${dep.unitsCount === 1 ? "unidad" : "unidades"}`
                            : "Sin unidad"}
                        </span>
                        {!dep.isPublic && (
                          <>
                            <span>·</span>
                            <span className="text-amber-600 dark:text-amber-400">Oculto</span>
                          </>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-medium text-foreground tabular-nums">
                        {dep.date.toLocaleDateString("es-AR", {
                          day: "2-digit",
                          month: "short",
                        })}
                      </div>
                      <div className={cn("text-[11px] mt-0.5", countdown.toneClass)}>
                        {countdown.label}
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      {dep.capacity > 0 ? (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] tabular-nums">
                            <span className="font-semibold text-foreground">
                              {dep.occupied}/{dep.capacity} butacas
                            </span>
                            <span className="text-muted-foreground font-medium">
                              {dep.occupancyPct}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className={cn("h-full rounded-full transition-all", barClass)}
                              style={{ width: `${Math.min(100, dep.occupancyPct)}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="text-muted-foreground tabular-nums">
                          {dep.occupied} pax · sin cupo definido
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 tabular-nums text-foreground font-medium">
                        <Users className="h-3.5 w-3.5 text-muted-foreground" />
                        <span>{dep.confirmedCount} conf.</span>
                        {dep.pendingCount > 0 && (
                          <span className="text-amber-600 dark:text-amber-400">
                            · {dep.pendingCount} pend.
                          </span>
                        )}
                      </div>
                      {dep.missingDataCount > 0 && (
                        <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-rose-600 dark:text-rose-400">
                          <AlertCircle className="h-3 w-3" />
                          {dep.missingDataCount} sin DNI/tel.
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right whitespace-nowrap tabular-nums">
                      <div className="font-semibold text-foreground">
                        {formatDashboardCurrency(dep.revenue, dep.currency)}
                      </div>
                      {dep.estimatedCost > 0 && (
                        <div className="text-[11px] text-muted-foreground">
                          Margen {dep.marginPct}%
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right whitespace-nowrap tabular-nums">
                      {dep.pendingBalance > 0 ? (
                        <span className="font-semibold text-amber-600 dark:text-amber-400">
                          {formatDashboardCurrency(dep.pendingBalance, dep.currency)}
                        </span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                          Saldado
                        </span>
                      )}
                    </td>

                    <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Link
                          href="/admin/dashboard/reservations"
                          className="rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                        >
                          Reservas
                        </Link>
                        <Link
                          href="/admin/dashboard/tickets"
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                          title="Emitir pasajes / embarque"
                        >
                          <Ticket className="h-3 w-3" />
                          Tickets
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {filtered.length > 8 && (
            <div className="border-t border-border px-5 py-2.5 text-center bg-muted/10">
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="text-xs font-medium text-primary hover:underline"
              >
                {showAll
                  ? "Mostrar menos"
                  : `Ver las ${filtered.length - 8} salidas restantes`}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

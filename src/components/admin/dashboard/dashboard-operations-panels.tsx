"use client";

import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  Image as ImageIcon,
  Info,
  MapPin,
  Radio,
  Receipt,
  ShieldAlert,
  Trophy,
  UserCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  formatDashboardCurrency,
  type DashboardCurrency,
  type ModulePulseSummary,
  type OperationalAlert,
  type RecentReservationRow,
  type SellerLeaderboardRow,
} from "@/lib/admin-dashboard-utils";

/* -------------------------------------------------------------------------- */
/* 1. Smart Operational Alerts Strip                                          */
/* -------------------------------------------------------------------------- */

export function DashboardAlertsStrip({ alerts }: { alerts: OperationalAlert[] }) {
  if (alerts.length === 0) {
    return (
      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="font-medium text-foreground">
            Operación al día:
          </span>
          <span className="text-muted-foreground">
            sin salidas urgentes con saldo pendiente ni alertas críticas en este momento.
          </span>
        </div>
      </div>
    );
  }

  return (
    <section aria-label="Alertas operativas" className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Centro de Atención Operativa ({alerts.length})
        </h2>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {alerts.slice(0, 6).map((alert) => {
          const isCritical = alert.severity === "critical";
          const isWarning = alert.severity === "warning";
          const Icon = isCritical ? ShieldAlert : isWarning ? AlertTriangle : Info;

          return (
            <Link
              key={alert.id}
              href={alert.href}
              className={cn(
                "group rounded-xl border bg-card p-3.5 transition-colors flex items-start justify-between gap-3",
                isCritical
                  ? "border-rose-500/35 hover:border-rose-500/60"
                  : isWarning
                    ? "border-amber-500/35 hover:border-amber-500/60"
                    : "border-border hover:border-primary/40"
              )}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <Icon
                  className={cn(
                    "h-4 w-4 mt-0.5 shrink-0",
                    isCritical
                      ? "text-rose-600 dark:text-rose-400"
                      : isWarning
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-blue-600 dark:text-blue-400"
                  )}
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground leading-snug">
                    {alert.title}
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">
                    {alert.detail}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                {alert.metric && (
                  <p className="text-xs font-bold tabular-nums text-foreground">
                    {alert.metric}
                  </p>
                )}
                <span className="mt-1 inline-flex items-center gap-0.5 text-[11px] font-medium text-primary group-hover:underline">
                  {alert.actionLabel}
                  <ArrowUpRight className="h-3 w-3" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Sales Team Leaderboard & Recent Reservations Split                      */
/* -------------------------------------------------------------------------- */

export function DashboardTeamAndActivity({
  sellers,
  recentReservations,
  currency,
}: {
  sellers: SellerLeaderboardRow[];
  recentReservations: RecentReservationRow[];
  currency: DashboardCurrency;
}) {
  const maxSellerRev = sellers.length > 0 ? Math.max(...sellers.map((s) => s.committedRevenue), 1) : 1;

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* Seller Leaderboard */}
      <section className="xl:col-span-5 rounded-xl border border-border bg-card p-5 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-primary" />
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  Rendimiento Comercial
                </h2>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Ventas, cobranza y comisión estimada en {currency}
              </p>
            </div>
            <Link
              href="/admin/dashboard/sellers"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              Vendedores
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {sellers.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center rounded-lg border border-dashed border-border/80 bg-muted/20">
              <Award className="h-7 w-7 text-muted-foreground/45 mb-2" />
              <p className="text-sm font-medium text-foreground">Sin ventas en este período</p>
              <p className="text-xs text-muted-foreground mt-1">
                Cambiá el rango de fechas o la moneda para ver el ranking comercial.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {sellers.map((seller, idx) => {
                const widthPct = Math.max(
                  6,
                  Math.round((seller.committedRevenue / maxSellerRev) * 100)
                );
                return (
                  <div key={seller.sellerId} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] font-bold tabular-nums text-muted-foreground w-4">
                          #{idx + 1}
                        </span>
                        <span className="font-semibold text-foreground truncate">
                          {seller.name}
                        </span>
                        <span className="text-muted-foreground shrink-0">
                          · {seller.reservationsCount} res · {seller.paxCount} pax
                        </span>
                      </div>
                      <span className="font-semibold tabular-nums text-foreground shrink-0">
                        {formatDashboardCurrency(seller.committedRevenue, currency)}
                      </span>
                    </div>

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary/85 transition-all"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                      <span>Cobranza: {seller.collectionRatePct}%</span>
                      <span>
                        {seller.estimatedCommission > 0
                          ? `Comisión est.: ${formatDashboardCurrency(seller.estimatedCommission, currency)}`
                          : "Venta directa"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Recent Reservations */}
      <section className="xl:col-span-7 rounded-xl border border-border bg-card overflow-hidden flex flex-col justify-between">
        <div>
          <div className="p-5 pb-3.5 border-b border-border flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-primary" />
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  Últimas Reservas Registradas
                </h2>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Actividad reciente de ventas y estado de cobro por pasajero
              </p>
            </div>
            <Link
              href="/admin/dashboard/reservations"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              Ver todas
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentReservations.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
              <ClipboardList className="h-7 w-7 text-muted-foreground/45 mb-2" />
              <p className="text-sm font-medium text-foreground">Todavía no hay reservas</p>
              <p className="text-xs text-muted-foreground mt-1">
                Usá “Reserva desde Texto” o el módulo de Reservas para cargar la primera.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/70">
              {recentReservations.map((res) => {
                const statusColor =
                  res.paymentStatus === "Pagado"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : res.paymentStatus === "Parcial"
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-rose-600 dark:text-rose-400";

                return (
                  <Link
                    key={res.id}
                    href="/admin/dashboard/reservations"
                    className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-muted/30 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-foreground truncate">
                          {res.passengerName}
                        </span>
                        <span className="text-[11px] text-muted-foreground shrink-0">
                          · {res.paxCount} {res.paxCount === 1 ? "pax" : "pax"}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                        {res.destination} · {res.sellerName}
                        {res.createdAt
                          ? ` · ${res.createdAt.toLocaleDateString("es-AR", {
                              day: "2-digit",
                              month: "short",
                            })}`
                          : ""}
                      </p>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-xs font-semibold text-foreground">
                        {formatDashboardCurrency(res.finalPrice, res.currency)}
                      </p>
                      <p className={cn("text-[11px] font-medium mt-0.5", statusColor)}>
                        {res.paymentStatus}
                        {res.pendingAmount > 0
                          ? ` · debe ${formatDashboardCurrency(res.pendingAmount, res.currency)}`
                          : ""}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Agency Modules Pulse Strip                                              */
/* -------------------------------------------------------------------------- */

export function DashboardModulePulse({
  pulse,
  activeOnlineUsers,
  todayPageViews,
}: {
  pulse: ModulePulseSummary;
  activeOnlineUsers: number;
  todayPageViews: number;
}) {
  const arcaLabel =
    pulse.arcaEnvironment === "produccion"
      ? "Producción activa"
      : pulse.arcaEnvironment === "homologacion"
        ? "Homologación"
        : "Sin configurar";

  const cards = [
    {
      title: "Facturación ARCA",
      href: "/admin/dashboard/billing",
      icon: Receipt,
      value: `${pulse.invoicesThisMonthCount} emitidas`,
      sub:
        pulse.invoicesThisMonthTotal > 0
          ? `${formatDashboardCurrency(pulse.invoicesThisMonthTotal, "ARS")} este mes · ${arcaLabel}`
          : arcaLabel,
    },
    {
      title: "Sorteos y Tómbola",
      href: "/admin/dashboard/raffles",
      icon: Trophy,
      value: `${pulse.activeRafflesCount} activos`,
      sub: `${pulse.totalRaffleTickets.toLocaleString("es-AR")} cupones emitidos`,
    },
    {
      title: "Tráfico Web",
      href: "/admin/dashboard/analytics",
      icon: Radio,
      value: `${activeOnlineUsers} en línea`,
      sub: `${todayPageViews.toLocaleString("es-AR")} visitas recientes`,
      live: activeOnlineUsers > 0,
    },
    {
      title: "Votos por Zona",
      href: "/admin/dashboard/votes",
      icon: MapPin,
      value: `${pulse.totalLocationVotes} votos`,
      sub: pulse.topVotedLocation
        ? `Líder: ${pulse.topVotedLocation} (${pulse.topVotedCount})`
        : "Sin zona líder aún",
    },
    {
      title: "Flyers y Difusión",
      href: "/admin/dashboard/flyers",
      icon: ImageIcon,
      value: `${pulse.activeFlyersCount} diseños`,
      sub: "Material promocional activo",
    },
    {
      title: "Equipo y Reportes",
      href: "/admin/dashboard/employees",
      icon: pulse.totalEmployeesCount > 0 ? UserCheck : FileSpreadsheet,
      value: `${pulse.totalEmployeesCount + pulse.activeSellersCount} integrantes`,
      sub: `${pulse.activeSellersCount} vendedores · ${pulse.totalEmployeesCount} staff`,
    },
  ];

  return (
    <section aria-label="Pulso de módulos de la agencia" className="space-y-2.5">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Pulso de Módulos de la Agencia
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.title}
              href={card.href}
              className="group rounded-xl border border-border bg-card p-3.5 hover:border-primary/40 transition-colors flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-muted-foreground truncate">
                  {card.title}
                </span>
                <div className="flex items-center gap-1.5">
                  {card.live && (
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                    </span>
                  )}
                  <Icon className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors" />
                </div>
              </div>
              <div>
                <p className="text-sm font-bold tabular-nums text-foreground">{card.value}</p>
                <p className="text-[11px] text-muted-foreground truncate mt-0.5">{card.sub}</p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

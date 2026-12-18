"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import {
  ArrowUpRight,
  Compass,
  Globe,
  Monitor,
  Share2,
  Smartphone,
  Tablet,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  BreakdownRow,
  TopDestinationViewRow,
  TopPageRow,
} from "@/lib/analytics-utils";

interface AnalyticsBreakdownsProps {
  topPages: TopPageRow[];
  topDestinations: TopDestinationViewRow[];
  sourcesBreakdown: BreakdownRow[];
  devicesBreakdown: BreakdownRow[];
  browsersBreakdown: BreakdownRow[];
  rolesBreakdown: BreakdownRow[];
}

const SLICE_PALETTE = [
  "#e11d48",
  "#2563eb",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#06b6d4",
  "#64748b",
];

function getDeviceIcon(key: string) {
  if (key === "mobile") return Smartphone;
  if (key === "tablet") return Tablet;
  return Monitor;
}

export function AnalyticsBreakdowns({
  topPages,
  topDestinations,
  sourcesBreakdown,
  devicesBreakdown,
  browsersBreakdown,
  rolesBreakdown,
}: AnalyticsBreakdownsProps) {
  const [contentTab, setContentTab] = useState<"destinations" | "pages">(
    topDestinations.length > 0 ? "destinations" : "pages"
  );
  const [audienceTab, setAudienceTab] = useState<
    "sources" | "devices" | "browsers" | "roles"
  >("sources");

  const activeAudienceRows =
    audienceTab === "sources"
      ? sourcesBreakdown
      : audienceTab === "devices"
        ? devicesBreakdown
        : audienceTab === "browsers"
          ? browsersBreakdown
          : rolesBreakdown;

  const totalAudienceCount = activeAudienceRows.reduce((s, r) => s + r.count, 0);

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* Top Destinations / Top Pages */}
      <section className="xl:col-span-7 rounded-xl border border-border bg-card overflow-hidden flex flex-col justify-between">
        <div>
          <div className="p-5 pb-3.5 border-b border-border flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                {contentTab === "destinations" ? (
                  <Compass className="h-4 w-4 text-primary" />
                ) : (
                  <Globe className="h-4 w-4 text-primary" />
                )}
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  {contentTab === "destinations"
                    ? "Destinos Más Buscados y Conversión"
                    : "Páginas Más Visitadas"}
                </h2>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {contentTab === "destinations"
                  ? "Interés en fichas de reserva (/booking) comparado con reservas concretadas"
                  : "Distribución de vistas y sesiones únicas por ruta"}
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setContentTab("destinations")}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition-colors",
                  contentTab === "destinations"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Destinos ({topDestinations.length})
              </button>
              <button
                type="button"
                onClick={() => setContentTab("pages")}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition-colors",
                  contentTab === "pages"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Páginas ({topPages.length})
              </button>
            </div>
          </div>

          {contentTab === "destinations" ? (
            topDestinations.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
                <Compass className="h-8 w-8 text-muted-foreground/45 mb-2" />
                <p className="text-sm font-medium text-foreground">
                  Sin visitas a fichas de reserva en este período
                </p>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                  Cuando los clientes abran un viaje en <code className="text-foreground">/booking/...</code>, verás qué destinos atraen más tráfico y cuántos convierten.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wider text-muted-foreground bg-muted/15">
                      <th className="py-2.5 pl-5 pr-3">Destino</th>
                      <th className="py-2.5 px-3 text-right">Vistas</th>
                      <th className="py-2.5 px-3 text-right">Sesiones</th>
                      <th className="py-2.5 px-3 text-right">Reservas</th>
                      <th className="py-2.5 pl-3 pr-5 text-right">Conversión</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70 text-xs">
                    {topDestinations.map((row) => (
                      <tr key={row.tourId} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 pl-5 pr-3">
                          <div className="font-semibold text-foreground">{row.destination}</div>
                          <div className="text-[11px] text-muted-foreground truncate max-w-[240px]">
                            {row.path}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-semibold tabular-nums text-foreground">
                          {row.views.toLocaleString("es-AR")}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-muted-foreground">
                          {row.uniqueSessions.toLocaleString("es-AR")}
                        </td>
                        <td className="py-3 px-3 text-right font-semibold tabular-nums text-foreground">
                          {row.reservationsCount}
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right tabular-nums">
                          <span
                            className={cn(
                              "font-semibold",
                              row.conversionPct >= 10
                                ? "text-emerald-600 dark:text-emerald-400"
                                : row.conversionPct > 0
                                  ? "text-blue-600 dark:text-blue-400"
                                  : "text-muted-foreground"
                            )}
                          >
                            {row.conversionPct}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : topPages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
              <Globe className="h-8 w-8 text-muted-foreground/45 mb-2" />
              <p className="text-sm font-medium text-foreground">Sin vistas registradas</p>
              <p className="text-xs text-muted-foreground mt-1">
                Los datos se acumulan automáticamente al visitar cualquier página.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wider text-muted-foreground bg-muted/15">
                    <th className="py-2.5 pl-5 pr-3">Página</th>
                    <th className="py-2.5 px-3 text-right">Sesiones</th>
                    <th className="py-2.5 px-3 text-right">Vistas</th>
                    <th className="py-2.5 pl-3 pr-5 text-right min-w-[110px]">Participación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70 text-xs">
                  {topPages.map((page) => (
                    <tr key={page.path} className="hover:bg-muted/30 transition-colors">
                      <td className="py-2.5 pl-5 pr-3">
                        <div className="font-semibold text-foreground leading-tight">
                          {page.label}
                        </div>
                        <div className="text-[11px] text-muted-foreground font-mono truncate max-w-[260px]">
                          {page.path}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-muted-foreground">
                        {page.uniqueSessions.toLocaleString("es-AR")}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold tabular-nums text-foreground">
                        {page.views.toLocaleString("es-AR")}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <div className="h-1.5 w-14 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{ width: `${Math.min(100, page.sharePct)}%` }}
                            />
                          </div>
                          <span className="tabular-nums font-medium text-muted-foreground w-10 text-right">
                            {page.sharePct}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-border bg-muted/10 flex items-center justify-between text-xs text-muted-foreground">
          <span>Rutas de reserva vinculadas automáticamente a tu catálogo</span>
          <Link
            href="/admin/dashboard/trips"
            className="font-medium text-primary hover:underline inline-flex items-center gap-1"
          >
            Ver viajes
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>

      {/* Audience, Sources, Devices, Browsers */}
      <section className="xl:col-span-5 rounded-xl border border-border bg-card p-5 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Share2 className="h-4 w-4 text-primary" />
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              Adquisición y Audiencia
            </h2>
          </div>

          <div className="grid grid-cols-4 rounded-lg border border-border bg-muted/40 p-0.5 text-[11px] mb-4">
            {(
              [
                { id: "sources", label: "Canales" },
                { id: "devices", label: "Equipos" },
                { id: "browsers", label: "Navegador" },
                { id: "roles", label: "Perfiles" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAudienceTab(tab.id)}
                className={cn(
                  "rounded-md py-1.5 font-medium transition-colors",
                  audienceTab === tab.id
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {totalAudienceCount === 0 ? (
            <div className="flex h-[240px] flex-col items-center justify-center rounded-lg border border-dashed border-border/80 bg-muted/20 px-4 text-center">
              <Users className="h-7 w-7 text-muted-foreground/45 mb-2" />
              <p className="text-sm font-medium text-foreground">Sin datos de audiencia aún</p>
              <p className="text-xs text-muted-foreground mt-1">
                A medida que lleguen visitas verás si ingresan por Instagram, Google, WhatsApp o acceso directo y desde qué dispositivos.
              </p>
            </div>
          ) : (
            <>
              <div className="h-[160px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={activeAudienceRows.slice(0, 6)}
                      dataKey="count"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={44}
                      outerRadius={68}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {activeAudienceRows.slice(0, 6).map((entry, idx) => (
                        <Cell
                          key={entry.key}
                          fill={SLICE_PALETTE[idx % SLICE_PALETTE.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: number) => `${Number(val).toLocaleString("es-AR")} vistas`}
                      contentStyle={{ borderRadius: "0.5rem", fontSize: "12px" }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-2 divide-y divide-border/60">
                {activeAudienceRows.slice(0, 6).map((row, idx) => {
                  const DeviceIcon = audienceTab === "devices" ? getDeviceIcon(row.key) : null;
                  return (
                    <div
                      key={row.key}
                      className="flex items-center justify-between py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: SLICE_PALETTE[idx % SLICE_PALETTE.length],
                          }}
                        />
                        {DeviceIcon && (
                          <DeviceIcon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        )}
                        <span className="font-medium text-foreground truncate">
                          {row.label}
                        </span>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <span className="font-semibold text-foreground">
                          {row.count.toLocaleString("es-AR")}
                        </span>
                        <span className="ml-2 text-muted-foreground">{row.sharePct}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-border text-[11px] text-muted-foreground">
          Soporta parámetros <code className="text-foreground">?utm_source=instagram</code> en tus links de campañas.
        </div>
      </section>
    </div>
  );
}

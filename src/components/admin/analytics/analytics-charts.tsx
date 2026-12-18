"use client";

import React, { useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, Clock, Filter, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  AnalyticsRange,
  FunnelStep,
  HourlyActivityPoint,
  TrafficTimePoint,
} from "@/lib/analytics-utils";

interface AnalyticsChartsProps {
  range: AnalyticsRange;
  trafficSeries: TrafficTimePoint[];
  hourlyDistribution: HourlyActivityPoint[];
  funnelSteps: FunnelStep[];
}

function TrafficTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string; dataKey?: string }>;
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-border bg-popover/95 px-3 py-2 text-xs shadow-lg backdrop-blur-sm">
      <p className="mb-1.5 font-semibold text-foreground">{label}</p>
      <div className="space-y-1">
        {payload.map((entry) => (
          <div key={entry.dataKey || entry.name} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color }}
              />
              {entry.name}
            </span>
            <span className="font-semibold tabular-nums text-foreground">
              {Number(entry.value || 0).toLocaleString("es-AR")}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AnalyticsCharts({
  range,
  trafficSeries,
  hourlyDistribution,
  funnelSteps,
}: AnalyticsChartsProps) {
  const [chartTab, setChartTab] = useState<"trend" | "hours">("trend");

  const hasTraffic = trafficSeries.some((p) => p.views > 0);
  const peakHour = hourlyDistribution.reduce(
    (best, cur) => (cur.views > best.views ? cur : best),
    hourlyDistribution[0] ?? { hour: 0, label: "00h", views: 0 }
  );

  const totalSeriesViews = trafficSeries.reduce((s, p) => s + p.views, 0);
  const totalSeriesBookingViews = trafficSeries.reduce((s, p) => s + p.bookingViews, 0);

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* Main Traffic / Peak Hours Chart */}
      <section className="xl:col-span-8 rounded-xl border border-border bg-card p-5 flex flex-col justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
          <div>
            <div className="flex items-center gap-2">
              {chartTab === "trend" ? (
                <TrendingUp className="h-4 w-4 text-primary" />
              ) : (
                <Clock className="h-4 w-4 text-primary" />
              )}
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                {chartTab === "trend"
                  ? "Evolución de Tráfico y Sesiones"
                  : "Distribución Horaria de Visitas (00h – 23h)"}
              </h2>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {chartTab === "trend"
                ? range === "24h"
                  ? "Granularidad por hora · últimas 24 horas"
                  : `Granularidad diaria · últimos ${range === "7d" ? 7 : range === "30d" ? 30 : 90} días`
                : peakHour.views > 0
                  ? `Horario pico detectado a las ${peakHour.label} (${peakHour.views} vistas)`
                  : "Identificá en qué franja horaria navegan tus potenciales pasajeros"}
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setChartTab("trend")}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium transition-colors",
                chartTab === "trend"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Tendencia
            </button>
            <button
              type="button"
              onClick={() => setChartTab("hours")}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium transition-colors",
                chartTab === "hours"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Horas Pico
            </button>
          </div>
        </div>

        <div className="h-[290px] w-full">
          {!hasTraffic ? (
            <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-border/80 bg-muted/20 px-6 text-center">
              <BarChart3 className="h-8 w-8 text-muted-foreground/45 mb-2" />
              <p className="text-sm font-medium text-foreground">
                Sin tráfico registrado en este período
              </p>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                Las vistas de página se registran automáticamente al navegar el sitio. Probá ampliando el rango o activando “Todo (+ Admin)”.
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              {chartTab === "trend" ? (
                <ComposedChart
                  data={trafficSeries}
                  margin={{ top: 10, right: 8, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="analyticsViewsGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#e11d48" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#e11d48" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="currentColor"
                    className="text-border/70"
                  />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    minTickGap={22}
                    tick={{ fontSize: 11, fill: "currentColor" }}
                    className="text-muted-foreground"
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "currentColor" }}
                    className="text-muted-foreground"
                  />
                  <Tooltip content={<TrafficTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="views"
                    name="Vistas totales"
                    stroke="#e11d48"
                    strokeWidth={2}
                    fill="url(#analyticsViewsGrad)"
                  />
                  <Bar
                    dataKey="sessions"
                    name="Sesiones únicas"
                    fill="#2563eb"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={20}
                  />
                  <Line
                    type="monotone"
                    dataKey="bookingViews"
                    name="Vistas a Reservas"
                    stroke="#10b981"
                    strokeWidth={2}
                    dot={false}
                  />
                </ComposedChart>
              ) : (
                <BarChart
                  data={hourlyDistribution}
                  margin={{ top: 10, right: 8, left: -12, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="currentColor"
                    className="text-border/70"
                  />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    interval={1}
                    tick={{ fontSize: 11, fill: "currentColor" }}
                    className="text-muted-foreground"
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "currentColor" }}
                    className="text-muted-foreground"
                  />
                  <Tooltip content={<TrafficTooltip />} />
                  <Bar
                    dataKey="views"
                    name="Vistas"
                    fill="#e11d48"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={22}
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          )}
        </div>

        <div className="mt-4 pt-3.5 border-t border-border flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-muted-foreground">
            {chartTab === "trend" ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-600" />
                  Vistas totales
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" />
                  Sesiones únicas
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-3.5 bg-emerald-500" />
                  Intención de reserva
                </span>
              </>
            ) : (
              <span>Franja horaria local del navegador · útil para programar flyers y vivos</span>
            )}
          </div>
          <div className="flex items-center gap-4 tabular-nums text-muted-foreground">
            <span>
              Vistas:{" "}
              <strong className="text-foreground">
                {totalSeriesViews.toLocaleString("es-AR")}
              </strong>
            </span>
            <span>
              En reserva:{" "}
              <strong className="text-emerald-600 dark:text-emerald-400">
                {totalSeriesBookingViews.toLocaleString("es-AR")}
              </strong>
            </span>
          </div>
        </div>
      </section>

      {/* Conversion Funnel */}
      <section className="xl:col-span-4 rounded-xl border border-border bg-card p-5 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Filter className="h-4 w-4 text-primary" />
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              Embudo de Conversión
            </h2>
          </div>
          <p className="text-xs text-muted-foreground mb-5">
            Recorrido desde la visita inicial hasta reservas registradas en el período
          </p>

          <div className="space-y-4">
            {funnelSteps.map((step, idx) => {
              const barColor =
                idx === 0
                  ? "bg-blue-500"
                  : idx === 1
                    ? "bg-indigo-500"
                    : idx === 2
                      ? "bg-rose-500"
                      : "bg-emerald-500";
              return (
                <div key={step.id} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-semibold text-foreground">
                        {idx + 1}. {step.label}
                      </span>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {step.description}
                      </p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <span className="text-sm font-bold text-foreground">
                        {step.count.toLocaleString("es-AR")}
                      </span>
                      {step.stepConversionPct !== null && (
                        <span className="block text-[11px] font-medium text-muted-foreground">
                          {step.stepConversionPct}% paso ant.
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn("h-full rounded-full transition-all", barColor)}
                      style={{
                        width: `${Math.max(step.shareFromTopPct, step.count > 0 ? 5 : 0)}%`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-5 pt-3 border-t border-border text-[11px] text-muted-foreground flex items-center justify-between">
          <span>Cruce real: tráfico web + Firestore reservas</span>
          <span className="font-semibold text-foreground tabular-nums">
            {funnelSteps[3]?.count ?? 0} reservas
          </span>
        </div>
      </section>
    </div>
  );
}

"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowUpRight, BarChart3, CreditCard, Layers, PieChart as PieChartIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  formatCompactCurrency,
  formatDashboardCurrency,
  type CategoryPerformanceRow,
  type DashboardCurrency,
  type MonthlyPerformancePoint,
  type PaymentMethodSlice,
  type PaymentStatusSlice,
} from "@/lib/admin-dashboard-utils";

interface DashboardChartsProps {
  monthlySeries: MonthlyPerformancePoint[];
  categoryPerformance: CategoryPerformanceRow[];
  paymentMethodBreakdown: PaymentMethodSlice[];
  paymentStatusBreakdown: PaymentStatusSlice[];
  currency: DashboardCurrency;
}

const METHOD_COLORS: Record<string, string> = {
  Transferencia: "#2563eb",
  Efectivo: "#10b981",
  Tarjeta: "#f59e0b",
  "Sin especificar": "#94a3b8",
};

const STATUS_META: Record<
  "Pagado" | "Parcial" | "Pendiente",
  { dotClass: string; barClass: string; textClass: string }
> = {
  Pagado: {
    dotClass: "bg-emerald-500",
    barClass: "bg-emerald-500",
    textClass: "text-emerald-600 dark:text-emerald-400",
  },
  Parcial: {
    dotClass: "bg-amber-500",
    barClass: "bg-amber-500",
    textClass: "text-amber-600 dark:text-amber-400",
  },
  Pendiente: {
    dotClass: "bg-rose-500",
    barClass: "bg-rose-500",
    textClass: "text-rose-600 dark:text-rose-400",
  },
};

function FinancialTooltip({
  active,
  payload,
  label,
  currency,
  mode,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string; dataKey?: string }>;
  label?: string;
  currency: DashboardCurrency;
  mode: "financial" | "volume";
}) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="rounded-lg border border-border bg-popover/95 px-3 py-2.5 text-xs shadow-lg backdrop-blur-sm">
      <p className="mb-1.5 font-semibold text-foreground">{label}</p>
      <div className="space-y-1">
        {payload.map((entry) => {
          const val = Number(entry.value) || 0;
          const formatted =
            mode === "financial"
              ? formatDashboardCurrency(val, currency)
              : val.toLocaleString("es-AR");
          return (
            <div key={entry.dataKey || entry.name} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color }}
                />
                {entry.name}
              </span>
              <span className="font-semibold tabular-nums text-foreground">{formatted}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DashboardCharts({
  monthlySeries,
  categoryPerformance,
  paymentMethodBreakdown,
  paymentStatusBreakdown,
  currency,
}: DashboardChartsProps) {
  const [chartMode, setChartMode] = useState<"financial" | "volume">("financial");
  const [rightTab, setRightTab] = useState<"methods" | "categories" | "status">("methods");

  const hasMonthlyData = monthlySeries.some(
    (m) => m.committed > 0 || m.collected > 0 || m.reservations > 0
  );
  const totalMethodAmount = paymentMethodBreakdown.reduce((s, item) => s + item.amount, 0);
  const totalSeriesCommitted = monthlySeries.reduce((s, m) => s + m.committed, 0);
  const totalSeriesCollected = monthlySeries.reduce((s, m) => s + m.collected, 0);
  const totalSeriesPax = monthlySeries.reduce((s, m) => s + m.pax, 0);

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* Main Financial / Volume Trend Chart */}
      <section className="xl:col-span-8 rounded-xl border border-border bg-card p-5 flex flex-col justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" />
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                {chartMode === "financial"
                  ? "Evolución de Ventas vs. Cobros"
                  : "Ritmo de Reservas y Pasajeros"}
              </h2>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {chartMode === "financial"
                ? `Últimos ${monthlySeries.length} meses en ${currency} · comprometido, cobrado efectivo y costo base`
                : `Volumen operativo mensual de reservas emitidas y pasajeros transportados`}
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setChartMode("financial")}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition-colors",
                  chartMode === "financial"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Finanzas
              </button>
              <button
                type="button"
                onClick={() => setChartMode("volume")}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition-colors",
                  chartMode === "volume"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Volumen
              </button>
            </div>
            <Link
              href="/admin/dashboard/reports"
              className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors"
            >
              Reportes
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Chart Canvas */}
        <div className="h-[290px] w-full">
          {!hasMonthlyData ? (
            <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-border/80 bg-muted/20 px-6 text-center">
              <BarChart3 className="h-8 w-8 text-muted-foreground/50 mb-2" />
              <p className="text-sm font-medium text-foreground">
                Sin movimientos registrados en {currency}
              </p>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                Cuando cargues reservas o pagos en esta moneda, verás la evolución mensual de ventas, cobros y rentabilidad acá.
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === "financial" ? (
                <ComposedChart
                  data={monthlySeries}
                  margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="dashCommittedGrad" x1="0" y1="0" x2="0" y2="1">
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
                    tick={{ fontSize: 11, fill: "currentColor" }}
                    className="text-muted-foreground"
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={64}
                    tickFormatter={(v) => formatCompactCurrency(Number(v), currency)}
                    tick={{ fontSize: 11, fill: "currentColor" }}
                    className="text-muted-foreground"
                  />
                  <Tooltip
                    content={<FinancialTooltip currency={currency} mode="financial" />}
                  />
                  <Area
                    type="monotone"
                    dataKey="committed"
                    name="Vendido"
                    stroke="#e11d48"
                    strokeWidth={2}
                    fill="url(#dashCommittedGrad)"
                  />
                  <Bar
                    dataKey="collected"
                    name="Cobrado efectivo"
                    fill="#10b981"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                  />
                  <Line
                    type="monotone"
                    dataKey="estimatedCost"
                    name="Costo base"
                    stroke="#64748b"
                    strokeWidth={1.75}
                    strokeDasharray="4 4"
                    dot={false}
                  />
                </ComposedChart>
              ) : (
                <ComposedChart
                  data={monthlySeries}
                  margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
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
                    tick={{ fontSize: 11, fill: "currentColor" }}
                    className="text-muted-foreground"
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={42}
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "currentColor" }}
                    className="text-muted-foreground"
                  />
                  <Tooltip
                    content={<FinancialTooltip currency={currency} mode="volume" />}
                  />
                  <Bar
                    dataKey="pax"
                    name="Pasajeros"
                    fill="#2563eb"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                  />
                  <Line
                    type="monotone"
                    dataKey="reservations"
                    name="Reservas"
                    stroke="#e11d48"
                    strokeWidth={2.2}
                    dot={{ r: 3, fill: "#e11d48" }}
                  />
                </ComposedChart>
              )}
            </ResponsiveContainer>
          )}
        </div>

        {/* Clean Footer Legend + Totals */}
        <div className="mt-4 pt-3.5 border-t border-border flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-muted-foreground">
            {chartMode === "financial" ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-600" />
                  Vendido
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                  Cobrado efectivo
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-3.5 border-t-2 border-dashed border-slate-500" />
                  Costo base
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" />
                  Pasajeros
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-600" />
                  Reservas
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-4 tabular-nums">
            <span className="text-muted-foreground">
              Acumulado:{" "}
              <strong className="text-foreground">
                {chartMode === "financial"
                  ? formatDashboardCurrency(totalSeriesCommitted, currency)
                  : `${totalSeriesPax.toLocaleString("es-AR")} pax`}
              </strong>
            </span>
            {chartMode === "financial" && (
              <span className="text-muted-foreground">
                Cobrado:{" "}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {formatDashboardCurrency(totalSeriesCollected, currency)}
                </strong>
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Right Breakdown Panel: Payment Methods / Categories / Status */}
      <section className="xl:col-span-4 rounded-xl border border-border bg-card p-5 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <PieChartIcon className="h-4 w-4 text-primary" />
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                Desglose Financiero
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-3 rounded-lg border border-border bg-muted/40 p-0.5 text-xs mb-4">
            <button
              type="button"
              onClick={() => setRightTab("methods")}
              className={cn(
                "rounded-md py-1.5 font-medium transition-colors inline-flex items-center justify-center gap-1",
                rightTab === "methods"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <CreditCard className="h-3.5 w-3.5" />
              Pagos
            </button>
            <button
              type="button"
              onClick={() => setRightTab("categories")}
              className={cn(
                "rounded-md py-1.5 font-medium transition-colors inline-flex items-center justify-center gap-1",
                rightTab === "categories"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Layers className="h-3.5 w-3.5" />
              Rubros
            </button>
            <button
              type="button"
              onClick={() => setRightTab("status")}
              className={cn(
                "rounded-md py-1.5 font-medium transition-colors",
                rightTab === "status"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Estados
            </button>
          </div>

          {/* Tab 1: Payment Methods */}
          {rightTab === "methods" && (
            <div>
              {totalMethodAmount === 0 ? (
                <div className="flex h-[240px] flex-col items-center justify-center rounded-lg border border-dashed border-border/80 bg-muted/20 px-4 text-center">
                  <CreditCard className="h-7 w-7 text-muted-foreground/50 mb-2" />
                  <p className="text-sm font-medium text-foreground">Sin cobros registrados</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Al imputar cuotas pagadas verás la proporción entre Transferencia, Efectivo y Tarjeta.
                  </p>
                </div>
              ) : (
                <>
                  <div className="h-[155px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={paymentMethodBreakdown.filter((item) => item.amount > 0)}
                          dataKey="amount"
                          nameKey="method"
                          cx="50%"
                          cy="50%"
                          innerRadius={44}
                          outerRadius={68}
                          paddingAngle={2}
                          stroke="none"
                        >
                          {paymentMethodBreakdown
                            .filter((item) => item.amount > 0)
                            .map((entry) => (
                              <Cell
                                key={entry.method}
                                fill={METHOD_COLORS[entry.method] || "#64748b"}
                              />
                            ))}
                        </Pie>
                        <Tooltip
                          formatter={(value: number) =>
                            formatDashboardCurrency(Number(value) || 0, currency)
                          }
                          contentStyle={{
                            borderRadius: "0.5rem",
                            fontSize: "12px",
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="mt-2 divide-y divide-border/60">
                    {paymentMethodBreakdown.map((slice) => (
                      <div
                        key={slice.method}
                        className="flex items-center justify-between py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{
                              backgroundColor: METHOD_COLORS[slice.method] || "#64748b",
                            }}
                          />
                          <span className="font-medium text-foreground truncate">
                            {slice.method}
                          </span>
                          <span className="text-muted-foreground">({slice.count})</span>
                        </div>
                        <div className="text-right tabular-nums shrink-0">
                          <span className="font-semibold text-foreground">
                            {formatDashboardCurrency(slice.amount, currency)}
                          </span>
                          <span className="ml-2 text-muted-foreground">{slice.sharePct}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Tab 2: Category Profitability */}
          {rightTab === "categories" && (
            <div className="space-y-4">
              {categoryPerformance.map((cat) => {
                const totalAllCat = categoryPerformance.reduce((s, c) => s + c.committed, 0);
                const share =
                  totalAllCat > 0 ? Math.round((cat.committed / totalAllCat) * 100) : 0;
                return (
                  <div key={cat.category} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <div>
                        <span className="font-semibold text-foreground">{cat.label}</span>
                        <span className="ml-2 text-muted-foreground">
                          {cat.tripsCount} viajes · {cat.paxCount} pax
                        </span>
                      </div>
                      <span className="font-semibold tabular-nums text-foreground">
                        {formatDashboardCurrency(cat.committed, currency)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{ width: `${Math.max(share, cat.committed > 0 ? 4 : 0)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                      <span>
                        Cobrado: {formatDashboardCurrency(cat.collected, currency)}
                      </span>
                      <span>
                        {cat.estimatedCost > 0
                          ? `Margen est.: ${cat.marginPct}%`
                          : `${share}% de ventas`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Tab 3: Payment Status Breakdown */}
          {rightTab === "status" && (
            <div className="space-y-4">
              {paymentStatusBreakdown.map((item) => {
                const meta = STATUS_META[item.status];
                return (
                  <div key={item.status} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-2 font-medium text-foreground">
                        <span className={cn("h-2 w-2 rounded-full", meta.dotClass)} />
                        {item.status}
                        <span className="text-muted-foreground font-normal">
                          ({item.count} {item.count === 1 ? "reserva" : "reservas"})
                        </span>
                      </span>
                      <span className={cn("font-semibold tabular-nums", meta.textClass)}>
                        {item.sharePct}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn("h-full rounded-full transition-all", meta.barClass)}
                        style={{ width: `${Math.max(item.sharePct, item.count > 0 ? 4 : 0)}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground tabular-nums text-right">
                      Monto total: {formatDashboardCurrency(item.amount, currency)}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
          <span>Moneda activa: {currency}</span>
          <Link
            href="/admin/dashboard/receipts"
            className="font-medium text-primary hover:underline inline-flex items-center gap-1"
          >
            Ver recibos
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>
    </div>
  );
}

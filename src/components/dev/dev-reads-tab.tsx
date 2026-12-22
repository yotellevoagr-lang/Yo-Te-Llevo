"use client";

import React, { useMemo, useState } from "react";
import {
  Database,
  Download,
  Filter,
  Flame,
  Layers,
  Route,
  Search,
  Trash2,
  Zap,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  clearTelemetryData,
  type FirestoreOpKind,
  type FirestoreTelemetryEvent,
  type TelemetrySummary,
} from "@/lib/dev-telemetry";
import { cn } from "@/lib/utils";

interface DevReadsTabProps {
  events: FirestoreTelemetryEvent[];
  summary: TelemetrySummary;
}

type LogFilter =
  | "all"
  | "network"
  | "cache"
  | "writes"
  | "listeners"
  | "forceRefresh"
  | "errors";

const KIND_LABELS: Record<FirestoreOpKind, { label: string; tone: string }> = {
  network_read: {
    label: "Lectura red",
    tone: "bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25",
  },
  aggregate_read: {
    label: "Conteo",
    tone: "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25",
  },
  cache_hit_ram: {
    label: "Caché RAM",
    tone: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
  },
  cache_hit_ls: {
    label: "Caché LS",
    tone: "bg-teal-500/12 text-teal-700 dark:text-teal-300 border-teal-500/25",
  },
  cache_hit_vault: {
    label: "Bóveda IDB",
    tone: "bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border-cyan-500/25",
  },
  write: {
    label: "Escritura",
    tone: "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25",
  },
  delete: {
    label: "Borrado",
    tone: "bg-orange-500/12 text-orange-700 dark:text-orange-300 border-orange-500/25",
  },
  listener_attach: {
    label: "Listener ON",
    tone: "bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25",
  },
  listener_push: {
    label: "Push vivo",
    tone: "bg-purple-500/12 text-purple-700 dark:text-purple-300 border-purple-500/25",
  },
  listener_detach: {
    label: "Listener OFF",
    tone: "bg-slate-500/12 text-slate-600 dark:text-slate-300 border-slate-500/25",
  },
  error: {
    label: "Error",
    tone: "bg-red-600/15 text-red-700 dark:text-red-300 border-red-600/30",
  },
};

function formatTimeMs(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  const ms = String(d.getMilliseconds()).padStart(3, "0");
  return `${hh}:${mm}:${ss}.${ms}`;
}

export function DevReadsTab({ events, summary }: DevReadsTabProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<LogFilter>("all");
  const [breakdownView, setBreakdownView] = useState<"collection" | "route" | "source">(
    "collection"
  );

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...events]
      .reverse()
      .filter((ev) => {
        if (filter === "network") {
          if (
            ev.kind !== "network_read" &&
            ev.kind !== "aggregate_read" &&
            ev.kind !== "listener_push"
          ) {
            return false;
          }
        } else if (filter === "cache") {
          if (
            ev.kind !== "cache_hit_ram" &&
            ev.kind !== "cache_hit_ls" &&
            ev.kind !== "cache_hit_vault"
          ) {
            return false;
          }
        } else if (filter === "writes") {
          if (ev.kind !== "write" && ev.kind !== "delete") return false;
        } else if (filter === "listeners") {
          if (
            ev.kind !== "listener_attach" &&
            ev.kind !== "listener_push" &&
            ev.kind !== "listener_detach"
          ) {
            return false;
          }
        } else if (filter === "forceRefresh") {
          if (!ev.forceRefresh) return false;
        } else if (filter === "errors") {
          if (ev.kind !== "error") return false;
        }

        if (!q) return true;
        return (
          ev.collection.toLowerCase().includes(q) ||
          (ev.docId || "").toLowerCase().includes(q) ||
          ev.source.toLowerCase().includes(q) ||
          ev.route.toLowerCase().includes(q) ||
          (ev.callerHint || "").toLowerCase().includes(q) ||
          (ev.errorMessage || "").toLowerCase().includes(q)
        );
      });
  }, [events, search, filter]);

  const maxCollectionReads = Math.max(
    1,
    ...summary.byCollection.map((c) => c.billedReads)
  );
  const maxRouteReads = Math.max(1, ...summary.byRoute.map((r) => r.billedReads));
  const maxSourceReads = Math.max(1, ...summary.bySource.map((s) => s.billedReads));

  const exportJson = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            summary,
            events: filteredEvents,
          },
          null,
          2
        ),
      ],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ytl-firestore-reads-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Breakdown Card: Where do reads come from? */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Database className="w-4 h-4 text-primary" />
                ¿De dónde salen las lecturas?
              </CardTitle>
              <CardDescription className="text-xs">
                Desglose exacto de lecturas facturadas por colección, pantalla y función origen.
              </CardDescription>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/70 self-start">
              <button
                type="button"
                onClick={() => setBreakdownView("collection")}
                className={cn(
                  "px-2.5 py-1 text-xs font-medium rounded-md transition-colors inline-flex items-center gap-1.5",
                  breakdownView === "collection"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Layers className="w-3.5 h-3.5" />
                Colecciones ({summary.byCollection.length})
              </button>
              <button
                type="button"
                onClick={() => setBreakdownView("route")}
                className={cn(
                  "px-2.5 py-1 text-xs font-medium rounded-md transition-colors inline-flex items-center gap-1.5",
                  breakdownView === "route"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Route className="w-3.5 h-3.5" />
                Rutas ({summary.byRoute.length})
              </button>
              <button
                type="button"
                onClick={() => setBreakdownView("source")}
                className={cn(
                  "px-2.5 py-1 text-xs font-medium rounded-md transition-colors inline-flex items-center gap-1.5",
                  breakdownView === "source"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Zap className="w-3.5 h-3.5" />
                Funciones ({summary.bySource.length})
              </button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {breakdownView === "collection" && (
            <div className="overflow-x-auto">
              {summary.byCollection.length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  Todavía no se registraron lecturas en esta sesión. Navegá por el sitio para ver el desglose en vivo.
                </p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-muted-foreground text-left">
                      <th className="py-2 pr-3 font-medium">Colección</th>
                      <th className="py-2 px-2 font-medium text-right">Lecturas</th>
                      <th className="py-2 px-2 font-medium text-right">Llamadas red</th>
                      <th className="py-2 px-2 font-medium text-right">Hits caché</th>
                      <th className="py-2 px-2 font-medium text-right">Ahorradas</th>
                      <th className="py-2 px-2 font-medium text-right">forceRefresh</th>
                      <th className="py-2 px-2 font-medium text-right">Latencia</th>
                      <th className="py-2 pl-2 font-medium text-right">Escrituras</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 tabular-nums">
                    {summary.byCollection.map((row) => {
                      const pct = Math.min(
                        100,
                        Math.round((row.billedReads / maxCollectionReads) * 100)
                      );
                      return (
                        <tr key={row.collection} className="hover:bg-muted/35">
                          <td className="py-2 pr-3">
                            <div className="font-mono font-medium text-foreground">
                              {row.collection}
                            </div>
                            <div className="h-1.5 w-36 bg-muted rounded-full overflow-hidden mt-1">
                              <div
                                className="h-full bg-primary rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>
                          <td className="py-2 px-2 text-right font-semibold">
                            {row.billedReads.toLocaleString("es-AR")}
                          </td>
                          <td className="py-2 px-2 text-right text-muted-foreground">
                            {row.networkCalls}
                          </td>
                          <td className="py-2 px-2 text-right text-emerald-600 dark:text-emerald-400 font-medium">
                            {row.cacheHits}
                          </td>
                          <td className="py-2 px-2 text-right text-emerald-600 dark:text-emerald-400">
                            +{row.savedReadsEstimate.toLocaleString("es-AR")}
                          </td>
                          <td className="py-2 px-2 text-right">
                            {row.forceRefreshCalls > 0 ? (
                              <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400 font-semibold">
                                <Flame className="w-3 h-3" />
                                {row.forceRefreshCalls}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">0</span>
                            )}
                          </td>
                          <td className="py-2 px-2 text-right text-muted-foreground">
                            {row.avgDurationMs > 0 ? `${row.avgDurationMs}ms` : "—"}
                          </td>
                          <td className="py-2 pl-2 text-right text-indigo-600 dark:text-indigo-400">
                            {row.billedWrites}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {breakdownView === "route" && (
            <div className="overflow-x-auto">
              {summary.byRoute.length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  Sin datos por ruta todavía.
                </p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-muted-foreground text-left">
                      <th className="py-2 pr-3 font-medium">Ruta / Pantalla</th>
                      <th className="py-2 px-2 font-medium text-right">Lecturas</th>
                      <th className="py-2 px-2 font-medium text-right">Red</th>
                      <th className="py-2 px-2 font-medium text-right">Caché</th>
                      <th className="py-2 px-2 font-medium text-right">Escrituras</th>
                      <th className="py-2 pl-2 font-medium text-right">Problemas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 tabular-nums">
                    {summary.byRoute.map((row) => {
                      const pct = Math.min(
                        100,
                        Math.round((row.billedReads / maxRouteReads) * 100)
                      );
                      return (
                        <tr key={row.route} className="hover:bg-muted/35">
                          <td className="py-2 pr-3">
                            <div className="font-mono text-foreground">{row.route}</div>
                            <div className="h-1.5 w-40 bg-muted rounded-full overflow-hidden mt-1">
                              <div
                                className="h-full bg-primary rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>
                          <td className="py-2 px-2 text-right font-semibold">
                            {row.billedReads.toLocaleString("es-AR")}
                          </td>
                          <td className="py-2 px-2 text-right text-muted-foreground">
                            {row.networkCalls}
                          </td>
                          <td className="py-2 px-2 text-right text-emerald-600 dark:text-emerald-400">
                            {row.cacheHits}
                          </td>
                          <td className="py-2 px-2 text-right text-indigo-600 dark:text-indigo-400">
                            {row.billedWrites}
                          </td>
                          <td className="py-2 pl-2 text-right">
                            {row.issues > 0 ? (
                              <span className="text-red-600 dark:text-red-400 font-semibold">
                                {row.issues}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">0</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {breakdownView === "source" && (
            <div className="overflow-x-auto">
              {summary.bySource.length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  Sin datos por función origen todavía.
                </p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-muted-foreground text-left">
                      <th className="py-2 pr-3 font-medium">Función → Colección</th>
                      <th className="py-2 px-2 font-medium text-right">Lecturas</th>
                      <th className="py-2 px-2 font-medium text-right">Red</th>
                      <th className="py-2 px-2 font-medium text-right">Caché</th>
                      <th className="py-2 px-2 font-medium text-right">forceRefresh</th>
                      <th className="py-2 pl-2 font-medium text-right">Promedio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 tabular-nums">
                    {summary.bySource.map((row) => {
                      const pct = Math.min(
                        100,
                        Math.round((row.billedReads / maxSourceReads) * 100)
                      );
                      return (
                        <tr
                          key={`${row.source}_${row.collection}`}
                          className="hover:bg-muted/35"
                        >
                          <td className="py-2 pr-3">
                            <div className="font-mono text-foreground">
                              {row.source}{" "}
                              <span className="text-muted-foreground">
                                ({row.collection})
                              </span>
                            </div>
                            <div className="h-1.5 w-40 bg-muted rounded-full overflow-hidden mt-1">
                              <div
                                className="h-full bg-primary rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>
                          <td className="py-2 px-2 text-right font-semibold">
                            {row.billedReads.toLocaleString("es-AR")}
                          </td>
                          <td className="py-2 px-2 text-right text-muted-foreground">
                            {row.networkCalls}
                          </td>
                          <td className="py-2 px-2 text-right text-emerald-600 dark:text-emerald-400">
                            {row.cacheHits}
                          </td>
                          <td className="py-2 px-2 text-right text-amber-600 dark:text-amber-400">
                            {row.forceRefreshCalls}
                          </td>
                          <td className="py-2 pl-2 text-right text-muted-foreground">
                            {row.avgDurationMs > 0 ? `${row.avgDurationMs}ms` : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Detailed Chronological Operations Log */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Filter className="w-4 h-4 text-primary" />
                Registro detallado de operaciones ({filteredEvents.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Historial cronológico exacto con hora, colección, documento, ruta, componente origen y lecturas facturadas.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="h-8 text-xs" onClick={exportJson}>
                <Download className="w-3.5 h-3.5 mr-1.5" />
                Exportar JSON
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs text-destructive hover:text-destructive"
                onClick={() => clearTelemetryData("firestore")}
              >
                <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                Limpiar
              </Button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrar por colección, ruta, función, docId o archivo..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  ["all", "Todos"],
                  ["network", "Red"],
                  ["cache", "Caché"],
                  ["writes", "Escrituras"],
                  ["listeners", "Listeners"],
                  ["forceRefresh", "forceRefresh"],
                  ["errors", "Errores"],
                ] as [LogFilter, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-xs font-medium border transition-colors",
                    filter === id
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background text-muted-foreground border-border hover:text-foreground"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="max-h-[460px] overflow-auto rounded-lg border border-border/70">
            {filteredEvents.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No hay operaciones que coincidan con este filtro.
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-muted/90 backdrop-blur-sm border-b z-10">
                  <tr className="text-left text-muted-foreground">
                    <th className="py-2 px-2.5 font-medium">Hora</th>
                    <th className="py-2 px-2 font-medium">Tipo</th>
                    <th className="py-2 px-2 font-medium">Colección / Doc</th>
                    <th className="py-2 px-2 font-medium text-right">Lect.</th>
                    <th className="py-2 px-2 font-medium text-right">ms</th>
                    <th className="py-2 px-2 font-medium">Ruta</th>
                    <th className="py-2 px-2.5 font-medium">Origen / Caller</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50 font-mono text-[11px] tabular-nums">
                  {filteredEvents.slice(0, 250).map((ev) => {
                    const meta = KIND_LABELS[ev.kind];
                    return (
                      <tr key={ev.id} className="hover:bg-muted/35 align-top">
                        <td className="py-1.5 px-2.5 text-muted-foreground whitespace-nowrap">
                          {formatTimeMs(ev.ts)}
                        </td>
                        <td className="py-1.5 px-2 whitespace-nowrap">
                          <span
                            className={cn(
                              "inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-sans font-medium",
                              meta.tone
                            )}
                          >
                            {meta.label}
                          </span>
                          {ev.forceRefresh && (
                            <Badge
                              variant="outline"
                              className="ml-1 px-1 py-0 text-[9px] font-sans border-amber-500/40 text-amber-600 dark:text-amber-400"
                            >
                              force
                            </Badge>
                          )}
                        </td>
                        <td className="py-1.5 px-2">
                          <span className="font-semibold text-foreground">
                            {ev.collection}
                          </span>
                          {ev.docId && (
                            <span className="text-muted-foreground">/{ev.docId}</span>
                          )}
                          {ev.errorMessage && (
                            <div className="text-red-600 dark:text-red-400 font-sans text-[11px] mt-0.5">
                              {ev.errorMessage}
                            </div>
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-right whitespace-nowrap">
                          {ev.billedReads > 0 ? (
                            <span className="font-bold text-rose-600 dark:text-rose-400">
                              +{ev.billedReads}
                            </span>
                          ) : ev.billedWrites > 0 ? (
                            <span className="font-bold text-indigo-600 dark:text-indigo-400">
                              W:{ev.billedWrites}
                            </span>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              0 ({ev.docCount})
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-right text-muted-foreground whitespace-nowrap">
                          {ev.durationMs > 0 ? ev.durationMs : "—"}
                        </td>
                        <td className="py-1.5 px-2 text-muted-foreground max-w-[160px] truncate">
                          {ev.route}
                        </td>
                        <td className="py-1.5 px-2.5 text-muted-foreground max-w-[240px] truncate">
                          <span className="text-foreground/85">{ev.source}</span>
                          {ev.callerHint && (
                            <span className="block text-[10px] text-muted-foreground/80 truncate">
                              {ev.callerHint}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

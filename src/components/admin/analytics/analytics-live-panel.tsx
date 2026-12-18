"use client";

import React, { useMemo, useState } from "react";
import {
  Clock,
  Monitor,
  Radio,
  Search,
  Smartphone,
  Tablet,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import type { PageViewData, PresenceData } from "@/lib/analytics-service";
import type { Tour } from "@/lib/types";
import {
  getFriendlyPathLabel,
  getRoleLabelEs,
  isAdminPath,
  parseDeviceType,
  toAnalyticsDate,
} from "@/lib/analytics-utils";

interface AnalyticsLivePanelProps {
  activeUsers: PresenceData[];
  recentViews: PageViewData[];
  toursById: Map<string, Tour>;
  includeAdminTraffic: boolean;
  onCleanupPresence: () => Promise<void>;
  isCleaningUp: boolean;
}

function formatRelativeSeconds(date: Date | null, nowMs: number): string {
  if (!date) return "—";
  const diffSec = Math.max(0, Math.floor((nowMs - date.getTime()) / 1000));
  if (diffSec < 15) return "Ahora";
  if (diffSec < 60) return `Hace ${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `Hace ${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `Hace ${hrs}h`;
}

function DeviceIcon({ type, userAgent }: { type?: string; userAgent?: string }) {
  const resolved = type || parseDeviceType(userAgent);
  if (resolved === "mobile") {
    return <Smartphone className="h-3.5 w-3.5 text-muted-foreground shrink-0" />;
  }
  if (resolved === "tablet") {
    return <Tablet className="h-3.5 w-3.5 text-muted-foreground shrink-0" />;
  }
  return <Monitor className="h-3.5 w-3.5 text-muted-foreground shrink-0" />;
}

export function AnalyticsLivePanel({
  activeUsers,
  recentViews,
  toursById,
  includeAdminTraffic,
  onCleanupPresence,
  isCleaningUp,
}: AnalyticsLivePanelProps) {
  const [streamQuery, setStreamQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "visitor" | "passenger" | "staff">("all");
  const nowMs = Date.now();

  const filteredActiveUsers = useMemo(() => {
    const cutoff = nowMs - 5 * 60 * 1000;
    return activeUsers.filter((u) => {
      const dt = toAnalyticsDate(u.lastSeen);
      if (dt && dt.getTime() < cutoff) return false;
      if (
        !includeAdminTraffic &&
        (u.role === "admin" || u.role === "employee" || isAdminPath(u.path))
      ) {
        return false;
      }
      return true;
    });
  }, [activeUsers, includeAdminTraffic, nowMs]);

  const filteredStream = useMemo(() => {
    const q = streamQuery.trim().toLowerCase();
    return recentViews.filter((v) => {
      const isStaff = v.role === "admin" || v.role === "employee" || isAdminPath(v.path);
      if (!includeAdminTraffic && isStaff) return false;
      if (roleFilter === "visitor" && (v.role || "visitor") !== "visitor") return false;
      if (roleFilter === "passenger" && v.role !== "passenger") return false;
      if (roleFilter === "staff" && !isStaff) return false;
      if (q) {
        const label = getFriendlyPathLabel(v.path, toursById).toLowerCase();
        const path = (v.path || "").toLowerCase();
        const src = (v.source || "").toLowerCase();
        if (!label.includes(q) && !path.includes(q) && !src.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [recentViews, includeAdminTraffic, roleFilter, streamQuery, toursById]);

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* Live Active Users Monitor */}
      <section className="xl:col-span-5 rounded-xl border border-border bg-card overflow-hidden flex flex-col">
        <div className="p-5 pb-3.5 border-b border-border flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
              </span>
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                En Vivo ({filteredActiveUsers.length})
              </h2>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Sesiones activas en los últimos 5 minutos
              {!includeAdminTraffic && " · solo visitantes y pasajeros"}
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs text-muted-foreground gap-1.5"
            onClick={onCleanupPresence}
            disabled={isCleaningUp}
            title="Eliminar registros antiguos de sesiones inactivas"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Limpiar
          </Button>
        </div>

        <div className="p-4 flex-1">
          {filteredActiveUsers.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <Radio className="h-7 w-7 text-muted-foreground/45 mb-2" />
              <p className="text-sm font-medium text-foreground">
                Sin sesiones activas en esta vista
              </p>
              <p className="text-xs text-muted-foreground mt-1 max-w-xs">
                {!includeAdminTraffic && activeUsers.length > 0
                  ? `Hay ${activeUsers.length} sesión(es) internas del equipo activas. Cambiá el filtro superior a “Todo (+ Admin)” para verlas.`
                  : "Cuando alguien navegue el sitio aparecerá aquí automáticamente."}
              </p>
            </div>
          ) : (
            <ScrollArea className="h-[310px] pr-2">
              <div className="divide-y divide-border/70">
                {filteredActiveUsers.map((u) => {
                  const lastSeen = toAnalyticsDate(u.lastSeen);
                  return (
                    <div
                      key={u.sessionId}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="mt-0.5">
                          <DeviceIcon type={u.deviceType} userAgent={u.userAgent} />
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground truncate">
                            {getFriendlyPathLabel(u.path, toursById)}
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                            {getRoleLabelEs(u.role)}
                            {u.source ? ` · ${u.source}` : ""}
                            {u.browser ? ` · ${u.browser}` : ""}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatRelativeSeconds(lastSeen, nowMs)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          )}
        </div>
      </section>

      {/* Real-time Page View Stream */}
      <section className="xl:col-span-7 rounded-xl border border-border bg-card overflow-hidden flex flex-col">
        <div className="p-5 pb-3.5 border-b border-border flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary" />
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                Actividad Reciente en Tiempo Real
              </h2>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Últimos eventos registrados ({filteredStream.length} mostrados)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-44">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={streamQuery}
                onChange={(e) => setStreamQuery(e.target.value)}
                placeholder="Filtrar ruta o canal..."
                className="h-8 pl-8 pr-7 text-xs"
              />
              {streamQuery && (
                <button
                  type="button"
                  onClick={() => setStreamQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-[11px]">
              {(
                [
                  { id: "all", label: "Todos" },
                  { id: "visitor", label: "Visitantes" },
                  { id: "passenger", label: "Pasajeros" },
                  ...(includeAdminTraffic ? [{ id: "staff" as const, label: "Equipo" }] : []),
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRoleFilter(tab.id)}
                  className={cn(
                    "rounded-md px-2 py-1 font-medium transition-colors",
                    roleFilter === tab.id
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="p-4 flex-1">
          {filteredStream.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <Clock className="h-7 w-7 text-muted-foreground/45 mb-2" />
              <p className="text-sm font-medium text-foreground">
                Sin eventos que coincidan con el filtro
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Probá limpiando la búsqueda o cambiando la vista de audiencia.
              </p>
            </div>
          ) : (
            <ScrollArea className="h-[310px] pr-2">
              <div className="divide-y divide-border/70">
                {filteredStream.map((v) => {
                  const ts = toAnalyticsDate(v.timestamp);
                  const isBooking = (v.path || "").startsWith("/booking/");
                  return (
                    <div
                      key={v.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="mt-0.5">
                          <DeviceIcon type={v.deviceType} />
                        </div>
                        <div className="min-w-0">
                          <p
                            className={cn(
                              "font-semibold truncate",
                              isBooking
                                ? "text-primary"
                                : "text-foreground"
                            )}
                          >
                            {getFriendlyPathLabel(v.path, toursById)}
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                            {getRoleLabelEs(v.role)}
                            {v.source ? ` · ${v.source}` : ""}
                            {v.browser ? ` · ${v.browser}` : ""}
                            <span className="ml-1.5 font-mono opacity-75">{v.path}</span>
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                        {ts
                          ? ts.toLocaleString("es-AR", {
                              day: "2-digit",
                              month: "2-digit",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "—"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          )}
        </div>
      </section>
    </div>
  );
}

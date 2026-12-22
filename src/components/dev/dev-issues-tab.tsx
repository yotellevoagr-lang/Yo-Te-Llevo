"use client";

import React, { useMemo, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Globe,
  Search,
  Trash2,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import {
  clearTelemetryData,
  type RuntimeIssueEvent,
  type RuntimeIssueSeverity,
  type TelemetrySummary,
} from "@/lib/dev-telemetry";
import { cn } from "@/lib/utils";

interface DevIssuesTabProps {
  issues: RuntimeIssueEvent[];
  summary: TelemetrySummary;
}

const SEVERITY_META: Record<
  RuntimeIssueSeverity,
  { label: string; tone: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  error: {
    label: "Error",
    tone: "bg-red-500/12 text-red-700 dark:text-red-300 border-red-500/30",
    Icon: AlertOctagon,
  },
  network: {
    label: "HTTP / Red",
    tone: "bg-orange-500/12 text-orange-700 dark:text-orange-300 border-orange-500/30",
    Icon: Globe,
  },
  slow: {
    label: "Lenta",
    tone: "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30",
    Icon: Clock,
  },
  warning: {
    label: "Advertencia",
    tone: "bg-yellow-500/12 text-yellow-700 dark:text-yellow-300 border-yellow-500/30",
    Icon: AlertTriangle,
  },
};

export function DevIssuesTab({ issues, summary }: DevIssuesTabProps) {
  const { toast } = useToast();
  const [severityFilter, setSeverityFilter] = useState<"all" | RuntimeIssueSeverity>("all");
  const [queryText, setQueryText] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return [...issues]
      .reverse()
      .filter((item) => {
        if (severityFilter !== "all" && item.severity !== severityFilter) return false;
        if (!q) return true;
        return (
          item.message.toLowerCase().includes(q) ||
          item.route.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          (item.source || "").toLowerCase().includes(q)
        );
      });
  }, [issues, severityFilter, queryText]);

  const copyDiagnosticReport = async () => {
    try {
      const payload = JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
          online: typeof navigator !== "undefined" ? navigator.onLine : true,
          summary: {
            billedReadsToday: summary.billedReadsToday,
            cacheHitRatioPercent: summary.cacheHitRatioPercent,
            totalErrors: summary.totalErrors,
            totalNetworkErrors: summary.totalNetworkErrors,
            totalSlowOps: summary.totalSlowOps,
            findings: summary.findings,
          },
          recentIssues: filtered.slice(0, 60),
        },
        null,
        2
      );
      await navigator.clipboard.writeText(payload);
      toast({
        title: "Reporte copiado",
        description: "Se copió el diagnóstico completo al portapapeles.",
      });
    } catch {
      toast({
        title: "No se pudo copiar",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <AlertOctagon className="w-4 h-4 text-primary" />
                Problemas, errores y alertas en tiempo real ({filtered.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Captura pasiva de excepciones JS, promesas rechazadas, errores de consola, fallos HTTP (4xx/5xx), errores Firestore y operaciones lentas.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="h-8 text-xs" onClick={copyDiagnosticReport}>
                <Copy className="w-3.5 h-3.5 mr-1.5" />
                Copiar reporte
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs text-destructive hover:text-destructive"
                onClick={() => clearTelemetryData("issues")}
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
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Buscar por mensaje, URL, ruta o categoría..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  ["all", `Todos (${issues.length})`],
                  ["error", `Errores (${summary.totalErrors})`],
                  ["network", `Red (${summary.totalNetworkErrors})`],
                  ["slow", `Lentas (${summary.totalSlowOps})`],
                  ["warning", `Avisos (${summary.totalWarnings})`],
                ] as ["all" | RuntimeIssueSeverity, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSeverityFilter(id)}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-xs font-medium border transition-colors",
                    severityFilter === id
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
          {filtered.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500/70" />
              <p className="text-sm font-medium">Sin problemas registrados</p>
              <p className="text-xs text-muted-foreground">
                No se detectaron errores, fallos HTTP ni advertencias en esta categoría.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/60 border rounded-lg max-h-[520px] overflow-auto">
              {filtered.map((item) => {
                const meta = SEVERITY_META[item.severity];
                const Icon = meta.Icon;
                const isExpanded = expandedId === item.id;
                return (
                  <div key={item.id} className="p-3 hover:bg-muted/25 space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2 min-w-0">
                        <span
                          className={cn(
                            "mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium shrink-0",
                            meta.tone
                          )}
                        >
                          <Icon className="w-3 h-3" />
                          {meta.label}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-mono text-foreground break-words">
                            {item.message}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-muted-foreground font-mono">
                            <span>{new Date(item.ts).toLocaleTimeString("es-AR")}</span>
                            <span>·</span>
                            <span>{item.route}</span>
                            <span>·</span>
                            <Badge variant="outline" className="text-[10px] font-sans py-0 px-1.5">
                              {item.category}
                            </Badge>
                            {item.statusCode && (
                              <Badge variant="destructive" className="text-[10px] py-0 px-1.5">
                                HTTP {item.statusCode}
                              </Badge>
                            )}
                            {item.durationMs !== undefined && item.durationMs > 0 && (
                              <span>{item.durationMs}ms</span>
                            )}
                          </div>
                        </div>
                      </div>
                      {(item.stack || item.source) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[11px] shrink-0"
                          onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        >
                          {isExpanded ? "Ocultar" : "Detalle"}
                        </Button>
                      )}
                    </div>

                    {isExpanded && (
                      <div className="mt-2 p-2.5 rounded-md bg-muted/60 border text-[11px] font-mono space-y-1 overflow-x-auto">
                        {item.source && (
                          <p className="text-muted-foreground">
                            <span className="font-semibold text-foreground">Fuente:</span>{" "}
                            {item.source}
                          </p>
                        )}
                        {item.stack && (
                          <pre className="whitespace-pre-wrap text-[10px] text-muted-foreground leading-relaxed">
                            {item.stack}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

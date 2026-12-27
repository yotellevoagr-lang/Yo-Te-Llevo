"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Database,
  HardDrive,
  Info,
  Radio,
  RefreshCw,
  Server,
  Settings2,
  Shield,
  Terminal,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  clearInMemoryDevSession,
  getInMemoryDevSession,
} from "@/lib/dev-panel-shortcut";
import {
  computeTelemetrySummary,
  getTelemetrySnapshot,
  subscribeDevTelemetry,
  type ActiveListenerInfo,
  type FirestoreTelemetryEvent,
  type RuntimeIssueEvent,
} from "@/lib/dev-telemetry";
import { DevReadsTab } from "@/components/dev/dev-reads-tab";
import { DevIssuesTab } from "@/components/dev/dev-issues-tab";
import { DevStorageTab } from "@/components/dev/dev-storage-tab";
import { DevSecurityFlagsTab } from "@/components/dev/dev-security-flags-tab";
import { auth } from "@/lib/firebase";
import { cn } from "@/lib/utils";

type DevTab = "overview" | "reads" | "issues" | "storage" | "settings";

interface ServerDiagnosticsPayload {
  timestamp: string;
  server: {
    nodeVersion: string;
    platform: string;
    arch: string;
    nodeEnv: string;
    uptimeSeconds: number;
    memoryMb: {
      rss: number;
      heapUsed: number;
      heapTotal: number;
      external: number;
    };
  };
  firebase: {
    projectId: string;
    databaseId: string;
    authDomain: string;
    hasMeasurementId: boolean;
  };
  integrations: {
    firebaseAdminSdk: boolean;
    geminiApi: boolean;
    arcaCredentials: boolean;
    whatsappCloudApi: boolean;
    resendEmail: boolean;
    brevoEmail: boolean;
    devPasswordEnvOverride: boolean;
  };
  architecture: {
    cacheTtlMinutes: {
      ramFresh: number;
      localStorageFresh: number;
      swrWindow: number;
    };
    offlineVaultCollections: {
      adminCount: number;
      companyPcCount: number;
    };
    knownListeners: Array<{
      name: string;
      route: string;
      bound: string;
    }>;
  };
}

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export default function DevPanelPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<DevTab>("overview");
  const [events, setEvents] = useState<FirestoreTelemetryEvent[]>([]);
  const [issues, setIssues] = useState<RuntimeIssueEvent[]>([]);
  const [listeners, setListeners] = useState<ActiveListenerInfo[]>([]);
  const [sessionStart, setSessionStart] = useState<number>(Date.now());
  const [serverDiag, setServerDiag] = useState<ServerDiagnosticsPayload | null>(null);
  const [loadingServer, setLoadingServer] = useState(false);

  const syncTelemetry = useCallback(() => {
    const snap = getTelemetrySnapshot();
    setEvents(snap.firestoreEvents);
    setIssues(snap.runtimeIssues);
    setListeners(snap.activeListeners);
    setSessionStart(snap.sessionStartedAt);
  }, []);

  const loadServerDiagnostics = useCallback(async () => {
    const session = getInMemoryDevSession();
    if (!session?.token) return;
    setLoadingServer(true);
    try {
      const idToken = await auth.currentUser?.getIdToken().catch(() => null);
      const res = await fetch("/api/dev-panel/diagnostics", {
        method: "GET",
        headers: {
          "X-Dev-Session": session.token,
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as ServerDiagnosticsPayload;
        setServerDiag(data);
      }
    } catch {
      // ignore offline server diagnostics error
    } finally {
      setLoadingServer(false);
    }
  }, []);

  useEffect(() => {
    syncTelemetry();
    const unsub = subscribeDevTelemetry(syncTelemetry);
    loadServerDiagnostics();
    return () => unsub();
  }, [syncTelemetry, loadServerDiagnostics]);

  const summary = useMemo(
    () => computeTelemetrySummary(events, issues, listeners, Date.now(), sessionStart),
    [events, issues, listeners, sessionStart]
  );

  const handleExit = () => {
    clearInMemoryDevSession();
    router.replace("/admin/dashboard/settings");
  };

  const quotaTone =
    summary.quotaReadPercent >= 80
      ? "bg-red-600"
      : summary.quotaReadPercent >= 45
      ? "bg-amber-500"
      : "bg-emerald-500";

  const totalProblems =
    summary.totalErrors + summary.totalNetworkErrors + summary.totalSlowOps;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
            <Terminal className="w-5 h-5 text-primary" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight">
                Consola de Programador
              </h1>
              <Badge variant="outline" className="text-[10px] font-mono">
                Privado
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Telemetría en vivo de Firestore, diagnóstico de errores, rendimiento, PWA y servidor.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => {
              syncTelemetry();
              loadServerDiagnostics();
            }}
            disabled={loadingServer}
          >
            <RefreshCw
              className={cn("w-3.5 h-3.5 mr-1.5", loadingServer && "animate-spin")}
            />
            Actualizar
          </Button>
          <Button variant="outline" size="sm" className="h-8 text-xs" onClick={handleExit}>
            <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
            Bloquear y salir
          </Button>
        </div>
      </div>

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <Card>
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Lecturas Firestore (hoy)</span>
              <Database className="w-4 h-4 text-primary" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold">
                {summary.billedReadsToday.toLocaleString("es-AR")}
              </span>
              <span className="text-xs text-muted-foreground font-mono">
                / 50.000 ({summary.quotaReadPercent}%)
              </span>
            </div>
            <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
              <div
                className={cn("h-full rounded-full transition-all", quotaTone)}
                style={{ width: `${Math.min(100, Math.max(1, summary.quotaReadPercent))}%` }}
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              Última hora: <strong className="text-foreground">{summary.billedReadsLastHour}</strong> · Ritmo:{" "}
              <strong className="text-foreground">{summary.readsPerMinuteRecent}/min</strong>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Eficiencia de Caché</span>
              <Zap className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {summary.cacheHitRatioPercent}%
              </span>
              <span className="text-xs text-muted-foreground">
                {summary.cacheHitsTotal} hits
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Lecturas ahorradas:{" "}
              <strong className="text-emerald-600 dark:text-emerald-400">
                ~{summary.estimatedReadsSavedByCache.toLocaleString("es-AR")}
              </strong>{" "}
              (0 costo)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Escrituras y Listeners</span>
              <Radio className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold">
                {summary.billedWritesToday.toLocaleString("es-AR")}
              </span>
              <span className="text-xs text-muted-foreground">
                escrituras hoy
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Listeners en vivo activos:{" "}
              <strong className="text-foreground">{listeners.length}</strong> · Sesión:{" "}
              <strong className="text-foreground">{summary.billedWritesSession}</strong> W
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Problemas detectados</span>
              <AlertOctagon
                className={cn(
                  "w-4 h-4",
                  summary.totalErrors > 0
                    ? "text-red-500"
                    : totalProblems > 0
                    ? "text-amber-500"
                    : "text-emerald-500"
                )}
              />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span
                className={cn(
                  "text-2xl font-bold",
                  summary.totalErrors > 0 && "text-red-600 dark:text-red-400"
                )}
              >
                {totalProblems}
              </span>
              <span className="text-xs text-muted-foreground">
                {summary.totalWarnings} avisos
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Errores: <strong>{summary.totalErrors}</strong> · HTTP:{" "}
              <strong>{summary.totalNetworkErrors}</strong> · Lentas:{" "}
              <strong>{summary.totalSlowOps}</strong>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b">
        {(
          [
            { id: "overview", label: "Resumen y Salud", Icon: Activity },
            {
              id: "reads",
              label: `Lecturas Firestore (${events.length})`,
              Icon: Database,
            },
            {
              id: "issues",
              label: `Problemas (${issues.length})`,
              Icon: AlertOctagon,
            },
            { id: "storage", label: "Caché, PWA y Storage", Icon: HardDrive },
            { id: "settings", label: "Módulos y Clave", Icon: Settings2 },
          ] as { id: DevTab; label: string; Icon: React.ComponentType<{ className?: string }> }[]
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors whitespace-nowrap",
              activeTab === id
                ? "border-primary text-foreground bg-muted/40"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/20"
            )}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === "overview" && (
        <div className="space-y-5">
          {/* Automated Diagnostic Findings */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Shield className="w-4 h-4 text-primary" />
                Diagnóstico automático del sistema
              </CardTitle>
              <CardDescription className="text-xs">
                Evaluación en tiempo real sobre cuota de Firestore, patrones de caché, listeners y errores.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {summary.findings.map((finding) => {
                const isCritical = finding.severity === "critical";
                const isWarn = finding.severity === "warning";
                const Icon = isCritical
                  ? AlertOctagon
                  : isWarn
                  ? AlertTriangle
                  : finding.id === "all_healthy"
                  ? CheckCircle2
                  : Info;
                return (
                  <div
                    key={finding.id}
                    className={cn(
                      "p-3 rounded-lg border flex items-start gap-3 text-xs",
                      isCritical
                        ? "border-red-500/35 bg-red-500/8"
                        : isWarn
                        ? "border-amber-500/35 bg-amber-500/8"
                        : "border-border bg-muted/25"
                    )}
                  >
                    <Icon
                      className={cn(
                        "w-4 h-4 shrink-0 mt-0.5",
                        isCritical
                          ? "text-red-600 dark:text-red-400"
                          : isWarn
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-emerald-600 dark:text-emerald-400"
                      )}
                    />
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-semibold text-foreground">{finding.title}</p>
                      <p className="text-muted-foreground">{finding.detail}</p>
                      <p className="text-foreground/80 pt-0.5">
                        <span className="font-medium">Acción:</span> {finding.recommendation}
                      </p>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Live Server & Integrations Health */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Server className="w-4 h-4 text-primary" />
                  Servidor, Firebase e Integraciones
                </CardTitle>
                <CardDescription className="text-xs">
                  Estado real del backend Next.js y variables configuradas (sin exponer claves).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {!serverDiag ? (
                  <p className="text-muted-foreground py-4 text-center">
                    {loadingServer
                      ? "Consultando servidor..."
                      : "Sin datos del servidor (verificá conexión)."}
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
                      <div className="p-2.5 rounded-md bg-muted/35 border">
                        <span className="text-[10px] text-muted-foreground block font-sans">
                          Node / Entorno
                        </span>
                        <span className="font-semibold">
                          {serverDiag.server.nodeVersion} · {serverDiag.server.nodeEnv}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-md bg-muted/35 border">
                        <span className="text-[10px] text-muted-foreground block font-sans">
                          Uptime / RAM RSS
                        </span>
                        <span className="font-semibold">
                          {formatUptime(serverDiag.server.uptimeSeconds)} ·{" "}
                          {serverDiag.server.memoryMb.rss} MB
                        </span>
                      </div>
                      <div className="p-2.5 rounded-md bg-muted/35 border">
                        <span className="text-[10px] text-muted-foreground block font-sans">
                          Proyecto Firebase
                        </span>
                        <span className="font-semibold truncate block">
                          {serverDiag.firebase.projectId}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-md bg-muted/35 border">
                        <span className="text-[10px] text-muted-foreground block font-sans">
                          TTLs Caché (RAM / LS / SWR)
                        </span>
                        <span className="font-semibold">
                          {serverDiag.architecture.cacheTtlMinutes.ramFresh}m /{" "}
                          {serverDiag.architecture.cacheTtlMinutes.localStorageFresh}m /{" "}
                          {serverDiag.architecture.cacheTtlMinutes.swrWindow}m
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <p className="font-semibold text-foreground">Estado de integraciones</p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            ["Gemini AI", serverDiag.integrations.geminiApi],
                            ["Firebase Admin SDK", serverDiag.integrations.firebaseAdminSdk],
                            ["Certificados ARCA", serverDiag.integrations.arcaCredentials],
                            ["WhatsApp Cloud API", serverDiag.integrations.whatsappCloudApi],
                            ["Email Resend", serverDiag.integrations.resendEmail],
                            ["Email Brevo", serverDiag.integrations.brevoEmail],
                          ] as [string, boolean][]
                        ).map(([label, ok]) => (
                          <div
                            key={label}
                            className="flex items-center justify-between px-2.5 py-1.5 rounded border bg-background"
                          >
                            <span className="text-muted-foreground">{label}</span>
                            <Badge
                              variant={ok ? "default" : "secondary"}
                              className="text-[10px] py-0"
                            >
                              {ok ? "Activa" : "No config."}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* Active & Architectural Listeners */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Radio className="w-4 h-4 text-primary" />
                  Listeners onSnapshot (En vivo y Mapa)
                </CardTitle>
                <CardDescription className="text-xs">
                  Suscripciones abiertas ahora mismo y mapa de todos los listeners acotados de la app.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <p className="font-semibold">
                    Activos en este instante ({listeners.length})
                  </p>
                  {listeners.length === 0 ? (
                    <p className="text-muted-foreground p-2.5 rounded-md border bg-muted/20">
                      0 listeners abiertos actualmente (consumo en tiempo real = 0).
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {listeners.map((l) => (
                        <div
                          key={l.id}
                          className="flex items-center justify-between p-2 rounded-md border bg-violet-500/5 border-violet-500/25 font-mono text-[11px]"
                        >
                          <div className="truncate pr-2">
                            <span className="font-semibold text-foreground">{l.collection}</span>
                            <span className="text-muted-foreground"> · {l.source}</span>
                            <span className="block text-[10px] text-muted-foreground">
                              {l.route}
                            </span>
                          </div>
                          <span className="shrink-0 text-right">
                            {l.pushCount} push · {l.totalDocsPushed} docs
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {serverDiag && (
                  <div className="space-y-1.5">
                    <p className="font-semibold">Mapa de listeners permitidos en código</p>
                    <div className="divide-y rounded-md border">
                      {serverDiag.architecture.knownListeners.map((kl) => (
                        <div key={kl.name} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-medium text-foreground truncate">{kl.name}</p>
                            <p className="text-[10px] font-mono text-muted-foreground truncate">
                              {kl.route}
                            </p>
                          </div>
                          <Badge variant="outline" className="text-[10px] font-mono shrink-0">
                            {kl.bound}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {activeTab === "reads" && <DevReadsTab events={events} summary={summary} />}
      {activeTab === "issues" && <DevIssuesTab issues={issues} summary={summary} />}
      {activeTab === "storage" && <DevStorageTab />}
      {activeTab === "settings" && <DevSecurityFlagsTab />}
    </div>
  );
}

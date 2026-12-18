"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Wifi,
  WifiOff,
  HardDriveDownload,
  RefreshCw,
  CloudUpload,
  Loader2,
  MonitorCheck,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Settings,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useStaffOffline } from "@/hooks/use-staff-offline";
import { formatVaultBytes, COLLECTION_LABELS_ES } from "@/lib/offline-vault-utils";
import { cn } from "@/lib/utils";

function formatShortTime(ts: number | null | undefined): string {
  if (!ts) return "Sin descarga";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "Sin descarga";
  return d.toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function OfflineStatusBar({ role }: { role: "admin" | "employee" }) {
  const {
    deviceInfo,
    isOnline,
    access,
    vaultStats,
    pendingQueue,
    isSyncing,
    isDownloading,
    downloadProgress,
    bundleProgress,
    syncNow,
    downloadNow,
    discardPendingItem,
  } = useStaffOffline({ enableAutoSyncListener: true });

  const [open, setOpen] = useState(false);

  // Employee on an unauthorized personal device (phone/home PC):
  // Stay invisible when online; show only a non-blocking offline notice if signal drops.
  if (role === "employee" && !access.vaultActive) {
    if (isOnline && pendingQueue.length === 0) return null;
    return (
      <div className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-800 dark:text-amber-200">
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">
          Sin conexión · Modo offline solo en PCs de empresa autorizadas
        </span>
        <span className="sm:hidden">Sin señal</span>
      </div>
    );
  }

  const progressPercent = downloadProgress
    ? Math.min(
        100,
        Math.round((downloadProgress.current / Math.max(1, downloadProgress.total)) * 100)
      )
    : 0;

  const statusTone = !isOnline
    ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20"
    : isSyncing || isDownloading
      ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15"
      : pendingQueue.length > 0
        ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 hover:bg-amber-500/15"
        : access.vaultActive
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15"
          : "border-border bg-muted/50 text-muted-foreground hover:bg-muted";

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn("h-8 gap-1.5 px-2.5 text-xs font-medium transition-colors", statusTone)}
        >
          {isSyncing || isDownloading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : !isOnline ? (
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
          ) : access.isAuthorizedCompanyPc && role === "employee" ? (
            <MonitorCheck className="w-3.5 h-3.5 shrink-0" />
          ) : access.vaultActive ? (
            <HardDriveDownload className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Wifi className="w-3.5 h-3.5 shrink-0" />
          )}

          <span className="hidden md:inline">
            {isDownloading
              ? `Descargando ${progressPercent}%`
              : isSyncing
                ? "Sincronizando..."
                : !isOnline
                  ? "Modo Offline"
                  : access.isAuthorizedCompanyPc && role === "employee"
                    ? "PC Empresa · Offline listo"
                    : access.vaultActive
                      ? "Offline listo"
                      : "Online"}
          </span>

          {pendingQueue.length > 0 && (
            <Badge
              variant="secondary"
              className="h-4 px-1.5 text-[10px] font-bold bg-amber-500 text-white hover:bg-amber-500"
            >
              {pendingQueue.length}
            </Badge>
          )}
        </Button>
      </SheetTrigger>

      <SheetContent className="w-full sm:max-w-md flex flex-col">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            {isOnline ? (
              <Wifi className="w-4 h-4 text-emerald-600" />
            ) : (
              <WifiOff className="w-4 h-4 text-amber-500" />
            )}
            Centro Offline y Sincronización
          </SheetTitle>
          <SheetDescription className="text-xs">
            {access.isAuthorizedCompanyPc && access.companyDevice
              ? `PC de Empresa autorizada: "${access.companyDevice.label}" (${deviceInfo}).`
              : access.vaultActive
                ? `Copia local activa en este equipo de Administrador (${deviceInfo}).`
                : "Podés activar la descarga local en este dispositivo desde Configuración."}
          </SheetDescription>
        </SheetHeader>

        <div className="mt-5 space-y-4 flex-1 flex flex-col min-h-0">
          {/* Estado de conexión y resumen local */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-md border p-3">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Estado</p>
              <p className="text-sm font-semibold mt-0.5 flex items-center gap-1.5">
                {isOnline ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> En línea
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-amber-500" /> Sin señal
                  </>
                )}
              </p>
            </div>
            <div className="rounded-md border p-3">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Copia local
              </p>
              <p className="text-sm font-semibold mt-0.5 tabular-nums">
                {vaultStats.totalRecords > 0
                  ? `${vaultStats.totalRecords.toLocaleString("es-AR")} reg. · ${formatVaultBytes(vaultStats.totalBytes)}`
                  : "Sin descargar"}
              </p>
            </div>
          </div>

          <div className="text-xs text-muted-foreground space-y-1 px-0.5">
            <div className="flex items-center justify-between">
              <span>Última actualización local:</span>
              <span className="font-medium text-foreground">
                {formatShortTime(vaultStats.lastDownloadAt)}
              </span>
            </div>
            {access.vaultActive && bundleProgress.total > 0 && (
              <div className="flex items-center justify-between">
                <span>Pantallas listas sin señal:</span>
                <span className="font-medium text-foreground tabular-nums">
                  {bundleProgress.loaded}/{bundleProgress.total}
                </span>
              </div>
            )}
          </div>

          {isDownloading && downloadProgress && (
            <div className="space-y-1.5 rounded-md border bg-muted/40 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium truncate">Descargando {downloadProgress.label}...</span>
                <span className="font-mono">{progressPercent}%</span>
              </div>
              <Progress value={progressPercent} className="h-1.5" />
            </div>
          )}

          {/* Acciones principales */}
          <div className="flex flex-wrap gap-2">
            {access.vaultActive && (
              <Button
                size="sm"
                className="flex-1"
                onClick={() => void downloadNow()}
                disabled={isDownloading || !isOnline}
              >
                {isDownloading ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4 mr-2" />
                )}
                Actualizar copia offline
              </Button>
            )}

            <Button
              size="sm"
              variant={pendingQueue.length > 0 ? "default" : "outline"}
              className="flex-1"
              onClick={() => void syncNow()}
              disabled={isSyncing || !isOnline || pendingQueue.length === 0}
            >
              {isSyncing ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <CloudUpload className="w-4 h-4 mr-2" />
              )}
              Subir pendientes ({pendingQueue.length})
            </Button>
          </div>

          {/* Cola de cambios pendientes */}
          <div className="flex-1 flex flex-col min-h-0 border-t pt-3">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Cola de sincronización ({pendingQueue.length})
              </p>
              <span className="text-[11px] text-muted-foreground">
                Se sube a todos los dispositivos
              </span>
            </div>

            {pendingQueue.length === 0 ? (
              <div className="rounded-md border border-dashed p-5 text-center text-xs text-muted-foreground space-y-1">
                <CheckCircle2 className="w-5 h-5 mx-auto text-emerald-600/80" />
                <p className="font-medium text-foreground">Todo sincronizado</p>
                <p>
                  Cada viaje, reserva, pasajero o pago que cargues se guarda en la nube y llega a
                  todos los dispositivos.
                </p>
              </div>
            ) : (
              <ScrollArea className="flex-1 pr-2">
                <div className="space-y-2">
                  {pendingQueue.map((item) => (
                    <div
                      key={item.id}
                      className={cn(
                        "rounded-md border p-2.5 text-xs flex items-start justify-between gap-2",
                        item.status === "error"
                          ? "border-destructive/40 bg-destructive/5"
                          : "bg-card"
                      )}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-medium truncate">
                          {item.label ||
                            `${item.action === "delete" ? "Eliminar" : "Guardar"} ${
                              COLLECTION_LABELS_ES[item.collectionName] || item.collectionName
                            }`}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {new Date(item.timestamp).toLocaleTimeString("es-AR", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                          {item.status === "error" && item.lastError && (
                            <span className="text-destructive ml-1.5 inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3 inline" />
                              {item.lastError}
                            </span>
                          )}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
                        title="Descartar cambio pendiente"
                        onClick={() => discardPendingItem(item.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}
          </div>

          {role === "admin" && (
            <div className="pt-2 border-t">
              <Button
                asChild
                size="sm"
                variant="outline"
                className="w-full"
                onClick={() => setOpen(false)}
              >
                <Link href="/admin/dashboard/settings">
                  <Settings className="w-4 h-4 mr-2" />
                  Gestionar PCs autorizadas y Modo Offline
                </Link>
              </Button>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

"use client";

import { useState } from "react";
import {
  Wifi,
  WifiOff,
  HardDriveDownload,
  MonitorCheck,
  ShieldCheck,
  RefreshCw,
  Trash2,
  FileDown,
  Loader2,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Laptop,
  AlertTriangle,
  CloudUpload,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { useStaffOffline } from "@/hooks/use-staff-offline";
import { formatVaultBytes, COLLECTION_LABELS_ES } from "@/lib/offline-vault-utils";

function formatShortDateTime(ts: number | string | null | undefined): string {
  if (!ts) return "Nunca";
  const d = typeof ts === "number" ? new Date(ts) : new Date(ts);
  if (Number.isNaN(d.getTime())) return "Nunca";
  return d.toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function OfflineDevicesPanel() {
  const {
    deviceId,
    deviceInfo,
    isOnline,
    access,
    localAdminEnabled,
    authorizedDevices,
    vaultStats,
    pendingQueue,
    isSyncing,
    isDownloading,
    isUpdatingPolicy,
    downloadProgress,
    bundleProgress,
    syncNow,
    downloadNow,
    toggleAdminPersonalOffline,
    authorizeCurrentPcForEmployees,
    revokeCompanyDevice,
    restoreCompanyDevice,
    removeCompanyDevice,
    clearLocalVault,
    exportBackupJson,
  } = useStaffOffline();

  const [pcLabel, setPcLabel] = useState("PC Oficina Principal");

  const activeCompanyDevices = authorizedDevices.filter(
    (d) => d.allowedForEmployees && !d.revoked
  );
  const revokedCompanyDevices = authorizedDevices.filter(
    (d) => !d.allowedForEmployees || d.revoked
  );

  const progressPercent = downloadProgress
    ? Math.min(100, Math.round((downloadProgress.current / Math.max(1, downloadProgress.total)) * 100))
    : 0;

  return (
    <div className="space-y-6">
      {/* Banner explicativo claro */}
      <div className="rounded-lg border border-border/70 bg-muted/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm font-semibold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
            Sincronización universal + Descargas controladas por dispositivo
          </p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Todo viaje, reserva, pasajero o pago que se cargue o modifique se sincroniza siempre en
            todos los dispositivos (tengan o no modo offline). El modo offline sirve como respaldo
            local de trabajo cuando se corta internet: <strong>vos como Admin</strong> podés usarlo
            en cualquier dispositivo, y los <strong>empleados</strong> solo en las{" "}
            <strong>PCs de la empresa que autorices acá</strong>.
          </p>
        </div>
        <div className="shrink-0">
          <Badge
            variant="outline"
            className={
              isOnline
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 gap-1.5"
                : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 gap-1.5"
            }
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {isOnline ? "Conectado" : "Sin conexión"}
          </Badge>
        </div>
      </div>

      {/* Tarjeta 1: Este Dispositivo (Admin en cualquier dispositivo) */}
      <Card className="border-border/80">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <HardDriveDownload className="w-4 h-4 text-primary" />
                Modo Offline en este dispositivo (Administrador)
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                Equipo actual: <span className="font-medium text-foreground">{deviceInfo}</span> ·
                ID <span className="font-mono">{deviceId ? deviceId.slice(0, 8) : "..."}</span>
              </CardDescription>
            </div>
            <div className="flex items-center gap-3">
              <Label htmlFor="admin-offline-toggle" className="text-xs font-medium cursor-pointer">
                {localAdminEnabled ? "Activado en este equipo" : "Desactivado"}
              </Label>
              <Switch
                id="admin-offline-toggle"
                checked={localAdminEnabled}
                disabled={isDownloading}
                onCheckedChange={(checked) => void toggleAdminPersonalOffline(checked)}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="rounded-md border bg-card p-3">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Registros locales
              </p>
              <p className="text-lg font-bold mt-0.5 tabular-nums">
                {vaultStats.totalRecords.toLocaleString("es-AR")}
              </p>
            </div>
            <div className="rounded-md border bg-card p-3">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Pantallas precargadas
              </p>
              <p
                className={`text-lg font-bold mt-0.5 tabular-nums ${
                  bundleProgress.total > 0 && bundleProgress.loaded >= bundleProgress.total
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-foreground"
                }`}
              >
                {bundleProgress.total > 0
                  ? `${bundleProgress.loaded}/${bundleProgress.total}`
                  : "Pendiente"}
              </p>
            </div>
            <div className="rounded-md border bg-card p-3">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Espacio usado
              </p>
              <p className="text-lg font-bold mt-0.5 tabular-nums">
                {formatVaultBytes(vaultStats.totalBytes)}
              </p>
            </div>
            <div className="rounded-md border bg-card p-3">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Última descarga
              </p>
              <p className="text-sm font-semibold mt-1">
                {formatShortDateTime(vaultStats.lastDownloadAt)}
              </p>
            </div>
            <div className="rounded-md border bg-card p-3">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Pendientes de subir
              </p>
              <p
                className={`text-lg font-bold mt-0.5 tabular-nums ${
                  pendingQueue.length > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {pendingQueue.length}
              </p>
            </div>
          </div>

          {isDownloading && downloadProgress && (
            <div className="space-y-1.5 rounded-md border bg-muted/30 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                  Descargando: {downloadProgress.label}...
                </span>
                <span className="font-mono text-muted-foreground">{progressPercent}%</span>
              </div>
              <Progress value={progressPercent} className="h-2" />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => void downloadNow()}
              disabled={isDownloading || !isOnline || !access.vaultActive}
            >
              {isDownloading ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4 mr-2" />
              )}
              Descargar / Actualizar copia local
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={() => void syncNow()}
              disabled={isSyncing || !isOnline || pendingQueue.length === 0}
            >
              {isSyncing ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <CloudUpload className="w-4 h-4 mr-2" />
              )}
              Sincronizar cambios ({pendingQueue.length})
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={() => void exportBackupJson()}
              disabled={vaultStats.totalRecords === 0}
            >
              <FileDown className="w-4 h-4 mr-2" />
              Exportar respaldo (.json)
            </Button>

            {vaultStats.totalRecords > 0 && (
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive hover:text-destructive hover:bg-destructive/10 ml-auto"
                onClick={() => void clearLocalVault()}
                disabled={isDownloading}
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Borrar copia local
              </Button>
            )}
          </div>

          {vaultStats.collectionsSummary.length > 0 && (
            <div className="pt-2 border-t">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Datos guardados en IndexedDB de este equipo
              </p>
              <div className="flex flex-wrap gap-1.5">
                {vaultStats.collectionsSummary.map((col) => (
                  <Badge key={col.name} variant="secondary" className="text-[11px] font-normal">
                    {COLLECTION_LABELS_ES[col.name] || col.name}:{" "}
                    <span className="font-semibold ml-1">{col.count}</span>
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Tarjeta 2: Autorizar esta PC para Empleados (PC de la Empresa) */}
      <Card className="border-primary/25 bg-primary/[0.02]">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <MonitorCheck className="w-4 h-4 text-primary" />
            PC de la Empresa (Habilitación para Empleados)
          </CardTitle>
          <CardDescription className="text-xs">
            Si estás sentado en la PC de la oficina, autorizala acá una sola vez. Cuando cierres tu
            sesión de Admin y entren los empleados en esta PC, podrán trabajar y sincronizar offline
            automáticamente. En sus celulares personales <strong>no</strong> podrán descargar datos.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {access.isAuthorizedCompanyPc && access.companyDevice ? (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Esta PC está autorizada para empleados: &ldquo;{access.companyDevice.label}&rdquo;
                </p>
                <p className="text-xs text-emerald-700/90 dark:text-emerald-300/80">
                  Autorizada el {formatShortDateTime(access.companyDevice.authorizedAt)} por{" "}
                  {access.companyDevice.authorizedBy || "Admin"}. Los empleados que inicien sesión
                  en este navegador tendrán acceso offline operativo (viajes, reservas, pasajeros y
                  check-in).
                </p>
              </div>
              <Button
                size="sm"
                variant="destructive"
                disabled={isUpdatingPolicy || !isOnline}
                onClick={() => void revokeCompanyDevice(deviceId)}
              >
                {isUpdatingPolicy ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <XCircle className="w-4 h-4 mr-2" />
                )}
                Revocar esta PC
              </Button>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="company-pc-label" className="text-xs">
                  Nombre identificador de esta PC de la empresa
                </Label>
                <Input
                  id="company-pc-label"
                  value={pcLabel}
                  onChange={(e) => setPcLabel(e.target.value)}
                  placeholder="Ej: PC Recepción Oficina, PC Ventas 1..."
                  disabled={isUpdatingPolicy || isDownloading}
                />
              </div>
              <Button
                onClick={() => void authorizeCurrentPcForEmployees(pcLabel)}
                disabled={isUpdatingPolicy || isDownloading || !isOnline || !deviceId}
              >
                {isUpdatingPolicy ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <MonitorCheck className="w-4 h-4 mr-2" />
                )}
                Autorizar esta PC para empleados
              </Button>
            </div>
          )}

          <Separator />

          {/* Tarjeta 3 (integrada): Registro global de PCs de empresa (revocación remota) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                PCs de empresa autorizadas ({activeCompanyDevices.length} activas)
              </h4>
              <span className="text-[11px] text-muted-foreground">
                Podés revocar cualquier equipo de forma remota desde acá
              </span>
            </div>

            {authorizedDevices.length === 0 ? (
              <div className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                Todavía no autorizaste ninguna PC de la empresa para empleados.
              </div>
            ) : (
              <div className="space-y-2">
                {activeCompanyDevices.map((dev) => {
                  const isThisPc = dev.deviceId === deviceId;
                  return (
                    <div
                      key={dev.deviceId}
                      className="rounded-md border bg-card px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Laptop className="w-4 h-4 text-primary shrink-0" />
                          <span className="text-sm font-semibold truncate">{dev.label}</span>
                          {isThisPc && (
                            <Badge variant="secondary" className="text-[10px]">
                              Este equipo
                            </Badge>
                          )}
                          <Badge className="bg-emerald-600 hover:bg-emerald-600 text-[10px]">
                            Habilitada para empleados
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {dev.deviceInfo || "Navegador"} · ID{" "}
                          <span className="font-mono">{dev.deviceId.slice(0, 8)}</span> · Autorizada{" "}
                          {formatShortDateTime(dev.authorizedAt)}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-destructive border-destructive/30 hover:bg-destructive/10 shrink-0"
                        disabled={isUpdatingPolicy || !isOnline}
                        onClick={() => void revokeCompanyDevice(dev.deviceId)}
                      >
                        <XCircle className="w-3.5 h-3.5 mr-1.5" />
                        Revocar
                      </Button>
                    </div>
                  );
                })}

                {revokedCompanyDevices.map((dev) => (
                  <div
                    key={dev.deviceId}
                    className="rounded-md border border-dashed bg-muted/30 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 opacity-80"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                        <span className="text-sm font-medium line-through truncate">
                          {dev.label}
                        </span>
                        <Badge variant="outline" className="text-[10px] text-muted-foreground">
                          Revocada
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {dev.deviceInfo || "Navegador"} · ID{" "}
                        <span className="font-mono">{dev.deviceId.slice(0, 8)}</span> · Revocada{" "}
                        {formatShortDateTime(dev.revokedAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isUpdatingPolicy || !isOnline}
                        onClick={() => void restoreCompanyDevice(dev.deviceId)}
                      >
                        <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                        Reactivar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        disabled={isUpdatingPolicy || !isOnline}
                        onClick={() => void removeCompanyDevice(dev.deviceId)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

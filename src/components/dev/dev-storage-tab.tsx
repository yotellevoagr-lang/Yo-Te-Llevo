"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Cpu,
  HardDrive,
  RefreshCw,
  Trash2,
  Wifi,
  WifiOff,
  DatabaseZap,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import {
  clearFirestoreRamAndLocalCache,
  getFirestoreCacheDiagnostics,
  getOfflineQueue,
  type RamCacheEntryInfo,
} from "@/lib/firestore-services";
import { vaultGetStats, type VaultStats } from "@/lib/offline-vault-db";

interface LocalStorageKeyInfo {
  key: string;
  sizeKb: number;
}

interface CacheBucketInfo {
  name: string;
  entries: number;
}

export function DevStorageTab() {
  const { toast } = useToast();
  const [ramEntries, setRamEntries] = useState<RamCacheEntryInfo[]>([]);
  const [inFlight, setInFlight] = useState(0);
  const [deniedCols, setDeniedCols] = useState<string[]>([]);
  const [lsTotalKb, setLsTotalKb] = useState(0);
  const [lsKeys, setLsKeys] = useState<LocalStorageKeyInfo[]>([]);
  const [swState, setSwState] = useState<string>("Verificando...");
  const [swBuckets, setSwBuckets] = useState<CacheBucketInfo[]>([]);
  const [vaultStats, setVaultStats] = useState<VaultStats | null>(null);
  const [queueLen, setQueueLen] = useState(0);
  const [browserPerf, setBrowserPerf] = useState<{
    online: boolean;
    wcoVisible: boolean;
    viewport: string;
    dpr: number;
    heapUsedMb: number | null;
    heapLimitMb: number | null;
    domLoadMs: number | null;
  }>({
    online: true,
    wcoVisible: false,
    viewport: "",
    dpr: 1,
    heapUsedMb: null,
    heapLimitMb: null,
    domLoadMs: null,
  });

  const refreshDiagnostics = useCallback(async () => {
    const cacheInfo = getFirestoreCacheDiagnostics();
    setRamEntries(cacheInfo.entries);
    setInFlight(cacheInfo.inFlightRequests);
    setDeniedCols(cacheInfo.deniedCollections);

    // localStorage analysis
    try {
      const items: LocalStorageKeyInfo[] = [];
      let totalBytes = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        const val = localStorage.getItem(key) || "";
        const bytes = (key.length + val.length) * 2;
        totalBytes += bytes;
        items.push({ key, sizeKb: Math.round((bytes / 1024) * 10) / 10 });
      }
      items.sort((a, b) => b.sizeKb - a.sizeKb);
      setLsTotalKb(Math.round((totalBytes / 1024) * 10) / 10);
      setLsKeys(items.slice(0, 15));
    } catch {}

    // Offline queue + IndexedDB vault stats
    setQueueLen(getOfflineQueue().length);
    try {
      const stats = await vaultGetStats();
      setVaultStats(stats);
    } catch {}

    // Service Worker & Cache Storage
    try {
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        if (regs.length === 0) {
          setSwState("Sin registrar");
        } else {
          const active = regs.find((r) => r.active);
          setSwState(
            active?.active
              ? `Activo (${active.active.state})`
              : `Registrado (${regs.length})`
          );
        }
      } else {
        setSwState("No soportado");
      }

      if ("caches" in window) {
        const names = await caches.keys();
        const buckets = await Promise.all(
          names.map(async (name) => {
            try {
              const cache = await caches.open(name);
              const keys = await cache.keys();
              return { name, entries: keys.length };
            } catch {
              return { name, entries: 0 };
            }
          })
        );
        setSwBuckets(buckets);
      }
    } catch {}

    // Browser performance & Web Vitals snapshot
    try {
      const perfMem = (performance as unknown as {
        memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
      }).memory;
      const navEntry = performance.getEntriesByType("navigation")[0] as
        | PerformanceNavigationTiming
        | undefined;
      const wco = (navigator as unknown as {
        windowControlsOverlay?: { visible?: boolean };
      }).windowControlsOverlay;

      setBrowserPerf({
        online: navigator.onLine,
        wcoVisible: Boolean(wco?.visible),
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        dpr: Math.round((window.devicePixelRatio || 1) * 100) / 100,
        heapUsedMb: perfMem
          ? Math.round((perfMem.usedJSHeapSize / (1024 * 1024)) * 10) / 10
          : null,
        heapLimitMb: perfMem
          ? Math.round((perfMem.jsHeapSizeLimit / (1024 * 1024)) * 10) / 10
          : null,
        domLoadMs: navEntry ? Math.round(navEntry.domContentLoadedEventEnd) : null,
      });
    } catch {}
  }, []);

  useEffect(() => {
    refreshDiagnostics();
  }, [refreshDiagnostics]);

  const handleClearCaches = () => {
    const removedLs = clearFirestoreRamAndLocalCache();
    toast({
      title: "Caché limpiada",
      description: `Se vació la caché RAM y se eliminaron ${removedLs} claves de localStorage.`,
    });
    refreshDiagnostics();
  };

  const lsPercent = Math.min(100, Math.round((lsTotalKb / 5120) * 100));

  return (
    <div className="space-y-5">
      {/* Browser + PWA + Vault quick strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Cpu className="w-4 h-4 text-primary" />
              Navegador y Rendimiento
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs space-y-1.5 tabular-nums">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Conectividad</span>
              <span className="inline-flex items-center gap-1 font-medium">
                {browserPerf.online ? (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-emerald-500" /> Online
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-amber-500" /> Offline
                  </>
                )}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Viewport / DPR</span>
              <span className="font-mono">
                {browserPerf.viewport} · {browserPerf.dpr}x
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">PWA Overlay (WCO)</span>
              <span>{browserPerf.wcoVisible ? "Activo" : "Estándar"}</span>
            </div>
            {browserPerf.domLoadMs !== null && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">DOMContentLoaded</span>
                <span className="font-mono">{browserPerf.domLoadMs}ms</span>
              </div>
            )}
            {browserPerf.heapUsedMb !== null && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">JS Heap</span>
                <span className="font-mono">
                  {browserPerf.heapUsedMb} / {browserPerf.heapLimitMb} MB
                </span>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-primary" />
              PWA y Service Worker
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs space-y-1.5 tabular-nums">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Service Worker</span>
              <span className="font-medium">{swState}</span>
            </div>
            {swBuckets.length === 0 ? (
              <p className="text-muted-foreground">Sin buckets en Cache Storage.</p>
            ) : (
              swBuckets.map((b) => (
                <div key={b.name} className="flex justify-between font-mono text-[11px]">
                  <span className="truncate pr-2 text-muted-foreground">{b.name}</span>
                  <span className="font-semibold shrink-0">{b.entries} arch.</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <DatabaseZap className="w-4 h-4 text-primary" />
              Bóveda Offline (IndexedDB)
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs space-y-1.5 tabular-nums">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Última copia</span>
              <span className="font-mono">
                {vaultStats?.lastDownloadAt
                  ? new Date(vaultStats.lastDownloadAt).toLocaleString("es-AR")
                  : "Caché automática"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Colecciones guardadas</span>
              <span>{vaultStats?.collectionCount ?? 0}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Documentos en IndexedDB</span>
              <span>
                {(vaultStats?.totalRecords ?? 0).toLocaleString("es-AR")}
                {vaultStats && vaultStats.totalBytes > 0
                  ? ` (${Math.round(vaultStats.totalBytes / 1024)} KB)`
                  : ""}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Cola sync pendiente</span>
              <Badge variant={queueLen > 0 ? "destructive" : "secondary"} className="text-[10px]">
                {queueLen}
              </Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Active RAM Cache Inspector */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                Caché Firestore en RAM ({ramEntries.length} entradas · {inFlight} en vuelo)
              </CardTitle>
              <CardDescription className="text-xs">
                Colecciones y documentos servidos con 0 lecturas mientras estén en estado Fresh (&lt; 10 min).
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="h-8 text-xs" onClick={refreshDiagnostics}>
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                Actualizar
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs text-destructive hover:text-destructive"
                onClick={handleClearCaches}
              >
                <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                Vaciar caché
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {deniedCols.length > 0 && (
            <div className="mb-3 p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs">
              <span className="font-semibold">Colecciones en backoff (permission-denied):</span>{" "}
              <span className="font-mono">{deniedCols.join(", ")}</span>
            </div>
          )}
          {ramEntries.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4 text-center">
              La caché en memoria está vacía en esta pestaña.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs tabular-nums">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Clave</th>
                    <th className="py-2 px-2 font-medium">Tipo</th>
                    <th className="py-2 px-2 font-medium text-right">Docs</th>
                    <th className="py-2 px-2 font-medium text-right">Edad</th>
                    <th className="py-2 pl-2 font-medium text-right">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {ramEntries.map((entry) => (
                    <tr key={`${entry.type}_${entry.key}`} className="hover:bg-muted/30">
                      <td className="py-1.5 pr-3 font-mono font-medium">
                        {entry.key}
                        {entry.oversizedForLocalStorage && (
                          <Badge variant="outline" className="ml-2 text-[10px]">
                            RAM + IndexedDB (&gt;650KB)
                          </Badge>
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-muted-foreground">{entry.type}</td>
                      <td className="py-1.5 px-2 text-right">{entry.itemCount}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{entry.ageSeconds}s</td>
                      <td className="py-1.5 pl-2 text-right">
                        <Badge
                          variant={
                            entry.status === "fresh"
                              ? "default"
                              : entry.status === "stale"
                              ? "secondary"
                              : "outline"
                          }
                          className="text-[10px]"
                        >
                          {entry.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* localStorage Usage */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Uso de localStorage ({lsTotalKb} KB / 5120 KB)</CardTitle>
              <CardDescription className="text-xs">
                Top 15 claves más pesadas almacenadas en este navegador ({lsPercent}% usado).
              </CardDescription>
            </div>
          </div>
          <div className="h-2 w-full bg-muted rounded-full overflow-hidden mt-2">
            <div
              className="h-full bg-primary rounded-full transition-all"
              style={{ width: `${lsPercent}%` }}
            />
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {lsKeys.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between px-2.5 py-1.5 rounded-md border bg-muted/20 text-xs font-mono"
              >
                <span className="truncate pr-2 text-muted-foreground">{item.key}</span>
                <span className="font-semibold shrink-0">{item.sizeKb} KB</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { useToast } from "@/hooks/use-toast";
import {
  getDocumentById,
  getCachedDocSync,
  saveDocument,
  getOfflineQueue,
  hydrateOfflineQueueFromVault,
  syncOfflineQueue,
  discardOfflineQueueItem,
  downloadStaffOfflineSnapshot,
  type OfflineQueueItem,
} from "@/lib/firestore-services";
import {
  getOrCreateStaffDeviceId,
  restoreStaffDeviceIdFromVault,
  getAdminLocalOfflineEnabled,
  setAdminLocalOfflineEnabled,
  getCachedCompanyDeviceGrant,
  setCachedCompanyDeviceGrant,
  setStaffOfflineVaultActiveFlag,
  vaultGetStats,
  vaultClearDataStores,
  exportOfflineVaultBackupJson,
  type VaultStats,
} from "@/lib/offline-vault-db";
import {
  resolveOfflineAccess,
  detectFriendlyDeviceInfo,
  type OfflineAccessDecision,
} from "@/lib/offline-vault-utils";
import {
  preloadStaffSectionBundles,
  getLoadedSectionCount,
  setExplicitOfflineDownloadInFlight,
} from "@/components/admin/offline-section-shell";
import { computeUnifiedDownloadPercent } from "@/lib/pwa-cache-utils";
import {
  ensurePwaServiceWorkerRegistered,
  warmStaffPwaCache,
  clearStaffPwaPageCache,
} from "@/lib/pwa-sw-client";
import type { AuthorizedOfflineDevice, GeneralSettings, OfflineDevicePolicyConfig } from "@/lib/types";

export interface DownloadProgress {
  current: number;
  total: number;
  label: string;
}

const AUTO_VAULT_REFRESH_MS = 6 * 60 * 60 * 1000; // Refresh local IndexedDB snapshot automatically at most once every 6 hours
let autoVaultRefreshInFlight = false;

const EMPTY_STATS: VaultStats = {
  collectionCount: 0,
  totalRecords: 0,
  totalBytes: 0,
  lastDownloadAt: null,
  lastDownloadScope: null,
  collectionsSummary: [],
};

export function useStaffOffline(options?: { enableAutoSyncListener?: boolean }) {
  const { user, userRole } = useAuth();
  const { toast } = useToast();
  const enableAutoSync = Boolean(options?.enableAutoSyncListener);

  const [deviceId, setDeviceId] = useState<string>("");
  const [deviceInfo, setDeviceInfo] = useState<string>("Navegador");
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [localAdminEnabled, setLocalAdminEnabledState] = useState<boolean>(false);
  const [authorizedDevices, setAuthorizedDevices] = useState<AuthorizedOfflineDevice[]>([]);
  const [hasRemotePolicyLoaded, setHasRemotePolicyLoaded] = useState<boolean>(false);
  const [cachedCompanyGrant, setCachedCompanyGrantState] =
    useState<AuthorizedOfflineDevice | null>(null);
  const [vaultStats, setVaultStats] = useState<VaultStats>(EMPTY_STATS);
  const [pendingQueue, setPendingQueue] = useState<OfflineQueueItem[]>([]);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [isUpdatingPolicy, setIsUpdatingPolicy] = useState<boolean>(false);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [bundleProgress, setBundleProgress] = useState<{ loaded: number; total: number }>({
    loaded: 0,
    total: 0,
  });

  const revocationHandledRef = useRef(false);

  const refreshLocalState = useCallback(async () => {
    if (typeof window === "undefined") return;
    const stats = await vaultGetStats();
    setVaultStats(stats);
    const hydrated = await hydrateOfflineQueueFromVault();
    setPendingQueue(hydrated);
  }, []);

  // Initialize device identity and cached policy immediately
  useEffect(() => {
    if (typeof window === "undefined") return;

    setDeviceInfo(detectFriendlyDeviceInfo(navigator.userAgent));
    setLocalAdminEnabledState(getAdminLocalOfflineEnabled());
    setCachedCompanyGrantState(getCachedCompanyDeviceGrant());
    setPendingQueue(getOfflineQueue());

    const initialId = getOrCreateStaffDeviceId();
    setDeviceId(initialId);

    void restoreStaffDeviceIdFromVault().then((restoredId) => {
      if (restoredId && restoredId !== initialId) {
        setDeviceId(restoredId);
      }
    });

    const cachedGeneral = getCachedDocSync<GeneralSettings>("settings", "general");
    if (cachedGeneral?.offlineConfig?.authorizedDevices) {
      setAuthorizedDevices(cachedGeneral.offlineConfig.authorizedDevices);
    }

    void refreshLocalState();
  }, [refreshLocalState]);

  // Fetch official remote policy from settings/general (cached via firestore-services, 0 extra reads)
  const refreshRemotePolicy = useCallback(async (force = false) => {
    if (typeof window === "undefined" || !navigator.onLine) return;
    if (userRole !== "admin" && userRole !== "employee") return;
    try {
      const settings = await getDocumentById<GeneralSettings>("settings", "general", {
        forceRefresh: force,
      });
      const list = settings?.offlineConfig?.authorizedDevices ?? [];
      setAuthorizedDevices(list);
      setHasRemotePolicyLoaded(true);
    } catch {
      // Keep cached policy when offline or unreachable
    }
  }, [userRole]);

  useEffect(() => {
    if (userRole === "admin" || userRole === "employee") {
      void refreshRemotePolicy(false);
    }
  }, [userRole, refreshRemotePolicy]);

  const access: OfflineAccessDecision = useMemo(
    () =>
      resolveOfflineAccess({
        role: userRole,
        deviceId,
        localAdminEnabled,
        authorizedDevices,
        cachedCompanyDeviceGrant: cachedCompanyGrant,
        hasRemotePolicyLoaded,
      }),
    [
      userRole,
      deviceId,
      localAdminEnabled,
      authorizedDevices,
      cachedCompanyGrant,
      hasRemotePolicyLoaded,
    ]
  );

  // Sync fast local flags & enforce remote revocation if Admin revoked this PC
  useEffect(() => {
    if (!deviceId || (userRole !== "admin" && userRole !== "employee")) {
      setStaffOfflineVaultActiveFlag(false);
      return;
    }

    setStaffOfflineVaultActiveFlag(access.vaultActive);

    if (access.isAuthorizedCompanyPc && access.companyDevice && hasRemotePolicyLoaded) {
      setCachedCompanyDeviceGrant(access.companyDevice);
      setCachedCompanyGrantState(access.companyDevice);
      revocationHandledRef.current = false;
    }

    if (access.revokedNow && !revocationHandledRef.current) {
      revocationHandledRef.current = true;
      setCachedCompanyDeviceGrant(null);
      setCachedCompanyGrantState(null);
      if (userRole === "employee") {
        void Promise.all([
          vaultClearDataStores({ keepDeviceIdentity: true }),
          clearStaffPwaPageCache(),
        ]).then(() => {
          setVaultStats(EMPTY_STATS);
          toast({
            title: "Autorización offline revocada",
            description:
              "El administrador deshabilitó el modo offline en esta PC. Se limpió la copia local.",
          });
        });
      }
    }
  }, [access, deviceId, userRole, hasRemotePolicyLoaded, toast]);

  // Listen to online/offline + custom sync & vault events
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleOnline = async () => {
      setIsOnline(true);
      await refreshRemotePolicy(true);
      if (enableAutoSync) {
        const pending = await hydrateOfflineQueueFromVault();
        if (pending.length > 0) {
          const result = await syncOfflineQueue();
          await refreshLocalState();
          if (result.synced > 0) {
            toast({
              title: "Conexión recuperada",
              description: `Se sincronizaron ${result.synced} cambio${result.synced === 1 ? "" : "s"} con todos los dispositivos.`,
            });
          } else if (result.failed > 0) {
            toast({
              title: "Algunos cambios no pudieron sincronizarse",
              description: `Quedan ${result.remaining} pendiente(s). Revisalos desde el Centro Offline.`,
              variant: "destructive",
            });
          }
        }
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    const handleSyncStatus = (ev: Event) => {
      const detail = (ev as CustomEvent<{ syncing?: boolean }>).detail;
      if (typeof detail?.syncing === "boolean") {
        setIsSyncing(detail.syncing);
      }
      setPendingQueue(getOfflineQueue());
    };

    const handleVaultUpdated = () => {
      void refreshLocalState();
    };

    const handlePolicyChanged = () => {
      setLocalAdminEnabledState(getAdminLocalOfflineEnabled());
      setCachedCompanyGrantState(getCachedCompanyDeviceGrant());
      void refreshRemotePolicy(false);
      void refreshLocalState();
    };

    const handleBundlesProgress = (ev: Event) => {
      const detail = (ev as CustomEvent<{ scope?: string; loaded?: number; total?: number }>).detail;
      if (typeof detail?.loaded === "number" && typeof detail?.total === "number") {
        setBundleProgress({ loaded: detail.loaded, total: detail.total });
      }
    };

    const handleDownloadProgress = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{ active: boolean; progress: DownloadProgress | null }>
      ).detail;
      if (!detail) return;
      setIsDownloading(detail.active);
      setDownloadProgress(detail.progress);
    };

    if (userRole === "admin" || userRole === "employee") {
      setBundleProgress(getLoadedSectionCount(userRole === "admin" ? "admin" : "employee"));
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("ytl-sync-status", handleSyncStatus);
    window.addEventListener("ytl-vault-updated", handleVaultUpdated);
    window.addEventListener("ytl-offline-policy-changed", handlePolicyChanged);
    window.addEventListener("ytl-bundles-progress", handleBundlesProgress);
    window.addEventListener("ytl-download-progress", handleDownloadProgress);

    // Periodic 15s automatic sync safety check ONLY when there are pending offline items and we are online (0 reads when empty!)
    const pendingSyncTimer = enableAutoSync
      ? setInterval(() => {
          if (navigator.onLine && getOfflineQueue().length > 0) {
            void syncOfflineQueue().then(async (res) => {
              await refreshLocalState();
              if (res.synced > 0) {
                toast({
                  title: "Cambios sincronizados automáticamente",
                  description: `Se subieron ${res.synced} cambio${res.synced === 1 ? "" : "s"} a todos los dispositivos.`,
                });
              }
            });
          }
        }, 15_000)
      : null;

    // On initial mount while online, auto-flush any leftover pending mutations
    if (enableAutoSync && navigator.onLine) {
      void hydrateOfflineQueueFromVault().then(async (q) => {
        setPendingQueue(q);
        if (q.length > 0) {
          const res = await syncOfflineQueue();
          await refreshLocalState();
          if (res.synced > 0) {
            toast({
              title: "Cambios sincronizados",
              description: `Se subieron ${res.synced} cambio${res.synced === 1 ? "" : "s"} pendiente${res.synced === 1 ? "" : "s"}.`,
            });
          }
        }
      });
    }

    return () => {
      if (pendingSyncTimer) clearInterval(pendingSyncTimer);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("ytl-sync-status", handleSyncStatus);
      window.removeEventListener("ytl-vault-updated", handleVaultUpdated);
      window.removeEventListener("ytl-offline-policy-changed", handlePolicyChanged);
      window.removeEventListener("ytl-bundles-progress", handleBundlesProgress);
      window.removeEventListener("ytl-download-progress", handleDownloadProgress);
    };
  }, [enableAutoSync, refreshLocalState, refreshRemotePolicy, toast, userRole]);

  // Automatic background IndexedDB + PWA preload hydration (no button press needed!) when offline mode is active
  // and the local vault is empty or older than 6 hours — production only so dev server stays fast and responsive.
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!enableAutoSync || !isOnline || !access.vaultActive) return;
    if (userRole !== "admin" && userRole !== "employee") return;
    if (autoVaultRefreshInFlight) return;

    const timer = setTimeout(async () => {
      if (!navigator.onLine || autoVaultRefreshInFlight) return;
      const stats = await vaultGetStats();
      const isEmpty = stats.totalRecords === 0 || !stats.lastDownloadAt;
      const isStale = Boolean(
        stats.lastDownloadAt && Date.now() - stats.lastDownloadAt > AUTO_VAULT_REFRESH_MS
      );
      if (!isEmpty && !isStale) return;

      autoVaultRefreshInFlight = true;
      setExplicitOfflineDownloadInFlight(true);
      try {
        void ensurePwaServiceWorkerRegistered();
        const res = await downloadStaffOfflineSnapshot({
          role: userRole,
          isAuthorizedCompanyPc: access.isAuthorizedCompanyPc,
          suppressVaultEvent: true,
        });
        if (res.ok) {
          const scope = userRole === "admin" ? "admin" : "employee";
          await preloadStaffSectionBundles(scope, undefined, {
            gentle: true,
            includeNestedChunks: true,
          });
          await warmStaffPwaCache(scope);
          setBundleProgress(getLoadedSectionCount(scope));
        }
        await refreshLocalState();
        window.dispatchEvent(new CustomEvent("ytl-vault-updated"));
      } finally {
        setExplicitOfflineDownloadInFlight(false);
        autoVaultRefreshInFlight = false;
      }
    }, 5000);

    return () => clearTimeout(timer);
  }, [enableAutoSync, isOnline, access.vaultActive, access.isAuthorizedCompanyPc, userRole, refreshLocalState]);

  const syncNow = useCallback(async () => {
    if (!navigator.onLine) {
      toast({
        title: "Sin conexión",
        description: "Cuando vuelva internet, tus cambios se subirán automáticamente.",
        variant: "destructive",
      });
      return { synced: 0, remaining: getOfflineQueue().length, failed: 0 };
    }
    setIsSyncing(true);
    const res = await syncOfflineQueue();
    setIsSyncing(false);
    await refreshLocalState();
    if (res.synced > 0 && res.remaining === 0) {
      toast({
        title: "Sincronización completa",
        description: `Se sincronizaron ${res.synced} cambio${res.synced === 1 ? "" : "s"} con todos los dispositivos.`,
      });
    } else if (res.remaining > 0) {
      toast({
        title: "Sincronización parcial",
        description: `Se subieron ${res.synced}, quedan ${res.remaining} pendiente(s).`,
        variant: "destructive",
      });
    } else {
      toast({
        title: "Todo al día",
        description: "No hay cambios pendientes por sincronizar.",
      });
    }
    return res;
  }, [refreshLocalState, toast]);

  const downloadNow = useCallback(async () => {
    if (!access.vaultActive && userRole !== "admin") {
      toast({
        title: "Dispositivo no autorizado",
        description:
          "Solo el administrador o una PC de la empresa autorizada puede descargar datos locales.",
        variant: "destructive",
      });
      return false;
    }
    if (!navigator.onLine) {
      toast({
        title: "Sin conexión",
        description: "Necesitás conexión a internet para descargar o actualizar la copia offline.",
        variant: "destructive",
      });
      return false;
    }

    const emitDownloadState = (active: boolean, progress: DownloadProgress | null) => {
      setIsDownloading(active);
      setDownloadProgress(progress);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("ytl-download-progress", { detail: { active, progress } })
        );
      }
    };

    setExplicitOfflineDownloadInFlight(true);
    emitDownloadState(true, { current: 2, total: 100, label: "Preparando copia offline..." });
    setStaffOfflineVaultActiveFlag(true);

    try {
      void ensurePwaServiceWorkerRegistered();

      // Phase 1 (0% -> 50%): Download Firestore operational collections into IndexedDB
      const res = await downloadStaffOfflineSnapshot({
        role: userRole,
        isAuthorizedCompanyPc: access.isAuthorizedCompanyPc,
        suppressVaultEvent: true,
        onProgress: (info) => {
          const pct = computeUnifiedDownloadPercent("data", info.current, info.total);
          emitDownloadState(true, {
            current: pct,
            total: 100,
            label: `Datos · ${info.label}`,
          });
        },
      });

      if (!res.ok) {
        toast({
          title: "No se pudo completar la descarga",
          description: res.error || "Intentá nuevamente con conexión estable.",
          variant: "destructive",
        });
        return false;
      }

      let bundleResult = { loaded: 0, total: 0, failed: [] as string[] };
      let pwaCacheResult = { cachedPages: 0, cachedAssets: 0 };

      if (userRole === "admin" || userRole === "employee") {
        const scope = userRole === "admin" ? "admin" : "employee";

        // Phase 2 (50% -> 82%): Preload EVERY page bundle + nested dynamic dialogs/charts
        emitDownloadState(true, {
          current: 52,
          total: 100,
          label: "Precargando pantallas del panel...",
        });
        bundleResult = await preloadStaffSectionBundles(
          scope,
          (loaded, total) => {
            const pct = computeUnifiedDownloadPercent("modules", loaded, total);
            emitDownloadState(true, {
              current: pct,
              total: 100,
              label: `Pantallas (${loaded}/${total})`,
            });
          },
          { gentle: false, includeNestedChunks: true }
        );
        setBundleProgress({ loaded: bundleResult.loaded, total: bundleResult.total });

        // Phase 3 (82% -> 100%): Persist HTML pages + ALL /_next/static/* JS/CSS chunks into Cache Storage for PWA & F5 reloads
        emitDownloadState(true, {
          current: 83,
          total: 100,
          label: "Guardando caché persistente de PWA...",
        });
        pwaCacheResult = await warmStaffPwaCache(scope, (current, total, label) => {
          const pct = computeUnifiedDownloadPercent("pwa_cache", current, total);
          emitDownloadState(true, {
            current: pct,
            total: 100,
            label,
          });
        });
      }

      await refreshLocalState();
      window.dispatchEvent(
        new CustomEvent("ytl-vault-updated", {
          detail: {
            totalRecords: res.totalRecords,
            downloadedCollections: res.downloadedCollections,
          },
        })
      );

      if (bundleResult.total > 0 && bundleResult.loaded < bundleResult.total) {
        toast({
          title: "Copia offline descargada parcialmente",
          description: `Se guardaron ${res.totalRecords.toLocaleString("es-AR")} registros y ${bundleResult.loaded}/${bundleResult.total} pantallas. Tocá actualizar con señal estable para completar las restantes.`,
          variant: "destructive",
        });
      } else {
        toast({
          title: "Copia offline y precarga listas",
          description: `Se guardaron ${res.totalRecords.toLocaleString("es-AR")} registros, ${bundleResult.loaded}/${bundleResult.total} pantallas y ${pwaCacheResult.cachedAssets} archivos PWA para trabajar sin señal.`,
        });
      }
      return true;
    } finally {
      setExplicitOfflineDownloadInFlight(false);
      emitDownloadState(false, null);
    }
  }, [access.vaultActive, access.isAuthorizedCompanyPc, userRole, refreshLocalState, toast]);

  const toggleAdminPersonalOffline = useCallback(
    async (enabled: boolean) => {
      if (userRole !== "admin") return;
      setAdminLocalOfflineEnabled(enabled);
      setLocalAdminEnabledState(enabled);
      setStaffOfflineVaultActiveFlag(enabled || access.isAuthorizedCompanyPc);

      if (enabled) {
        setExplicitOfflineDownloadInFlight(true);
        window.dispatchEvent(new Event("ytl-offline-policy-changed"));
        toast({
          title: "Modo Offline activado en este dispositivo",
          description: "Descargando datos y precargando todas las pantallas para uso sin señal...",
        });
        await downloadNow();
      } else if (!access.isAuthorizedCompanyPc) {
        await Promise.all([
          vaultClearDataStores({ keepDeviceIdentity: true }),
          clearStaffPwaPageCache(),
        ]);
        await refreshLocalState();
        window.dispatchEvent(new Event("ytl-offline-policy-changed"));
        toast({
          title: "Modo Offline desactivado",
          description: "Se limpió la copia local de este dispositivo.",
        });
      } else {
        window.dispatchEvent(new Event("ytl-offline-policy-changed"));
        toast({
          title: "Modo personal desactivado",
          description: "Esta PC sigue habilitada como PC de Empresa para empleados.",
        });
      }
    },
    [userRole, access.isAuthorizedCompanyPc, downloadNow, refreshLocalState, toast]
  );

  const persistOfflinePolicy = useCallback(
    async (nextDevices: AuthorizedOfflineDevice[]) => {
      const currentSettings =
        (await getDocumentById<GeneralSettings>("settings", "general")) || {};
      const nextOfflineConfig: OfflineDevicePolicyConfig = {
        ...(currentSettings.offlineConfig || {}),
        authorizedDevices: nextDevices,
        autoSyncOnReconnect: true,
        updatedAt: new Date().toISOString(),
      };
      await saveDocument("settings", { offlineConfig: nextOfflineConfig }, "general");
      setAuthorizedDevices(nextDevices);
      setHasRemotePolicyLoaded(true);
      window.dispatchEvent(new Event("ytl-offline-policy-changed"));
    },
    []
  );

  const authorizeCurrentPcForEmployees = useCallback(
    async (rawLabel: string) => {
      if (userRole !== "admin" || !deviceId) return false;
      if (!navigator.onLine) {
        toast({
          title: "Requiere conexión",
          description: "Conectate a internet para autorizar esta PC de la empresa.",
          variant: "destructive",
        });
        return false;
      }
      const label = rawLabel.trim() || `PC Empresa (${deviceInfo})`;
      setIsUpdatingPolicy(true);
      try {
        const nowIso = new Date().toISOString();
        const newEntry: AuthorizedOfflineDevice = {
          deviceId,
          label,
          deviceInfo,
          allowedForEmployees: true,
          authorizedAt: nowIso,
          authorizedBy: (user as any)?.fullName || (user as any)?.email || "Administrador",
          authorizedById: user?.id,
          lastSeenAt: nowIso,
          revoked: false,
        };

        const filtered = authorizedDevices.filter((d) => d.deviceId !== deviceId);
        const nextList = [newEntry, ...filtered];
        setExplicitOfflineDownloadInFlight(true);
        await persistOfflinePolicy(nextList);

        setCachedCompanyDeviceGrant(newEntry);
        setCachedCompanyGrantState(newEntry);
        setStaffOfflineVaultActiveFlag(true);

        toast({
          title: "PC de empresa autorizada",
          description: `"${label}" quedó habilitada para empleados. Descargando datos y precargando pantallas...`,
        });

        await downloadNow();
        return true;
      } catch {
        toast({
          title: "Error al autorizar PC",
          description: "No se pudo guardar la autorización en Firestore.",
          variant: "destructive",
        });
        return false;
      } finally {
        setIsUpdatingPolicy(false);
      }
    },
    [userRole, deviceId, deviceInfo, user, authorizedDevices, persistOfflinePolicy, downloadNow, toast]
  );

  const revokeCompanyDevice = useCallback(
    async (targetDeviceId: string) => {
      if (userRole !== "admin") return;
      if (!navigator.onLine) {
        toast({
          title: "Requiere conexión",
          description: "Conectate a internet para revocar un dispositivo.",
          variant: "destructive",
        });
        return;
      }
      setIsUpdatingPolicy(true);
      try {
        const nowIso = new Date().toISOString();
        const nextList = authorizedDevices.map((d) =>
          d.deviceId === targetDeviceId
            ? { ...d, allowedForEmployees: false, revoked: true, revokedAt: nowIso }
            : d
        );
        await persistOfflinePolicy(nextList);
        if (targetDeviceId === deviceId) {
          setCachedCompanyDeviceGrant(null);
          setCachedCompanyGrantState(null);
        }
        toast({
          title: "PC revocada",
          description:
            "Los empleados ya no podrán usar modo offline en ese equipo. Se limpiará su copia local al conectarse.",
        });
      } catch {
        toast({
          title: "Error",
          description: "No se pudo revocar el dispositivo.",
          variant: "destructive",
        });
      } finally {
        setIsUpdatingPolicy(false);
      }
    },
    [userRole, authorizedDevices, deviceId, persistOfflinePolicy, toast]
  );

  const restoreCompanyDevice = useCallback(
    async (targetDeviceId: string) => {
      if (userRole !== "admin") return;
      if (!navigator.onLine) return;
      setIsUpdatingPolicy(true);
      try {
        const nextList = authorizedDevices.map((d) =>
          d.deviceId === targetDeviceId
            ? {
                ...d,
                allowedForEmployees: true,
                revoked: false,
                revokedAt: undefined,
                lastSeenAt: new Date().toISOString(),
              }
            : d
        );
        await persistOfflinePolicy(nextList);
        const restored = nextList.find((d) => d.deviceId === targetDeviceId);
        if (targetDeviceId === deviceId && restored) {
          setCachedCompanyDeviceGrant(restored);
          setCachedCompanyGrantState(restored);
        }
        toast({
          title: "PC reactivada",
          description: "La PC de la empresa volvió a quedar autorizada para empleados.",
        });
      } finally {
        setIsUpdatingPolicy(false);
      }
    },
    [userRole, authorizedDevices, deviceId, persistOfflinePolicy, toast]
  );

  const removeCompanyDevice = useCallback(
    async (targetDeviceId: string) => {
      if (userRole !== "admin") return;
      if (!navigator.onLine) return;
      setIsUpdatingPolicy(true);
      try {
        const nextList = authorizedDevices.filter((d) => d.deviceId !== targetDeviceId);
        await persistOfflinePolicy(nextList);
        if (targetDeviceId === deviceId) {
          setCachedCompanyDeviceGrant(null);
          setCachedCompanyGrantState(null);
        }
        toast({
          title: "Dispositivo eliminado",
          description: "Se quitó el registro de la lista de PCs de empresa.",
        });
      } finally {
        setIsUpdatingPolicy(false);
      }
    },
    [userRole, authorizedDevices, deviceId, persistOfflinePolicy, toast]
  );

  const clearLocalVault = useCallback(async () => {
    await Promise.all([
      vaultClearDataStores({ keepDeviceIdentity: true }),
      clearStaffPwaPageCache(),
    ]);
    if (userRole === "admin" && !access.isAuthorizedCompanyPc) {
      setAdminLocalOfflineEnabled(false);
      setLocalAdminEnabledState(false);
    }
    await refreshLocalState();
    window.dispatchEvent(new Event("ytl-offline-policy-changed"));
    toast({
      title: "Copia local eliminada",
      description: "Se borraron los datos y la caché offline de este dispositivo.",
    });
  }, [userRole, access.isAuthorizedCompanyPc, refreshLocalState, toast]);

  const exportBackupJson = useCallback(async () => {
    if (userRole !== "admin") return;
    const json = await exportOfflineVaultBackupJson();
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `respaldo-yo-te-llevo-${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast({
      title: "Respaldo descargado",
      description: "Se guardó una copia JSON local en tu dispositivo.",
    });
  }, [userRole, toast]);

  const discardPendingItem = useCallback((itemId: string) => {
    discardOfflineQueueItem(itemId);
    setPendingQueue(getOfflineQueue());
  }, []);

  return {
    deviceId,
    deviceInfo,
    isOnline,
    userRole,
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
    discardPendingItem,
    refreshLocalState,
  };
}

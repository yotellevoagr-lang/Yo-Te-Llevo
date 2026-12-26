"use client";

import React, { Component, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, WifiOff, RefreshCw, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { isStaffOfflineVaultActiveSync } from "@/lib/offline-vault-db";
import {
  getStaffRoutesForScope,
  isSupportedOfflineStaffRoute,
  resolveOfflineViewportTarget,
  shouldInterceptOfflineDashboardLink,
  type StaffDashboardScope,
} from "@/lib/offline-nav-utils";

type PageLoader = () => Promise<{ default: React.ComponentType<any> }>;
type NestedChunkLoader = () => Promise<unknown>;
type ProgressListener = (loaded: number, total: number, route: string) => void;

interface ScopePreloadState {
  promise: Promise<{ loaded: number; total: number; failed: string[] }>;
  accelerated: boolean;
  listeners: Set<ProgressListener>;
}

// Module-level cache of already-loaded client page components (0ms instant mount offline!)
const loadedSectionComponents = new Map<string, React.ComponentType<any>>();
const preloadedScopes = new Set<StaffDashboardScope>();
const inflightScopePreloads = new Map<StaffDashboardScope, ScopePreloadState>();
const nestedPreloadedScopes = new Set<StaffDashboardScope>();

let explicitDownloadInFlight = false;

export function setExplicitOfflineDownloadInFlight(active: boolean) {
  explicitDownloadInFlight = active;
}

function waitIdle(delayMs: number): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window !== "undefined" && "requestIdleCallback" in window) {
      (window as any).requestIdleCallback(() => setTimeout(resolve, delayMs), {
        timeout: Math.max(600, delayMs + 300),
      });
    } else {
      setTimeout(resolve, delayMs);
    }
  });
}

async function loadSectionRegistry(scope: StaffDashboardScope): Promise<{
  loaders: Record<string, PageLoader>;
  nestedLoaders: NestedChunkLoader[];
}> {
  // In next dev, skip loading the 58-route offline manifest so Turbopack doesn't compile
  // every admin & employee page into memory on every route visit (full offline manifest stays active in production builds).
  if (process.env.NODE_ENV !== "production") {
    return { loaders: {}, nestedLoaders: [] };
  }
  if (scope === "admin") {
    const mod = await import("./offline-admin-sections");
    return {
      loaders: mod.ADMIN_OFFLINE_SECTION_LOADERS,
      nestedLoaders: mod.ADMIN_OFFLINE_NESTED_CHUNK_LOADERS || [],
    };
  }
  const mod = await import("./offline-employee-sections");
  return {
    loaders: mod.EMPLOYEE_OFFLINE_SECTION_LOADERS,
    nestedLoaders: mod.EMPLOYEE_OFFLINE_NESTED_CHUNK_LOADERS || [],
  };
}

async function loadSingleSectionWithRetry(
  route: string,
  loader: PageLoader
): Promise<boolean> {
  if (loadedSectionComponents.has(route)) return true;

  for (let attempt = 0; attempt < 2; attempt++) {
    if (typeof navigator !== "undefined" && !navigator.onLine) return false;
    try {
      const mod = await loader();
      if (mod?.default) {
        loadedSectionComponents.set(route, mod.default);
        return true;
      }
    } catch {
      // Retry once after brief pause (handles dev-server cold compilation or transient network hiccup)
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }
  }
  return loadedSectionComponents.has(route);
}

/**
 * Preloads ALL JS page bundles (and optionally nested next/dynamic sub-modules) for the staff scope.
 * - Counts ONLY truly loaded modules (never false-positives on failed imports!).
 * - Retries any failed chunk once.
 * - If a gentle background preload is already running and the user clicks "Descargar",
 *   it immediately accelerates the in-flight run and attaches the progress listener!
 * - Costs ZERO Firestore reads.
 */
export async function preloadStaffSectionBundles(
  scope: StaffDashboardScope,
  onProgress?: ProgressListener,
  options?: { gentle?: boolean; includeNestedChunks?: boolean }
): Promise<{ loaded: number; total: number; failed: string[] }> {
  const gentle = Boolean(options?.gentle);
  const includeNestedChunks = Boolean(options?.includeNestedChunks);

  const existing = inflightScopePreloads.get(scope);
  if (existing) {
    if (onProgress) existing.listeners.add(onProgress);
    // Upgrade gentle background run immediately when user triggers explicit download!
    if (!gentle) {
      existing.accelerated = true;
    }
    const baseResult = await existing.promise;
    // If any routes failed during the first pass and caller wants an explicit full download, retry missing ones once
    if (!gentle && baseResult.failed.length > 0 && (typeof navigator === "undefined" || navigator.onLine)) {
      const { loaders } = await loadSectionRegistry(scope);
      for (const route of baseResult.failed) {
        const loader = loaders[route];
        if (loader) {
          await loadSingleSectionWithRetry(route, loader);
        }
      }
    }
    if (includeNestedChunks && !nestedPreloadedScopes.has(scope)) {
      const { nestedLoaders } = await loadSectionRegistry(scope);
      await preloadNestedChunks(scope, nestedLoaders);
    }
    const finalCount = getLoadedSectionCount(scope);
    const routes = getStaffRoutesForScope(scope);
    const remainingFailed = routes.filter((r) => !loadedSectionComponents.has(r));
    if (finalCount.loaded >= finalCount.total) {
      preloadedScopes.add(scope);
    }
    return { loaded: finalCount.loaded, total: finalCount.total, failed: remainingFailed };
  }

  const state: ScopePreloadState = {
    promise: Promise.resolve({ loaded: 0, total: 0, failed: [] }),
    accelerated: !gentle,
    listeners: new Set<ProgressListener>(),
  };
  if (onProgress) state.listeners.add(onProgress);

  const notify = (loadedCount: number, totalCount: number, route: string) => {
    for (const cb of state.listeners) {
      try {
        cb(loadedCount, totalCount, route);
      } catch {
        // Ignore listener errors
      }
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("ytl-bundles-progress", {
          detail: { scope, loaded: loadedCount, total: totalCount },
        })
      );
    }
  };

  state.promise = (async () => {
    const { loaders, nestedLoaders } = await loadSectionRegistry(scope);
    const entries = Object.entries(loaders);
    const total = entries.length;
    const failed: string[] = [];

    let idx = 0;
    while (idx < entries.length) {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        break;
      }

      const batchSize = state.accelerated ? 3 : 1;
      const batch = entries.slice(idx, idx + batchSize);
      idx += batch.length;

      await Promise.allSettled(
        batch.map(async ([route, loader]) => {
          const ok = await loadSingleSectionWithRetry(route, loader);
          if (!ok) {
            failed.push(route);
          }
          const currentLoaded = getLoadedSectionCount(scope).loaded;
          notify(currentLoaded, total, route);
        })
      );

      if (!state.accelerated && idx < entries.length) {
        await waitIdle(180);
      }
    }

    if (includeNestedChunks && !nestedPreloadedScopes.has(scope)) {
      await preloadNestedChunks(scope, nestedLoaders);
    }

    const finalLoaded = getLoadedSectionCount(scope).loaded;
    const finalFailed = entries
      .map(([route]) => route)
      .filter((route) => !loadedSectionComponents.has(route));

    if (finalLoaded >= total) {
      preloadedScopes.add(scope);
    }

    notify(finalLoaded, total, "complete");
    return { loaded: finalLoaded, total, failed: finalFailed };
  })().finally(() => {
    inflightScopePreloads.delete(scope);
  });

  inflightScopePreloads.set(scope, state);
  return state.promise;
}

async function preloadNestedChunks(
  scope: StaffDashboardScope,
  nestedLoaders: NestedChunkLoader[]
): Promise<void> {
  if (nestedLoaders.length === 0) {
    nestedPreloadedScopes.add(scope);
    return;
  }
  const batchSize = 4;
  for (let i = 0; i < nestedLoaders.length; i += batchSize) {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    const batch = nestedLoaders.slice(i, i + batchSize);
    await Promise.allSettled(batch.map((loader) => loader().catch(() => null)));
  }
  nestedPreloadedScopes.add(scope);
}

export function getLoadedSectionCount(scope: StaffDashboardScope): { loaded: number; total: number } {
  const routes = getStaffRoutesForScope(scope);
  let loaded = 0;
  for (const r of routes) {
    if (loadedSectionComponents.has(r)) loaded++;
  }
  return { loaded, total: routes.length };
}

/**
 * Hook that enables seamless, network-free section navigation inside Admin and Employee dashboards when offline.
 * - Preloads the current section AND gently warms all other sections when online & authorized
 *   (never colliding with an explicit downloadNow()).
 * - Intercepts sidebar, portal, and internal links before Next.js App Router attempts a failing RSC network fetch.
 * - Handles offline cold reloads served from the PWA dashboard shell HTML.
 */
export function useOfflineDashboardNavigation(
  scope: StaffDashboardScope,
  nextPathname: string
) {
  const router = useRouter();
  const [mountedChildrenRoute, setMountedChildrenRoute] = useState<string>(nextPathname);
  const [offlinePath, setOfflinePath] = useState<string | null>(() => {
    if (typeof window !== "undefined" && !navigator.onLine) {
      const browserPath = isSupportedOfflineStaffRoute(scope, window.location.pathname);
      if (browserPath && browserPath !== nextPathname) {
        return browserPath;
      }
    }
    return null;
  });
  const [bundlesReady, setBundlesReady] = useState<boolean>(() => preloadedScopes.has(scope));
  // Tracks whether we mutated window.history via pushState while offline so Next.js 16's
  // synchronous usePathname() update NEVER overwrites `mountedChildrenRoute`!
  const offlineOverrideActiveRef = useRef<boolean>(offlinePath !== null);
  const mountedChildrenRouteRef = useRef<string>(mountedChildrenRoute);
  const offlinePathRef = useRef<string | null>(offlinePath);

  useEffect(() => {
    mountedChildrenRouteRef.current = mountedChildrenRoute;
  }, [mountedChildrenRoute]);

  useEffect(() => {
    offlinePathRef.current = offlinePath;
  }, [offlinePath]);

  const enterOfflineRoute = useCallback(
    (matchedRoute: string, rawHref?: string) => {
      offlineOverrideActiveRef.current = true;
      offlinePathRef.current = matchedRoute;
      if (typeof window !== "undefined" && window.location.pathname !== matchedRoute) {
        window.history.pushState({ ytlOfflineNav: true }, "", rawHref || matchedRoute);
      }
      setOfflinePath(matchedRoute);
    },
    []
  );

  // In production with Offline Vault active, gently cache the visited section module so offline return is 0ms.
  // Never eagerly import the 40-route manifest in dev mode or when Offline Vault is disabled (keeps navigation instant!).
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof window === "undefined" || !navigator.onLine) return;
    if (!isStaffOfflineVaultActiveSync()) return;
    if (offlineOverrideActiveRef.current) return;
    const matched = isSupportedOfflineStaffRoute(scope, nextPathname);
    if (!matched || loadedSectionComponents.has(matched)) return;

    const timer = setTimeout(() => {
      if (!navigator.onLine || !isStaffOfflineVaultActiveSync()) return;
      void loadSectionRegistry(scope)
        .then(({ loaders }) => loaders[matched]?.())
        .then((mod) => {
          if (mod?.default) {
            loadedSectionComponents.set(matched, mod.default);
            const counts = getLoadedSectionCount(scope);
            window.dispatchEvent(
              new CustomEvent("ytl-bundles-progress", {
                detail: { scope, loaded: counts.loaded, total: counts.total },
              })
            );
          }
        })
        .catch(() => {});
    }, 2500);

    return () => clearTimeout(timer);
  }, [scope, nextPathname]);

  const warmBundlesIfAuthorized = useCallback(() => {
    // Never bombard Next.js dev server with 40 background route compilations
    if (process.env.NODE_ENV !== "production") return;
    if (typeof window === "undefined" || !navigator.onLine) return;
    if (!isStaffOfflineVaultActiveSync()) return;
    // Never hijack or compete with an explicit downloadNow() run!
    if (explicitDownloadInFlight) return;
    if (preloadedScopes.has(scope)) {
      setBundlesReady(true);
      return;
    }

    // Gentle 1-by-1 background warm-up in production PWA (nested chunks load on explicit downloadNow)
    void preloadStaffSectionBundles(scope, undefined, {
      gentle: true,
      includeNestedChunks: false,
    }).then(({ loaded, total }) => {
      if (loaded >= total) setBundlesReady(true);
    });
  }, [scope]);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;

    const timer = setTimeout(() => {
      warmBundlesIfAuthorized();
    }, 5000);

    const onPolicyOrVaultChange = () => {
      warmBundlesIfAuthorized();
    };

    const onOnline = () => {
      warmBundlesIfAuthorized();
      // Keep rendering the active offlinePath seamlessly when internet returns so we NEVER
      // snap the user back to an older mounted `{children}`. The next online link click
      // cleanly hands navigation back to Next.js App Router.
    };

    window.addEventListener("ytl-offline-policy-changed", onPolicyOrVaultChange);
    window.addEventListener("ytl-vault-updated", onPolicyOrVaultChange);
    window.addEventListener("online", onOnline);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("ytl-offline-policy-changed", onPolicyOrVaultChange);
      window.removeEventListener("ytl-vault-updated", onPolicyOrVaultChange);
      window.removeEventListener("online", onOnline);
    };
  }, [warmBundlesIfAuthorized]);

  // Listen to Service Worker RSC failure messages: only mount locally if genuinely offline OR the bundle is already cached in RAM
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data;
      if (data?.type !== "YTL_OFFLINE_RSC_FAILED" || typeof data.pathname !== "string") return;
      const matched = isSupportedOfflineStaffRoute(scope, data.pathname);
      if (!matched) return;
      if (!navigator.onLine || loadedSectionComponents.has(matched)) {
        enterOfflineRoute(matched);
      }
    };
    navigator.serviceWorker.addEventListener("message", onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", onSwMessage);
    };
  }, [scope, enterOfflineRoute]);

  // ONLY update `mountedChildrenRoute` when Next.js actually performed a real navigation
  // (i.e., NOT caused by our own offline `window.history.pushState`!).
  useEffect(() => {
    if (!offlineOverrideActiveRef.current && offlinePath === null) {
      setMountedChildrenRoute(nextPathname);
    }
  }, [nextPathname, offlinePath]);

  useEffect(() => {
    const onPopState = () => {
      const matched = isSupportedOfflineStaffRoute(scope, window.location.pathname);
      if (!matched) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        offlineOverrideActiveRef.current = true;
        setOfflinePath(matched);
      } else if (offlineOverrideActiveRef.current) {
        setOfflinePath(matched);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [scope]);

  // Capture-phase click interceptor on document while the staff dashboard is mounted:
  // Catches sidebar links, in-page links, AND Radix Portal links (Sheets/Dialogs/Dropdowns)
  // BEFORE Next.js App Router attempts a failing RSC network fetch!
  useEffect(() => {
    const onDocumentClickCapture = (e: MouseEvent) => {
      if (typeof navigator === "undefined") return;

      const targetEl = e.target as HTMLElement | null;
      const anchor = targetEl?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;

      const rawHref = anchor.getAttribute("href");
      const sameOrigin = anchor.origin === window.location.origin;
      const isModifiedClick =
        e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0;

      // Case A: Offline -> intercept and mount local preloaded page immediately
      if (!navigator.onLine) {
        const matchedRoute = shouldInterceptOfflineDashboardLink({
          scope,
          isOnline: false,
          href: rawHref,
          target: anchor.getAttribute("target"),
          isModifiedClick,
          sameOrigin,
        });

        if (!matchedRoute) return;

        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        enterOfflineRoute(matchedRoute, rawHref || matchedRoute);
        return;
      }

      // Case B: Online AFTER an offline session -> cleanly hand back control to Next.js App Router
      if (offlineOverrideActiveRef.current && !isModifiedClick && sameOrigin && rawHref) {
        const targetAttr = anchor.getAttribute("target");
        if (targetAttr && targetAttr !== "_self") return;
        const matchedRoute = isSupportedOfflineStaffRoute(scope, rawHref);
        if (!matchedRoute) return;

        if (matchedRoute === offlinePathRef.current) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }

        // Release offline override so Next.js renders the newly clicked route cleanly
        offlineOverrideActiveRef.current = false;
        offlinePathRef.current = null;
        setOfflinePath(null);

        // If user clicked back to the originally mounted Next.js route, ensure URL syncs cleanly
        if (matchedRoute === mountedChildrenRouteRef.current) {
          e.preventDefault();
          e.stopPropagation();
          if (window.location.pathname !== matchedRoute) {
            window.history.pushState({}, "", rawHref);
          }
          setMountedChildrenRoute(matchedRoute);
        }
      }
    };

    document.addEventListener("click", onDocumentClickCapture, true);
    return () => {
      document.removeEventListener("click", onDocumentClickCapture, true);
    };
  }, [scope, enterOfflineRoute]);

  const handleDashboardClickCapture = useCallback((_e: React.MouseEvent<HTMLElement>) => {
    // Handled globally at document capture phase while dashboard layout is mounted
  }, []);

  const navigateOfflineSection = useCallback(
    (href: string) => {
      const matched = isSupportedOfflineStaffRoute(scope, href);
      if (!matched) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        enterOfflineRoute(matched, href);
      } else {
        offlineOverrideActiveRef.current = false;
        offlinePathRef.current = null;
        setOfflinePath(null);
        router.push(href);
      }
    },
    [scope, router, enterOfflineRoute]
  );

  return {
    effectivePathname: offlinePath ?? nextPathname,
    offlinePath,
    mountedChildrenRoute,
    nextPathname,
    bundlesReady,
    handleDashboardClickCapture,
    navigateOfflineSection,
    clearOfflinePath: () => {
      offlineOverrideActiveRef.current = false;
      offlinePathRef.current = null;
      setOfflinePath(null);
    },
  };
}

class OfflineSectionErrorBoundary extends Component<
  { routeKey: string; onBackHome: () => void; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { routeKey: string; onBackHome: () => void; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: { routeKey: string }) {
    if (prevProps.routeKey !== this.props.routeKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex items-center justify-center py-16">
          <Card className="max-w-md w-full border-amber-500/40">
            <CardContent className="p-6 text-center space-y-4">
              <div className="mx-auto w-12 h-12 rounded-full bg-amber-500/15 text-amber-600 flex items-center justify-center">
                <WifiOff className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-semibold">No se pudo abrir esta vista sin señal</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Al volver internet se terminará de descargar automáticamente en segundo plano.
                  Podés seguir trabajando en el resto del panel.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
                <Button size="sm" variant="outline" onClick={this.props.onBackHome}>
                  <ArrowLeft className="w-4 h-4 mr-1.5" />
                  Volver al inicio
                </Button>
                <Button size="sm" onClick={() => this.setState({ hasError: false })}>
                  <RefreshCw className="w-4 h-4 mr-1.5" />
                  Reintentar
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      );
    }
    return this.props.children;
  }
}

export function OfflineDashboardViewport({
  scope,
  offlinePath,
  mountedChildrenRoute,
  nextPathname,
  onReturnHome,
  children,
}: {
  scope: StaffDashboardScope;
  offlinePath: string | null;
  mountedChildrenRoute?: string;
  nextPathname?: string;
  onReturnHome: () => void;
  children: React.ReactNode;
}) {
  const [resolvedState, setResolvedState] = useState<{
    route: string | null;
    comp: React.ComponentType<any> | null;
    failed: boolean;
    loading: boolean;
  }>({ route: null, comp: null, failed: false, loading: false });

  // Compare offlinePath against `mountedChildrenRoute` (the route Next.js genuinely rendered online),
  // NEVER against `usePathname()`, which Next.js 16 mutates synchronously on `window.history.pushState`.
  const target = resolveOfflineViewportTarget({
    offlinePath,
    mountedChildrenRoute: mountedChildrenRoute ?? nextPathname ?? "",
  });
  const activeRoute = target.mode === "offline_component" ? target.route : null;
  const syncCachedComp = activeRoute ? loadedSectionComponents.get(activeRoute) ?? null : null;

  useEffect(() => {
    if (!activeRoute) {
      setResolvedState({ route: null, comp: null, failed: false, loading: false });
      return;
    }

    const cached = loadedSectionComponents.get(activeRoute);
    if (cached) {
      setResolvedState({ route: activeRoute, comp: cached, failed: false, loading: false });
      return;
    }

    // Not in RAM (e.g. cold offline PWA launch): dynamically import from SW Cache Storage!
    let cancelled = false;
    setResolvedState({ route: activeRoute, comp: null, failed: false, loading: true });

    loadSectionRegistry(scope)
      .then(({ loaders }) => {
        const loader = loaders[activeRoute];
        if (!loader) throw new Error("Section not registered");
        return loader();
      })
      .then((mod) => {
        if (cancelled) return;
        if (mod?.default) {
          loadedSectionComponents.set(activeRoute, mod.default);
          setResolvedState({
            route: activeRoute,
            comp: mod.default,
            failed: false,
            loading: false,
          });
        } else {
          setResolvedState({ route: activeRoute, comp: null, failed: true, loading: false });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedState({ route: activeRoute, comp: null, failed: true, loading: false });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeRoute, scope]);

  if (!activeRoute) {
    return <>{children}</>;
  }

  const activeComp =
    syncCachedComp ?? (resolvedState.route === activeRoute ? resolvedState.comp : null);
  const isLoadingCurrent =
    !activeComp && (resolvedState.route !== activeRoute || resolvedState.loading);

  if (isLoadingCurrent) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
        <p className="text-xs font-medium">Cargando sección desde caché local...</p>
      </div>
    );
  }

  if (!activeComp) {
    return (
      <div className="flex items-center justify-center py-16">
        <Card className="max-w-md w-full border-amber-500/40">
          <CardContent className="p-6 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-full bg-amber-500/15 text-amber-600 flex items-center justify-center">
              <WifiOff className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-semibold">Sección aún no descargada en caché local</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Conectate un momento y tocá <strong>Actualizar copia offline</strong> (y esperá a que
                llegue al 100%) para guardar todas las pantallas y datos en este dispositivo.
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={onReturnHome}>
              <ArrowLeft className="w-4 h-4 mr-1.5" />
              Volver al inicio del panel
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const ActiveSectionComponent = activeComp;

  return (
    <OfflineSectionErrorBoundary routeKey={activeRoute} onBackHome={onReturnHome}>
      <Suspense
        fallback={
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
            <p className="text-xs font-medium">Abriendo sección offline...</p>
          </div>
        }
      >
        <ActiveSectionComponent key={activeRoute} />
      </Suspense>
    </OfflineSectionErrorBoundary>
  );
}

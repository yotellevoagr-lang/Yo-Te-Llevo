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
  shouldInterceptOfflineDashboardLink,
  type StaffDashboardScope,
} from "@/lib/offline-nav-utils";

type PageLoader = () => Promise<{ default: React.ComponentType<any> }>;

// Module-level cache of already-loaded client page components (0ms instant mount offline!)
const loadedSectionComponents = new Map<string, React.ComponentType<any>>();
const preloadedScopes = new Set<StaffDashboardScope>();
const inflightScopePreloads = new Map<StaffDashboardScope, Promise<{ loaded: number; total: number }>>();

function waitIdle(delayMs: number): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window !== "undefined" && "requestIdleCallback" in window) {
      (window as any).requestIdleCallback(() => setTimeout(resolve, delayMs), {
        timeout: Math.max(800, delayMs + 400),
      });
    } else {
      setTimeout(resolve, delayMs);
    }
  });
}

async function loadSectionRegistry(scope: StaffDashboardScope): Promise<Record<string, PageLoader>> {
  if (scope === "admin") {
    const mod = await import("./offline-admin-sections");
    return mod.ADMIN_OFFLINE_SECTION_LOADERS;
  }
  const mod = await import("./offline-employee-sections");
  return mod.EMPLOYEE_OFFLINE_SECTION_LOADERS;
}

/**
 * Gently preloads all JS page bundles for the given staff dashboard scope into memory & browser/SW cache.
 * Runs sequentially (1-by-1 with idle pauses in background mode, or batch 3 in explicit download mode)
 * so it NEVER blocks dev server startup or UI responsiveness, and costs ZERO Firestore reads.
 */
export async function preloadStaffSectionBundles(
  scope: StaffDashboardScope,
  onProgress?: (loaded: number, total: number, route: string) => void,
  options?: { gentle?: boolean }
): Promise<{ loaded: number; total: number }> {
  const existingPromise = inflightScopePreloads.get(scope);
  if (existingPromise) return existingPromise;

  const gentle = Boolean(options?.gentle);

  const promise = (async () => {
    const loaders = await loadSectionRegistry(scope);
    const entries = Object.entries(loaders);
    const total = entries.length;
    let loaded = 0;

    const batchSize = gentle ? 1 : 3;
    for (let i = 0; i < entries.length; i += batchSize) {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        break;
      }
      const batch = entries.slice(i, i + batchSize);
      await Promise.allSettled(
        batch.map(async ([route, loader]) => {
          if (loadedSectionComponents.has(route)) {
            loaded++;
            onProgress?.(loaded, total, route);
            return;
          }
          try {
            const mod = await loader();
            if (mod?.default) {
              loadedSectionComponents.set(route, mod.default);
            }
          } catch {
            // Skip individual chunk errors gracefully
          } finally {
            loaded++;
            onProgress?.(loaded, total, route);
          }
        })
      );

      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("ytl-bundles-progress", {
            detail: { scope, loaded, total },
          })
        );
      }

      if (gentle && i + batchSize < entries.length) {
        await waitIdle(220);
      }
    }

    if (loaded >= total) {
      preloadedScopes.add(scope);
    }
    return { loaded, total };
  })().finally(() => {
    inflightScopePreloads.delete(scope);
  });

  inflightScopePreloads.set(scope, promise);
  return promise;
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
 * - Preloads the current section AND gently warms all other sections 1-by-1 in the background while online
 *   whenever offline vault is active (in BOTH PWA production and preview, with 0 Firestore reads!).
 * - Intercepts sidebar, portal, and internal links before Next.js App Router attempts a failing RSC network fetch.
 */
export function useOfflineDashboardNavigation(
  scope: StaffDashboardScope,
  nextPathname: string
) {
  const router = useRouter();
  const [offlinePath, setOfflinePath] = useState<string | null>(null);
  const [bundlesReady, setBundlesReady] = useState<boolean>(() => preloadedScopes.has(scope));
  const lastNextPathRef = useRef(nextPathname);

  // Always cache the module of whichever section the user visits online so returning to it offline is 0ms
  useEffect(() => {
    if (typeof window === "undefined" || !navigator.onLine) return;
    const matched = isSupportedOfflineStaffRoute(scope, nextPathname);
    if (!matched || loadedSectionComponents.has(matched)) return;

    const timer = setTimeout(() => {
      if (!navigator.onLine) return;
      void loadSectionRegistry(scope)
        .then((registry) => registry[matched]?.())
        .then((mod) => {
          if (mod?.default) {
            loadedSectionComponents.set(matched, mod.default);
          }
        })
        .catch(() => {});
    }, 600);

    return () => clearTimeout(timer);
  }, [scope, nextPathname]);

  const warmBundlesIfAuthorized = useCallback(() => {
    if (typeof window === "undefined" || !navigator.onLine) return;
    if (!isStaffOfflineVaultActiveSync()) return;

    // Gentle 1-by-1 preload works in BOTH production PWA and preview without stalling the dev server!
    void preloadStaffSectionBundles(scope, undefined, { gentle: true }).then(
      ({ loaded, total }) => {
        if (loaded >= total) setBundlesReady(true);
      }
    );

    // Also ask Next.js router to prefetch routes in production PWA
    if (process.env.NODE_ENV === "production") {
      const routes = getStaffRoutesForScope(scope);
      for (const route of routes) {
        try {
          router.prefetch(route);
        } catch {
          // Ignore prefetch failures
        }
      }
    }
  }, [scope, router]);

  useEffect(() => {
    const timer = setTimeout(() => {
      warmBundlesIfAuthorized();
    }, 2000);

    const onPolicyOrVaultChange = () => {
      warmBundlesIfAuthorized();
    };

    const onOnline = () => {
      warmBundlesIfAuthorized();
      setOfflinePath((currentOfflinePath) => {
        if (currentOfflinePath && currentOfflinePath !== lastNextPathRef.current) {
          router.replace(currentOfflinePath);
        }
        return null;
      });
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
  }, [warmBundlesIfAuthorized, router]);

  useEffect(() => {
    lastNextPathRef.current = nextPathname;
    if (typeof navigator !== "undefined" && navigator.onLine && offlinePath === nextPathname) {
      setOfflinePath(null);
    }
  }, [nextPathname, offlinePath]);

  useEffect(() => {
    const onPopState = () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const matched = isSupportedOfflineStaffRoute(scope, window.location.pathname);
        if (matched) {
          setOfflinePath(matched);
        }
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
      if (typeof navigator === "undefined" || navigator.onLine) return;

      const targetEl = e.target as HTMLElement | null;
      const anchor = targetEl?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;

      const rawHref = anchor.getAttribute("href");
      const sameOrigin = anchor.origin === window.location.origin;
      const isModifiedClick =
        e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0;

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

      if (window.location.pathname !== matchedRoute) {
        window.history.pushState({ ytlOfflineNav: true }, "", rawHref || matchedRoute);
      }
      setOfflinePath(matchedRoute);
    };

    document.addEventListener("click", onDocumentClickCapture, true);
    return () => {
      document.removeEventListener("click", onDocumentClickCapture, true);
    };
  }, [scope]);

  const handleDashboardClickCapture = useCallback((_e: React.MouseEvent<HTMLElement>) => {
    // Handled globally at document capture phase while dashboard layout is mounted
  }, []);

  const navigateOfflineSection = useCallback(
    (href: string) => {
      const matched = isSupportedOfflineStaffRoute(scope, href);
      if (!matched) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        if (window.location.pathname !== matched) {
          window.history.pushState({ ytlOfflineNav: true }, "", href);
        }
        setOfflinePath(matched);
      } else {
        setOfflinePath(null);
        router.push(href);
      }
    },
    [scope, router]
  );

  return {
    effectivePathname: offlinePath ?? nextPathname,
    offlinePath,
    nextPathname,
    bundlesReady,
    handleDashboardClickCapture,
    navigateOfflineSection,
    clearOfflinePath: () => setOfflinePath(null),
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
  nextPathname,
  onReturnHome,
  children,
}: {
  scope: StaffDashboardScope;
  offlinePath: string | null;
  nextPathname?: string;
  onReturnHome: () => void;
  children: React.ReactNode;
}) {
  const [resolvedComp, setResolvedComp] = useState<React.ComponentType<any> | null>(null);
  const [loadFailed, setLoadFailed] = useState<boolean>(false);
  const [loadingRoute, setLoadingRoute] = useState<boolean>(false);

  // If offlinePath is null OR matches the page Next.js ALREADY has mounted in RAM, render `{children}` directly!
  const isReturningToMountedRoute = Boolean(offlinePath && nextPathname && offlinePath === nextPathname);

  useEffect(() => {
    if (!offlinePath || isReturningToMountedRoute) {
      setResolvedComp(null);
      setLoadFailed(false);
      setLoadingRoute(false);
      return;
    }

    const cached = loadedSectionComponents.get(offlinePath);
    if (cached) {
      setResolvedComp(() => cached);
      setLoadFailed(false);
      setLoadingRoute(false);
      return;
    }

    let cancelled = false;
    setLoadingRoute(true);
    setLoadFailed(false);

    loadSectionRegistry(scope)
      .then((registry) => {
        const loader = registry[offlinePath];
        if (!loader) throw new Error("Section not registered");
        return loader();
      })
      .then((mod) => {
        if (cancelled) return;
        if (mod?.default) {
          loadedSectionComponents.set(offlinePath, mod.default);
          setResolvedComp(() => mod.default);
          setLoadFailed(false);
        } else {
          setLoadFailed(true);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoadingRoute(false);
      });

    return () => {
      cancelled = true;
    };
  }, [offlinePath, scope, isReturningToMountedRoute]);

  if (!offlinePath || isReturningToMountedRoute) {
    return <>{children}</>;
  }

  if (loadingRoute && !resolvedComp) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
        <p className="text-xs font-medium">Cargando sección desde caché local...</p>
      </div>
    );
  }

  if (loadFailed || !resolvedComp) {
    return (
      <div className="flex items-center justify-center py-16">
        <Card className="max-w-md w-full border-amber-500/40">
          <CardContent className="p-6 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-full bg-amber-500/15 text-amber-600 flex items-center justify-center">
              <WifiOff className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-semibold">Sección aún no terminada de precargar</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Dejá el panel abierto unos segundos con internet para que termine la precarga
                automática de todas las pantallas en la PWA. Mientras tanto podés seguir usando las
                demás secciones.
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

  const ActiveSectionComponent = resolvedComp;

  return (
    <OfflineSectionErrorBoundary routeKey={offlinePath} onBackHome={onReturnHome}>
      <Suspense
        fallback={
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
            <p className="text-xs font-medium">Abriendo sección offline...</p>
          </div>
        }
      >
        <ActiveSectionComponent key={offlinePath} />
      </Suspense>
    </OfflineSectionErrorBoundary>
  );
}

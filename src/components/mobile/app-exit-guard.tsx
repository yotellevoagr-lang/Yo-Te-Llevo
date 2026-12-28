"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { usePWAInstall } from "@/hooks/use-pwa-install";

const DOUBLE_BACK_WINDOW_MS = 2000;

/**
 * Mobile double-back-to-exit guard for installed PWA / Android TWA.
 * Active strictly on the client Home route ("/") inside an installed mobile app.
 * - First back tap: stays on "/" and shows "Tocá atrás de nuevo para salir".
 * - Second back tap within 2s: calls window.close() and lets native back exit.
 */
export function AppExitGuard() {
  const pathname = usePathname() || "/";
  const { mounted, isStandalone, isMobile } = usePWAInstall();

  const [showToast, setShowToast] = useState(false);
  const lastBackPressRef = useRef<number>(0);
  const resetTimerRef = useRef<number | null>(null);

  const isActive = mounted && isStandalone && isMobile && pathname === "/";

  useEffect(() => {
    if (!isActive || typeof window === "undefined") {
      return;
    }

    const ensureSentinel = () => {
      try {
        if (
          window.location.pathname === "/" &&
          !window.history.state?.__ytlExitGuard
        ) {
          window.history.pushState(
            { ...(window.history.state || {}), __ytlExitGuard: true },
            ""
          );
        }
      } catch {
        // Ignore history restrictions
      }
    };

    ensureSentinel();

    const handlePopState = () => {
      if (window.location.pathname !== "/") {
        return;
      }

      const now = Date.now();
      if (
        lastBackPressRef.current > 0 &&
        now - lastBackPressRef.current <= DOUBLE_BACK_WINDOW_MS
      ) {
        if (resetTimerRef.current !== null) {
          window.clearTimeout(resetTimerRef.current);
          resetTimerRef.current = null;
        }
        lastBackPressRef.current = 0;
        setShowToast(false);
        try {
          window.close();
        } catch {
          // Native TWA / PWA back stack exits when no sentinel is re-pushed
        }
        return;
      }

      lastBackPressRef.current = now;
      setShowToast(true);

      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
      resetTimerRef.current = window.setTimeout(() => {
        resetTimerRef.current = null;
        lastBackPressRef.current = 0;
        setShowToast(false);
        ensureSentinel();
      }, DOUBLE_BACK_WINDOW_MS);
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
      lastBackPressRef.current = 0;
      setShowToast(false);
    };
  }, [isActive]);

  if (!isActive || !showToast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-app-exit-toast="true"
      className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[110] pointer-events-none px-4 py-2.5 rounded-full bg-slate-950/90 text-white border border-white/15 shadow-xl backdrop-blur-md text-xs sm:text-sm font-medium whitespace-nowrap"
    >
      Tocá atrás de nuevo para salir
    </div>
  );
}

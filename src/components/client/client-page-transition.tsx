"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { isClientFacingRoute } from "@/lib/client-experience-utils";
import { cn } from "@/lib/utils";

/**
 * Smooth section-to-section navigation transition for customer-facing pages:
 * - Instant top 3px route progress ribbon upon internal link click
 * - Compositor-only (transform + opacity) stage reveal on route change
 * - Zero overhead on admin/employee/dev routes
 */
export function ClientPageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isClient = isClientFacingRoute(pathname);
  const [navState, setNavState] = useState<"idle" | "loading" | "finishing">("idle");
  const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevPathRef = useRef(pathname);

  // Trigger instant progress bar feedback when clicking internal client links
  useEffect(() => {
    if (!isClient) return;

    const handleClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;

      try {
        const dest = new URL(anchor.href, window.location.origin);
        if (dest.origin !== window.location.origin) return;
        if (!isClientFacingRoute(dest.pathname)) return;
        if (dest.pathname === window.location.pathname && dest.search === window.location.search) return;

        setNavState("loading");
        if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
        safetyTimerRef.current = setTimeout(() => setNavState("idle"), 4500);
      } catch {
        // Ignore malformed URLs
      }
    };

    document.addEventListener("click", handleClick, true);
    return () => {
      document.removeEventListener("click", handleClick, true);
      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
    };
  }, [isClient]);

  // Complete progress bar smoothly when pathname changes
  useEffect(() => {
    if (prevPathRef.current !== pathname) {
      prevPathRef.current = pathname;
      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
      if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
      setNavState("finishing");
      finishTimerRef.current = setTimeout(() => {
        setNavState("idle");
      }, 360);
    }
    return () => {
      if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
    };
  }, [pathname]);

  if (!isClient) {
    return <>{children}</>;
  }

  return (
    <>
      {navState !== "idle" && (
        <div
          aria-hidden="true"
          className="fixed top-0 left-0 right-0 z-[90] h-[3px] pointer-events-none overflow-hidden"
        >
          <div
            className={cn(
              "h-full bg-gradient-to-r from-primary via-amber-400 to-primary shadow-[0_0_10px_hsl(var(--primary)/0.65)]",
              navState === "loading" ? "ytl-route-bar-loading" : "ytl-route-bar-finish"
            )}
          />
        </div>
      )}
      <div key={pathname} className="ytl-page-stage">
        {children}
      </div>
    </>
  );
}

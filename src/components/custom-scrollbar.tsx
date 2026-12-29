"use client";

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TRACK_MARGIN = 14; // px top & bottom inset
const SVG_WIDTH = 48;
const CENTER_X = SVG_WIDTH / 2;
const WAVE_AMPLITUDE = 10.5;
const WAVE_CYCLES = 2.5; // Elegant sinuous S-curves like a flight route
const PIN_OFFSET = 22; // px from top/bottom of track to start/end of dotted path
const IDLE_HIDE_MS = 1350;

function samplePointOnRoute(t: number, pathHeight: number) {
  const clamped = Math.min(1, Math.max(0, t));
  const y = PIN_OFFSET + clamped * pathHeight;
  const x = CENTER_X + WAVE_AMPLITUDE * Math.sin(clamped * Math.PI * 2 * WAVE_CYCLES);
  return { x, y };
}

function buildRoutePath(startT: number, endT: number, pathHeight: number, steps = 80): string {
  const s = Math.min(1, Math.max(0, startT));
  const e = Math.min(1, Math.max(0, endT));
  const parts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = s + ((e - s) * i) / steps;
    const { x, y } = samplePointOnRoute(t, pathHeight);
    parts.push(`${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return parts.join(" ");
}

export function CustomScrollbar() {
  const pathname = usePathname();
  const trackRef = useRef<HTMLDivElement>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);
  const resizeDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScrollYRef = useRef(0);
  const lastTrackHeightRef = useRef(500);
  const lastProgressRef = useRef(0);

  const [isScrollable, setIsScrollable] = useState(false);
  const [isScrolling, setIsScrolling] = useState(false);
  const [isHovering, setIsHovering] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [trackHeight, setTrackHeight] = useState(500);
  const [progress, setProgress] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1); // 1 = flying down, -1 = flying up

  const dragStartYRef = useRef(0);
  const dragStartScrollTopRef = useRef(0);

  const computeMetrics = useCallback(() => {
    if (typeof window === "undefined") return;
    const docEl = document.documentElement;
    const viewportHeight = window.innerHeight;
    const scrollHeight = Math.max(docEl.scrollHeight, document.body?.scrollHeight || 0);
    const maxScroll = scrollHeight - viewportHeight;

    if (maxScroll <= 8) {
      setIsScrollable(false);
      return;
    }

    setIsScrollable(true);

    const nextTrackHeight = Math.max(180, viewportHeight - TRACK_MARGIN * 2);
    const currentScrollTop = window.scrollY || docEl.scrollTop || 0;
    const delta = currentScrollTop - lastScrollYRef.current;

    if (Math.abs(delta) > 1.5) {
      setDirection(delta > 0 ? 1 : -1);
      lastScrollYRef.current = currentScrollTop;
    }

    const nextProgress = Math.min(1, Math.max(0, currentScrollTop / maxScroll));
    if (nextTrackHeight !== lastTrackHeightRef.current) {
      lastTrackHeightRef.current = nextTrackHeight;
      setTrackHeight(nextTrackHeight);
    }
    if (Math.abs(nextProgress - lastProgressRef.current) > 0.002) {
      lastProgressRef.current = nextProgress;
      setProgress(nextProgress);
    }
  }, []);

  const scheduleHide = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      setIsScrolling(false);
    }, IDLE_HIDE_MS);
  }, []);

  useEffect(() => {
    computeMetrics();

    const handleScroll = () => {
      setIsScrolling(true);
      scheduleHide();
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        computeMetrics();
      });
    };

    const handleResize = () => {
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        computeMetrics();
      });
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleResize, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && document.body) {
      resizeObserver = new ResizeObserver(() => {
        if (resizeDebounceRef.current) clearTimeout(resizeDebounceRef.current);
        resizeDebounceRef.current = setTimeout(() => {
          resizeDebounceRef.current = null;
          handleResize();
        }, 150);
      });
      resizeObserver.observe(document.body);
      resizeObserver.observe(document.documentElement);
    }

    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleResize);
      if (resizeObserver) resizeObserver.disconnect();
      if (resizeDebounceRef.current) clearTimeout(resizeDebounceRef.current);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [computeMetrics, scheduleHide, pathname]);

  // Smooth dragging on the airplane
  useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (e: PointerEvent) => {
      const docEl = document.documentElement;
      const viewportHeight = window.innerHeight;
      const scrollHeight = Math.max(docEl.scrollHeight, document.body?.scrollHeight || 0);
      const maxScroll = scrollHeight - viewportHeight;
      const usablePath = Math.max(1, trackHeight - PIN_OFFSET * 2);

      const deltaY = e.clientY - dragStartYRef.current;
      const scrollDelta = (deltaY / usablePath) * maxScroll;
      window.scrollTo({
        top: Math.min(maxScroll, Math.max(0, dragStartScrollTopRef.current + scrollDelta)),
        behavior: "instant" as ScrollBehavior,
      });
    };

    const handlePointerUp = () => {
      setIsDragging(false);
      document.body.style.userSelect = "";
      scheduleHide();
    };

    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);

    return () => {
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [isDragging, trackHeight, scheduleHide]);

  const handlePlanePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragStartYRef.current = e.clientY;
    dragStartScrollTopRef.current = window.scrollY || document.documentElement.scrollTop || 0;
    setIsDragging(true);
    setIsScrolling(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
  };

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const clickY = e.clientY - rect.top;
    const usablePath = Math.max(1, rect.height - PIN_OFFSET * 2);
    const ratio = Math.min(1, Math.max(0, (clickY - PIN_OFFSET) / usablePath));

    const docEl = document.documentElement;
    const maxScroll = Math.max(docEl.scrollHeight, document.body?.scrollHeight || 0) - window.innerHeight;
    window.scrollTo({
      top: ratio * maxScroll,
      behavior: "smooth",
    });
  };

  const scrollToTop = (e: React.MouseEvent) => {
    e.stopPropagation();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const scrollToBottom = (e: React.MouseEvent) => {
    e.stopPropagation();
    const docEl = document.documentElement;
    const maxScroll = Math.max(docEl.scrollHeight, document.body?.scrollHeight || 0) - window.innerHeight;
    window.scrollTo({ top: maxScroll, behavior: "smooth" });
  };

  const pathHeight = Math.max(80, trackHeight - PIN_OFFSET * 2);

  // Full sinuous dotted route path
  const fullRoutePath = useMemo(() => buildRoutePath(0, 1, pathHeight, 96), [pathHeight]);

  // Current airplane position & tangent rotation along the curve
  const planePoint = samplePointOnRoute(progress, pathHeight);
  const dxDt = WAVE_AMPLITUDE * Math.PI * 2 * WAVE_CYCLES * Math.cos(progress * Math.PI * 2 * WAVE_CYCLES);
  const dyDt = pathHeight;

  // Airplane default SVG nose points UP (0 deg).
  // Downward angle smoothly stays in [145°, 215°] without crossing ±180° seam.
  // Upward angle smoothly stays in [-35°, +35°].
  const planeAngle =
    direction === 1
      ? 180 - Math.atan2(dxDt, dyDt) * (180 / Math.PI)
      : Math.atan2(-dxDt, dyDt) * (180 / Math.PI);

  // Contrail trailing smoothly behind the airplane along the exact route
  const contrailLength = 0.085;
  const contrailStartT = Math.min(1, Math.max(0, progress - direction * contrailLength));
  const contrailPath = buildRoutePath(contrailStartT, progress, pathHeight, 16);
  const contrailStartPoint = samplePointOnRoute(contrailStartT, pathHeight);

  if (!isScrollable) return null;

  const isVisible = isScrolling || isHovering || isDragging;
  const isActive = isHovering || isDragging;
  const scrollPercent = Math.round(progress * 100);

  return (
    <div
      aria-hidden="true"
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
      className={cn(
        "fixed top-0 right-0 bottom-0 z-[9999] print:hidden select-none overflow-visible",
        isActive ? "w-12" : "w-2.5"
      )}
    >
      <div
        ref={trackRef}
        onClick={isActive ? handleTrackClick : undefined}
        style={{
          top: `${TRACK_MARGIN}px`,
          bottom: `${TRACK_MARGIN}px`,
          width: `${SVG_WIDTH}px`,
        }}
        className={cn(
          "absolute right-1 transition-opacity duration-300 ease-out",
          isVisible ? "opacity-100" : "opacity-0",
          isActive ? "pointer-events-auto cursor-pointer" : "pointer-events-none"
        )}
      >
        {/* Subtle frosted halo pill only when hovering/dragging so route pops on any background */}
        <div
          className={cn(
            "absolute inset-y-0 left-1/2 -translate-x-1/2 w-10 rounded-full transition-all duration-300 pointer-events-none",
            isActive
              ? "bg-card/55 dark:bg-card/50 backdrop-blur-sm border border-border/50 shadow-sm opacity-100"
              : "opacity-0"
          )}
        />

        {/* Sinuous Dotted Flight Path & Contrail SVG */}
        <svg
          width={SVG_WIDTH}
          height={trackHeight}
          viewBox={`0 0 ${SVG_WIDTH} ${trackHeight}`}
          className="block w-full h-full overflow-visible pointer-events-none"
        >
          <defs>
            <linearGradient
              id="ytl-contrail-grad"
              gradientUnits="userSpaceOnUse"
              x1={contrailStartPoint.x}
              y1={contrailStartPoint.y}
              x2={planePoint.x}
              y2={planePoint.y}
            >
              <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity="0" />
              <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity="0.65" />
            </linearGradient>
            <filter id="ytl-route-shadow" x="-30%" y="-10%" width="160%" height="120%">
              <feDropShadow dx="0" dy="1" stdDeviation="1.2" floodColor="#000000" floodOpacity="0.22" />
            </filter>
          </defs>

          {/* Soft light outline under the dotted route so it stays crisp over dark photos too */}
          <path
            d={fullRoutePath}
            fill="none"
            stroke="rgba(255,255,255,0.65)"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeDasharray="3.5 7.5"
            className="dark:opacity-30 opacity-80"
          />

          {/* Primary dotted travel path */}
          <path
            d={fullRoutePath}
            fill="none"
            stroke="hsl(var(--primary))"
            strokeOpacity={isActive ? 0.9 : 0.72}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeDasharray="3.5 7.5"
            filter="url(#ytl-route-shadow)"
          />

          {/* Glowing vapor contrail directly behind the plane */}
          {Math.abs(progress - contrailStartT) > 0.005 && (
            <path
              d={contrailPath}
              fill="none"
              stroke="url(#ytl-contrail-grad)"
              strokeWidth="4.5"
              strokeLinecap="round"
              style={{ filter: "blur(1.2px)" }}
            />
          )}
        </svg>

        {/* Top Map Pin (Origin - Click to fly to top) */}
        <button
          type="button"
          onClick={scrollToTop}
          tabIndex={-1}
          title="Ir al inicio"
          className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-7 flex items-center justify-center group focus:outline-none"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.3)] transition-transform duration-200 group-hover:scale-110"
          >
            <path
              d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"
              fill="hsl(var(--primary))"
              stroke="#ffffff"
              strokeWidth="1.5"
            />
            <circle cx="12" cy="9" r="2.6" fill="#ffffff" />
          </svg>
        </button>

        {/* Bottom Map Pin (Destination - Click to fly to bottom) */}
        <button
          type="button"
          onClick={scrollToBottom}
          tabIndex={-1}
          title="Ir al final"
          className="absolute bottom-0 left-1/2 -translate-x-1/2 w-7 h-7 flex items-center justify-center group focus:outline-none"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.3)] transition-transform duration-200 group-hover:scale-110"
          >
            <path
              d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"
              fill="hsl(var(--primary))"
              stroke="#ffffff"
              strokeWidth="1.5"
            />
            <circle cx="12" cy="9" r="2.6" fill="#ffffff" />
          </svg>
        </button>

        {/* Draggable Airplane riding along the sinuous path */}
        <div
          onPointerDown={handlePlanePointerDown}
          style={{
            transform: `translate3d(${planePoint.x}px, ${planePoint.y}px, 0)`,
          }}
          className="absolute top-0 left-0 -ml-4 -mt-4 w-8 h-8 flex items-center justify-center cursor-grab active:cursor-grabbing"
        >
          <svg
            viewBox="0 0 24 24"
            style={{
              transform: `rotate(${planeAngle}deg) scale(${isActive ? 1.12 : 1})`,
            }}
            className="w-6 h-6 transition-transform duration-200 ease-out drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)]"
          >
            {/* Sleek commercial airplane silhouette pointing straight UP by default */}
            <path
              d="M12 2.2c.7 0 1.25.6 1.25 1.45v5.15l7.2 4.35c.35.2.55.58.55.98v1.1c0 .42-.42.7-.82.55l-6.93-2.35v4.35l2.35 1.7c.25.18.4.47.4.78v.9c0 .35-.35.6-.68.48L12 20.5l-3.32 1.14c-.33.12-.68-.13-.68-.48v-.9c0-.31.15-.6.4-.78l2.35-1.7v-4.35l-6.93 2.35c-.4.15-.82-.13-.82-.55v-1.1c0-.4.2-.78.55-.98l7.2-4.35V3.65c0-.85.55-1.45 1.25-1.45z"
              fill="hsl(var(--primary))"
              stroke="#ffffff"
              strokeWidth="1.25"
              strokeLinejoin="round"
            />
          </svg>

          {/* Crisp scroll progress indicator while dragging */}
          <div
            className={cn(
              "pointer-events-none absolute right-9 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-md bg-card/95 border border-border/80 shadow-md text-[11px] font-mono tabular-nums font-semibold text-foreground whitespace-nowrap transition-all duration-150",
              isDragging
                ? "opacity-100 translate-x-0"
                : "opacity-0 translate-x-1"
            )}
          >
            {scrollPercent}%
          </div>
        </div>
      </div>
    </div>
  );
}

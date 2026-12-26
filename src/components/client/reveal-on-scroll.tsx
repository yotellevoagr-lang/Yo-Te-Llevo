"use client";

import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface RevealOnScrollProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
  direction?: "up" | "none";
}

export function RevealOnScroll({
  children,
  className,
  delayMs = 0,
  direction = "up",
}: RevealOnScrollProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { rootMargin: "0px 0px -40px 0px", threshold: 0.08 }
    );

    observer.observe(el);

    // Safety fallback so content is never stuck hidden
    const safety = setTimeout(() => setVisible(true), 1100 + delayMs);

    return () => {
      observer.disconnect();
      clearTimeout(safety);
    };
  }, [delayMs]);

  return (
    <div
      ref={ref}
      style={delayMs ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={cn(
        "transition-all duration-700 ease-out will-change-[transform,opacity]",
        visible
          ? "opacity-100 translate-y-0"
          : direction === "up"
          ? "opacity-0 translate-y-5"
          : "opacity-0",
        className
      )}
    >
      {children}
    </div>
  );
}

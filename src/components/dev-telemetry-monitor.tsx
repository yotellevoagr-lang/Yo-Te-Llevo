"use client";

import { useEffect } from "react";
import { recordRuntimeIssue, SLOW_OP_THRESHOLD_MS } from "@/lib/dev-telemetry";

/**
 * Passive, zero-UI, zero-Firestore-cost telemetry collector mounted once in RootLayout.
 * Captures uncaught JS exceptions, unhandled promise rejections, console errors/warnings,
 * and failed/slow network requests via read-only PerformanceObserver (never mutates window.fetch).
 */
export function DevTelemetryMonitor() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as Record<string, unknown>;
    if (win.__ytlDevMonitorInstalled) return;
    win.__ytlDevMonitorInstalled = true;

    const formatArg = (arg: unknown): string => {
      if (typeof arg === "string") return arg;
      if (arg instanceof Error) return arg.message || String(arg);
      try {
        return JSON.stringify(arg);
      } catch {
        return String(arg);
      }
    };

    const isBenignNoise = (text: string): boolean => {
      const lower = text.toLowerCase();
      return (
        lower.includes("websocket") ||
        lower.includes("hmr") ||
        lower.includes("_next/webpack-hmr") ||
        lower.includes("download the react devtools") ||
        lower.includes("extra attributes from the server") ||
        lower.includes("failed to fetch rsc payload") ||
        lower.includes("falling back to browser navigation")
      );
    };

    // 1. Uncaught JS runtime exceptions
    const handleWindowError = (event: ErrorEvent) => {
      const msg = event.message || event.error?.message || "Uncaught script error";
      if (isBenignNoise(msg)) return;
      recordRuntimeIssue({
        severity: "error",
        category: "js_exception",
        message: msg,
        source: event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : undefined,
        stack: event.error?.stack,
      });
    };

    // 2. Unhandled Promise rejections
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const msg =
        reason instanceof Error
          ? reason.message
          : typeof reason === "string"
          ? reason
          : formatArg(reason);
      if (isBenignNoise(msg)) return;
      recordRuntimeIssue({
        severity: "error",
        category: "promise_rejection",
        message: msg || "Unhandled Promise Rejection",
        stack: reason instanceof Error ? reason.stack : undefined,
      });
    };

    // 3. Console error & warn passive capture (safely guarded against locked console descriptors)
    const origError = console.error;
    const origWarn = console.warn;
    let patchedConsole = false;

    try {
      console.error = (...args: unknown[]) => {
        try {
          const msg = args.map(formatArg).join(" ");
          if (msg && !isBenignNoise(msg)) {
            recordRuntimeIssue({
              severity: "error",
              category: msg.toLowerCase().includes("firestore")
                ? "firestore_error"
                : "console_error",
              message: msg,
            });
          }
        } catch {}
        origError.apply(console, args);
      };

      console.warn = (...args: unknown[]) => {
        try {
          const msg = args.map(formatArg).join(" ");
          if (msg && !isBenignNoise(msg)) {
            recordRuntimeIssue({
              severity: "warning",
              category:
                msg.toLowerCase().includes("service worker") ||
                msg.toLowerCase().includes("pwa")
                  ? "pwa_sw"
                  : "console_warn",
              message: msg,
            });
          }
        } catch {}
        origWarn.apply(console, args);
      };
      patchedConsole = true;
    } catch {
      // Ignore if environment freezes console methods
    }

    // 4. Read-only PerformanceObserver for HTTP 4xx/5xx & slow requests (never patches window.fetch)
    let perfObserver: PerformanceObserver | null = null;
    try {
      if (typeof PerformanceObserver !== "undefined") {
        perfObserver = new PerformanceObserver((list) => {
          for (const rawEntry of list.getEntries()) {
            const entry = rawEntry as PerformanceResourceTiming & {
              responseStatus?: number;
            };
            const urlStr = entry.name || "";
            if (
              !urlStr ||
              urlStr.includes("_next/webpack-hmr") ||
              urlStr.includes("firestore.googleapis.com") ||
              urlStr.includes("google-analytics.com")
            ) {
              continue;
            }
            const initiator = entry.initiatorType || "";
            if (initiator !== "fetch" && initiator !== "xmlhttprequest") {
              continue;
            }
            const status = typeof entry.responseStatus === "number" ? entry.responseStatus : 0;
            const durationMs = Math.round(entry.duration || 0);

            if (status >= 400) {
              recordRuntimeIssue({
                severity: "network",
                category: "http_error",
                message: `HTTP ${status} en ${urlStr.slice(0, 180)}`,
                source: urlStr.slice(0, 180),
                statusCode: status,
                durationMs,
              });
            } else if (durationMs >= SLOW_OP_THRESHOLD_MS + 1000) {
              recordRuntimeIssue({
                severity: "slow",
                category: "slow_op",
                message: `Petición HTTP lenta (${durationMs}ms): ${urlStr.slice(0, 160)}`,
                source: urlStr.slice(0, 180),
                statusCode: status || undefined,
                durationMs,
              });
            }
          }
        });
        perfObserver.observe({ type: "resource", buffered: false });
      }
    } catch {
      // Ignore if browser does not support resource observer
    }

    window.addEventListener("error", handleWindowError);
    window.addEventListener("unhandledrejection", handleUnhandledRejection);

    return () => {
      window.removeEventListener("error", handleWindowError);
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
      if (perfObserver) {
        try {
          perfObserver.disconnect();
        } catch {}
      }
      if (patchedConsole) {
        try {
          console.error = origError;
          console.warn = origWarn;
        } catch {}
      }
      win.__ytlDevMonitorInstalled = false;
    };
  }, []);

  return null;
}

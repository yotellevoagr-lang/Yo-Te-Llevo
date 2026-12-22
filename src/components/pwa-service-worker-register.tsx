"use client";

import { useEffect } from "react";
import { ensurePwaServiceWorkerRegistered } from "@/lib/pwa-sw-client";

interface WindowControlsOverlayLike extends EventTarget {
  visible: boolean;
  getTitlebarAreaRect: () => DOMRect;
}

export function PwaServiceWorkerRegister() {
  useEffect(() => {
    void ensurePwaServiceWorkerRegistered();

    // Automatic loop-safe recovery when a rebuild/deploy invalidates an old JS chunk hash while online
    const CHUNK_RELOAD_KEY = "ytl_last_chunk_reload_ts";
    const isChunkLoadFailure = (msg: string) => {
      const lower = msg.toLowerCase();
      return (
        lower.includes("chunkloaderror") ||
        lower.includes("failed to load chunk") ||
        lower.includes("loading chunk") ||
        lower.includes("importing a module script failed")
      );
    };

    const recoverFromStaleChunk = (msg: string) => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      if (!isChunkLoadFailure(msg)) return;
      try {
        const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || "0");
        if (Date.now() - last < 15_000) return;
        sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
      } catch {}
      window.location.reload();
    };

    const onChunkError = (event: ErrorEvent) => {
      const msg = event.message || event.error?.message || "";
      recoverFromStaleChunk(msg);
    };
    const onChunkRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const msg =
        reason instanceof Error
          ? `${reason.name}: ${reason.message}`
          : typeof reason === "string"
          ? reason
          : "";
      recoverFromStaleChunk(msg);
    };

    window.addEventListener("error", onChunkError);
    window.addEventListener("unhandledrejection", onChunkRejection);

    // Sync exact desktop PWA Window Controls Overlay geometry (e.g. Brave/Chrome compact titlebar toggle)
    // so header actions (notification bell, Offline pill, language & theme toggles) slide cleanly
    // beside the browser's minimize/close/extensions controls with zero overlap.
    const wco = (navigator as Navigator & { windowControlsOverlay?: WindowControlsOverlayLike })
      .windowControlsOverlay;

    const root = document.documentElement;

    const syncOverlayInsets = () => {
      if (!wco || !wco.visible) {
        root.style.setProperty("--wco-left-inset", "0px");
        root.style.setProperty("--wco-right-inset", "0px");
        root.style.setProperty("--wco-height", "0px");
        delete root.dataset.wco;
        return;
      }

      try {
        const rect = wco.getTitlebarAreaRect();
        const leftInset = Math.max(0, Math.round(rect.x));
        const rightInset = Math.max(0, Math.round(window.innerWidth - (rect.x + rect.width)));
        const height = Math.max(0, Math.round(rect.height));

        root.style.setProperty("--wco-left-inset", `${leftInset}px`);
        root.style.setProperty("--wco-right-inset", `${rightInset}px`);
        root.style.setProperty("--wco-height", `${height}px`);
        root.dataset.wco = "true";
      } catch {
        // Fallback to CSS env(titlebar-area-*) values if getTitlebarAreaRect is unavailable
      }
    };

    if (wco) {
      syncOverlayInsets();
      wco.addEventListener("geometrychange", syncOverlayInsets);
      window.addEventListener("resize", syncOverlayInsets);
    }

    return () => {
      window.removeEventListener("error", onChunkError);
      window.removeEventListener("unhandledrejection", onChunkRejection);
      if (wco) {
        wco.removeEventListener("geometrychange", syncOverlayInsets);
        window.removeEventListener("resize", syncOverlayInsets);
      }
    };
  }, []);

  return null;
}

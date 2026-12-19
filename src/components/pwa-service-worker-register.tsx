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

    // Sync exact desktop PWA Window Controls Overlay geometry (e.g. Brave/Chrome compact titlebar toggle)
    // so header actions (notification bell, Offline pill, language & theme toggles) slide cleanly
    // beside the browser's minimize/close/extensions controls with zero overlap.
    const wco = (navigator as Navigator & { windowControlsOverlay?: WindowControlsOverlayLike })
      .windowControlsOverlay;
    if (!wco) return;

    const root = document.documentElement;

    const syncOverlayInsets = () => {
      if (!wco.visible) {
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

    syncOverlayInsets();
    wco.addEventListener("geometrychange", syncOverlayInsets);
    window.addEventListener("resize", syncOverlayInsets);

    return () => {
      wco.removeEventListener("geometrychange", syncOverlayInsets);
      window.removeEventListener("resize", syncOverlayInsets);
    };
  }, []);

  return null;
}

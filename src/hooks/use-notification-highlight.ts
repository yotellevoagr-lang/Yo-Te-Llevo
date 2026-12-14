"use client";

import { useEffect, useState, useCallback } from "react";

const HIGHLIGHT_CLASS = "ytl-notif-highlight";
const HIGHLIGHT_DURATION_MS = 3800;

export interface NotificationTargetParams {
  highlight: string | null;
  tripId: string | null;
  resId: string | null;
}

export function readNotificationParamsFromUrl(): NotificationTargetParams {
  if (typeof window === "undefined") {
    return { highlight: null, tripId: null, resId: null };
  }
  const params = new URLSearchParams(window.location.search);
  return {
    highlight: params.get("notifHighlight"),
    tripId: params.get("tripId"),
    resId: params.get("resId"),
  };
}

export function dispatchNotificationHighlightEvent(detail: NotificationTargetParams) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("ytl-notif-highlight", { detail }));
}

export function applySpotlightToElements(elements: Element[]) {
  if (elements.length === 0) return;

  elements[0].scrollIntoView({
    behavior: "smooth",
    block: "center",
    inline: "nearest",
  });

  for (const el of elements) {
    el.classList.remove(HIGHLIGHT_CLASS);
    // Force reflow so re-highlighting the same element replays the CSS animation
    void (el as HTMLElement).offsetWidth;
    el.classList.add(HIGHLIGHT_CLASS);
  }

  window.setTimeout(() => {
    for (const el of elements) {
      el.classList.remove(HIGHLIGHT_CLASS);
    }
  }, HIGHLIGHT_DURATION_MS);
}

/**
 * Watches `?notifHighlight=...` (and same-page custom `ytl-notif-highlight` events),
 * waits for async data to render `[data-notif-target="..."]`, scrolls directly to it,
 * and highlights it with a 3.6s spotlight animation.
 */
export function useNotificationHighlight(options?: {
  onTarget?: (params: NotificationTargetParams) => void;
  ready?: boolean;
}) {
  const ready = options?.ready !== false;
  const onTarget = options?.onTarget;
  const [activeTarget, setActiveTarget] = useState<NotificationTargetParams>({
    highlight: null,
    tripId: null,
    resId: null,
  });

  const triggerHighlight = useCallback(
    (params: NotificationTargetParams) => {
      if (!params.highlight) return;
      setActiveTarget(params);
      onTarget?.(params);

      // Clean URL param so a later manual refresh doesn't replay the spotlight
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        if (
          url.searchParams.has("notifHighlight") ||
          url.searchParams.has("tripId") ||
          url.searchParams.has("resId")
        ) {
          url.searchParams.delete("notifHighlight");
          url.searchParams.delete("tripId");
          url.searchParams.delete("resId");
          window.history.replaceState({}, "", url.pathname + url.search + url.hash);
        }
      }
    },
    [onTarget]
  );

  // Read initial URL params once ready
  useEffect(() => {
    if (!ready) return;
    const params = readNotificationParamsFromUrl();
    if (params.highlight) {
      triggerHighlight(params);
    }
  }, [ready, triggerHighlight]);

  // Listen for same-page notification clicks
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<NotificationTargetParams>).detail;
      if (detail?.highlight) {
        triggerHighlight(detail);
      }
    };
    window.addEventListener("ytl-notif-highlight", handler);
    return () => window.removeEventListener("ytl-notif-highlight", handler);
  }, [triggerHighlight]);

  // Locate DOM element(s) matching `[data-notif-target="..."]` (retry while async UI renders/expands)
  useEffect(() => {
    if (!ready || !activeTarget.highlight) return;

    const targetValue = activeTarget.highlight;
    const selectors: string[] = [];

    // If a specific reservation ID is also given, prioritize it alongside category matches
    if (activeTarget.resId) {
      selectors.push(`[data-notif-target="res:${CSS.escape(activeTarget.resId)}"]`);
    }
    selectors.push(`[data-notif-target="${CSS.escape(targetValue)}"]`);
    // Also support prefix/multi-tag matching via `data-notif-tags`
    selectors.push(`[data-notif-tags~="${CSS.escape(targetValue)}"]`);

    const findMatches = (): Element[] => {
      for (const sel of selectors) {
        const found = Array.from(document.querySelectorAll(sel));
        if (found.length > 0) return found;
      }
      return [];
    };

    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 30; // up to ~4.5 seconds

    const tryApply = () => {
      if (cancelled) return;
      const matches = findMatches();
      if (matches.length > 0) {
        // Small delay so freshly expanded accordions finish layout before smooth scroll
        window.setTimeout(() => {
          if (!cancelled) {
            applySpotlightToElements(matches);
          }
        }, 120);
        return;
      }
      attempts++;
      if (attempts < maxAttempts) {
        window.setTimeout(tryApply, 150);
      }
    };

    tryApply();

    return () => {
      cancelled = true;
    };
  }, [ready, activeTarget]);

  return activeTarget;
}

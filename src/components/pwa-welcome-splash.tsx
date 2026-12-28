"use client";

import { useEffect, useLayoutEffect, useState, useCallback, useRef } from "react";
import { detectIsStandalone } from "@/hooks/use-pwa-install";
import { getCachedPublicCatalogSync } from "@/lib/public-catalog-client";
import { getDisplayUrl } from "@/lib/utils";

const LOCAL_MOBILE_VIDEO = "/videos/splash-mobile.mp4";
const LOCAL_DESKTOP_VIDEO = "/videos/splash-desktop.mp4";
const FAILSAFE_TIMEOUT_MS = 15_000;

let hasShownSplashThisBoot = false;

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function readConfiguredSplashVideos(): {
  mobile: string | null;
  desktop: string | null;
} {
  if (typeof window === "undefined") {
    return { mobile: null, desktop: null };
  }
  try {
    const cat = getCachedPublicCatalogSync();
    const fromCat = cat?.settings?.general;
    if (fromCat?.splashVideoMobileUrl || fromCat?.splashVideoDesktopUrl) {
      return {
        mobile: fromCat.splashVideoMobileUrl
          ? getDisplayUrl(fromCat.splashVideoMobileUrl)
          : null,
        desktop: fromCat.splashVideoDesktopUrl
          ? getDisplayUrl(fromCat.splashVideoDesktopUrl)
          : null,
      };
    }
    const raw = localStorage.getItem("ytl_general_settings");
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        mobile: parsed?.splashVideoMobileUrl
          ? getDisplayUrl(String(parsed.splashVideoMobileUrl))
          : null,
        desktop: parsed?.splashVideoDesktopUrl
          ? getDisplayUrl(String(parsed.splashVideoDesktopUrl))
          : null,
      };
    }
  } catch {
    // ignore storage restrictions
  }
  return { mobile: null, desktop: null };
}

function buildVideoCandidates(): string[] {
  if (typeof window === "undefined") return [LOCAL_MOBILE_VIDEO];
  const isMobile =
    window.innerWidth < 768 || window.innerHeight > window.innerWidth;
  const configured = readConfiguredSplashVideos();
  const ordered = isMobile
    ? [
        configured.mobile,
        LOCAL_MOBILE_VIDEO,
        configured.desktop,
        LOCAL_DESKTOP_VIDEO,
      ]
    : [
        configured.desktop,
        LOCAL_DESKTOP_VIDEO,
        configured.mobile,
        LOCAL_MOBILE_VIDEO,
      ];
  return Array.from(
    new Set(ordered.filter((u): u is string => Boolean(u && u.trim())))
  );
}

/**
 * Instant Fullscreen Video Splash for PWA, Android TWA, and Windows PC App.
 * Replaces the previous logo + Vali welcome card and plays immediately on launch.
 * Automatically picks mobile (vertical) or desktop (horizontal) video, falls back
 * gracefully if a file is missing, and never traps the user on a blank screen.
 */
export function PwaWelcomeSplash() {
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);
  const [candidates, setCandidates] = useState<string[]>([]);
  const [candidateIdx, setCandidateIdx] = useState(0);

  const startedRef = useRef(false);
  const dismissedRef = useRef(false);
  const failsafeRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const dismiss = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    if (failsafeRef.current) {
      window.clearTimeout(failsafeRef.current);
      failsafeRef.current = null;
    }
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      setVisible(false);
      setClosing(false);
    }, 240);
  }, []);

  useIsomorphicLayoutEffect(() => {
    if (typeof window === "undefined" || startedRef.current) return;

    const params = new URLSearchParams(window.location.search);
    const forcePreview = params.get("pwa_splash") === "1";
    const fromPwaLaunch =
      params.get("source") === "pwa" || params.get("source") === "twa";
    const isStandalone = detectIsStandalone();

    if (!forcePreview && !isStandalone && !fromPwaLaunch) return;
    if (!forcePreview && hasShownSplashThisBoot) return;

    hasShownSplashThisBoot = true;
    startedRef.current = true;
    dismissedRef.current = false;

    const list = buildVideoCandidates();
    if (list.length === 0) return;

    setCandidates(list);
    setCandidateIdx(0);
    setVisible(true);

    failsafeRef.current = window.setTimeout(() => {
      dismiss();
    }, FAILSAFE_TIMEOUT_MS);

    return () => {
      if (failsafeRef.current) window.clearTimeout(failsafeRef.current);
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, [dismiss]);

  // Attempt playback immediately when active source updates
  useEffect(() => {
    if (!visible) return;
    const el = videoRef.current;
    if (!el) return;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {
        // Autoplay blocked on strict browser: keep Saltar visible and rely on failsafe
      });
    }
  }, [visible, candidateIdx]);

  const handleVideoError = () => {
    setCandidateIdx((prev) => {
      if (prev + 1 < candidates.length) {
        return prev + 1;
      }
      // All candidates failed (e.g. videos not uploaded yet) -> enter app cleanly
      dismiss();
      return prev;
    });
  };

  if (!visible || candidates.length === 0) return null;
  const activeSrc = candidates[candidateIdx];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Inicio YO TE LLEVO"
      data-pwa-video-splash="true"
      className={`fixed inset-0 z-[120] bg-black flex items-center justify-center overflow-hidden transition-opacity duration-250 ${
        closing ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      <video
        ref={videoRef}
        key={activeSrc}
        src={activeSrc}
        autoPlay
        muted
        playsInline
        preload="auto"
        onEnded={dismiss}
        onError={handleVideoError}
        className="w-full h-full object-cover"
      />
      <button
        type="button"
        onClick={dismiss}
        aria-label="Saltar video de inicio"
        className="absolute top-4 right-4 z-10 min-h-[40px] px-4 rounded-full bg-black/55 hover:bg-black/75 text-white/95 border border-white/25 backdrop-blur-md text-xs font-semibold tracking-wide transition-colors"
      >
        Saltar
      </button>
    </div>
  );
}

"use client";

import { useEffect, useLayoutEffect, useState, useCallback, useRef } from "react";
import {
  PWA_INTRO_VIDEO_SEEN_KEY,
  TWA_INTRO_VIDEO_SEEN_KEY,
  detectAppLaunchMode,
  detectIsStandalone,
} from "@/hooks/use-pwa-install";
import { getCachedPublicCatalogSync } from "@/lib/public-catalog-client";
import { getDisplayUrl } from "@/lib/utils";

const LOCAL_MOBILE_VIDEO = "/videos/splash-mobile.mp4";
const LOCAL_DESKTOP_VIDEO = "/videos/splash-desktop.mp4";
const DEFAULT_SPLASH_LOGO = "/api/pwa/icon?size=192";
const FAILSAFE_TIMEOUT_MS = 15_000;
const LOGO_SPLASH_DURATION_MS = 900;

let hasShownSplashThisBoot = false;

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function readConfiguredSplashMedia(): {
  mobile: string | null;
  desktop: string | null;
  logo: string | null;
} {
  if (typeof window === "undefined") {
    return { mobile: null, desktop: null, logo: null };
  }
  try {
    const cat = getCachedPublicCatalogSync();
    const fromCat = cat?.settings?.general;
    if (
      fromCat?.splashVideoMobileUrl ||
      fromCat?.splashVideoDesktopUrl ||
      fromCat?.pwaIconUrl ||
      fromCat?.logoUrl
    ) {
      return {
        mobile: fromCat.splashVideoMobileUrl
          ? getDisplayUrl(fromCat.splashVideoMobileUrl)
          : null,
        desktop: fromCat.splashVideoDesktopUrl
          ? getDisplayUrl(fromCat.splashVideoDesktopUrl)
          : null,
        logo: fromCat.pwaIconUrl
          ? getDisplayUrl(fromCat.pwaIconUrl)
          : fromCat.logoUrl
            ? getDisplayUrl(fromCat.logoUrl)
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
        logo: parsed?.pwaIconUrl
          ? getDisplayUrl(String(parsed.pwaIconUrl))
          : parsed?.logoUrl
            ? getDisplayUrl(String(parsed.logoUrl))
            : null,
      };
    }
  } catch {
    // ignore storage restrictions
  }
  return { mobile: null, desktop: null, logo: null };
}

function buildVideoCandidates(): string[] {
  if (typeof window === "undefined") return [LOCAL_MOBILE_VIDEO];
  const isMobile =
    window.innerWidth < 768 || window.innerHeight > window.innerWidth;
  const configured = readConfiguredSplashMedia();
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
 * Startup Splash for PWA, Android TWA, and Windows PC App:
 * - First launch after install (or reinstall): plays the fullscreen intro video once.
 * - All subsequent launches: displays a clean, logo-only splash screen briefly.
 */
export function PwaWelcomeSplash() {
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);
  const [splashMode, setSplashMode] = useState<"video" | "logo">("logo");
  const [logoSrc, setLogoSrc] = useState<string>(DEFAULT_SPLASH_LOGO);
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

  const switchToLogoSplash = useCallback(() => {
    if (dismissedRef.current) return;
    if (failsafeRef.current) {
      window.clearTimeout(failsafeRef.current);
      failsafeRef.current = null;
    }
    setSplashMode("logo");
    failsafeRef.current = window.setTimeout(() => {
      dismiss();
    }, LOGO_SPLASH_DURATION_MS);
  }, [dismiss]);

  useIsomorphicLayoutEffect(() => {
    if (typeof window === "undefined" || startedRef.current) return;

    const params = new URLSearchParams(window.location.search);
    const forceVideo = params.get("pwa_splash") === "1";
    const forceLogo = params.get("pwa_splash") === "logo";
    const isFirstLaunchParam = params.get("first_launch") === "1";
    const launchMode = detectAppLaunchMode();
    const isStandalone = detectIsStandalone();

    if (!forceVideo && !forceLogo && !isStandalone && !launchMode) return;
    if (!forceVideo && !forceLogo && hasShownSplashThisBoot) return;

    // Strip first_launch=1 from URL so reloading never replays the intro video
    if (isFirstLaunchParam) {
      try {
        const cleaned = new URL(window.location.href);
        cleaned.searchParams.delete("first_launch");
        window.history.replaceState(
          window.history.state,
          "",
          cleaned.pathname + cleaned.search + cleaned.hash
        );
      } catch {
        // ignore history errors
      }
    }

    hasShownSplashThisBoot = true;
    startedRef.current = true;
    dismissedRef.current = false;

    const media = readConfiguredSplashMedia();
    setLogoSrc(media.logo || DEFAULT_SPLASH_LOGO);

    let mode: "video" | "logo" = "logo";
    if (forceVideo) {
      mode = "video";
    } else if (forceLogo) {
      mode = "logo";
    } else if (launchMode === "twa") {
      let alreadySeenTwa = false;
      try {
        alreadySeenTwa = localStorage.getItem(TWA_INTRO_VIDEO_SEEN_KEY) === "1";
      } catch {
        alreadySeenTwa = false;
      }
      if (isFirstLaunchParam || !alreadySeenTwa) {
        try {
          localStorage.setItem(TWA_INTRO_VIDEO_SEEN_KEY, "1");
        } catch {
          // ignore storage errors
        }
        mode = "video";
      } else {
        mode = "logo";
      }
    } else {
      let alreadySeenPwa = false;
      try {
        alreadySeenPwa = localStorage.getItem(PWA_INTRO_VIDEO_SEEN_KEY) === "1";
      } catch {
        alreadySeenPwa = false;
      }
      if (isFirstLaunchParam || !alreadySeenPwa) {
        try {
          localStorage.setItem(PWA_INTRO_VIDEO_SEEN_KEY, "1");
        } catch {
          // ignore storage errors
        }
        mode = "video";
      } else {
        mode = "logo";
      }
    }

    if (mode === "video") {
      const list = buildVideoCandidates();
      if (list.length > 0) {
        setCandidates(list);
        setCandidateIdx(0);
        setSplashMode("video");
        setVisible(true);
        failsafeRef.current = window.setTimeout(() => {
          dismiss();
        }, FAILSAFE_TIMEOUT_MS);
      } else {
        setSplashMode("logo");
        setVisible(true);
        failsafeRef.current = window.setTimeout(() => {
          dismiss();
        }, LOGO_SPLASH_DURATION_MS);
      }
    } else {
      setSplashMode("logo");
      setVisible(true);
      failsafeRef.current = window.setTimeout(() => {
        dismiss();
      }, LOGO_SPLASH_DURATION_MS);
    }

    return () => {
      if (failsafeRef.current) window.clearTimeout(failsafeRef.current);
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, [dismiss]);

  // Attempt playback immediately when active video source updates
  useEffect(() => {
    if (!visible || splashMode !== "video") return;
    const el = videoRef.current;
    if (!el) return;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {
        // Autoplay blocked on strict browser: keep Saltar visible and rely on failsafe
      });
    }
  }, [visible, splashMode, candidateIdx]);

  const handleVideoError = () => {
    setCandidateIdx((prev) => {
      if (prev + 1 < candidates.length) {
        return prev + 1;
      }
      // All video candidates failed -> fall back cleanly to brief logo splash
      switchToLogoSplash();
      return prev;
    });
  };

  if (!visible) return null;

  if (splashMode === "logo") {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Inicio YO TE LLEVO"
        data-pwa-logo-splash="true"
        className={`fixed inset-0 z-[120] bg-[#FAF5F0] dark:bg-[#0D0B0F] flex items-center justify-center transition-opacity duration-250 ${
          closing ? "opacity-0 pointer-events-none" : "opacity-100"
        }`}
      >
        <img
          src={logoSrc}
          alt="YO TE LLEVO"
          width={144}
          height={144}
          onError={(e) => {
            const img = e.currentTarget;
            if (!img.src.endsWith(DEFAULT_SPLASH_LOGO)) {
              img.src = DEFAULT_SPLASH_LOGO;
            }
          }}
          className="w-28 h-28 sm:w-36 sm:h-36 object-contain rounded-3xl shadow-xl"
        />
      </div>
    );
  }

  if (candidates.length === 0) return null;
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

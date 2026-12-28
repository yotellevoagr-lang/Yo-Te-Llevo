"use client";

import { useState, useEffect, useCallback } from "react";
import {
  computeDownloadAvailability,
  detectDevicePlatform,
  type DevicePlatformInfo,
} from "@/lib/download-platform";

export const PWA_INTRO_VIDEO_SEEN_KEY = "ytl_pwa_intro_video_seen_v1";
export const TWA_INTRO_VIDEO_SEEN_KEY = "ytl_twa_intro_video_seen_v1";
export const PWA_INSTALLED_FLAG_KEY = "ytl_pwa_installed_v1";
export const APP_LAUNCH_MODE_SESSION_KEY = "ytl_app_launch_mode";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

interface RelatedAppEntry {
  platform?: string;
  id?: string;
  url?: string;
}

type NavigatorWithRelatedApps = Navigator & {
  standalone?: boolean;
  getInstalledRelatedApps?: () => Promise<RelatedAppEntry[]>;
};

declare global {
  interface Window {
    __ytlDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

export function detectAppLaunchMode(): "twa" | "pwa" | null {
  if (typeof window === "undefined") return null;

  try {
    const params = new URLSearchParams(window.location.search);
    const source = params.get("source");
    if (source === "twa") {
      try {
        sessionStorage.setItem(APP_LAUNCH_MODE_SESSION_KEY, "twa");
      } catch {
        // ignore storage errors
      }
      return "twa";
    }
    if (source === "pwa") {
      try {
        sessionStorage.setItem(APP_LAUNCH_MODE_SESSION_KEY, "pwa");
      } catch {
        // ignore storage errors
      }
      return "pwa";
    }
  } catch {
    // ignore URL parsing errors
  }

  const ua = window.navigator.userAgent || "";
  if (document.referrer.includes("android-app://") || /Electron/i.test(ua)) {
    try {
      sessionStorage.setItem(APP_LAUNCH_MODE_SESSION_KEY, "twa");
    } catch {
      // ignore storage errors
    }
    return "twa";
  }

  try {
    const cachedMode = sessionStorage.getItem(APP_LAUNCH_MODE_SESSION_KEY);
    if (cachedMode === "twa" || cachedMode === "pwa") {
      return cachedMode;
    }
  } catch {
    // ignore storage errors
  }

  const nav = window.navigator as NavigatorWithRelatedApps;
  if (
    window.matchMedia("(display-mode: standalone)").matches ||
    nav.standalone === true
  ) {
    return "pwa";
  }

  return null;
}

export function detectIsStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return detectAppLaunchMode() !== null;
}

export function detectIsIOS(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

const SSR_DEVICE_INFO: DevicePlatformInfo = {
  platform: "other",
  isAndroid: false,
  isIOS: false,
  isWindows: false,
  isMobile: false,
  isDesktop: true,
  label: "PC",
};

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [pwaInstalled, setPwaInstalled] = useState(false);
  const [twaInstalled, setTwaInstalled] = useState(false);
  const [deviceInfo, setDeviceInfo] = useState<DevicePlatformInfo>(SSR_DEVICE_INFO);
  const [mounted, setMounted] = useState(false);

  const refreshInstalledRelatedApps = useCallback(async () => {
    if (typeof window === "undefined") return;
    const nav = window.navigator as NavigatorWithRelatedApps;

    if (typeof nav.getInstalledRelatedApps === "function") {
      try {
        const apps = await nav.getInstalledRelatedApps();
        const foundPwa = apps.some((a) => a.platform === "webapp");
        const foundTwa = apps.some(
          (a) => a.platform === "play" && a.id === "cc.yotellevo.app"
        );
        setPwaInstalled(foundPwa);
        setTwaInstalled(foundTwa);
        try {
          if (foundPwa) {
            localStorage.setItem(PWA_INSTALLED_FLAG_KEY, "1");
          } else {
            localStorage.removeItem(PWA_INSTALLED_FLAG_KEY);
            localStorage.removeItem(PWA_INTRO_VIDEO_SEEN_KEY);
          }
        } catch {
          // ignore storage errors
        }
        return;
      } catch {
        // Fall through to localStorage fallback
      }
    }

    try {
      setPwaInstalled(localStorage.getItem(PWA_INSTALLED_FLAG_KEY) === "1");
    } catch {
      setPwaInstalled(false);
    }
  }, []);

  useEffect(() => {
    const info = detectDevicePlatform();
    const standalone = detectIsStandalone();
    setMounted(true);
    setIsStandalone(standalone);
    setIsIOS(info.isIOS || detectIsIOS());
    setDeviceInfo(info);

    if (window.__ytlDeferredInstallPrompt) {
      setDeferredPrompt(window.__ytlDeferredInstallPrompt);
    }

    void refreshInstalledRelatedApps();

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      window.__ytlDeferredInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
      setPwaInstalled(false);
      try {
        localStorage.removeItem(PWA_INSTALLED_FLAG_KEY);
        localStorage.removeItem(PWA_INTRO_VIDEO_SEEN_KEY);
      } catch {
        // ignore storage errors
      }
    };

    const handleAppInstalled = () => {
      window.__ytlDeferredInstallPrompt = null;
      setDeferredPrompt(null);
      setPwaInstalled(true);
      try {
        localStorage.setItem(PWA_INSTALLED_FLAG_KEY, "1");
        localStorage.removeItem(PWA_INTRO_VIDEO_SEEN_KEY);
      } catch {
        // ignore storage errors
      }
      setIsStandalone(detectIsStandalone());
    };

    const handleFocusOrVisibility = () => {
      if (document.hidden) return;
      void refreshInstalledRelatedApps();
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    window.addEventListener("focus", handleFocusOrVisibility);
    document.addEventListener("visibilitychange", handleFocusOrVisibility);

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
      window.removeEventListener("focus", handleFocusOrVisibility);
      document.removeEventListener("visibilitychange", handleFocusOrVisibility);
    };
  }, [refreshInstalledRelatedApps]);

  const promptInstall = useCallback(async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    const promptObj = deferredPrompt || window.__ytlDeferredInstallPrompt;
    if (!promptObj) return "unavailable";
    await promptObj.prompt();
    const { outcome } = await promptObj.userChoice;
    if (outcome === "accepted") {
      window.__ytlDeferredInstallPrompt = null;
      setDeferredPrompt(null);
      setPwaInstalled(true);
      try {
        localStorage.setItem(PWA_INSTALLED_FLAG_KEY, "1");
        localStorage.removeItem(PWA_INTRO_VIDEO_SEEN_KEY);
      } catch {
        // ignore storage errors
      }
    }
    return outcome;
  }, [deferredPrompt]);

  const downloadAvailability = computeDownloadAvailability({
    platformInfo: deviceInfo,
    isRunningInsideApp: isStandalone,
    pwaInstalled,
    twaInstalled,
  });

  return {
    mounted,
    isInstallable: Boolean(deferredPrompt) && !isStandalone,
    isStandalone,
    isIOS,
    platform: deviceInfo.platform,
    deviceInfo,
    isAndroid: deviceInfo.isAndroid,
    isWindows: deviceInfo.isWindows,
    isMobile: deviceInfo.isMobile,
    isDesktop: deviceInfo.isDesktop,
    pwaInstalled,
    twaInstalled,
    showDownloadSection: downloadAvailability.showDownloadSection,
    showPwaCard: downloadAvailability.showPwaCard,
    showTwaCard: downloadAvailability.showTwaCard,
    promptInstall,
  };
}

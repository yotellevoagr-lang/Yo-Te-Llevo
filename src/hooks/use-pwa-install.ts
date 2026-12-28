"use client";

import { useState, useEffect, useCallback } from "react";
import {
  detectDevicePlatform,
  type DevicePlatformInfo,
} from "@/lib/download-platform";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

declare global {
  interface Window {
    __ytlDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

export function detectIsStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as { standalone?: boolean }).standalone === true ||
    document.referrer.includes("android-app://")
  );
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
  const [deviceInfo, setDeviceInfo] = useState<DevicePlatformInfo>(SSR_DEVICE_INFO);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const info = detectDevicePlatform();
    setMounted(true);
    setIsStandalone(detectIsStandalone());
    setIsIOS(info.isIOS || detectIsIOS());
    setDeviceInfo(info);

    if (window.__ytlDeferredInstallPrompt) {
      setDeferredPrompt(window.__ytlDeferredInstallPrompt);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      window.__ytlDeferredInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleAppInstalled = () => {
      window.__ytlDeferredInstallPrompt = null;
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    const promptObj = deferredPrompt || window.__ytlDeferredInstallPrompt;
    if (!promptObj) return "unavailable";
    await promptObj.prompt();
    const { outcome } = await promptObj.userChoice;
    if (outcome === "accepted") {
      window.__ytlDeferredInstallPrompt = null;
      setDeferredPrompt(null);
    }
    return outcome;
  }, [deferredPrompt]);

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
    promptInstall,
  };
}

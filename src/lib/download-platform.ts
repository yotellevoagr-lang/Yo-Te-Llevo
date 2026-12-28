export type DevicePlatform =
  | "android"
  | "ios"
  | "windows"
  | "macos"
  | "linux"
  | "other";

export interface DevicePlatformInfo {
  platform: DevicePlatform;
  isAndroid: boolean;
  isIOS: boolean;
  isWindows: boolean;
  isMobile: boolean;
  isDesktop: boolean;
  label: string;
}

const DEFAULT_DESKTOP_INFO: DevicePlatformInfo = {
  platform: "other",
  isAndroid: false,
  isIOS: false,
  isWindows: false,
  isMobile: false,
  isDesktop: true,
  label: "PC",
};

export function detectDevicePlatformFromUA(
  userAgent: string,
  navPlatform = "",
  maxTouchPoints = 0
): DevicePlatformInfo {
  const ua = userAgent || "";
  const plat = navPlatform || "";

  if (/android/i.test(ua)) {
    return {
      platform: "android",
      isAndroid: true,
      isIOS: false,
      isWindows: false,
      isMobile: true,
      isDesktop: false,
      label: "Android",
    };
  }

  if (
    /iPad|iPhone|iPod/i.test(ua) ||
    (plat === "MacIntel" && maxTouchPoints > 1)
  ) {
    return {
      platform: "ios",
      isAndroid: false,
      isIOS: true,
      isWindows: false,
      isMobile: true,
      isDesktop: false,
      label: "iPhone / iPad",
    };
  }

  if (/windows|win32|win64/i.test(ua) || /win/i.test(plat)) {
    return {
      platform: "windows",
      isAndroid: false,
      isIOS: false,
      isWindows: true,
      isMobile: false,
      isDesktop: true,
      label: "Windows PC",
    };
  }

  if (/macintosh|mac os x/i.test(ua) || /mac/i.test(plat)) {
    return {
      platform: "macos",
      isAndroid: false,
      isIOS: false,
      isWindows: false,
      isMobile: false,
      isDesktop: true,
      label: "Mac",
    };
  }

  if (/linux|x11|cros/i.test(ua)) {
    return {
      platform: "linux",
      isAndroid: false,
      isIOS: false,
      isWindows: false,
      isMobile: false,
      isDesktop: true,
      label: "PC Linux",
    };
  }

  return DEFAULT_DESKTOP_INFO;
}

export function detectDevicePlatform(): DevicePlatformInfo {
  if (typeof window === "undefined") {
    return DEFAULT_DESKTOP_INFO;
  }
  const nav = window.navigator;
  return detectDevicePlatformFromUA(
    nav.userAgent || "",
    nav.platform || "",
    nav.maxTouchPoints || 0
  );
}

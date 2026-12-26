"use client"

import * as React from "react"
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes"
import {
  THEME_VARIANT_EVENT,
  THEME_VARIANT_STORAGE_KEY,
  applyThemeVariantToDom,
  getSavedThemeVariant,
  getThemeVariantById,
} from "@/lib/theme-variants"

// Suppress false-positive React 19 next-themes warning and downgrade benign Firestore
// offline-mode notices so intentional offline testing doesn't trigger a red dev error overlay.
if (typeof window !== "undefined" && !(window as any).__ytlConsoleErrorPatched) {
  (window as any).__ytlConsoleErrorPatched = true;
  const originalError = console.error;
  console.error = (...args: unknown[]) => {
    const combined = args
      .map((a) => {
        if (typeof a === "string") return a;
        if (a instanceof Error) return a.message;
        try {
          return String(a ?? "");
        } catch {
          return "";
        }
      })
      .join(" ");

    if (
      combined.includes("Encountered a script tag") ||
      (combined.includes("Failed to fetch RSC payload") &&
        combined.includes("Falling back to browser navigation"))
    ) {
      if (combined.includes("Failed to fetch RSC payload")) {
        console.warn(...args);
      }
      return;
    }
    if (
      combined.includes("@firebase/firestore") &&
      (combined.includes("Could not reach Cloud Firestore backend") ||
        combined.includes("operate in offline mode") ||
        combined.includes("Backend didn't respond within 10 seconds"))
    ) {
      console.warn(...args);
      return;
    }
    originalError.apply(console, args);
  };
}

function ThemeVariantHydrator() {
  const { setTheme } = useTheme();

  React.useEffect(() => {
    const syncFromStorage = () => {
      const savedId = getSavedThemeVariant();
      if (!savedId) return;
      const variant = getThemeVariantById(savedId);
      if (!variant) return;
      applyThemeVariantToDom(variant.id);
      setTheme(variant.mode);
    };

    syncFromStorage();

    const handleVariantEvent = () => {
      const savedId = getSavedThemeVariant();
      if (savedId) {
        applyThemeVariantToDom(savedId);
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === THEME_VARIANT_STORAGE_KEY) {
        syncFromStorage();
      }
    };

    window.addEventListener(THEME_VARIANT_EVENT, handleVariantEvent);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(THEME_VARIANT_EVENT, handleVariantEvent);
      window.removeEventListener("storage", handleStorage);
    };
  }, [setTheme]);

  return null;
}

export function ThemeProvider({ children, ...props }: React.ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider {...props}>
      <ThemeVariantHydrator />
      {children}
    </NextThemesProvider>
  )
}

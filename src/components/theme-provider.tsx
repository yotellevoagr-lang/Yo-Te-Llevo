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

// Suppress false-positive React 19 warning regarding the inline theme-script tag rendered by next-themes
if (typeof window !== "undefined") {
  const originalError = console.error;
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].includes("Encountered a script tag")) {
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

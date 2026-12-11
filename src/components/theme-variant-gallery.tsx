"use client";

import * as React from "react";
import { Check, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useTranslation } from "react-i18next";
import {
  DARK_VARIANTS,
  LIGHT_VARIANTS,
  THEME_VARIANT_EVENT,
  ThemeVariant,
  ThemeVariantId,
  getSavedThemeVariant,
  resolveFallbackVariantForMode,
  selectThemeVariant,
} from "@/lib/theme-variants";
import { cn } from "@/lib/utils";

interface ThemeVariantGalleryProps {
  onSelect?: (variant: ThemeVariant) => void;
  columns?: 3 | 5;
}

export function useActiveThemeVariant() {
  const { resolvedTheme, setTheme } = useTheme();
  const [activeVariant, setActiveVariant] = React.useState<ThemeVariantId>("light-classic");

  React.useEffect(() => {
    const readCurrent = () => {
      const saved = getSavedThemeVariant();
      if (saved) {
        setActiveVariant(saved);
      } else {
        setActiveVariant(resolveFallbackVariantForMode(resolvedTheme));
      }
    };

    readCurrent();
    window.addEventListener(THEME_VARIANT_EVENT, readCurrent);
    window.addEventListener("storage", readCurrent);
    return () => {
      window.removeEventListener(THEME_VARIANT_EVENT, readCurrent);
      window.removeEventListener("storage", readCurrent);
    };
  }, [resolvedTheme]);

  const applyVariant = React.useCallback(
    (id: ThemeVariantId) => {
      const applied = selectThemeVariant(id, setTheme);
      if (applied) {
        setActiveVariant(applied.id);
      }
      return applied;
    },
    [setTheme]
  );

  return { activeVariant, applyVariant };
}

function VariantCard({
  variant,
  isActive,
  isEnglish,
  onChoose,
}: {
  variant: ThemeVariant;
  isActive: boolean;
  isEnglish: boolean;
  onChoose: () => void;
}) {
  const name = isEnglish ? variant.nameEn : variant.nameEs;
  const desc = isEnglish ? variant.descriptionEn : variant.descriptionEs;

  return (
    <button
      type="button"
      onClick={onChoose}
      aria-pressed={isActive}
      className={cn(
        "group relative flex flex-col text-left rounded-xl border p-2.5 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isActive
          ? "border-primary bg-primary/5 ring-2 ring-primary/35 shadow-sm"
          : "border-border/80 bg-card hover:border-primary/50 hover:shadow-sm"
      )}
    >
      {/* Miniature live-palette UI preview */}
      <div
        className="relative w-full h-14 rounded-lg border overflow-hidden p-2 flex flex-col justify-between mb-2 transition-transform duration-200 group-hover:scale-[1.01]"
        style={{
          backgroundColor: variant.preview.bg,
          borderColor: variant.preview.border,
        }}
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: variant.preview.primary }}
            />
            <span
              className="h-1.5 w-10 rounded-full opacity-75"
              style={{ backgroundColor: variant.preview.text }}
            />
          </div>
          {isActive ? (
            <span className="w-4 h-4 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 shadow-sm">
              <Check className="w-2.5 h-2.5 stroke-[3]" />
            </span>
          ) : (
            <span
              className="h-2 w-6 rounded"
              style={{ backgroundColor: variant.preview.secondary }}
            />
          )}
        </div>

        <div
          className="rounded-md border px-2 py-1 flex items-center justify-between gap-2"
          style={{
            backgroundColor: variant.preview.card,
            borderColor: variant.preview.border,
          }}
        >
          <div className="space-y-1 flex-1 min-w-0">
            <div
              className="h-1.5 w-3/4 rounded-full opacity-80"
              style={{ backgroundColor: variant.preview.text }}
            />
            <div
              className="h-1 w-1/2 rounded-full opacity-35"
              style={{ backgroundColor: variant.preview.text }}
            />
          </div>
          <span
            className="h-3 w-7 rounded shrink-0"
            style={{ backgroundColor: variant.preview.primary }}
          />
        </div>
      </div>

      {/* Label & Description (full width, no awkward truncation) */}
      <div className="w-full min-w-0">
        <p className="text-xs font-semibold text-foreground leading-snug">
          {name}
        </p>
        <p className="text-[11px] text-muted-foreground leading-snug mt-0.5 line-clamp-2">
          {desc}
        </p>
      </div>
    </button>
  );
}

export function ThemeVariantGallery({ onSelect, columns = 5 }: ThemeVariantGalleryProps) {
  const { i18n, t } = useTranslation();
  const { activeVariant, applyVariant } = useActiveThemeVariant();
  const isEnglish = i18n.language?.startsWith("en");

  const gridClass =
    columns === 3
      ? "grid gap-3 grid-cols-2 sm:grid-cols-3"
      : "grid gap-2.5 grid-cols-2 sm:grid-cols-3 md:grid-cols-5";

  const handleChoose = (variant: ThemeVariant) => {
    const applied = applyVariant(variant.id);
    if (applied && onSelect) {
      onSelect(applied);
    }
  };

  return (
    <div className="space-y-5">
      {/* Light Themes Group */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Sun className="w-3.5 h-3.5 text-amber-500" />
            {t("theme.light_group", isEnglish ? "Light Themes" : "Temas Claros")}
          </h4>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {LIGHT_VARIANTS.length} {isEnglish ? "styles" : "variantes"}
          </span>
        </div>
        <div className={gridClass}>
          {LIGHT_VARIANTS.map((variant) => (
            <VariantCard
              key={variant.id}
              variant={variant}
              isActive={activeVariant === variant.id}
              isEnglish={isEnglish}
              onChoose={() => handleChoose(variant)}
            />
          ))}
        </div>
      </section>

      {/* Dark Themes Group */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Moon className="w-3.5 h-3.5 text-indigo-400" />
            {t("theme.dark_group", isEnglish ? "Dark Themes" : "Temas Oscuros")}
          </h4>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {DARK_VARIANTS.length} {isEnglish ? "styles" : "variantes"}
          </span>
        </div>
        <div className={gridClass}>
          {DARK_VARIANTS.map((variant) => (
            <VariantCard
              key={variant.id}
              variant={variant}
              isActive={activeVariant === variant.id}
              isEnglish={isEnglish}
              onChoose={() => handleChoose(variant)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

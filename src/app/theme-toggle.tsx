"use client"

import * as React from "react"
import { Check, Moon, Palette, Sun } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ThemeVariantGallery, useActiveThemeVariant } from "@/components/theme-variant-gallery"
import { getThemeVariantById } from "@/lib/theme-variants"

export function ThemeToggle({ inverted = false }: { inverted?: boolean } = {}) {
  const { t, i18n } = useTranslation()
  const { activeVariant, applyVariant } = useActiveThemeVariant()
  const [studioOpen, setStudioOpen] = React.useState(false)

  const isEnglish = i18n.language?.startsWith("en")
  const currentVariantMeta = getThemeVariantById(activeVariant)
  const isCustomVariant = Boolean(currentVariantMeta && !currentVariantMeta.isClassic)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className={
              inverted
                ? "relative rounded-xl text-white/95 hover:text-white hover:bg-white/15"
                : "relative rounded-xl"
            }
            aria-label={t("theme.toggle_label", isEnglish ? "Change theme" : "Cambiar tema")}
            title={t("theme.toggle_label", isEnglish ? "Change theme" : "Cambiar tema")}
          >
            <Sun className="h-[1.2rem] w-[1.2rem] rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
            <Moon className="absolute h-[1.2rem] w-[1.2rem] rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
            {isCustomVariant && (
              <span
                aria-hidden="true"
                className="absolute bottom-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-primary ring-2 ring-background"
              />
            )}
            <span className="sr-only">
              {t("theme.toggle_label", isEnglish ? "Change theme" : "Cambiar tema")}
            </span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56 rounded-xl p-1.5">
          <DropdownMenuItem
            onClick={() => applyVariant("light-classic")}
            className="rounded-lg flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Sun className="w-4 h-4 text-amber-500" />
              <span>{t("theme.light", isEnglish ? "Light" : "Claro")}</span>
            </span>
            {activeVariant === "light-classic" && <Check className="w-4 h-4 text-primary" />}
          </DropdownMenuItem>

          <DropdownMenuItem
            onClick={() => applyVariant("dark-classic")}
            className="rounded-lg flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Moon className="w-4 h-4 text-indigo-400" />
              <span>{t("theme.dark", isEnglish ? "Dark" : "Oscuro")}</span>
            </span>
            {activeVariant === "dark-classic" && <Check className="w-4 h-4 text-primary" />}
          </DropdownMenuItem>

          <DropdownMenuSeparator className="my-1.5" />

          <DropdownMenuItem
            onSelect={() => {
              setStudioOpen(true)
            }}
            className="rounded-lg flex items-center justify-between gap-2 cursor-pointer font-medium text-primary focus:text-primary"
          >
            <span className="flex items-center gap-2">
              <Palette className="w-4 h-4" />
              <span>{t("theme.more_options", isEnglish ? "More theme options" : "Más opciones de tema")}</span>
            </span>
            {isCustomVariant && (
              <span className="w-2 h-2 rounded-full bg-primary shrink-0" />
            )}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={studioOpen} onOpenChange={setStudioOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden rounded-2xl">
          <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/70 bg-muted/25">
            <DialogTitle className="flex items-center gap-2.5 text-xl font-headline">
              <span className="w-8 h-8 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
                <Palette className="w-4 h-4" />
              </span>
              {t("theme.studio_title", isEnglish ? "Theme Studio" : "Estudio de Temas")}
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm">
              {t(
                "theme.studio_description",
                isEnglish
                  ? "Choose from curated light and dark palettes. The entire website adapts instantly and saves your preference."
                  : "Elegí entre distintas variantes claras y oscuras. Toda la web se adapta al instante y guarda tu preferencia."
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="px-6 py-5 overflow-y-auto flex-1">
            <ThemeVariantGallery />
          </div>

          <div className="px-6 py-3.5 border-t border-border/70 bg-muted/20 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0 text-xs text-muted-foreground">
              <span
                className="w-3 h-3 rounded-full shrink-0 border border-border"
                style={{ backgroundColor: currentVariantMeta?.preview.primary }}
              />
              <span className="truncate">
                {t("theme.active_label", isEnglish ? "Active theme:" : "Tema activo:")}{" "}
                <strong className="text-foreground font-semibold">
                  {currentVariantMeta
                    ? isEnglish
                      ? currentVariantMeta.nameEn
                      : currentVariantMeta.nameEs
                    : activeVariant}
                </strong>
              </span>
            </div>
            <Button size="sm" className="rounded-xl px-4" onClick={() => setStudioOpen(false)}>
              {t("common.done", isEnglish ? "Done" : "Listo")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
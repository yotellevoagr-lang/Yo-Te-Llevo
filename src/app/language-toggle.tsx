"use client"

import * as React from "react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Check, Globe } from "lucide-react"
import { LANGUAGE_STORAGE_KEY } from "@/components/i18n-provider"

export function LanguageToggle({ inverted = false }: { inverted?: boolean } = {}) {
  const { i18n, t } = useTranslation()
  const isSpanish = !i18n.language || i18n.language.startsWith("es")
  const currentCode = isSpanish ? "ES" : "EN"

  const changeLanguage = (lng: "es" | "en") => {
    i18n.changeLanguage(lng)
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, lng)
    } catch {
      // Ignore storage errors
    }
    if (typeof document !== "undefined") {
      document.documentElement.lang = lng
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={
            inverted
              ? "h-9 px-2.5 gap-1.5 rounded-xl font-semibold text-xs text-white/95 hover:text-white hover:bg-white/15"
              : "h-9 px-2.5 gap-1.5 rounded-xl font-semibold text-xs"
          }
          aria-label={t("language.change", isSpanish ? "Cambiar idioma" : "Change language")}
          title={t("language.change", isSpanish ? "Cambiar idioma" : "Change language")}
        >
          <Globe className={inverted ? "h-4 w-4 text-rose-300" : "h-4 w-4 text-primary/90"} />
          <span data-no-translate="true" className="tracking-wide">{currentCode}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44 rounded-xl p-1.5">
        <DropdownMenuItem
          onClick={() => changeLanguage("es")}
          className="rounded-lg flex items-center justify-between gap-2 cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <span data-no-translate="true" className="text-xs font-bold text-muted-foreground w-5">ES</span>
            <span data-no-translate="true">Español</span>
          </div>
          {isSpanish && <Check className="w-4 h-4 text-primary" />}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => changeLanguage("en")}
          className="rounded-lg flex items-center justify-between gap-2 cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <span data-no-translate="true" className="text-xs font-bold text-muted-foreground w-5">EN</span>
            <span data-no-translate="true">English</span>
          </div>
          {!isSpanish && <Check className="w-4 h-4 text-primary" />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

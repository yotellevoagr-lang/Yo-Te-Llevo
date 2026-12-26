"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Cookie, ShieldCheck, SlidersHorizontal, Check, X } from "lucide-react";

export interface CookiePreferences {
  essential: true;
  functional: boolean;
  analytics: boolean;
  status: "accepted_all" | "rejected_optional" | "custom";
  updatedAt: string;
}

export const COOKIE_CONSENT_STORAGE_KEY = "ytl_cookie_consent_v1";
export const OPEN_COOKIE_SETTINGS_EVENT = "ytl-open-cookie-settings";
export const COOKIE_CONSENT_UPDATED_EVENT = "ytl-cookie-consent-updated";

export function getSavedCookieConsent(): CookiePreferences | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && parsed.essential === true) {
      return parsed as CookiePreferences;
    }
  } catch {}
  return null;
}

export function openCookieSettingsModal() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_COOKIE_SETTINGS_EVENT));
}

export function saveCookieConsentPreferences(prefs: CookiePreferences) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(prefs));
    const maxAge = 60 * 60 * 24 * 365;
    document.cookie = `ytl_cookie_consent=${prefs.status}; path=/; max-age=${maxAge}; SameSite=Lax`;
    window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_UPDATED_EVENT, { detail: prefs }));
  } catch {}
}

export function CookieConsent() {
  const { t } = useTranslation();
  const [mounted, setMounted] = useState(false);
  const [showBanner, setShowBanner] = useState(false);
  const [showModal, setShowModal] = useState(false);

  const [functionalEnabled, setFunctionalEnabled] = useState(true);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(true);

  useEffect(() => {
    setMounted(true);
    const existing = getSavedCookieConsent();
    if (!existing) {
      setShowBanner(true);
    } else {
      setFunctionalEnabled(existing.functional);
      setAnalyticsEnabled(existing.analytics);
    }

    const handleOpenModal = () => {
      const current = getSavedCookieConsent();
      if (current) {
        setFunctionalEnabled(current.functional);
        setAnalyticsEnabled(current.analytics);
      }
      setShowModal(true);
    };

    window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, handleOpenModal);
    return () => {
      window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, handleOpenModal);
    };
  }, []);

  if (!mounted) return null;

  const handleAcceptAll = () => {
    const prefs: CookiePreferences = {
      essential: true,
      functional: true,
      analytics: true,
      status: "accepted_all",
      updatedAt: new Date().toISOString(),
    };
    setFunctionalEnabled(true);
    setAnalyticsEnabled(true);
    saveCookieConsentPreferences(prefs);
    setShowBanner(false);
    setShowModal(false);
  };

  const handleRejectOptional = () => {
    const prefs: CookiePreferences = {
      essential: true,
      functional: false,
      analytics: false,
      status: "rejected_optional",
      updatedAt: new Date().toISOString(),
    };
    setFunctionalEnabled(false);
    setAnalyticsEnabled(false);
    saveCookieConsentPreferences(prefs);
    setShowBanner(false);
    setShowModal(false);
  };

  const handleSaveCustom = () => {
    const isAll = functionalEnabled && analyticsEnabled;
    const isNone = !functionalEnabled && !analyticsEnabled;
    const prefs: CookiePreferences = {
      essential: true,
      functional: functionalEnabled,
      analytics: analyticsEnabled,
      status: isAll ? "accepted_all" : isNone ? "rejected_optional" : "custom",
      updatedAt: new Date().toISOString(),
    };
    saveCookieConsentPreferences(prefs);
    setShowBanner(false);
    setShowModal(false);
  };

  return (
    <>
      {showBanner && (
        <div
          role="region"
          aria-label={t("cookies_banner.aria_label")}
          className="fixed bottom-[64px] md:bottom-0 inset-x-0 z-50 p-3 sm:p-4 pointer-events-none"
        >
          <div className="container max-w-5xl mx-auto pointer-events-auto">
            <div className="bg-card/95 backdrop-blur-md border border-border shadow-xl rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 max-w-2xl">
                <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0 mt-0.5">
                  <Cookie className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-foreground">
                    {t("cookies_banner.title")}
                  </h2>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {t("cookies_banner.description_before")}{" "}
                    <Link
                      href="/cookies"
                      className="text-primary font-medium hover:underline"
                      prefetch={false}
                    >
                      {t("cookies_banner.cookies_link")}
                    </Link>
                    ,{" "}
                    <Link
                      href="/privacy"
                      className="text-primary font-medium hover:underline"
                      prefetch={false}
                    >
                      {t("cookies_banner.privacy_link")}
                    </Link>{" "}
                    {t("cookies_banner.and")}{" "}
                    <Link
                      href="/terms"
                      className="text-primary font-medium hover:underline"
                      prefetch={false}
                    >
                      {t("cookies_banner.terms_link")}
                    </Link>
                    .
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full lg:w-auto shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowModal(true)}
                  className="text-xs h-9 px-3 whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" />
                  {t("cookies_banner.customize")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleRejectOptional}
                  className="text-xs h-9 px-3.5 flex-1 sm:flex-initial whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 mr-1.5" />
                  {t("cookies_banner.reject_optional")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleAcceptAll}
                  className="text-xs h-9 px-4 flex-1 sm:flex-initial font-semibold whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5 mr-1.5" />
                  {t("cookies_banner.accept_all")}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-headline">
              <Cookie className="w-5 h-5 text-primary" />
              {t("cookies_banner.modal_title")}
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm leading-relaxed">
              {t("cookies_banner.modal_desc")}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 max-h-[60vh] overflow-y-auto pr-1">
            <div className="p-3.5 rounded-xl bg-muted/40 border border-border/80 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
                  <span className="text-sm font-semibold text-foreground">
                    {t("cookies_banner.essential_title")}
                  </span>
                </div>
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {t("cookies_banner.always_active")}
                </span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t("cookies_banner.essential_desc")}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-card border border-border space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="cookie-functional"
                  className="text-sm font-semibold text-foreground cursor-pointer"
                >
                  {t("cookies_banner.functional_title")}
                </label>
                <Switch
                  id="cookie-functional"
                  checked={functionalEnabled}
                  onCheckedChange={setFunctionalEnabled}
                />
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t("cookies_banner.functional_desc")}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-card border border-border space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="cookie-analytics"
                  className="text-sm font-semibold text-foreground cursor-pointer"
                >
                  {t("cookies_banner.analytics_title")}
                </label>
                <Switch
                  id="cookie-analytics"
                  checked={analyticsEnabled}
                  onCheckedChange={setAnalyticsEnabled}
                />
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t("cookies_banner.analytics_desc")}
              </p>
            </div>
          </div>

          <DialogFooter className="flex-col sm:flex-row gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRejectOptional}
              className="text-xs"
            >
              {t("cookies_banner.only_essential")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleSaveCustom}
              className="text-xs"
            >
              {t("cookies_banner.save_selection")}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleAcceptAll}
              className="text-xs font-semibold"
            >
              {t("cookies_banner.accept_all")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

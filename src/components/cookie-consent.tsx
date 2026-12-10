"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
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
          aria-label="Aviso de privacidad y cookies"
          className="fixed bottom-0 inset-x-0 z-50 p-3 sm:p-4 pointer-events-none"
        >
          <div className="container max-w-5xl mx-auto pointer-events-auto">
            <div className="bg-card/95 backdrop-blur-md border border-border shadow-xl rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 max-w-2xl">
                <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0 mt-0.5">
                  <Cookie className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-foreground">
                    Tu privacidad y experiencia de viaje en YO TE LLEVO
                  </h2>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Utilizamos cookies esenciales para que puedas iniciar sesión y gestionar tus
                    reservas de forma segura, y cookies opcionales para habilitar el modo rápido
                    offline y mejorar nuestros destinos. Podés aceptar todas, rechazar las
                    opcionales o personalizar tu elección. Consultá nuestra{" "}
                    <Link
                      href="/cookies"
                      className="text-primary font-medium hover:underline"
                      prefetch={false}
                    >
                      Política de Cookies
                    </Link>
                    ,{" "}
                    <Link
                      href="/privacy"
                      className="text-primary font-medium hover:underline"
                      prefetch={false}
                    >
                      Privacidad
                    </Link>{" "}
                    y{" "}
                    <Link
                      href="/terms"
                      className="text-primary font-medium hover:underline"
                      prefetch={false}
                    >
                      Términos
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
                  Personalizar
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleRejectOptional}
                  className="text-xs h-9 px-3.5 flex-1 sm:flex-initial whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 mr-1.5" />
                  Rechazar opcionales
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleAcceptAll}
                  className="text-xs h-9 px-4 flex-1 sm:flex-initial font-semibold whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5 mr-1.5" />
                  Aceptar todas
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
              Preferencias de Cookies y Privacidad
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm leading-relaxed">
              En YO TE LLEVO respetamos tu privacidad. Aquí podés elegir qué categorías de cookies y
              almacenamiento local autorizás en tu navegador.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 max-h-[60vh] overflow-y-auto pr-1">
            <div className="p-3.5 rounded-xl bg-muted/40 border border-border/80 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
                  <span className="text-sm font-semibold text-foreground">
                    1. Cookies Esenciales y de Seguridad
                  </span>
                </div>
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  Siempre activas
                </span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Indispensables para que el sitio funcione: mantienen tu sesión de pasajero activa,
                protegen tus reservas contra accesos no autorizados y guardan tu decisión sobre las
                cookies.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-card border border-border space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="cookie-functional"
                  className="text-sm font-semibold text-foreground cursor-pointer"
                >
                  2. Funcionalidad y Caché Inteligente Offline (PWA)
                </label>
                <Switch
                  id="cookie-functional"
                  checked={functionalEnabled}
                  onCheckedChange={setFunctionalEnabled}
                />
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Permiten recordar tu ciudad o zona geográfica, el tema visual y almacenar en caché
                los viajes vigentes y tus pases de abordo para que la web cargue al instante e
                incluso funcione sin conexión a internet.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-card border border-border space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="cookie-analytics"
                  className="text-sm font-semibold text-foreground cursor-pointer"
                >
                  3. Estadísticas y Mejora de Destinos
                </label>
                <Switch
                  id="cookie-analytics"
                  checked={analyticsEnabled}
                  onCheckedChange={setAnalyticsEnabled}
                />
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Nos ayudan a conocer de forma estadística qué excursiones, escapadas de miniturismo
                o viajes nacionales son los más consultados para ofrecer mejores salidas grupales.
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
              Solo esenciales
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleSaveCustom}
              className="text-xs"
            >
              Guardar mi selección
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleAcceptAll}
              className="text-xs font-semibold"
            >
              Aceptar todas
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

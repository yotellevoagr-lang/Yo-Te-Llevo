"use client";

import { useEffect, useState } from "react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  ArrowLeft,
  Cookie,
  ShieldCheck,
  SlidersHorizontal,
  CheckCircle2,
  XCircle,
  Zap,
  BarChart3,
  Printer,
  Check,
  X,
} from "lucide-react";
import {
  getSavedCookieConsent,
  openCookieSettingsModal,
  saveCookieConsentPreferences,
  COOKIE_CONSENT_UPDATED_EVENT,
  type CookiePreferences,
} from "@/components/cookie-consent";

const SECTIONS = [
  { id: "estado-actual", label: "01. Tu Configuración Actual de Cookies" },
  { id: "que-son", label: "02. ¿Qué son las Cookies y el Caché Local?" },
  { id: "tipos-cookies", label: "03. Categorías que Utilizamos en YO TE LLEVO" },
  { id: "cache-inteligente", label: "04. Cómo Funciona el Caché Inteligente Offline" },
  { id: "tabla-detalle", label: "05. Detalle Técnico de Cookies y Almacenamiento" },
  { id: "como-gestionar", label: "06. Cómo Cambiar o Revocar tu Elección" },
];

export default function CookiesPolicyPage() {
  const [consent, setConsent] = useState<CookiePreferences | null>(null);

  useEffect(() => {
    setConsent(getSavedCookieConsent());
    const handleUpdate = () => {
      setConsent(getSavedCookieConsent());
    };
    window.addEventListener(COOKIE_CONSENT_UPDATED_EVENT, handleUpdate);
    return () => {
      window.removeEventListener(COOKIE_CONSENT_UPDATED_EVENT, handleUpdate);
    };
  }, []);

  const handleQuickAcceptAll = () => {
    const prefs: CookiePreferences = {
      essential: true,
      functional: true,
      analytics: true,
      status: "accepted_all",
      updatedAt: new Date().toISOString(),
    };
    saveCookieConsentPreferences(prefs);
    setConsent(prefs);
  };

  const handleQuickRejectOptional = () => {
    const prefs: CookiePreferences = {
      essential: true,
      functional: false,
      analytics: false,
      status: "rejected_optional",
      updatedAt: new Date().toISOString(),
    };
    saveCookieConsentPreferences(prefs);
    setConsent(prefs);
  };

  return (
    <div className="flex flex-col min-h-screen bg-background">
      <SiteHeader />

      <main className="flex-1">
        <section className="border-b border-border/80 bg-card/60">
          <div className="container max-w-6xl mx-auto px-4 md:px-6 py-10 md:py-14 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
                <Link href="/">
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Volver al Inicio
                </Link>
              </Button>

              <div className="flex items-center gap-1 p-1 bg-muted rounded-xl border border-border/70">
                <Link
                  href="/terms"
                  className="px-3.5 py-1.5 text-xs font-medium rounded-lg text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap"
                >
                  Términos de Servicio
                </Link>
                <Link
                  href="/privacy"
                  className="px-3.5 py-1.5 text-xs font-medium rounded-lg text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap"
                >
                  Política de Privacidad
                </Link>
                <Link
                  href="/cookies"
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-background text-foreground shadow-sm transition-colors whitespace-nowrap"
                >
                  Política de Cookies
                </Link>
              </div>
            </div>

            <div className="space-y-3 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-primary">Transparencia y Control Digital</span>
                <span>·</span>
                <span>Web y Aplicación PWA</span>
                <span>·</span>
                <span>
                  Actualizado en{" "}
                  {new Date().toLocaleDateString("es-AR", {
                    month: "long",
                    year: "numeric",
                  })}
                </span>
              </div>
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-headline text-foreground">
                Política de Cookies y Almacenamiento Offline
              </h1>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                Conocé cómo utilizamos las cookies y el sistema de caché inteligente de{" "}
                <strong className="text-foreground">YO TE LLEVO</strong> para que la página se
                despliegue rápido, recuerde tus preferencias y funcione incluso cuando no tenés
                señal durante tus viajes.
              </p>
            </div>
          </div>
        </section>

        <section
          id="estado-actual"
          className="container max-w-6xl mx-auto px-4 md:px-6 pt-8 md:pt-12 scroll-mt-24"
        >
          <div className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border/70 pb-5">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Cookie className="w-5 h-5 text-primary" />
                  <h2 className="text-lg sm:text-xl font-headline text-foreground">
                    Estado actual de tus preferencias en este navegador
                  </h2>
                </div>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  {consent ? (
                    <>
                      Tu preferencia actual es:{" "}
                      <strong className="text-foreground">
                        {consent.status === "accepted_all"
                          ? "Todas las cookies aceptadas"
                          : consent.status === "rejected_optional"
                          ? "Solo cookies esenciales (opcionales rechazadas)"
                          : "Configuración personalizada"}
                      </strong>{" "}
                      (guardado el{" "}
                      {new Date(consent.updatedAt).toLocaleDateString("es-AR", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                      ).
                    </>
                  ) : (
                    "Todavía no guardaste una preferencia personalizada de cookies en este dispositivo."
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleQuickRejectOptional}
                  className="text-xs h-9"
                >
                  <X className="w-3.5 h-3.5 mr-1.5" />
                  Rechazar opcionales
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={openCookieSettingsModal}
                  className="text-xs h-9"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" />
                  Personalizar por categoría
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleQuickAcceptAll}
                  className="text-xs h-9 font-semibold"
                >
                  <Check className="w-3.5 h-3.5 mr-1.5" />
                  Aceptar todas
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-muted/30 border border-border/60 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-foreground">1. Esenciales y Seguridad</p>
                  <p className="text-xs text-muted-foreground">
                    Inicio de sesión, protección de reservas y seguridad.
                  </p>
                </div>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                  Activas
                </span>
              </div>

              <div className="p-4 rounded-xl bg-muted/30 border border-border/60 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-foreground">
                    2. Caché Offline y Preferencias
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Carga ultrarrápida, modo sin conexión y zona elegida.
                  </p>
                </div>
                {consent?.functional !== false ? (
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                    Activas
                  </span>
                ) : (
                  <span className="text-xs font-medium text-muted-foreground flex items-center gap-1 shrink-0">
                    <XCircle className="w-4 h-4" />
                    Desactivadas
                  </span>
                )}
              </div>

              <div className="p-4 rounded-xl bg-muted/30 border border-border/60 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-foreground">
                    3. Estadísticas de Destinos
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Métricas anónimas de los viajes más visitados.
                  </p>
                </div>
                {consent?.analytics !== false ? (
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                    Activas
                  </span>
                ) : (
                  <span className="text-xs font-medium text-muted-foreground flex items-center gap-1 shrink-0">
                    <XCircle className="w-4 h-4" />
                    Desactivadas
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="container max-w-6xl mx-auto px-4 md:px-6 py-10 md:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-6">
              <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-muted-foreground tracking-wide">
                    Índice de lectura
                  </h2>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="text-xs text-primary hover:underline inline-flex items-center gap-1"
                  >
                    <Printer className="w-3 h-3" />
                    Imprimir
                  </button>
                </div>
                <nav className="space-y-1">
                  {SECTIONS.map((sec) => (
                    <a
                      key={sec.id}
                      href={`#${sec.id}`}
                      className="block px-3 py-2 rounded-lg text-xs sm:text-sm text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                    >
                      {sec.label}
                    </a>
                  ))}
                </nav>
              </div>
            </aside>

            <div className="lg:col-span-8 space-y-6">
              <article
                id="que-son"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  02. ¿Qué son las Cookies y el Almacenamiento Local?
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Las cookies y las tecnologías de almacenamiento del navegador (
                  <code className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded">
                    localStorage
                  </code>{" "}
                  y{" "}
                  <code className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded">
                    CacheStorage
                  </code>
                  ) son pequeños registros que tu navegador guarda en tu celular o computadora
                  cuando visitás <strong className="text-foreground">YO TE LLEVO</strong>. Sirven
                  para que no tengas que volver a iniciar sesión cada vez que cambiás de pestaña y
                  para que el catálogo de viajes cargue sin demoras.
                </p>
              </article>

              <article
                id="tipos-cookies"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-4 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  03. Categorías que Utilizamos en YO TE LLEVO
                </h2>

                <div className="space-y-3">
                  <div className="p-4 rounded-xl bg-muted/30 border border-border/70 space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                      <ShieldCheck className="w-4 h-4 text-primary" />
                      <span>A. Cookies Estrictamente Necesarias (Esenciales)</span>
                    </div>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      Permiten la autenticación segura de pasajeros, empleados y administradores,
                      mantienen protegida tu sesión al reservar un viaje y recuerdan si aceptaste o
                      rechazaste las cookies opcionales.
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-muted/30 border border-border/70 space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                      <Zap className="w-4 h-4 text-primary" />
                      <span>B. Preferencias y Caché de Carga Rápida / Offline (PWA)</span>
                    </div>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      Guardan tu localidad seleccionada (para verificar la zona de cobertura sin
                      pedirte tus datos cada vez), el tema visual de la web y los viajes activos
                      para uso offline.
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-muted/30 border border-border/70 space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                      <BarChart3 className="w-4 h-4 text-primary" />
                      <span>C. Estadísticas y Mejora del Catálogo</span>
                    </div>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      Nos permiten contabilizar las visitas a cada sección del sitio para saber qué
                      destinos generan mayor interés. Si elegís <em>"Rechazar opcionales"</em>, este
                      registro estadístico se desactiva automáticamente.
                    </p>
                  </div>
                </div>
              </article>

              <article
                id="cache-inteligente"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  04. Nuestro Sistema de Caché Inteligente y Limpieza Automática
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Para ofrecer una experiencia veloz tanto en la web como en la aplicación
                  instalable (PWA) sin saturar la memoria de tu teléfono o computadora, YO TE LLEVO
                  cuenta con un sistema de{" "}
                  <strong className="text-foreground">sincronización y limpieza automática</strong>:
                </p>
                <ul className="space-y-2 text-sm text-muted-foreground pl-5 list-disc">
                  <li>
                    Al ingresar por primera vez, los viajes disponibles y flyers promocionales se
                    guardan en caché para que puedas verlos al instante e incluso sin conexión.
                  </li>
                  <li>
                    Cada vez que navegás con conexión, el sistema detecta si algún viaje ya pasó de
                    fecha o dejó de estar disponible para el público y{" "}
                    <strong className="text-foreground">
                      lo borra automáticamente del caché local y del almacenamiento de imágenes
                    </strong>
                    , reemplazándolo únicamente por las salidas nuevas y vigentes.
                  </li>
                </ul>
              </article>

              <article
                id="tabla-detalle"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-4 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  05. Detalle Técnico de Cookies y Registros Locales
                </h2>
                <div className="overflow-x-auto border border-border rounded-xl">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-muted/60 border-b border-border text-foreground">
                      <tr>
                        <th className="py-3 px-4 font-semibold">Nombre / Clave</th>
                        <th className="py-3 px-4 font-semibold">Categoría</th>
                        <th className="py-3 px-4 font-semibold">Finalidad</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70 text-muted-foreground">
                      <tr>
                        <td className="py-3 px-4 font-mono text-xs text-foreground">
                          ytl_cookie_consent_v1
                        </td>
                        <td className="py-3 px-4">Esencial</td>
                        <td className="py-3 px-4">
                          Guarda tu decisión de aceptar, rechazar o personalizar las cookies (1 año).
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 px-4 font-mono text-xs text-foreground">
                          firebase:authUser
                        </td>
                        <td className="py-3 px-4">Esencial</td>
                        <td className="py-3 px-4">
                          Mantiene activa y protegida tu sesión de usuario autenticado.
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 px-4 font-mono text-xs text-foreground">
                          ytl_geo_manual
                        </td>
                        <td className="py-3 px-4">Funcional</td>
                        <td className="py-3 px-4">
                          Recuerda tu ciudad y provincia seleccionadas para validar la cobertura de
                          embarque.
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 px-4 font-mono text-xs text-foreground">
                          ytl_cache_col_tours
                        </td>
                        <td className="py-3 px-4">Funcional / PWA</td>
                        <td className="py-3 px-4">
                          Almacena únicamente los viajes activos para carga instantánea y modo
                          offline, borrando automáticamente los viajes vencidos.
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 px-4 font-mono text-xs text-foreground">
                          _ga / ytl_session_id
                        </td>
                        <td className="py-3 px-4">Estadísticas</td>
                        <td className="py-3 px-4">
                          Medición estadística anónima de páginas vistas (se desactiva si rechazás
                          las cookies opcionales).
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </article>

              <article
                id="como-gestionar"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  06. Cómo Modificar tus Preferencias en Cualquier Momento
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Podés cambiar de opinión cuando quieras utilizando el cuadro de control en la
                  parte superior de esta página o haciendo clic en el botón{" "}
                  <strong className="text-foreground">"Configurar Cookies"</strong> ubicado en el
                  pie de página (footer) de todo el sitio web. También podés borrar las cookies
                  directamente desde el menú de configuración de tu navegador (Chrome, Safari, Edge
                  o Firefox).
                </p>
              </article>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

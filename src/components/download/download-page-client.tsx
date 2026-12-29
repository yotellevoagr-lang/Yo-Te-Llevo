"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Download,
  Smartphone,
  Monitor,
  Sparkles,
  CheckCircle2,
  ShieldCheck,
  Zap,
  RefreshCw,
  LayoutGrid,
  CloudSun,
  CalendarClock,
  Compass,
  Share,
  PlusSquare,
  MoreVertical,
  ChevronDown,
  ChevronUp,
  Play,
  HardDrive,
  Laptop,
  Info,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { usePWAInstall } from "@/hooks/use-pwa-install";
import { getDocumentById } from "@/lib/firestore-services";
import {
  getPublicCatalog,
  isPublicCatalogConfigured,
} from "@/lib/public-catalog-client";
import type { GeneralSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

const DEFAULT_ANDROID_APK_URL = "/downloads/yo-te-llevo.apk";
const DEFAULT_WINDOWS_EXE_URL = "/downloads/yo-te-llevo-setup.exe";

interface ComparisonRow {
  label: string;
  pwa: string;
  twa: string;
  highlightTwa?: boolean;
}

const COMPARISON_ROWS: ComparisonRow[] = [
  {
    label: "Instalación",
    pwa: "Automática en 1 toque desde el navegador",
    twa: "Manual rápida bajando el archivo .apk o .exe",
  },
  {
    label: "Widgets en pantalla de inicio",
    pwa: "No incluye widgets nativos",
    twa: "Sí: 3 widgets nativos en Android",
    highlightTwa: true,
  },
  {
    label: "Video de bienvenida al abrir",
    pwa: "Sí, dentro de la app web",
    twa: "Sí, a pantalla completa y sin barra del navegador",
    highlightTwa: true,
  },
  {
    label: "Actualizaciones",
    pwa: "Automáticas (siempre al día)",
    twa: "Automáticas (sin volver a bajar nada)",
  },
  {
    label: "Espacio que ocupa",
    pwa: "Mínimo (~1 MB)",
    twa: "Liviana (~3–5 MB en Android)",
  },
  {
    label: "Permisos extra",
    pwa: "Ninguno",
    twa: "Una sola confirmación al instalar",
  },
  {
    label: "¿Cuál te conviene elegir?",
    pwa: "Si querés instalarla en 2 segundos sin pasos extra",
    twa: "Si querés widgets nativos y experiencia 100% app",
    highlightTwa: true,
  },
];

const FAQ_ITEMS = [
  {
    q: "¿Es seguro instalar el archivo .apk o .exe si el celular o Windows me muestra un aviso?",
    a: "Sí, es 100% oficial y seguro de YO TE LLEVO. Ese cartel aparece simplemente porque la app se descarga directo desde nuestra web en lugar de pasar por Google Play o Microsoft Store. Al confirmar una sola vez, queda instalada para siempre.",
  },
  {
    q: "Si instalo la TWA o la app de Windows, ¿tengo que volver a descargarla cuando actualizan la web?",
    a: "No. Ambas se actualizan solas: cada vez que subimos nuevos viajes, promos o funciones de Vali, tu app ya los muestra al instante sin que tengas que instalar nada de nuevo.",
  },
  {
    q: "¿En iPhone o iPad puedo instalar la versión con archivo .apk?",
    a: "No, los archivos .apk son exclusivos de Android y los .exe de Windows. En iPhone e iPad la versión oficial es la PWA desde Safari, que te da ícono propio en tu pantalla de inicio, pantalla completa y actualizaciones automáticas.",
  },
  {
    q: "¿Cuánta memoria ocupa la app?",
    a: "Muy poca. La PWA ocupa alrededor de 1 MB porque aprovecha tu navegador, y la TWA de Android pesa apenas entre 3 y 5 MB.",
  },
];

const WIDGET_PREVIEWS = [
  {
    icon: CalendarClock,
    title: "Próxima Salida",
    description:
      "Cuenta regresiva en vivo a tu próximo viaje y acceso directo a los detalles desde tu pantalla de inicio.",
    accent: "text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/20",
  },
  {
    icon: CloudSun,
    title: "Clima del Destino",
    description:
      "Temperatura actualizada del lugar al que viajás junto con consejos rápidos de Vali para armar la valija.",
    accent: "text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/20",
  },
  {
    icon: Compass,
    title: "Accesos Rápidos",
    description:
      "Entrá con un solo toque a Viajes, Mis Viajes o el chat con Vali sin abrir el navegador.",
    accent: "text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20",
  },
];

export function DownloadPageClient() {
  const router = useRouter();
  const {
    mounted,
    isInstallable,
    isStandalone,
    isIOS,
    isAndroid,
    isWindows,
    isDesktop,
    deviceInfo,
    pwaInstalled,
    twaInstalled,
    showDownloadSection,
    showPwaCard,
    showTwaCard,
    promptInstall,
  } = usePWAInstall();

  const [settings, setSettings] = useState<GeneralSettings | null>(null);
  const [showPwaGuide, setShowPwaGuide] = useState(false);
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  useEffect(() => {
    if (mounted && !showDownloadSection) {
      router.replace("/");
    }
  }, [mounted, showDownloadSection, router]);

  useEffect(() => {
    try {
      const cached = localStorage.getItem("ytl_general_settings");
      if (cached) {
        setSettings(JSON.parse(cached));
      }
    } catch {
      // Ignore malformed cache
    }

    const fetchSettings = async () => {
      try {
        if (isPublicCatalogConfigured()) {
          const catalog = await getPublicCatalog();
          if (catalog?.settings?.general) {
            setSettings(catalog.settings.general);
            return;
          }
        }
        const fetched = await getDocumentById<GeneralSettings>(
          "settings",
          "general"
        );
        if (fetched) {
          setSettings(fetched);
          localStorage.setItem("ytl_general_settings", JSON.stringify(fetched));
        }
      } catch {
        // Keep defaults if settings cannot be fetched
      }
    };
    fetchSettings();
  }, []);

  if (mounted && !showDownloadSection) {
    return null;
  }

  const androidTwaUrl =
    settings?.androidTwaDownloadUrl?.trim() || DEFAULT_ANDROID_APK_URL;
  const windowsDesktopUrl =
    settings?.windowsDesktopDownloadUrl?.trim() || DEFAULT_WINDOWS_EXE_URL;

  const handlePwaInstallClick = async () => {
    setInstallFeedback(null);
    if (isStandalone) return;
    if (isInstallable) {
      const outcome = await promptInstall();
      if (outcome === "accepted") {
        setInstallFeedback("¡Listo! La app se está agregando a tu dispositivo.");
        setShowPwaGuide(false);
      } else if (outcome === "unavailable") {
        setShowPwaGuide(true);
      }
      return;
    }
    setShowPwaGuide((prev) => !prev);
  };

  return (
    <div className="w-full">
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-border/70 bg-gradient-to-b from-primary/10 via-background to-background dark:from-primary/15">
        <div className="container max-w-5xl px-4 md:px-6 py-12 md:py-16 text-center space-y-5">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Badge
              variant="secondary"
              className="px-3 py-1 text-xs font-semibold gap-1.5 border border-border/70"
            >
              {mounted ? (
                deviceInfo.isMobile ? (
                  <Smartphone className="w-3.5 h-3.5 text-primary" />
                ) : (
                  <Monitor className="w-3.5 h-3.5 text-primary" />
                )
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-primary" />
              )}
              <span>
                {mounted
                  ? `Detectamos que estás en ${deviceInfo.label}`
                  : "Preparando opciones para tu dispositivo..."}
              </span>
            </Badge>
          </div>

          <h1 className="font-headline text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-foreground">
            Descargá la App de{" "}
            <span className="text-primary">YO TE LLEVO</span>
          </h1>

          <p className="max-w-2xl mx-auto text-sm sm:text-base md:text-lg text-muted-foreground leading-relaxed">
            Llevá todos tus viajes, recibos y a Vali siempre a mano. Te
            mostramos únicamente las opciones compatibles con tu dispositivo y
            te explicamos fácil la diferencia entre{" "}
            <strong className="text-foreground">PWA</strong> y{" "}
            <strong className="text-foreground">TWA / App Nativa</strong>.
          </p>

          {mounted && pwaInstalled && showTwaCard && (
            <div className="max-w-xl mx-auto mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3.5 flex items-center justify-center gap-3 text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <p className="text-sm font-medium text-left">
                Ya tenés la PWA instalada — también podés sumar la versión
                nativa {isAndroid ? "(TWA .apk con widgets)" : "de Windows (.exe)"}.
              </p>
            </div>
          )}

          {mounted && twaInstalled && showPwaCard && (
            <div className="max-w-xl mx-auto mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3.5 flex items-center justify-center gap-3 text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <p className="text-sm font-medium text-left">
                Ya tenés la App {isAndroid ? "Android (TWA)" : "de escritorio"} instalada — también podés sumar la PWA rápida.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Device-specific Download Cards */}
      <section className="container max-w-5xl px-4 md:px-6 py-10 md:py-14">
        {!mounted ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="h-80 rounded-3xl border border-border bg-card animate-pulse"
              />
            ))}
          </div>
        ) : (
          <>
            {/* ANDROID: PWA + TWA (.apk) */}
            {isAndroid && (showPwaCard || showTwaCard) && (
              <div
                className={cn(
                  "grid gap-6 items-stretch",
                  showPwaCard && showTwaCard
                    ? "grid-cols-1 md:grid-cols-2"
                    : "grid-cols-1 max-w-xl mx-auto"
                )}
              >
                {/* PWA Card */}
                {showPwaCard && (
                <div data-vali-hide-target="true" className="flex flex-col rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm hover:border-primary/40 transition-colors">
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="w-12 h-12 rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-600 dark:text-sky-400">
                      <Zap className="w-6 h-6" />
                    </div>
                    <Badge
                      variant="outline"
                      className="text-xs font-semibold border-sky-500/30 text-sky-700 dark:text-sky-300 bg-sky-500/10"
                    >
                      1 toque · Sin descargas
                    </Badge>
                  </div>

                  <h2 className="font-headline text-2xl font-bold text-foreground">
                    App Web Rápida (PWA)
                  </h2>
                  <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                    La forma más simple y rápida. Se instala directo desde tu
                    navegador sin bajar archivos ni pedir permisos extra.
                  </p>

                  <ul className="mt-5 space-y-2.5 text-sm text-foreground/90 flex-1">
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>Instalación instantánea en 1 toque</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>Súper liviana (ocupa casi nada de memoria)</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>Se actualiza sola cuando cambiamos la web</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Info className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                      <span className="text-muted-foreground">
                        No incluye los 3 widgets nativos de Android
                      </span>
                    </li>
                  </ul>

                  <div className="mt-6 space-y-3">
                    <Button
                      size="lg"
                      variant={isStandalone ? "secondary" : "outline"}
                      className="w-full h-12 rounded-2xl font-semibold text-base"
                      onClick={handlePwaInstallClick}
                      disabled={isStandalone}
                    >
                      {isStandalone ? (
                        <>
                          <CheckCircle2 className="w-5 h-5 mr-2 text-emerald-500" />
                          Ya instalada
                        </>
                      ) : (
                        <>
                          <Download className="w-5 h-5 mr-2" />
                          {isInstallable
                            ? "Instalar PWA ahora"
                            : "Cómo instalar PWA"}
                        </>
                      )}
                    </Button>

                    {installFeedback && (
                      <p className="text-xs text-center font-medium text-emerald-600 dark:text-emerald-400">
                        {installFeedback}
                      </p>
                    )}

                    {showPwaGuide && !isStandalone && (
                      <div className="rounded-2xl border border-border bg-muted/50 p-4 text-sm space-y-2">
                        <p className="font-semibold text-foreground">
                          Pasos en Chrome / Edge (Android):
                        </p>
                        <ol className="space-y-1.5 text-muted-foreground list-decimal list-inside">
                          <li>
                            Tocá el menú{" "}
                            <MoreVertical className="w-3.5 h-3.5 inline -mt-0.5 text-foreground" />{" "}
                            arriba a la derecha.
                          </li>
                          <li>
                            Elegí{" "}
                            <strong className="text-foreground">
                              &ldquo;Instalar aplicación&rdquo;
                            </strong>{" "}
                            o{" "}
                            <strong className="text-foreground">
                              &ldquo;Agregar a pantalla de inicio&rdquo;
                            </strong>
                            .
                          </li>
                        </ol>
                      </div>
                    )}
                  </div>
                </div>
                )}

                {/* Android TWA APK Card */}
                {showTwaCard && (
                <div data-vali-hide-target="true" className="flex flex-col rounded-3xl border-2 border-primary bg-card p-6 sm:p-7 shadow-md relative overflow-hidden">
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="w-12 h-12 rounded-2xl bg-primary/15 border border-primary/30 flex items-center justify-center text-primary">
                      <Smartphone className="w-6 h-6" />
                    </div>
                    <Badge className="text-xs font-semibold">
                      Recomendada · Con Widgets
                    </Badge>
                  </div>

                  <h2 className="font-headline text-2xl font-bold text-foreground">
                    App Android Completa (TWA .apk)
                  </h2>
                  <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                    Nuestra versión más completa para Android. Se instala de
                    forma manual bajando el archivo{" "}
                    <code className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded">
                      .apk
                    </code>
                    , ¡pero suma widgets nativos y experiencia 100% app!
                  </p>

                  <ul className="mt-5 space-y-2.5 text-sm text-foreground/90 flex-1">
                    <li className="flex items-start gap-2.5">
                      <LayoutGrid className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>
                        <strong>3 widgets nativos</strong> en tu pantalla de
                        inicio (Próxima Salida, Clima y Accesos Rápidos)
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Play className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>
                        Video de bienvenida instantáneo a pantalla completa
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <RefreshCw className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>
                        Actualizaciones automáticas igual que la web
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>Firmada oficialmente por YO TE LLEVO</span>
                    </li>
                  </ul>

                  <div className="mt-6 space-y-3">
                    <Button
                      asChild
                      size="lg"
                      className="w-full h-12 rounded-2xl font-semibold text-base"
                    >
                      <a href={androidTwaUrl} download>
                        <Download className="w-5 h-5 mr-2" />
                        Descargar App Android (.apk)
                      </a>
                    </Button>

                    <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs sm:text-sm space-y-2">
                      <p className="font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                        Instalación manual en 3 pasos:
                      </p>
                      <ol className="space-y-1 text-amber-900/90 dark:text-amber-100/90 list-decimal list-inside">
                        <li>Tocá el botón y descargá el archivo <strong>.apk</strong>.</li>
                        <li>Abrilo desde las notificaciones o tu carpeta Descargas.</li>
                        <li>
                          Si Android pide permiso, activá{" "}
                          <strong>&ldquo;Instalar apps desconocidas&rdquo;</strong>{" "}
                          (es 100% segura y oficial).
                        </li>
                      </ol>
                    </div>
                  </div>
                </div>
                )}
              </div>
            )}

            {/* iOS: PWA ONLY */}
            {isIOS && showPwaCard && (
              <div className="max-w-xl mx-auto">
                <div className="flex flex-col rounded-3xl border-2 border-primary bg-card p-6 sm:p-8 shadow-md">
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="w-12 h-12 rounded-2xl bg-primary/15 border border-primary/30 flex items-center justify-center text-primary">
                      <Smartphone className="w-6 h-6" />
                    </div>
                    <Badge className="text-xs font-semibold">
                      Oficial iOS · Sin App Store
                    </Badge>
                  </div>

                  <h2 className="font-headline text-2xl font-bold text-foreground">
                    App Web para iPhone y iPad (PWA)
                  </h2>
                  <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                    Agregá YO TE LLEVO directo a tu pantalla de inicio desde
                    Safari. Se abre a pantalla completa, con tu ícono propio y
                    actualizaciones automáticas.
                  </p>

                  <div className="mt-6 rounded-2xl border border-border bg-muted/40 p-5 space-y-4">
                    <p className="text-sm font-semibold text-foreground">
                      Cómo instalarla en 3 pasos en Safari:
                    </p>
                    <ol className="space-y-3.5 text-sm text-foreground">
                      <li className="flex items-center gap-3">
                        <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                          <Share className="w-4 h-4" />
                        </span>
                        <span>
                          Tocá el botón <strong>Compartir</strong> en la barra
                          de Safari.
                        </span>
                      </li>
                      <li className="flex items-center gap-3">
                        <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                          <PlusSquare className="w-4 h-4" />
                        </span>
                        <span>
                          Deslizá y elegí{" "}
                          <strong>&ldquo;Agregar a pantalla de inicio&rdquo;</strong>.
                        </span>
                      </li>
                      <li className="flex items-center gap-3">
                        <span className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                          <CheckCircle2 className="w-4 h-4" />
                        </span>
                        <span>
                          Tocá <strong>&ldquo;Agregar&rdquo;</strong> arriba a
                          la derecha y ¡listo!
                        </span>
                      </li>
                    </ol>
                  </div>

                  <p className="mt-4 text-xs text-muted-foreground leading-relaxed flex items-start gap-2">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-primary" />
                    <span>
                      Los instaladores manuales <strong>.apk</strong> (Android)
                      y <strong>.exe</strong> (Windows) no funcionan en iOS, por
                      eso te mostramos únicamente la versión compatible con tu
                      iPhone o iPad.
                    </span>
                  </p>
                </div>
              </div>
            )}

            {/* WINDOWS PC: PWA + Desktop (.exe) */}
            {isWindows && (showPwaCard || showTwaCard) && (
              <div
                className={cn(
                  "grid gap-6 items-stretch",
                  showPwaCard && showTwaCard
                    ? "grid-cols-1 md:grid-cols-2"
                    : "grid-cols-1 max-w-xl mx-auto"
                )}
              >
                {/* PC PWA Card */}
                {showPwaCard && (
                <div data-vali-hide-target="true" className="flex flex-col rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm hover:border-primary/40 transition-colors">
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="w-12 h-12 rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-600 dark:text-sky-400">
                      <Zap className="w-6 h-6" />
                    </div>
                    <Badge
                      variant="outline"
                      className="text-xs font-semibold border-sky-500/30 text-sky-700 dark:text-sky-300 bg-sky-500/10"
                    >
                      1 clic · Chrome / Edge
                    </Badge>
                  </div>

                  <h2 className="font-headline text-2xl font-bold text-foreground">
                    App Web para PC (PWA)
                  </h2>
                  <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                    Instalación rápida desde Chrome o Edge en 1 clic. Ideal si
                    no querés bajar ningún instalador manual.
                  </p>

                  <ul className="mt-5 space-y-2.5 text-sm text-foreground/90 flex-1">
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>Sin archivos extra ni carteles de permiso</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>Ventana separada en tu barra de tareas</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>Actualizaciones automáticas al instante</span>
                    </li>
                  </ul>

                  <div className="mt-6 space-y-3">
                    <Button
                      size="lg"
                      variant={isStandalone ? "secondary" : "outline"}
                      className="w-full h-12 rounded-2xl font-semibold text-base"
                      onClick={handlePwaInstallClick}
                      disabled={isStandalone}
                    >
                      {isStandalone ? (
                        <>
                          <CheckCircle2 className="w-5 h-5 mr-2 text-emerald-500" />
                          Ya instalada
                        </>
                      ) : (
                        <>
                          <Download className="w-5 h-5 mr-2" />
                          {isInstallable
                            ? "Instalar PWA en PC"
                            : "Cómo instalar PWA"}
                        </>
                      )}
                    </Button>

                    {installFeedback && (
                      <p className="text-xs text-center font-medium text-emerald-600 dark:text-emerald-400">
                        {installFeedback}
                      </p>
                    )}

                    {showPwaGuide && !isStandalone && (
                      <div className="rounded-2xl border border-border bg-muted/50 p-4 text-sm space-y-2">
                        <p className="font-semibold text-foreground">
                          Pasos en Chrome o Edge:
                        </p>
                        <ol className="space-y-1.5 text-muted-foreground list-decimal list-inside">
                          <li>
                            Buscá el ícono de <strong>instalar</strong> (pantalla
                            con flechita) a la derecha de la barra de
                            direcciones.
                          </li>
                          <li>
                            Hacé clic en{" "}
                            <strong className="text-foreground">
                              &ldquo;Instalar&rdquo;
                            </strong>{" "}
                            y listo.
                          </li>
                        </ol>
                      </div>
                    )}
                  </div>
                </div>
                )}

                {/* Windows Desktop App Card */}
                {showTwaCard && (
                <div data-vali-hide-target="true" className="flex flex-col rounded-3xl border-2 border-primary bg-card p-6 sm:p-7 shadow-md">
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="w-12 h-12 rounded-2xl bg-primary/15 border border-primary/30 flex items-center justify-center text-primary">
                      <Monitor className="w-6 h-6" />
                    </div>
                    <Badge className="text-xs font-semibold">
                      App Nativa PC
                    </Badge>
                  </div>

                  <h2 className="font-headline text-2xl font-bold text-foreground">
                    App de Escritorio Windows (.exe)
                  </h2>
                  <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                    Instalador oficial para Windows con ventana propia, sin
                    barra del navegador y video de bienvenida al abrir.
                  </p>

                  <ul className="mt-5 space-y-2.5 text-sm text-foreground/90 flex-1">
                    <li className="flex items-start gap-2.5">
                      <Play className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>
                        Video de bienvenida instantáneo al iniciar la app
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Laptop className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>
                        Acceso directo en tu Escritorio y Menú Inicio
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <RefreshCw className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>
                        Actualizaciones automáticas de la web al instante
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>Sin barras ni distracciones del navegador</span>
                    </li>
                  </ul>

                  <div className="mt-6 space-y-3">
                    <Button
                      asChild
                      size="lg"
                      className="w-full h-12 rounded-2xl font-semibold text-base"
                    >
                      <a href={windowsDesktopUrl} download>
                        <Download className="w-5 h-5 mr-2" />
                        Descargar App Windows (.exe)
                      </a>
                    </Button>

                    <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs sm:text-sm space-y-2">
                      <p className="font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                        Instalación manual en 3 pasos:
                      </p>
                      <ol className="space-y-1 text-amber-900/90 dark:text-amber-100/90 list-decimal list-inside">
                        <li>Descargá y abrí el archivo <strong>.exe</strong>.</li>
                        <li>
                          Si aparece Windows SmartScreen, hacé clic en{" "}
                          <strong>&ldquo;Más información&rdquo;</strong>.
                        </li>
                        <li>
                          Elegí{" "}
                          <strong>&ldquo;Ejecutar de todas formas&rdquo;</strong>{" "}
                          (es oficial de YO TE LLEVO).
                        </li>
                      </ol>
                    </div>
                  </div>
                </div>
                )}
              </div>
            )}

            {/* OTHER DESKTOP (macOS / Linux / Other) */}
            {isDesktop && !isWindows && showPwaCard && (
              <div className="max-w-xl mx-auto">
                <div className="flex flex-col rounded-3xl border-2 border-primary bg-card p-6 sm:p-8 shadow-md">
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="w-12 h-12 rounded-2xl bg-primary/15 border border-primary/30 flex items-center justify-center text-primary">
                      <Laptop className="w-6 h-6" />
                    </div>
                    <Badge className="text-xs font-semibold">
                      Compatible con {deviceInfo.label}
                    </Badge>
                  </div>

                  <h2 className="font-headline text-2xl font-bold text-foreground">
                    App Web para PC (PWA)
                  </h2>
                  <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                    Instalá YO TE LLEVO en tu {deviceInfo.label} con un solo
                    clic desde tu navegador. Se abre en ventana propia y se
                    actualiza sola.
                  </p>

                  <ul className="mt-5 space-y-2.5 text-sm text-foreground/90">
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>Sin archivos extra ni instalación manual</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>Acceso rápido desde tu dock o barra de tareas</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>Actualizaciones automáticas al instante</span>
                    </li>
                  </ul>

                  <div className="mt-6 space-y-3">
                    <Button
                      size="lg"
                      className="w-full h-12 rounded-2xl font-semibold text-base"
                      onClick={handlePwaInstallClick}
                      disabled={isStandalone}
                    >
                      {isStandalone ? (
                        <>
                          <CheckCircle2 className="w-5 h-5 mr-2" />
                          Ya instalada
                        </>
                      ) : (
                        <>
                          <Download className="w-5 h-5 mr-2" />
                          {isInstallable
                            ? "Instalar PWA ahora"
                            : "Cómo instalar PWA"}
                        </>
                      )}
                    </Button>

                    {showPwaGuide && !isStandalone && (
                      <div className="rounded-2xl border border-border bg-muted/50 p-4 text-sm space-y-2">
                        <p className="font-semibold text-foreground">
                          Pasos en Chrome / Edge / Safari:
                        </p>
                        <ol className="space-y-1.5 text-muted-foreground list-decimal list-inside">
                          <li>
                            En Chrome o Edge, tocá el ícono de instalar en la
                            barra de direcciones.
                          </li>
                          <li>
                            En Safari (Mac), andá a{" "}
                            <strong className="text-foreground">
                              Archivo → Agregar al Dock
                            </strong>
                            .
                          </li>
                        </ol>
                      </div>
                    )}

                    <p className="text-xs text-muted-foreground leading-relaxed flex items-start gap-2 pt-1">
                      <Info className="w-4 h-4 shrink-0 mt-0.5 text-primary" />
                      <span>
                        El instalador de escritorio <strong>.exe</strong> es
                        exclusivo para Windows. En {deviceInfo.label}, la PWA es
                        la opción recomendada.
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Comparison Section: PWA vs TWA */}
      <section className="border-y border-border/70 bg-muted/30">
        <div className="container max-w-5xl px-4 md:px-6 py-12 md:py-16 space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2.5">
            <Badge variant="outline" className="text-xs font-semibold">
              Explicación fácil
            </Badge>
            <h2 className="font-headline text-2xl sm:text-3xl font-bold text-foreground">
              ¿Cuál es la diferencia entre PWA y TWA?
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground">
              Las dos te dan acceso directo a tus viajes y a Vali, pero tienen
              pequeñas diferencias en cómo se instalan y las funciones extra que
              incluyen.
            </p>
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="p-4 pl-6 font-semibold text-foreground w-1/3">
                    Característica
                  </th>
                  <th className="p-4 font-semibold text-foreground w-1/3">
                    <span className="inline-flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-sky-500" />
                      PWA (App Web Rápida)
                    </span>
                  </th>
                  <th className="p-4 pr-6 font-semibold text-primary w-1/3 bg-primary/5">
                    <span className="inline-flex items-center gap-1.5">
                      <Smartphone className="w-4 h-4 text-primary" />
                      TWA / App Nativa (.apk / .exe)
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row, idx) => (
                  <tr
                    key={row.label}
                    className={cn(
                      "border-b border-border/60 last:border-b-0",
                      idx % 2 === 1 && "bg-muted/20"
                    )}
                  >
                    <td className="p-4 pl-6 font-medium text-foreground">
                      {row.label}
                    </td>
                    <td className="p-4 text-muted-foreground">{row.pwa}</td>
                    <td
                      className={cn(
                        "p-4 pr-6 bg-primary/5",
                        row.highlightTwa
                          ? "font-semibold text-foreground"
                          : "text-foreground/90"
                      )}
                    >
                      {row.twa}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {COMPARISON_ROWS.map((row) => (
              <div
                key={row.label}
                className="rounded-2xl border border-border bg-card p-4 space-y-2.5 shadow-sm"
              >
                <p className="text-sm font-semibold text-foreground">
                  {row.label}
                </p>
                <div className="grid grid-cols-1 gap-2 text-xs">
                  <div className="rounded-xl bg-muted/50 px-3 py-2">
                    <span className="font-semibold text-sky-700 dark:text-sky-300 block mb-0.5">
                      PWA
                    </span>
                    <span className="text-muted-foreground">{row.pwa}</span>
                  </div>
                  <div className="rounded-xl bg-primary/10 border border-primary/20 px-3 py-2">
                    <span className="font-semibold text-primary block mb-0.5">
                      TWA / App Nativa
                    </span>
                    <span className="text-foreground">{row.twa}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Widgets Showcase */}
      <section className="container max-w-5xl px-4 md:px-6 py-12 md:py-16 space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <Badge variant="secondary" className="text-xs font-semibold gap-1.5">
            <LayoutGrid className="w-3.5 h-3.5 text-primary" />
            Exclusivo de la TWA Android
          </Badge>
          <h2 className="font-headline text-2xl sm:text-3xl font-bold text-foreground">
            3 Widgets nativos para tu pantalla de inicio
          </h2>
          <p className="text-sm sm:text-base text-muted-foreground">
            Con la app Android (.apk) podés agregar estos widgets directo en tu
            celular para tener todo a la vista sin ni siquiera abrir la app.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          {WIDGET_PREVIEWS.map(({ icon: Icon, title, description, accent }) => (
            <div
              key={title}
              className="rounded-3xl border border-border bg-card p-6 space-y-3 shadow-sm"
            >
              <div
                className={cn(
                  "w-11 h-11 rounded-2xl border flex items-center justify-center",
                  accent
                )}
              >
                <Icon className="w-5 h-5" />
              </div>
              <h3 className="font-headline text-lg font-bold text-foreground">
                {title}
              </h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="border-t border-border/70 bg-muted/20">
        <div className="container max-w-3xl px-4 md:px-6 py-12 md:py-14 space-y-6">
          <div className="text-center space-y-1.5">
            <h2 className="font-headline text-2xl sm:text-3xl font-bold text-foreground">
              Preguntas frecuentes
            </h2>
            <p className="text-sm text-muted-foreground">
              Todo lo que necesitás saber antes de instalarla.
            </p>
          </div>

          <div className="space-y-3">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div
                  key={item.q}
                  className="rounded-2xl border border-border bg-card overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left text-sm sm:text-base font-semibold text-foreground hover:bg-muted/40 transition-colors"
                  >
                    <span>{item.q}</span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 shrink-0 text-primary" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0 text-muted-foreground" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-sm text-muted-foreground leading-relaxed border-t border-border/50 pt-3">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="pt-2 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <HardDrive className="w-4 h-4 text-primary" />
            <span>
              ¿Necesitás ayuda para instalarla? Escribile a Vali o visitá
              Contacto.
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

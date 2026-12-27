"use client";

import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  Compass,
  Sparkles,
  Image as ImageIcon,
  Luggage,
  Gift,
  Phone,
  X,
  Clock,
  CloudSun,
  Sun,
  CloudRain,
  CloudSnow,
  Wind,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Download,
  ExternalLink,
  Share,
  Pin,
  Check,
  Shuffle,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { useFeatureVisibility } from "@/hooks/use-feature-visibility";
import { usePWAInstall } from "@/hooks/use-pwa-install";
import { ValiMascotSvg } from "@/components/client/vali-mascot-svg";
import {
  getPublicCatalog,
  isPublicCatalogConfigured,
} from "@/lib/public-catalog-client";
import { getAllFromCollection_client } from "@/lib/firestore-services";
import type { GeneralSettings, Tour } from "@/lib/types";
import { cn, getDisplayUrl } from "@/lib/utils";
import {
  calculateQuickInstallmentQuote,
  formatCountdownParts,
} from "@/lib/vali-physics-utils";
import {
  HOME_WIDGETS_UPDATED_EVENT,
  OPEN_MOBILE_WIDGETS_EVENT,
  VALID_HOME_WIDGET_IDS,
  loadPinnedHomeWidgets,
  togglePinnedHomeWidget,
  type HomeWidgetId,
} from "@/lib/home-widgets-store";
import { playValiSound } from "@/lib/vali-sound-fx";
import { unlockValiPassportStamp } from "@/lib/vali-passport-utils";

interface WeatherData {
  city: string;
  temp: number;
  max: number;
  min: number;
  wind: number;
  code: number;
  label: string;
  tip: string;
}

const HIDDEN_PREFIXES = [
  "/admin",
  "/employee",
  "/dev",
  "/login",
  "/register",
  "/coordinator",
  "/raffles/live",
];

const FALLBACK_WEATHER_DESTINATIONS = [
  "Bariloche",
  "Cataratas del Iguazú",
  "Mendoza",
  "Carlos Paz",
  "Mar del Plata",
];

const VALI_SPARK_QUOTES = [
  "Llevá siempre un buzo liviano en tu mochila de mano para las horas nocturnas en ruta.",
  "Reservando con el 30% de seña ya asegurás tu lugar y elegís tus asientos favoritos.",
  "Descargá tu Pase QR desde Mis Viajes antes de salir para embarcar en 5 segundos.",
  "¿Viajás solo o con amigos? En nuestros viajes grupales siempre volvés con nueva comunidad.",
];

function describeWmoWeather(code: number, temp: number): {
  label: string;
  tip: string;
  kind: "sun" | "cloud" | "rain" | "snow";
} {
  if (code >= 71 && code <= 77) {
    return {
      label: "Nieve en destino",
      tip: "Vali recomienda campera térmica, gorro y calzado impermeable.",
      kind: "snow",
    };
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 99)) {
    return {
      label: "Probables lluvias",
      tip: "Llevá piloto liviano o paraguas compacto en tu mochila de mano.",
      kind: "rain",
    };
  }
  if (code <= 1) {
    return {
      label: temp >= 25 ? "Soleado y cálido" : "Despejado",
      tip:
        temp >= 25
          ? "No te olvides protector solar, gorra y botella de agua."
          : "Día ideal para caminar y sacar fotos: llevá lentes de sol y abrigo liviano.",
      kind: "sun",
    };
  }
  return {
    label: "Parcialmente nublado",
    tip:
      temp <= 14
        ? "Vestite en capas: buzo o campera liviana para la tarde."
        : "Clima súper agradable para paseos y excursiones.",
    kind: "cloud",
  };
}

function formatArs(amount: number): string {
  try {
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `$${Math.round(amount).toLocaleString("es-AR")}`;
  }
}

function parseTourDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  if (typeof raw === "string" || typeof raw === "number") {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof raw === "object" && raw !== null) {
    const obj = raw as { seconds?: number; toDate?: () => Date };
    if (typeof obj.toDate === "function") return obj.toDate();
    if (typeof obj.seconds === "number") return new Date(obj.seconds * 1000);
  }
  return null;
}

export function MobileAppShell() {
  const pathname = usePathname() || "/";
  const { user } = useAuth();
  const { visibility, ready: visReady } = useFeatureVisibility();
  const { isInstallable, isStandalone, isIOS, promptInstall } = usePWAInstall();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<HomeWidgetId>("countdown");
  const [pinnedWidgets, setPinnedWidgets] = useState<HomeWidgetId[]>([]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [whatsappNumber, setWhatsappNumber] = useState<string>("");

  // Countdown widget state
  const [departureIdx, setDepartureIdx] = useState(0);
  const [nowTick, setNowTick] = useState(() => new Date());
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // Weather widget state
  const [selectedCity, setSelectedCity] = useState<string>("Bariloche");
  const [weatherCache, setWeatherCache] = useState<Record<string, WeatherData>>({});
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  // Quote widget state
  const [quoteTourId, setQuoteTourId] = useState<string>("");
  const [passengers, setPassengers] = useState<number>(2);
  const [installments, setInstallments] = useState<number>(3);
  const [showIosHint, setShowIosHint] = useState(false);

  // Vali daily spark state
  const [sparkIdx, setSparkIdx] = useState(0);

  const longPressTimerRef = useRef<number | null>(null);

  const isHiddenRoute = HIDDEN_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix)
  );

  // Hydrate pinned home widgets + listen for custom open-widgets events & PWA shortcut query (?widget=...)
  useEffect(() => {
    setPinnedWidgets(loadPinnedHomeWidgets());

    const syncPinned = () => setPinnedWidgets(loadPinnedHomeWidgets());
    const handleOpenEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ tab?: HomeWidgetId }>).detail;
      if (detail?.tab && VALID_HOME_WIDGET_IDS.has(detail.tab)) {
        setActiveTab(detail.tab);
      }
      setDrawerOpen(true);
    };

    window.addEventListener(HOME_WIDGETS_UPDATED_EVENT, syncPinned);
    window.addEventListener(OPEN_MOBILE_WIDGETS_EVENT, handleOpenEvent);

    // Handle Android/OS PWA long-press shortcut deep link: /?widget=countdown|weather|quote|vali-spark
    try {
      const params = new URLSearchParams(window.location.search);
      const requestedWidget = params.get("widget") as HomeWidgetId | null;
      if (requestedWidget && VALID_HOME_WIDGET_IDS.has(requestedWidget)) {
        setActiveTab(requestedWidget);
        setDrawerOpen(true);
      }
    } catch {
      // ignore URL parsing error
    }

    return () => {
      window.removeEventListener(HOME_WIDGETS_UPDATED_EVENT, syncPinned);
      window.removeEventListener(OPEN_MOBILE_WIDGETS_EVENT, handleOpenEvent);
    };
  }, []);

  // Tick live countdown every 30 seconds while drawer is open
  useEffect(() => {
    if (!drawerOpen) return;
    setNowTick(new Date());
    const id = window.setInterval(() => setNowTick(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, [drawerOpen]);

  // Close drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Load public catalog lazily when drawer opens (0 Firestore reads when R2 catalog is configured)
  useEffect(() => {
    if (!drawerOpen || catalogLoaded) return;
    let active = true;

    const loadData = async () => {
      try {
        const cachedGen = localStorage.getItem("ytl_general_settings");
        if (cachedGen) {
          const parsed = JSON.parse(cachedGen) as GeneralSettings;
          const wa = parsed.mainWhatsappNumber || parsed.contact?.phone || "";
          if (wa && active) setWhatsappNumber(wa);
        }
      } catch {
        // ignore localStorage errors
      }

      let fetchedTours: Tour[] = [];
      if (isPublicCatalogConfigured()) {
        const catalog = await getPublicCatalog();
        if (catalog) {
          fetchedTours = (catalog.tours || []) as unknown as Tour[];
          const wa =
            catalog.settings?.general?.mainWhatsappNumber ||
            catalog.settings?.general?.contact?.phone ||
            "";
          if (wa && active) setWhatsappNumber(wa);
        } else {
          fetchedTours = await getAllFromCollection_client<Tour>("tours");
        }
      } else {
        fetchedTours = await getAllFromCollection_client<Tour>("tours");
      }

      if (!active) return;

      const publicTours = fetchedTours.filter(
        (t) => Boolean(t && t.isPublic === true && !(t as Tour & { isArchived?: boolean }).isArchived)
      );
      setTours(publicTours);
      setCatalogLoaded(true);
    };

    loadData();
    return () => {
      active = false;
    };
  }, [drawerOpen, catalogLoaded]);

  const upcomingTours = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return tours
      .filter((t) => Boolean(t && t.isPublic === true))
      .map((tour) => ({ tour, date: parseTourDate(tour.date) }))
      .filter(
        (item): item is { tour: Tour; date: Date } =>
          item.date !== null && item.date.getTime() >= today.getTime()
      )
      .sort((a, b) => a.date.getTime() - b.date.getTime())
      .slice(0, 6);
  }, [tours]);

  useEffect(() => {
    if (!quoteTourId && upcomingTours.length > 0) {
      setQuoteTourId(upcomingTours[0].tour.id);
    }
  }, [upcomingTours, quoteTourId]);

  const weatherCities = useMemo(() => {
    const seen = new Set<string>(["bariloche"]);
    const list: string[] = ["Bariloche"];
    for (const item of upcomingTours) {
      const rawName = (item.tour.destination || "").trim();
      if (!rawName) continue;
      const clean = rawName
        .replace(/^(viaje a|escapada a|tour a|salida a)\s+/i, "")
        .split(/[-(,|/]/)[0]
        .trim();
      const key = clean.toLowerCase();
      if (clean.length >= 3 && !seen.has(key)) {
        seen.add(key);
        list.push(clean);
      }
      if (list.length >= 6) break;
    }
    for (const fb of FALLBACK_WEATHER_DESTINATIONS) {
      if (list.length >= 6) break;
      if (!seen.has(fb.toLowerCase())) {
        seen.add(fb.toLowerCase());
        list.push(fb);
      }
    }
    return list;
  }, [upcomingTours]);

  const fetchWeatherForCity = useCallback(
    async (city: string) => {
      if (!city || weatherCache[city]) return;
      setWeatherLoading(true);
      setWeatherError(null);
      try {
        const geoRes = await fetch(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
            city
          )}&count=1&language=es&format=json`
        );
        const geoJson = await geoRes.json();
        const hit = geoJson?.results?.[0];
        if (!hit) {
          throw new Error("Destino no encontrado en clima en vivo");
        }
        const forecastRes = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`
        );
        const fcJson = await forecastRes.json();
        const temp = Math.round(fcJson?.current?.temperature_2m ?? 20);
        const code = Number(fcJson?.current?.weather_code ?? 0);
        const wind = Math.round(fcJson?.current?.wind_speed_10m ?? 10);
        const max = Math.round(fcJson?.daily?.temperature_2m_max?.[0] ?? temp + 3);
        const min = Math.round(fcJson?.daily?.temperature_2m_min?.[0] ?? temp - 4);
        const desc = describeWmoWeather(code, temp);

        setWeatherCache((prev) => ({
          ...prev,
          [city]: {
            city: hit.name || city,
            temp,
            max,
            min,
            wind,
            code,
            label: desc.label,
            tip: desc.tip,
          },
        }));
      } catch {
        setWeatherError(
          "No encontramos estación climática exacta para ese nombre. Probá Bariloche, Mendoza o Cataratas."
        );
      } finally {
        setWeatherLoading(false);
      }
    },
    [weatherCache]
  );

  useEffect(() => {
    if (drawerOpen && activeTab === "weather" && selectedCity) {
      fetchWeatherForCity(selectedCity);
    }
  }, [drawerOpen, activeTab, selectedCity, fetchWeatherForCity]);

  const handleTogglePin = (widgetId: HomeWidgetId) => {
    const next = togglePinnedHomeWidget(widgetId);
    setPinnedWidgets(next);
    if (next.includes(widgetId)) {
      unlockValiPassportStamp("widget-collector");
    }
    playValiSound("snap");
  };

  if (isHiddenRoute) return null;

  const activeDeparture =
    upcomingTours[departureIdx % Math.max(1, upcomingTours.length)] || null;
  const countdown = activeDeparture
    ? formatCountdownParts(activeDeparture.date, nowTick)
    : null;

  const selectedQuoteTour =
    upcomingTours.find((t) => t.tour.id === quoteTourId)?.tour ||
    upcomingTours[0]?.tour ||
    null;

  const quoteResult = calculateQuickInstallmentQuote({
    price: Number(selectedQuoteTour?.price ?? 120000),
    passengers,
    depositPercent: 30,
    installments,
  });

  const cleanWa = whatsappNumber.replace(/\D/g, "");
  const quoteWaHref = cleanWa
    ? `https://wa.me/${cleanWa}?text=${encodeURIComponent(
        `Hola! Cotice desde los Widgets de Yo Te Llevo: ${
          selectedQuoteTour?.destination || "un viaje"
        } para ${passengers} pasajero(s) en ${installments} cuota(s) (Seña aprox. ${formatArs(
          quoteResult.depositAmount
        )}). ¿Me pasan disponibilidad?`
      )}`
    : "/contact";

  const fifthNav = user
    ? { href: "/profile/my-trips", label: "Mi Viaje", icon: Luggage }
    : visReady && visibility.rafflesClients
      ? { href: "/raffles", label: "Sorteos", icon: Gift }
      : { href: "/contact", label: "Contacto", icon: Phone };

  const currentWeather = selectedCity ? weatherCache[selectedCity] : null;
  const weatherDesc = currentWeather
    ? describeWmoWeather(currentWeather.code, currentWeather.temp)
    : null;

  const isCurrentTabPinned = pinnedWidgets.includes(activeTab);

  return (
    <>
      {/* Unique Mobile Travel Widgets Bottom Sheet */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Widgets de viaje Yo Te Llevo"
          className="fixed inset-0 z-[65] md:hidden flex flex-col justify-end bg-black/50 backdrop-blur-[2px]"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="w-full max-h-[85dvh] rounded-t-3xl bg-background border-t border-border shadow-2xl flex flex-col overflow-hidden pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drag Handle + Header */}
            <div className="pt-2.5 pb-3 px-4 border-b border-border/70 flex flex-col gap-2.5">
              <div className="w-10 h-1 rounded-full bg-muted-foreground/30 mx-auto" />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <ValiMascotSvg size={36} mood="excited" />
                  <div className="min-w-0">
                    <h2 className="font-headline text-base text-foreground leading-tight">
                      Widgets de Inicio
                    </h2>
                    <p className="text-xs text-muted-foreground truncate">
                      Fijá widgets únicos en tu pantalla de inicio
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Cerrar widgets"
                  className="w-11 h-11 rounded-full flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 4 Interactive Widget Tabs */}
              <div className="grid grid-cols-4 gap-1 bg-muted/60 p-1 rounded-2xl">
                {(
                  [
                    { id: "countdown", label: "Salidas", icon: Clock },
                    { id: "weather", label: "Clima", icon: CloudSun },
                    { id: "quote", label: "Cuotas", icon: Calculator },
                    { id: "vali-spark", label: "Vali", icon: Sparkles },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const pinnedHere = pinnedWidgets.includes(tab.id);
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={cn(
                        "min-h-[42px] rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 transition-all relative",
                        activeTab === tab.id
                          ? "bg-background text-primary shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{tab.label}</span>
                      {pinnedHere && (
                        <Pin className="w-2.5 h-2.5 text-primary shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Widget Body */}
            <div className="overflow-y-auto px-4 py-4 space-y-3.5">
              {/* Pin-to-Home Toggle Banner */}
              <div className="rounded-2xl bg-primary/8 border border-primary/15 px-3.5 py-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">
                      {isCurrentTabPinned
                        ? "Este widget ya está fijado en tu Inicio"
                        : "¿Querés dejar este widget fijo en el Inicio?"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {pinnedWidgets.length > 0
                        ? `${pinnedWidgets.length} widget(s) activo(s) arriba en tu pantalla de Inicio`
                        : "Mantené presionado cualquier widget en el inicio para editarlo"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTogglePin(activeTab)}
                    className={cn(
                      "min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors",
                      isCurrentTabPinned
                        ? "bg-background border border-primary/30 text-primary"
                        : "bg-primary text-primary-foreground shadow-sm"
                    )}
                  >
                    {isCurrentTabPinned ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Fijado</span>
                      </>
                    ) : (
                      <>
                        <Pin className="w-3.5 h-3.5" />
                        <span>Fijar en Inicio</span>
                      </>
                    )}
                  </button>
                </div>
                {pinnedWidgets.length > 0 && (
                  <div className="pt-1 border-t border-primary/10 flex justify-end">
                    {pathname === "/" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerOpen(false);
                          window.setTimeout(() => {
                            const target = document.getElementById("mis-widgets-inicio");
                            if (target) {
                              target.scrollIntoView({ behavior: "smooth", block: "start" });
                            } else {
                              window.scrollTo({ top: 0, behavior: "smooth" });
                            }
                          }, 120);
                        }}
                        className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1"
                      >
                        <span>Ver mis widgets en Inicio →</span>
                      </button>
                    ) : (
                      <Link
                        href="/#mis-widgets-inicio"
                        onClick={() => setDrawerOpen(false)}
                        className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1"
                      >
                        <span>Ver mis widgets en Inicio →</span>
                      </Link>
                    )}
                  </div>
                )}
              </div>

              {/* TAB 1: COUNTDOWN */}
              {activeTab === "countdown" && (
                <div className="space-y-3.5">
                  {!catalogLoaded ? (
                    <div className="rounded-2xl bg-muted/40 p-5 text-center text-sm text-muted-foreground">
                      Cargando próximas salidas...
                    </div>
                  ) : activeDeparture ? (
                    <div className="rounded-2xl border border-border/80 bg-card overflow-hidden shadow-sm">
                      <div className="relative h-32 w-full bg-gradient-to-br from-primary/80 via-rose-500 to-amber-500 overflow-hidden">
                        {activeDeparture.tour.backgroundImage &&
                          !brokenImages[activeDeparture.tour.id] && (
                            <img
                              src={getDisplayUrl(
                                activeDeparture.tour.backgroundImage
                              )}
                              alt={activeDeparture.tour.destination}
                              onError={() =>
                                setBrokenImages((prev) => ({
                                  ...prev,
                                  [activeDeparture.tour.id]: true,
                                }))
                              }
                              className="w-full h-full object-cover"
                            />
                          )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
                        <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between gap-2 text-white">
                          <div className="min-w-0">
                            <p className="text-[11px] uppercase tracking-wider text-white/80 font-medium">
                              Próxima salida
                            </p>
                            <h3 className="font-headline text-lg leading-tight truncate">
                              {activeDeparture.tour.destination}
                            </h3>
                          </div>
                          {upcomingTours.length > 1 && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                aria-label="Salida anterior"
                                onClick={() =>
                                  setDepartureIdx((i) =>
                                    i === 0 ? upcomingTours.length - 1 : i - 1
                                  )
                                }
                                className="w-9 h-9 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center text-white"
                              >
                                <ChevronLeft className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                aria-label="Siguiente salida"
                                onClick={() =>
                                  setDepartureIdx(
                                    (i) => (i + 1) % upcomingTours.length
                                  )
                                }
                                className="w-9 h-9 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center text-white"
                              >
                                <ChevronRight className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="p-4 space-y-3.5">
                        {countdown && (
                          <div className="grid grid-cols-3 gap-2 text-center">
                            <div className="rounded-xl bg-muted/60 py-2.5 px-2">
                              <div className="font-headline text-2xl text-primary tabular-nums">
                                {countdown.days}
                              </div>
                              <div className="text-[11px] text-muted-foreground font-medium">
                                Días
                              </div>
                            </div>
                            <div className="rounded-xl bg-muted/60 py-2.5 px-2">
                              <div className="font-headline text-2xl text-foreground tabular-nums">
                                {countdown.hours}
                              </div>
                              <div className="text-[11px] text-muted-foreground font-medium">
                                Horas
                              </div>
                            </div>
                            <div className="rounded-xl bg-muted/60 py-2.5 px-2">
                              <div className="font-headline text-2xl text-foreground tabular-nums">
                                {countdown.minutes}
                              </div>
                              <div className="text-[11px] text-muted-foreground font-medium">
                                Minutos
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span>
                            Salida:{" "}
                            <strong className="text-foreground">
                              {activeDeparture.date.toLocaleDateString("es-AR", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}
                            </strong>
                          </span>
                          {Number(activeDeparture.tour.price) > 0 && (
                            <span className="font-semibold text-foreground tabular-nums">
                              Desde {formatArs(Number(activeDeparture.tour.price))}
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <Link
                            href={`/booking/${activeDeparture.tour.id}`}
                            onClick={() => setDrawerOpen(false)}
                            className="min-h-[44px] rounded-xl bg-primary text-primary-foreground text-sm font-semibold flex items-center justify-center gap-1.5"
                          >
                            Reservar
                          </Link>
                          <Link
                            href="/tours"
                            onClick={() => setDrawerOpen(false)}
                            className="min-h-[44px] rounded-xl border border-border bg-background text-foreground text-sm font-semibold flex items-center justify-center"
                          >
                            Ver catálogo
                          </Link>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-border p-5 text-center space-y-3">
                      <p className="text-sm text-muted-foreground">
                        Todavía no hay fechas publicadas. Explorá todos nuestros destinos disponibles.
                      </p>
                      <Link
                        href="/tours"
                        onClick={() => setDrawerOpen(false)}
                        className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold"
                      >
                        Explorar viajes
                      </Link>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: LIVE WEATHER */}
              {activeTab === "weather" && (
                <div className="space-y-3.5">
                  <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
                    {weatherCities.map((city) => (
                      <button
                        key={city}
                        type="button"
                        onClick={() => setSelectedCity(city)}
                        className={cn(
                          "min-h-[40px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors shrink-0",
                          selectedCity === city
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-card text-foreground border-border hover:border-primary/40"
                        )}
                      >
                        {city}
                      </button>
                    ))}
                  </div>

                  {weatherLoading && !currentWeather ? (
                    <div className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
                      Consultando clima en vivo de {selectedCity}...
                    </div>
                  ) : weatherError && !currentWeather ? (
                    <div className="rounded-2xl border border-border bg-card p-5 text-center text-sm text-muted-foreground">
                      {weatherError}
                    </div>
                  ) : currentWeather && weatherDesc ? (
                    <div className="rounded-2xl border border-border bg-card p-4 space-y-3.5">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-xs text-muted-foreground">
                            Clima actual en destino
                          </p>
                          <h3 className="font-headline text-xl text-foreground">
                            {currentWeather.city}
                          </h3>
                          <p className="text-sm text-muted-foreground">
                            {currentWeather.label}
                          </p>
                        </div>
                        <div className="flex items-center gap-2.5">
                          {weatherDesc.kind === "sun" && (
                            <Sun className="w-9 h-9 text-amber-500" />
                          )}
                          {weatherDesc.kind === "cloud" && (
                            <CloudSun className="w-9 h-9 text-sky-500" />
                          )}
                          {weatherDesc.kind === "rain" && (
                            <CloudRain className="w-9 h-9 text-blue-500" />
                          )}
                          {weatherDesc.kind === "snow" && (
                            <CloudSnow className="w-9 h-9 text-cyan-400" />
                          )}
                          <span className="font-headline text-4xl text-foreground tabular-nums">
                            {currentWeather.temp}°
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-xl bg-muted/50 py-2 px-2">
                          <div className="text-[11px] text-muted-foreground">
                            Mínima
                          </div>
                          <div className="text-sm font-bold text-foreground tabular-nums">
                            {currentWeather.min}°C
                          </div>
                        </div>
                        <div className="rounded-xl bg-muted/50 py-2 px-2">
                          <div className="text-[11px] text-muted-foreground">
                            Máxima
                          </div>
                          <div className="text-sm font-bold text-foreground tabular-nums">
                            {currentWeather.max}°C
                          </div>
                        </div>
                        <div className="rounded-xl bg-muted/50 py-2 px-2">
                          <div className="text-[11px] text-muted-foreground flex items-center justify-center gap-1">
                            <Wind className="w-3 h-3" /> Viento
                          </div>
                          <div className="text-sm font-bold text-foreground tabular-nums">
                            {currentWeather.wind} km/h
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl bg-primary/8 border border-primary/15 p-3 text-xs text-foreground leading-relaxed">
                        <strong className="text-primary">Tip de Vali:</strong>{" "}
                        {currentWeather.tip}
                      </div>
                    </div>
                  ) : null}
                </div>
              )}

              {/* TAB 3: VALI EXPRESS QUOTE & INSTALLMENTS */}
              {activeTab === "quote" && (
                <div className="space-y-3.5">
                  <div className="rounded-2xl border border-border bg-card p-4 space-y-3.5">
                    {upcomingTours.length > 0 && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="mobile-widget-tour"
                          className="text-xs font-semibold text-muted-foreground"
                        >
                          Elegí un destino
                        </label>
                        <select
                          id="mobile-widget-tour"
                          value={selectedQuoteTour?.id || ""}
                          onChange={(e) => setQuoteTourId(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                        >
                          {upcomingTours.map(({ tour }) => (
                            <option key={tour.id} value={tour.id}>
                              {tour.destination} —{" "}
                              {formatArs(Number(tour.price || 0))}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-muted-foreground">
                          Pasajeros
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Calculá para tu grupo
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label="Restar pasajero"
                          onClick={() => setPassengers((p) => Math.max(1, p - 1))}
                          className="w-11 h-11 rounded-xl border border-border flex items-center justify-center text-foreground"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="w-8 text-center font-headline text-lg tabular-nums">
                          {passengers}
                        </span>
                        <button
                          type="button"
                          aria-label="Sumar pasajero"
                          onClick={() => setPassengers((p) => Math.min(8, p + 1))}
                          className="w-11 h-11 rounded-xl border border-border flex items-center justify-center text-foreground"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-muted-foreground">
                        Plan de cuotas (seña 30% + saldo)
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {[1, 3, 6].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setInstallments(n)}
                            className={cn(
                              "min-h-[44px] rounded-xl border text-xs font-semibold transition-colors",
                              installments === n
                                ? "bg-primary text-primary-foreground border-primary"
                                : "bg-background text-foreground border-border"
                            )}
                          >
                            {n === 1 ? "Contado" : `${n} cuotas`}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl bg-muted/50 p-3.5 space-y-2 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">
                          Total ({passengers} pax)
                        </span>
                        <strong className="text-foreground tabular-nums">
                          {formatArs(quoteResult.subtotal)}
                        </strong>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">
                          Seña para reservar (30%)
                        </span>
                        <strong className="text-primary tabular-nums">
                          {formatArs(quoteResult.depositAmount)}
                        </strong>
                      </div>
                      {installments > 1 && (
                        <div className="flex items-center justify-between pt-1.5 border-t border-border/70">
                          <span className="text-muted-foreground">
                            {installments} cuotas de
                          </span>
                          <strong className="text-foreground tabular-nums">
                            {formatArs(quoteResult.installmentAmount)}
                          </strong>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {selectedQuoteTour ? (
                        <Link
                          href={`/booking/${selectedQuoteTour.id}`}
                          onClick={() => setDrawerOpen(false)}
                          className="min-h-[44px] rounded-xl bg-primary text-primary-foreground text-sm font-semibold flex items-center justify-center"
                        >
                          Reservar
                        </Link>
                      ) : (
                        <Link
                          href="/tours"
                          onClick={() => setDrawerOpen(false)}
                          className="min-h-[44px] rounded-xl bg-primary text-primary-foreground text-sm font-semibold flex items-center justify-center"
                        >
                          Ver viajes
                        </Link>
                      )}
                      <a
                        href={quoteWaHref}
                        target={cleanWa ? "_blank" : undefined}
                        rel={cleanWa ? "noopener noreferrer" : undefined}
                        className="min-h-[44px] rounded-xl border border-border bg-background text-foreground text-sm font-semibold flex items-center justify-center gap-1.5"
                      >
                        <span>WhatsApp</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: VALI DIARIO SPARK */}
              {activeTab === "vali-spark" && (
                <div className="rounded-2xl border border-border bg-card p-5 space-y-4 text-center">
                  <div className="flex justify-center">
                    <ValiMascotSvg size={84} mood="excited" hop />
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                      Consejo viajero de Vali
                    </p>
                    <p className="text-sm text-foreground leading-relaxed">
                      {VALI_SPARK_QUOTES[sparkIdx]}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setSparkIdx((i) => (i + 1) % VALI_SPARK_QUOTES.length)
                    }
                    className="min-h-[44px] px-4 rounded-xl border border-border bg-background text-foreground text-xs font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <Shuffle className="w-4 h-4 text-primary" />
                    <span>Otro tip de Vali</span>
                  </button>
                </div>
              )}

              {/* In-App PWA Install Card */}
              {!isStandalone && (isInstallable || isIOS) && (
                <div className="rounded-2xl border border-primary/20 bg-primary/5 p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-foreground">
                      Instalá la App Yo Te Llevo
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {showIosHint
                        ? "Tocá Compartir y luego Agregar a pantalla de inicio."
                        : "Mantené presionado el ícono en Android para abrir tus accesos rápidos."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (isInstallable) {
                        await promptInstall();
                      } else if (isIOS) {
                        setShowIosHint((v) => !v);
                      }
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold flex items-center gap-1.5 shrink-0"
                  >
                    {isIOS && !isInstallable ? (
                      <Share className="w-4 h-4" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    <span>Instalar</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Compact Native-Style Mobile Bottom App Bar (height: 60px + safe-area, strictly within <=15% sticky cap) */}
      <nav
        aria-label="Navegación rápida móvil"
        className="fixed bottom-0 inset-x-0 z-40 md:hidden bg-background/95 backdrop-blur-xl border-t border-border/80 pb-safe shadow-[0_-4px_20px_rgba(0,0,0,0.06)]"
      >
        <div className="grid grid-cols-5 items-center h-[60px] px-1">
          <Link
            href="/"
            prefetch={false}
            className={cn(
              "min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition-colors",
              pathname === "/"
                ? "text-primary font-semibold"
                : "text-muted-foreground"
            )}
          >
            <Home className="w-5 h-5" />
            <span>Inicio</span>
          </Link>

          <Link
            href="/tours"
            prefetch={false}
            className={cn(
              "min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition-colors",
              pathname.startsWith("/tours")
                ? "text-primary font-semibold"
                : "text-muted-foreground"
            )}
          >
            <Compass className="w-5 h-5" />
            <span>Viajes</span>
          </Link>

          <button
            type="button"
            onClick={() => setDrawerOpen((o) => !o)}
            onPointerDown={() => {
              if (longPressTimerRef.current) {
                window.clearTimeout(longPressTimerRef.current);
              }
              longPressTimerRef.current = window.setTimeout(() => {
                setDrawerOpen(true);
                playValiSound("open");
              }, 420);
            }}
            onPointerUp={() => {
              if (longPressTimerRef.current) {
                window.clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = null;
              }
            }}
            onPointerLeave={() => {
              if (longPressTimerRef.current) {
                window.clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = null;
              }
            }}
            aria-expanded={drawerOpen}
            aria-label="Abrir widgets de viaje"
            className={cn(
              "min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors text-primary"
            )}
          >
            <span
              className={cn(
                "w-8 h-7 rounded-xl flex items-center justify-center transition-colors relative",
                drawerOpen
                  ? "bg-primary text-primary-foreground"
                  : "bg-primary/12 text-primary"
              )}
            >
              <Sparkles className="w-4 h-4" />
            </span>
            <span>Widgets</span>
          </button>

          <Link
            href="/flyers"
            prefetch={false}
            className={cn(
              "min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition-colors",
              pathname.startsWith("/flyers")
                ? "text-primary font-semibold"
                : "text-muted-foreground"
            )}
          >
            <ImageIcon className="w-5 h-5" />
            <span>Flyers</span>
          </Link>

          <Link
            href={fifthNav.href}
            prefetch={false}
            className={cn(
              "min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition-colors",
              pathname.startsWith(fifthNav.href)
                ? "text-primary font-semibold"
                : "text-muted-foreground"
            )}
          >
            <fifthNav.icon className="w-5 h-5" />
            <span>{fifthNav.label}</span>
          </Link>
        </div>
      </nav>
    </>
  );
}

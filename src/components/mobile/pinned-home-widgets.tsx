"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Clock,
  CloudSun,
  Calculator,
  Sparkles,
  Plus,
  X,
  ArrowUp,
  ArrowDown,
  Shuffle,
  Minus,
  Sun,
  CloudRain,
  CloudSnow,
  Check,
  Pin,
} from "lucide-react";
import type { GeneralSettings, Tour } from "@/lib/types";
import {
  HOME_WIDGETS_UPDATED_EVENT,
  loadPinnedHomeWidgets,
  openMobileWidgetsPicker,
  reorderPinnedWidgetList,
  savePinnedHomeWidgets,
  togglePinnedHomeWidget,
  type HomeWidgetId,
} from "@/lib/home-widgets-store";
import {
  calculateQuickInstallmentQuote,
  formatCountdownParts,
} from "@/lib/vali-physics-utils";
import { ValiMascotSvg } from "@/components/client/vali-mascot-svg";
import { cn } from "@/lib/utils";

const VALI_DAILY_TIPS = [
  "Llevá siempre una campera liviana en el bolso de mano del micro: a la madrugada el aire acondicionado refresca.",
  "Guardá una copia de tu DNI en el celu y descargá tu Pase QR desde Mis Viajes antes de salir.",
  "Armá tu valija por conjuntos y enrollá la ropa: ahorrás un 30% de espacio para traer recuerdos.",
  "Si viajás a la montaña o cataratas, un par de medias secas extra en la mochila te salva el día.",
  "Reservando con el 30% de seña ya congelás tu lugar y elegís tus butacas favoritas con anticipación.",
];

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

interface PinnedHomeWidgetsProps {
  tours: Tour[];
  generalSettings?: GeneralSettings | null;
}

export function PinnedHomeWidgets({
  tours,
  generalSettings,
}: PinnedHomeWidgetsProps) {
  const [pinned, setPinned] = useState<HomeWidgetId[]>([]);
  const [editMode, setEditMode] = useState(false);
  const [nowTick, setNowTick] = useState(() => new Date());

  // Quote mini-widget state
  const [pax, setPax] = useState(2);
  const [installments, setInstallments] = useState(3);

  // Weather mini-widget state
  const [weatherInfo, setWeatherInfo] = useState<{
    city: string;
    temp: number;
    min: number;
    max: number;
    code: number;
  } | null>(null);

  // Vali daily spark state
  const [tipIndex, setTipIndex] = useState(() => new Date().getDate() % VALI_DAILY_TIPS.length);

  const pressTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setPinned(loadPinnedHomeWidgets());

    const sync = () => setPinned(loadPinnedHomeWidgets());
    window.addEventListener(HOME_WIDGETS_UPDATED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(HOME_WIDGETS_UPDATED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    if (!pinned.includes("countdown")) return;
    const id = window.setInterval(() => setNowTick(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, [pinned]);

  const upcomingTours = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return tours
      .filter((t) => Boolean(t && t.isPublic === true && !(t as Tour & { isArchived?: boolean }).isArchived))
      .map((t) => {
        const rawDate = t.date as unknown as { toDate?: () => Date } | string | Date;
        const d =
          typeof rawDate === "object" && rawDate !== null && "toDate" in rawDate && typeof rawDate.toDate === "function"
            ? rawDate.toDate()
            : new Date(rawDate as string | Date);
        return { tour: t, date: d };
      })
      .filter((item) => !Number.isNaN(item.date.getTime()) && item.date.getTime() >= today.getTime())
      .sort((a, b) => a.date.getTime() - b.date.getTime());
  }, [tours]);

  const nextDeparture = upcomingTours[0] || null;
  const countdown = nextDeparture
    ? formatCountdownParts(nextDeparture.date, nowTick)
    : null;

  // Fetch live weather once when Weather widget is pinned
  useEffect(() => {
    if (!pinned.includes("weather") || weatherInfo) return;
    let active = true;
    const cityCandidate =
      nextDeparture?.tour.destination
        ?.replace(/^(viaje a|escapada a|tour a|salida a)\s+/i, "")
        .split(/[-(,|/]/)[0]
        .trim() || "Bariloche";

    const loadWeather = async (query: string) => {
      try {
        const geoRes = await fetch(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
            query
          )}&count=1&language=es&format=json`
        );
        const geo = await geoRes.json();
        const hit = geo?.results?.[0];
        if (!hit && query !== "Bariloche") {
          return loadWeather("Bariloche");
        }
        if (!hit) return;
        const fcRes = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`
        );
        const fc = await fcRes.json();
        if (!active) return;
        setWeatherInfo({
          city: hit.name || query,
          temp: Math.round(fc?.current?.temperature_2m ?? 20),
          min: Math.round(fc?.daily?.temperature_2m_min?.[0] ?? 12),
          max: Math.round(fc?.daily?.temperature_2m_max?.[0] ?? 24),
          code: Number(fc?.current?.weather_code ?? 0),
        });
      } catch {
        // fail gracefully
      }
    };

    loadWeather(cityCandidate);
    return () => {
      active = false;
    };
  }, [pinned, weatherInfo, nextDeparture]);

  if (pinned.length === 0) return null;

  const startLongPress = () => {
    if (pressTimerRef.current) window.clearTimeout(pressTimerRef.current);
    pressTimerRef.current = window.setTimeout(() => {
      setEditMode(true);
    }, 450);
  };

  const cancelLongPress = () => {
    if (pressTimerRef.current) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  };

  const quoteTour = nextDeparture?.tour || tours[0] || null;
  const quote = calculateQuickInstallmentQuote({
    price: Number(quoteTour?.price || 120000),
    passengers: pax,
    depositPercent: 30,
    installments,
  });

  const waDigits = (
    generalSettings?.mainWhatsappNumber ||
    generalSettings?.contact?.phone ||
    ""
  ).replace(/\D/g, "");

  return (
    <section
      id="mis-widgets-inicio"
      data-pinned-home-widgets="true"
      aria-label="Tus widgets fijados en el inicio"
      className="w-full pt-20 pb-5 sm:pt-24 sm:pb-6 bg-gradient-to-b from-background via-primary/[0.04] to-background border-b border-border/60"
    >
      <div className="container px-4 md:px-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Pin className="w-4 h-4 text-primary shrink-0" />
            <h2 className="font-headline text-lg sm:text-xl text-foreground truncate">
              Mis Widgets
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {editMode ? (
              <button
                type="button"
                onClick={() => setEditMode(false)}
                className="min-h-[36px] px-3 rounded-xl bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Listo</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setEditMode(true)}
                className="min-h-[36px] px-3 rounded-xl border border-border bg-card text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                Editar
              </button>
            )}
            <button
              type="button"
              onClick={() => openMobileWidgetsPicker()}
              className="min-h-[36px] px-3 rounded-xl border border-primary/30 bg-primary/10 text-primary text-xs font-semibold inline-flex items-center gap-1 md:hidden"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agregar</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {pinned.map((widgetId, idx) => (
            <div
              key={widgetId}
              data-home-widget-card={widgetId}
              onPointerDown={startLongPress}
              onPointerUp={cancelLongPress}
              onPointerLeave={cancelLongPress}
              onPointerCancel={cancelLongPress}
              className={cn(
                "relative rounded-2xl border bg-card p-4 shadow-sm transition-all flex flex-col justify-between gap-3",
                editMode
                  ? "border-primary/60 ring-2 ring-primary/15"
                  : "border-border/80"
              )}
            >
              {editMode && (
                <div className="flex items-center justify-between gap-1 pb-2 border-b border-border/60">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label="Mover widget antes"
                      onClick={() =>
                        setPinned(
                          savePinnedHomeWidgets(
                            reorderPinnedWidgetList(pinned, widgetId, "up")
                          )
                        )
                      }
                      className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-foreground disabled:opacity-35"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === pinned.length - 1}
                      aria-label="Mover widget después"
                      onClick={() =>
                        setPinned(
                          savePinnedHomeWidgets(
                            reorderPinnedWidgetList(pinned, widgetId, "down")
                          )
                        )
                      }
                      className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-foreground disabled:opacity-35"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-label="Quitar widget del inicio"
                    onClick={() => setPinned(togglePinnedHomeWidget(widgetId))}
                    className="h-8 px-2.5 rounded-lg bg-destructive/10 text-destructive text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Quitar</span>
                  </button>
                </div>
              )}

              {/* WIDGET 1: COUNTDOWN */}
              {widgetId === "countdown" && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                      <Clock className="w-3.5 h-3.5" />
                      Próxima Salida
                    </span>
                    {nextDeparture && (
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {nextDeparture.date.toLocaleDateString("es-AR", {
                          day: "2-digit",
                          month: "short",
                        })}
                      </span>
                    )}
                  </div>
                  <div>
                    <h3 className="font-headline text-lg text-foreground truncate">
                      {nextDeparture?.tour.destination || "Nuevos destinos"}
                    </h3>
                    {countdown ? (
                      <div className="grid grid-cols-3 gap-1.5 mt-2.5 text-center">
                        <div className="rounded-xl bg-muted/60 py-1.5">
                          <div className="font-headline text-xl text-primary tabular-nums">
                            {countdown.days}
                          </div>
                          <div className="text-[10px] text-muted-foreground">Días</div>
                        </div>
                        <div className="rounded-xl bg-muted/60 py-1.5">
                          <div className="font-headline text-xl text-foreground tabular-nums">
                            {countdown.hours}
                          </div>
                          <div className="text-[10px] text-muted-foreground">Horas</div>
                        </div>
                        <div className="rounded-xl bg-muted/60 py-1.5">
                          <div className="font-headline text-xl text-foreground tabular-nums">
                            {countdown.minutes}
                          </div>
                          <div className="text-[10px] text-muted-foreground">Min</div>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground mt-1">
                        Consultá las fechas próximas en el catálogo.
                      </p>
                    )}
                  </div>
                  <Link
                    href={nextDeparture ? `/booking/${nextDeparture.tour.id}` : "/tours"}
                    prefetch={false}
                    className="min-h-[40px] rounded-xl bg-primary text-primary-foreground text-xs font-semibold flex items-center justify-center"
                  >
                    {nextDeparture ? "Reservar esta salida" : "Ver catálogo"}
                  </Link>
                </>
              )}

              {/* WIDGET 2: WEATHER */}
              {widgetId === "weather" && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                      <CloudSun className="w-3.5 h-3.5" />
                      Clima en Vivo
                    </span>
                    <button
                      type="button"
                      onClick={() => openMobileWidgetsPicker("weather")}
                      className="text-[11px] font-medium text-muted-foreground hover:text-primary md:hidden"
                    >
                      Cambiar
                    </button>
                  </div>
                  {weatherInfo ? (
                    <div className="flex items-center justify-between gap-2 py-1">
                      <div>
                        <h3 className="font-headline text-lg text-foreground">
                          {weatherInfo.city}
                        </h3>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          Mín {weatherInfo.min}° · Máx {weatherInfo.max}°
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {weatherInfo.code >= 71 ? (
                          <CloudSnow className="w-7 h-7 text-cyan-500" />
                        ) : weatherInfo.code >= 51 ? (
                          <CloudRain className="w-7 h-7 text-blue-500" />
                        ) : weatherInfo.code <= 1 ? (
                          <Sun className="w-7 h-7 text-amber-500" />
                        ) : (
                          <CloudSun className="w-7 h-7 text-sky-500" />
                        )}
                        <span className="font-headline text-3xl text-foreground tabular-nums">
                          {weatherInfo.temp}°
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground py-3">
                      Cargando temperatura en vivo...
                    </p>
                  )}
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Vali te avisa qué llevar en la valija según el clima real.
                  </p>
                </>
              )}

              {/* WIDGET 3: QUOTE */}
              {widgetId === "quote" && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                      <Calculator className="w-3.5 h-3.5" />
                      Cotizador Express
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Menos pasajeros"
                        onClick={() => setPax((p) => Math.max(1, p - 1))}
                        className="w-7 h-7 rounded-lg border border-border flex items-center justify-center"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="text-xs font-bold w-8 text-center tabular-nums">
                        {pax} pax
                      </span>
                      <button
                        type="button"
                        aria-label="Más pasajeros"
                        onClick={() => setPax((p) => Math.min(8, p + 1))}
                        className="w-7 h-7 rounded-lg border border-border flex items-center justify-center"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-foreground truncate">
                      {quoteTour?.destination || "Viaje ejemplo"}
                    </p>
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="text-muted-foreground">Seña 30%:</span>
                      <strong className="text-primary text-sm tabular-nums">
                        {formatArs(quote.depositAmount)}
                      </strong>
                    </div>
                    <div className="flex items-center gap-1 pt-1">
                      {[1, 3, 6].map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setInstallments(c)}
                          className={cn(
                            "flex-1 h-7 rounded-lg text-[11px] font-semibold border transition-colors",
                            installments === c
                              ? "bg-primary text-primary-foreground border-primary"
                              : "bg-background text-muted-foreground border-border"
                          )}
                        >
                          {c === 1 ? "1 pago" : `${c} ctas`}
                        </button>
                      ))}
                    </div>
                  </div>
                  <a
                    href={
                      waDigits
                        ? `https://wa.me/${waDigits}?text=${encodeURIComponent(
                            `Hola! Consulto por ${quoteTour?.destination || "un viaje"} para ${pax} pax (${installments} cuotas, seña aprox ${formatArs(quote.depositAmount)}).`
                          )}`
                        : "/contact"
                    }
                    target={waDigits ? "_blank" : undefined}
                    rel={waDigits ? "noopener noreferrer" : undefined}
                    className="min-h-[38px] rounded-xl border border-primary/30 bg-primary/10 text-primary text-xs font-semibold flex items-center justify-center"
                  >
                    {installments > 1
                      ? `${installments}x ${formatArs(quote.installmentAmount)} · Consultar`
                      : `Total ${formatArs(quote.subtotal)} · Consultar`}
                  </a>
                </>
              )}

              {/* WIDGET 4: VALI SPARK */}
              {widgetId === "vali-spark" && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                      <Sparkles className="w-3.5 h-3.5" />
                      Vali Diario
                    </span>
                    <button
                      type="button"
                      aria-label="Otro consejo de Vali"
                      onClick={() =>
                        setTipIndex((i) => (i + 1) % VALI_DAILY_TIPS.length)
                      }
                      className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-primary"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <ValiMascotSvg size={44} mood="excited" animateFloat={false} />
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {VALI_DAILY_TIPS[tipIndex]}
                    </p>
                  </div>
                  <Link
                    href="/tours"
                    prefetch={false}
                    className="min-h-[38px] rounded-xl bg-muted hover:bg-muted/80 text-foreground text-xs font-semibold flex items-center justify-center"
                  >
                    Descubrir salidas
                  </Link>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

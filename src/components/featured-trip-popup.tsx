"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  ArrowRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  MapPin,
  PiggyBank,
  Sparkles,
  Timer,
  X,
} from "lucide-react";
import type { Tour } from "@/lib/types";
import { TOUR_CATEGORY_LABELS } from "@/lib/types";
import {
  CURATED_TRAVEL_FALLBACKS,
  cn,
  getDeterministicFallbackImage,
  getDisplayUrl,
} from "@/lib/utils";
import {
  calculateTripSavingsPlan,
  computeTourUrgencyBadges,
} from "@/lib/vali-experience-helpers";

interface FeaturedTripPopupProps {
  tours: Tour[];
  availabilityMap?: Record<
    string,
    { occupiedCount: number; capacity: number; available: number }
  >;
}

const SESSION_SEEN_KEY = "ytl_popup_seen";
const SNOOZE_UNTIL_KEY = "ytl_popup_snooze_until";
const SNOOZE_DURATION_MS = 24 * 60 * 60 * 1000;
const OPEN_DELAY_MS = 2200;
const AUTO_ADVANCE_MS = 6500;

function formatDuration(tour: Tour): string {
  if (tour.days && tour.nights) {
    return `${tour.days} ${tour.days === 1 ? "día" : "días"} / ${tour.nights} ${tour.nights === 1 ? "noche" : "noches"}`;
  }
  if (tour.nights && tour.nights > 0) {
    return `${tour.nights + 1} días / ${tour.nights} ${tour.nights === 1 ? "noche" : "noches"}`;
  }
  if (tour.days && tour.days > 0) {
    return `${tour.days} ${tour.days === 1 ? "día" : "días"}`;
  }
  return "Salida grupal";
}

function formatDepartureDate(raw: Tour["date"]): string | null {
  try {
    const maybeTimestamp =
      typeof raw === "object" && raw !== null && "toDate" in raw
        ? (raw as unknown as { toDate?: () => Date })
        : null;
    const d =
      typeof maybeTimestamp?.toDate === "function"
        ? maybeTimestamp.toDate()
        : new Date(raw);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString("es-AR", {
      day: "numeric",
      month: "long",
    });
  } catch {
    return null;
  }
}

export function FeaturedTripPopup({
  tours,
  availabilityMap,
}: FeaturedTripPopupProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  const validTours = useMemo(
    () => (Array.isArray(tours) ? tours.filter((t) => Boolean(t && t.id)) : []),
    [tours]
  );

  useEffect(() => {
    if (validTours.length === 0) return;

    try {
      const hasSeenPopup = sessionStorage.getItem(SESSION_SEEN_KEY);
      if (hasSeenPopup) return;
      const snoozeUntil = Number(localStorage.getItem(SNOOZE_UNTIL_KEY) || "0");
      if (Number.isFinite(snoozeUntil) && snoozeUntil > Date.now()) return;
    } catch {
      // ignore storage errors
    }

    const startIndex = Math.floor(Math.random() * validTours.length);
    setActiveIndex(startIndex);

    const timer = window.setTimeout(() => {
      setIsOpen(true);
      try {
        sessionStorage.setItem(SESSION_SEEN_KEY, "true");
      } catch {
        // ignore storage errors
      }
    }, OPEN_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [validTours]);

  const goNext = useCallback(() => {
    if (validTours.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % validTours.length);
  }, [validTours.length]);

  const goPrev = useCallback(() => {
    if (validTours.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + validTours.length) % validTours.length);
  }, [validTours.length]);

  // Smooth auto-advance across up to 3 popup tours (pauses on hover/interaction)
  useEffect(() => {
    if (!isOpen || isPaused || validTours.length <= 1) return;
    const interval = window.setInterval(goNext, AUTO_ADVANCE_MS);
    return () => window.clearInterval(interval);
  }, [isOpen, isPaused, validTours.length, goNext]);

  // Keyboard arrows support while popup is open
  useEffect(() => {
    if (!isOpen || validTours.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        setIsPaused(true);
        goNext();
      } else if (e.key === "ArrowLeft") {
        setIsPaused(true);
        goPrev();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, validTours.length, goNext, goPrev]);

  const handleSnoozeToday = () => {
    try {
      localStorage.setItem(SNOOZE_UNTIL_KEY, String(Date.now() + SNOOZE_DURATION_MS));
      sessionStorage.setItem(SESSION_SEEN_KEY, "true");
    } catch {
      // ignore storage errors
    }
    setIsOpen(false);
  };

  if (validTours.length === 0) return null;

  const safeIndex = activeIndex % validTours.length;
  const currentTour = validTours[safeIndex];
  const fallbackImg = getDeterministicFallbackImage(
    currentTour.id || currentTour.destination || "featured",
    CURATED_TRAVEL_FALLBACKS
  );
  const rawImg = imgErrors[currentTour.id]
    ? fallbackImg
    : getDisplayUrl(currentTour.backgroundImage || fallbackImg) || fallbackImg;

  const currencySymbol = currentTour.currency === "USD" ? "U$S" : "$";
  const categoryLabel = currentTour.category
    ? TOUR_CATEGORY_LABELS[currentTour.category]
    : null;
  const departureLabel = formatDepartureDate(currentTour.date);
  const durationLabel = formatDuration(currentTour);
  const originLabel = currentTour.origin || currentTour.departurePoint;

  const availability = availabilityMap?.[currentTour.id];
  const urgencyBadges = computeTourUrgencyBadges(currentTour, availability);
  const savingsPlan = calculateTripSavingsPlan(
    currentTour.price,
    currentTour.date,
    currentTour.currency
  );
  const descriptionText =
    typeof currentTour.description === "string" && currentTour.description.trim().length > 0
      ? currentTour.description.trim()
      : "Salidas grupales organizadas de principio a fin. Congelá tu lugar hoy con una seña.";

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent
        hideCloseButton={true}
        className="sm:max-w-[460px] p-0 overflow-hidden rounded-3xl border border-border/80 shadow-2xl bg-card text-foreground gap-0"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Viaje Destacado: {currentTour.destination}</DialogTitle>
          <DialogDescription>
            Oferta destacada para viajar a {currentTour.destination}.
          </DialogDescription>
        </DialogHeader>

        {/* Hero Photo Container */}
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-900">
          <Image
            key={currentTour.id}
            src={rawImg}
            alt={currentTour.destination}
            fill
            sizes="(max-width: 640px) 100vw, 460px"
            loading="eager"
            className="object-cover transition-transform duration-700 ease-out scale-[1.01]"
            onError={() =>
              setImgErrors((prev) => ({ ...prev, [currentTour.id]: true }))
            }
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/40" />

          {/* Top Bar: Featured Pill + Custom High-Contrast Close Button */}
          <div className="absolute top-3.5 left-3.5 right-3.5 flex items-start justify-between gap-2 z-10">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-wider uppercase bg-primary text-primary-foreground shadow-lg">
                <Sparkles className="w-3.5 h-3.5 text-yellow-300 shrink-0" />
                <span>Destacado</span>
                {categoryLabel && (
                  <>
                    <span className="opacity-60">·</span>
                    <span className="truncate">{categoryLabel}</span>
                  </>
                )}
              </span>

              {validTours.length > 1 && (
                <span className="inline-flex items-center px-2 py-1 rounded-full text-[11px] font-semibold tabular-nums bg-black/55 text-white/95 backdrop-blur-md border border-white/15">
                  {safeIndex + 1} / {validTours.length}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Cerrar promoción"
              className="w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 text-white backdrop-blur-md border border-white/15 flex items-center justify-center transition-all hover:scale-105 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Urgency Badges */}
          {urgencyBadges.length > 0 && (
            <div className="absolute top-14 left-3.5 right-12 flex flex-wrap gap-1.5 z-10">
              {urgencyBadges.map((badge) => (
                <span
                  key={badge.kind}
                  className={cn(
                    "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold shadow-sm backdrop-blur-sm",
                    badge.kind === "sold_out"
                      ? "bg-red-600/95 text-white"
                      : badge.kind === "low_seats"
                        ? "bg-amber-400/95 text-slate-950"
                        : "bg-orange-500/95 text-white"
                  )}
                >
                  {badge.kind === "low_seats" && <Flame className="w-3 h-3 shrink-0" />}
                  {badge.kind === "closing_soon" && <Timer className="w-3 h-3 shrink-0" />}
                  {badge.label}
                </span>
              ))}
            </div>
          )}

          {/* Carousel Controls */}
          {validTours.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => {
                  setIsPaused(true);
                  goPrev();
                }}
                aria-label="Viaje anterior"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/45 hover:bg-black/75 text-white backdrop-blur-md border border-white/15 flex items-center justify-center transition-all hover:scale-105"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsPaused(true);
                  goNext();
                }}
                aria-label="Siguiente viaje"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/45 hover:bg-black/75 text-white backdrop-blur-md border border-white/15 flex items-center justify-center transition-all hover:scale-105"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}

          {/* Bottom Title + Key Meta */}
          <div className="absolute bottom-3.5 left-4 right-4 z-10 space-y-1.5">
            <h2 className="text-2xl sm:text-3xl font-headline font-extrabold text-white leading-tight drop-shadow-md line-clamp-2">
              {currentTour.destination}
            </h2>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] sm:text-xs font-medium text-white/90 drop-shadow">
              {departureLabel && (
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
                  {departureLabel}
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
                {durationLabel}
              </span>
              {originLabel && (
                <span className="inline-flex items-center gap-1 truncate max-w-[160px]">
                  <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
                  {originLabel}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-4 bg-card">
          {validTours.length > 1 && (
            <div className="flex items-center justify-center gap-1.5 -mt-1">
              {validTours.map((t, idx) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setIsPaused(true);
                    setActiveIndex(idx);
                  }}
                  aria-label={`Ver ${t.destination}`}
                  className={cn(
                    "h-1.5 rounded-full transition-all duration-300",
                    idx === safeIndex
                      ? "w-7 bg-primary"
                      : "w-2 bg-muted-foreground/30 hover:bg-muted-foreground/55"
                  )}
                />
              ))}
            </div>
          )}

          <p className="text-sm text-muted-foreground leading-relaxed line-clamp-2">
            {descriptionText}
          </p>

          {/* Price + Weekly Savings Box */}
          <div className="rounded-2xl border border-border/75 bg-muted/35 p-4 flex flex-col gap-2.5">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Desde por persona
                </p>
                <p className="text-3xl sm:text-4xl font-extrabold text-foreground leading-none mt-1 tabular-nums tracking-tight">
                  {currencySymbol}
                  {(currentTour.price || 0).toLocaleString("es-AR")}
                </p>
              </div>
              {savingsPlan && (
                <div className="text-right shrink-0">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 tabular-nums">
                    <PiggyBank className="w-3.5 h-3.5 shrink-0" />
                    {savingsPlan.currencySymbol}
                    {savingsPlan.perWeek.toLocaleString("es-AR")}/sem
                  </span>
                </div>
              )}
            </div>
            {savingsPlan && (
              <p className="text-[11px] text-muted-foreground leading-snug">
                Faltan <strong className="text-foreground">{savingsPlan.daysUntil} días</strong> para la salida · Congelá lugar con seña del 30% (
                <strong className="text-foreground tabular-nums">
                  {savingsPlan.currencySymbol}
                  {savingsPlan.deposit30.toLocaleString("es-AR")}
                </strong>
                ).
              </p>
            )}
          </div>

          {/* Primary CTA */}
          <Button
            asChild
            size="lg"
            className="w-full h-12 rounded-xl font-bold text-base gap-2 shadow-lg ytl-btn-shine group"
            onClick={() => setIsOpen(false)}
          >
            <Link href={`/booking/${currentTour.id}`} prefetch={false}>
              Reservar mi lugar
              <ArrowRight className="w-5 h-5 transition-transform duration-200 group-hover:translate-x-1" />
            </Link>
          </Button>

          {/* Subtle secondary actions */}
          <div className="flex items-center justify-between gap-2 pt-0.5 text-xs text-muted-foreground">
            <Link
              href="/tours"
              prefetch={false}
              onClick={() => setIsOpen(false)}
              className="font-medium hover:text-primary transition-colors"
            >
              Ver todos los viajes
            </Link>
            <button
              type="button"
              onClick={handleSnoozeToday}
              className="font-medium hover:text-foreground transition-colors"
            >
              No mostrar hoy
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

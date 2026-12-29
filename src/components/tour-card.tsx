"use client"

import { useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import type { Tour } from "@/lib/types"
import { TOUR_CATEGORY_LABELS } from "@/lib/types"
import { CalendarIcon, ArrowRight, Star, Clock, MapPin, Bus, BedDouble, Flame, Timer, PiggyBank } from "lucide-react"
import { getDisplayUrl, getDeterministicFallbackImage, CURATED_TRAVEL_FALLBACKS } from "@/lib/utils"
import { calculateTripSavingsPlan, computeTourUrgencyBadges } from "@/lib/vali-experience-helpers"

interface TourCardProps {
  tour: Tour
  canPurchase?: boolean
  availability?: {
    available: number
    capacity: number
    allowSeatSelection?: boolean
  }
}

function getDurationLabel(tour: Tour): string {
  if (tour.days && tour.nights) {
    return `${tour.days} ${tour.days === 1 ? 'Día' : 'Días'} / ${tour.nights} ${tour.nights === 1 ? 'Noche' : 'Noches'}`
  }
  if (tour.nights && tour.nights > 0) {
    return `${tour.nights + 1} Días / ${tour.nights} ${tour.nights === 1 ? 'Noche' : 'Noches'}`
  }
  if (tour.days && tour.days > 0) {
    return `${tour.days} ${tour.days === 1 ? 'Día completo' : 'Días'}`
  }
  const destLower = tour.destination.toLowerCase()
  const nightMatch = destLower.match(/(\d+)\s*noche(s)?/)
  if (nightMatch) {
    const n = parseInt(nightMatch[1], 10)
    return `${n + 1} Días / ${n} ${n === 1 ? 'Noche' : 'Noches'}`
  }
  if (destLower.includes("traslado") || destLower.includes("ida y vuelta") || destLower.includes("full day")) {
    return "Ida y vuelta"
  }
  return "Salida grupal"
}

export function TourCard({ tour, canPurchase = true, availability }: TourCardProps) {
  const localFallback = getDeterministicFallbackImage(tour.id || tour.destination || "tour", CURATED_TRAVEL_FALLBACKS)
  const imageUrl = tour.backgroundImage || localFallback
  const [src, setSrc] = useState(() => getDisplayUrl(imageUrl) || localFallback)
  const currencySymbol = tour.currency === 'USD' ? 'U$S' : '$'
  const durationLabel = getDurationLabel(tour)
  const originLabel = tour.origin || tour.departurePoint
  const hasLodging = Boolean(
    (tour.nights && tour.nights > 0) ||
    tour.roomType ||
    /noche/i.test(tour.destination)
  )
  const categoryLabel = tour.category ? TOUR_CATEGORY_LABELS[tour.category] : null
  const urgencyBadges = computeTourUrgencyBadges(tour, availability)
  const savingsPlan = calculateTripSavingsPlan(tour.price, tour.date, tour.currency)

  return (
    <Card className="w-full h-full flex flex-col overflow-hidden transition-all duration-300 ease-out border border-border/75 rounded-2xl group hover:shadow-2xl hover:shadow-primary/10 hover:-translate-y-1.5 hover:border-primary/45 bg-card">
      <CardContent className="p-0 flex flex-col flex-1">
        <Link href={`/booking/${tour.id}`} prefetch={false} className="block cursor-pointer">
          <div className="relative overflow-hidden aspect-[16/11] bg-muted">
            <Image
              src={src}
              alt={`Imagen de ${tour.destination}`}
              width={480}
              height={330}
              className="object-cover w-full h-full transition-transform duration-700 ease-out group-hover:scale-105"
              data-ai-hint="travel destination"
              onError={() => setSrc(localFallback)}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/35" />

            {/* Clean unboxed top editorial metadata over scrim */}
            <div className="absolute top-3.5 inset-x-4 flex items-center justify-between gap-2 text-[11px] font-semibold tracking-wide text-white/95 drop-shadow">
              <div className="inline-flex items-center gap-1.5 min-w-0">
                {tour.isFeatured && (
                  <>
                    <Star className="w-3.5 h-3.5 text-amber-300 fill-amber-300 shrink-0" />
                    <span className="uppercase tracking-[0.12em]">Destacado</span>
                    {categoryLabel && <span aria-hidden="true" className="text-white/55">·</span>}
                  </>
                )}
                {categoryLabel ? (
                  <span className="uppercase tracking-[0.12em] truncate">{categoryLabel}</span>
                ) : (
                  !tour.isFeatured && <span className="uppercase tracking-[0.12em]">Salida grupal</span>
                )}
              </div>

              <div className="inline-flex items-center gap-1 shrink-0 text-white/95">
                <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
                <span>{durationLabel}</span>
              </div>
            </div>

            {urgencyBadges.length > 0 && (
              <div className="absolute top-11 left-3.5 right-3.5 flex flex-wrap gap-1.5">
                {urgencyBadges.map((badge) => (
                  <span
                    key={badge.kind}
                    className={
                      badge.kind === "sold_out"
                        ? "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-600/95 text-white shadow-sm backdrop-blur-sm"
                        : badge.kind === "low_seats"
                        ? "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/95 text-slate-950 shadow-sm backdrop-blur-sm"
                        : "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-500/95 text-white shadow-sm backdrop-blur-sm"
                    }
                  >
                    {badge.kind === "low_seats" && <Flame className="w-3 h-3 shrink-0" />}
                    {badge.kind === "closing_soon" && <Timer className="w-3 h-3 shrink-0" />}
                    {badge.label}
                  </span>
                ))}
              </div>
            )}

            <div className="absolute bottom-3.5 left-4 right-4">
              <h3 className="text-xl sm:text-2xl font-headline font-bold text-white drop-shadow-md leading-snug line-clamp-2 group-hover:text-white transition-colors">
                {tour.destination}
              </h3>
            </div>
          </div>
        </Link>

        <div className="p-5 flex flex-col flex-1 justify-between gap-4 bg-card">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-foreground text-sm font-medium">
              <div className="flex items-center gap-2">
                <CalendarIcon className="w-4 h-4 text-primary shrink-0" />
                <span>
                  {new Date(tour.date).toLocaleDateString('es-AR', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })}
                </span>
              </div>
              {availability && availability.capacity > 0 && (
                <span
                  className={
                    availability.available <= 0
                      ? "text-xs font-semibold text-destructive tabular-nums"
                      : availability.available <= 6
                      ? "text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums"
                      : "text-xs font-medium text-emerald-600 dark:text-emerald-400 tabular-nums"
                  }
                >
                  {availability.available <= 0
                    ? "Completo"
                    : availability.available <= 6
                    ? `¡Últimos ${availability.available} ${availability.available === 1 ? "lugar" : "lugares"}!`
                    : `${availability.available} lugares disponibles`}
                </span>
              )}
            </div>

            {/* Clean unboxed metadata with typographic separators */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              {originLabel ? (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-primary/80 shrink-0" />
                  <span className="truncate max-w-[160px]">Salida: {originLabel}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Bus className="w-3.5 h-3.5 text-primary/80 shrink-0" />
                  <span>Traslado incluido</span>
                </span>
              )}

              <span aria-hidden="true">·</span>

              <span className="inline-flex items-center gap-1">
                {hasLodging ? (
                  <>
                    <BedDouble className="w-3.5 h-3.5 text-primary/80 shrink-0" />
                    <span>Bus + Alojamiento</span>
                  </>
                ) : (
                  <>
                    <Bus className="w-3.5 h-3.5 text-primary/80 shrink-0" />
                    <span>Coordinación</span>
                  </>
                )}
              </span>

              {tour.tags && tour.tags.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-primary font-medium truncate max-w-[140px]">
                    {tour.tags.slice(0, 2).join(' · ')}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Boarding-pass dashed ticket divider */}
          <div className="flex items-end justify-between gap-2 pt-4 border-t border-dashed border-border/80">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Desde por persona
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-foreground leading-none mt-1 tabular-nums tracking-tight">
                {currencySymbol}{tour.price.toLocaleString('es-AR')}
              </p>
              {savingsPlan && (
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-1.5 inline-flex items-center gap-1 truncate max-w-full">
                  <PiggyBank className="w-3 h-3 shrink-0" />
                  <span className="truncate">{savingsPlan.shortLabel}</span>
                </p>
              )}
            </div>
            {canPurchase ? (
              <Button asChild size="default" className="rounded-xl px-4 py-2 font-semibold gap-2 group/btn shadow-sm ytl-btn-shine shrink-0">
                <Link href={`/booking/${tour.id}`} prefetch={false}>
                  Reservar
                  <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover/btn:translate-x-1" />
                </Link>
              </Button>
            ) : (
              <Button size="default" className="rounded-xl shrink-0" disabled>
                No Disponible
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export function TourCardSkeleton() {
  return (
    <Card className="w-full h-full overflow-hidden border border-border/70 rounded-2xl bg-card">
      <CardContent className="p-0">
        <div className="relative aspect-[16/11] w-full bg-muted animate-pulse">
          <div className="absolute top-3.5 right-3.5 h-6 w-28 rounded-lg bg-muted-foreground/20" />
          <div className="absolute bottom-4 left-4 h-7 w-3/5 rounded-lg bg-muted-foreground/20" />
        </div>
        <div className="p-5 space-y-4">
          <div className="space-y-2.5">
            <div className="h-4 w-2/3 rounded bg-muted animate-pulse" />
            <div className="flex gap-3">
              <div className="h-3.5 w-24 rounded bg-muted animate-pulse" />
              <div className="h-3.5 w-24 rounded bg-muted animate-pulse" />
            </div>
          </div>
          <div className="flex items-end justify-between pt-3.5 border-t border-border/60">
            <div className="space-y-1.5">
              <div className="h-3 w-20 rounded bg-muted animate-pulse" />
              <div className="h-8 w-28 rounded bg-muted animate-pulse" />
            </div>
            <div className="h-10 w-28 rounded-xl bg-muted animate-pulse" />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ArrowRight,
  Maximize2,
  Film,
  MessageCircle,
  Share2,
  Download,
  Check,
  Image as ImageIcon,
  Clock,
} from "lucide-react";
import { getDisplayUrl, cn } from "@/lib/utils";
import type { Flyer, Tour } from "@/lib/types";
import {
  CATEGORY_LABELS,
  formatShortDate,
  formatTourPrice,
  getDaysUntilExpiration,
} from "@/lib/flyers-utils";

export interface ClientFlyerCardProps {
  flyer: Flyer;
  tour?: Tour;
  priority?: boolean;
  onOpen: (flyer: Flyer) => void;
  onShare: (flyer: Flyer) => void;
  onDownload: (flyer: Flyer) => void;
  onWhatsAppInquiry: (flyer: Flyer) => void;
  copied: boolean;
}

export function ClientFlyerCard({
  flyer,
  tour,
  priority = false,
  onOpen,
  onShare,
  onDownload,
  onWhatsAppInquiry,
  copied,
}: ClientFlyerCardProps) {
  const [imgError, setImgError] = useState(false);

  const categoryLabel = tour?.category ? CATEGORY_LABELS[tour.category] : null;
  const formattedDate = tour ? formatShortDate(tour.date) : null;
  const formattedPrice = formatTourPrice(tour);
  const daysLeft = getDaysUntilExpiration(flyer.validUntil);
  const displayTitle = flyer.name || tour?.destination || "Flyer promocional";
  const mediaUrl = getDisplayUrl(flyer.url);

  const kickerParts = [
    flyer.promoLabel || null,
    categoryLabel || (flyer.isGeneralPromotion ? "Promoción" : null),
  ].filter(Boolean);

  const tourMetaParts = tour
    ? [
        tour.destination &&
        flyer.name &&
        flyer.name.toLowerCase() !== tour.destination.toLowerCase()
          ? tour.destination
          : null,
        formattedDate ? `Salida ${formattedDate}` : null,
        tour.nights
          ? `${tour.nights} ${tour.nights === 1 ? "noche" : "noches"}`
          : null,
      ].filter(Boolean)
    : [];

  return (
    <Card className="w-full overflow-hidden transition-all duration-300 ease-out border border-border/80 bg-card rounded-2xl group hover:shadow-xl hover:shadow-black/8 dark:hover:shadow-black/35 hover:border-primary/40 hover:-translate-y-1 flex flex-col">
      <CardContent className="p-0 flex flex-col flex-1">
        {/* Clean, bright, uncropped poster viewport (matches 4:5 flyer geometry, never clips text) */}
        <button
          type="button"
          onClick={() => onOpen(flyer)}
          aria-label={`Ver flyer completo: ${displayTitle}`}
          className="relative w-full aspect-[4/5] bg-muted/50 overflow-hidden cursor-pointer block text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
        >
          {flyer.type === "video" ? (
            <>
              <div className="absolute inset-0 bg-zinc-950" aria-hidden="true" />
              <video
                src={mediaUrl}
                autoPlay
                muted
                loop
                playsInline
                className="relative z-[1] w-full h-full object-contain transition-transform duration-500 ease-out group-hover:scale-[1.02]"
              />
            </>
          ) : imgError ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center bg-muted/60">
              <ImageIcon className="w-9 h-9 text-muted-foreground/50" />
              <span className="text-xs font-medium text-muted-foreground line-clamp-2">
                {displayTitle}
              </span>
            </div>
          ) : (
            <>
              {/* Soft color-matched ambient backdrop only visible if an asset is taller/wider than 4:5 */}
              <img
                src={mediaUrl}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-35 dark:opacity-25 pointer-events-none select-none"
              />
              <Image
                src={mediaUrl}
                alt={displayTitle}
                fill
                priority={priority}
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                onError={() => setImgError(true)}
                className="relative z-[1] object-contain transition-transform duration-500 ease-out group-hover:scale-[1.02]"
              />
            </>
          )}

          {/* Minimal unobtrusive media indicator for video flyers only */}
          {flyer.type === "video" && (
            <span
              className="absolute top-2.5 right-2.5 z-[2] bg-black/70 backdrop-blur-sm p-1.5 rounded-lg text-white shadow-sm"
              aria-hidden="true"
            >
              <Film className="w-3.5 h-3.5" />
            </span>
          )}

          {/* Clean hover preview affordance (leaves artwork 100% unobstructed at rest) */}
          <div className="absolute inset-0 z-[2] bg-black/20 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-200 flex items-center justify-center pointer-events-none">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/95 dark:bg-zinc-900/95 text-zinc-900 dark:text-white text-xs font-semibold shadow-lg backdrop-blur-sm translate-y-1 group-hover:translate-y-0 transition-transform duration-200">
              <Maximize2 className="w-3.5 h-3.5" />
              Ver flyer completo
            </span>
          </div>
        </button>

        {/* Crisp structured details below the poster */}
        <div className="p-4 flex flex-col flex-1 gap-3 bg-card border-t border-border/60">
          <div className="min-w-0 space-y-1">
            {(kickerParts.length > 0 || (daysLeft !== null && daysLeft >= 0 && daysLeft <= 4)) && (
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold tracking-wide">
                {kickerParts.length > 0 && (
                  <span className="text-primary">
                    {kickerParts.join(" · ")}
                  </span>
                )}
                {daysLeft !== null && daysLeft >= 0 && daysLeft <= 4 && (
                  <>
                    {kickerParts.length > 0 && (
                      <span className="text-muted-foreground/50" aria-hidden="true">
                        ·
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 tabular-nums">
                      <Clock className="w-3 h-3 shrink-0" />
                      {daysLeft === 0
                        ? "Último día"
                        : daysLeft === 1
                          ? "Vence mañana"
                          : `${daysLeft} días`}
                    </span>
                  </>
                )}
              </div>
            )}

            <h3
              className="font-headline font-bold text-[15px] leading-snug text-foreground line-clamp-2"
              title={displayTitle}
            >
              {displayTitle}
            </h3>

            {tourMetaParts.length > 0 && (
              <p className="text-xs text-muted-foreground truncate tabular-nums">
                {tourMetaParts.join(" · ")}
              </p>
            )}

            {!tour && flyer.description && (
              <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                {flyer.description}
              </p>
            )}

            {formattedPrice && (
              <p className="text-sm font-bold font-headline text-primary pt-0.5 tabular-nums">
                Desde {formattedPrice}
              </p>
            )}
          </div>

          {/* Action bar */}
          <div className="pt-2.5 mt-auto border-t border-border/50 flex items-center gap-1.5">
            {tour ? (
              <Button
                asChild
                size="sm"
                className="flex-1 rounded-xl font-semibold h-9 shadow-sm ytl-btn-shine"
              >
                <Link href={`/booking/${tour.id}`} prefetch={false}>
                  <span className="truncate">
                    {flyer.ctaLabel || "Reservar viaje"}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 ml-1.5 shrink-0" />
                </Link>
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                className="flex-1 rounded-xl font-semibold h-9 shadow-sm ytl-btn-shine"
                onClick={() => onWhatsAppInquiry(flyer)}
              >
                <MessageCircle className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                <span className="truncate">
                  {flyer.ctaLabel || "Consultar"}
                </span>
              </Button>
            )}

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(
                "h-9 w-9 rounded-xl shrink-0 text-muted-foreground hover:text-foreground hover:bg-muted/80"
              )}
              aria-label={`Compartir flyer ${displayTitle}`}
              title="Compartir flyer"
              onClick={() => onShare(flyer)}
            >
              {copied ? (
                <Check className="w-4 h-4 text-emerald-600" />
              ) : (
                <Share2 className="w-4 h-4" />
              )}
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 rounded-xl shrink-0 text-muted-foreground hover:text-foreground hover:bg-muted/80"
              aria-label={`Descargar flyer ${displayTitle}`}
              title="Descargar flyer"
              onClick={() => onDownload(flyer)}
            >
              <Download className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

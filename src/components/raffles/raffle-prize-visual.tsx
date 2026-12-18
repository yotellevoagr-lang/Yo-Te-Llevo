"use client";

import { useState } from "react";
import {
  Plane,
  Gift,
  Tv,
  Compass,
  Ticket,
  Trophy,
} from "lucide-react";
import type { RafflePrizeCategory } from "@/lib/types";
import { RAFFLE_PRIZE_CATEGORY_LABELS } from "@/lib/raffle-utils";
import { cn, getDisplayUrl } from "@/lib/utils";

interface RafflePrizeVisualProps {
  imageUrl?: string | null;
  prizeName: string;
  category: RafflePrizeCategory;
  accentColor?: string;
  valueLabel?: string;
  className?: string;
  compact?: boolean;
}

function getCategoryIcon(category: RafflePrizeCategory) {
  switch (category) {
    case "trip":
      return Plane;
    case "benefit":
      return Gift;
    case "appliance":
      return Tv;
    case "experience":
      return Compass;
    case "cash_voucher":
      return Ticket;
    default:
      return Trophy;
  }
}

export function RafflePrizeVisual({
  imageUrl,
  prizeName,
  category,
  accentColor = "#E95289",
  valueLabel,
  className,
  compact = false,
}: RafflePrizeVisualProps) {
  const [imgError, setImgError] = useState(false);
  const Icon = getCategoryIcon(category);
  const resolvedUrl = imageUrl && !imgError ? getDisplayUrl(imageUrl) : "";
  const categoryLabel = RAFFLE_PRIZE_CATEGORY_LABELS[category] || "Premio especial";

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden rounded-xl border border-border/70 bg-slate-950 text-white select-none",
        compact ? "h-40" : "h-56 sm:h-64",
        className
      )}
      style={
        !resolvedUrl
          ? {
              background: `linear-gradient(135deg, #0F172A 0%, #1E293B 55%, ${accentColor} 145%)`,
            }
          : undefined
      }
    >
      {resolvedUrl ? (
        <>
          <img
            src={resolvedUrl}
            alt={prizeName}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/15" />
        </>
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-end pr-8 opacity-15 pointer-events-none"
        >
          <Icon className={compact ? "h-24 w-24" : "h-32 w-32"} strokeWidth={1.25} />
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 flex items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-medium text-white/80 flex items-center gap-1.5">
            <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: accentColor }} />
            <span>{categoryLabel}</span>
            {valueLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums font-semibold text-white">{valueLabel}</span>
              </>
            )}
          </p>
          <p
            className={cn(
              "font-bold leading-snug text-white line-clamp-2",
              compact ? "text-base" : "text-lg sm:text-xl"
            )}
          >
            {prizeName || "Premio por definir"}
          </p>
        </div>
      </div>
    </div>
  );
}

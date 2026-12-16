"use client";

import type { CSSProperties, ReactNode } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import type { BenefitCategory, BenefitDesign, DiscountType } from "@/lib/types";
import {
  BENEFIT_CATEGORY_LABELS,
  resolveBenefitDesign,
} from "@/lib/community-benefits-utils";
import { cn, getDisplayUrl } from "@/lib/utils";

export interface CouponVisualCardProps {
  title: string;
  description?: string;
  code: string;
  discountType: DiscountType;
  discountValue: number;
  category?: BenefitCategory;
  validUntil?: Date | string;
  quotaLabel?: string;
  terms?: string;
  design?: BenefitDesign;
  brandName?: string;
  logoUrl?: string | null;
  compact?: boolean;
  dimmed?: boolean;
  footerActions?: ReactNode;
  className?: string;
}

function getPatternStyle(
  pattern: ReturnType<typeof resolveBenefitDesign>["pattern"],
  isLight: boolean
): CSSProperties {
  const ink = isLight ? "rgba(15, 23, 42, 0.06)" : "rgba(255, 255, 255, 0.09)";
  switch (pattern) {
    case "dots":
      return {
        backgroundImage: `radial-gradient(${ink} 1.5px, transparent 1.5px)`,
        backgroundSize: "18px 18px",
      };
    case "stripes":
      return {
        backgroundImage: `repeating-linear-gradient(135deg, ${ink} 0px, ${ink} 2px, transparent 2px, transparent 16px)`,
      };
    case "grid":
      return {
        backgroundImage: `linear-gradient(to right, ${ink} 1px, transparent 1px), linear-gradient(to bottom, ${ink} 1px, transparent 1px)`,
        backgroundSize: "22px 22px",
      };
    case "waves":
      return {
        backgroundImage: `radial-gradient(circle at 100% 50%, transparent 18%, ${ink} 19%, ${ink} 22%, transparent 23%), radial-gradient(circle at 0% 50%, transparent 18%, ${ink} 19%, ${ink} 22%, transparent 23%)`,
        backgroundSize: "32px 32px",
      };
    default:
      return {};
  }
}

export function CouponVisualCard({
  title,
  description,
  code,
  discountType,
  discountValue,
  category,
  validUntil,
  quotaLabel,
  terms,
  design,
  brandName = "YO TE LLEVO",
  logoUrl,
  compact = false,
  dimmed = false,
  footerActions,
  className,
}: CouponVisualCardProps) {
  const resolved = resolveBenefitDesign(design);
  const { layoutPreset: preset, accentColor: accent, secondaryColor: secondary } = resolved;
  const isLight = preset === "minimal";

  const discountMain =
    discountType === "percentage"
      ? `${discountValue}%`
      : `$${Number(discountValue || 0).toLocaleString("es-AR")}`;

  const parsedDate = validUntil ? new Date(validUntil) : null;
  const validDateStr =
    parsedDate && !Number.isNaN(parsedDate.getTime())
      ? format(parsedDate, "dd/MM/yyyy", { locale: es })
      : null;

  const containerStyle: CSSProperties =
    preset === "bold" || preset === "ticket"
      ? {
          background: `linear-gradient(135deg, ${accent}, ${secondary})`,
        }
      : preset === "elegant"
      ? {
          backgroundColor: secondary,
        }
      : preset === "promo"
      ? {
          background: `linear-gradient(110deg, ${secondary} 0%, ${secondary} 62%, ${accent} 62%, ${accent} 100%)`,
        }
      : {
          backgroundColor: "#FFFFFF",
        };

  const bgUrl = resolved.backgroundImageUrl ? getDisplayUrl(resolved.backgroundImageUrl) : "";
  const resolvedLogo = resolved.showLogo && logoUrl ? getDisplayUrl(logoUrl) : "";

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl border transition-colors",
        isLight ? "text-slate-900 border-slate-200" : "text-white border-white/15",
        dimmed && "opacity-70 grayscale-[35%]",
        className
      )}
      style={containerStyle}
    >
      {/* Top accent strip for minimal and elegant presets */}
      {(preset === "minimal" || preset === "elegant") && (
        <div className="h-1.5 w-full" style={{ backgroundColor: accent }} />
      )}

      {/* Optional background image + measured contrast scrim */}
      {bgUrl && (
        <>
          <img
            src={bgUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div
            className="absolute inset-0"
            style={{
              background: isLight
                ? "linear-gradient(135deg, rgba(255,255,255,0.9), rgba(255,255,255,0.75))"
                : "linear-gradient(135deg, rgba(15,23,42,0.86), rgba(15,23,42,0.68))",
            }}
          />
        </>
      )}

      {/* Pattern overlay */}
      {resolved.pattern !== "none" && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={getPatternStyle(resolved.pattern, isLight)}
        />
      )}

      <div
        className={cn(
          "relative z-10",
          compact ? "p-4 space-y-3" : "p-5 space-y-4"
        )}
      >
        {/* Top brand / category / code bar */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {resolvedLogo && (
              <div className="h-9 w-9 rounded-full bg-white p-0.5 shadow-sm shrink-0 overflow-hidden border border-black/10">
                <img
                  src={resolvedLogo}
                  alt={brandName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain rounded-full"
                />
              </div>
            )}
            <div className="min-w-0">
              <p
                className="text-[11px] font-bold tracking-wider uppercase truncate"
                style={isLight ? { color: accent } : { opacity: 0.9 }}
              >
                {brandName}
                {category ? ` · ${BENEFIT_CATEGORY_LABELS[category]}` : ""}
              </p>
              {resolved.badgeText && (
                <p
                  className={cn(
                    "text-[11px] font-semibold truncate",
                    isLight ? "text-slate-600" : "text-white/80"
                  )}
                >
                  {resolved.badgeText}
                </p>
              )}
            </div>
          </div>

          <code
            className={cn(
              "px-2.5 py-1 rounded-md text-xs font-mono font-bold tracking-wider border shrink-0",
              isLight
                ? "bg-slate-100 border-slate-300 text-slate-900"
                : "bg-black/25 border-white/25 text-white backdrop-blur-sm"
            )}
          >
            {code || "CODIGO"}
          </code>
        </div>

        {/* Main Discount + Title */}
        <div className="space-y-1.5">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span
              className={cn(
                "font-extrabold font-headline tabular-nums leading-none",
                compact ? "text-2xl sm:text-3xl" : "text-3xl sm:text-4xl"
              )}
              style={isLight ? { color: accent } : undefined}
            >
              {discountMain}
            </span>
            <span
              className={cn(
                "text-xs font-bold tracking-wide uppercase",
                isLight ? "text-slate-500" : "text-white/85"
              )}
            >
              OFF
            </span>
          </div>

          <h3
            className={cn(
              "font-bold leading-snug",
              compact ? "text-sm sm:text-base" : "text-base sm:text-lg"
            )}
          >
            {title || "Título del beneficio"}
          </h3>

          {description && (
            <p
              className={cn(
                "text-xs leading-relaxed line-clamp-2",
                isLight ? "text-slate-600" : "text-white/85"
              )}
            >
              {description}
            </p>
          )}
        </div>

        {/* Optional perforated ticket separator */}
        {resolved.showDashedCut ? (
          <div className="relative py-1 flex items-center">
            <span
              aria-hidden="true"
              className={cn(
                "w-4 h-4 rounded-full -ml-7 shrink-0 border",
                isLight
                  ? "bg-background border-slate-200"
                  : "bg-background border-white/20"
              )}
            />
            <div
              className={cn(
                "flex-1 border-t-2 border-dashed mx-1",
                isLight ? "border-slate-300" : "border-white/30"
              )}
            />
            <span
              aria-hidden="true"
              className={cn(
                "w-4 h-4 rounded-full -mr-7 shrink-0 border",
                isLight
                  ? "bg-background border-slate-200"
                  : "bg-background border-white/20"
              )}
            />
          </div>
        ) : (
          <div
            className={cn(
              "border-t",
              isLight ? "border-slate-200" : "border-white/20"
            )}
          />
        )}

        {/* Footer metadata & optional actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[11px]">
          <div
            className={cn(
              "space-y-0.5 tabular-nums",
              isLight ? "text-slate-600" : "text-white/80"
            )}
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              {validDateStr && (
                <span>
                  Válido hasta <strong className={isLight ? "text-slate-900" : "text-white"}>{validDateStr}</strong>
                </span>
              )}
              {quotaLabel && (
                <>
                  {validDateStr && <span aria-hidden="true">·</span>}
                  <span>{quotaLabel}</span>
                </>
              )}
            </div>
            {(resolved.footerText || terms) && (
              <p className="line-clamp-1 opacity-90">{resolved.footerText || terms}</p>
            )}
          </div>

          {footerActions && <div className="shrink-0">{footerActions}</div>}
        </div>
      </div>
    </div>
  );
}

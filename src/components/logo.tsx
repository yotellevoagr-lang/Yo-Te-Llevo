"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "./auth/auth-provider";
import { getCachedPublicCatalogSync } from "@/lib/public-catalog-client";
import { cn, getDisplayUrl } from "@/lib/utils";

const DYNAMIC_PWA_ICON = "/api/pwa/icon?size=192";
const LOCAL_BRAND_ICON = "/icons/icon-192x192.png";

function readCachedLogoUrlSync(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const cat = getCachedPublicCatalogSync();
    if (cat?.settings?.general?.logoUrl) {
      return String(cat.settings.general.logoUrl);
    }
    const raw = localStorage.getItem("ytl_general_settings");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.logoUrl) return String(parsed.logoUrl);
    }
  } catch {
    // ignore storage restrictions
  }
  return null;
}

interface BrandEmblemProps {
  size?: number;
  className?: string;
  logoUrl?: string | null;
  alt?: string;
}

/**
 * Multi-tier Zero-Broken-Image agency emblem:
 * Tier 0: Configured agency logoUrl (via getDisplayUrl)
 * Tier 1: Dynamic server icon (/api/pwa/icon?size=192)
 * Tier 2: Local bundled brand icon (/icons/icon-192x192.png)
 * Tier 3: Inline YTL vector badge (guaranteed even fully offline)
 */
export function BrandEmblem({
  size = 36,
  className,
  logoUrl,
  alt = "YO TE LLEVO Logo",
}: BrandEmblemProps) {
  const customSrc = logoUrl ? getDisplayUrl(logoUrl) : null;
  const [tier, setTier] = useState<0 | 1 | 2 | 3>(customSrc ? 0 : 1);

  useEffect(() => {
    setTier(customSrc ? 0 : 1);
  }, [customSrc]);

  const activeSrc =
    tier === 0
      ? customSrc
      : tier === 1
        ? DYNAMIC_PWA_ICON
        : tier === 2
          ? LOCAL_BRAND_ICON
          : null;

  const handleImageError = () => {
    setTier((prev) => {
      if (prev === 0) return 1;
      if (prev === 1) return 2;
      return 3;
    });
  };

  if (tier === 3 || !activeSrc) {
    return (
      <span
        role="img"
        aria-label={alt}
        style={{ width: size, height: size }}
        className={cn(
          "inline-flex items-center justify-center rounded-full bg-black text-white font-headline font-bold tracking-tight select-none shrink-0 ring-1 ring-white/25 shadow-sm",
          className
        )}
      >
        <svg
          viewBox="0 0 64 64"
          className="w-full h-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="ytlEmblemGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#F06094" />
              <stop offset="100%" stopColor="#D63B72" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="32" fill="url(#ytlEmblemGrad)" />
          <circle cx="32" cy="32" r="28" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.5" />
          <text
            x="32"
            y="38"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="20"
            fontWeight="800"
            fontFamily="system-ui, -apple-system, sans-serif"
            letterSpacing="0.5"
          >
            YTL
          </text>
        </svg>
      </span>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      width={size}
      height={size}
      loading="eager"
      decoding="async"
      onError={handleImageError}
      style={{ width: size, height: size }}
      className={cn(
        "rounded-full object-contain shrink-0 ring-1 ring-white/20 bg-black",
        className
      )}
    />
  );
}

export function Logo({ inverted = false }: { inverted?: boolean } = {}) {
  const { logoUrl } = useAuth();
  const [cachedLogoUrl, setCachedLogoUrl] = useState<string | null>(null);

  useEffect(() => {
    setCachedLogoUrl(readCachedLogoUrlSync());
  }, []);

  const resolvedLogoUrl = logoUrl || cachedLogoUrl;
  const textTone = inverted ? "text-white drop-shadow-sm" : "text-foreground";

  return (
    <Link href="/" className="flex items-center gap-2 shrink-0 whitespace-nowrap" prefetch={false}>
      <BrandEmblem logoUrl={resolvedLogoUrl} size={36} />
      <span className={`text-xl sm:text-2xl font-bold tracking-tight font-headline whitespace-nowrap transition-colors ${textTone}`}>
        YO TE LLEVO
      </span>
    </Link>
  );
}

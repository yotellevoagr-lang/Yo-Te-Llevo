"use client";

import React, { useState } from "react";
import Image from "next/image";
import {
  ExternalLink,
  QrCode,
  Radio,
  Sparkles,
  CheckCircle2,
  MessageCircle,
  PlayCircle,
  Music2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { ParsedSocialProfile } from "@/lib/contact-utils";
import { getDisplayUrl } from "@/lib/utils";
import { cn } from "@/lib/utils";

interface SocialBrandCardProps {
  profile: ParsedSocialProfile;
  logoUrl?: string | null;
  brandName?: string;
}

const DEFAULT_AVATAR = "https://placehold.co/96x96/E95289/FFFFFF.png?text=YTL";

function FacebookGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M22.675 0H1.325C.593 0 0 .593 0 1.325v21.351C0 23.407.593 24 1.325 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116c.73 0 1.323-.593 1.323-1.325V1.325C24 .593 23.407 0 22.675 0z" />
    </svg>
  );
}

function InstagramGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
    </svg>
  );
}

/**
 * Rich authentic Facebook Page Preview Card ("Viñeta de Facebook") bound directly
 * to the configured Facebook URL, with optional live Meta Page Plugin embed toggle.
 */
export function FacebookProfileCard({
  profile,
  logoUrl,
  brandName = "YO TE LLEVO",
}: SocialBrandCardProps) {
  const [showLiveEmbed, setShowLiveEmbed] = useState(false);
  const avatarSrc = logoUrl ? getDisplayUrl(logoUrl) : DEFAULT_AVATAR;

  return (
    <article
      data-social-card="facebook"
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm hover:shadow-lg hover:border-[#1877F2]/40 transition-all duration-300"
    >
      {/* Facebook Cover Photo Header */}
      <div className="relative h-32 w-full overflow-hidden bg-slate-900">
        <img
          src="/api/assets/travel/hero-horizon.jpg"
          alt={`Portada de Facebook de ${brandName}`}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-[#1877F2]/25" />

        {/* Official Facebook corner mark */}
        <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5 rounded-lg bg-[#1877F2] px-2.5 py-1 text-xs font-semibold text-white shadow-md">
          <FacebookGlyph className="w-3.5 h-3.5" />
          <span>Facebook</span>
        </div>

        {/* Cover text preview */}
        <div className="absolute bottom-3 left-24 right-4 text-white">
          <p className="text-xs text-white/80 truncate">Página oficial · Agencia de viajes</p>
        </div>
      </div>

      {/* Overlapping Circular Page Avatar + Identity */}
      <div className="relative flex-1 flex flex-col justify-between px-5 pb-5 pt-3">
        <div>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="-mt-11 relative h-16 w-16 rounded-full border-[3px] border-card bg-slate-900 overflow-hidden shadow-md ring-2 ring-[#1877F2] shrink-0">
                <Image
                  src={avatarSrc}
                  alt={`Logo de ${brandName} en Facebook`}
                  width={64}
                  height={64}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="min-w-0 pt-0.5">
                <div className="flex items-center gap-1.5">
                  <h3 className="font-headline font-bold text-base text-foreground truncate">
                    {brandName}
                  </h3>
                  <CheckCircle2 className="w-4 h-4 text-[#1877F2] shrink-0" aria-label="Página oficial" />
                </div>
                <p className="text-xs font-medium text-muted-foreground truncate">
                  {profile.handle}
                </p>
              </div>
            </div>

            {/* QR Code Popover */}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 rounded-xl text-muted-foreground hover:text-[#1877F2] shrink-0"
                  title="Ver código QR de Facebook"
                  aria-label="Ver código QR de Facebook"
                >
                  <QrCode className="w-4 h-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-3.5 rounded-xl text-center space-y-2">
                <Image
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(profile.href)}`}
                  alt="Código QR para abrir Facebook"
                  width={160}
                  height={160}
                  className="rounded-lg"
                />
                <p className="text-[11px] font-medium text-muted-foreground">
                  Escaneá para abrir Facebook
                </p>
              </PopoverContent>
            </Popover>
          </div>

          <p className="mt-3.5 text-sm text-muted-foreground leading-relaxed">
            Enterate de las nuevas fechas de salidas grupales, álbumes de viajeros, sorteos y avisos importantes en nuestra comunidad de Facebook.
          </p>

          {/* Optional Live Official Meta Page Plugin iframe */}
          {showLiveEmbed && profile.embedUrl && (
            <div className="mt-4 overflow-hidden rounded-xl border border-border/80 bg-muted/30">
              <iframe
                src={profile.embedUrl}
                title={`Vista en vivo de Facebook de ${brandName}`}
                className="w-full h-[132px] border-0"
                loading="lazy"
                allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
              />
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="mt-5 pt-4 border-t border-border/60 flex flex-wrap items-center gap-2.5">
          <Button
            asChild
            className="flex-1 min-w-[160px] h-11 rounded-xl bg-[#1877F2] hover:bg-[#166FE5] text-white font-semibold shadow-sm"
          >
            <a href={profile.href} target="_blank" rel="noopener noreferrer">
              <FacebookGlyph className="w-4 h-4 mr-2" />
              <span>Seguir en Facebook</span>
              <ExternalLink className="w-3.5 h-3.5 ml-1.5 opacity-80" />
            </a>
          </Button>

          {profile.embedUrl && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowLiveEmbed((v) => !v)}
              className="h-11 rounded-xl text-xs font-medium px-3.5 whitespace-nowrap"
            >
              <Radio className="w-3.5 h-3.5 mr-1.5 text-[#1877F2]" />
              {showLiveEmbed ? "Ocultar widget" : "Widget en vivo"}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

/**
 * Rich authentic Instagram Profile Preview Card ("Viñeta de Instagram") bound directly
 * to the configured Instagram URL, featuring gradient story ring, 3-tile travel gallery,
 * QR code, and optional official Instagram embed toggle.
 */
export function InstagramProfileCard({
  profile,
  logoUrl,
  brandName = "YO TE LLEVO",
}: SocialBrandCardProps) {
  const [showLiveEmbed, setShowLiveEmbed] = useState(false);
  const avatarSrc = logoUrl ? getDisplayUrl(logoUrl) : DEFAULT_AVATAR;

  const previewTiles = [
    { src: "/api/assets/travel/cat-nacional.jpg", alt: "Destinos nacionales por Argentina" },
    { src: "/api/assets/travel/cat-miniturismo.jpg", alt: "Escapadas de miniturismo" },
    { src: "/api/assets/travel/cat-internacional.jpg", alt: "Viajes internacionales y playas" },
  ];

  return (
    <article
      data-social-card="instagram"
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm hover:shadow-lg hover:border-pink-500/40 transition-all duration-300"
    >
      {/* Subtle signature top Instagram gradient bar */}
      <div className="h-1.5 w-full bg-gradient-to-r from-amber-400 via-rose-500 to-fuchsia-600" />

      <div className="flex-1 flex flex-col justify-between p-5">
        <div>
          {/* Instagram Profile Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              {/* Iconic Instagram Story Gradient Ring */}
              <a
                href={profile.href}
                target="_blank"
                rel="noopener noreferrer"
                className="relative h-16 w-16 rounded-full p-[2.5px] bg-gradient-to-tr from-amber-400 via-rose-500 to-fuchsia-600 shrink-0 shadow-sm transition-transform duration-200 group-hover:scale-105"
                aria-label={`Ver perfil de Instagram ${profile.handle}`}
              >
                <div className="h-full w-full rounded-full border-2 border-card bg-slate-900 overflow-hidden">
                  <Image
                    src={avatarSrc}
                    alt={`Logo de ${brandName} en Instagram`}
                    width={64}
                    height={64}
                    className="h-full w-full object-cover"
                  />
                </div>
              </a>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="font-headline font-bold text-base text-foreground truncate">
                    {profile.handle}
                  </h3>
                  <InstagramGlyph className="w-4 h-4 text-rose-500 shrink-0" />
                </div>
                <p className="text-xs font-medium text-muted-foreground truncate">
                  {brandName} · Turismo y Experiencias
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Reels de salidas · Historias en vivo · Cupos diarios
                </p>
              </div>
            </div>

            {/* QR Code Popover */}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 rounded-xl text-muted-foreground hover:text-rose-500 shrink-0"
                  title="Ver código QR de Instagram"
                  aria-label="Ver código QR de Instagram"
                >
                  <QrCode className="w-4 h-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-3.5 rounded-xl text-center space-y-2">
                <Image
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(profile.href)}`}
                  alt="Código QR para abrir Instagram"
                  width={160}
                  height={160}
                  className="rounded-lg"
                />
                <p className="text-[11px] font-medium text-muted-foreground">
                  Escaneá para abrir Instagram
                </p>
              </PopoverContent>
            </Popover>
          </div>

          {/* 3-Photo Mini Instagram Grid Preview */}
          {!showLiveEmbed ? (
            <a
              href={profile.href}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl overflow-hidden"
            >
              {previewTiles.map((tile) => (
                <div key={tile.src} className="relative aspect-[4/3] overflow-hidden bg-muted">
                  <img
                    src={tile.src}
                    alt={tile.alt}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
              ))}
            </a>
          ) : (
            profile.embedUrl && (
              <div className="mt-4 overflow-hidden rounded-xl border border-border/80 bg-muted/30">
                <iframe
                  src={profile.embedUrl}
                  title={`Perfil en vivo de Instagram ${profile.handle}`}
                  className="w-full h-[220px] border-0"
                  loading="lazy"
                />
              </div>
            )
          )}
        </div>

        {/* Actions */}
        <div className="mt-5 pt-4 border-t border-border/60 flex flex-wrap items-center gap-2.5">
          <Button
            asChild
            className="flex-1 min-w-[160px] h-11 rounded-xl bg-gradient-to-r from-rose-500 via-pink-600 to-fuchsia-600 hover:opacity-95 text-white font-semibold shadow-sm border-0"
          >
            <a href={profile.href} target="_blank" rel="noopener noreferrer">
              <InstagramGlyph className="w-4 h-4 mr-2" />
              <span>Seguir en Instagram</span>
              <ExternalLink className="w-3.5 h-3.5 ml-1.5 opacity-85" />
            </a>
          </Button>

          {profile.embedUrl && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowLiveEmbed((v) => !v)}
              className="h-11 rounded-xl text-xs font-medium px-3.5 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 mr-1.5 text-rose-500" />
              {showLiveEmbed ? "Ver galería" : "Vista en vivo"}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

/**
 * Compact sleek strip for extra configured social networks (TikTok, YouTube, WhatsApp Channel).
 */
export function ExtraSocialLinksRow({
  profiles,
}: {
  profiles: ParsedSocialProfile[];
}) {
  if (profiles.length === 0) return null;

  const meta: Record<
    string,
    { label: string; icon: React.ElementType; accent: string }
  > = {
    tiktok: {
      label: "TikTok",
      icon: Music2,
      accent: "text-foreground",
    },
    youtube: {
      label: "YouTube",
      icon: PlayCircle,
      accent: "text-red-600 dark:text-red-400",
    },
    whatsappChannel: {
      label: "Canal de WhatsApp",
      icon: MessageCircle,
      accent: "text-emerald-600 dark:text-emerald-400",
    },
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      {profiles.map((p) => {
        const info = meta[p.platform];
        if (!info) return null;
        const Icon = info.icon;
        return (
          <a
            key={p.platform}
            href={p.href}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              "group flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-card px-4 py-3 hover:border-primary/40 hover:shadow-sm transition-all"
            )}
          >
            <div className="flex items-center gap-3 min-w-0">
              <Icon className={cn("w-5 h-5 shrink-0", info.accent)} />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground">{info.label}</p>
                <p className="text-xs text-muted-foreground truncate">{p.handle}</p>
              </div>
            </div>
            <ExternalLink className="w-3.5 h-3.5 text-muted-foreground group-hover:text-primary shrink-0" />
          </a>
        );
      })}
    </div>
  );
}

"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Radio,
  Sparkles,
} from "lucide-react";
import type { GeneralSettings } from "@/lib/types";
import {
  buildMapLocation,
  parseSocialProfile,
  type ParsedSocialProfile,
} from "@/lib/contact-utils";
import { cn, getDisplayUrl } from "@/lib/utils";

const DEFAULT_AVATAR = "https://placehold.co/64x64/E95289/FFFFFF.png?text=YTL";

function FacebookMiniGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M22.675 0H1.325C.593 0 0 .593 0 1.325v21.351C0 23.407.593 24 1.325 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116c.73 0 1.323-.593 1.323-1.325V1.325C24 .593 23.407 0 22.675 0z" />
    </svg>
  );
}

function InstagramMiniGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
    </svg>
  );
}

interface ValiCompactContactCardProps {
  settings: GeneralSettings | null;
  logoUrl?: string | null;
  isOutOfHours?: boolean;
  hoursLabel?: string | null;
  onNavigate?: () => void;
}

/**
 * Compact version of `/contact` designed to fit cleanly inside Vali's chat drawer.
 * Includes direct contact links plus expandable inline previews for Facebook,
 * Instagram, and the agency office map.
 */
export function ValiCompactContactCard({
  settings,
  logoUrl,
  isOutOfHours = false,
  hoursLabel,
  onNavigate,
}: ValiCompactContactCardProps) {
  const [expandedFb, setExpandedFb] = useState(false);
  const [expandedIg, setExpandedIg] = useState(false);
  const [expandedMap, setExpandedMap] = useState(false);

  const brandName = "YO TE LLEVO";
  const contact = settings?.contact;
  const avatarSrc = logoUrl ? getDisplayUrl(logoUrl) : DEFAULT_AVATAR;

  const whatsappDigits = (
    settings?.whatsappApiConfig?.displayPhoneNumber ||
    settings?.mainWhatsappNumber ||
    contact?.phone ||
    ""
  ).replace(/\D/g, "");
  const whatsappUrl = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
        "¡Hola! Les escribo desde el chat de Vali en la web."
      )}`
    : null;

  const facebookProfile = useMemo(
    () => parseSocialProfile("facebook", contact?.facebook, brandName),
    [contact?.facebook]
  );
  const instagramProfile = useMemo(
    () => parseSocialProfile("instagram", contact?.instagram, brandName),
    [contact?.instagram]
  );
  const extraSocials = useMemo(
    () =>
      [
        { profile: parseSocialProfile("tiktok", contact?.tiktok, brandName), label: "TikTok" },
        { profile: parseSocialProfile("youtube", contact?.youtube, brandName), label: "YouTube" },
        {
          profile: parseSocialProfile("whatsappChannel", contact?.whatsappChannel, brandName),
          label: "Canal WA",
        },
      ].filter((item): item is { profile: ParsedSocialProfile; label: string } =>
        Boolean(item.profile)
      ),
    [contact?.tiktok, contact?.youtube, contact?.whatsappChannel]
  );

  const officeMap = useMemo(
    () =>
      buildMapLocation({
        address: contact?.address,
        addressLink: contact?.addressLink,
      }),
    [contact?.address, contact?.addressLink]
  );

  const effectiveHours = hoursLabel || contact?.hours || "";

  return (
    <div
      data-vali-compact-contact="1"
      className="w-full max-w-[96%] rounded-xl border border-border/80 bg-card p-3 space-y-2.5 shadow-sm"
    >
      {/* Header / Business hours notice */}
      <div className="flex items-start justify-between gap-2 border-b border-border/60 pb-2">
        <div className="min-w-0 space-y-0.5">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
              isOutOfHours
                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30"
                : "bg-primary/10 text-primary border border-primary/25"
            )}
          >
            <Clock className="w-2.5 h-2.5 shrink-0" />
            {isOutOfHours ? "Fuera de horario laboral" : "Canales oficiales"}
          </span>
          {effectiveHours && (
            <p className="text-[10px] text-muted-foreground leading-snug pt-0.5">
              Horario: {effectiveHours}
            </p>
          )}
        </div>
      </div>

      {/* Direct Channels Grid */}
      {(whatsappUrl || contact?.phone || contact?.email || officeMap) && (
        <div className="grid grid-cols-2 gap-1.5">
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 transition-colors min-w-0"
            >
              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">WhatsApp</span>
              <ExternalLink className="w-2.5 h-2.5 shrink-0 ml-auto opacity-75" />
            </a>
          )}
          {contact?.phone && (
            <a
              href={`tel:${contact.phone}`}
              className="flex items-center gap-1.5 rounded-lg border border-border/80 bg-background hover:border-primary/50 hover:text-primary px-2.5 py-2 text-[11px] font-semibold text-foreground transition-colors min-w-0"
            >
              <Phone className="w-3.5 h-3.5 shrink-0 text-primary" />
              <span className="truncate">{contact.phone}</span>
            </a>
          )}
          {contact?.email && (
            <a
              href={`mailto:${contact.email}`}
              className="col-span-2 flex items-center gap-1.5 rounded-lg border border-border/80 bg-background hover:border-primary/50 hover:text-primary px-2.5 py-1.5 text-[11px] font-medium text-foreground transition-colors min-w-0"
            >
              <Mail className="w-3.5 h-3.5 shrink-0 text-primary" />
              <span className="truncate">{contact.email}</span>
            </a>
          )}
          {officeMap && (
            <div className="col-span-2 rounded-lg border border-border/80 bg-background px-2.5 py-1.5 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 shrink-0 text-primary" />
                <a
                  href={officeMap.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-medium text-foreground hover:text-primary truncate flex-1"
                >
                  {officeMap.address}
                </a>
                <button
                  type="button"
                  onClick={() => setExpandedMap((v) => !v)}
                  className="shrink-0 inline-flex items-center gap-0.5 text-[10px] font-semibold text-primary hover:underline"
                >
                  {expandedMap ? "Ocultar" : "Mapa"}
                  {expandedMap ? (
                    <ChevronUp className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </button>
              </div>
              {expandedMap && (
                <div className="overflow-hidden rounded-lg border border-border/70">
                  <iframe
                    src={officeMap.embedMapUrl}
                    title={`Mapa de ${brandName}`}
                    className="w-full h-[140px] border-0"
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Compact Facebook Card (Direct link + Expandable inline preview) */}
      {facebookProfile && (
        <div
          data-vali-social-card="facebook"
          className="overflow-hidden rounded-xl border border-[#1877F2]/30 bg-background"
        >
          <div className="flex items-center gap-2 p-2">
            <div className="relative h-8 w-8 rounded-full border border-[#1877F2] overflow-hidden shrink-0 bg-slate-900">
              <Image
                src={avatarSrc}
                alt={`Facebook ${brandName}`}
                width={32}
                height={32}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold text-foreground truncate flex items-center gap-1">
                <FacebookMiniGlyph className="w-3 h-3 text-[#1877F2] shrink-0" />
                <span>{brandName} · Facebook</span>
              </p>
              <p className="text-[10px] text-muted-foreground truncate">
                {facebookProfile.handle}
              </p>
            </div>
          </div>

          {expandedFb && (
            <div className="px-2 pb-2 space-y-1.5">
              <div className="relative h-16 w-full overflow-hidden rounded-lg bg-slate-900">
                <img
                  src="/api/assets/travel/hero-horizon.jpg"
                  alt={`Portada de Facebook ${brandName}`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover opacity-85"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-[#1877F2]/25" />
                <p className="absolute bottom-1.5 left-2 right-2 text-[10px] text-white/95 font-medium truncate">
                  Salidas grupales, sorteos y álbumes de viajeros
                </p>
              </div>
              {facebookProfile.embedUrl && (
                <div className="overflow-hidden rounded-lg border border-border/70 bg-muted/20">
                  <iframe
                    src={facebookProfile.embedUrl}
                    title={`Vista previa de Facebook de ${brandName}`}
                    className="w-full h-[132px] border-0"
                    loading="lazy"
                    allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
                  />
                </div>
              )}
            </div>
          )}

          <div className="px-2 pb-2 flex items-center gap-1.5">
            <a
              href={facebookProfile.href}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-1.5 h-7 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-[11px] font-semibold transition-colors"
            >
              <FacebookMiniGlyph className="w-3 h-3" />
              <span>Ir a Facebook</span>
              <ExternalLink className="w-2.5 h-2.5 opacity-85" />
            </a>
            <button
              type="button"
              onClick={() => setExpandedFb((v) => !v)}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-border/80 bg-card hover:border-[#1877F2]/50 text-[10px] font-semibold text-foreground transition-colors whitespace-nowrap"
            >
              <Radio className="w-3 h-3 text-[#1877F2]" />
              <span>{expandedFb ? "Ocultar" : "Expandir"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Compact Instagram Card (Direct link + Expandable inline preview) */}
      {instagramProfile && (
        <div
          data-vali-social-card="instagram"
          className="overflow-hidden rounded-xl border border-rose-500/30 bg-background"
        >
          <div className="h-1 w-full bg-gradient-to-r from-amber-400 via-rose-500 to-fuchsia-600" />
          <div className="flex items-center gap-2 p-2">
            <div className="h-8 w-8 rounded-full p-[1.5px] bg-gradient-to-tr from-amber-400 via-rose-500 to-fuchsia-600 shrink-0">
              <div className="h-full w-full rounded-full overflow-hidden border border-card bg-slate-900">
                <Image
                  src={avatarSrc}
                  alt={`Instagram ${brandName}`}
                  width={30}
                  height={30}
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold text-foreground truncate flex items-center gap-1">
                <InstagramMiniGlyph className="w-3 h-3 text-rose-500 shrink-0" />
                <span>{instagramProfile.handle}</span>
              </p>
              <p className="text-[10px] text-muted-foreground truncate">
                {brandName} · Reels y salidas
              </p>
            </div>
          </div>

          {expandedIg && (
            <div className="px-2 pb-2 space-y-1.5">
              <div className="grid grid-cols-3 gap-1 rounded-lg overflow-hidden">
                {[
                  { src: "/api/assets/travel/cat-nacional.jpg", alt: "Destinos nacionales" },
                  { src: "/api/assets/travel/cat-miniturismo.jpg", alt: "Miniturismo" },
                  { src: "/api/assets/travel/cat-internacional.jpg", alt: "Internacionales" },
                ].map((tile) => (
                  <div key={tile.src} className="relative aspect-[4/3] bg-muted overflow-hidden">
                    <img
                      src={tile.src}
                      alt={tile.alt}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                ))}
              </div>
              {instagramProfile.embedUrl && (
                <div className="overflow-hidden rounded-lg border border-border/70 bg-muted/20">
                  <iframe
                    src={instagramProfile.embedUrl}
                    title={`Vista previa de Instagram ${instagramProfile.handle}`}
                    className="w-full h-[210px] border-0"
                    loading="lazy"
                  />
                </div>
              )}
            </div>
          )}

          <div className="px-2 pb-2 flex items-center gap-1.5">
            <a
              href={instagramProfile.href}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-1.5 h-7 rounded-lg bg-gradient-to-r from-rose-500 via-pink-600 to-fuchsia-600 hover:opacity-95 text-white text-[11px] font-semibold transition-opacity"
            >
              <InstagramMiniGlyph className="w-3 h-3" />
              <span>Ir a Instagram</span>
              <ExternalLink className="w-2.5 h-2.5 opacity-85" />
            </a>
            <button
              type="button"
              onClick={() => setExpandedIg((v) => !v)}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-border/80 bg-card hover:border-rose-500/50 text-[10px] font-semibold text-foreground transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3 text-rose-500" />
              <span>{expandedIg ? "Ocultar" : "Expandir"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Extra social pills */}
      {extraSocials.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {extraSocials.map(({ profile, label }) => (
            <a
              key={profile.href}
              href={profile.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border/80 bg-background hover:border-primary/50 hover:text-primary text-[10px] font-semibold text-foreground transition-colors"
            >
              <span>{label}</span>
              <ExternalLink className="w-2.5 h-2.5 opacity-70" />
            </a>
          ))}
        </div>
      )}

      {/* Footer link to full /contact */}
      <div className="pt-1 border-t border-border/60 flex justify-end">
        <Link
          href="/contact"
          onClick={onNavigate}
          className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline"
        >
          <span>Ver sección completa de Contacto</span>
          <ArrowRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
}

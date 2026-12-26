"use client";

import React, { useState } from "react";
import Image from "next/image";
import {
  Check,
  Clock,
  Compass,
  Copy,
  MapPin,
  Navigation,
  QrCode,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { ParsedMapLocation } from "@/lib/contact-utils";
import { cn } from "@/lib/utils";

interface ContactOfficeMapCardProps {
  location: ParsedMapLocation;
  hours?: string;
  legajoEvyt?: string;
  brandName?: string;
}

export function ContactOfficeMapCard({
  location,
  hours,
  legajoEvyt,
  brandName = "YO TE LLEVO",
}: ContactOfficeMapCardProps) {
  const [mapMode, setMapMode] = useState<"map" | "satellite">("map");
  const [copied, setCopied] = useState(false);

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(location.address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Fallback for restricted iframe clipboard permissions
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  };

  const activeIframeSrc =
    mapMode === "satellite" ? location.embedSatelliteUrl : location.embedMapUrl;

  return (
    <section
      data-contact-office-map="true"
      className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left: Interactive Live Map Stage with Map / Satellite switcher */}
        <div className="lg:col-span-7 relative min-h-[300px] sm:min-h-[360px] bg-muted">
          <iframe
            key={activeIframeSrc}
            src={activeIframeSrc}
            title={`Mapa interactivo de la oficina de ${brandName}`}
            className="absolute inset-0 h-full w-full border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
          />

          {/* Floating Map / Satellite segmented toggle (top-right, clear of Google Maps place card & zoom controls) */}
          <div className="absolute top-3.5 right-3.5 z-10 inline-flex items-center rounded-xl border border-border/80 bg-card/95 backdrop-blur-md p-1 shadow-md">
            <button
              type="button"
              onClick={() => setMapMode("map")}
              className={cn(
                "px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap",
                mapMode === "map"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Mapa
            </button>
            <button
              type="button"
              onClick={() => setMapMode("satellite")}
              className={cn(
                "px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap",
                mapMode === "satellite"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Satélite
            </button>
          </div>
        </div>

        {/* Right: Arrival Details, Copy Address, Google Maps Directions, Waze & GPS QR */}
        <div className="lg:col-span-5 flex flex-col justify-between p-6 sm:p-8 border-t lg:border-t-0 lg:border-l border-border/70">
          <div className="space-y-5">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold tracking-wider text-primary">
                Nuestra oficina
              </p>
              <h2 className="text-2xl font-headline font-bold tracking-tight text-foreground">
                Vení a planear tu próximo viaje
              </h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Podés acercarte personalmente para asesorarte sobre salidas, señas, medios de pago y documentación.
              </p>
            </div>

            <div className="space-y-3.5 pt-2 border-t border-border/60">
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-muted-foreground">Dirección</p>
                  <p className="text-sm font-semibold text-foreground leading-snug mt-0.5">
                    {location.address}
                  </p>
                </div>
              </div>

              {hours && (
                <div className="flex items-start gap-3">
                  <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-muted-foreground">Horario de atención</p>
                    <p className="text-sm font-semibold text-foreground leading-snug mt-0.5">
                      {hours}
                    </p>
                  </div>
                </div>
              )}

              {legajoEvyt && (
                <div className="flex items-start gap-3">
                  <div className="h-9 w-9 rounded-xl bg-emerald-600/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-muted-foreground">Agencia habilitada</p>
                    <p className="text-sm font-semibold text-foreground leading-snug mt-0.5">
                      {legajoEvyt}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Interactive GPS & Copy Actions */}
          <div className="mt-6 pt-5 border-t border-border/60 space-y-2.5">
            <Button
              asChild
              className="w-full h-11 rounded-xl font-semibold shadow-sm"
            >
              <a
                href={location.directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Navigation className="w-4 h-4 mr-2" />
                <span>Cómo llegar en Google Maps</span>
              </a>
            </Button>

            <div className="grid grid-cols-2 gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={handleCopyAddress}
                className="h-10 rounded-xl text-xs font-semibold"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-600" />
                    <span>¡Copiada!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 mr-1.5" />
                    <span>Copiar dirección</span>
                  </>
                )}
              </Button>

              <Button
                asChild
                variant="outline"
                className="h-10 rounded-xl text-xs font-semibold"
              >
                <a
                  href={location.wazeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Compass className="w-3.5 h-3.5 mr-1.5 text-sky-600 dark:text-sky-400" />
                  <span>Abrir en Waze</span>
                </a>
              </Button>
            </div>

            {/* Scannable GPS QR for desktop users heading out with their phone */}
            <div className="flex justify-center pt-1">
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-primary transition-colors py-1"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Escanear QR para llevar la ruta en tu celular</span>
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-3.5 rounded-xl text-center space-y-2">
                  <Image
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=164x164&data=${encodeURIComponent(location.directionsUrl)}`}
                    alt="Código QR con ruta GPS a nuestra oficina"
                    width={164}
                    height={164}
                    className="rounded-lg"
                  />
                  <p className="text-[11px] font-medium text-muted-foreground max-w-[164px]">
                    Escaneá con tu cámara para abrir el GPS directo a la oficina
                  </p>
                </PopoverContent>
              </Popover>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

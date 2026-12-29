"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Card, CardContent } from "@/components/ui/card";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  Globe,
  Headphones,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  PhoneCall,
  QrCode,
  Send,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import type { GeneralSettings, Tour } from "@/lib/types";
import {
  getAllFromCollection_client,
  getCachedDocSync,
  getDocumentById,
} from "@/lib/firestore-services";
import {
  getCachedPublicCatalogSync,
  getPublicCatalog,
  hydrateCatalogTours,
  isPublicCatalogConfigured,
} from "@/lib/public-catalog-client";
import { isTourUpcomingArgentina } from "@/lib/chat-utils";
import {
  buildMapLocation,
  parseSocialProfile,
  type ParsedSocialProfile,
} from "@/lib/contact-utils";
import {
  ExtraSocialLinksRow,
  FacebookProfileCard,
  InstagramProfileCard,
} from "@/components/client/contact-social-cards";
import { ContactOfficeMapCard } from "@/components/client/contact-office-map";
import { useAuth } from "@/components/auth/auth-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";

function DirectChannelCard({
  icon: Icon,
  label,
  value,
  sublabel,
  href,
  copyValue,
  qrUrl,
  accentClass = "bg-primary/10 text-primary",
}: {
  icon: React.ElementType;
  label: string;
  value?: string;
  sublabel?: string;
  href?: string;
  copyValue?: string;
  qrUrl?: string;
  accentClass?: string;
}) {
  const [copied, setCopied] = useState(false);

  if (!value) return null;

  const handleCopy = async () => {
    if (!copyValue) return;
    try {
      await navigator.clipboard.writeText(copyValue);
    } catch {}
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div data-vali-hide-target="true" className="group flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-5 shadow-sm hover:border-primary/40 hover:shadow-md transition-all duration-200">
      <div className="flex items-start justify-between gap-3">
        <div
          className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${accentClass}`}
        >
          <Icon className="w-5 h-5" />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {copyValue && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleCopy}
              className="h-8 w-8 rounded-lg text-muted-foreground hover:text-primary"
              title={`Copiar ${label}`}
              aria-label={`Copiar ${label}`}
            >
              {copied ? (
                <Check className="w-4 h-4 text-emerald-600" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </Button>
          )}
          {qrUrl && (
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-lg text-muted-foreground hover:text-primary"
                  title={`Ver código QR de ${label}`}
                  aria-label={`Ver código QR de ${label}`}
                >
                  <QrCode className="w-4 h-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-3.5 rounded-xl text-center space-y-2">
                <Image
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=156x156&data=${encodeURIComponent(qrUrl)}`}
                  alt={`QR para ${label}`}
                  width={156}
                  height={156}
                  className="rounded-lg"
                />
                <p className="text-[11px] font-medium text-muted-foreground">
                  Escaneá para abrir {label}
                </p>
              </PopoverContent>
            </Popover>
          )}
        </div>
      </div>

      <div className="mt-4 space-y-1 min-w-0">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        {href ? (
          <a
            href={href}
            target={href.startsWith("http") ? "_blank" : undefined}
            rel={href.startsWith("http") ? "noopener noreferrer" : undefined}
            className="block font-semibold text-base text-foreground hover:text-primary transition-colors break-words"
          >
            {value}
          </a>
        ) : (
          <p className="font-semibold text-base text-foreground break-words">{value}</p>
        )}
        {sublabel && (
          <p className="text-xs text-muted-foreground leading-relaxed">{sublabel}</p>
        )}
      </div>
    </div>
  );
}

export default function ContactPage() {
  const { logoUrl } = useAuth();
  const [settings, setSettings] = useState<GeneralSettings | null>(null);
  const [publicTours, setPublicTours] = useState<Tour[]>([]);
  const [selectedTourId, setSelectedTourId] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [waSending, setWaSending] = useState(false);
  const [waDelivered, setWaDelivered] = useState<string | null>(null);
  const [waFallbackUrl, setWaFallbackUrl] = useState<string | null>(null);
  const [waError, setWaError] = useState<string | null>(null);

  useEffect(() => {
    const applyUpcoming = (allTours: Tour[]) => {
      const upcoming = allTours
        .filter((t) => t.isPublic === true && isTourUpcomingArgentina(t.date))
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      setPublicTours(upcoming);
      if (upcoming.length > 0) {
        setSelectedTourId((prev) => prev || upcoming[0].id);
      }
    };

    if (isPublicCatalogConfigured()) {
      const cachedCatalog = getCachedPublicCatalogSync();
      if (cachedCatalog) {
        if (cachedCatalog.settings?.general) setSettings(cachedCatalog.settings.general);
        applyUpcoming(hydrateCatalogTours(cachedCatalog.tours));
      }
      getPublicCatalog().then(async (catalog) => {
        if (catalog) {
          if (catalog.settings?.general) setSettings(catalog.settings.general);
          applyUpcoming(hydrateCatalogTours(catalog.tours));
          return;
        }
        const [storedSettings, allTours] = await Promise.all([
          getDocumentById<GeneralSettings>("settings", "general"),
          getAllFromCollection_client<Tour>("tours"),
        ]);
        if (storedSettings) setSettings(storedSettings);
        applyUpcoming(allTours);
      });
      return;
    }

    const cached = getCachedDocSync<GeneralSettings>("settings", "general");
    if (cached) {
      setSettings(cached);
    }
    const fetchData = async () => {
      const [storedSettings, allTours] = await Promise.all([
        getDocumentById<GeneralSettings>("settings", "general"),
        getAllFromCollection_client<Tour>("tours"),
      ]);
      if (storedSettings) {
        setSettings(storedSettings);
      }
      applyUpcoming(allTours);
    };
    fetchData();
  }, []);

  const contact = settings?.contact;
  const brandName = "YO TE LLEVO";
  const whatsappNumber = (
    settings?.whatsappApiConfig?.displayPhoneNumber ||
    settings?.mainWhatsappNumber ||
    contact?.phone ||
    ""
  ).replace(/\D/g, "");
  const whatsappLink = whatsappNumber ? `https://wa.me/${whatsappNumber}` : undefined;
  const emergencyDigits = (contact?.emergencyPhone || "").replace(/\D/g, "");
  const emergencyLink = emergencyDigits ? `tel:+${emergencyDigits}` : undefined;

  const facebookProfile = useMemo(
    () => parseSocialProfile("facebook", contact?.facebook, brandName),
    [contact?.facebook]
  );
  const instagramProfile = useMemo(
    () => parseSocialProfile("instagram", contact?.instagram, brandName),
    [contact?.instagram]
  );
  const extraSocialProfiles = useMemo(() => {
    return [
      parseSocialProfile("tiktok", contact?.tiktok, brandName),
      parseSocialProfile("youtube", contact?.youtube, brandName),
      parseSocialProfile("whatsappChannel", contact?.whatsappChannel, brandName),
    ].filter((p): p is ParsedSocialProfile => Boolean(p));
  }, [contact?.tiktok, contact?.youtube, contact?.whatsappChannel]);

  const officeLocation = useMemo(
    () =>
      buildMapLocation({
        address: contact?.address,
        addressLink: contact?.addressLink,
      }),
    [contact?.address, contact?.addressLink]
  );

  const hasSocialSection = Boolean(
    facebookProfile || instagramProfile || extraSocialProfiles.length > 0
  );

  const handleRequestTripInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTourId || !clientPhone.trim()) return;
    setWaSending(true);
    setWaDelivered(null);
    setWaFallbackUrl(null);
    setWaError(null);
    try {
      const res = await fetch("/api/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "trip_info_request",
          tourId: selectedTourId,
          phone: clientPhone.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setWaDelivered(data.destination || "el viaje seleccionado");
      } else if (data.code === "NOT_CONFIGURED" && data.fallbackUrl) {
        setWaFallbackUrl(data.fallbackUrl);
      } else {
        setWaError(data.error || "No pudimos enviar la información en este momento.");
        if (data.fallbackUrl) setWaFallbackUrl(data.fallbackUrl);
      }
    } catch {
      setWaError("No pudimos conectar con el servidor. Intentá nuevamente.");
    } finally {
      setWaSending(false);
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-background">
      <SiteHeader />

      <main className="flex-1">
        {/* Atmospheric Editorial Contact Hero (pairs cleanly with adaptive dark-glass header) */}
        <section
          data-vali-section="hero"
          data-header-surface="dark"
          className="relative overflow-hidden bg-slate-950 text-white pt-24 pb-14 md:pt-28 md:pb-16"
        >
          <img
            src="/api/assets/travel/hero-horizon.jpg"
            alt="Horizonte patagónico al atardecer"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-br from-slate-950/90 via-slate-950/80 to-slate-900/70" />

          <div className="container relative z-10">
            <div className="max-w-5xl mx-auto flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="space-y-3 max-w-2xl">
                <p className="text-xs font-semibold tracking-wider text-rose-300">
                  Atención personalizada al viajero
                </p>
                <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold font-headline tracking-tight text-balance">
                  Estamos para acompañarte en cada viaje
                </h1>
                <p className="text-sm sm:text-base text-white/80 leading-relaxed max-w-xl">
                  ¿Tenés dudas sobre fechas de salida, formas de pago o puntos de embarque? Comunicate por el canal que te resulte más cómodo o pasá a visitarnos.
                </p>

                {(contact?.hours || contact?.legajoEvyt) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-white/75">
                    {contact?.hours && (
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                        {contact.hours}
                      </span>
                    )}
                    {contact?.hours && contact?.legajoEvyt && (
                      <span aria-hidden="true">·</span>
                    )}
                    {contact?.legajoEvyt && (
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                        {contact.legajoEvyt}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {whatsappLink && (
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <Button
                    asChild
                    className="h-12 px-6 rounded-xl font-semibold shadow-lg ytl-btn-shine"
                  >
                    <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
                      <MessageSquare className="w-4 h-4 mr-2" />
                      Escribir por WhatsApp
                    </a>
                  </Button>
                </div>
              )}
            </div>
          </div>
        </section>

        <div className="container py-10 md:py-14">
          <div className="max-w-5xl mx-auto space-y-12">
            {/* 1. Direct Contact Channels */}
            <section data-vali-section="contact" className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div>
                  <h2 className="text-2xl font-headline font-bold tracking-tight text-foreground">
                    Canales de contacto directo
                  </h2>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    Tocá cualquier canal para comunicarte, copiar el dato o escanear el código QR.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <DirectChannelCard
                  icon={MessageSquare}
                  label="WhatsApp oficial"
                  value={contact?.phone || (whatsappNumber ? `+${whatsappNumber}` : undefined)}
                  sublabel="Consultas de salidas, tarifas y reservas"
                  href={whatsappLink}
                  copyValue={contact?.phone || whatsappNumber}
                  qrUrl={whatsappLink}
                  accentClass="bg-emerald-600/10 text-emerald-700 dark:text-emerald-400"
                />
                <DirectChannelCard
                  icon={Mail}
                  label="Correo electrónico"
                  value={contact?.email}
                  sublabel="Consultas generales y comprobantes"
                  href={contact?.email ? `mailto:${contact.email}` : undefined}
                  copyValue={contact?.email}
                />
                <DirectChannelCard
                  icon={Clock}
                  label="Horario de atención"
                  value={contact?.hours}
                  sublabel="Atención en oficina y canales digitales"
                />
                {contact?.emergencyPhone && (
                  <DirectChannelCard
                    icon={PhoneCall}
                    label="Emergencias 24 hs en viaje"
                    value={contact.emergencyPhone}
                    sublabel="Línea exclusiva para pasajeros en ruta"
                    href={emergencyLink}
                    copyValue={contact.emergencyPhone}
                    accentClass="bg-rose-600/10 text-rose-700 dark:text-rose-400"
                  />
                )}
                {contact?.supportEmail && (
                  <DirectChannelCard
                    icon={Headphones}
                    label="Soporte y postventa"
                    value={contact.supportEmail}
                    sublabel="Cambios, vouchers y asistencia"
                    href={`mailto:${contact.supportEmail}`}
                    copyValue={contact.supportEmail}
                  />
                )}
              </div>
            </section>

            {/* 2. Social Media Rich Preview Cards ("Viñetas" de Facebook e Instagram) */}
            {hasSocialSection && (
              <section data-vali-section="social" className="space-y-5">
                <div className="space-y-1">
                  <h2 className="text-2xl font-headline font-bold tracking-tight text-foreground">
                    Seguinos en nuestras redes
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Mirá fotos reales de nuestros grupos, salidas recién publicadas y promociones del día.
                  </p>
                </div>

                {(facebookProfile || instagramProfile) && (
                  <div
                    className={
                      facebookProfile && instagramProfile
                        ? "grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch"
                        : "grid grid-cols-1 max-w-xl"
                    }
                  >
                    {facebookProfile && (
                      <FacebookProfileCard
                        profile={facebookProfile}
                        logoUrl={logoUrl}
                        brandName={brandName}
                      />
                    )}
                    {instagramProfile && (
                      <InstagramProfileCard
                        profile={instagramProfile}
                        logoUrl={logoUrl}
                        brandName={brandName}
                      />
                    )}
                  </div>
                )}

                <ExtraSocialLinksRow profiles={extraSocialProfiles} />
              </section>
            )}

            {/* 3. Interactive Office Map & Directions Experience */}
            {officeLocation && (
              <section data-vali-section="office" className="space-y-4">
                <ContactOfficeMapCard
                  location={officeLocation}
                  hours={contact?.hours}
                  legajoEvyt={contact?.legajoEvyt}
                  brandName={brandName}
                />
              </section>
            )}

            {/* 4. WhatsApp Instant Trip Sheet + How to Book + Explore Categories */}
            <section
              data-vali-section="booking-help"
              className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
            >
              <div className={publicTours.length > 0 ? "lg:col-span-7 space-y-6" : "lg:col-span-7"}>
                {publicTours.length > 0 ? (
                  <Card data-vali-hide-target="true" className="rounded-2xl border-emerald-600/25 bg-card shadow-sm">
                    <CardContent className="p-6 sm:p-7 space-y-4">
                      <div className="flex items-start gap-3">
                        <div className="h-10 w-10 rounded-xl bg-emerald-600/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                          <Smartphone className="w-5 h-5" />
                        </div>
                        <div>
                          <h2 className="text-lg font-bold font-headline">
                            Recibí info de un viaje en tu WhatsApp
                          </h2>
                          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                            Elegí un destino próximo y te enviamos fecha, tarifa, horarios y enlace de reserva automáticamente.
                          </p>
                        </div>
                      </div>

                      <form
                        onSubmit={handleRequestTripInfo}
                        className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1"
                      >
                        <div className="space-y-1.5">
                          <Label className="text-xs">Viaje de interés</Label>
                          <Select value={selectedTourId} onValueChange={setSelectedTourId}>
                            <SelectTrigger className="h-11 rounded-xl">
                              <SelectValue placeholder="Elegí un destino..." />
                            </SelectTrigger>
                            <SelectContent>
                              {publicTours.map((t) => (
                                <SelectItem key={t.id} value={t.id}>
                                  {t.destination} —{" "}
                                  {new Date(t.date).toLocaleDateString("es-AR", {
                                    day: "2-digit",
                                    month: "short",
                                  })}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs">Tu WhatsApp</Label>
                          <Input
                            type="tel"
                            placeholder="Ej: 11 5555-1234"
                            value={clientPhone}
                            onChange={(e) => setClientPhone(e.target.value)}
                            className="h-11 rounded-xl tabular-nums"
                            disabled={waSending}
                          />
                        </div>

                        <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                          <Button
                            type="submit"
                            disabled={waSending || !clientPhone.trim() || !selectedTourId}
                            className="h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                          >
                            {waSending ? (
                              <>
                                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                Enviando ficha…
                              </>
                            ) : (
                              <>
                                <Send className="w-4 h-4 mr-2" />
                                Enviarme info por WhatsApp
                              </>
                            )}
                          </Button>

                          {waDelivered && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="w-4 h-4" />
                              Enviamos la ficha de {waDelivered} a tu WhatsApp.
                            </span>
                          )}

                          {waFallbackUrl && !waError && (
                            <a
                              href={waFallbackUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 underline"
                            >
                              Abrir consulta precargada en WhatsApp
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}

                          {waError && (
                            <span className="text-xs text-destructive">{waError}</span>
                          )}
                        </div>
                      </form>
                    </CardContent>
                  </Card>
                ) : (
                  <Card data-vali-hide-target="true" className="rounded-2xl border-border/80 bg-card shadow-sm">
                    <CardContent className="p-6 sm:p-7 space-y-5">
                      <div className="flex items-center gap-2.5 text-primary">
                        <ShieldCheck className="w-5 h-5" />
                        <h3 className="font-headline font-bold text-lg text-foreground">
                          ¿Cómo reservar tu lugar?
                        </h3>
                      </div>
                      <ol className="space-y-4 text-sm">
                        <li className="flex items-start gap-3">
                          <span className="h-6 w-6 rounded-lg bg-primary/10 text-primary font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                            1
                          </span>
                          <div>
                            <p className="font-semibold text-foreground">
                              Elegí tu próximo destino
                            </p>
                            <p className="text-muted-foreground text-xs mt-0.5 leading-relaxed">
                              Explorá nuestras salidas de Miniturismo, Nacionales o Internacionales.
                            </p>
                          </div>
                        </li>
                        <li className="flex items-start gap-3">
                          <span className="h-6 w-6 rounded-lg bg-primary/10 text-primary font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                            2
                          </span>
                          <div>
                            <p className="font-semibold text-foreground">
                              Completá los pasajeros online
                            </p>
                            <p className="text-muted-foreground text-xs mt-0.5 leading-relaxed">
                              Ingresá los datos de los viajeros y seleccioná el punto de embarque más cómodo.
                            </p>
                          </div>
                        </li>
                        <li className="flex items-start gap-3">
                          <span className="h-6 w-6 rounded-lg bg-primary/10 text-primary font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                            3
                          </span>
                          <div>
                            <p className="font-semibold text-foreground">
                              Confirmá por WhatsApp con tu seña
                            </p>
                            <p className="text-muted-foreground text-xs mt-0.5 leading-relaxed">
                              Coordinamos el pago y te enviamos tu pase de abordaje digital listo para viajar.
                            </p>
                          </div>
                        </li>
                      </ol>
                    </CardContent>
                  </Card>
                )}
              </div>

              <div className="lg:col-span-5 space-y-6">
                {publicTours.length > 0 && (
                  <Card className="rounded-2xl border-border/80 bg-card shadow-sm">
                    <CardContent className="p-6 sm:p-7 space-y-4">
                      <div className="flex items-center gap-2.5 text-primary">
                        <ShieldCheck className="w-5 h-5" />
                        <h3 className="font-headline font-bold text-lg text-foreground">
                          ¿Cómo reservar tu lugar?
                        </h3>
                      </div>
                      <ol className="space-y-3.5 text-sm">
                        <li className="flex items-start gap-3">
                          <span className="h-6 w-6 rounded-lg bg-primary/10 text-primary font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                            1
                          </span>
                          <div>
                            <p className="font-semibold text-foreground">Elegí tu destino</p>
                            <p className="text-muted-foreground text-xs mt-0.5">
                              Explorá salidas de Miniturismo, Nacionales o Internacionales.
                            </p>
                          </div>
                        </li>
                        <li className="flex items-start gap-3">
                          <span className="h-6 w-6 rounded-lg bg-primary/10 text-primary font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                            2
                          </span>
                          <div>
                            <p className="font-semibold text-foreground">Reservá tus lugares online</p>
                            <p className="text-muted-foreground text-xs mt-0.5">
                              Cargá los viajeros y elegí el punto de embarque más cómodo.
                            </p>
                          </div>
                        </li>
                        <li className="flex items-start gap-3">
                          <span className="h-6 w-6 rounded-lg bg-primary/10 text-primary font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                            3
                          </span>
                          <div>
                            <p className="font-semibold text-foreground">Confirmá con tu seña</p>
                            <p className="text-muted-foreground text-xs mt-0.5">
                              Recibís tu pase de abordaje digital listo para viajar.
                            </p>
                          </div>
                        </li>
                      </ol>
                    </CardContent>
                  </Card>
                )}

                <Card data-vali-hide-target="true" className="rounded-2xl border-border/80 bg-card shadow-sm">
                  <CardContent className="p-6 space-y-3">
                    <p className="text-xs font-semibold tracking-wider text-muted-foreground">
                      Explorar por categoría
                    </p>
                    <div className="grid grid-cols-1 gap-2">
                      {[
                        {
                          href: "/tours?category=miniturismo",
                          label: "Miniturismo y Escapadas",
                          icon: Compass,
                        },
                        {
                          href: "/tours?category=nacional",
                          label: "Viajes Nacionales",
                          icon: MapPin,
                        },
                        {
                          href: "/tours?category=internacional",
                          label: "Destinos Internacionales",
                          icon: Globe,
                        },
                      ].map(({ href, label, icon: Icon }) => (
                        <Link
                          key={href}
                          href={href}
                          prefetch={false}
                          className="flex items-center justify-between p-3 rounded-xl border border-border/70 hover:border-primary/40 hover:bg-muted/40 transition-colors group"
                        >
                          <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-foreground">
                            <Icon className="w-4 h-4 text-primary" />
                            {label}
                          </span>
                          <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                        </Link>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>
            </section>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}

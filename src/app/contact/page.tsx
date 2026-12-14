"use client"

import { useState, useEffect } from "react"
import Image from "next/image"
import Link from "next/link"
import { SiteHeader } from "@/components/site-header"
import { SiteFooter } from "@/components/site-footer"
import { Card, CardContent } from "@/components/ui/card"
import { Mail, MapPinIcon, Clock, Instagram, Facebook, QrCode, MessageSquare, ArrowRight, Compass, MapPin, Globe, ShieldCheck, Smartphone, Send, Loader2, CheckCircle2, ExternalLink } from "lucide-react"
import type { GeneralSettings, Tour } from "@/lib/types"
import { getDocumentById, getCachedDocSync, getAllFromCollection_client } from "@/lib/firestore-services"
import { isTourUpcomingArgentina } from "@/lib/chat-utils"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Button } from "@/components/ui/button"

const ContactItemCard = ({ icon: Icon, label, value, href }: { icon: React.ElementType, label: string, value?: string, href?: string }) => {
    if (!value) return null;

    const isWhatsApp = href && href.includes('wa.me');
    const isSocial = href && (href.includes('instagram') || href.includes('facebook'));

    return (
        <div className="flex items-start gap-4 p-4 rounded-2xl border border-border/70 bg-background/70 hover:border-primary/40 transition-colors">
            <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                <Icon className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
                <div className="flex items-center justify-between gap-2 mt-1">
                    {href ? (
                        <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-sm sm:text-base text-foreground hover:text-primary transition-colors break-all"
                        >
                            {value}
                        </a>
                    ) : (
                        <span className="font-semibold text-sm sm:text-base text-foreground break-all">{value}</span>
                    )}

                    {(isWhatsApp || isSocial) && href && (
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-muted-foreground hover:text-primary shrink-0" title={`Ver código QR de ${label}`}>
                                    <QrCode className="w-4 h-4" />
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-3 rounded-xl">
                                <Image
                                    src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(href)}`}
                                    alt={`QR para ${label}`}
                                    width={150}
                                    height={150}
                                    className="rounded-lg"
                                />
                            </PopoverContent>
                        </Popover>
                    )}
                </div>
            </div>
        </div>
    )
}

export default function ContactPage() {
  const [settings, setSettings] = useState<GeneralSettings | null>(null);
  const [publicTours, setPublicTours] = useState<Tour[]>([]);
  const [selectedTourId, setSelectedTourId] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [waSending, setWaSending] = useState(false);
  const [waDelivered, setWaDelivered] = useState<string | null>(null);
  const [waFallbackUrl, setWaFallbackUrl] = useState<string | null>(null);
  const [waError, setWaError] = useState<string | null>(null);

  useEffect(() => {
    const cached = getCachedDocSync<GeneralSettings>('settings', 'general');
    if (cached) {
        setSettings(cached);
    }
    const fetchData = async () => {
        const [storedSettings, allTours] = await Promise.all([
          getDocumentById<GeneralSettings>('settings', 'general'),
          getAllFromCollection_client<Tour>('tours'),
        ]);
        if (storedSettings) {
            setSettings(storedSettings);
        }
        const upcoming = allTours
          .filter((t) => t.isPublic === true && isTourUpcomingArgentina(t.date))
          .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        setPublicTours(upcoming);
        if (upcoming.length > 0) {
          setSelectedTourId(upcoming[0].id);
        }
    }
    fetchData();
  }, []);

  const contact = settings?.contact;
  const whatsappNumber = (settings?.whatsappApiConfig?.displayPhoneNumber || settings?.mainWhatsappNumber || contact?.phone || '').replace(/\D/g, '');
  const whatsappLink = whatsappNumber ? `https://wa.me/${whatsappNumber}` : undefined;

  const handleRequestTripInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTourId || !clientPhone.trim()) return;
    setWaSending(true);
    setWaDelivered(null);
    setWaFallbackUrl(null);
    setWaError(null);
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'trip_info_request',
          tourId: selectedTourId,
          phone: clientPhone.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setWaDelivered(data.destination || 'el viaje seleccionado');
      } else if (data.code === 'NOT_CONFIGURED' && data.fallbackUrl) {
        setWaFallbackUrl(data.fallbackUrl);
      } else {
        setWaError(data.error || 'No pudimos enviar la información en este momento.');
        if (data.fallbackUrl) setWaFallbackUrl(data.fallbackUrl);
      }
    } catch {
      setWaError('No pudimos conectar con el servidor. Intentá nuevamente.');
    } finally {
      setWaSending(false);
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-background">
      <SiteHeader />
      <main className="flex-1">
        <div className="container py-10 md:py-16">
          <div className="max-w-5xl mx-auto space-y-10">
            {/* Editorial Header */}
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
                ATENCIÓN PERSONALIZADA AL VIAJERO
              </p>
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold font-headline tracking-tight text-foreground">
                Estamos para acompañarte en cada viaje
              </h1>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                ¿Tenés dudas sobre una fecha de salida, formas de pago o puntos de embarque? Escribinos directamente y nuestro equipo te asesora al instante.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Direct Contact Channels + WhatsApp API Trip Info */}
              <div className="lg:col-span-7 space-y-6">
              <Card className="rounded-2xl border-border/80 shadow-sm">
                <CardContent className="p-6 sm:p-8 space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-border/60">
                    <div>
                      <h2 className="text-xl font-bold font-headline">Canales de Contacto Directo</h2>
                      <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                        Tocá cualquier canal para comunicarte o escaneá el código QR.
                      </p>
                    </div>
                    {whatsappLink && (
                      <Button asChild className="rounded-xl font-semibold shadow-sm shrink-0">
                        <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
                          <MessageSquare className="w-4 h-4 mr-2" />
                          Escribir por WhatsApp
                        </a>
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <ContactItemCard icon={MessageSquare} label="WhatsApp Oficial" value={contact?.phone} href={whatsappLink} />
                    <ContactItemCard icon={Clock} label="Horario de Atención" value={contact?.hours} />
                    <ContactItemCard icon={MapPinIcon} label="Nuestra Oficina" value={contact?.address} href={contact?.addressLink} />
                    <ContactItemCard icon={Mail} label="Correo Electrónico" value={contact?.email} href={contact?.email ? `mailto:${contact.email}` : undefined} />
                    <ContactItemCard icon={Instagram} label="Instagram" value={contact?.instagram?.split('?')[0]} href={contact?.instagram} />
                    <ContactItemCard icon={Facebook} label="Facebook" value={contact?.facebook} href={contact?.facebook} />
                  </div>
                </CardContent>
              </Card>

              {publicTours.length > 0 && (
                <Card className="rounded-2xl border-emerald-600/25 bg-card shadow-sm">
                  <CardContent className="p-6 sm:p-7 space-y-4">
                    <div className="flex items-start gap-3">
                      <div className="h-10 w-10 rounded-xl bg-emerald-600/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <Smartphone className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="text-lg font-bold font-headline">Recibí info de un viaje en tu WhatsApp</h2>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                          Elegí un destino próximo y te enviamos fecha, tarifa, horarios y enlace de reserva automáticamente por nuestra API oficial.
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handleRequestTripInfo} className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div className="space-y-1.5">
                        <Label className="text-xs">Viaje de interés</Label>
                        <Select value={selectedTourId} onValueChange={setSelectedTourId}>
                          <SelectTrigger className="rounded-xl">
                            <SelectValue placeholder="Elegí un destino..." />
                          </SelectTrigger>
                          <SelectContent>
                            {publicTours.map((t) => (
                              <SelectItem key={t.id} value={t.id}>
                                {t.destination} — {new Date(t.date).toLocaleDateString('es-AR', { day: '2-digit', month: 'short' })}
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
                          className="rounded-xl tabular-nums"
                          disabled={waSending}
                        />
                      </div>

                      <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                        <Button
                          type="submit"
                          disabled={waSending || !clientPhone.trim() || !selectedTourId}
                          className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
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
                          <span className="text-xs text-destructive">
                            {waError}
                          </span>
                        )}
                      </div>
                    </form>
                  </CardContent>
                </Card>
              )}
              </div>

              {/* Right Column: How to Book & Quick Category Access */}
              <div className="lg:col-span-5 space-y-6">
                <Card className="rounded-2xl border-border/80 bg-card shadow-sm">
                  <CardContent className="p-6 sm:p-7 space-y-5">
                    <div className="flex items-center gap-2.5 text-primary">
                      <ShieldCheck className="w-5 h-5" />
                      <h3 className="font-headline font-bold text-lg text-foreground">¿Cómo reservar tu lugar?</h3>
                    </div>
                    <ol className="space-y-4 text-sm">
                      <li className="flex items-start gap-3">
                        <span className="h-6 w-6 rounded-lg bg-primary/10 text-primary font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 tabular-nums">1</span>
                        <div>
                          <p className="font-semibold text-foreground">Elegí tu próximo destino</p>
                          <p className="text-muted-foreground text-xs mt-0.5 leading-relaxed">
                            Explorá nuestras salidas de Miniturismo, Nacionales o Internacionales.
                          </p>
                        </div>
                      </li>
                      <li className="flex items-start gap-3">
                        <span className="h-6 w-6 rounded-lg bg-primary/10 text-primary font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 tabular-nums">2</span>
                        <div>
                          <p className="font-semibold text-foreground">Completá los pasajeros online</p>
                          <p className="text-muted-foreground text-xs mt-0.5 leading-relaxed">
                            Ingresá los datos de los viajeros y seleccioná el punto de embarque más cómodo.
                          </p>
                        </div>
                      </li>
                      <li className="flex items-start gap-3">
                        <span className="h-6 w-6 rounded-lg bg-primary/10 text-primary font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 tabular-nums">3</span>
                        <div>
                          <p className="font-semibold text-foreground">Confirmá por WhatsApp con tu seña</p>
                          <p className="text-muted-foreground text-xs mt-0.5 leading-relaxed">
                            Coordinamos el pago y te enviamos tu pase de abordaje digital listo para viajar.
                          </p>
                        </div>
                      </li>
                    </ol>
                  </CardContent>
                </Card>

                <Card className="rounded-2xl border-border/80 bg-card shadow-sm">
                  <CardContent className="p-6 space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                      EXPLORAR POR CATEGORÍA
                    </p>
                    <div className="grid grid-cols-1 gap-2">
                      {([
                        { href: '/tours?category=miniturismo', label: 'Miniturismo y Escapadas', icon: Compass },
                        { href: '/tours?category=nacional', label: 'Viajes Nacionales', icon: MapPin },
                        { href: '/tours?category=internacional', label: 'Destinos Internacionales', icon: Globe },
                      ]).map(({ href, label, icon: Icon }) => (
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
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}

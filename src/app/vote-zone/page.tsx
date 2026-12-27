"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/components/auth/auth-provider";
import {
  getAllFromCollection_client,
  getDocumentById,
  saveDocument,
} from "@/lib/firestore-services";
import {
  getPublicCatalog,
  hydrateCatalogTours,
  isPublicCatalogConfigured,
} from "@/lib/public-catalog-client";
import type {
  BoardingPoint,
  GeneralSettings,
  LocationVote,
  Tour,
} from "@/lib/types";
import { normalizeZoneKey } from "@/lib/zone-votes-utils";
import argentinaGeoData from "@/lib/argentina-geo.json";
import { cn } from "@/lib/utils";
import {
  MapPin,
  CheckCircle2,
  Loader2,
  Share2,
  MessageCircle,
  Compass,
  Users,
  Sparkles,
  Copy,
  Check,
  Navigation,
} from "lucide-react";

const OTHER_CITY_VALUE = "__other__";
const VOTED_STORAGE_KEY = "ytl_zone_votes_submitted_v1";

const FREQUENCY_OPTIONS: {
  value: NonNullable<LocationVote["preferredFrequency"]>;
  label: string;
  hint: string;
}[] = [
  { value: "escapada", label: "Escapadas", hint: "Fines de semana o feriados" },
  { value: "vacaciones", label: "Vacaciones", hint: "1 o 2 viajes largos al año" },
  { value: "frecuente", label: "Viajo seguido", hint: "Varias salidas por temporada" },
];

export default function VoteZonePage() {
  const { toast } = useToast();
  const { user } = useAuth();

  const [province, setProvince] = useState("");
  const [selectedCity, setSelectedCity] = useState("");
  const [customCity, setCustomCity] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [estimatedPassengers, setEstimatedPassengers] = useState<number>(1);
  const [preferredFrequency, setPreferredFrequency] = useState<
    NonNullable<LocationVote["preferredFrequency"]> | ""
  >("");
  const [desiredDestination, setDesiredDestination] = useState("");
  const [voterName, setVoterName] = useState("");
  const [voterWhatsapp, setVoterWhatsapp] = useState("");
  const [comment, setComment] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submittedZone, setSubmittedZone] = useState<{
    province: string;
    city: string;
    hasContact: boolean;
  } | null>(null);
  const [votedKeys, setVotedKeys] = useState<string[]>([]);
  const [copiedLink, setCopiedLink] = useState(false);

  const [boardingPoints, setBoardingPoints] = useState<BoardingPoint[]>([]);
  const [showAllBoardingPoints, setShowAllBoardingPoints] = useState(false);
  const [tourDestinations, setTourDestinations] = useState<string[]>([]);
  const [mainWhatsapp, setMainWhatsapp] = useState<string>("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(VOTED_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setVotedKeys(parsed.filter((item): item is string => typeof item === "string"));
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    const profileName =
      user && "fullName" in user
        ? user.fullName
        : user && "name" in user
          ? user.name
          : "";
    if (profileName && !voterName) {
      setVoterName(profileName);
    }
  }, [user, voterName]);

  useEffect(() => {
    let active = true;
    async function loadReferenceData() {
      if (isPublicCatalogConfigured()) {
        const catalog = await getPublicCatalog();
        if (!active) return;
        if (catalog) {
          const sortedBps = [...(catalog.boardingPoints || [])].sort((a, b) =>
            (a.name || "").localeCompare(b.name || "", "es")
          );
          setBoardingPoints(sortedBps);

          const uniqueDests = Array.from(
            new Set(
              hydrateCatalogTours(catalog.tours)
                .filter((t) => t.isPublic !== false && t.destination)
                .map((t) => t.destination.trim())
                .filter(Boolean)
            )
          ).sort((a, b) => a.localeCompare(b, "es"));
          setTourDestinations(uniqueDests);

          if (catalog.settings?.general?.mainWhatsappNumber) {
            setMainWhatsapp(catalog.settings.general.mainWhatsappNumber);
          }
          return;
        }
      }

      const [bpRes, toursRes, generalRes] = await Promise.allSettled([
        getAllFromCollection_client<BoardingPoint>("boarding_points"),
        getAllFromCollection_client<Tour>("tours"),
        getDocumentById<GeneralSettings>("settings", "general"),
      ]);

      if (!active) return;

      if (bpRes.status === "fulfilled") {
        const sorted = [...bpRes.value].sort((a, b) =>
          (a.name || "").localeCompare(b.name || "", "es")
        );
        setBoardingPoints(sorted);
      }

      if (toursRes.status === "fulfilled") {
        const uniqueDests = Array.from(
          new Set(
            toursRes.value
              .filter((t) => t.isPublic !== false && t.destination)
              .map((t) => t.destination.trim())
              .filter(Boolean)
          )
        ).sort((a, b) => a.localeCompare(b, "es"));
        setTourDestinations(uniqueDests);
      }

      if (generalRes.status === "fulfilled" && generalRes.value?.mainWhatsappNumber) {
        setMainWhatsapp(generalRes.value.mainWhatsappNumber);
      }
    }

    loadReferenceData();
    return () => {
      active = false;
    };
  }, []);

  const localities = useMemo(() => {
    if (!province) return [];
    const map = argentinaGeoData.localidades as Record<string, string[]>;
    return map[province] || [];
  }, [province]);

  const effectiveCity =
    selectedCity === OTHER_CITY_VALUE ? customCity.trim() : selectedCity.trim();

  const currentZoneKey =
    province && effectiveCity ? normalizeZoneKey(province, effectiveCity) : "";

  const alreadyVotedCurrentZone = Boolean(
    currentZoneKey && votedKeys.includes(currentZoneKey)
  );

  const handleProvinceChange = (nextProvince: string) => {
    setProvince(nextProvince);
    setSelectedCity("");
    setCustomCity("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!province) {
      toast({
        title: "Elegí una provincia",
        description: "Seleccioná tu provincia para registrar el voto.",
        variant: "destructive",
      });
      return;
    }

    if (!effectiveCity) {
      toast({
        title: "Indicá tu localidad",
        description: "Elegí una localidad de la lista o escribí el nombre de tu ciudad.",
        variant: "destructive",
      });
      return;
    }

    if (alreadyVotedCurrentZone) {
      toast({
        title: "Ya registramos tu voto para esta localidad",
        description: "Podés compartir el enlace con vecinos o votar otra localidad.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const payload: Omit<LocationVote, "id"> = {
        province,
        city: effectiveCity,
        source: "public_page",
        estimatedPassengers: Math.max(1, Math.min(20, estimatedPassengers || 1)),
        createdAt: new Date(),
      };

      if (neighborhood.trim()) payload.neighborhood = neighborhood.trim();
      if (voterName.trim()) payload.voterName = voterName.trim();
      if (voterWhatsapp.trim()) payload.voterWhatsapp = voterWhatsapp.trim();
      if (user?.email) payload.voterEmail = user.email;
      if (desiredDestination.trim()) payload.desiredDestination = desiredDestination.trim();
      if (preferredFrequency) payload.preferredFrequency = preferredFrequency;
      if (comment.trim()) payload.comment = comment.trim();

      await saveDocument("location_votes", payload);

      const nextKeys = Array.from(new Set([...votedKeys, currentZoneKey]));
      setVotedKeys(nextKeys);
      try {
        localStorage.setItem(VOTED_STORAGE_KEY, JSON.stringify(nextKeys));
      } catch {
        // Ignore storage errors
      }

      setSubmittedZone({
        province,
        city: effectiveCity,
        hasContact: Boolean(voterWhatsapp.trim()),
      });

      toast({
        title: "¡Voto registrado!",
        description: `Sumamos tu pedido para ${effectiveCity}, ${province}.`,
      });
    } catch (error) {
      console.error("Error saving zone vote:", error);
      toast({
        title: "No pudimos registrar tu voto",
        description: "Verificá tu conexión e intentá nuevamente.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleShareLink = async () => {
    const shareUrl = `${window.location.origin}/vote-zone`;
    const cityText = submittedZone
      ? `¡Sumá tu voto para que abran salidas desde ${submittedZone.city}, ${submittedZone.province}!`
      : "¡Votá por nuestra localidad para que sumen un punto de embarque!";

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: "Pedí salida desde tu ciudad",
          text: cityText,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or share unsupported; fall back to copy
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      toast({
        title: "Enlace copiado",
        description: "Compartilo por WhatsApp con amigos o vecinos de tu ciudad.",
      });
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      toast({
        title: "No se pudo copiar el enlace",
        variant: "destructive",
      });
    }
  };

  const handleResetForm = () => {
    setSubmittedZone(null);
    setSelectedCity("");
    setCustomCity("");
    setNeighborhood("");
    setComment("");
  };

  const whatsappDirectLink = mainWhatsapp
    ? `https://wa.me/${mainWhatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(
        submittedZone
          ? `¡Hola! Acabo de votar para que sumen salidas desde ${submittedZone.city}, ${submittedZone.province}. Quería consultar si hay alguna alternativa para viajar pronto.`
          : "¡Hola! Quería consultar por los puntos de embarque y próximas salidas."
      )}`
    : null;

  const visibleBoardingPoints = showAllBoardingPoints
    ? boardingPoints
    : boardingPoints.slice(0, 8);

  return (
    <div className="flex flex-col min-h-screen bg-background">
      <SiteHeader />

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <header className="max-w-3xl mb-8 sm:mb-10">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary mb-2.5">
            <MapPin className="w-3.5 h-3.5" />
            <span>Expansión de Recorridos</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-headline font-bold tracking-tight text-foreground">
            Pedí salida desde tu ciudad
          </h1>
          <p className="mt-3 text-base text-muted-foreground leading-relaxed">
            Votá por tu localidad para que evaluemos sumar un nuevo punto de embarque.
            Cuantos más vecinos se sumen, más rápido habilitamos el recorrido y te avisamos por WhatsApp.
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 lg:gap-8 items-start">
          <Card className="rounded-2xl border-border/80 shadow-sm">
            {submittedZone ? (
              <CardContent className="p-6 sm:p-8 text-center space-y-6">
                <div className="mx-auto w-14 h-14 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <CheckCircle2 className="w-8 h-8" />
                </div>

                <div className="space-y-2 max-w-lg mx-auto">
                  <h2 className="text-2xl font-headline font-bold text-foreground">
                    ¡Gracias por sumar tu voto!
                  </h2>
                  <p className="text-sm sm:text-base text-muted-foreground">
                    Registramos tu pedido para{" "}
                    <span className="font-semibold text-foreground">
                      {submittedZone.city}, {submittedZone.province}
                    </span>
                    .{" "}
                    {submittedZone.hasContact
                      ? "Guardamos tu WhatsApp para avisarte ni bien habilitemos salidas desde tu zona."
                      : "Cada voto nos ayuda a priorizar las próximas paradas."}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
                  <Button
                    type="button"
                    size="lg"
                    className="rounded-xl font-semibold gap-2"
                    onClick={handleShareLink}
                  >
                    {copiedLink ? (
                      <>
                        <Check className="w-4 h-4" />
                        Enlace copiado
                      </>
                    ) : (
                      <>
                        <Share2 className="w-4 h-4" />
                        Compartir con vecinos
                      </>
                    )}
                  </Button>

                  {whatsappDirectLink && (
                    <Button
                      asChild
                      variant="secondary"
                      size="lg"
                      className="rounded-xl font-semibold gap-2"
                    >
                      <a
                        href={whatsappDirectLink}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <MessageCircle className="w-4 h-4" />
                        Consultar por WhatsApp
                      </a>
                    </Button>
                  )}
                </div>

                <div className="pt-4 border-t border-border/60 flex flex-wrap items-center justify-center gap-4 text-sm">
                  <Link
                    href="/tours"
                    className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
                  >
                    <Compass className="w-4 h-4" />
                    Ver viajes disponibles
                  </Link>
                  <span className="text-border">·</span>
                  <button
                    type="button"
                    onClick={handleResetForm}
                    className="font-medium text-muted-foreground hover:text-foreground transition-colors"
                  >
                    Votar otra localidad
                  </button>
                </div>
              </CardContent>
            ) : (
              <>
                <CardHeader className="pb-5 border-b border-border/60">
                  <CardTitle className="text-xl font-headline">
                    Registrá tu zona
                  </CardTitle>
                  <CardDescription>
                    Solo provincia y localidad son obligatorias. El resto nos ayuda a planificar mejor el servicio.
                  </CardDescription>
                </CardHeader>

                <CardContent className="p-6">
                  <form onSubmit={handleSubmit} className="space-y-7">
                    <section className="space-y-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        1. Ubicación de salida
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="vote-province">Provincia *</Label>
                          <Select
                            value={province}
                            onValueChange={handleProvinceChange}
                            disabled={submitting}
                          >
                            <SelectTrigger
                              id="vote-province"
                              className="rounded-xl bg-background"
                            >
                              <SelectValue placeholder="Seleccioná tu provincia" />
                            </SelectTrigger>
                            <SelectContent>
                              <ScrollArea className="h-72">
                                {argentinaGeoData.provincias.map((p) => (
                                  <SelectItem key={p.nombre} value={p.nombre}>
                                    {p.nombre}
                                  </SelectItem>
                                ))}
                              </ScrollArea>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="vote-city">Localidad *</Label>
                          <Select
                            value={selectedCity}
                            onValueChange={setSelectedCity}
                            disabled={!province || submitting}
                          >
                            <SelectTrigger
                              id="vote-city"
                              className="rounded-xl bg-background"
                            >
                              <SelectValue
                                placeholder={
                                  province
                                    ? "Seleccioná tu localidad"
                                    : "Primero elegí una provincia"
                                }
                              />
                            </SelectTrigger>
                            <SelectContent>
                              <ScrollArea className="h-72">
                                {localities.map((loc) => (
                                  <SelectItem key={loc} value={loc}>
                                    {loc}
                                  </SelectItem>
                                ))}
                                <SelectItem value={OTHER_CITY_VALUE}>
                                  Otra localidad (escribir manualmente)
                                </SelectItem>
                              </ScrollArea>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      {selectedCity === OTHER_CITY_VALUE && (
                        <div className="space-y-1.5">
                          <Label htmlFor="vote-custom-city">
                            Nombre de tu localidad o pueblo *
                          </Label>
                          <Input
                            id="vote-custom-city"
                            value={customCity}
                            onChange={(e) => setCustomCity(e.target.value)}
                            placeholder="Ej: Puerto General San Martín, Timbúes, Oliveros..."
                            className="rounded-xl"
                            disabled={submitting}
                            required
                          />
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <Label htmlFor="vote-neighborhood">
                          Barrio o punto de embarque sugerido{" "}
                          <span className="text-muted-foreground font-normal">
                            (opcional)
                          </span>
                        </Label>
                        <Input
                          id="vote-neighborhood"
                          value={neighborhood}
                          onChange={(e) => setNeighborhood(e.target.value)}
                          placeholder="Ej: Terminal de ómnibus, Plaza central, Rotonda de acceso..."
                          className="rounded-xl"
                          disabled={submitting}
                        />
                      </div>
                    </section>

                    <section className="space-y-4 pt-5 border-t border-border/60">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        2. Preferencias de viaje (opcional)
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="vote-passengers">
                            ¿Cuántas personas suelen viajar?
                          </Label>
                          <div className="flex items-center gap-2">
                            <div className="flex items-center rounded-xl border border-border bg-muted/30 p-1 gap-1">
                              {[1, 2, 3, 4].map((count) => (
                                <button
                                  key={count}
                                  type="button"
                                  onClick={() => setEstimatedPassengers(count)}
                                  className={cn(
                                    "h-8 w-9 rounded-lg text-sm font-semibold tabular-nums transition-colors",
                                    estimatedPassengers === count
                                      ? "bg-primary text-primary-foreground shadow-sm"
                                      : "text-muted-foreground hover:text-foreground"
                                  )}
                                >
                                  {count}
                                </button>
                              ))}
                            </div>
                            <Input
                              id="vote-passengers"
                              type="number"
                              min={1}
                              max={20}
                              value={estimatedPassengers}
                              onChange={(e) => {
                                const parsed = parseInt(e.target.value, 10);
                                setEstimatedPassengers(
                                  Number.isFinite(parsed)
                                    ? Math.max(1, Math.min(20, parsed))
                                    : 1
                                );
                              }}
                              className="w-20 rounded-xl tabular-nums text-center"
                              aria-label="Cantidad exacta de pasajeros"
                              disabled={submitting}
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="vote-destination">
                            Destino que te gustaría hacer
                          </Label>
                          <Input
                            id="vote-destination"
                            list="active-tour-destinations"
                            value={desiredDestination}
                            onChange={(e) => setDesiredDestination(e.target.value)}
                            placeholder="Ej: Cataratas, Carlos Paz, Bariloche..."
                            className="rounded-xl"
                            disabled={submitting}
                          />
                          {tourDestinations.length > 0 && (
                            <datalist id="active-tour-destinations">
                              {tourDestinations.map((dest) => (
                                <option key={dest} value={dest} />
                              ))}
                            </datalist>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label>¿Con qué frecuencia viajás?</Label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {FREQUENCY_OPTIONS.map((opt) => {
                            const active = preferredFrequency === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() =>
                                  setPreferredFrequency(active ? "" : opt.value)
                                }
                                className={cn(
                                  "text-left rounded-xl border px-3.5 py-2.5 transition-colors",
                                  active
                                    ? "border-primary bg-primary/8 text-foreground"
                                    : "border-border/80 bg-background hover:bg-muted/40 text-muted-foreground"
                                )}
                              >
                                <div
                                  className={cn(
                                    "text-sm font-semibold",
                                    active ? "text-primary" : "text-foreground"
                                  )}
                                >
                                  {opt.label}
                                </div>
                                <div className="text-xs text-muted-foreground mt-0.5">
                                  {opt.hint}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </section>

                    <section className="space-y-4 pt-5 border-t border-border/60">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        3. Avisame cuando abran mi zona (opcional)
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="vote-name">Tu nombre</Label>
                          <Input
                            id="vote-name"
                            value={voterName}
                            onChange={(e) => setVoterName(e.target.value)}
                            placeholder="Nombre y apellido"
                            className="rounded-xl"
                            disabled={submitting}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="vote-whatsapp">WhatsApp</Label>
                          <Input
                            id="vote-whatsapp"
                            type="tel"
                            value={voterWhatsapp}
                            onChange={(e) => setVoterWhatsapp(e.target.value)}
                            placeholder="Ej: 341 555 1234"
                            className="rounded-xl"
                            disabled={submitting}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="vote-comment">
                          Comentario o sugerencia{" "}
                          <span className="text-muted-foreground font-normal">
                            (opcional)
                          </span>
                        </Label>
                        <Textarea
                          id="vote-comment"
                          value={comment}
                          onChange={(e) => setComment(e.target.value)}
                          placeholder="Contanos si tenés un grupo armado, fechas preferidas o algún comentario útil..."
                          className="rounded-xl min-h-[84px] resize-y"
                          disabled={submitting}
                        />
                      </div>
                    </section>

                    {alreadyVotedCurrentZone && (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
                        Ya registraste un voto para{" "}
                        <span className="font-semibold">
                          {effectiveCity}, {province}
                        </span>{" "}
                        desde este dispositivo. ¡Compartí la página para sumar más vecinos!
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                      <Button
                        type="submit"
                        size="lg"
                        className="rounded-xl font-semibold flex-1 gap-2"
                        disabled={submitting || !province || !effectiveCity || alreadyVotedCurrentZone}
                      >
                        {submitting ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Sparkles className="w-4 h-4" />
                        )}
                        Registrar mi voto
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        className="rounded-xl gap-2"
                        onClick={handleShareLink}
                      >
                        {copiedLink ? (
                          <Check className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                        Copiar enlace
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </>
            )}
          </Card>

          <aside className="space-y-5">
            <Card className="rounded-2xl border-border/80 shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-headline flex items-center gap-2">
                  <Users className="w-4 h-4 text-primary" />
                  ¿Cómo funciona?
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="flex gap-3">
                  <span className="w-6 h-6 rounded-lg bg-primary/10 text-primary font-semibold text-xs flex items-center justify-center shrink-0 tabular-nums">
                    1
                  </span>
                  <p className="text-muted-foreground leading-snug">
                    <span className="font-medium text-foreground">
                      Elegís tu localidad
                    </span>{" "}
                    y nos indicás cuántos viajarían habitualmente.
                  </p>
                </div>
                <div className="flex gap-3">
                  <span className="w-6 h-6 rounded-lg bg-primary/10 text-primary font-semibold text-xs flex items-center justify-center shrink-0 tabular-nums">
                    2
                  </span>
                  <p className="text-muted-foreground leading-snug">
                    <span className="font-medium text-foreground">
                      Agrupamos la demanda
                    </span>{" "}
                    de vecinos cercanos para diseñar paradas viables.
                  </p>
                </div>
                <div className="flex gap-3">
                  <span className="w-6 h-6 rounded-lg bg-primary/10 text-primary font-semibold text-xs flex items-center justify-center shrink-0 tabular-nums">
                    3
                  </span>
                  <p className="text-muted-foreground leading-snug">
                    <span className="font-medium text-foreground">
                      Habilitamos el embarque
                    </span>{" "}
                    y avisamos primero por WhatsApp a quienes votaron.
                  </p>
                </div>
              </CardContent>
            </Card>

            {boardingPoints.length > 0 && (
              <Card className="rounded-2xl border-border/80 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-headline flex items-center gap-2">
                    <Navigation className="w-4 h-4 text-primary" />
                    Puntos de embarque actuales
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Revisá si ya pasamos cerca de tu localidad.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  <ul className="divide-y divide-border/50 text-sm">
                    {visibleBoardingPoints.map((bp) => (
                      <li
                        key={bp.id}
                        className="py-2 first:pt-0 last:pb-0 flex items-start gap-2"
                      >
                        <MapPin className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                        <span className="text-foreground/90 leading-snug">
                          {bp.name}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {boardingPoints.length > 8 && (
                    <button
                      type="button"
                      onClick={() => setShowAllBoardingPoints((prev) => !prev)}
                      className="text-xs font-semibold text-primary hover:underline pt-1"
                    >
                      {showAllBoardingPoints
                        ? "Ver menos"
                        : `Ver los ${boardingPoints.length} puntos activos`}
                    </button>
                  )}
                </CardContent>
              </Card>
            )}

            {whatsappDirectLink && (
              <Card className="rounded-2xl border-border/80 shadow-sm">
                <CardContent className="p-5 space-y-3">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-foreground">
                      ¿Tenés un grupo o querés viajar pronto?
                    </h3>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Escribinos directamente y vemos qué combinación o punto de encuentro cercano te conviene.
                    </p>
                  </div>
                  <Button
                    asChild
                    variant="secondary"
                    className="w-full rounded-xl font-semibold gap-2"
                  >
                    <a
                      href={whatsappDirectLink}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle className="w-4 h-4" />
                      Hablar por WhatsApp
                    </a>
                  </Button>
                </CardContent>
              </Card>
            )}
          </aside>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}

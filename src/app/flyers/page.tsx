"use client";

import { useMemo, useState, useEffect, useCallback } from "react";
import Image from "next/image";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ArrowRight,
  Maximize,
  Loader2,
  Image as ImageIcon,
  Compass,
  MapPin,
  Globe,
  Sparkles,
  LayoutGrid,
  Film,
  Search,
  Share2,
  Download,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Check,
  Calendar,
  Moon,
  Clock,
  Layers,
  X,
} from "lucide-react";
import {
  getAllFromCollection_client,
  getCachedCollectionSync,
  getDocumentById,
} from "@/lib/firestore-services";
import { getDisplayUrl, cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import type { Flyer, GeneralSettings, Tour } from "@/lib/types";
import {
  CATEGORY_LABELS,
  type ClientFlyerFilter,
  type ClientFlyerSort,
  buildClientInquiryText,
  buildSafeFileName,
  buildWhatsAppUrl,
  downloadMediaAsset,
  filterClientFlyers,
  formatFullDate,
  formatShortDate,
  formatTourPrice,
  getAgencyWhatsAppDigits,
  getDaysUntilExpiration,
  openExternalSafely,
  toSafeDate,
} from "@/lib/flyers-utils";

interface FlyerCardProps {
  flyer: Flyer;
  tour?: Tour;
  onOpen: (flyer: Flyer) => void;
  onShare: (flyer: Flyer) => void;
  onDownload: (flyer: Flyer) => void;
  onWhatsAppInquiry: (flyer: Flyer) => void;
  copied: boolean;
}

function ClientFlyerCard({
  flyer,
  tour,
  onOpen,
  onShare,
  onDownload,
  onWhatsAppInquiry,
  copied,
}: FlyerCardProps) {
  const categoryLabel = tour?.category ? CATEGORY_LABELS[tour.category] : null;
  const formattedDate = tour ? formatShortDate(tour.date) : null;
  const formattedPrice = formatTourPrice(tour);
  const daysLeft = getDaysUntilExpiration(flyer.validUntil);
  const eyebrow =
    flyer.promoLabel ||
    (flyer.isGeneralPromotion ? "Promoción" : categoryLabel || "Novedad");

  return (
    <Card className="w-full overflow-hidden transition-all duration-300 border border-border/80 bg-card rounded-2xl group hover:shadow-xl hover:border-primary/40 hover:-translate-y-0.5 flex flex-col">
      <CardContent className="p-0 flex flex-col flex-1">
        <div
          className="relative overflow-hidden aspect-[9/16] cursor-pointer bg-muted/40"
          onClick={() => onOpen(flyer)}
        >
          {flyer.type === "video" ? (
            <video
              src={getDisplayUrl(flyer.url)}
              autoPlay
              muted
              loop
              playsInline
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
            />
          ) : (
            <Image
              src={getDisplayUrl(flyer.url)}
              alt={flyer.name || tour?.destination || "Flyer"}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 768px) 50vw, (max-width: 1024px) 33vw, 25vw"
              className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
            />
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/35 flex flex-col justify-between p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/95 drop-shadow">
                {eyebrow}
              </span>
              <div className="flex items-center gap-1.5">
                {flyer.type === "video" && (
                  <span
                    className="bg-black/45 backdrop-blur-md p-1.5 rounded-lg text-white"
                    title="Video"
                  >
                    <Film className="w-3.5 h-3.5" />
                  </span>
                )}
                <span className="bg-black/40 backdrop-blur-md p-1.5 rounded-lg text-white opacity-80 group-hover:opacity-100 transition-opacity">
                  <Maximize className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>

            <div className="space-y-1">
              {daysLeft !== null && daysLeft >= 0 && daysLeft <= 4 && (
                <p className="text-[11px] font-semibold text-amber-300 drop-shadow tabular-nums">
                  {daysLeft === 0
                    ? "Último día de promoción"
                    : daysLeft === 1
                      ? "Vence mañana"
                      : `Válido por ${daysLeft} días`}
                </p>
              )}
              {flyer.name && (
                <p
                  className={cn(
                    "drop-shadow-sm leading-snug",
                    tour
                      ? "text-xs font-medium text-white/85 line-clamp-1"
                      : "text-white font-headline font-bold text-lg line-clamp-2"
                  )}
                >
                  {flyer.name}
                </p>
              )}
              {tour && (
                <>
                  <p className="text-white font-headline font-bold text-lg leading-tight drop-shadow-sm">
                    {tour.destination}
                  </p>
                  <p className="text-xs text-white/85 font-medium tabular-nums">
                    {[
                      formattedDate ? `Salida ${formattedDate}` : null,
                      tour.nights
                        ? `${tour.nights} ${tour.nights === 1 ? "noche" : "noches"}`
                        : null,
                      formattedPrice,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </>
              )}
              {!tour && flyer.description && (
                <p className="text-xs text-white/80 line-clamp-2">
                  {flyer.description}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="p-3 bg-card border-t border-border/60 mt-auto flex items-center gap-2">
          {tour ? (
            <Button
              asChild
              size="sm"
              className="flex-1 rounded-xl font-semibold h-9 shadow-sm"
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
              variant="secondary"
              className="flex-1 rounded-xl font-semibold h-9"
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
            className="h-9 w-9 rounded-xl shrink-0 text-muted-foreground hover:text-foreground"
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
            className="h-9 w-9 rounded-xl shrink-0 text-muted-foreground hover:text-foreground"
            title="Descargar flyer"
            onClick={() => onDownload(flyer)}
          >
            <Download className="w-4 h-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function FlyersPage() {
  const { toast } = useToast();

  const [flyers, setFlyers] = useState<Flyer[]>([]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [generalSettings, setGeneralSettings] = useState<GeneralSettings | null>(
    null
  );
  const [isLoading, setIsLoading] = useState(true);

  const [selectedFilter, setSelectedFilter] = useState<ClientFlyerFilter>("all");
  const [sortBy, setSortBy] = useState<ClientFlyerSort>("featured");
  const [searchQuery, setSearchQuery] = useState("");
  const [layoutMode, setLayoutMode] = useState<"grouped" | "grid">("grouped");

  const [activeFlyerId, setActiveFlyerId] = useState<string | null>(null);
  const [deepLinkChecked, setDeepLinkChecked] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    const cachedFlyers = getCachedCollectionSync<Flyer>("flyers");
    const cachedTours = getCachedCollectionSync<Tour>("tours");
    if (cachedFlyers && cachedFlyers.length > 0) {
      setFlyers(cachedFlyers);
      if (cachedTours) {
        setTours(
          cachedTours.map((t) => ({
            ...t,
            date: toSafeDate(t.date) || new Date(0),
          }))
        );
      }
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }

    try {
      const [flyersData, toursData, settingsData] = await Promise.all([
        getAllFromCollection_client<Flyer>("flyers"),
        getAllFromCollection_client<Tour>("tours"),
        getDocumentById<GeneralSettings>("settings", "general").catch(() => null),
      ]);
      setFlyers(flyersData);
      setTours(
        toursData.map((t) => ({
          ...t,
          date: toSafeDate(t.date) || new Date(0),
        }))
      );
      setGeneralSettings(settingsData);
    } catch (error) {
      console.error("Error al cargar flyers:", error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const tourMap = useMemo(() => {
    const map: Record<string, Tour> = {};
    for (const t of tours) {
      map[t.id] = t;
    }
    return map;
  }, [tours]);

  // All live client-visible flyers (unfiltered by category/search) for counts & deep-link support
  const allLiveFlyers = useMemo(
    () =>
      filterClientFlyers({
        flyers,
        tourMap,
        category: "all",
        sortBy: "featured",
      }),
    [flyers, tourMap]
  );

  // Filtered & sorted list for current display
  const displayedFlyers = useMemo(
    () =>
      filterClientFlyers({
        flyers,
        tourMap,
        category: selectedFilter,
        query: searchQuery,
        sortBy,
      }),
    [flyers, tourMap, selectedFilter, searchQuery, sortBy]
  );

  // Open deep-linked flyer (?flyer=<id>) once data arrives
  useEffect(() => {
    if (isLoading || deepLinkChecked) return;
    setDeepLinkChecked(true);
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const linkedId = params.get("flyer");
    if (linkedId && allLiveFlyers.some((f) => f.id === linkedId)) {
      setActiveFlyerId(linkedId);
    }
  }, [isLoading, deepLinkChecked, allLiveFlyers]);

  const syncFlyerUrl = (flyerId: string | null) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (flyerId) {
      url.searchParams.set("flyer", flyerId);
    } else {
      url.searchParams.delete("flyer");
    }
    window.history.replaceState({}, "", url.toString());
  };

  const handleOpenFlyer = (flyer: Flyer) => {
    setActiveFlyerId(flyer.id);
    syncFlyerUrl(flyer.id);
  };

  const handleCloseLightbox = () => {
    setActiveFlyerId(null);
    syncFlyerUrl(null);
  };

  // List used for lightbox Prev/Next navigation
  const lightboxPool = useMemo(() => {
    if (activeFlyerId && displayedFlyers.some((f) => f.id === activeFlyerId)) {
      return displayedFlyers;
    }
    return allLiveFlyers;
  }, [activeFlyerId, displayedFlyers, allLiveFlyers]);

  const activeLightboxIndex = useMemo(() => {
    if (!activeFlyerId) return -1;
    return lightboxPool.findIndex((f) => f.id === activeFlyerId);
  }, [activeFlyerId, lightboxPool]);

  const activeFlyer =
    activeLightboxIndex >= 0 ? lightboxPool[activeLightboxIndex] : null;

  const navigateLightbox = useCallback(
    (delta: number) => {
      if (lightboxPool.length <= 1 || activeLightboxIndex < 0) return;
      const nextIdx =
        (activeLightboxIndex + delta + lightboxPool.length) % lightboxPool.length;
      const nextFlyer = lightboxPool[nextIdx];
      if (nextFlyer) {
        setActiveFlyerId(nextFlyer.id);
        syncFlyerUrl(nextFlyer.id);
      }
    },
    [lightboxPool, activeLightboxIndex]
  );

  useEffect(() => {
    if (!activeFlyer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        navigateLightbox(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        navigateLightbox(-1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeFlyer, navigateLightbox]);

  const hasVideos = useMemo(
    () => allLiveFlyers.some((f) => f.type === "video"),
    [allLiveFlyers]
  );

  const uniqueActiveDestinationCount = useMemo(() => {
    const ids = new Set(
      allLiveFlyers.map((f) => f.tourId).filter(Boolean) as string[]
    );
    return ids.size;
  }, [allLiveFlyers]);

  // Grouped view sections (used when layoutMode === 'grouped' and sortBy === 'featured' and not searching)
  const effectiveLayoutMode: "grouped" | "grid" =
    searchQuery.trim() || sortBy !== "featured" || selectedFilter === "videos"
      ? "grid"
      : layoutMode;

  const groupedSections = useMemo(() => {
    const promos: Flyer[] = [];
    const byTour = new Map<string, { tour: Tour; items: Flyer[] }>();
    const other: Flyer[] = [];

    for (const f of displayedFlyers) {
      if (f.tourId && tourMap[f.tourId]) {
        const entry = byTour.get(f.tourId) || {
          tour: tourMap[f.tourId],
          items: [],
        };
        entry.items.push(f);
        byTour.set(f.tourId, entry);
      } else if (f.isGeneralPromotion || f.promoLabel) {
        promos.push(f);
      } else {
        other.push(f);
      }
    }

    return {
      promos,
      tripGroups: Array.from(byTour.values()),
      other,
    };
  }, [displayedFlyers, tourMap]);

  const getShareUrl = (flyer: Flyer) => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}/flyers?flyer=${encodeURIComponent(flyer.id)}`;
  };

  const handleShare = async (flyer: Flyer) => {
    const tour = flyer.tourId ? tourMap[flyer.tourId] : undefined;
    const shareUrl = getShareUrl(flyer);
    const title = flyer.name || tour?.destination || "Flyer promocional";

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title,
          text: tour
            ? `Mirá este viaje a ${tour.destination}`
            : `Mirá esta promoción: ${title}`,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or share unsupported — fall through to copy
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedId(flyer.id);
      toast({
        title: "Enlace copiado",
        description: "Ya podés compartir este flyer con quien quieras.",
      });
      setTimeout(
        () => setCopiedId((prev) => (prev === flyer.id ? null : prev)),
        2000
      );
    } catch {
      toast({ title: "Enlace del flyer", description: shareUrl });
    }
  };

  const handleDownload = async (flyer: Flyer) => {
    const tour = flyer.tourId ? tourMap[flyer.tourId] : undefined;
    toast({ title: "Descargando flyer..." });
    await downloadMediaAsset(
      getDisplayUrl(flyer.url),
      buildSafeFileName(flyer, tour)
    );
  };

  const handleWhatsAppInquiry = (flyer: Flyer) => {
    const tour = flyer.tourId ? tourMap[flyer.tourId] : undefined;
    const agencyPhone = getAgencyWhatsAppDigits(generalSettings);
    const message = buildClientInquiryText(flyer, tour, getShareUrl(flyer));
    openExternalSafely(buildWhatsAppUrl(agencyPhone, message));
  };

  const filterOptions: Array<{
    key: ClientFlyerFilter;
    label: string;
    icon: typeof LayoutGrid;
  }> = [
    { key: "all", label: "Todos", icon: LayoutGrid },
    { key: "promo", label: "Promociones", icon: Sparkles },
    { key: "miniturismo", label: "Miniturismo", icon: Compass },
    { key: "nacional", label: "Nacional", icon: MapPin },
    { key: "internacional", label: "Internacional", icon: Globe },
    ...(hasVideos
      ? [{ key: "videos" as const, label: "Videos", icon: Film }]
      : []),
  ];

  return (
    <div className="flex flex-col min-h-screen bg-background">
      <SiteHeader />
      <main className="flex-1">
        {/* Full Lightbox with Keyboard & Button Navigation */}
        <Dialog
          open={Boolean(activeFlyer)}
          onOpenChange={(open) => {
            if (!open) handleCloseLightbox();
          }}
        >
          <DialogContent className="max-w-5xl max-h-[94vh] p-0 overflow-hidden rounded-2xl border-border/80">
            {activeFlyer &&
              (() => {
                const tour = activeFlyer.tourId
                  ? tourMap[activeFlyer.tourId]
                  : undefined;
                const fullDate = tour ? formatFullDate(tour.date) : null;
                const priceText = formatTourPrice(tour);
                const daysLeft = getDaysUntilExpiration(activeFlyer.validUntil);

                return (
                  <div className="grid grid-cols-1 md:grid-cols-12 max-h-[94vh]">
                    {/* Media Stage */}
                    <div className="md:col-span-7 bg-zinc-950 relative flex items-center justify-center min-h-[340px] max-h-[58vh] md:max-h-[88vh] p-4 select-none">
                      {lightboxPool.length > 1 && (
                        <>
                          <Button
                            type="button"
                            variant="secondary"
                            size="icon"
                            aria-label="Flyer anterior"
                            className="absolute left-3 top-1/2 -translate-y-1/2 z-10 rounded-full h-10 w-10 bg-black/65 hover:bg-black/85 text-white border-0 shadow-lg"
                            onClick={() => navigateLightbox(-1)}
                          >
                            <ChevronLeft className="h-5 w-5" />
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="icon"
                            aria-label="Siguiente flyer"
                            className="absolute right-3 top-1/2 -translate-y-1/2 z-10 rounded-full h-10 w-10 bg-black/65 hover:bg-black/85 text-white border-0 shadow-lg"
                            onClick={() => navigateLightbox(1)}
                          >
                            <ChevronRight className="h-5 w-5" />
                          </Button>
                          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-black/65 backdrop-blur-sm text-white/90 text-xs font-medium px-3 py-1 rounded-full tabular-nums">
                            {activeLightboxIndex + 1} / {lightboxPool.length}
                          </div>
                        </>
                      )}

                      {activeFlyer.type === "video" ? (
                        <video
                          key={activeFlyer.id}
                          src={getDisplayUrl(activeFlyer.url)}
                          controls
                          autoPlay
                          playsInline
                          className="max-w-full max-h-[52vh] md:max-h-[80vh] rounded-xl"
                        />
                      ) : (
                        <Image
                          src={getDisplayUrl(activeFlyer.url)}
                          alt={
                            activeFlyer.name ||
                            tour?.destination ||
                            "Vista previa del flyer"
                          }
                          width={1000}
                          height={1400}
                          className="max-w-full max-h-[52vh] md:max-h-[80vh] w-auto object-contain rounded-xl"
                        />
                      )}
                    </div>

                    {/* Details & Action Rail */}
                    <div className="md:col-span-5 p-6 flex flex-col justify-between overflow-y-auto bg-card">
                      <div className="space-y-4">
                        <DialogHeader className="text-left space-y-1.5">
                          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                            {[
                              activeFlyer.promoLabel,
                              tour?.category
                                ? CATEGORY_LABELS[tour.category]
                                : activeFlyer.isGeneralPromotion
                                  ? "Promoción especial"
                                  : "Flyer informativo",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                          <DialogTitle className="text-2xl font-bold font-headline leading-tight">
                            {tour?.destination ||
                              activeFlyer.name ||
                              "Promoción destacada"}
                          </DialogTitle>
                          {tour &&
                            activeFlyer.name &&
                            activeFlyer.name.toLowerCase() !==
                              tour.destination.toLowerCase() && (
                              <p className="text-sm font-medium text-muted-foreground">
                                {activeFlyer.name}
                              </p>
                            )}
                        </DialogHeader>

                        {activeFlyer.description && (
                          <p className="text-sm text-foreground/85 leading-relaxed">
                            {activeFlyer.description}
                          </p>
                        )}

                        {tour && (
                          <div className="rounded-xl border border-border/80 bg-muted/30 p-4 space-y-2.5">
                            {fullDate && (
                              <div className="flex items-center gap-2.5 text-sm">
                                <Calendar className="w-4 h-4 text-primary shrink-0" />
                                <span>
                                  Salida:{" "}
                                  <strong className="font-semibold text-foreground">
                                    {fullDate}
                                  </strong>
                                </span>
                              </div>
                            )}
                            {tour.nights && (
                              <div className="flex items-center gap-2.5 text-sm">
                                <Moon className="w-4 h-4 text-primary shrink-0" />
                                <span>
                                  Duración:{" "}
                                  <strong className="font-semibold text-foreground">
                                    {tour.nights}{" "}
                                    {tour.nights === 1 ? "noche" : "noches"}
                                  </strong>
                                </span>
                              </div>
                            )}
                            {priceText && (
                              <div className="pt-2 border-t border-border/60 flex items-baseline justify-between">
                                <span className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
                                  Tarifa desde
                                </span>
                                <span className="text-xl font-bold font-headline text-primary tabular-nums">
                                  {priceText}
                                </span>
                              </div>
                            )}
                          </div>
                        )}

                        {activeFlyer.validUntil && (
                          <p className="text-xs text-muted-foreground flex items-center gap-1.5 tabular-nums">
                            <Clock className="w-3.5 h-3.5 shrink-0 text-primary" />
                            {daysLeft === 0
                              ? "Promoción válida únicamente por hoy"
                              : `Promoción válida hasta el ${formatShortDate(activeFlyer.validUntil)}`}
                          </p>
                        )}
                      </div>

                      <div className="space-y-2.5 pt-5 border-t border-border/70 mt-6">
                        {tour && (
                          <Button
                            asChild
                            size="lg"
                            className="w-full rounded-xl font-semibold"
                          >
                            <Link
                              href={`/booking/${tour.id}`}
                              prefetch={false}
                              onClick={handleCloseLightbox}
                            >
                              {activeFlyer.ctaLabel || "Reservar este viaje"}
                              <ArrowRight className="w-4 h-4 ml-2" />
                            </Link>
                          </Button>
                        )}

                        <Button
                          type="button"
                          variant={tour ? "outline" : "default"}
                          size="lg"
                          className="w-full rounded-xl font-semibold"
                          onClick={() => handleWhatsAppInquiry(activeFlyer)}
                        >
                          <MessageCircle className="w-4 h-4 mr-2" />
                          Consultar por WhatsApp
                        </Button>

                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="rounded-xl text-muted-foreground hover:text-foreground"
                            onClick={() => handleShare(activeFlyer)}
                          >
                            {copiedId === activeFlyer.id ? (
                              <>
                                <Check className="w-4 h-4 mr-1.5 text-emerald-600" />
                                Enlace copiado
                              </>
                            ) : (
                              <>
                                <Share2 className="w-4 h-4 mr-1.5" />
                                Compartir
                              </>
                            )}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="rounded-xl text-muted-foreground hover:text-foreground"
                            onClick={() => handleDownload(activeFlyer)}
                          >
                            <Download className="w-4 h-4 mr-1.5" />
                            Descargar
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
          </DialogContent>
        </Dialog>

        <div className="container py-10 md:py-14 space-y-8">
          {/* Editorial Header */}
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
                GALERÍA DE SALIDAS Y PROMOS
              </p>
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight font-headline text-foreground">
                Flyers y Promociones
              </h1>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                Explorá las placas vigentes de cada salida, descargalas o compartilas con tus acompañantes y reservá tu lugar al instante.
              </p>
              {!isLoading && allLiveFlyers.length > 0 && (
                <p className="text-xs font-medium text-muted-foreground pt-1 tabular-nums">
                  {allLiveFlyers.length}{" "}
                  {allLiveFlyers.length === 1
                    ? "placa vigente"
                    : "placas vigentes"}
                  {uniqueActiveDestinationCount > 0 && (
                    <>
                      {" · "}
                      {uniqueActiveDestinationCount}{" "}
                      {uniqueActiveDestinationCount === 1
                        ? "destino próximo"
                        : "destinos próximos"}
                    </>
                  )}
                </p>
              )}
            </div>

            {/* Category Filter Bar */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar p-1.5 rounded-2xl bg-muted/60 border border-border/60 shrink-0">
              {filterOptions.map(({ key, label, icon: Icon }) => {
                const active = selectedFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedFilter(key)}
                    className={cn(
                      "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all",
                      active
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-foreground/75 hover:text-foreground hover:bg-background/60"
                    )}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search, Sort & Layout Controls */}
          {!isLoading && allLiveFlyers.length > 0 && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pb-2 border-b border-border/60">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por destino, promoción o temporada..."
                  className="pl-10 pr-9 rounded-xl bg-card"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Limpiar búsqueda"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Select
                  value={sortBy}
                  onValueChange={(v) => setSortBy(v as ClientFlyerSort)}
                >
                  <SelectTrigger className="w-[180px] rounded-xl bg-card">
                    <SelectValue placeholder="Ordenar por" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="featured">Destacados primero</SelectItem>
                    <SelectItem value="soonest">Próxima salida</SelectItem>
                    <SelectItem value="price_asc">Menor precio</SelectItem>
                    <SelectItem value="newest">Más recientes</SelectItem>
                  </SelectContent>
                </Select>

                <div className="hidden sm:inline-flex rounded-xl border border-border/70 bg-muted/40 p-1">
                  <button
                    type="button"
                    onClick={() => setLayoutMode("grouped")}
                    title="Agrupado por viaje"
                    className={cn(
                      "p-1.5 rounded-lg transition-colors",
                      effectiveLayoutMode === "grouped"
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Layers className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayoutMode("grid")}
                    title="Galería continua"
                    className={cn(
                      "p-1.5 rounded-lg transition-colors",
                      effectiveLayoutMode === "grid"
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <LayoutGrid className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Gallery Body */}
          {isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-2xl overflow-hidden border border-border/60 bg-card animate-pulse"
                >
                  <div className="aspect-[9/16] bg-muted/60" />
                  <div className="p-3 flex gap-2">
                    <div className="h-9 flex-1 rounded-xl bg-muted/60" />
                    <div className="h-9 w-9 rounded-xl bg-muted/60" />
                  </div>
                </div>
              ))}
            </div>
          ) : displayedFlyers.length === 0 ? (
            <Card className="rounded-2xl border-dashed border-border/80 bg-card/50">
              <CardContent className="p-14 text-center flex flex-col items-center gap-3">
                <ImageIcon className="w-12 h-12 text-muted-foreground/50" />
                <p className="text-lg font-headline font-bold">
                  {allLiveFlyers.length === 0
                    ? "No hay flyers publicados en este momento"
                    : "No encontramos flyers para tu búsqueda"}
                </p>
                <p className="text-sm text-muted-foreground max-w-md">
                  {allLiveFlyers.length === 0
                    ? "Estamos preparando nuevas placas y promociones para las próximas salidas. ¡Volvé pronto!"
                    : "Probá con otro término o explorá todas las categorías disponibles."}
                </p>
                {(selectedFilter !== "all" || searchQuery) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSelectedFilter("all");
                      setSearchQuery("");
                      setSortBy("featured");
                    }}
                    className="mt-2 rounded-xl"
                  >
                    Ver todos los flyers
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : effectiveLayoutMode === "grid" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
              {displayedFlyers.map((flyer) => (
                <ClientFlyerCard
                  key={flyer.id}
                  flyer={flyer}
                  tour={flyer.tourId ? tourMap[flyer.tourId] : undefined}
                  onOpen={handleOpenFlyer}
                  onShare={handleShare}
                  onDownload={handleDownload}
                  onWhatsAppInquiry={handleWhatsAppInquiry}
                  copied={copiedId === flyer.id}
                />
              ))}
            </div>
          ) : (
            <div className="space-y-14">
              {groupedSections.promos.length > 0 && (
                <section className="space-y-5">
                  <div className="flex items-baseline justify-between border-b border-border/60 pb-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                        Destacados
                      </p>
                      <h2 className="text-2xl sm:text-3xl font-bold font-headline">
                        Promociones Especiales
                      </h2>
                    </div>
                    <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                      {groupedSections.promos.length}{" "}
                      {groupedSections.promos.length === 1 ? "flyer" : "flyers"}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                    {groupedSections.promos.map((flyer) => (
                      <ClientFlyerCard
                        key={flyer.id}
                        flyer={flyer}
                        onOpen={handleOpenFlyer}
                        onShare={handleShare}
                        onDownload={handleDownload}
                        onWhatsAppInquiry={handleWhatsAppInquiry}
                        copied={copiedId === flyer.id}
                      />
                    ))}
                  </div>
                </section>
              )}

              {groupedSections.tripGroups.map(({ tour, items }) => {
                const shortDate = formatShortDate(tour.date);
                const priceText = formatTourPrice(tour);
                return (
                  <section key={tour.id} className="space-y-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border/60 pb-3">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-baseline gap-2.5">
                          <h2 className="text-2xl sm:text-3xl font-bold font-headline">
                            {tour.destination}
                          </h2>
                          {tour.category && (
                            <span className="text-xs font-semibold uppercase tracking-widest text-primary">
                              · {CATEGORY_LABELS[tour.category]}
                            </span>
                          )}
                        </div>
                        {(shortDate || priceText) && (
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {[
                              shortDate ? `Salida ${shortDate}` : null,
                              tour.nights
                                ? `${tour.nights} ${tour.nights === 1 ? "noche" : "noches"}`
                                : null,
                              priceText ? `Desde ${priceText}` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                      </div>
                      <Link
                        href={`/booking/${tour.id}`}
                        prefetch={false}
                        className="text-xs sm:text-sm font-semibold text-primary hover:underline inline-flex items-center gap-1"
                      >
                        Ver viaje y reservar
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                      {items.map((flyer) => (
                        <ClientFlyerCard
                          key={flyer.id}
                          flyer={flyer}
                          tour={tour}
                          onOpen={handleOpenFlyer}
                          onShare={handleShare}
                          onDownload={handleDownload}
                          onWhatsAppInquiry={handleWhatsAppInquiry}
                          copied={copiedId === flyer.id}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}

              {groupedSections.other.length > 0 && (
                <section className="space-y-5">
                  <div className="flex items-baseline justify-between border-b border-border/60 pb-3">
                    <h2 className="text-2xl sm:text-3xl font-bold font-headline">
                      Más Novedades
                    </h2>
                    <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                      {groupedSections.other.length}{" "}
                      {groupedSections.other.length === 1 ? "flyer" : "flyers"}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                    {groupedSections.other.map((flyer) => (
                      <ClientFlyerCard
                        key={flyer.id}
                        flyer={flyer}
                        onOpen={handleOpenFlyer}
                        onShare={handleShare}
                        onDownload={handleDownload}
                        onWhatsAppInquiry={handleWhatsAppInquiry}
                        copied={copiedId === flyer.id}
                      />
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

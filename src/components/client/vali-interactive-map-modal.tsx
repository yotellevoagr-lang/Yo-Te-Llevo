"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  X,
  Compass,
  Snowflake,
  Sun,
  Globe,
  Flame,
  PiggyBank,
  ArrowRight,
  ChevronRight,
  Send,
  Sparkles,
  MapPin,
  Calendar,
  Timer,
  Loader2,
  Layers,
  Moon,
  CloudSun,
  CloudRain,
} from "lucide-react";
import type { Tour } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ValiMascotSvg } from "./vali-mascot-svg";
import type { ValiOutfit } from "@/lib/client-experience-utils";
import {
  calculateTripSavingsPlan,
  computeTourUrgencyBadges,
  extractDepartureDayWeather,
  isValidTourMapLocation,
  resolveDestinationMapPoint,
  resolveTourMapPoint,
  type DepartureDayWeatherSummary,
  type DestinationMapPoint,
  type MapClimate,
} from "@/lib/vali-experience-helpers";
import {
  getCachedPublicCatalogSync,
  getPublicCatalog,
  hydrateCatalogTours,
  isPublicCatalogConfigured,
} from "@/lib/public-catalog-client";
import { getAllFromCollection_client } from "@/lib/firestore-services";
import type {
  LeafletMapTripNode,
  MapCustomTarget,
  TileLayerStyle,
} from "./vali-leaflet-map";

const ValiLeafletMap = dynamic(
  () => import("./vali-leaflet-map").then((m) => m.ValiLeafletMap),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-muted/40 text-muted-foreground text-sm">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
        <span>Cargando mapa real...</span>
      </div>
    ),
  }
);

interface GuideChatMessage {
  id: string;
  role: "vali" | "user";
  text: string;
  tour?: Tour;
  point?: DestinationMapPoint;
}

type MapFilter = "all" | "playa" | "nieve" | "norte" | "internacional";

interface ValiInteractiveMapModalProps {
  open: boolean;
  onClose: () => void;
  tours: Tour[];
  availabilityMap?: Record<
    string,
    { occupiedCount: number; capacity: number; available: number }
  >;
  outfit?: ValiOutfit;
}

const FILTER_OPTIONS: Array<{ id: MapFilter; label: string; icon: typeof Compass }> = [
  { id: "all", label: "Todos", icon: Compass },
  { id: "playa", label: "Playa", icon: Sun },
  { id: "nieve", label: "Nieve", icon: Snowflake },
  { id: "norte", label: "Norte / Termas", icon: MapPin },
  { id: "internacional", label: "Internacional", icon: Globe },
];

function parseTourDateSafe(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  if (typeof raw === "object" && raw !== null && "toDate" in raw) {
    const fn = (raw as { toDate?: () => Date }).toDate;
    if (typeof fn === "function") {
      try {
        const d = fn();
        return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
      } catch {
        return null;
      }
    }
  }
  if (typeof raw === "object" && raw !== null && "seconds" in raw) {
    const secs = Number((raw as { seconds?: number }).seconds);
    if (Number.isFinite(secs)) {
      const d = new Date(secs * 1000);
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
  if (typeof raw === "string" || typeof raw === "number") {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

const forecastJsonCache = new Map<string, any>();

export function ValiInteractiveMapModal({
  open,
  onClose,
  tours,
  availabilityMap,
  outfit = "explorer",
}: ValiInteractiveMapModalProps) {
  const [mounted, setMounted] = useState(false);
  const [localTours, setLocalTours] = useState<Tour[]>(tours);
  const [isLoadingTours, setIsLoadingTours] = useState(false);
  const [localAvailability, setLocalAvailability] = useState<
    Record<string, { occupiedCount: number; capacity: number; available: number }>
  >(availabilityMap || {});
  const [weatherByTourId, setWeatherByTourId] = useState<
    Record<string, DepartureDayWeatherSummary>
  >({});
  const [filter, setFilter] = useState<MapFilter>("all");
  const [layerStyle, setLayerStyle] = useState<TileLayerStyle>("street");
  const [customTarget, setCustomTarget] = useState<MapCustomTarget | null>(null);
  const [activeTourId, setActiveTourId] = useState<string | null>(null);
  const [focusZoom, setFocusZoom] = useState(6);
  const [resetSignal, setResetSignal] = useState(0);
  const [inputValue, setInputValue] = useState("");
  const [isTouring, setIsTouring] = useState(false);
  const [messages, setMessages] = useState<GuideChatMessage[]>([]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const welcomedForCountRef = useRef<number>(-1);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Keep synced with parent tours when available
  useEffect(() => {
    if (tours.length > 0) {
      setLocalTours(tours);
    }
  }, [tours]);

  useEffect(() => {
    if (availabilityMap && Object.keys(availabilityMap).length > 0) {
      setLocalAvailability(availabilityMap);
    }
  }, [availabilityMap]);

  // Self-hydrate tours if Vali opened the map before R2/Firestore finished loading
  useEffect(() => {
    if (!open || localTours.length > 0) return;
    let cancelled = false;

    const loadFallbackTours = async () => {
      setIsLoadingTours(true);
      try {
        if (isPublicCatalogConfigured()) {
          const cached = getCachedPublicCatalogSync();
          if (cached?.tours?.length) {
            if (!cancelled) {
              setLocalTours(hydrateCatalogTours(cached.tours));
              if (cached.tripAvailability) setLocalAvailability(cached.tripAvailability);
              setIsLoadingTours(false);
            }
            return;
          }
          const catalog = await getPublicCatalog().catch(() => null);
          if (catalog?.tours?.length) {
            if (!cancelled) {
              setLocalTours(hydrateCatalogTours(catalog.tours));
              if (catalog.tripAvailability) setLocalAvailability(catalog.tripAvailability);
              setIsLoadingTours(false);
            }
            return;
          }
        }
        const firestoreTours = await getAllFromCollection_client<Tour>("tours").catch(
          () => [] as Tour[]
        );
        if (!cancelled && firestoreTours.length > 0) {
          setLocalTours(firestoreTours);
        }
      } finally {
        if (!cancelled) setIsLoadingTours(false);
      }
    };

    loadFallbackTours();
    return () => {
      cancelled = true;
    };
  }, [open, localTours.length]);

  const nodes = useMemo<LeafletMapTripNode[]>(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return localTours
      .filter((t) => {
        if (!t || t.isPublic === false || (t as { isArchived?: boolean }).isArchived) return false;
        const d = parseTourDateSafe(t.date);
        return d ? d >= today : false;
      })
      .sort((a, b) => {
        const da = parseTourDateSafe(a.date)?.getTime() ?? 0;
        const db = parseTourDateSafe(b.date)?.getTime() ?? 0;
        return da - db;
      })
      .map((tour) => ({
        tour,
        point: resolveTourMapPoint(tour),
      }))
      .map((node, idx, arr) => {
        // Slightly fan overlapping GPS markers so every trip pill remains clickable
        const sameSpot = arr
          .slice(0, idx)
          .filter(
            (other) =>
              Math.abs(other.point.lat - node.point.lat) < 0.08 &&
              Math.abs(other.point.lng - node.point.lng) < 0.08
          ).length;
        if (sameSpot === 0) return node;
        const angle = (sameSpot * 137.5 * Math.PI) / 180;
        const offsetDeg = 0.25 + Math.floor(sameSpot / 4) * 0.16;
        return {
          ...node,
          point: {
            ...node.point,
            lat: Number((node.point.lat + Math.sin(angle) * offsetDeg).toFixed(4)),
            lng: Number((node.point.lng + Math.cos(angle) * offsetDeg).toFixed(4)),
          },
        };
      });
  }, [localTours]);

  const filteredNodes = useMemo(() => {
    if (filter === "all") return nodes;
    if (filter === "playa") return nodes.filter((n) => n.point.climate === "playa");
    if (filter === "nieve") return nodes.filter((n) => n.point.climate === "nieve");
    if (filter === "norte") {
      return nodes.filter(
        (n) =>
          n.point.region === "norte" ||
          n.point.climate === "termas" ||
          n.point.region === "litoral"
      );
    }
    if (filter === "internacional") return nodes.filter((n) => n.point.region === "internacional");
    return nodes;
  }, [nodes, filter]);

  const fetchWeatherForNode = useCallback(async (node: LeafletMapTripNode) => {
    const tourId = node.tour.id;
    const latKey = node.point.lat.toFixed(2);
    const lngKey = node.point.lng.toFixed(2);
    const cacheKey = `${latKey},${lngKey}`;

    const applyJson = (json: any) => {
      const summary = extractDepartureDayWeather(json, node.tour.date);
      if (summary) {
        setWeatherByTourId((prev) =>
          prev[tourId] ? prev : { ...prev, [tourId]: summary }
        );
      }
    };

    const cached = forecastJsonCache.get(cacheKey);
    if (cached) {
      applyJson(cached);
      return;
    }

    try {
      const res = await fetch(
        `/api/weather/forecast?lat=${encodeURIComponent(node.point.lat.toFixed(4))}&lon=${encodeURIComponent(node.point.lng.toFixed(4))}`
      );
      if (!res.ok) return;
      const json = await res.json();
      forecastJsonCache.set(cacheKey, json);
      applyJson(json);
    } catch {
      // Ignore transient weather failures on the map modal
    }
  }, []);

  const focusNode = useCallback(
    (node: LeafletMapTripNode, introText?: string, zoomLevel = 7) => {
      setCustomTarget(null);
      setActiveTourId(node.tour.id);
      setFocusZoom(zoomLevel);
      void fetchWeatherForNode(node);

      const depDate = parseTourDateSafe(node.tour.date);
      const dateStr = depDate
        ? depDate.toLocaleDateString("es-AR", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })
        : "Próximamente";

      setMessages((prev) => [
        ...prev.slice(-18),
        {
          id: `vali-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: "vali",
          text:
            introText ||
            `📍 ¡Volamos a **${node.tour.destination}**! (${node.point.country} · Salida: ${dateStr}). Tocá el botón si querés reservar o pedime otro destino.`,
          tour: node.tour,
          point: node.point,
        },
      ]);
    },
    [fetchWeatherForNode]
  );

  // Welcome message when modal opens or finishes loading destinations
  useEffect(() => {
    if (!open) {
      setIsTouring(false);
      welcomedForCountRef.current = -1;
      return;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open || isLoadingTours) return;
    if (welcomedForCountRef.current === nodes.length) return;
    welcomedForCountRef.current = nodes.length;

    setFilter("all");
    if (nodes.length > 0) {
      const first = nodes[0];
      setResetSignal((s) => s + 1);
      setActiveTourId(first.tour.id);
      void fetchWeatherForNode(first);
      setMessages([
        {
          id: "map-welcome",
          role: "vali",
          text: `🗺️ ¡Bienvenidos al **Mapa Interactivo**! Tengo **${nodes.length} salidas públicas** ubicadas en el mapa real. Tocá cualquier pin de precio, cambiá a **Satélite**, o escribime *"llevame a [destino]"* y vuelo hasta ahí.`,
          tour: first.tour,
          point: first.point,
        },
      ]);
    } else {
      setActiveTourId(null);
      setMessages([
        {
          id: "map-empty",
          role: "vali",
          text: "🗺️ ¡Bienvenidos al Mapa Interactivo! Todavía no encontramos salidas públicas futuras cargadas. Apenas se publiquen van a aparecer ubicadas acá.",
        },
      ]);
    }
  }, [open, isLoadingTours, nodes, fetchWeatherForNode]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Guided auto-tour flying smoothly across real map locations
  useEffect(() => {
    if (!open || !isTouring || filteredNodes.length <= 1) return;
    const timer = window.setInterval(() => {
      const idx = filteredNodes.findIndex((n) => n.tour.id === activeTourId);
      const nextIdx = (idx + 1) % filteredNodes.length;
      const next = filteredNodes[nextIdx];
      if (next) {
        focusNode(
          next,
          `🧭 Parada ${nextIdx + 1} de ${filteredNodes.length}: **${next.tour.destination}** — ¡mirá dónde queda en el mapa real!`,
          7
        );
      }
    }, 5200);
    return () => window.clearInterval(timer);
  }, [open, isTouring, filteredNodes, activeTourId, focusNode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const handleResetView = () => {
    setIsTouring(false);
    setCustomTarget(null);
    setResetSignal((s) => s + 1);
  };

  const handleNextStop = () => {
    setIsTouring(false);
    if (filteredNodes.length === 0) return;
    const idx = filteredNodes.findIndex((n) => n.tour.id === activeTourId);
    const next = filteredNodes[(idx + 1) % filteredNodes.length];
    if (next) focusNode(next, undefined, 7);
  };

  const handleCheapest = () => {
    setIsTouring(false);
    if (nodes.length === 0) return;
    const cheapest = [...nodes].sort((a, b) => (a.tour.price || 0) - (b.tour.price || 0))[0];
    if (cheapest) {
      focusNode(
        cheapest,
        `💰 ¡El viaje más económico ahora es **${cheapest.tour.destination}**! Te llevo directo en el mapa.`,
        8
      );
    }
  };

  const handleClimateQuick = (climate: MapClimate, label: string) => {
    setIsTouring(false);
    const matchFilter: MapFilter =
      climate === "playa" ? "playa" : climate === "nieve" ? "nieve" : "norte";
    setFilter(matchFilter);
    const target = nodes.find((n) => n.point.climate === climate);
    if (target) {
      focusNode(target, `✨ Te muestro **${label}**: volamos a **${target.tour.destination}**.`, 7);
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: `vali-none-${Date.now()}`,
          role: "vali",
          text: `Hoy no encuentro una salida de **${label}** publicada, pero podés mirar los demás pines del mapa.`,
        },
      ]);
    }
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = inputValue.trim();
    if (!text) return;
    setInputValue("");
    setIsTouring(false);

    setMessages((prev) => [
      ...prev.slice(-18),
      { id: `user-${Date.now()}`, role: "user", text },
    ]);

    const q = text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

    if (/barat|econom|menor precio|accesib/.test(q)) {
      handleCheapest();
      return;
    }
    if (/nieve|frio|invierno|patagonia|esqui/.test(q)) {
      handleClimateQuick("nieve", "nieve y montaña");
      return;
    }
    if (/playa|mar|calor|verano/.test(q)) {
      handleClimateQuick("playa", "playa");
      return;
    }
    if (/terma|relax/.test(q)) {
      handleClimateQuick("termas", "termas");
      return;
    }
    if (/siguient|otro|prox/.test(q)) {
      handleNextStop();
      return;
    }
    if (/alejar|zoom out|todo el mapa|reset/.test(q)) {
      handleResetView();
      setMessages((prev) => [
        ...prev,
        {
          id: `vali-rst-${Date.now()}`,
          role: "vali",
          text: "🔎 ¡Listo! Te alejé el mapa para ver todos los destinos juntos.",
        },
      ]);
      return;
    }
    if (/recorrido|tour|guiame/.test(q)) {
      setIsTouring(true);
      setMessages((prev) => [
        ...prev,
        {
          id: `vali-tour-${Date.now()}`,
          role: "vali",
          text: "🧭 ¡Arrancamos el recorrido guiado! Voy volando por cada destino.",
        },
      ]);
      return;
    }

    const tokens = q.split(/\s+/).filter((w) => w.length >= 3);
    const matched = nodes.find((n) => {
      const target = `${n.tour.destination} ${n.point.label} ${n.point.country} ${n.point.region}`
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      return tokens.some((tok) => target.includes(tok));
    });

    if (matched) {
      setFilter("all");
      focusNode(
        matched,
        `🎯 ¡Encontrado! Te llevo en el mapa hasta **${matched.tour.destination}** (${matched.point.country}).`,
        8
      );
      return;
    }

    const knownDestRegex =
      /\b(ushuaia|calafate|glaciar|chalten|madryn|bariloche|bolson|san martin|angostura|las grutas|mar del plata|mardel|gesell|pinamar|san bernardo|buenos aires|caba|tigre|rosario|santa fe|federacion|colon|entre rios|rio hondo|carlos paz|cordoba|belgrano|mina clavero|merlo|san luis|mendoza|san rafael|san juan|tucuman|salta|cafayate|jujuy|purmamarca|tilcara|humahuaca|cataratas|iguazu|punta del este|montevideo|colonia|uruguay|florianopolis|floripa|camboriu|brasil|rio de janeiro|buzios|santiago|chile|cusco|machu picchu|peru)\b/;

    if (knownDestRegex.test(q)) {
      const point = resolveDestinationMapPoint(text);
      setCustomTarget({
        lat: point.lat,
        lng: point.lng,
        label: point.label,
        zoom: 8,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `vali-explore-${Date.now()}`,
          role: "vali",
          text: `📍 Volamos a **${point.label}** (${point.country}). Hoy no hay fecha pública cargada para este destino, pero podés ver las próximas salidas en **/tours** o consultar con un asesor.`,
        },
      ]);
      return;
    }

    setMessages((prev) => [
      ...prev,
      {
        id: `vali-miss-${Date.now()}`,
        role: "vali",
        text: `Mmm, no ubiqué ese destino. Probá escribiendo por ejemplo *"Bariloche"*, *"Mendoza"*, *"Cataratas"*, *"Brasil"* o *"Ushuaia"*.`,
      },
    ]);
  };

  if (!open || !mounted) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mapa Interactivo de Destinos guiado por Vali"
      className="fixed inset-0 z-[75] flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/60 backdrop-blur-md animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-6xl h-[92vh] sm:h-[86vh] rounded-3xl border border-white/15 bg-background/95 shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-[1.5fr_1fr]">
        {/* LEFT: Real Interactive Leaflet Map */}
        <div className="relative flex flex-col min-h-[42vh] lg:min-h-0 overflow-hidden bg-slate-100 dark:bg-slate-900">
          {/* Clean Fixed Toolbar Above Map (zero overlap, zero horizontal scrollbar) */}
          <div className="relative z-10 px-3 py-2 border-b border-border bg-card/95 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-1">
              {FILTER_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = filter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setIsTouring(false);
                      setCustomTarget(null);
                      setFilter(opt.id);
                      setResetSignal((s) => s + 1);
                    }}
                    className={cn(
                      "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition-all border",
                      active
                        ? "bg-primary text-primary-foreground border-primary shadow-sm"
                        : "bg-background text-foreground/80 border-border hover:bg-muted"
                    )}
                  >
                    <Icon className="w-3 h-3 shrink-0" />
                    {opt.id === "norte" ? "Norte" : opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-0.5 rounded-full bg-muted/70 border border-border p-0.5 shrink-0">
              {(
                [
                  { id: "street", label: "Mapa", Icon: Layers },
                  { id: "satellite", label: "Satélite", Icon: Globe },
                  { id: "dark", label: "Oscuro", Icon: Moon },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = layerStyle === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setLayerStyle(id)}
                    className={cn(
                      "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all",
                      active
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-foreground/75 hover:text-foreground"
                    )}
                  >
                    <Icon className="w-3 h-3 shrink-0" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 w-full h-full relative min-h-0">
            <ValiLeafletMap
              nodes={filteredNodes}
              activeTourId={activeTourId}
              layerStyle={layerStyle}
              customTarget={customTarget}
              focusZoom={focusZoom}
              resetSignal={resetSignal}
              onSelectNode={(node) => {
                setIsTouring(false);
                focusNode(node, undefined, 8);
              }}
            />

            {/* Bottom status pill */}
            <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-background/95 text-foreground border border-border/80 px-3 py-1 backdrop-blur-md shadow-md font-medium">
                {isLoadingTours ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin text-primary" />
                    Buscando salidas...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3 h-3 text-primary" />
                    {filteredNodes.length}{" "}
                    {filteredNodes.length === 1 ? "destino visible" : "destinos visibles"}
                    {isTouring ? " · Recorrido activo" : ""}
                  </>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT: Special Vali Map-Guide Chat */}
        <div className="flex flex-col bg-card text-foreground min-h-0 border-t lg:border-t-0 lg:border-l border-border">
          {/* Header */}
          <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 bg-muted/35">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-primary/10 border border-primary/25 flex items-center justify-center shrink-0 overflow-hidden">
                <ValiMascotSvg size={34} mood="map_check" outfit={outfit} />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-headline font-bold truncate leading-tight">
                  Vali · Guía de Mapa
                </h2>
                <p className="text-[11px] text-muted-foreground truncate">
                  {isTouring
                    ? "Volando por cada destino..."
                    : "Tocá un pin o pedime que vuele a un lugar"}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-full shrink-0"
              onClick={onClose}
              aria-label="Cerrar mapa interactivo"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>

          {/* Quick Map Guide Controls */}
          <div className="px-3 py-2 border-b border-border/60 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setIsTouring((v) => !v)}
              className={cn(
                "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap border transition-colors shrink-0",
                isTouring
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background hover:bg-muted border-border"
              )}
            >
              <Compass className="w-3 h-3" />
              {isTouring ? "Pausar tour" : "Recorrido guiado"}
            </button>
            <button
              type="button"
              onClick={handleNextStop}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap border border-border bg-background hover:bg-muted shrink-0"
            >
              Siguiente
              <ChevronRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={handleCheapest}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap border border-border bg-background hover:bg-muted shrink-0"
            >
              Más económico
            </button>
          </div>

          {/* Chat Feed */}
          <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3 min-h-0">
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              const avail = msg.tour ? localAvailability[msg.tour.id] : undefined;
              const urgency = msg.tour ? computeTourUrgencyBadges(msg.tour, avail) : [];
              const savings = msg.tour
                ? calculateTripSavingsPlan(msg.tour.price, msg.tour.date, msg.tour.currency)
                : null;
              const currencySymbol = msg.tour?.currency === "USD" ? "U$S" : "$";
              const depDate = msg.tour ? parseTourDateSafe(msg.tour.date) : null;
              const tourWeather = msg.tour ? weatherByTourId[msg.tour.id] : undefined;
              const hasExactPin = msg.tour ? isValidTourMapLocation(msg.tour.mapLocation) : false;

              return (
                <div
                  key={msg.id}
                  className={cn("flex flex-col gap-1.5", isUser ? "items-end" : "items-start")}
                >
                  <div
                    className={cn(
                      "max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed shadow-sm",
                      isUser
                        ? "bg-primary text-primary-foreground rounded-br-sm"
                        : "bg-muted/70 text-foreground border border-border/60 rounded-bl-sm"
                    )}
                  >
                    {msg.text.split("**").map((part, i) =>
                      i % 2 === 1 ? <strong key={i}>{part}</strong> : <span key={i}>{part}</span>
                    )}
                  </div>

                  {msg.tour && !isUser && (
                    <div className="w-full max-w-[95%] rounded-2xl border border-border/80 bg-background p-3 shadow-sm space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-headline font-bold text-sm text-foreground leading-snug">
                            {msg.tour.destination}
                          </p>
                          <p className="text-[11px] text-muted-foreground inline-flex items-center gap-1 mt-0.5">
                            <Calendar className="w-3 h-3 text-primary" />
                            {depDate
                              ? depDate.toLocaleDateString("es-AR", {
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                })
                              : "Próximamente"}
                            {msg.point && ` · ${msg.point.country}`}
                          </p>
                          {hasExactPin && msg.tour.mapLocation?.label && (
                            <p className="text-[11px] text-primary/90 inline-flex items-center gap-1 mt-0.5 truncate max-w-full">
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span className="truncate">{msg.tour.mapLocation.label}</span>
                            </p>
                          )}
                        </div>
                        <span className="text-sm font-extrabold tabular-nums text-foreground shrink-0">
                          {currencySymbol}
                          {(msg.tour.price || 0).toLocaleString("es-AR")}
                        </span>
                      </div>

                      {urgency.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {urgency.map((u) => (
                            <span
                              key={u.kind}
                              className={cn(
                                "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold",
                                u.kind === "sold_out"
                                  ? "bg-red-500/15 text-red-600 dark:text-red-400"
                                  : "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                              )}
                            >
                              {u.kind === "low_seats" && <Flame className="w-2.5 h-2.5" />}
                              {u.kind === "closing_soon" && <Timer className="w-2.5 h-2.5" />}
                              {u.label}
                            </span>
                          ))}
                        </div>
                      )}

                      {tourWeather && (
                        <div className="inline-flex flex-wrap items-center gap-1.5 rounded-lg bg-sky-500/10 border border-sky-500/20 px-2 py-1 text-[11px] text-sky-900 dark:text-sky-200">
                          <CloudSun className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                          {tourWeather.mode === "departure_day" ? (
                            <>
                              <span className="font-semibold">Salida:</span>
                              <span>{tourWeather.summary}</span>
                              <span className="tabular-nums font-bold">
                                {tourWeather.max}°/{tourWeather.min}°
                              </span>
                              {tourWeather.rainProb > 0 && (
                                <span className="inline-flex items-center gap-0.5 tabular-nums text-sky-700 dark:text-sky-300">
                                  <CloudRain className="w-3 h-3" />
                                  {tourWeather.rainProb}%
                                </span>
                              )}
                            </>
                          ) : (
                            <>
                              <span className="font-semibold">Ahora:</span>
                              <span>{tourWeather.summary}</span>
                              <span className="tabular-nums font-bold">{tourWeather.temp}°</span>
                            </>
                          )}
                        </div>
                      )}

                      {savings && (
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 font-medium">
                          <PiggyBank className="w-3 h-3 shrink-0" />
                          {savings.shortLabel}
                        </p>
                      )}

                      <Button
                        asChild
                        size="sm"
                        className="w-full rounded-xl h-8 text-xs font-semibold gap-1.5"
                        onClick={onClose}
                      >
                        <Link href={`/booking/${msg.tour.id}`} prefetch={false}>
                          Reservar este viaje
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={chatEndRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={handleChatSubmit}
            className="p-3 border-t border-border bg-muted/20 flex items-center gap-2"
          >
            <Input
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder='Ej: "llevame a Mendoza", "nieve", "más barato"...'
              className="rounded-xl text-xs sm:text-sm h-9"
            />
            <Button
              type="submit"
              size="icon"
              className="rounded-xl h-9 w-9 shrink-0"
              aria-label="Enviar al mapa"
            >
              <Send className="w-4 h-4" />
            </Button>
          </form>
        </div>
      </div>
    </div>,
    document.body
  );
}

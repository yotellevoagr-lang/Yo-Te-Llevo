"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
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
  resolveDestinationMapPoint,
  type DestinationMapPoint,
  type MapClimate,
} from "@/lib/vali-experience-helpers";

interface MapTripNode {
  tour: Tour;
  point: DestinationMapPoint;
}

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
  availabilityMap?: Record<string, { occupiedCount: number; capacity: number; available: number }>;
  outfit?: ValiOutfit;
}

const VIEW_W = 560;
const VIEW_H = 720;

const FILTER_OPTIONS: Array<{ id: MapFilter; label: string; icon: typeof Compass }> = [
  { id: "all", label: "Todos", icon: Compass },
  { id: "playa", label: "Playa", icon: Sun },
  { id: "nieve", label: "Nieve", icon: Snowflake },
  { id: "norte", label: "Norte / Termas", icon: MapPin },
  { id: "internacional", label: "Internacional", icon: Globe },
];

export function ValiInteractiveMapModal({
  open,
  onClose,
  tours,
  availabilityMap,
  outfit = "explorer",
}: ValiInteractiveMapModalProps) {
  const [mounted, setMounted] = useState(false);
  const [filter, setFilter] = useState<MapFilter>("all");
  const [activeTourId, setActiveTourId] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [inputValue, setInputValue] = useState("");
  const [isTouring, setIsTouring] = useState(false);
  const [messages, setMessages] = useState<GuideChatMessage[]>([]);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const nodes = useMemo<MapTripNode[]>(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return tours
      .filter((t) => {
        if (!t || t.isPublic === false || (t as { isArchived?: boolean }).isArchived) return false;
        const d = (t.date as any)?.toDate ? (t.date as any).toDate() : new Date(t.date);
        return !Number.isNaN(d.getTime()) && d >= now;
      })
      .map((tour) => ({
        tour,
        point: resolveDestinationMapPoint(tour.destination || ""),
      }))
      .map((node, idx, arr) => {
        // Slightly fan overlapping pins so every trip stays clickable
        const sameSpot = arr.slice(0, idx).filter(
          (other) => Math.abs(other.point.x - node.point.x) < 10 && Math.abs(other.point.y - node.point.y) < 10
        ).length;
        if (sameSpot === 0) return node;
        const angle = (sameSpot * 137.5 * Math.PI) / 180;
        const radius = 16 + Math.floor(sameSpot / 4) * 10;
        return {
          ...node,
          point: {
            ...node.point,
            x: Math.max(36, Math.min(VIEW_W - 36, Math.round(node.point.x + Math.cos(angle) * radius))),
            y: Math.max(36, Math.min(VIEW_H - 36, Math.round(node.point.y + Math.sin(angle) * radius))),
          },
        };
      });
  }, [tours]);

  const filteredNodes = useMemo(() => {
    if (filter === "all") return nodes;
    if (filter === "playa") return nodes.filter((n) => n.point.climate === "playa");
    if (filter === "nieve") return nodes.filter((n) => n.point.climate === "nieve");
    if (filter === "norte") return nodes.filter((n) => n.point.region === "norte" || n.point.climate === "termas" || n.point.region === "litoral");
    if (filter === "internacional") return nodes.filter((n) => n.point.region === "internacional");
    return nodes;
  }, [nodes, filter]);

  const focusNode = useCallback(
    (node: MapTripNode, introText?: string, zoomLevel = 1.65) => {
      setActiveTourId(node.tour.id);
      setScale(zoomLevel);
      // Center camera smoothly on the selected destination point
      const dx = (VIEW_W / 2 - node.point.x) * zoomLevel * 0.72;
      const dy = (VIEW_H / 2 - node.point.y) * zoomLevel * 0.72;
      setPan({ x: dx, y: dy });

      const depDate = (node.tour.date as any)?.toDate ? (node.tour.date as any).toDate() : new Date(node.tour.date);
      const dateStr = !Number.isNaN(depDate.getTime())
        ? depDate.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" })
        : "Próximamente";

      setMessages((prev) => [
        ...prev.slice(-18),
        {
          id: `vali-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: "vali",
          text:
            introText ||
            `📍 ¡Acá llegamos a **${node.tour.destination}**! (${node.point.country} · Salida: ${dateStr}). Tocá el botón si querés reservar o pedime otro destino.`,
          tour: node.tour,
          point: node.point,
        },
      ]);
    },
    []
  );

  // Welcome message when modal opens
  useEffect(() => {
    if (!open) {
      setIsTouring(false);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const first = nodes[0];
    setScale(1);
    setPan({ x: 0, y: 0 });
    setFilter("all");
    setActiveTourId(first?.tour.id ?? null);
    setMessages([
      {
        id: "map-welcome",
        role: "vali",
        text: first
          ? `🗺️ ¡Bienvenidos al **Mapa Interactivo**! Tengo **${nodes.length} salidas públicas** cargadas. Tocá cualquier pin, usá los botones rápidos o escribime *"llevame a [destino]"* y yo muevo el mapa por vos.`
          : "🗺️ ¡Bienvenidos al Mapa Interactivo! Todavía no hay salidas públicas cargadas, pero apenas se publiquen van a aparecer acá.",
        tour: first?.tour,
        point: first?.point,
      },
    ]);

    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, nodes]);

  // Auto-scroll guide chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Guided tour mode where Vali moves the map across destinations automatically
  useEffect(() => {
    if (!open || !isTouring || filteredNodes.length <= 1) return;
    const timer = window.setInterval(() => {
      const idx = filteredNodes.findIndex((n) => n.tour.id === activeTourId);
      const next = filteredNodes[(idx + 1) % filteredNodes.length];
      if (next) {
        focusNode(
          next,
          `🧭 Parada ${(idx + 1) % filteredNodes.length + 1} de ${filteredNodes.length}: **${next.tour.destination}** — ¡mirá dónde queda en el mapa!`,
          1.55
        );
      }
    }, 5200);
    return () => window.clearInterval(timer);
  }, [open, isTouring, filteredNodes, activeTourId, focusNode]);

  // Close on Escape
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
    setScale(1);
    setPan({ x: 0, y: 0 });
  };

  const handleNextStop = () => {
    setIsTouring(false);
    if (filteredNodes.length === 0) return;
    const idx = filteredNodes.findIndex((n) => n.tour.id === activeTourId);
    const next = filteredNodes[(idx + 1) % filteredNodes.length];
    if (next) focusNode(next);
  };

  const handleCheapest = () => {
    setIsTouring(false);
    if (nodes.length === 0) return;
    const cheapest = [...nodes].sort((a, b) => (a.tour.price || 0) - (b.tour.price || 0))[0];
    if (cheapest) {
      focusNode(
        cheapest,
        `💰 ¡El viaje más económico ahora es **${cheapest.tour.destination}**! Te acerco el mapa para que lo ubiques.`,
        1.7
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
      focusNode(target, `✨ Te muestro **${label}**: arrancamos por **${target.tour.destination}**.`, 1.65);
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: `vali-none-${Date.now()}`,
          role: "vali",
          text: `Hoy no encuentro una salida con clima de **${label}** publicada, pero podés mirar los demás pines del mapa.`,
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
        { id: `vali-rst-${Date.now()}`, role: "vali", text: "🔎 ¡Listo! Te alejé el mapa para ver todos los destinos juntos." },
      ]);
      return;
    }
    if (/recorrido|tour|guiame/.test(q)) {
      setIsTouring(true);
      setMessages((prev) => [
        ...prev,
        { id: `vali-tour-${Date.now()}`, role: "vali", text: "🧭 ¡Arrancamos el recorrido guiado! Voy moviendo el mapa por cada salida." },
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
        `🎯 ¡Encontrado! Muevo el mapa hacia **${matched.tour.destination}** (${matched.point.country}).`,
        1.75
      );
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: `vali-miss-${Date.now()}`,
          role: "vali",
          text: `Mmm, no ubiqué ese destino entre las salidas públicas de hoy. Probá con los filtros, tocá un pin o decime *"nieve"*, *"playa"* o *"el más barato"*.`,
        },
      ]);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setIsTouring(false);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  if (!open || !mounted) return null;

  const activeNode = filteredNodes.find((n) => n.tour.id === activeTourId) || nodes.find((n) => n.tour.id === activeTourId) || null;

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
      <div className="relative w-full max-w-6xl h-[92vh] sm:h-[86vh] rounded-3xl border border-white/15 bg-background/95 shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-[1.45fr_1fr]">
        {/* LEFT: Interactive Map Canvas */}
        <div className="relative bg-gradient-to-b from-sky-950 via-slate-900 to-slate-950 text-white overflow-hidden min-h-[38vh] lg:min-h-0 flex flex-col">
          {/* Top Filter Bar */}
          <div className="relative z-20 flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-950/70 border-b border-white/10 backdrop-blur-sm">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {FILTER_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = filter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setIsTouring(false);
                      setFilter(opt.id);
                    }}
                    className={cn(
                      "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap transition-all shrink-0",
                      active
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "bg-white/10 text-white/80 hover:bg-white/20"
                    )}
                  >
                    <Icon className="w-3 h-3" />
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="hidden sm:flex items-center gap-1 shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-white/80 hover:text-white hover:bg-white/15"
                onClick={() => setScale((s) => Math.min(2.4, Number((s + 0.25).toFixed(2))))}
                aria-label="Acercar mapa"
              >
                <ZoomIn className="w-4 h-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-white/80 hover:text-white hover:bg-white/15"
                onClick={() => setScale((s) => Math.max(0.85, Number((s - 0.25).toFixed(2))))}
                aria-label="Alejar mapa"
              >
                <ZoomOut className="w-4 h-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-white/80 hover:text-white hover:bg-white/15"
                onClick={handleResetView}
                aria-label="Restablecer vista"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>

          {/* Interactive SVG Map Surface */}
          <div
            className="relative flex-1 overflow-hidden cursor-grab active:cursor-grabbing select-none touch-none"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
          >
            <div
              className="absolute inset-0 flex items-center justify-center transition-transform duration-700 ease-out"
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
              }}
            >
              <svg
                viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
                className="w-full h-full max-w-[540px] max-h-[680px]"
                aria-label="Mapa regional de destinos turísticos"
              >
                <defs>
                  <pattern id="ytlMapGrid" width="40" height="40" patternUnits="userSpaceOnUse">
                    <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="1" />
                  </pattern>
                  <radialGradient id="ytlOceanGlow" cx="50%" cy="45%" r="55%">
                    <stop offset="0%" stopColor="rgba(56,189,248,0.16)" />
                    <stop offset="100%" stopColor="rgba(15,23,42,0)" />
                  </radialGradient>
                </defs>

                <rect width={VIEW_W} height={VIEW_H} fill="url(#ytlMapGrid)" />
                <rect width={VIEW_W} height={VIEW_H} fill="url(#ytlOceanGlow)" />

                {/* Regional context silhouettes (Chile, Bolivia/Peru, Paraguay, Brasil, Uruguay) */}
                <path
                  d="M150 40 L230 30 L270 95 L235 120 L185 110 L140 70 Z"
                  fill="rgba(71,85,105,0.28)"
                  stroke="rgba(148,163,184,0.28)"
                  strokeWidth="1"
                />
                <path
                  d="M270 40 L520 55 L535 190 L470 270 L410 250 L360 175 L295 150 L265 95 Z"
                  fill="rgba(16,185,129,0.14)"
                  stroke="rgba(52,211,153,0.32)"
                  strokeWidth="1.2"
                />
                <path
                  d="M155 112 L188 125 L176 285 L168 430 L176 585 L196 655 L170 660 L145 565 L140 390 L132 230 Z"
                  fill="rgba(71,85,105,0.28)"
                  stroke="rgba(148,163,184,0.28)"
                  strokeWidth="1"
                />
                <path
                  d="M368 272 L438 268 L442 332 L388 338 Z"
                  fill="rgba(56,189,248,0.16)"
                  stroke="rgba(125,211,252,0.32)"
                  strokeWidth="1.1"
                />

                {/* Argentina Main Silhouette */}
                <path
                  d="M225 96 L275 102 L322 142 L390 156 L422 178 L398 205 L378 242 L368 292 L382 325 L368 358 L352 384 L318 398 L296 426 L312 468 L286 520 L268 575 L242 622 L272 658 L254 682 L212 652 L192 605 L186 530 L172 455 L178 380 L166 305 L176 232 L195 162 Z"
                  fill="rgba(30,58,138,0.45)"
                  stroke="rgba(96,165,250,0.68)"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />

                {/* Region labels */}
                <text x="275" y="138" fill="rgba(226,232,240,0.4)" fontSize="10" fontWeight="700" textAnchor="middle" letterSpacing="2">NORTE</text>
                <text x="275" y="295" fill="rgba(226,232,240,0.4)" fontSize="10" fontWeight="700" textAnchor="middle" letterSpacing="2">CENTRO</text>
                <text x="235" y="510" fill="rgba(226,232,240,0.4)" fontSize="10" fontWeight="700" textAnchor="middle" letterSpacing="2">PATAGONIA</text>
                <text x="455" y="155" fill="rgba(110,231,183,0.45)" fontSize="10" fontWeight="700" textAnchor="middle" letterSpacing="2">BRASIL</text>
                <text x="415" y="308" fill="rgba(125,211,252,0.5)" fontSize="8" fontWeight="700" textAnchor="middle" letterSpacing="1">URUGUAY</text>

                {/* Active Route Line from Santa Fe/Rosario hub to active pin */}
                {activeNode && (
                  <path
                    d={`M 325 278 Q ${(325 + activeNode.point.x) / 2} ${Math.min(278, activeNode.point.y) - 45} ${activeNode.point.x} ${activeNode.point.y}`}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="2.5"
                    strokeDasharray="6 6"
                    opacity="0.85"
                  />
                )}

                {/* Origin Hub */}
                <g transform="translate(325, 278)">
                  <circle r="5" fill="#94a3b8" stroke="#0f172a" strokeWidth="1.5" />
                  <text y="-9" textAnchor="middle" fontSize="8" fill="rgba(226,232,240,0.65)" fontWeight="600">Salida</text>
                </g>

                {/* Tour Destination Pins */}
                {filteredNodes.map((node) => {
                  const isActive = node.tour.id === activeTourId;
                  const pinColor =
                    node.point.climate === "nieve"
                      ? "#38bdf8"
                      : node.point.climate === "playa"
                        ? "#f59e0b"
                        : node.point.climate === "termas"
                          ? "#a78bfa"
                          : "#10b981";
                  return (
                    <g
                      key={node.tour.id}
                      transform={`translate(${node.point.x}, ${node.point.y})`}
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsTouring(false);
                        focusNode(node);
                      }}
                    >
                      {isActive && (
                        <circle r="20" fill={pinColor} opacity="0.22">
                          <animate attributeName="r" values="10;24;10" dur="1.8s" repeatCount="indefinite" />
                          <animate attributeName="opacity" values="0.35;0.05;0.35" dur="1.8s" repeatCount="indefinite" />
                        </circle>
                      )}
                      <circle
                        r={isActive ? 9 : 6.5}
                        fill={pinColor}
                        stroke="#ffffff"
                        strokeWidth={isActive ? 2.5 : 1.5}
                      />
                      <text
                        y={isActive ? -14 : 17}
                        textAnchor="middle"
                        fontSize={isActive ? 11 : 9}
                        fontWeight={isActive ? 800 : 600}
                        fill="#f8fafc"
                        stroke="rgba(2,6,23,0.85)"
                        strokeWidth="3"
                        paintOrder="stroke"
                      >
                        {node.point.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Bottom status pill */}
            <div className="pointer-events-none absolute bottom-3 left-3.5 right-3.5 flex items-center justify-between gap-2 text-[11px] text-white/75">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/75 border border-white/10 px-3 py-1 backdrop-blur-sm">
                <Sparkles className="w-3 h-3 text-sky-400" />
                {filteredNodes.length} {filteredNodes.length === 1 ? "destino visible" : "destinos visibles"}
                {isTouring ? " · Recorrido automático activo" : ""}
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-slate-950/75 border border-white/10 px-3 py-1 backdrop-blur-sm">
                Arrastrá o tocá un pin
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
                  {isTouring ? "Moviendo el mapa por vos..." : "Tocá un destino o pedime que lo mueva"}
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
              const avail = msg.tour ? availabilityMap?.[msg.tour.id] : undefined;
              const urgency = msg.tour ? computeTourUrgencyBadges(msg.tour, avail) : [];
              const savings = msg.tour ? calculateTripSavingsPlan(msg.tour.price, msg.tour.date, msg.tour.currency) : null;
              const currencySymbol = msg.tour?.currency === "USD" ? "U$S" : "$";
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
                            {new Date(msg.tour.date).toLocaleDateString("es-AR", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                            {msg.point && ` · ${msg.point.country}`}
                          </p>
                        </div>
                        <span className="text-sm font-extrabold tabular-nums text-foreground shrink-0">
                          {currencySymbol}{(msg.tour.price || 0).toLocaleString("es-AR")}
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

                      {savings && (
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 font-medium">
                          <PiggyBank className="w-3 h-3 shrink-0" />
                          {savings.shortLabel}
                        </p>
                      )}

                      <Button asChild size="sm" className="w-full rounded-xl h-8 text-xs font-semibold gap-1.5" onClick={onClose}>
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
          <form onSubmit={handleChatSubmit} className="p-3 border-t border-border bg-muted/20 flex items-center gap-2">
            <Input
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder='Ej: "llevame a Mendoza", "nieve", "más barato"...'
              className="rounded-xl text-xs sm:text-sm h-9"
            />
            <Button type="submit" size="icon" className="rounded-xl h-9 w-9 shrink-0" aria-label="Enviar al mapa">
              <Send className="w-4 h-4" />
            </Button>
          </form>
        </div>
      </div>
    </div>,
    document.body
  );
}

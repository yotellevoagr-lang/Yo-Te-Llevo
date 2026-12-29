"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Tour } from "@/lib/types";
import type { DestinationMapPoint } from "@/lib/vali-experience-helpers";
import { cn } from "@/lib/utils";
import { Globe, Layers, Moon, Plus, Minus, LocateFixed } from "lucide-react";

export interface LeafletMapTripNode {
  tour: Tour;
  point: DestinationMapPoint;
}

type TileLayerStyle = "voyager" | "satellite" | "dark";

interface ValiLeafletMapProps {
  nodes: LeafletMapTripNode[];
  activeTourId: string | null;
  focusZoom?: number;
  resetSignal: number;
  onSelectNode: (node: LeafletMapTripNode) => void;
}

const HUB_COORDS: [number, number] = [-32.9442, -60.6505];
const ARGENTINA_CENTER: [number, number] = [-34.6, -63.6];

const TILE_LAYERS: Record<
  TileLayerStyle,
  { url: string; attribution: string; maxZoom: number; label: string }
> = {
  voyager: {
    url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
    attribution: "&copy; OpenStreetMap &copy; CARTO",
    maxZoom: 18,
    label: "Mapa",
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri",
    maxZoom: 18,
    label: "Satélite",
  },
  dark: {
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    attribution: "&copy; OpenStreetMap &copy; CARTO",
    maxZoom: 18,
    label: "Oscuro",
  },
};

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatCompactPrice(price: number, currency?: string): string {
  const sym = currency === "USD" ? "U$S" : "$";
  if (!price || price <= 0) return "";
  if (price >= 1_000_000) {
    return `${sym}${(price / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (price >= 1000) {
    return `${sym}${Math.round(price / 1000)}k`;
  }
  return `${sym}${Math.round(price)}`;
}

function getClimateColor(climate: DestinationMapPoint["climate"]): string {
  switch (climate) {
    case "nieve":
      return "#0284c7";
    case "playa":
      return "#f59e0b";
    case "termas":
      return "#7c3aed";
    case "naturaleza":
      return "#059669";
    default:
      return "#e11d48";
  }
}

export function ValiLeafletMap({
  nodes,
  activeTourId,
  focusZoom = 7,
  resetSignal,
  onSelectNode,
}: ValiLeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersGroupRef = useRef<L.LayerGroup | null>(null);
  const routeGroupRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectNode);
  const [layerStyle, setLayerStyle] = useState<TileLayerStyle>("voyager");
  const lastFocusedKeyRef = useRef<string>("");

  onSelectRef.current = onSelectNode;

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: ARGENTINA_CENTER,
      zoom: 4,
      minZoom: 3,
      maxZoom: 18,
      zoomControl: false,
      scrollWheelZoom: true,
      worldCopyJump: true,
    });

    const initialLayer = TILE_LAYERS.voyager;
    tileLayerRef.current = L.tileLayer(initialLayer.url, {
      attribution: initialLayer.attribution,
      maxZoom: initialLayer.maxZoom,
    }).addTo(map);

    routeGroupRef.current = L.layerGroup().addTo(map);
    markersGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 220);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersGroupRef.current = null;
      routeGroupRef.current = null;
    };
  }, []);

  // Swap map tile style (Mapa / Satélite / Oscuro)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = TILE_LAYERS[layerStyle];
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map);
    tileLayerRef.current.bringToBack();
  }, [layerStyle]);

  // Render modern Airbnb/Google Travel style pins & route arc
  useEffect(() => {
    const map = mapRef.current;
    const markersGroup = markersGroupRef.current;
    const routeGroup = routeGroupRef.current;
    if (!map || !markersGroup || !routeGroup) return;

    markersGroup.clearLayers();
    routeGroup.clearLayers();

    // Origin Hub marker
    const hubIcon = L.divIcon({
      className: "ytl-map-hub-icon",
      html: `<div style="display:flex;align-items:center;gap:4px;background:#0f172a;color:#fff;border:2px solid #fff;border-radius:9999px;padding:2px 8px;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 4px 12px rgba(15,23,42,0.35);">
        <span style="width:7px;height:7px;border-radius:9999px;background:#38bdf8;display:inline-block;"></span>Salida
      </div>`,
      iconSize: [58, 22],
      iconAnchor: [29, 11],
    });
    L.marker(HUB_COORDS, { icon: hubIcon, interactive: false }).addTo(routeGroup);

    const activeNode = nodes.find((n) => n.tour.id === activeTourId) || null;
    if (activeNode) {
      const dest: [number, number] = [activeNode.point.lat, activeNode.point.lng];
      const midLat = (HUB_COORDS[0] + dest[0]) / 2;
      const midLng = (HUB_COORDS[1] + dest[1]) / 2;
      const curveOffset = Math.min(2.2, Math.hypot(dest[0] - HUB_COORDS[0], dest[1] - HUB_COORDS[1]) * 0.14);
      const pts: [number, number][] = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const lat =
          (1 - t) * (1 - t) * HUB_COORDS[0] +
          2 * (1 - t) * t * (midLat + curveOffset) +
          t * t * dest[0];
        const lng =
          (1 - t) * (1 - t) * HUB_COORDS[1] +
          2 * (1 - t) * t * midLng +
          t * t * dest[1];
        pts.push([lat, lng]);
      }
      L.polyline(pts, {
        color: layerStyle === "dark" ? "#38bdf8" : "#e11d48",
        weight: 3,
        opacity: 0.85,
        dashArray: "7 7",
      }).addTo(routeGroup);
    }

    for (const node of nodes) {
      const isActive = node.tour.id === activeTourId;
      const color = getClimateColor(node.point.climate);
      const label = escapeHtml(node.point.label);
      const priceText = escapeHtml(formatCompactPrice(node.tour.price, node.tour.currency));
      const bg = isActive ? "#0f172a" : "#ffffff";
      const fg = isActive ? "#ffffff" : "#0f172a";
      const border = isActive ? `2px solid ${color}` : "1.5px solid rgba(15,23,42,0.18)";
      const scale = isActive ? "scale(1.1)" : "scale(1)";
      const shadow = isActive
        ? "0 10px 25px rgba(15,23,42,0.42)"
        : "0 4px 12px rgba(15,23,42,0.22)";

      const icon = L.divIcon({
        className: "ytl-map-price-pin",
        html: `<div style="transform:${scale};transform-origin:center bottom;display:inline-flex;align-items:center;gap:5px;background:${bg};color:${fg};border:${border};border-radius:9999px;padding:4px 10px;font-family:system-ui,-apple-system,sans-serif;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:${shadow};cursor:pointer;transition:transform 0.2s ease;">
          <span style="width:8px;height:8px;border-radius:9999px;background:${color};flex-shrink:0;box-shadow:0 0 0 2px rgba(255,255,255,0.4);"></span>
          <span>${label}</span>
          ${priceText ? `<span style="opacity:${isActive ? "0.9" : "0.65"};font-weight:800;border-left:1px solid ${isActive ? "rgba(255,255,255,0.25)" : "rgba(15,23,42,0.15)"};padding-left:5px;">${priceText}</span>` : ""}
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 14],
      });

      const marker = L.marker([node.point.lat, node.point.lng], {
        icon,
        zIndexOffset: isActive ? 1000 : 100,
      });
      marker.on("click", () => {
        onSelectRef.current(node);
      });
      marker.addTo(markersGroup);
    }
  }, [nodes, activeTourId, layerStyle]);

  // Smoothly fly camera when active destination changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !activeTourId) return;
    const node = nodes.find((n) => n.tour.id === activeTourId);
    if (!node) return;
    const key = `${activeTourId}:${focusZoom}`;
    if (lastFocusedKeyRef.current === key) return;
    lastFocusedKeyRef.current = key;
    map.flyTo([node.point.lat, node.point.lng], focusZoom, {
      duration: 1.25,
      easeLinearity: 0.25,
    });
  }, [activeTourId, focusZoom, nodes]);

  // Reset / Fit all visible bounds
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    lastFocusedKeyRef.current = "";
    if (nodes.length === 0) {
      map.flyTo(ARGENTINA_CENTER, 4, { duration: 0.8 });
      return;
    }
    const pts: L.LatLngExpression[] = [
      HUB_COORDS,
      ...nodes.map((n): L.LatLngExpression => [n.point.lat, n.point.lng]),
    ];
    const bounds = L.latLngBounds(pts);
    map.flyToBounds(bounds, { padding: [55, 55], maxZoom: 6, duration: 0.9 });
  }, [resetSignal, nodes.length]);

  const handleFitAll = () => {
    const map = mapRef.current;
    if (!map) return;
    lastFocusedKeyRef.current = "";
    if (nodes.length === 0) {
      map.flyTo(ARGENTINA_CENTER, 4, { duration: 0.8 });
      return;
    }
    const pts: L.LatLngExpression[] = [
      HUB_COORDS,
      ...nodes.map((n): L.LatLngExpression => [n.point.lat, n.point.lng]),
    ];
    map.flyToBounds(L.latLngBounds(pts), { padding: [55, 55], maxZoom: 6, duration: 0.9 });
  };

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Floating Map Layer Switcher */}
      <div className="absolute top-3 right-3 z-[400] flex items-center gap-1 rounded-full bg-background/90 backdrop-blur-md border border-border/80 p-1 shadow-lg">
        {(["voyager", "satellite", "dark"] as TileLayerStyle[]).map((style) => {
          const active = layerStyle === style;
          return (
            <button
              key={style}
              type="button"
              onClick={() => setLayerStyle(style)}
              className={cn(
                "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all",
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-foreground/75 hover:text-foreground hover:bg-muted"
              )}
            >
              {style === "voyager" && <Layers className="w-3 h-3" />}
              {style === "satellite" && <Globe className="w-3 h-3" />}
              {style === "dark" && <Moon className="w-3 h-3" />}
              <span className="hidden sm:inline">{TILE_LAYERS[style].label}</span>
            </button>
          );
        })}
      </div>

      {/* Floating Zoom & Center Controls */}
      <div className="absolute bottom-12 right-3 z-[400] flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => mapRef.current?.zoomIn()}
          aria-label="Acercar mapa"
          className="w-9 h-9 rounded-xl bg-background/90 hover:bg-background text-foreground backdrop-blur-md border border-border/80 shadow-lg flex items-center justify-center transition-all"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomOut()}
          aria-label="Alejar mapa"
          className="w-9 h-9 rounded-xl bg-background/90 hover:bg-background text-foreground backdrop-blur-md border border-border/80 shadow-lg flex items-center justify-center transition-all"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleFitAll}
          aria-label="Ver todos los destinos"
          className="w-9 h-9 rounded-xl bg-background/90 hover:bg-background text-foreground backdrop-blur-md border border-border/80 shadow-lg flex items-center justify-center transition-all"
        >
          <LocateFixed className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

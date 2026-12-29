"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Tour } from "@/lib/types";
import type { DestinationMapPoint } from "@/lib/vali-experience-helpers";
import { cn } from "@/lib/utils";
import { Plus, Minus, LocateFixed } from "lucide-react";

export interface LeafletMapTripNode {
  tour: Tour;
  point: DestinationMapPoint;
}

export type TileLayerStyle = "street" | "satellite" | "dark";

export interface MapCustomTarget {
  lat: number;
  lng: number;
  label: string;
  zoom?: number;
}

interface ValiLeafletMapProps {
  nodes: LeafletMapTripNode[];
  activeTourId: string | null;
  layerStyle: TileLayerStyle;
  customTarget?: MapCustomTarget | null;
  focusZoom?: number;
  resetSignal: number;
  onSelectNode: (node: LeafletMapTripNode) => void;
}

const HUB_COORDS: [number, number] = [-32.9442, -60.6505];
const ARGENTINA_CENTER: [number, number] = [-34.6, -63.6];

const TILE_LAYERS: Record<
  TileLayerStyle,
  { url: string; attribution: string; maxZoom: number }
> = {
  street: {
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap",
    maxZoom: 19,
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri",
    maxZoom: 18,
  },
  dark: {
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap",
    maxZoom: 19,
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
  layerStyle,
  customTarget,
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
  const lastFocusedKeyRef = useRef<string>("");
  const lastCustomKeyRef = useRef<string>("");

  onSelectRef.current = onSelectNode;

  // Initialize Leaflet map once with free OpenStreetMap tiles (zero API key)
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

    const initialLayer = TILE_LAYERS.street;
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

  // Swap tile provider cleanly without API keys (dark mode uses CSS filter on .leaflet-tile-pane only)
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

  // Render hub, curved route arc, tour price pill pins, and optional free-exploration target pin
  useEffect(() => {
    const map = mapRef.current;
    const markersGroup = markersGroupRef.current;
    const routeGroup = routeGroupRef.current;
    if (!map || !markersGroup || !routeGroup) return;

    markersGroup.clearLayers();
    routeGroup.clearLayers();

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
    const routeDest: [number, number] | null = customTarget
      ? [customTarget.lat, customTarget.lng]
      : activeNode
        ? [activeNode.point.lat, activeNode.point.lng]
        : null;

    if (routeDest) {
      const midLat = (HUB_COORDS[0] + routeDest[0]) / 2;
      const midLng = (HUB_COORDS[1] + routeDest[1]) / 2;
      const curveOffset = Math.min(
        2.2,
        Math.hypot(routeDest[0] - HUB_COORDS[0], routeDest[1] - HUB_COORDS[1]) * 0.14
      );
      const pts: [number, number][] = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const lat =
          (1 - t) * (1 - t) * HUB_COORDS[0] +
          2 * (1 - t) * t * (midLat + curveOffset) +
          t * t * routeDest[0];
        const lng =
          (1 - t) * (1 - t) * HUB_COORDS[1] +
          2 * (1 - t) * t * midLng +
          t * t * routeDest[1];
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
      const isActive = !customTarget && node.tour.id === activeTourId;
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

    if (customTarget) {
      const safeLabel = escapeHtml(customTarget.label);
      const customIcon = L.divIcon({
        className: "ytl-map-custom-pin",
        html: `<div style="display:inline-flex;align-items:center;gap:5px;background:#e11d48;color:#ffffff;border:2px solid #ffffff;border-radius:9999px;padding:4px 10px;font-family:system-ui,-apple-system,sans-serif;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 10px 24px rgba(15,23,42,0.38);">
          <span style="width:7px;height:7px;border-radius:9999px;background:#fef08a;display:inline-block;"></span>
          <span>${safeLabel}</span>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 14],
      });
      L.marker([customTarget.lat, customTarget.lng], {
        icon: customIcon,
        zIndexOffset: 1200,
      }).addTo(markersGroup);
    }
  }, [nodes, activeTourId, layerStyle, customTarget]);

  // Smoothly fly camera to active tour
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !activeTourId || customTarget) return;
    const node = nodes.find((n) => n.tour.id === activeTourId);
    if (!node) return;
    const key = `${activeTourId}:${focusZoom}`;
    if (lastFocusedKeyRef.current === key) return;
    lastFocusedKeyRef.current = key;
    map.flyTo([node.point.lat, node.point.lng], focusZoom, {
      duration: 1.25,
      easeLinearity: 0.25,
    });
  }, [activeTourId, focusZoom, nodes, customTarget]);

  // Smoothly fly camera to free-exploration destination
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !customTarget) return;
    const key = `${customTarget.lat}:${customTarget.lng}:${customTarget.zoom || 8}`;
    if (lastCustomKeyRef.current === key) return;
    lastCustomKeyRef.current = key;
    map.flyTo([customTarget.lat, customTarget.lng], customTarget.zoom || 8, {
      duration: 1.25,
      easeLinearity: 0.25,
    });
  }, [customTarget]);

  // Reset / Fit all visible bounds
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    lastFocusedKeyRef.current = "";
    lastCustomKeyRef.current = "";
    if (nodes.length === 0) {
      map.flyTo(ARGENTINA_CENTER, 4, { duration: 0.8 });
      return;
    }
    const pts: L.LatLngExpression[] = [
      HUB_COORDS,
      ...nodes.map((n): L.LatLngExpression => [n.point.lat, n.point.lng]),
    ];
    map.flyToBounds(L.latLngBounds(pts), { padding: [55, 55], maxZoom: 6, duration: 0.9 });
  }, [resetSignal, nodes.length]);

  const handleFitAll = () => {
    const map = mapRef.current;
    if (!map) return;
    lastFocusedKeyRef.current = "";
    lastCustomKeyRef.current = "";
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
    <div
      className={cn(
        "relative w-full h-full",
        layerStyle === "dark" &&
          "[&_.leaflet-tile-pane]:[filter:invert(100%)_hue-rotate(180deg)_brightness(95%)_contrast(92%)]"
      )}
    >
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Floating Zoom & Center Controls */}
      <div className="absolute bottom-8 right-3 z-[400] flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => mapRef.current?.zoomIn()}
          aria-label="Acercar mapa"
          className="w-9 h-9 rounded-xl bg-background/95 hover:bg-background text-foreground backdrop-blur-md border border-border/80 shadow-lg flex items-center justify-center transition-all"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomOut()}
          aria-label="Alejar mapa"
          className="w-9 h-9 rounded-xl bg-background/95 hover:bg-background text-foreground backdrop-blur-md border border-border/80 shadow-lg flex items-center justify-center transition-all"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleFitAll}
          aria-label="Ver todos los destinos"
          className="w-9 h-9 rounded-xl bg-background/95 hover:bg-background text-foreground backdrop-blur-md border border-border/80 shadow-lg flex items-center justify-center transition-all"
        >
          <LocateFixed className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

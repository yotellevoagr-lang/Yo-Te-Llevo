"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Loader2, MapPin, Search, Trash2 } from "lucide-react";
import type { TourMapLocation } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface GeocodeResult {
  id?: number;
  name: string;
  admin1?: string;
  country: string;
  latitude: number;
  longitude: number;
}

interface TripLocationPickerProps {
  value?: TourMapLocation;
  destinationHint?: string;
  onChange: (location: TourMapLocation | undefined) => void;
}

const DEFAULT_CENTER: [number, number] = [-34.6037, -58.3816];

const MARKER_ICON = new L.Icon({
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

export function TripLocationPicker({
  value,
  destinationHint,
  onChange,
}: TripLocationPickerProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const labelRef = useRef(value?.label || "");

  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  onChangeRef.current = onChange;
  labelRef.current = value?.label || "";

  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el || mapRef.current) return;

    const initialCenter: [number, number] = value
      ? [value.lat, value.lng]
      : DEFAULT_CENTER;
    const initialZoom = value ? 11 : 4;

    const map = L.map(el, {
      center: initialCenter,
      zoom: initialZoom,
      scrollWheelZoom: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      const nextLat = Number(e.latlng.lat.toFixed(6));
      const nextLng = Number(e.latlng.lng.toFixed(6));
      onChangeRef.current({
        lat: nextLat,
        lng: nextLng,
        ...(labelRef.current.trim() ? { label: labelRef.current.trim() } : {}),
      });
    });

    mapRef.current = map;

    // Ensure proper tile sizing when opened inside a Radix Dialog animation
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 180);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!value) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      return;
    }

    const pos: [number, number] = [value.lat, value.lng];
    if (!markerRef.current) {
      const marker = L.marker(pos, {
        draggable: true,
        icon: MARKER_ICON,
      }).addTo(map);

      marker.on("dragend", () => {
        const ll = marker.getLatLng();
        onChangeRef.current({
          lat: Number(ll.lat.toFixed(6)),
          lng: Number(ll.lng.toFixed(6)),
          ...(labelRef.current.trim() ? { label: labelRef.current.trim() } : {}),
        });
      });

      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng(pos);
    }

    map.setView(pos, Math.max(map.getZoom(), 10), { animate: true });
  }, [value?.lat, value?.lng]);

  const handleSearch = async () => {
    const q = (searchQuery.trim() || destinationHint?.trim() || "").trim();
    if (q.length < 2) {
      setSearchError("Escribí al menos 2 letras para buscar un lugar.");
      return;
    }
    setSearchQuery(q);
    setSearching(true);
    setSearchError(null);
    setResults([]);

    try {
      const res = await fetch(
        `/api/weather/geocode?q=${encodeURIComponent(q)}&lang=es`
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSearchError(data?.error || "No se pudo buscar la ubicación.");
        return;
      }
      const list: GeocodeResult[] = Array.isArray(data?.results) ? data.results : [];
      if (list.length === 0) {
        setSearchError(`No encontramos resultados para "${q}". Probá hacer clic directo en el mapa.`);
        return;
      }
      setResults(list.slice(0, 6));
    } catch {
      setSearchError("Error de conexión al buscar el lugar.");
    } finally {
      setSearching(false);
    }
  };

  const handleSelectResult = (item: GeocodeResult) => {
    const formattedLabel = [item.name, item.admin1, item.country]
      .filter(Boolean)
      .join(", ")
      .slice(0, 120);

    onChange({
      lat: Number(item.latitude.toFixed(6)),
      lng: Number(item.longitude.toFixed(6)),
      label: formattedLabel,
    });
    setResults([]);
    setSearchError(null);
    if (mapRef.current) {
      mapRef.current.setView([item.latitude, item.longitude], 12, { animate: true });
    }
  };

  return (
    <div className="space-y-3">
      {/* Place Search */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleSearch();
              }
            }}
            placeholder={
              destinationHint
                ? `Buscar "${destinationHint}" o cualquier lugar...`
                : "Buscar ciudad, hotel, playa o punto..."
            }
            className="pl-8 h-9 text-sm"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 shrink-0"
          onClick={handleSearch}
          disabled={searching}
        >
          {searching ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
          ) : (
            <Search className="w-3.5 h-3.5 mr-1.5" />
          )}
          Buscar
        </Button>
      </div>

      {searchError && (
        <p className="text-xs text-amber-600 dark:text-amber-400">{searchError}</p>
      )}

      {results.length > 0 && (
        <div className="rounded-lg border border-border bg-popover shadow-md divide-y divide-border max-h-44 overflow-y-auto">
          {results.map((item, idx) => (
            <button
              key={item.id ?? `${item.latitude}-${item.longitude}-${idx}`}
              type="button"
              onClick={() => handleSelectResult(item)}
              className="w-full px-3 py-2 text-left text-xs hover:bg-muted transition-colors flex items-center justify-between gap-2"
            >
              <span className="font-medium text-foreground truncate">
                {[item.name, item.admin1, item.country].filter(Boolean).join(", ")}
              </span>
              <span className="text-[10px] text-muted-foreground tabular-nums shrink-0">
                {item.latitude.toFixed(3)}, {item.longitude.toFixed(3)}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Interactive Leaflet Map */}
      <div
        ref={mapContainerRef}
        className="h-56 w-full rounded-xl overflow-hidden border border-border z-0 bg-muted/30"
      />

      <p className="text-[11px] text-muted-foreground">
        Hacé clic en el mapa o arrastrá el pin para fijar el punto exacto. Esta ubicación se usa en el mapa de Vali y para calcular el clima real de ese día.
      </p>

      {/* Selected Coordinates & Custom Label */}
      {value ? (
        <div className="rounded-lg border border-border/80 bg-muted/30 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
              <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
              <span className="tabular-nums">
                {value.lat.toFixed(5)}, {value.lng.toFixed(5)}
              </span>
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
              onClick={() => onChange(undefined)}
            >
              <Trash2 className="w-3.5 h-3.5 mr-1" />
              Quitar ubicación
            </Button>
          </div>
          <div className="space-y-1">
            <Label htmlFor="trip-map-label" className="text-[11px] text-muted-foreground">
              Nombre o referencia del punto (opcional)
            </Label>
            <Input
              id="trip-map-label"
              type="text"
              maxLength={120}
              value={value.label || ""}
              onChange={(e) =>
                onChange({
                  lat: value.lat,
                  lng: value.lng,
                  ...(e.target.value ? { label: e.target.value } : {}),
                })
              }
              placeholder="Ej: Hotel Centro, Base Cerro Catedral, Playa Canasvieiras..."
              className="h-8 text-xs"
            />
          </div>
        </div>
      ) : (
        <p className="text-[11px] italic text-muted-foreground">
          Sin ubicación exacta fijada (se usará una aproximación automática por el nombre del destino).
        </p>
      )}
    </div>
  );
}

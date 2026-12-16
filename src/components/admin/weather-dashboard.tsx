"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Search,
  MapPin,
  RefreshCw,
  BookmarkPlus,
  BookmarkCheck,
  Trash2,
  Wind,
  Droplets,
  Gauge,
  Cloud,
  Sun,
  Sunrise,
  Sunset,
  Clock,
  Eye,
  Compass,
  Navigation,
  Thermometer,
  Umbrella,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Download,
  ChevronDown,
  ChevronUp,
  Plane,
  Loader2,
  Sparkles,
  Snowflake,
  Crosshair,
} from "lucide-react";
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { getAllFromCollection } from "@/lib/firestore-services";
import type { Tour } from "@/lib/types";
import {
  POPULAR_TRAVEL_LOCATIONS,
  type WeatherLocation,
  type OpenMeteoForecastResponse,
  type WeatherLogEntry,
  type DailyForecastPoint,
  interpretWmoCode,
  formatWindDirection,
  evaluateUvRisk,
  formatDurationSeconds,
  getHourlyForDate,
  searchWeatherLocations,
  fetch16DayWeather,
  loadWeatherRegistry,
  saveWeatherRegistry,
  buildWeatherLogEntry,
} from "@/lib/weather-service";
import { WeatherIcon } from "./weather-icon";
import { cn } from "@/lib/utils";
import {
  downloadPrettyCsv,
  downloadPrettyExcel,
  formatIsoDateForDisplay,
  type ExportSheetConfig,
} from "@/lib/pretty-export";
import { ExportMenuButton } from "@/components/admin/export-menu-button";

function formatShortDate(dateIso: string, lang: "es" | "en"): { dayName: string; dateNum: string; full: string } {
  if (!dateIso) return { dayName: "", dateNum: "", full: "" };
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const locale = lang === "en" ? "en-US" : "es-AR";
  const weekday = dt.toLocaleDateString(locale, { weekday: "short" });
  const month = dt.toLocaleDateString(locale, { month: "short" });
  const dayName = weekday.charAt(0).toUpperCase() + weekday.slice(1).replace(".", "");
  const dateNum = `${d} ${month.replace(".", "")}`;
  const full = dt.toLocaleDateString(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return { dayName, dateNum, full: full.charAt(0).toUpperCase() + full.slice(1) };
}

function formatTimeOnly(isoDateTime: string): string {
  if (!isoDateTime) return "—";
  const parts = isoDateTime.split("T");
  return parts[1] ? parts[1].slice(0, 5) : isoDateTime.slice(0, 5);
}

function formatSavedTimestamp(iso: string, lang: "es" | "en"): string {
  try {
    const dt = new Date(iso);
    return dt.toLocaleString(lang === "en" ? "en-US" : "es-AR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function getUvBadgeClass(level: ReturnType<typeof evaluateUvRisk>["level"]): string {
  switch (level) {
    case "low":
      return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30";
    case "moderate":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30";
    case "high":
      return "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30";
    case "very-high":
      return "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30";
    case "extreme":
      return "bg-fuchsia-600/20 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/40";
  }
}

export function WeatherDashboard() {
  const { i18n } = useTranslation();
  const lang: "es" | "en" = i18n.language?.startsWith("en") ? "en" : "es";
  const isEn = lang === "en";
  const { toast } = useToast();

  // Active tab
  const [activeTab, setActiveTab] = useState<"forecast" | "registry">("forecast");

  // Search & location selection
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<WeatherLocation[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [showCoordsPanel, setShowCoordsPanel] = useState(false);
  const [coordLat, setCoordLat] = useState("-34.61315");
  const [coordLon, setCoordLon] = useState("-58.37723");
  const [coordLabel, setCoordLabel] = useState("");
  const [isLocatingGps, setIsLocatingGps] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Selected location & 16-day forecast
  const [selectedLocation, setSelectedLocation] = useState<WeatherLocation>(POPULAR_TRAVEL_LOCATIONS[0]);
  const [forecast, setForecast] = useState<OpenMeteoForecastResponse | null>(null);
  const [isLoadingForecast, setIsLoadingForecast] = useState(true);
  const [forecastError, setForecastError] = useState<string | null>(null);

  // Selected day for 24h hourly breakdown
  const [selectedDateKey, setSelectedDateKey] = useState<string>("");
  const [chartMode, setChartMode] = useState<"temp" | "rain_wind">("temp");

  // Tours from Firestore (for quick destination chips & linking records)
  const [activeTours, setActiveTours] = useState<Tour[]>([]);
  const [searchingTourId, setSearchingTourId] = useState<string | null>(null);

  // Weather Registry (persisted in Firestore)
  const [registry, setRegistry] = useState<WeatherLogEntry[]>([]);
  const [isLoadingRegistry, setIsLoadingRegistry] = useState(true);
  const [registrySearch, setRegistrySearch] = useState("");
  const [expandedLogIds, setExpandedLogIds] = useState<Record<string, boolean>>({});

  // Save-to-registry dialog
  const [isSaveDialogOpen, setIsSaveDialogOpen] = useState(false);
  const [saveNote, setSaveNote] = useState("");
  const [saveLinkedTourId, setSaveLinkedTourId] = useState<string>("none");
  const [isSavingRecord, setIsSavingRecord] = useState(false);

  // Load tours & saved registry on mount
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        const [loadedRegistry, loadedTours] = await Promise.all([
          loadWeatherRegistry(),
          getAllFromCollection<Tour>("tours").catch(() => [] as Tour[]),
        ]);
        if (!mounted) return;
        setRegistry(loadedRegistry);
        const now = Date.now() - 24 * 60 * 60 * 1000;
        const upcoming = loadedTours
          .filter((tour) => {
            if (!tour?.destination) return false;
            const d = tour.date ? new Date(tour.date) : null;
            return !d || isNaN(d.getTime()) || d.getTime() >= now;
          })
          .sort((a, b) => new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime())
          .slice(0, 10);
        setActiveTours(upcoming);
      } finally {
        if (mounted) setIsLoadingRegistry(false);
      }
    };
    init();
    return () => {
      mounted = false;
    };
  }, []);

  // Load 16-day forecast whenever selectedLocation changes
  const loadForecastFor = useCallback(
    async (loc: WeatherLocation, showToastOnSuccess = false) => {
      setIsLoadingForecast(true);
      setForecastError(null);
      try {
        const data = await fetch16DayWeather(loc);
        setForecast(data);
        if (data.daily.length > 0) {
          setSelectedDateKey((prev) =>
            data.daily.some((d) => d.date === prev) ? prev : data.daily[0].date
          );
        }
        if (showToastOnSuccess) {
          toast({
            title: isEn ? "Forecast updated" : "Pronóstico actualizado",
            description: `${loc.name} · Open-Meteo (16 ${isEn ? "days" : "días"})`,
          });
        }
      } catch (err: any) {
        console.error("[WeatherDashboard] Forecast fetch error:", err);
        setForecastError(
          isEn
            ? "Could not load weather data from Open-Meteo. Please try again."
            : "No se pudo obtener el pronóstico desde Open-Meteo. Intentá nuevamente."
        );
      } finally {
        setIsLoadingForecast(false);
      }
    },
    [isEn, toast]
  );

  useEffect(() => {
    loadForecastFor(selectedLocation);
  }, [selectedLocation, loadForecastFor]);

  // Close search dropdown on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Debounced Open-Meteo geocoding search
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const results = await searchWeatherLocations(q, lang);
        if (!cancelled) {
          setSearchResults(results);
          setShowDropdown(true);
        }
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, lang]);

  const handleSelectLocation = (loc: WeatherLocation, linkedTourId?: string) => {
    setSelectedLocation(loc);
    setSelectedDateKey("");
    setShowDropdown(false);
    setSearchQuery("");
    if (linkedTourId) {
      setSaveLinkedTourId(linkedTourId);
    }
  };

  const handleQuickTourClick = async (tour: Tour) => {
    setSearchingTourId(tour.id);
    try {
      const cleanName = tour.destination
        .replace(/\(.*?\)/g, "")
        .split(/[-–—|/]/)[0]
        .trim();
      const results = await searchWeatherLocations(cleanName || tour.destination, lang);
      if (results.length > 0) {
        handleSelectLocation(results[0], tour.id);
        toast({
          title: isEn ? "Trip destination loaded" : "Destino del viaje cargado",
          description: `${tour.destination} → ${results[0].name}${results[0].admin1 ? `, ${results[0].admin1}` : ""}`,
        });
      } else {
        setSearchQuery(cleanName || tour.destination);
        toast({
          title: isEn ? "Refine location search" : "Buscá la ciudad exacta",
          description: isEn
            ? `No exact coordinates matched "${tour.destination}". Type the city name in the search bar.`
            : `No encontramos coordenadas exactas para "${tour.destination}". Escribí la ciudad en el buscador.`,
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: isEn ? "Search error" : "Error al buscar destino",
        variant: "destructive",
      });
    } finally {
      setSearchingTourId(null);
    }
  };

  const handleUseMyGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast({
        title: isEn ? "Geolocation unavailable" : "GPS no disponible",
        description: isEn
          ? "Your browser does not support geolocation."
          : "Tu navegador no admite geolocalización.",
        variant: "destructive",
      });
      return;
    }
    setIsLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocatingGps(false);
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lon = Number(pos.coords.longitude.toFixed(5));
        handleSelectLocation({
          name: isEn ? "My Current Location" : "Mi Ubicación Actual",
          country: `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
          latitude: lat,
          longitude: lon,
        });
      },
      () => {
        setIsLocatingGps(false);
        toast({
          title: isEn ? "Permission denied" : "Permiso de ubicación denegado",
          description: isEn
            ? "Enable location access or search any city above."
            : "Activá el permiso de ubicación o buscá cualquier ciudad arriba.",
          variant: "destructive",
        });
      },
      { timeout: 10000 }
    );
  };

  const handleApplyManualCoords = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(coordLat);
    const lon = Number(coordLon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      toast({
        title: isEn ? "Invalid coordinates" : "Coordenadas inválidas",
        description: isEn
          ? "Latitude must be between -90 and 90; longitude between -180 and 180."
          : "La latitud debe estar entre -90 y 90 y la longitud entre -180 y 180.",
        variant: "destructive",
      });
      return;
    }
    handleSelectLocation({
      name: coordLabel.trim() || (isEn ? "Custom Coordinates" : "Punto Personalizado"),
      country: `${lat.toFixed(3)}, ${lon.toFixed(3)}`,
      latitude: lat,
      longitude: lon,
    });
    setShowCoordsPanel(false);
  };

  const handleSaveToRegistry = async () => {
    if (!forecast) return;
    setIsSavingRecord(true);
    try {
      const linkedTour =
        saveLinkedTourId !== "none" ? activeTours.find((t) => t.id === saveLinkedTourId) : undefined;
      const newEntry = buildWeatherLogEntry(forecast, {
        linkedTourId: linkedTour?.id,
        linkedTourName: linkedTour?.destination,
        note: saveNote,
      });
      const updated = await saveWeatherRegistry([newEntry, ...registry]);
      setRegistry(updated);
      setIsSaveDialogOpen(false);
      setSaveNote("");
      toast({
        title: isEn ? "Weather record saved" : "Registro de clima guardado",
        description: isEn
          ? `${forecast.location.name} (16-day forecast) was added to the registry.`
          : `Se guardó el registro de ${forecast.location.name} con su pronóstico de 16 días.`,
      });
    } catch (err) {
      console.error("[WeatherDashboard] Save error:", err);
      toast({
        title: isEn ? "Could not save record" : "No se pudo guardar el registro",
        variant: "destructive",
      });
    } finally {
      setIsSavingRecord(false);
    }
  };

  const handleDeleteRegistryEntry = async (id: string) => {
    const next = registry.filter((item) => item.id !== id);
    setRegistry(next);
    try {
      await saveWeatherRegistry(next);
      toast({
        title: isEn ? "Record deleted" : "Registro eliminado",
      });
    } catch {
      toast({
        title: isEn ? "Error deleting record" : "Error al eliminar registro",
        variant: "destructive",
      });
    }
  };

  const buildWeatherExportSheets = (): ExportSheetConfig[] => {
    const list = filteredRegistry.length > 0 ? filteredRegistry : registry;
    const linkedCount = list.filter((e) => Boolean(e.linkedTourName)).length;
    const minTempAll =
      list.length > 0 ? Math.min(...list.map((e) => e.summary16d.minTemp16d)) : 0;
    const maxTempAll =
      list.length > 0 ? Math.max(...list.map((e) => e.summary16d.maxTemp16d)) : 0;

    const summaryRows = list.map((e) => {
      const cond = interpretWmoCode(e.currentSnapshot.weatherCode, lang).label;
      return {
        savedAt: formatIsoDateForDisplay(e.savedAt),
        location: e.location.name,
        region: e.location.admin1 || "—",
        country: e.location.country,
        linkedTour: e.linkedTourName || "—",
        currentTemp: Number(e.currentSnapshot.temperature.toFixed(1)),
        condition: cond,
        min16d: Number(e.summary16d.minTemp16d.toFixed(1)),
        max16d: Number(e.summary16d.maxTemp16d.toFixed(1)),
        rain16d: Number(e.summary16d.totalPrecipitationMm.toFixed(1)),
        rainyDays: e.summary16d.rainyDaysCount,
        maxWind: Math.round(e.summary16d.maxWindKmh),
        maxUv: Number(e.summary16d.maxUvIndex.toFixed(1)),
        note: e.note || "",
      };
    });

    const summarySheet: ExportSheetConfig = {
      name: isEn ? "Weather Registry" : "Registros de Clima",
      title: isEn
        ? "Weather Registry — 16-Day Forecast Summary"
        : "Registro Meteorológico — Resumen de 16 Días",
      subtitle: registrySearch.trim()
        ? `${isEn ? "Filter" : "Filtro"}: "${registrySearch.trim()}"`
        : isEn
        ? "All saved destination forecasts"
        : "Todos los pronósticos guardados de destinos",
      kpis: [
        {
          label: isEn ? "Saved Destinations" : "Destinos Guardados",
          value: String(list.length),
          tone: "info",
        },
        {
          label: isEn ? "Linked to Trips" : "Con Viaje Asociado",
          value: String(linkedCount),
          tone: "success",
        },
        {
          label: isEn ? "16d Lowest Temp" : "Mínima 16d",
          value: `${minTempAll.toFixed(1)} °C`,
          tone: "info",
        },
        {
          label: isEn ? "16d Highest Temp" : "Máxima 16d",
          value: `${maxTempAll.toFixed(1)} °C`,
          tone: maxTempAll >= 34 ? "warning" : "neutral",
        },
      ],
      columns: [
        { key: "savedAt", header: isEn ? "Saved At" : "Fecha Registro", align: "center", minWidth: 17 },
        { key: "location", header: isEn ? "Location" : "Ubicación", minWidth: 20 },
        { key: "region", header: isEn ? "Region" : "Provincia / Región", minWidth: 18 },
        { key: "country", header: isEn ? "Country" : "País", minWidth: 13 },
        { key: "linkedTour", header: isEn ? "Linked Trip" : "Viaje Asociado", minWidth: 22 },
        { key: "currentTemp", header: isEn ? "Current (°C)" : "Temp. Actual (°C)", format: "number", minWidth: 15 },
        { key: "condition", header: isEn ? "Condition" : "Condición", minWidth: 18 },
        { key: "min16d", header: isEn ? "16d Min (°C)" : "Mín. 16d (°C)", format: "number", minWidth: 13 },
        { key: "max16d", header: isEn ? "16d Max (°C)" : "Máx. 16d (°C)", format: "number", minWidth: 13 },
        { key: "rain16d", header: isEn ? "16d Rain (mm)" : "Lluvia 16d (mm)", format: "number", minWidth: 15 },
        {
          key: "rainyDays",
          header: isEn ? "Rainy Days" : "Días c/ Lluvia",
          format: "integer",
          align: "center",
          minWidth: 13,
          tone: (v) => (Number(v) >= 8 ? "danger" : Number(v) >= 4 ? "warning" : "success"),
        },
        {
          key: "maxWind",
          header: isEn ? "Max Wind (km/h)" : "Viento Máx. (km/h)",
          format: "integer",
          minWidth: 16,
          tone: (v) => (Number(v) >= 55 ? "danger" : Number(v) >= 35 ? "warning" : undefined),
        },
        {
          key: "maxUv",
          header: isEn ? "Max UV" : "UV Máx.",
          format: "number",
          minWidth: 10,
          tone: (v) => (Number(v) >= 8 ? "danger" : Number(v) >= 6 ? "warning" : undefined),
        },
        { key: "note", header: isEn ? "Note" : "Observación", wrap: true, minWidth: 20, maxWidth: 40 },
      ],
      rows: summaryRows,
    };

    const dailyRows = list.flatMap((entry) =>
      (entry.dailyPreview || []).map((day) => ({
        location: entry.location.name,
        linkedTour: entry.linkedTourName || "—",
        date: formatIsoDateForDisplay(day.date),
        condition: interpretWmoCode(day.weatherCode, lang).label,
        tempMin: Number(day.tempMin.toFixed(1)),
        tempMax: Number(day.tempMax.toFixed(1)),
        precipProb: Math.round(day.precipProbMax),
        precipSum: Number(day.precipSum.toFixed(1)),
        windMax: Math.round(day.windMax),
        uvMax: Number(day.uvMax.toFixed(1)),
      }))
    );

    const dailySheet: ExportSheetConfig = {
      name: isEn ? "16-Day Daily Detail" : "Detalle 16 Días",
      title: isEn
        ? "16-Day Detailed Weather Forecast"
        : "Detalle Diario del Pronóstico (16 Días)",
      subtitle: isEn
        ? "Day-by-day breakdown for each saved location"
        : "Desglose día por día de cada destino guardado",
      columns: [
        { key: "location", header: isEn ? "Location" : "Destino", minWidth: 20 },
        { key: "linkedTour", header: isEn ? "Linked Trip" : "Viaje Asociado", minWidth: 22 },
        { key: "date", header: isEn ? "Date" : "Fecha", align: "center", minWidth: 13 },
        { key: "condition", header: isEn ? "Condition" : "Condición", minWidth: 20 },
        { key: "tempMin", header: isEn ? "Min (°C)" : "Mín. (°C)", format: "number", minWidth: 11 },
        { key: "tempMax", header: isEn ? "Max (°C)" : "Máx. (°C)", format: "number", minWidth: 11 },
        {
          key: "precipProb",
          header: isEn ? "Rain Prob %" : "Prob. Lluvia %",
          format: "percent",
          minWidth: 14,
          tone: (v) => (Number(v) >= 70 ? "danger" : Number(v) >= 40 ? "warning" : undefined),
        },
        { key: "precipSum", header: isEn ? "Rain (mm)" : "Lluvia (mm)", format: "number", minWidth: 12 },
        { key: "windMax", header: isEn ? "Wind (km/h)" : "Viento (km/h)", format: "integer", minWidth: 14 },
        { key: "uvMax", header: isEn ? "Max UV" : "UV Máx.", format: "number", minWidth: 10 },
      ],
      rows: dailyRows,
    };

    return dailyRows.length > 0 ? [summarySheet, dailySheet] : [summarySheet];
  };

  const handleExportExcel = () => {
    if (registry.length === 0) return;
    downloadPrettyExcel(
      `Registro_Clima_16_Dias_${new Date().toISOString().slice(0, 10)}`,
      buildWeatherExportSheets()
    );
    toast({
      title: isEn ? "Styled Excel downloaded" : "Excel de clima descargado",
      description: isEn
        ? "Includes summary and 16-day daily breakdown."
        : "Incluye resumen y detalle diario de los 16 días con diseño.",
    });
  };

  const handleExportCsv = () => {
    if (registry.length === 0) return;
    const sheets = buildWeatherExportSheets();
    downloadPrettyCsv(
      `Registro_Clima_16_Dias_${new Date().toISOString().slice(0, 10)}`,
      sheets[0]
    );
    toast({
      title: isEn ? "Clean CSV exported" : "CSV prolijo exportado",
      description: isEn
        ? "UTF-8 file with properly separated columns."
        : "Archivo UTF-8 con columnas separadas correctamente.",
    });
  };

  const currentWmo = useMemo(
    () => (forecast ? interpretWmoCode(forecast.current.weatherCode, lang) : null),
    [forecast, lang]
  );

  const selectedDayObj: DailyForecastPoint | null = useMemo(() => {
    if (!forecast || forecast.daily.length === 0) return null;
    return forecast.daily.find((d) => d.date === selectedDateKey) || forecast.daily[0];
  }, [forecast, selectedDateKey]);

  const selectedDayHourly = useMemo(() => {
    if (!forecast || !selectedDayObj) return [];
    return getHourlyForDate(forecast.hourly, selectedDayObj.date);
  }, [forecast, selectedDayObj]);

  const chartData16d = useMemo(() => {
    if (!forecast) return [];
    return forecast.daily.map((d) => {
      const f = formatShortDate(d.date, lang);
      return {
        date: d.date,
        label: f.dateNum,
        dayLabel: `${f.dayName} ${f.dateNum}`,
        tempMax: d.tempMax,
        tempMin: d.tempMin,
        precipProb: d.precipProbabilityMax,
        precipMm: d.precipitationSum,
        windMax: d.windSpeedMax,
        gustMax: d.windGustsMax,
      };
    });
  }, [forecast, lang]);

  const filteredRegistry = useMemo(() => {
    const q = registrySearch.trim().toLowerCase();
    if (!q) return registry;
    return registry.filter(
      (r) =>
        r.location.name.toLowerCase().includes(q) ||
        (r.location.admin1 || "").toLowerCase().includes(q) ||
        r.location.country.toLowerCase().includes(q) ||
        (r.linkedTourName || "").toLowerCase().includes(q) ||
        (r.note || "").toLowerCase().includes(q)
    );
  }, [registry, registrySearch]);

  const globalMin16 = forecast?.summary16d.minTemp16d ?? 0;
  const globalMax16 = forecast?.summary16d.maxTemp16d ?? 30;
  const globalSpan16 = Math.max(1, globalMax16 - globalMin16);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Section Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
              {isEn ? "Weather & 16-Day Forecast" : "Clima y Pronóstico 16 Días"}
            </h1>
            <Badge variant="secondary" className="font-medium gap-1">
              <Sparkles className="h-3 w-3 text-primary" />
              Open-Meteo
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            {isEn
              ? "Search any destination worldwide, inspect detailed 16-day & hourly forecasts, and maintain your operational weather registry."
              : "Seleccioná cualquier ubicación, consultá el detalle meteorológico completo de los próximos 16 días y guardá tu registro climático por destino o viaje."}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap md:flex-nowrap">
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadForecastFor(selectedLocation, true)}
            disabled={isLoadingForecast}
            className="gap-1.5"
          >
            <RefreshCw className={cn("h-4 w-4", isLoadingForecast && "animate-spin")} />
            {isEn ? "Refresh" : "Actualizar"}
          </Button>
          <Button
            size="sm"
            data-testid="open-save-weather-btn"
            onClick={() => setIsSaveDialogOpen(true)}
            disabled={!forecast || isLoadingForecast}
            className="gap-1.5"
          >
            <BookmarkPlus className="h-4 w-4" />
            {isEn ? "Save to Registry" : "Guardar en Registro"}
          </Button>
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "forecast" | "registry")} className="space-y-6">
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="forecast" data-testid="tab-forecast" className="gap-2">
            <Sun className="h-4 w-4" />
            {isEn ? "16-Day Forecast" : "Pronóstico 16 Días"}
          </TabsTrigger>
          <TabsTrigger value="registry" data-testid="tab-registry" className="gap-2">
            <BookmarkCheck className="h-4 w-4" />
            {isEn ? "Weather Registry" : "Registro de Clima"}
            <Badge variant="secondary" className="ml-1 h-5 px-1.5 text-xs">
              {registry.length}
            </Badge>
          </TabsTrigger>
        </TabsList>

        {/* ===================== TAB 1: LIVE 16-DAY FORECAST ===================== */}
        <TabsContent value="forecast" className="space-y-6 mt-0">
          {/* Location Picker Card */}
          <Card className="border-primary/15 shadow-sm">
            <CardContent className="p-4 md:p-5 space-y-4">
              <div className="flex flex-col md:flex-row gap-3">
                {/* Autocomplete Search */}
                <div ref={searchContainerRef} className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                  <Input
                    data-testid="weather-location-search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onFocus={() => searchResults.length > 0 && setShowDropdown(true)}
                    placeholder={
                      isEn
                        ? "Search any city, town, beach or mountain (e.g., Bariloche, Mendoza, Río de Janeiro)..."
                        : "Buscá cualquier ciudad, localidad o destino (ej: Bariloche, Mendoza, Iguazú, Río de Janeiro)..."
                    }
                    className="pl-9 pr-9 h-10"
                    aria-label={isEn ? "Search weather location" : "Buscar ubicación para el clima"}
                  />
                  {isSearching && (
                    <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-primary" />
                  )}

                  {showDropdown && searchResults.length > 0 && (
                    <div
                      data-testid="weather-search-dropdown"
                      className="absolute z-40 left-0 right-0 mt-1.5 rounded-xl border bg-popover text-popover-foreground shadow-xl overflow-hidden max-h-80 overflow-y-auto"
                    >
                      {searchResults.map((loc, idx) => (
                        <button
                          key={`${loc.id || idx}-${loc.latitude}-${loc.longitude}`}
                          type="button"
                          data-testid={`weather-search-option-${idx}`}
                          onClick={() => handleSelectLocation(loc)}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-accent/70 transition-colors flex items-center justify-between gap-3 border-b last:border-b-0 border-border/50"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-sm truncate flex items-center gap-1.5">
                              <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                              <span>{loc.name}</span>
                              {loc.countryCode && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                                  {loc.countryCode}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground truncate pl-5">
                              {[loc.admin1, loc.country].filter(Boolean).join(", ")}
                              {typeof loc.elevation === "number" ? ` · ${loc.elevation} m s.n.m.` : ""}
                            </div>
                          </div>
                          <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                            {loc.latitude.toFixed(2)}, {loc.longitude.toFixed(2)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* GPS & Manual Coordinates buttons */}
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleUseMyGps}
                    disabled={isLocatingGps}
                    className="gap-1.5 h-10"
                  >
                    {isLocatingGps ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Navigation className="h-4 w-4 text-primary" />
                    )}
                    <span className="hidden sm:inline">{isEn ? "My GPS" : "Mi GPS"}</span>
                  </Button>
                  <Button
                    type="button"
                    variant={showCoordsPanel ? "secondary" : "outline"}
                    onClick={() => setShowCoordsPanel((v) => !v)}
                    className="gap-1.5 h-10"
                  >
                    <Crosshair className="h-4 w-4 text-primary" />
                    <span>{isEn ? "Coords" : "Coordenadas"}</span>
                  </Button>
                </div>
              </div>

              {/* Manual Coordinates Input Bar */}
              {showCoordsPanel && (
                <form
                  onSubmit={handleApplyManualCoords}
                  className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 p-3 rounded-lg bg-muted/50 border"
                >
                  <div>
                    <Label className="text-xs">{isEn ? "Label (optional)" : "Nombre (opcional)"}</Label>
                    <Input
                      value={coordLabel}
                      onChange={(e) => setCoordLabel(e.target.value)}
                      placeholder={isEn ? "e.g., Cerro Catedral" : "Ej: Cerro Catedral"}
                      className="h-8 mt-1 text-xs"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">{isEn ? "Latitude" : "Latitud"}</Label>
                    <Input
                      value={coordLat}
                      onChange={(e) => setCoordLat(e.target.value)}
                      placeholder="-41.145"
                      className="h-8 mt-1 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">{isEn ? "Longitude" : "Longitud"}</Label>
                    <Input
                      value={coordLon}
                      onChange={(e) => setCoordLon(e.target.value)}
                      placeholder="-71.308"
                      className="h-8 mt-1 text-xs font-mono"
                    />
                  </div>
                  <div className="flex items-end">
                    <Button type="submit" size="sm" className="w-full h-8">
                      {isEn ? "Load Forecast" : "Consultar punto"}
                    </Button>
                  </div>
                </form>
              )}

              {/* Active Agency Trips Quick Chips */}
              {activeTours.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Plane className="h-3.5 w-3.5 text-primary" />
                    {isEn ? "Your Active Trips" : "Destinos de tus viajes activos"}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeTours.map((tour) => (
                      <Button
                        key={tour.id}
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={searchingTourId === tour.id}
                        onClick={() => handleQuickTourClick(tour)}
                        className="h-7 text-xs px-2.5 border-primary/25 bg-background text-foreground hover:bg-primary hover:text-primary-foreground"
                      >
                        {searchingTourId === tour.id ? (
                          <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                        ) : (
                          <MapPin className="h-3 w-3 mr-1 text-primary" />
                        )}
                        {tour.destination}
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              {/* Popular Destinations Quick Chips */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {isEn ? "Quick Destinations" : "Destinos frecuentes"}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {POPULAR_TRAVEL_LOCATIONS.map((loc) => {
                    const isActive =
                      Math.abs(loc.latitude - selectedLocation.latitude) < 0.01 &&
                      Math.abs(loc.longitude - selectedLocation.longitude) < 0.01;
                    return (
                      <button
                        key={loc.name}
                        type="button"
                        onClick={() => handleSelectLocation(loc)}
                        className={cn(
                          "px-2.5 py-1 rounded-md text-xs font-medium transition-colors border",
                          isActive
                            ? "bg-primary text-primary-foreground border-primary shadow-sm"
                            : "bg-background hover:bg-accent text-foreground border-border"
                        )}
                      >
                        {loc.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Loading / Error State */}
          {isLoadingForecast && !forecast ? (
            <Card>
              <CardContent className="py-16 flex flex-col items-center justify-center gap-3 text-muted-foreground">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <p className="text-sm font-medium">
                  {isEn
                    ? `Loading 16-day forecast for ${selectedLocation.name}...`
                    : `Consultando pronóstico de 16 días para ${selectedLocation.name} en Open-Meteo...`}
                </p>
              </CardContent>
            </Card>
          ) : forecastError ? (
            <Card className="border-destructive/40">
              <CardContent className="py-10 flex flex-col items-center justify-center gap-3 text-center">
                <AlertTriangle className="h-8 w-8 text-destructive" />
                <p className="font-medium">{forecastError}</p>
                <Button variant="outline" size="sm" onClick={() => loadForecastFor(selectedLocation)}>
                  {isEn ? "Retry" : "Reintentar"}
                </Button>
              </CardContent>
            </Card>
          ) : forecast && currentWmo ? (
            <>
              {/* Hero Current Weather + 8 Detailed Atmospheric Cards */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Current Condition Hero */}
                <Card className="lg:col-span-5 relative overflow-hidden border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card">
                  <CardContent className="p-5 md:p-6 flex flex-col justify-between h-full gap-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-primary text-xs font-semibold uppercase tracking-wider">
                          <MapPin className="h-3.5 w-3.5" />
                          <span>{isEn ? "Current Weather" : "Clima Actual"}</span>
                        </div>
                        <h2 data-testid="weather-active-city" className="text-2xl font-bold tracking-tight mt-0.5 truncate">
                          {forecast.location.name}
                        </h2>
                        <p className="text-xs text-muted-foreground truncate">
                          {[forecast.location.admin1, forecast.location.country].filter(Boolean).join(", ")}
                        </p>
                      </div>
                      <Badge variant="outline" className="shrink-0 font-mono text-[11px]">
                        {forecast.elevation} m · {forecast.timezoneAbbreviation || forecast.timezone}
                      </Badge>
                    </div>

                    <div className="flex items-center justify-between gap-4 py-1">
                      <div className="flex items-center gap-4">
                        <div className="h-16 w-16 rounded-2xl bg-background/80 border border-primary/15 flex items-center justify-center shadow-sm">
                          <WeatherIcon
                            kind={currentWmo.icon}
                            isDay={forecast.current.isDay}
                            className="h-10 w-10"
                          />
                        </div>
                        <div>
                          <div className="text-5xl font-extrabold tracking-tighter leading-none">
                            {forecast.current.temperature}°
                          </div>
                          <div className="text-sm font-semibold mt-1">{currentWmo.label}</div>
                          <div className="text-xs text-muted-foreground">
                            {isEn ? "Feels like" : "Sensación"} {forecast.current.apparentTemperature}°C ·{" "}
                            {forecast.current.isDay ? (isEn ? "Daytime" : "Día") : isEn ? "Night" : "Noche"}
                          </div>
                        </div>
                      </div>
                      {forecast.daily[0] && (
                        <div className="text-right text-xs space-y-1 shrink-0">
                          <div className="font-semibold text-foreground">
                            {isEn ? "Today" : "Hoy"}
                          </div>
                          <div className="text-rose-600 dark:text-rose-400 font-semibold">
                            ↑ {forecast.daily[0].tempMax}°
                          </div>
                          <div className="text-sky-600 dark:text-sky-400 font-semibold">
                            ↓ {forecast.daily[0].tempMin}°
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Operational Travel Advisory */}
                    <div
                      className={cn(
                        "rounded-xl p-3 border text-xs flex items-start gap-2.5",
                        currentWmo.severity === "warning"
                          ? "bg-destructive/10 border-destructive/30 text-destructive dark:text-rose-300"
                          : currentWmo.severity === "caution"
                            ? "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-200"
                            : "bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200"
                      )}
                    >
                      {currentWmo.severity === "calm" ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <span className="font-semibold">
                          {isEn ? "Operational note: " : "Recomendación operativa: "}
                        </span>
                        {currentWmo.travelTip}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/60">
                      <span className="font-mono">
                        {forecast.location.latitude.toFixed(4)}, {forecast.location.longitude.toFixed(4)}
                      </span>
                      <span>
                        {isEn ? "Updated" : "Actualizado"}: {formatTimeOnly(forecast.current.time)}
                      </span>
                    </div>
                  </CardContent>
                </Card>

                {/* 8 Detailed Atmospheric KPI Grid */}
                <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {/* Humidity */}
                  <Card className="border-border/80">
                    <CardContent className="p-3.5 flex flex-col justify-between h-full">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{isEn ? "Humidity" : "Humedad"}</span>
                        <Droplets className="h-4 w-4 text-sky-500" />
                      </div>
                      <div className="mt-2">
                        <div className="text-2xl font-bold">{forecast.current.humidity}%</div>
                        <div className="text-[11px] text-muted-foreground">
                          {forecast.current.humidity >= 80
                            ? isEn
                              ? "High moisture"
                              : "Ambiente húmedo"
                            : forecast.current.humidity <= 35
                              ? isEn
                                ? "Dry air"
                                : "Aire seco"
                              : isEn
                                ? "Comfortable"
                                : "Confortable"}
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Wind & Gusts */}
                  <Card className="border-border/80">
                    <CardContent className="p-3.5 flex flex-col justify-between h-full">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{isEn ? "Wind" : "Viento"}</span>
                        <Wind className="h-4 w-4 text-primary" />
                      </div>
                      <div className="mt-2">
                        <div className="text-2xl font-bold">
                          {forecast.current.windSpeed} <span className="text-xs font-normal">km/h</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                          <Compass className="h-3 w-3" />
                          {formatWindDirection(forecast.current.windDirection, lang)} ({forecast.current.windDirection}°)
                          · {isEn ? "Gusts" : "Ráf."} {forecast.current.windGusts}
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Precipitation */}
                  <Card className="border-border/80">
                    <CardContent className="p-3.5 flex flex-col justify-between h-full">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{isEn ? "Precipitation" : "Precipitación"}</span>
                        <Umbrella className="h-4 w-4 text-blue-500" />
                      </div>
                      <div className="mt-2">
                        <div className="text-2xl font-bold">
                          {forecast.current.precipitation} <span className="text-xs font-normal">mm</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {forecast.daily[0]
                            ? `${isEn ? "Today prob." : "Prob. hoy"}: ${forecast.daily[0].precipProbabilityMax}%`
                            : "—"}
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Pressure */}
                  <Card className="border-border/80">
                    <CardContent className="p-3.5 flex flex-col justify-between h-full">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{isEn ? "Pressure" : "Presión"}</span>
                        <Gauge className="h-4 w-4 text-purple-500" />
                      </div>
                      <div className="mt-2">
                        <div className="text-2xl font-bold">
                          {Math.round(forecast.current.pressureMsl)}{" "}
                          <span className="text-xs font-normal">hPa</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {isEn ? "Surface" : "Sup."}: {Math.round(forecast.current.surfacePressure)} hPa
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Cloud Cover */}
                  <Card className="border-border/80">
                    <CardContent className="p-3.5 flex flex-col justify-between h-full">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{isEn ? "Cloud Cover" : "Nubosidad"}</span>
                        <Cloud className="h-4 w-4 text-slate-500" />
                      </div>
                      <div className="mt-2">
                        <div className="text-2xl font-bold">{forecast.current.cloudCover}%</div>
                        <div className="w-full h-1.5 rounded-full bg-muted mt-1.5 overflow-hidden">
                          <div
                            className="h-full bg-primary rounded-full"
                            style={{ width: `${Math.min(100, Math.max(0, forecast.current.cloudCover))}%` }}
                          />
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* UV Index Today */}
                  <Card className="border-border/80">
                    <CardContent className="p-3.5 flex flex-col justify-between h-full">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{isEn ? "UV Max Today" : "UV Máx. Hoy"}</span>
                        <Sun className="h-4 w-4 text-amber-500" />
                      </div>
                      <div className="mt-2">
                        {(() => {
                          const uvVal = forecast.daily[0]?.uvIndexMax ?? 0;
                          const risk = evaluateUvRisk(uvVal, lang);
                          return (
                            <>
                              <div className="text-2xl font-bold">{uvVal}</div>
                              <Badge
                                variant="outline"
                                className={cn("text-[10px] mt-0.5 px-1.5 py-0", getUvBadgeClass(risk.level))}
                              >
                                {risk.label}
                              </Badge>
                            </>
                          );
                        })()}
                      </div>
                    </CardContent>
                  </Card>

                  {/* Sunrise & Sunset */}
                  <Card className="border-border/80">
                    <CardContent className="p-3.5 flex flex-col justify-between h-full">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{isEn ? "Sun Cycle" : "Sol Hoy"}</span>
                        <Sunrise className="h-4 w-4 text-amber-500" />
                      </div>
                      <div className="mt-2 space-y-1 text-xs">
                        <div className="flex items-center justify-between font-semibold">
                          <span className="text-muted-foreground flex items-center gap-1">
                            <Sunrise className="h-3 w-3 text-amber-500" />
                            {isEn ? "Rise" : "Sale"}
                          </span>
                          <span>{formatTimeOnly(forecast.daily[0]?.sunrise || "")}</span>
                        </div>
                        <div className="flex items-center justify-between font-semibold">
                          <span className="text-muted-foreground flex items-center gap-1">
                            <Sunset className="h-3 w-3 text-rose-500" />
                            {isEn ? "Set" : "Pone"}
                          </span>
                          <span>{formatTimeOnly(forecast.daily[0]?.sunset || "")}</span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Daylight / Sunshine */}
                  <Card className="border-border/80">
                    <CardContent className="p-3.5 flex flex-col justify-between h-full">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{isEn ? "Daylight" : "Luz Solar"}</span>
                        <Clock className="h-4 w-4 text-primary" />
                      </div>
                      <div className="mt-2">
                        <div className="text-xl font-bold">
                          {formatDurationSeconds(forecast.daily[0]?.daylightDurationSec || 0)}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {isEn ? "Direct sun" : "Sol efectivo"}:{" "}
                          {formatDurationSeconds(forecast.daily[0]?.sunshineDurationSec || 0)}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </div>

              {/* 16-Day Executive Summary Strip */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Card className="bg-muted/30 border-border/70">
                  <CardContent className="p-3.5">
                    <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <Thermometer className="h-3.5 w-3.5 text-primary" />
                      {isEn ? "16-Day Thermal Range" : "Rango Térmico (16 días)"}
                    </div>
                    <div className="text-xl font-bold mt-1">
                      {forecast.summary16d.minTemp16d}° – {forecast.summary16d.maxTemp16d}°C
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      {isEn ? "Avg" : "Prom."}: {forecast.summary16d.avgTempMin}° / {forecast.summary16d.avgTempMax}°C
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-muted/30 border-border/70">
                  <CardContent className="p-3.5">
                    <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <Droplets className="h-3.5 w-3.5 text-blue-500" />
                      {isEn ? "16-Day Rainfall" : "Lluvia Acumulada (16 días)"}
                    </div>
                    <div className="text-xl font-bold mt-1">
                      {forecast.summary16d.totalPrecipitationMm} mm
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      {forecast.summary16d.rainyDaysCount}{" "}
                      {isEn ? "days with rain expected" : "días con lluvia prevista"}
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-muted/30 border-border/70">
                  <CardContent className="p-3.5">
                    <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <Wind className="h-3.5 w-3.5 text-primary" />
                      {isEn ? "Peak Wind & Gusts" : "Viento Máximo (16 días)"}
                    </div>
                    <div className="text-xl font-bold mt-1">
                      {forecast.summary16d.maxWindKmh} km/h
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      {isEn ? "Max gusts" : "Ráfagas hasta"}: {forecast.summary16d.maxGustKmh} km/h
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-muted/30 border-border/70">
                  <CardContent className="p-3.5">
                    <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <Sun className="h-3.5 w-3.5 text-amber-500" />
                      {isEn ? "Peak UV & Extremes" : "UV Pico y Extremos"}
                    </div>
                    <div className="text-xl font-bold mt-1">
                      UV {forecast.summary16d.maxUvIndex}
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                      {isEn ? "Warmest" : "Más cálido"}:{" "}
                      {formatShortDate(forecast.summary16d.warmestDay.date, lang).dateNum} (
                      {forecast.summary16d.warmestDay.tempMax}°)
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Interactive 16-Day Trend Chart */}
              <Card>
                <CardHeader className="pb-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <CardTitle className="text-base md:text-lg">
                      {isEn ? "16-Day Evolution Chart" : "Gráfico de Evolución · Próximos 16 Días"}
                    </CardTitle>
                    <CardDescription>
                      {isEn
                        ? "Compare daily temperature bounds, rain probability, precipitation volume, and wind peaks."
                        : "Visualizá temperaturas máximas, mínimas, probabilidad de lluvia, milímetros y ráfagas de viento."}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-1.5 bg-muted p-1 rounded-lg self-start">
                    <Button
                      size="sm"
                      variant={chartMode === "temp" ? "default" : "ghost"}
                      className="h-7 text-xs px-2.5"
                      onClick={() => setChartMode("temp")}
                    >
                      {isEn ? "Temp & Rain %" : "Temp. y Lluvia %"}
                    </Button>
                    <Button
                      size="sm"
                      variant={chartMode === "rain_wind" ? "default" : "ghost"}
                      className="h-7 text-xs px-2.5"
                      onClick={() => setChartMode("rain_wind")}
                    >
                      {isEn ? "Rain mm & Wind" : "Lluvia mm y Viento"}
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="pt-2">
                  <div className="h-[270px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      {chartMode === "temp" ? (
                        <ComposedChart data={chartData16d} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                          <defs>
                            <linearGradient id="tempMaxFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
                              <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0.02} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.6} />
                          <XAxis
                            dataKey="label"
                            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                            axisLine={{ stroke: "hsl(var(--border))" }}
                          />
                          <YAxis
                            yAxisId="temp"
                            unit="°"
                            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                            axisLine={false}
                          />
                          <YAxis
                            yAxisId="prob"
                            orientation="right"
                            domain={[0, 100]}
                            unit="%"
                            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                            axisLine={false}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "hsl(var(--card))",
                              borderColor: "hsl(var(--border))",
                              borderRadius: "10px",
                              fontSize: "12px",
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: "12px" }} />
                          <Bar
                            yAxisId="prob"
                            dataKey="precipProb"
                            name={isEn ? "Rain Prob (%)" : "Prob. Lluvia (%)"}
                            fill="#38bdf8"
                            opacity={0.35}
                            radius={[4, 4, 0, 0]}
                            maxBarSize={22}
                          />
                          <Area
                            yAxisId="temp"
                            type="monotone"
                            dataKey="tempMax"
                            name={isEn ? "Max Temp (°C)" : "Temp. Máx (°C)"}
                            stroke="hsl(var(--primary))"
                            strokeWidth={2.5}
                            fill="url(#tempMaxFill)"
                          />
                          <Line
                            yAxisId="temp"
                            type="monotone"
                            dataKey="tempMin"
                            name={isEn ? "Min Temp (°C)" : "Temp. Mín (°C)"}
                            stroke="#a855f7"
                            strokeWidth={2}
                            dot={{ r: 3 }}
                          />
                        </ComposedChart>
                      ) : (
                        <ComposedChart data={chartData16d} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.6} />
                          <XAxis
                            dataKey="label"
                            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                            axisLine={{ stroke: "hsl(var(--border))" }}
                          />
                          <YAxis
                            yAxisId="rain"
                            unit="mm"
                            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                            axisLine={false}
                          />
                          <YAxis
                            yAxisId="wind"
                            orientation="right"
                            unit=" km/h"
                            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                            axisLine={false}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "hsl(var(--card))",
                              borderColor: "hsl(var(--border))",
                              borderRadius: "10px",
                              fontSize: "12px",
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: "12px" }} />
                          <Bar
                            yAxisId="rain"
                            dataKey="precipMm"
                            name={isEn ? "Precipitation (mm)" : "Lluvia (mm)"}
                            fill="#3b82f6"
                            opacity={0.65}
                            radius={[4, 4, 0, 0]}
                            maxBarSize={24}
                          />
                          <Line
                            yAxisId="wind"
                            type="monotone"
                            dataKey="windMax"
                            name={isEn ? "Wind Max (km/h)" : "Viento Máx (km/h)"}
                            stroke="hsl(var(--primary))"
                            strokeWidth={2.2}
                            dot={{ r: 3 }}
                          />
                          <Line
                            yAxisId="wind"
                            type="monotone"
                            dataKey="gustMax"
                            name={isEn ? "Wind Gusts (km/h)" : "Ráfagas (km/h)"}
                            stroke="#c026d3"
                            strokeDasharray="4 4"
                            strokeWidth={1.8}
                            dot={false}
                          />
                        </ComposedChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              {/* Detailed 16-Day Table (Click any day for 24h Hourly Breakdown) */}
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <CardTitle className="text-base md:text-lg flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-primary" />
                        {isEn
                          ? `Detailed 16-Day Forecast (${forecast.daily.length} days)`
                          : `Pronóstico Detallado Día por Día (${forecast.daily.length} días)`}
                      </CardTitle>
                      <CardDescription>
                        {isEn
                          ? "Click any day row to inspect its complete 24-hour breakdown below."
                          : "Hacé clic en cualquier día para desplegar el detalle completo hora por hora debajo."}
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table data-testid="weather-16d-table" className="w-full text-sm">
                      <thead>
                        <tr className="border-y bg-muted/40 text-xs text-muted-foreground">
                          <th className="text-left font-semibold py-2.5 px-4">{isEn ? "Day" : "Día"}</th>
                          <th className="text-left font-semibold py-2.5 px-3">{isEn ? "Condition" : "Condición"}</th>
                          <th className="text-left font-semibold py-2.5 px-3 min-w-[170px]">
                            {isEn ? "Min / Max (Feels)" : "Mín / Máx (Sens.)"}
                          </th>
                          <th className="text-left font-semibold py-2.5 px-3">{isEn ? "Rain / Snow" : "Lluvia / Nieve"}</th>
                          <th className="text-left font-semibold py-2.5 px-3">{isEn ? "Wind & Gusts" : "Viento y Ráfagas"}</th>
                          <th className="text-center font-semibold py-2.5 px-3">UV</th>
                          <th className="text-right font-semibold py-2.5 px-4">{isEn ? "Sun & Daylight" : "Sol y Luz"}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {forecast.daily.map((day, idx) => {
                          const wmo = interpretWmoCode(day.weatherCode, lang);
                          const dateFmt = formatShortDate(day.date, lang);
                          const uvRisk = evaluateUvRisk(day.uvIndexMax, lang);
                          const isSelected = selectedDayObj?.date === day.date;
                          const leftPct = ((day.tempMin - globalMin16) / globalSpan16) * 100;
                          const widthPct = Math.max(8, ((day.tempMax - day.tempMin) / globalSpan16) * 100);

                          return (
                            <tr
                              key={day.date}
                              data-testid={`weather-day-row-${idx}`}
                              onClick={() => setSelectedDateKey(day.date)}
                              className={cn(
                                "cursor-pointer transition-colors",
                                isSelected
                                  ? "bg-primary/10 hover:bg-primary/15"
                                  : "hover:bg-muted/40"
                              )}
                            >
                              <td className="py-3 px-4 whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={cn(
                                      "w-1.5 h-8 rounded-full",
                                      isSelected ? "bg-primary" : "bg-transparent"
                                    )}
                                  />
                                  <div>
                                    <div className="font-semibold flex items-center gap-1.5">
                                      <span>
                                        {idx === 0
                                          ? isEn
                                            ? "Today"
                                            : "Hoy"
                                          : idx === 1
                                            ? isEn
                                              ? "Tomorrow"
                                              : "Mañana"
                                            : dateFmt.dayName}
                                      </span>
                                      <span className="text-[10px] font-normal text-muted-foreground">
                                        #{idx + 1}
                                      </span>
                                    </div>
                                    <div className="text-xs text-muted-foreground">{dateFmt.dateNum}</div>
                                  </div>
                                </div>
                              </td>

                              <td className="py-3 px-3">
                                <div className="flex items-center gap-2.5">
                                  <WeatherIcon kind={wmo.icon} isDay className="h-5 w-5" />
                                  <div className="min-w-[110px]">
                                    <div className="font-medium text-xs sm:text-sm leading-tight">
                                      {wmo.label}
                                    </div>
                                    {wmo.severity !== "calm" && (
                                      <span
                                        className={cn(
                                          "text-[10px] font-medium",
                                          wmo.severity === "warning"
                                            ? "text-destructive"
                                            : "text-amber-600 dark:text-amber-400"
                                        )}
                                      >
                                        {wmo.severity === "warning"
                                          ? isEn
                                            ? "Weather alert"
                                            : "Alerta climática"
                                          : isEn
                                            ? "Caution"
                                            : "Precaución"}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>

                              <td className="py-3 px-3">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold text-sky-600 dark:text-sky-400 w-9 text-right">
                                    {day.tempMin}°
                                  </span>
                                  <div className="relative flex-1 h-2 rounded-full bg-muted overflow-hidden min-w-[64px]">
                                    <div
                                      className="absolute top-0 bottom-0 rounded-full bg-gradient-to-r from-purple-500 via-primary to-rose-500"
                                      style={{
                                        left: `${Math.max(0, Math.min(92, leftPct))}%`,
                                        width: `${Math.min(100 - leftPct, widthPct)}%`,
                                      }}
                                    />
                                  </div>
                                  <span className="text-xs font-bold text-rose-600 dark:text-rose-400 w-9">
                                    {day.tempMax}°
                                  </span>
                                </div>
                                <div className="text-[10px] text-muted-foreground mt-0.5 text-center">
                                  {isEn ? "Feels" : "ST"}: {day.apparentTempMin}° / {day.apparentTempMax}°
                                </div>
                              </td>

                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="flex items-center gap-1.5 text-xs font-semibold">
                                  <Droplets className="h-3.5 w-3.5 text-blue-500" />
                                  <span>{day.precipProbabilityMax}%</span>
                                  <span className="text-muted-foreground font-normal">
                                    ({day.precipitationSum} mm)
                                  </span>
                                </div>
                                <div className="text-[10px] text-muted-foreground flex items-center gap-2 mt-0.5">
                                  {day.precipitationHours > 0 ? (
                                    <span>
                                      {day.precipitationHours}h {isEn ? "precip" : "lluvia"}
                                    </span>
                                  ) : (
                                    <span>{isEn ? "Dry" : "Sin lluvias"}</span>
                                  )}
                                  {day.snowfallSum > 0 && (
                                    <span className="inline-flex items-center gap-0.5 text-cyan-600 dark:text-cyan-300 font-medium">
                                      <Snowflake className="h-3 w-3" />
                                      {day.snowfallSum} cm
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="text-xs font-semibold flex items-center gap-1">
                                  <Wind className="h-3.5 w-3.5 text-primary" />
                                  <span>{day.windSpeedMax} km/h</span>
                                  <span className="text-muted-foreground font-normal">
                                    {formatWindDirection(day.windDirectionDominant, lang)}
                                  </span>
                                </div>
                                <div className="text-[10px] text-muted-foreground mt-0.5">
                                  {isEn ? "Gusts" : "Ráfagas"}: {day.windGustsMax} km/h
                                </div>
                              </td>

                              <td className="py-3 px-3 text-center whitespace-nowrap">
                                <Badge
                                  variant="outline"
                                  className={cn("text-[11px] font-semibold", getUvBadgeClass(uvRisk.level))}
                                >
                                  {day.uvIndexMax} · {uvRisk.label}
                                </Badge>
                              </td>

                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="text-xs font-medium">
                                  {formatTimeOnly(day.sunrise)} – {formatTimeOnly(day.sunset)}
                                </div>
                                <div className="text-[10px] text-muted-foreground">
                                  {formatDurationSeconds(day.daylightDurationSec)} · {day.shortwaveRadiationSum} MJ/m²
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>

              {/* Selected Day 24-Hour Detailed Breakdown */}
              {selectedDayObj && selectedDayHourly.length > 0 && (
                <Card data-testid="weather-hourly-panel" className="border-primary/20">
                  <CardHeader className="pb-3">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <CardTitle className="text-base md:text-lg flex items-center gap-2">
                          <Clock className="h-4 w-4 text-primary" />
                          {isEn ? "Hourly Detail:" : "Detalle Hora por Hora:"}{" "}
                          <span className="text-primary">
                            {formatShortDate(selectedDayObj.date, lang).full}
                          </span>
                        </CardTitle>
                        <CardDescription>
                          {interpretWmoCode(selectedDayObj.weatherCode, lang).travelTip}
                        </CardDescription>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <Badge variant="secondary">
                          {selectedDayObj.tempMin}° / {selectedDayObj.tempMax}°C
                        </Badge>
                        <Badge variant="outline">
                          {isEn ? "Rain" : "Lluvia"}: {selectedDayObj.precipitationSum} mm (
                          {selectedDayObj.precipProbabilityMax}%)
                        </Badge>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="overflow-x-auto pb-2">
                      <div className="flex gap-2.5 min-w-max">
                        {selectedDayHourly.map((hr) => {
                          const hWmo = interpretWmoCode(hr.weatherCode, lang);
                          return (
                            <div
                              key={hr.time}
                              className="w-[106px] shrink-0 rounded-xl border bg-muted/25 p-2.5 flex flex-col items-center text-center gap-1.5 hover:border-primary/40 transition-colors"
                            >
                              <span className="text-xs font-bold text-foreground">{hr.hourLabel}</span>
                              <WeatherIcon kind={hWmo.icon} isDay={hr.isDay} className="h-6 w-6" />
                              <span className="text-base font-extrabold leading-none">{hr.temperature}°</span>
                              <span className="text-[10px] text-muted-foreground">
                                {isEn ? "ST" : "ST"} {hr.apparentTemperature}°
                              </span>
                              <div className="w-full pt-1.5 mt-0.5 border-t border-border/60 space-y-1 text-[10px] text-muted-foreground">
                                <div className="flex items-center justify-between">
                                  <Droplets className="h-3 w-3 text-blue-500" />
                                  <span className="font-medium text-foreground">
                                    {hr.precipProbability}%{hr.precipitation > 0 ? ` · ${hr.precipitation}mm` : ""}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <Wind className="h-3 w-3 text-primary" />
                                  <span>{hr.windSpeed} km/h</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <Cloud className="h-3 w-3" />
                                  <span>{hr.humidity}% HR</span>
                                </div>
                                {hr.visibilityKm !== null && (
                                  <div className="flex items-center justify-between">
                                    <Eye className="h-3 w-3" />
                                    <span>{hr.visibilityKm} km</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          ) : null}
        </TabsContent>

        {/* ===================== TAB 2: WEATHER REGISTRY ===================== */}
        <TabsContent value="registry" className="space-y-5 mt-0">
          <Card>
            <CardContent className="p-4 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={registrySearch}
                  onChange={(e) => setRegistrySearch(e.target.value)}
                  placeholder={
                    isEn
                      ? "Filter records by city, linked trip, or note..."
                      : "Filtrar registros por ciudad, viaje asociado o nota..."
                  }
                  className="pl-9 h-9"
                />
              </div>
              <div className="flex items-center gap-2">
                <ExportMenuButton
                  onExportExcel={handleExportExcel}
                  onExportCsv={handleExportCsv}
                  disabled={registry.length === 0}
                  lang={lang}
                />
                <Button
                  size="sm"
                  onClick={() => setActiveTab("forecast")}
                  className="gap-1.5"
                >
                  <Search className="h-4 w-4" />
                  {isEn ? "New Weather Lookup" : "Nueva Consulta"}
                </Button>
              </div>
            </CardContent>
          </Card>

          {isLoadingRegistry ? (
            <Card>
              <CardContent className="py-12 flex items-center justify-center gap-2 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                <span>{isEn ? "Loading weather registry..." : "Cargando registro de clima..."}</span>
              </CardContent>
            </Card>
          ) : filteredRegistry.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-14 text-center space-y-3">
                <div className="mx-auto h-12 w-12 rounded-2xl bg-primary/10 flex items-center justify-center">
                  <BookmarkPlus className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <h3 className="font-semibold text-base">
                    {registry.length === 0
                      ? isEn
                        ? "No weather records saved yet"
                        : "Todavía no guardaste registros de clima"
                      : isEn
                        ? "No matching records"
                        : "No hay registros que coincidan con la búsqueda"}
                  </h3>
                  <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
                    {isEn
                      ? "Search any destination in the 16-Day Forecast tab and click 'Save to Registry' to keep an operational history of weather snapshots."
                      : "Consultá cualquier destino en la pestaña Pronóstico 16 Días y tocá 'Guardar en Registro' para conservar el historial climático de tus salidas."}
                  </p>
                </div>
                {registry.length === 0 && (
                  <Button size="sm" onClick={() => setActiveTab("forecast")}>
                    {isEn ? "Go to 16-Day Forecast" : "Ir al Pronóstico 16 Días"}
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {filteredRegistry.map((entry) => {
                const snapWmo = interpretWmoCode(entry.currentSnapshot.weatherCode, lang);
                const isExpanded = Boolean(expandedLogIds[entry.id]);

                return (
                  <Card key={entry.id} data-testid="weather-registry-card" className="overflow-hidden border-border/80">
                    <CardContent className="p-4 md:p-5 space-y-4">
                      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="h-12 w-12 rounded-xl bg-primary/10 border border-primary/15 flex items-center justify-center shrink-0">
                            <WeatherIcon
                              kind={snapWmo.icon}
                              isDay={entry.currentSnapshot.isDay}
                              className="h-7 w-7"
                            />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-lg font-bold leading-tight">{entry.location.name}</h3>
                              {entry.linkedTourName && (
                                <Badge variant="secondary" className="gap-1 text-xs">
                                  <Plane className="h-3 w-3 text-primary" />
                                  {entry.linkedTourName}
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {[entry.location.admin1, entry.location.country].filter(Boolean).join(", ")} ·{" "}
                              <span className="font-mono">
                                {entry.location.latitude.toFixed(2)}, {entry.location.longitude.toFixed(2)}
                              </span>
                            </p>
                            <p className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {isEn ? "Recorded on" : "Registrado el"} {formatSavedTimestamp(entry.savedAt, lang)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              handleSelectLocation(entry.location, entry.linkedTourId);
                              setActiveTab("forecast");
                            }}
                            className="gap-1.5 h-8 text-xs"
                          >
                            <RefreshCw className="h-3.5 w-3.5 text-primary" />
                            {isEn ? "Check Live Now" : "Ver en vivo ahora"}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            data-testid="delete-weather-record-btn"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={() => handleDeleteRegistryEntry(entry.id)}
                            aria-label={isEn ? "Delete record" : "Eliminar registro"}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>

                      {entry.note && (
                        <div className="rounded-lg bg-muted/50 border px-3 py-2 text-xs">
                          <span className="font-semibold text-foreground">
                            {isEn ? "Admin note: " : "Observación: "}
                          </span>
                          <span className="text-muted-foreground">{entry.note}</span>
                        </div>
                      )}

                      {/* Recorded KPIs Summary */}
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                        <div className="rounded-lg border bg-card p-2.5">
                          <div className="text-muted-foreground">{isEn ? "Temp. Recorded" : "Temp. al registrar"}</div>
                          <div className="font-bold text-sm mt-0.5">
                            {entry.currentSnapshot.temperature}°C · {snapWmo.label}
                          </div>
                        </div>
                        <div className="rounded-lg border bg-card p-2.5">
                          <div className="text-muted-foreground">{isEn ? "16d Min / Max" : "Mín / Máx (16d)"}</div>
                          <div className="font-bold text-sm mt-0.5">
                            {entry.summary16d.minTemp16d}° – {entry.summary16d.maxTemp16d}°C
                          </div>
                        </div>
                        <div className="rounded-lg border bg-card p-2.5">
                          <div className="text-muted-foreground">{isEn ? "16d Rain" : "Lluvia (16d)"}</div>
                          <div className="font-bold text-sm mt-0.5">
                            {entry.summary16d.totalPrecipitationMm} mm ({entry.summary16d.rainyDaysCount}d)
                          </div>
                        </div>
                        <div className="rounded-lg border bg-card p-2.5">
                          <div className="text-muted-foreground">{isEn ? "Max Wind" : "Viento Máx."}</div>
                          <div className="font-bold text-sm mt-0.5">{entry.summary16d.maxWindKmh} km/h</div>
                        </div>
                        <div className="rounded-lg border bg-card p-2.5">
                          <div className="text-muted-foreground">{isEn ? "Max UV" : "UV Máx."}</div>
                          <div className="font-bold text-sm mt-0.5">UV {entry.summary16d.maxUvIndex}</div>
                        </div>
                      </div>

                      {/* Expandable Saved 16-Day Forecast Preview */}
                      <div>
                        <Button
                          variant="outline"
                          size="sm"
                          data-testid="expand-registry-16d-btn"
                          onClick={() =>
                            setExpandedLogIds((prev) => ({ ...prev, [entry.id]: !prev[entry.id] }))
                          }
                          className="h-8 px-3 text-xs font-medium"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="h-3.5 w-3.5 mr-1" />
                              {isEn ? "Hide saved 16-day forecast" : "Ocultar pronóstico de 16 días guardado"}
                            </>
                          ) : (
                            <>
                              <ChevronDown className="h-3.5 w-3.5 mr-1" />
                              {isEn
                                ? `View saved ${entry.dailyPreview.length}-day forecast`
                                : `Ver los ${entry.dailyPreview.length} días registrados`}
                            </>
                          )}
                        </Button>

                        {isExpanded && (
                          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                            {entry.dailyPreview.map((dp) => {
                              const dWmo = interpretWmoCode(dp.weatherCode, lang);
                              const dFmt = formatShortDate(dp.date, lang);
                              return (
                                <div
                                  key={dp.date}
                                  className="rounded-lg border bg-muted/30 p-2 text-center space-y-1 text-xs"
                                >
                                  <div className="font-semibold text-[11px]">
                                    {dFmt.dayName} {dFmt.dateNum}
                                  </div>
                                  <div className="flex justify-center">
                                    <WeatherIcon kind={dWmo.icon} isDay className="h-5 w-5" />
                                  </div>
                                  <div className="font-bold">
                                    <span className="text-sky-600 dark:text-sky-400">{dp.tempMin}°</span> /{" "}
                                    <span className="text-rose-600 dark:text-rose-400">{dp.tempMax}°</span>
                                  </div>
                                  <div className="text-[10px] text-muted-foreground">
                                    {dp.precipProbMax}% · {dp.precipSum}mm
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Save-to-Registry Dialog */}
      <Dialog open={isSaveDialogOpen} onOpenChange={setIsSaveDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BookmarkPlus className="h-5 w-5 text-primary" />
              {isEn ? "Save to Weather Registry" : "Guardar en Registro de Clima"}
            </DialogTitle>
            <DialogDescription>
              {forecast
                ? isEn
                  ? `Saves current conditions and the full 16-day Open-Meteo forecast for ${forecast.location.name}.`
                  : `Guarda el estado actual y el pronóstico completo de 16 días de ${forecast.location.name}.`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {activeTours.length > 0 && (
              <div className="space-y-1.5">
                <Label>{isEn ? "Link to active trip (optional)" : "Asociar a un viaje activo (opcional)"}</Label>
                <Select value={saveLinkedTourId} onValueChange={setSaveLinkedTourId}>
                  <SelectTrigger>
                    <SelectValue placeholder={isEn ? "Select a trip..." : "Seleccioná un viaje..."} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">
                      {isEn ? "No linked trip" : "Sin viaje asociado"}
                    </SelectItem>
                    {activeTours.map((tour) => (
                      <SelectItem key={tour.id} value={tour.id}>
                        {tour.destination}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="weather-note">
                {isEn ? "Operational note (optional)" : "Observación / Nota operativa (opcional)"}
              </Label>
              <Textarea
                id="weather-note"
                value={saveNote}
                onChange={(e) => setSaveNote(e.target.value)}
                rows={3}
                maxLength={400}
                placeholder={
                  isEn
                    ? "e.g., Pack raincoats for day 4 excursion, check wind gusts before boarding..."
                    : "Ej: Avisar al grupo llevar abrigo extra el día 4, revisar ráfagas para navegación..."
                }
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsSaveDialogOpen(false)}>
              {isEn ? "Cancel" : "Cancelar"}
            </Button>
            <Button
              data-testid="confirm-save-weather-btn"
              onClick={handleSaveToRegistry}
              disabled={isSavingRecord}
              className="gap-1.5"
            >
              {isSavingRecord ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <BookmarkCheck className="h-4 w-4" />
              )}
              {isEn ? "Save Record" : "Guardar Registro"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

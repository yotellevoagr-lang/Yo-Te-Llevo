"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertTriangle,
  Bus,
  Check,
  ClipboardList,
  CloudRain,
  CloudSun,
  Copy,
  Download,
  Edit,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  Loader2,
  MapPin,
  MessageSquare,
  Search,
  TicketCheck,
  TrendingUp,
  Users,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  getAllFromCollection_client,
  getDocumentById,
  getPassengersByIds,
  getReservationsByTripId,
} from "@/lib/firestore-services";
import { useDevFeatureFlags } from "@/lib/dev-feature-flags";
import {
  EXPORT_PRESETS,
  buildTripExportDataset,
  formatCurrencyAr,
  formatRowsAsTsv,
  formatTripForWhatsApp,
  type ExportPreset,
} from "@/lib/data-exporter-utils";
import {
  exportDatasetsToCsv,
  exportDatasetsToExcel,
  exportDatasetsToPdf,
} from "@/lib/data-exporter-files";
import {
  exportCoordinatorManifestPdf,
  exportDriverManifestPdf,
  exportProManifestExcel,
} from "@/lib/pro-manifest-export";
import {
  WHATSAPP_TEMPLATE_META,
  buildWhatsAppUrl,
  calculateTripFinancialSnapshot,
  computeReservationPaidAndBalance,
  evaluateReservationHoldAlert,
  renderWhatsAppTemplate,
  resolveReservationHoldConfig,
  resolveWhatsAppTemplates,
  type WhatsAppTemplateKey,
} from "@/lib/agency-operations-utils";
import { formatDateAr } from "@/lib/ticket-checkin-utils";
import type {
  BoardingPoint,
  GeneralSettings,
  Passenger,
  Pension,
  Reservation,
  RoomType,
  Seller,
  Tour,
} from "@/lib/types";
import { cn } from "@/lib/utils";

interface TripHubDialogProps {
  tour: Tour | null;
  capacity?: number;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  scope?: "admin" | "employee";
  canViewProfitability?: boolean;
  onEditTrip?: (tour: Tour) => void;
}

type HubTab = "reservas" | "pasajeros" | "checkin" | "exportar" | "clima";

interface WeatherDay {
  date: string;
  min: number;
  max: number;
  rainProb: number;
  code: number;
}

interface DestinationWeather {
  locationName: string;
  days: WeatherDay[];
}

const weatherCache = new Map<string, DestinationWeather>();

function describeWmoCode(code: number): string {
  if (code === 0) return "Despejado";
  if (code <= 3) return "Parcialmente nublado";
  if (code <= 48) return "Niebla";
  if (code <= 57) return "Llovizna";
  if (code <= 67) return "Lluvia";
  if (code <= 77) return "Nieve";
  if (code <= 82) return "Chaparrones";
  if (code >= 95) return "Tormenta";
  return "Variable";
}

export function TripHubDialog({
  tour,
  capacity = 0,
  isOpen,
  onOpenChange,
  scope = "admin",
  canViewProfitability = true,
  onEditTrip,
}: TripHubDialogProps) {
  const { toast } = useToast();
  const { flags: devFlags } = useDevFeatureFlags();

  const [activeTab, setActiveTab] = useState<HubTab>("reservas");
  const [isLoading, setIsLoading] = useState(false);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [passengers, setPassengers] = useState<Passenger[]>([]);
  const [boardingPoints, setBoardingPoints] = useState<BoardingPoint[]>([]);
  const [pensions, setPensions] = useState<Pension[]>([]);
  const [roomTypes, setRoomTypes] = useState<RoomType[]>([]);
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [generalSettings, setGeneralSettings] = useState<GeneralSettings | null>(null);

  // Filters inside hub
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyOverdueHolds, setOnlyOverdueHolds] = useState(false);

  // Export tab state
  const [selectedPresetId, setSelectedPresetId] = useState<string>("coordinador");
  const [busyExport, setBusyExport] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Embedded Weather state (fetched lazily ONLY when user opens Clima tab)
  const [weatherData, setWeatherData] = useState<DestinationWeather | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const loadTripHubData = useCallback(async () => {
    if (!tour) return;
    setIsLoading(true);
    try {
      const [tripRes, bpData, penData, rtData, selData, settingsData] = await Promise.all([
        getReservationsByTripId(tour.id),
        getAllFromCollection_client<BoardingPoint>("boarding_points"),
        getAllFromCollection_client<Pension>("pensions"),
        getAllFromCollection_client<RoomType>("room_types"),
        getAllFromCollection_client<Seller>("sellers"),
        getDocumentById<GeneralSettings>("settings", "general"),
      ]);

      const paxIds = Array.from(
        new Set(
          tripRes.flatMap((r) => (Array.isArray(r.passengerIds) ? r.passengerIds : [])).filter(Boolean)
        )
      );
      const tripPax = paxIds.length > 0 ? await getPassengersByIds(paxIds) : [];

      setReservations(tripRes);
      setPassengers(tripPax);
      setBoardingPoints(bpData);
      setPensions(penData);
      setRoomTypes(rtData);
      setSellers(selData);
      setGeneralSettings(settingsData);
    } catch {
      toast({
        title: "No se pudieron cargar los datos del viaje",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  }, [tour, toast]);

  useEffect(() => {
    if (isOpen && tour) {
      setActiveTab("reservas");
      setSearchQuery("");
      setOnlyOverdueHolds(false);
      setWeatherData(null);
      setWeatherError(null);
      loadTripHubData();
    }
  }, [isOpen, tour, loadTripHubData]);

  // Lazy weather loader when switching to Clima tab
  useEffect(() => {
    if (!isOpen || !tour || activeTab !== "clima") return;
    const rawDest = (tour.destination || "").trim();
    const exactLoc =
      tour.mapLocation &&
      typeof tour.mapLocation.lat === "number" &&
      Number.isFinite(tour.mapLocation.lat) &&
      typeof tour.mapLocation.lng === "number" &&
      Number.isFinite(tour.mapLocation.lng)
        ? tour.mapLocation
        : null;

    if (!rawDest && !exactLoc) return;

    const cacheKey = exactLoc
      ? `coords:${exactLoc.lat.toFixed(4)},${exactLoc.lng.toFixed(4)}`
      : `dest:${rawDest.toLowerCase()}`;
    const cached = weatherCache.get(cacheKey);
    if (cached) {
      setWeatherData(cached);
      return;
    }

    let cancelled = false;
    const fetchWeather = async () => {
      setWeatherLoading(true);
      setWeatherError(null);
      try {
        let lat: number;
        let lon: number;
        let locationName: string;

        if (exactLoc) {
          lat = exactLoc.lat;
          lon = exactLoc.lng;
          locationName = (exactLoc.label || "").trim() || rawDest || "Ubicación del viaje";
        } else {
          // Strip common trip suffixes (e.g., "Bariloche Clásico 5 días" -> try full then first 2 words)
          const cleanQuery = rawDest.split(/[-(·|]/)[0].trim();
          let geoRes = await fetch(
            `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanQuery)}&count=1&language=es&format=json`
          );
          let geoJson = await geoRes.json();

          if (!geoJson?.results?.length && cleanQuery.includes(" ")) {
            const shortQuery = cleanQuery.split(/\s+/).slice(0, 2).join(" ");
            geoRes = await fetch(
              `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(shortQuery)}&count=1&language=es&format=json`
            );
            geoJson = await geoRes.json();
          }

          const place = geoJson?.results?.[0];
          if (!place) {
            if (!cancelled) setWeatherError(`No encontramos coordenadas automáticas para "${rawDest}".`);
            return;
          }
          lat = place.latitude;
          lon = place.longitude;
          locationName = [place.name, place.admin1, place.country].filter(Boolean).join(", ");
        }

        const forecastRes = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=16`
        );
        const forecastJson = await forecastRes.json();
        const daily = forecastJson?.daily;
        if (!daily?.time) {
          if (!cancelled) setWeatherError("No se pudo obtener el pronóstico para este destino.");
          return;
        }

        const parsed: DestinationWeather = {
          locationName,
          days: daily.time.map((dateStr: string, i: number) => ({
            date: dateStr,
            min: Math.round(daily.temperature_2m_min[i]),
            max: Math.round(daily.temperature_2m_max[i]),
            rainProb: Math.round(daily.precipitation_probability_max?.[i] ?? 0),
            code: Number(daily.weather_code?.[i] ?? 0),
          })),
        };
        weatherCache.set(cacheKey, parsed);
        if (!cancelled) setWeatherData(parsed);
      } catch {
        if (!cancelled) setWeatherError("No se pudo consultar el pronóstico en este momento.");
      } finally {
        if (!cancelled) setWeatherLoading(false);
      }
    };

    fetchWeather();
    return () => {
      cancelled = true;
    };
  }, [isOpen, tour, activeTab]);

  const templates = useMemo(
    () => resolveWhatsAppTemplates(generalSettings?.whatsappTemplates),
    [generalSettings]
  );
  const holdConfig = useMemo(
    () => resolveReservationHoldConfig(generalSettings),
    [generalSettings]
  );

  const selectedPreset: ExportPreset = useMemo(
    () => EXPORT_PRESETS.find((p) => p.id === selectedPresetId) || EXPORT_PRESETS[1],
    [selectedPresetId]
  );

  const dataset = useMemo(() => {
    if (!tour) return null;
    return buildTripExportDataset({
      tour,
      reservations,
      passengers,
      boardingPoints,
      pensions,
      roomTypes,
      sellers,
      options: {
        sortMode: selectedPreset.sortMode,
        groupBy: activeTab === "pasajeros" ? "boardingPoint" : selectedPreset.groupBy,
        showInsuredOnly: activeTab === "exportar" ? Boolean(selectedPreset.showInsuredOnly) : false,
        showRetiredOnly: activeTab === "exportar" ? Boolean(selectedPreset.showRetiredOnly) : false,
      },
    });
  }, [
    tour,
    reservations,
    passengers,
    boardingPoints,
    pensions,
    roomTypes,
    sellers,
    selectedPreset,
    activeTab,
  ]);

  const financialSnapshot = useMemo(
    () => (tour ? calculateTripFinancialSnapshot(tour, reservations) : null),
    [tour, reservations]
  );

  const passengerMap = useMemo(() => new Map(passengers.map((p) => [p.id, p])), [passengers]);
  const bpMap = useMemo(() => new Map(boardingPoints.map((b) => [b.id, b])), [boardingPoints]);

  const enrichedReservations = useMemo(() => {
    return reservations.map((res) => {
      const primaryPax = res.passengerIds?.[0] ? passengerMap.get(res.passengerIds[0]) : undefined;
      const { paid, balance } = computeReservationPaidAndBalance(res);
      const holdAlert = evaluateReservationHoldAlert(res, holdConfig);
      const bpId = primaryPax?.boardingPointId || res.boardingPointId;
      const boardingPointName = bpId ? bpMap.get(bpId)?.name || "Sin asignar" : "Sin asignar";
      const seatList = [
        ...(res.assignedSeats || []).map((s) => s.seatId),
        ...(res.assignedCabins || []).map((c) => `Cam. ${c.cabinId}`),
      ].join(", ") || "A asignar";

      return {
        reservation: res,
        primaryPax,
        paid,
        balance,
        holdAlert,
        boardingPointName,
        seatList,
      };
    });
  }, [reservations, passengerMap, bpMap, holdConfig]);

  const overdueCount = useMemo(
    () => enrichedReservations.filter((r) => r.holdAlert.isOverdue).length,
    [enrichedReservations]
  );

  const filteredReservations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedReservations.filter((item) => {
      if (onlyOverdueHolds && !item.holdAlert.isOverdue) return false;
      if (!q) return true;
      const hay = [
        item.reservation.passenger,
        item.primaryPax?.fullName,
        item.primaryPax?.dni,
        item.primaryPax?.phone,
        item.seatList,
        item.boardingPointName,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [enrichedReservations, onlyOverdueHolds, searchQuery]);

  const checkinStats = useMemo(() => {
    if (!dataset) return { boarded: 0, absent: 0, pending: 0, total: 0 };
    let boarded = 0;
    let absent = 0;
    let pending = 0;
    for (const row of dataset.rows) {
      if (row.checkinStatus === "Embarcado") boarded++;
      else if (row.checkinStatus === "Ausente") absent++;
      else pending++;
    }
    return { boarded, absent, pending, total: dataset.rows.length };
  }, [dataset]);

  const buildTemplateUrl = (
    templateKey: WhatsAppTemplateKey,
    params: {
      name: string;
      phone?: string;
      seat: string;
      boarding: string;
      balance: number;
      total: number;
    }
  ) => {
    if (!tour) return "#";
    const currency = tour.currency === "USD" ? "USD" : "ARS";
    const msg = renderWhatsAppTemplate(templates[templateKey], {
      nombre: params.name,
      destino: tour.destination,
      fecha: formatDateAr(tour.date),
      hora: tour.departureTime || "a confirmar",
      asiento: params.seat,
      embarque: params.boarding,
      saldo: formatCurrencyAr(params.balance, currency),
      total: formatCurrencyAr(params.total, currency),
    });
    return buildWhatsAppUrl(params.phone, msg);
  };

  const runQuickExport = async (key: string, fn: () => Promise<void> | void, msg: string) => {
    setBusyExport(key);
    try {
      await fn();
      toast({ title: "Listo", description: msg });
    } catch {
      toast({ title: "Error al exportar", variant: "destructive" });
    } finally {
      setBusyExport(null);
    }
  };

  const handleCopyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 2000);
      toast({ title: "Copiado", description: label });
    } catch {
      toast({ title: "No se pudo copiar", variant: "destructive" });
    }
  };

  if (!tour) return null;

  const basePath = scope === "employee" ? "/employee/dashboard" : "/admin/dashboard";
  const currency = tour.currency === "USD" ? "USD" : "ARS";
  const occupiedCount = reservations.reduce(
    (sum, r) => sum + (Array.isArray(r.passengerIds) && r.passengerIds.length > 0 ? r.passengerIds.length : r.paxCount || 0),
    0
  );

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="w-[100vw] max-w-[100vw] h-[100dvh] max-h-[100dvh] rounded-none lg:rounded-lg lg:w-[95vw] lg:max-w-6xl lg:h-[90vh] p-0 gap-0 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-border bg-background flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pr-12 shrink-0">
          <div className="min-w-0">
            <DialogTitle className="text-base sm:text-lg font-semibold truncate">
              {tour.destination}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground tabular-nums mt-0.5 truncate">
              {formatDateAr(tour.date)}
              {tour.departureTime ? ` · Salida ${tour.departureTime}` : ""}
              {capacity > 0 ? ` · Ocupación ${occupiedCount}/${capacity}` : ` · ${occupiedCount} pax`}
              {tour.coordinator ? ` · Coord. ${tour.coordinator}` : ""}
            </DialogDescription>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {onEditTrip && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs whitespace-nowrap"
                onClick={() => {
                  onOpenChange(false);
                  onEditTrip(tour);
                }}
              >
                <Edit className="h-3.5 w-3.5 mr-1.5" />
                Editar viaje
              </Button>
            )}
            <Button size="sm" variant="outline" className="h-8 text-xs whitespace-nowrap" asChild>
              <Link href={`${basePath}/reservations`} onClick={() => onOpenChange(false)}>
                Ir a Reservas
                <ExternalLink className="h-3 w-3 ml-1.5" />
              </Link>
            </Button>
          </div>
        </div>

        {/* Unified Hub Tabs */}
        <div className="border-b border-border bg-muted/20 px-3 sm:px-6 flex items-center gap-1 overflow-x-auto shrink-0">
          {(
            [
              { id: "reservas", label: `Reservas (${reservations.length})`, icon: ClipboardList },
              { id: "pasajeros", label: `Pasajeros (${dataset?.summary.totalPassengers ?? occupiedCount})`, icon: Users },
              { id: "checkin", label: `Check-in (${checkinStats.boarded}/${checkinStats.total})`, icon: TicketCheck },
              { id: "exportar", label: "Exportar", icon: FileSpreadsheet },
              { id: "clima", label: canViewProfitability ? "Clima y Rentabilidad" : "Clima", icon: CloudSun },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-medium border-b-2 whitespace-nowrap shrink-0 transition-colors tabular-nums",
                  activeTab === tab.id
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Compact KPI Summary Bar */}
        {dataset && (
          <div className="px-4 sm:px-6 py-2.5 border-b border-border bg-muted/10 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs shrink-0 tabular-nums">
            <div>
              <span className="text-muted-foreground">Pasajeros: </span>
              <span className="font-semibold">{dataset.summary.totalPassengers}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Con seguro: </span>
              <span className="font-semibold">{dataset.summary.insuredCount}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Jubilados: </span>
              <span className="font-semibold">{dataset.summary.retiredCount}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Cobrado: </span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {formatCurrencyAr(dataset.summary.totalPaid, currency)}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Saldo pendiente: </span>
              <span className="font-semibold text-rose-600 dark:text-rose-400">
                {formatCurrencyAr(dataset.summary.totalPending, currency)}
              </span>
            </div>
            {overdueCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab("reservas");
                  setOnlyOverdueHolds((v) => !v);
                }}
                className="text-amber-700 dark:text-amber-400 font-semibold flex items-center gap-1 hover:underline"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                {overdueCount} sin seña vencida{overdueCount === 1 ? "" : "s"}
              </button>
            )}
          </div>
        )}

        {/* Tab Workspace Body */}
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6"
          style={{ WebkitOverflowScrolling: "touch" }}
        >
          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : activeTab === "reservas" ? (
            <div className="space-y-4">
              {overdueCount > 0 && (
                <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>
                      <strong>{overdueCount}</strong> reserva{overdueCount === 1 ? "" : "s"} pendiente
                      {overdueCount === 1 ? "" : "s"} supera{overdueCount === 1 ? "" : "n"} el plazo de{" "}
                      <strong className="tabular-nums">{holdConfig.holdHours}h</strong> sin seña completa.
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant={onlyOverdueHolds ? "default" : "outline"}
                    className="h-7 text-xs shrink-0"
                    onClick={() => setOnlyOverdueHolds((v) => !v)}
                  >
                    {onlyOverdueHolds ? "Mostrar todas" : "Ver solo vencidas"}
                  </Button>
                </div>
              )}

              <div className="relative max-w-md">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar titular, DNI, asiento o parada..."
                  className="h-9 pl-8 text-xs"
                />
              </div>

              {filteredReservations.length === 0 ? (
                <div className="border border-dashed border-border rounded-lg p-10 text-center text-xs text-muted-foreground">
                  No hay reservas que coincidan con este filtro.
                </div>
              ) : (
                <div className="border border-border rounded-lg divide-y divide-border overflow-hidden">
                  {filteredReservations.map(
                    ({ reservation: res, primaryPax, paid, balance, holdAlert, boardingPointName, seatList }) => (
                      <div
                        key={res.id}
                        className={cn(
                          "px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3",
                          holdAlert.isOverdue && "bg-amber-50/70 dark:bg-amber-950/25"
                        )}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-sm font-semibold flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="truncate">{primaryPax?.fullName || res.passenger}</span>
                            <span className="text-xs font-normal text-muted-foreground tabular-nums">
                              · {res.paxCount} pax · But. {seatList}
                            </span>
                          </div>
                          <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tabular-nums">
                            <span>Embarque: {boardingPointName}</span>
                            <span>·</span>
                            <span>{res.status}</span>
                            <span>·</span>
                            <span
                              className={cn(
                                "font-medium",
                                res.paymentStatus === "Pagado"
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-amber-600 dark:text-amber-400"
                              )}
                            >
                              {res.paymentStatus}
                            </span>
                            {balance > 0 && (
                              <>
                                <span>·</span>
                                <span className="text-rose-600 dark:text-rose-400 font-medium">
                                  Saldo {formatCurrencyAr(balance, currency)}
                                </span>
                              </>
                            )}
                            {paid > 0 && (
                              <>
                                <span>·</span>
                                <span>Pagado {formatCurrencyAr(paid, currency)}</span>
                              </>
                            )}
                          </div>
                          {holdAlert.label && (
                            <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400 flex items-center gap-1 pt-0.5">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              {holdAlert.label}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5">
                                <MessageSquare className="h-3.5 w-3.5 text-emerald-600" />
                                WhatsApp
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
                              <DropdownMenuLabel className="text-xs">
                                Enviar plantilla prearmada
                              </DropdownMenuLabel>
                              <DropdownMenuSeparator />
                              {WHATSAPP_TEMPLATE_META.map((meta) => (
                                <DropdownMenuItem key={meta.key} asChild>
                                  <a
                                    href={buildTemplateUrl(meta.key, {
                                      name: primaryPax?.fullName || res.passenger,
                                      phone: primaryPax?.phone,
                                      seat: seatList,
                                      boarding: boardingPointName,
                                      balance,
                                      total: Number(res.finalPrice || 0),
                                    })}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="cursor-pointer"
                                  >
                                    <MessageSquare className="h-3.5 w-3.5 mr-2 text-emerald-600" />
                                    {meta.label}
                                  </a>
                                </DropdownMenuItem>
                              ))}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    )
                  )}
                </div>
              )}
            </div>
          ) : activeTab === "pasajeros" ? (
            <div className="space-y-4">
              {!dataset || dataset.rows.length === 0 ? (
                <div className="border border-dashed border-border rounded-lg p-10 text-center text-xs text-muted-foreground">
                  Todavía no hay pasajeros registrados en este viaje.
                </div>
              ) : (
                dataset.groups.map((group) => (
                  <div key={group.groupKey} className="border border-border rounded-lg overflow-hidden">
                    <div className="px-4 py-2 bg-muted/40 border-b border-border flex items-center justify-between text-xs font-semibold tabular-nums">
                      <span className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-primary" />
                        {group.groupLabel}
                      </span>
                      <span className="text-muted-foreground font-normal">
                        {group.passengerCount} pax
                        {group.insuredCount > 0 ? ` · ${group.insuredCount} seg.` : ""}
                        {group.retiredCount > 0 ? ` · ${group.retiredCount} jub.` : ""}
                      </span>
                    </div>
                    <div className="divide-y divide-border">
                      {group.rows.map((row) => (
                        <div
                          key={row.rowKey}
                          className={cn(
                            "px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs",
                            row.medicalNotes !== "—" && "bg-amber-50/60 dark:bg-amber-950/25"
                          )}
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-sm truncate">
                              {row.fullName}
                              <span className="text-xs font-normal text-muted-foreground ml-2 tabular-nums">
                                But. {row.assignedSeat}
                                {row.transportUnit !== "—" ? ` (${row.transportUnit})` : ""}
                              </span>
                            </div>
                            <div className="text-muted-foreground tabular-nums mt-0.5 flex flex-wrap gap-x-2.5">
                              <span>DNI {row.dni}</span>
                              {row.phone !== "—" && <span>Tel. {row.phone}</span>}
                              {row.isRetiredBool && <span className="text-foreground font-medium">Jubilado</span>}
                              {row.insuredBool && <span className="text-emerald-600 dark:text-emerald-400">Con seguro</span>}
                              {row.medicalNotes !== "—" && (
                                <span className="text-amber-700 dark:text-amber-400 font-medium">
                                  Nota: {row.medicalNotes}
                                </span>
                              )}
                            </div>
                          </div>
                          {row.phone !== "—" && (
                            <a
                              href={buildTemplateUrl("departureNotice", {
                                name: row.fullName,
                                phone: row.phone,
                                seat: row.assignedSeat,
                                boarding: row.boardingPoint,
                                balance: row.reservationBalanceNum,
                                total: row.totalPriceNum,
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline shrink-0"
                            >
                              <MessageSquare className="h-3.5 w-3.5" />
                              Aviso salida
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : activeTab === "checkin" ? (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg border border-border bg-muted/20">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs tabular-nums">
                  <div>
                    <span className="text-muted-foreground">Embarcados: </span>
                    <strong className="text-emerald-600 dark:text-emerald-400">
                      {checkinStats.boarded}
                    </strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Pendientes: </span>
                    <strong>{checkinStats.pending}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Ausentes: </span>
                    <strong className="text-rose-600 dark:text-rose-400">{checkinStats.absent}</strong>
                  </div>
                </div>
                <Button size="sm" className="h-8 text-xs whitespace-nowrap" asChild>
                  <Link href={`${basePath}/tickets`} onClick={() => onOpenChange(false)}>
                    <TicketCheck className="h-3.5 w-3.5 mr-1.5" />
                    Abrir Check-in QR completo
                  </Link>
                </Button>
              </div>

              {dataset && dataset.rows.length > 0 ? (
                <div className="border border-border rounded-lg divide-y divide-border overflow-hidden">
                  {dataset.rows.map((row) => (
                    <div
                      key={row.rowKey}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{row.fullName}</div>
                        <div className="text-muted-foreground tabular-nums">
                          But. {row.assignedSeat} · {row.boardingPoint} · DNI {row.dni}
                        </div>
                      </div>
                      <span
                        className={cn(
                          "text-xs font-semibold shrink-0",
                          row.checkinStatus === "Embarcado" && "text-emerald-600 dark:text-emerald-400",
                          row.checkinStatus === "Ausente" && "text-rose-600 dark:text-rose-400",
                          row.checkinStatus === "Pendiente" && "text-muted-foreground"
                        )}
                      >
                        {row.checkinStatus}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="border border-dashed border-border rounded-lg p-10 text-center text-xs text-muted-foreground">
                  No hay pasajeros para check-in en este viaje.
                </div>
              )}
            </div>
          ) : activeTab === "exportar" ? (
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  1. Elegir plantilla de exportación
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {EXPORT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setSelectedPresetId(preset.id)}
                      className={cn(
                        "text-left p-3 rounded-lg border text-xs transition-colors",
                        selectedPresetId === preset.id
                          ? "border-primary bg-primary/10 font-semibold text-foreground"
                          : "border-border bg-background hover:bg-muted/40 text-foreground/90"
                      )}
                    >
                      <div>{preset.name}</div>
                      <div className="text-[11px] font-normal text-muted-foreground mt-0.5 line-clamp-2">
                        {preset.description}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  2. Descargar o copiar ({dataset?.rows.length ?? 0} pasajeros en esta plantilla)
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={!dataset || dataset.rows.length === 0 || busyExport !== null}
                    onClick={() =>
                      dataset &&
                      runQuickExport(
                        "excel",
                        () =>
                          exportDatasetsToExcel([dataset], {
                            columns: selectedPreset.columns,
                            groupBy: selectedPreset.groupBy,
                            includeSummarySheet: true,
                            presetName: selectedPreset.name,
                          }),
                        `Excel (${selectedPreset.name}) descargado.`
                      )
                    }
                  >
                    {busyExport === "excel" ? (
                      <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                    ) : (
                      <FileSpreadsheet className="h-4 w-4 mr-1.5" />
                    )}
                    Excel Profesional (.xlsx)
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!dataset || dataset.rows.length === 0 || busyExport !== null}
                    onClick={() =>
                      dataset &&
                      runQuickExport(
                        "pdf",
                        () =>
                          exportDatasetsToPdf([dataset], {
                            columns: selectedPreset.columns,
                            groupBy: selectedPreset.groupBy,
                            pdfOrientation: "auto",
                            presetName: selectedPreset.name,
                          }),
                        `PDF (${selectedPreset.name}) descargado.`
                      )
                    }
                  >
                    {busyExport === "pdf" ? (
                      <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4 mr-1.5" />
                    )}
                    PDF Ejecutivo
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!dataset || dataset.rows.length === 0}
                    onClick={() =>
                      dataset &&
                      runQuickExport(
                        "csv",
                        () => exportDatasetsToCsv([dataset], selectedPreset.columns),
                        "Archivo CSV descargado."
                      )
                    }
                  >
                    <FileDown className="h-4 w-4 mr-1.5" />
                    CSV
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!dataset || dataset.rows.length === 0}
                    onClick={() =>
                      dataset &&
                      handleCopyText(
                        "tsv",
                        formatRowsAsTsv(dataset.rows, selectedPreset.columns),
                        "Tabla copiada para Excel / Google Sheets."
                      )
                    }
                  >
                    {copiedKey === "tsv" ? (
                      <Check className="h-4 w-4 mr-1.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-4 w-4 mr-1.5" />
                    )}
                    Copiar tabla
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!dataset || dataset.rows.length === 0}
                    onClick={() =>
                      dataset &&
                      handleCopyText(
                        "wa",
                        formatTripForWhatsApp(dataset, selectedPreset.columns),
                        "Resumen formateado para WhatsApp copiado."
                      )
                    }
                  >
                    {copiedKey === "wa" ? (
                      <Check className="h-4 w-4 mr-1.5 text-emerald-600" />
                    ) : (
                      <MessageSquare className="h-4 w-4 mr-1.5" />
                    )}
                    Copiar lista WhatsApp
                  </Button>
                </div>
              </div>

              {devFlags.proTripManifest && (
                <div className="pt-3 border-t border-border space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Planillas Pro Operativas
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        exportDriverManifestPdf({
                          tour,
                          reservations,
                          passengers,
                          boardingPoints,
                          pensions,
                          roomTypes,
                        })
                      }
                    >
                      <Bus className="h-3.5 w-3.5 mr-1.5" />
                      Chofer PDF
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        exportProManifestExcel(
                          { tour, reservations, passengers, boardingPoints, pensions, roomTypes },
                          "chofer"
                        )
                      }
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />
                      Chofer Excel
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        exportCoordinatorManifestPdf({
                          tour,
                          reservations,
                          passengers,
                          boardingPoints,
                          pensions,
                          roomTypes,
                        })
                      }
                    >
                      <ClipboardList className="h-3.5 w-3.5 mr-1.5" />
                      Coordinador PDF
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        exportProManifestExcel(
                          { tour, reservations, passengers, boardingPoints, pensions, roomTypes },
                          "coordinador"
                        )
                      }
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />
                      Coordinador Excel
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Tab 5: Embedded Destination Weather + Profitability */
            <div className="space-y-6">
              {/* Weather Block */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold flex items-center gap-2">
                      <CloudSun className="h-4 w-4 text-primary" />
                      Pronóstico en {weatherData?.locationName || tour.destination}
                    </h4>
                    <p className="text-xs text-muted-foreground">
                      Próximos 7 días en destino para planificar ropa y paradas.
                    </p>
                  </div>
                </div>

                {weatherLoading ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                    {Array.from({ length: 7 }).map((_, i) => (
                      <Skeleton key={i} className="h-24 w-full rounded-lg" />
                    ))}
                  </div>
                ) : weatherError ? (
                  <div className="p-4 rounded-lg border border-dashed border-border text-xs text-muted-foreground">
                    {weatherError}
                  </div>
                ) : weatherData ? (() => {
                  const rawDep = tour.date
                    ? (tour.date as any)?.toDate
                      ? (tour.date as any).toDate()
                      : new Date(tour.date)
                    : null;
                  const depIso =
                    rawDep && !Number.isNaN(rawDep.getTime())
                      ? `${rawDep.getFullYear()}-${String(rawDep.getMonth() + 1).padStart(2, "0")}-${String(rawDep.getDate()).padStart(2, "0")}`
                      : null;
                  const depDay = depIso ? weatherData.days.find((d) => d.date === depIso) : undefined;
                  const stripDays = weatherData.days.slice(0, 7);

                  return (
                    <div className="space-y-3">
                      {depDay && (
                        <div className="p-3 rounded-lg border border-primary/30 bg-primary/5 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <CloudSun className="h-4 w-4 text-primary shrink-0" />
                            <span>
                              <strong className="text-foreground">Día de salida ({depDay.date}):</strong>{" "}
                              {describeWmoCode(depDay.code)}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 tabular-nums font-semibold">
                            <span>
                              {depDay.max}° /{" "}
                              <span className="font-normal text-muted-foreground">{depDay.min}°</span>
                            </span>
                            <span className="text-sky-600 dark:text-sky-400 inline-flex items-center gap-1">
                              <CloudRain className="h-3.5 w-3.5" />
                              {depDay.rainProb}%
                            </span>
                          </div>
                        </div>
                      )}
                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                        {stripDays.map((day) => {
                          const d = new Date(`${day.date}T12:00:00`);
                          const dayLabel = d.toLocaleDateString("es-AR", {
                            weekday: "short",
                            day: "2-digit",
                            month: "2-digit",
                          });
                          const isDeparture = depIso === day.date;
                          return (
                            <div
                              key={day.date}
                              className={cn(
                                "p-3 rounded-lg border space-y-1 text-center",
                                isDeparture
                                  ? "border-primary bg-primary/10"
                                  : "border-border bg-muted/15"
                              )}
                            >
                              <div className="text-xs font-semibold capitalize">{dayLabel}</div>
                              <div className="text-base font-bold tabular-nums">
                                {day.max}°{" "}
                                <span className="text-xs font-normal text-muted-foreground">
                                  / {day.min}°
                                </span>
                              </div>
                              <div className="text-[11px] text-muted-foreground truncate">
                                {describeWmoCode(day.code)}
                              </div>
                              <div className="text-[11px] text-sky-600 dark:text-sky-400 tabular-nums flex items-center justify-center gap-1">
                                <CloudRain className="h-3 w-3" />
                                {day.rainProb}%
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })() : null}
              </div>

              {/* Profitability Block */}
              {canViewProfitability && financialSnapshot && (
                <div className="space-y-3 pt-4 border-t border-border">
                  <h4 className="text-sm font-semibold flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-primary" />
                    Rentabilidad del viaje ({financialSnapshot.currency})
                  </h4>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-lg border border-border bg-background">
                      <div className="text-[11px] text-muted-foreground">Venta total esperada</div>
                      <div className="text-base font-semibold tabular-nums mt-1">
                        {formatCurrencyAr(financialSnapshot.expectedRevenue, financialSnapshot.currency)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-lg border border-border bg-background">
                      <div className="text-[11px] text-muted-foreground">Cobrado hasta hoy</div>
                      <div className="text-base font-semibold tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
                        {formatCurrencyAr(financialSnapshot.collectedRevenue, financialSnapshot.currency)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-lg border border-border bg-background">
                      <div className="text-[11px] text-muted-foreground">Costos cargados</div>
                      <div className="text-base font-semibold tabular-nums mt-1">
                        {formatCurrencyAr(financialSnapshot.totalCosts, financialSnapshot.currency)}
                      </div>
                      <div className="text-[10px] text-muted-foreground tabular-nums mt-0.5">
                        Transp. {formatCurrencyAr(financialSnapshot.transportCosts, financialSnapshot.currency)} · Hotel{" "}
                        {formatCurrencyAr(financialSnapshot.hotelCost, financialSnapshot.currency)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-lg border border-border bg-background">
                      <div className="text-[11px] text-muted-foreground">Ganancia neta estimada</div>
                      <div
                        className={cn(
                          "text-base font-semibold tabular-nums mt-1",
                          financialSnapshot.estimatedNetProfit >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        )}
                      >
                        {formatCurrencyAr(financialSnapshot.estimatedNetProfit, financialSnapshot.currency)}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

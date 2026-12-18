"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import dynamic from "next/dynamic";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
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
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import {
  getAllFromCollection_client,
  getDocumentById,
  saveDocument,
  deleteDocument,
} from "@/lib/firestore-services";
import type {
  BoardingPoint,
  GeoSettings,
  LocationVote,
  ZoneExpansionMeta,
  ZoneExpansionSettings,
  ZoneExpansionStatus,
} from "@/lib/types";
import {
  aggregateZoneVotes,
  buildZoneOpeningWhatsAppUrl,
  buildZoneSummaryWhatsAppText,
  DEFAULT_ZONE_EXPANSION_SETTINGS,
  filterRawVotesByTimeframe,
  parseVoteDate,
  ZONE_STATUS_META,
  type ZoneCityCluster,
  type ZoneTimeframe,
} from "@/lib/zone-votes-utils";
import { ExportMenuButton } from "@/components/admin/export-menu-button";
import {
  downloadPrettyCsv,
  downloadPrettyExcel,
  type ExportSheetConfig,
} from "@/lib/pretty-export";
import argentinaGeoData from "@/lib/argentina-geo.json";
import { cn } from "@/lib/utils";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  MapPin,
  Search,
  RefreshCw,
  Plus,
  Share2,
  Copy,
  Check,
  Target,
  TrendingUp,
  Users,
  Phone,
  MessageCircle,
  Map as MapIcon,
  BarChart3,
  List,
  Layers,
  Trash2,
  CheckCircle2,
  Navigation,
  ExternalLink,
  Settings2,
  Loader2,
  SlidersHorizontal,
  ChevronRight,
} from "lucide-react";

const VotesDemandMap = dynamic(
  () => import("@/components/admin/votes-demand-map").then((m) => m.VotesDemandMap),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-[460px] rounded-2xl border border-border bg-muted/30 flex items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin mr-2" />
        Cargando mapa de demanda...
      </div>
    ),
  }
);

type WorkspaceTab = "ranking" | "map" | "trends" | "records";
type RankingGrouping = "cities" | "provinces";
type RankingSort = "votes" | "passengers" | "progress" | "recent" | "distance";

const STATUS_OPTIONS: ZoneExpansionStatus[] = [
  "new",
  "evaluating",
  "planned",
  "enabled",
  "dismissed",
];

const SOURCE_LABELS: Record<string, string> = {
  booking_geo: "Reserva fuera de zona",
  public_page: "Página pública",
  admin_manual: "Carga manual",
};

const FREQUENCY_LABELS: Record<string, string> = {
  escapada: "Escapadas",
  vacaciones: "Vacaciones",
  frecuente: "Viajero frecuente",
};

function formatShortDate(date: Date | null): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function VotesWorkspace() {
  const { toast } = useToast();

  // Data state
  const [votes, setVotes] = useState<(LocationVote & { id: string })[]>([]);
  const [boardingPoints, setBoardingPoints] = useState<BoardingPoint[]>([]);
  const [geoSettings, setGeoSettings] = useState<GeoSettings | null>(null);
  const [expansionSettings, setExpansionSettings] = useState<ZoneExpansionSettings>(
    DEFAULT_ZONE_EXPANSION_SETTINGS
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Navigation & filter state
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("ranking");
  const [grouping, setGrouping] = useState<RankingGrouping>("cities");
  const [timeframe, setTimeframe] = useState<ZoneTimeframe>("all");
  const [statusFilter, setStatusFilter] = useState<ZoneExpansionStatus | "all">("all");
  const [provinceFilter, setProvinceFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<RankingSort>("votes");
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedKey, setCopiedKey] = useState<"link" | "summary" | null>(null);

  // Selected records for bulk delete
  const [selectedVoteIds, setSelectedVoteIds] = useState<Set<string>>(new Set());
  const [deletingIds, setDeletingIds] = useState(false);

  // City Detail Modal
  const [detailCityKey, setDetailCityKey] = useState<string | null>(null);
  const [detailNotes, setDetailNotes] = useState("");
  const [detailTarget, setDetailTarget] = useState<number>(10);
  const [detailStatus, setDetailStatus] = useState<ZoneExpansionStatus>("new");
  const [savingDetail, setSavingDetail] = useState(false);

  // Convert to Boarding Point Dialog
  const [convertCluster, setConvertCluster] = useState<ZoneCityCluster | null>(null);
  const [bpName, setBpName] = useState("");
  const [bpAddress, setBpAddress] = useState("");
  const [bpReference, setBpReference] = useState("");
  const [creatingBp, setCreatingBp] = useState(false);

  // Manual Vote Dialog
  const [manualOpen, setManualOpen] = useState(false);
  const [manualProvince, setManualProvince] = useState("");
  const [manualCity, setManualCity] = useState("");
  const [manualCustomCity, setManualCustomCity] = useState("");
  const [manualNeighborhood, setManualNeighborhood] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualWhatsapp, setManualWhatsapp] = useState("");
  const [manualPassengers, setManualPassengers] = useState<number>(1);
  const [manualDestination, setManualDestination] = useState("");
  const [manualComment, setManualComment] = useState("");
  const [savingManual, setSavingManual] = useState(false);

  // Global Goal Settings Dialog
  const [goalDialogOpen, setGoalDialogOpen] = useState(false);
  const [globalTargetInput, setGlobalTargetInput] = useState<number>(10);
  const [savingGoal, setSavingGoal] = useState(false);

  const loadAllData = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const [votesRes, bpRes, geoRes, expRes] = await Promise.allSettled([
        getAllFromCollection_client<LocationVote & { id: string }>("location_votes", {
          forceRefresh,
        }),
        getAllFromCollection_client<BoardingPoint>("boarding_points", {
          forceRefresh,
        }),
        getDocumentById<GeoSettings>("settings", "geo", { forceRefresh }),
        getDocumentById<ZoneExpansionSettings>("settings", "zone_expansion", {
          forceRefresh,
        }),
      ]);

      if (votesRes.status === "fulfilled") {
        setVotes(votesRes.value);
      }
      if (bpRes.status === "fulfilled") {
        setBoardingPoints(bpRes.value);
      }
      if (geoRes.status === "fulfilled" && geoRes.value) {
        setGeoSettings(geoRes.value);
      }
      if (expRes.status === "fulfilled" && expRes.value) {
        const merged: ZoneExpansionSettings = {
          defaultTargetVotes: Math.max(1, expRes.value.defaultTargetVotes || 10),
          zones: expRes.value.zones || {},
        };
        setExpansionSettings(merged);
        setGlobalTargetInput(merged.defaultTargetVotes);
      }
    } catch (error) {
      console.error("Error loading zone votes workspace:", error);
      toast({
        title: "Error al cargar votos por zona",
        description: "Intentá actualizar nuevamente.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAllData(false);
  }, [loadAllData]);

  // Filtered votes by timeframe
  const timeframeVotes = useMemo(
    () => filterRawVotesByTimeframe(votes, timeframe),
    [votes, timeframe]
  );

  // Analytics computed over timeframe
  const analytics = useMemo(
    () =>
      aggregateZoneVotes(timeframeVotes, {
        expansionSettings,
        boardingPoints,
        geoSettings,
      }),
    [timeframeVotes, expansionSettings, boardingPoints, geoSettings]
  );

  // Available provinces for filter dropdown
  const availableProvinces = useMemo(
    () => analytics.provinces.map((p) => p.province),
    [analytics.provinces]
  );

  // Filtered + sorted cities for Ranking & Map
  const filteredCities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = analytics.cities.filter((c) => {
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (provinceFilter !== "all" && c.province !== provinceFilter) return false;
      if (q) {
        const haystack = [
          c.city,
          c.province,
          c.notes,
          c.matchedBoardingPointName || "",
          ...c.topDestinations.map((d) => d.name),
          ...c.suggestedNeighborhoods.map((n) => n.name),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case "passengers":
          return b.estimatedPassengers - a.estimatedPassengers || b.votesCount - a.votesCount;
        case "progress":
          return b.goalProgressPct - a.goalProgressPct || b.votesCount - a.votesCount;
        case "recent":
          return (b.lastVoteAt?.getTime() || 0) - (a.lastVoteAt?.getTime() || 0);
        case "distance":
          return (a.distanceFromHubKm ?? 99999) - (b.distanceFromHubKm ?? 99999);
        case "votes":
        default:
          return b.votesCount - a.votesCount || b.estimatedPassengers - a.estimatedPassengers;
      }
    });
  }, [analytics.cities, statusFilter, provinceFilter, searchQuery, sortBy]);

  // Filtered raw records for Registros tab
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return timeframeVotes
      .filter((v) => {
        if (provinceFilter !== "all" && v.province !== provinceFilter) return false;
        if (q) {
          const hay = [
            v.city,
            v.province,
            v.neighborhood,
            v.voterName,
            v.voterWhatsapp,
            v.desiredDestination,
            v.comment,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const da = parseVoteDate(a.createdAt)?.getTime() ?? 0;
        const db = parseVoteDate(b.createdAt)?.getTime() ?? 0;
        return db - da;
      });
  }, [timeframeVotes, provinceFilter, searchQuery]);

  // Active detail cluster synced live with analytics
  const activeDetailCluster = useMemo(
    () => (detailCityKey ? analytics.cities.find((c) => c.key === detailCityKey) ?? null : null),
    [detailCityKey, analytics.cities]
  );

  const openCityDetail = (cluster: ZoneCityCluster) => {
    setDetailCityKey(cluster.key);
    setDetailStatus(cluster.status);
    setDetailTarget(cluster.targetVotes);
    setDetailNotes(cluster.notes || "");
  };

  // Persist expansion settings helper
  const persistExpansionSettings = async (next: ZoneExpansionSettings) => {
    setExpansionSettings(next);
    await saveDocument("settings", next, "zone_expansion");
  };

  const handleInlineStatusChange = async (
    cluster: ZoneCityCluster,
    nextStatus: ZoneExpansionStatus
  ) => {
    const prev = expansionSettings;
    const existingMeta: ZoneExpansionMeta = prev.zones[cluster.key] || {
      status: cluster.status,
    };
    const nextSettings: ZoneExpansionSettings = {
      ...prev,
      zones: {
        ...prev.zones,
        [cluster.key]: {
          ...existingMeta,
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        },
      },
    };
    try {
      await persistExpansionSettings(nextSettings);
      toast({
        title: "Estado actualizado",
        description: `${cluster.city} pasó a "${ZONE_STATUS_META[nextStatus].label}".`,
      });
    } catch {
      setExpansionSettings(prev);
      toast({
        title: "No se pudo guardar el estado",
        variant: "destructive",
      });
    }
  };

  const handleSaveCityDetail = async () => {
    if (!activeDetailCluster) return;
    setSavingDetail(true);
    try {
      const existing = expansionSettings.zones[activeDetailCluster.key];
      const nextZoneMeta: ZoneExpansionMeta = {
        status: detailStatus,
        targetVotes: Math.max(1, detailTarget || expansionSettings.defaultTargetVotes),
        notes: detailNotes.trim(),
        updatedAt: new Date().toISOString(),
      };
      if (existing?.boardingPointId) {
        nextZoneMeta.boardingPointId = existing.boardingPointId;
      }

      const nextSettings: ZoneExpansionSettings = {
        ...expansionSettings,
        zones: {
          ...expansionSettings.zones,
          [activeDetailCluster.key]: nextZoneMeta,
        },
      };
      await persistExpansionSettings(nextSettings);
      toast({
        title: "Cambios guardados",
        description: `Se actualizó el plan de expansión para ${activeDetailCluster.city}.`,
      });
      setDetailCityKey(null);
    } catch {
      toast({
        title: "Error al guardar",
        variant: "destructive",
      });
    } finally {
      setSavingDetail(false);
    }
  };

  const openConvertDialog = (cluster: ZoneCityCluster) => {
    setConvertCluster(cluster);
    const suggestedRef = cluster.suggestedNeighborhoods[0]?.name || "";
    setBpName(suggestedRef ? `${cluster.city} — ${suggestedRef}` : cluster.city);
    setBpAddress(suggestedRef);
    setBpReference(
      cluster.suggestedNeighborhoods.length > 0
        ? `Sugerido por votantes: ${cluster.suggestedNeighborhoods.map((n) => n.name).join(", ")}`
        : ""
    );
  };

  const handleCreateBoardingPoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertCluster || !bpName.trim()) return;
    setCreatingBp(true);
    try {
      const bpPayload: Omit<BoardingPoint, "id"> = {
        name: bpName.trim(),
        city: convertCluster.city,
        active: true,
      };
      if (bpAddress.trim()) bpPayload.address = bpAddress.trim();
      if (bpReference.trim()) bpPayload.reference = bpReference.trim();

      const newBpId = await saveDocument("boarding_points", bpPayload);
      const newBp: BoardingPoint = { id: newBpId, ...bpPayload };
      setBoardingPoints((prev) => [...prev, newBp]);

      const nextSettings: ZoneExpansionSettings = {
        ...expansionSettings,
        zones: {
          ...expansionSettings.zones,
          [convertCluster.key]: {
            ...(expansionSettings.zones[convertCluster.key] || {}),
            status: "enabled",
            boardingPointId: newBpId,
            updatedAt: new Date().toISOString(),
          },
        },
      };
      await persistExpansionSettings(nextSettings);

      toast({
        title: "¡Punto de embarque creado!",
        description: `"${bpName.trim()}" ya está disponible en Puntos de Embarque y ${convertCluster.city} quedó marcada como habilitada.`,
      });
      setConvertCluster(null);
    } catch (error) {
      console.error("Error converting zone to boarding point:", error);
      toast({
        title: "No se pudo crear el punto de embarque",
        variant: "destructive",
      });
    } finally {
      setCreatingBp(false);
    }
  };

  const manualLocalities = useMemo(() => {
    if (!manualProvince) return [];
    const map = argentinaGeoData.localidades as Record<string, string[]>;
    return map[manualProvince] || [];
  }, [manualProvince]);

  const handleSaveManualVote = async (e: React.FormEvent) => {
    e.preventDefault();
    const cityVal =
      manualCity === "__other__" ? manualCustomCity.trim() : manualCity.trim();
    if (!manualProvince || !cityVal) {
      toast({
        title: "Completá provincia y localidad",
        variant: "destructive",
      });
      return;
    }

    setSavingManual(true);
    try {
      const payload: Omit<LocationVote, "id"> = {
        province: manualProvince,
        city: cityVal,
        source: "admin_manual",
        estimatedPassengers: Math.max(1, Math.min(50, manualPassengers || 1)),
        createdAt: new Date(),
      };
      if (manualNeighborhood.trim()) payload.neighborhood = manualNeighborhood.trim();
      if (manualName.trim()) payload.voterName = manualName.trim();
      if (manualWhatsapp.trim()) payload.voterWhatsapp = manualWhatsapp.trim();
      if (manualDestination.trim()) payload.desiredDestination = manualDestination.trim();
      if (manualComment.trim()) payload.comment = manualComment.trim();

      const newId = await saveDocument("location_votes", payload);
      setVotes((prev) => [{ id: newId, ...payload }, ...prev]);

      toast({
        title: "Voto registrado",
        description: `Se sumó un registro manual para ${cityVal}, ${manualProvince}.`,
      });
      setManualOpen(false);
      setManualProvince("");
      setManualCity("");
      setManualCustomCity("");
      setManualNeighborhood("");
      setManualName("");
      setManualWhatsapp("");
      setManualPassengers(1);
      setManualDestination("");
      setManualComment("");
    } catch {
      toast({
        title: "No se pudo registrar el voto",
        variant: "destructive",
      });
    } finally {
      setSavingManual(false);
    }
  };

  const handleSaveGlobalGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGoal(true);
    try {
      const cleanGoal = Math.max(1, Math.min(500, globalTargetInput || 10));
      await persistExpansionSettings({
        ...expansionSettings,
        defaultTargetVotes: cleanGoal,
      });
      toast({
        title: "Meta global actualizada",
        description: `El objetivo por defecto ahora es de ${cleanGoal} votos por localidad.`,
      });
      setGoalDialogOpen(false);
    } catch {
      toast({
        title: "No se pudo guardar la meta",
        variant: "destructive",
      });
    } finally {
      setSavingGoal(false);
    }
  };

  const handleDeleteVotes = async (ids: string[]) => {
    if (ids.length === 0) return;
    setDeletingIds(true);
    try {
      await Promise.all(ids.map((id) => deleteDocument("location_votes", id)));
      const idSet = new Set(ids);
      setVotes((prev) => prev.filter((v) => !idSet.has(v.id)));
      setSelectedVoteIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
      toast({
        title: ids.length === 1 ? "Voto eliminado" : `${ids.length} votos eliminados`,
      });
    } catch {
      toast({
        title: "Error al eliminar votos",
        variant: "destructive",
      });
    } finally {
      setDeletingIds(false);
    }
  };

  const handleCopyVoteLink = async () => {
    const url = `${window.location.origin}/vote-zone`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey("link");
      toast({
        title: "Link de votación copiado",
        description: "Podés enviarlo por WhatsApp, Instagram o comunidad para juntar más votos.",
      });
      setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      toast({ title: "No se pudo copiar el link", variant: "destructive" });
    }
  };

  const handleCopySummary = async () => {
    const url = `${window.location.origin}/vote-zone`;
    const summary = buildZoneSummaryWhatsAppText(analytics, url);
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedKey("summary");
      toast({
        title: "Resumen copiado para WhatsApp",
        description: "Listo para pegar en un grupo interno o compartir con tu equipo.",
      });
      setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      toast({ title: "No se pudo copiar el resumen", variant: "destructive" });
    }
  };

  // Export sheets (Styled Excel + Clean CSV)
  const buildExportSheets = (): {
    rankingSheet: ExportSheetConfig<Record<string, unknown>>;
    recordsSheet: ExportSheetConfig<Record<string, unknown>>;
  } => {
    const rankingRows = filteredCities.map((c, idx) => ({
      rank: idx + 1,
      city: c.city,
      province: c.province,
      votes: c.votesCount,
      passengers: c.estimatedPassengers,
      goal: c.targetVotes,
      progress: `${c.goalProgressPct}%`,
      status: ZONE_STATUS_META[c.status].label,
      contacts: c.contactableVoters,
      distanceKm: c.distanceFromHubKm !== null ? `${c.distanceFromHubKm} km` : "—",
      boardingPoint: c.matchedBoardingPointName || "Sin punto aún",
      topDest: c.topDestinations[0]?.name || "—",
      lastVote: formatShortDate(c.lastVoteAt),
    }));

    const rankingSheet: ExportSheetConfig<Record<string, unknown>> = {
      name: "Ranking Zonas",
      title: "Demanda y Expansión por Zona",
      subtitle: `${filteredCities.length} localidades · ${analytics.totalVotes} votos totales`,
      kpis: [
        { label: "Total votos", value: String(analytics.totalVotes), tone: "info" },
        {
          label: "Pasajeros estimados",
          value: String(analytics.totalEstimatedPassengers),
          tone: "neutral",
        },
        {
          label: "Metas alcanzadas",
          value: String(analytics.zonesMeetingGoal),
          tone: "success",
        },
        {
          label: "Contactables",
          value: String(analytics.contactableVoters),
          tone: "warning",
        },
      ],
      columns: [
        { key: "rank", header: "#", align: "center", minWidth: 6 },
        { key: "city", header: "Localidad", minWidth: 22 },
        { key: "province", header: "Provincia", minWidth: 18 },
        { key: "votes", header: "Votos", align: "right", minWidth: 10 },
        { key: "passengers", header: "Pax est.", align: "right", minWidth: 11 },
        { key: "goal", header: "Meta", align: "right", minWidth: 9 },
        { key: "progress", header: "Avance", align: "right", minWidth: 11 },
        { key: "status", header: "Estado", minWidth: 18 },
        { key: "contacts", header: "Contactos", align: "right", minWidth: 11 },
        { key: "distanceKm", header: "Distancia", align: "right", minWidth: 12 },
        { key: "boardingPoint", header: "Punto de Embarque", minWidth: 22 },
        { key: "topDest", header: "Destino más pedido", minWidth: 20 },
        { key: "lastVote", header: "Último voto", minWidth: 14 },
      ],
      rows: rankingRows,
    };

    const recordsRows = filteredRecords.map((v) => ({
      date: formatShortDate(parseVoteDate(v.createdAt)),
      province: v.province,
      city: v.city,
      neighborhood: v.neighborhood || "",
      voterName: v.voterName || "",
      voterWhatsapp: v.voterWhatsapp || "",
      passengers: v.estimatedPassengers || 1,
      destination: v.desiredDestination || "",
      frequency: v.preferredFrequency ? FREQUENCY_LABELS[v.preferredFrequency] : "",
      source: v.source ? SOURCE_LABELS[v.source] || v.source : "Reserva fuera de zona",
      comment: v.comment || "",
    }));

    const recordsSheet: ExportSheetConfig<Record<string, unknown>> = {
      name: "Registros",
      title: "Detalle de Votos Individuales",
      subtitle: `${recordsRows.length} registros`,
      columns: [
        { key: "date", header: "Fecha", minWidth: 14 },
        { key: "province", header: "Provincia", minWidth: 18 },
        { key: "city", header: "Localidad", minWidth: 20 },
        { key: "neighborhood", header: "Barrio / Esquina", minWidth: 20 },
        { key: "voterName", header: "Nombre", minWidth: 18 },
        { key: "voterWhatsapp", header: "WhatsApp", minWidth: 16 },
        { key: "passengers", header: "Pax est.", align: "right", minWidth: 10 },
        { key: "destination", header: "Destino deseado", minWidth: 20 },
        { key: "frequency", header: "Frecuencia", minWidth: 16 },
        { key: "source", header: "Origen", minWidth: 18 },
        { key: "comment", header: "Comentario", minWidth: 26, wrap: true },
      ],
      rows: recordsRows,
    };

    return { rankingSheet, recordsSheet };
  };

  const handleExportExcel = () => {
    const { rankingSheet, recordsSheet } = buildExportSheets();
    downloadPrettyExcel("votos-por-zona", [rankingSheet, recordsSheet]);
  };

  const handleExportCsv = () => {
    const { rankingSheet, recordsSheet } = buildExportSheets();
    if (activeTab === "records") {
      downloadPrettyCsv("votos-por-zona-registros", recordsSheet);
    } else {
      downloadPrettyCsv("votos-por-zona-ranking", rankingSheet);
    }
  };

  // Charts data
  const topCitiesChartData = useMemo(
    () =>
      analytics.cities.slice(0, 10).map((c) => ({
        name: c.city.length > 16 ? `${c.city.slice(0, 15)}…` : c.city,
        fullName: `${c.city}, ${c.province}`,
        votos: c.votesCount,
        pasajeros: c.estimatedPassengers,
      })),
    [analytics.cities]
  );

  const allSelectedRecords =
    filteredRecords.length > 0 &&
    filteredRecords.every((r) => selectedVoteIds.has(r.id));

  const toggleSelectAllRecords = () => {
    if (allSelectedRecords) {
      setSelectedVoteIds(new Set());
    } else {
      setSelectedVoteIds(new Set(filteredRecords.map((r) => r.id)));
    }
  };

  const toggleSelectRecord = (id: string) => {
    setSelectedVoteIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-headline font-bold tracking-tight text-foreground">
            Votos por Zona
          </h1>
          <p className="text-sm text-muted-foreground">
            Analizá la demanda fuera de cobertura, planificá aperturas y convertí localidades ganadoras en puntos de embarque reales.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 rounded-xl"
            onClick={handleCopyVoteLink}
          >
            {copiedKey === "link" ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Share2 className="w-3.5 h-3.5" />
            )}
            Link de votación
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 rounded-xl"
            onClick={handleCopySummary}
            disabled={analytics.totalVotes === 0}
          >
            {copiedKey === "summary" ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            Resumen WA
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 rounded-xl"
            onClick={() => {
              setGlobalTargetInput(expansionSettings.defaultTargetVotes);
              setGoalDialogOpen(true);
            }}
          >
            <Settings2 className="w-3.5 h-3.5" />
            Meta ({expansionSettings.defaultTargetVotes})
          </Button>

          <ExportMenuButton
            onExportExcel={handleExportExcel}
            onExportCsv={handleExportCsv}
            disabled={analytics.totalVotes === 0}
            className="rounded-xl"
          />

          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9 rounded-xl"
            onClick={() => loadAllData(true)}
            disabled={refreshing}
            title="Actualizar datos"
          >
            <RefreshCw className={cn("w-4 h-4", refreshing && "animate-spin")} />
          </Button>

          <Button
            type="button"
            size="sm"
            className="gap-1.5 rounded-xl font-semibold"
            onClick={() => setManualOpen(true)}
          >
            <Plus className="w-4 h-4" />
            Registrar voto
          </Button>
        </div>
      </div>

      {/* KPI Strip — single elevation, tabular-nums, clean unboxed metadata */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="rounded-2xl border-border/80 shadow-sm">
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Votos registrados</span>
              <TrendingUp className="w-4 h-4 text-primary" />
            </div>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
                {analytics.totalVotes}
              </span>
              {analytics.growthPct30d !== null && (
                <span
                  className={cn(
                    "text-xs font-semibold tabular-nums",
                    analytics.growthPct30d >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  )}
                >
                  {analytics.growthPct30d >= 0 ? "+" : ""}
                  {analytics.growthPct30d}% últ. 30d
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
              {analytics.totalEstimatedPassengers} pasajeros estimados · {analytics.votesLast30d} en los últimos 30 días
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border/80 shadow-sm">
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Alcance geográfico</span>
              <MapPin className="w-4 h-4 text-primary" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
                {analytics.uniqueCities}
              </span>
              <span className="text-sm text-muted-foreground">
                {analytics.uniqueCities === 1 ? "localidad" : "localidades"}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
              En {analytics.uniqueProvinces}{" "}
              {analytics.uniqueProvinces === 1 ? "provincia" : "provincias"} ·{" "}
              {analytics.enabledZonesCount} ya habilitadas
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border/80 shadow-sm">
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Metas alcanzadas</span>
              <Target className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
                {analytics.zonesMeetingGoal}
              </span>
              <span className="text-sm text-muted-foreground">
                listas para evaluar
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
              Objetivo base: {expansionSettings.defaultTargetVotes} votos por ciudad
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border/80 shadow-sm">
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Votantes contactables</span>
              <Phone className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
                {analytics.contactableVoters}
              </span>
              <span className="text-sm text-muted-foreground">
                con WhatsApp o email
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Avisales en 1 clic cuando abras su zona
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Navigation Tabs & Unified Filter Toolbar */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-border/80 pb-3">
          {/* Primary Tab Selector */}
          <div className="inline-flex items-center rounded-xl bg-muted/60 p-1 gap-1 self-start overflow-x-auto max-w-full">
            {(
              [
                { id: "ranking", label: "Ranking y Expansión", icon: Layers },
                { id: "map", label: "Mapa de Demanda", icon: MapIcon },
                { id: "trends", label: "Tendencias", icon: BarChart3 },
                { id: "records", label: `Registros (${filteredRecords.length})`, icon: List },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap",
                    active
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Timeframe Selector */}
          <div className="inline-flex items-center rounded-xl border border-border/80 bg-background p-0.5 self-start md:self-auto">
            {(
              [
                { id: "all", label: "Histórico" },
                { id: "90d", label: "90d" },
                { id: "30d", label: "30d" },
                { id: "7d", label: "7d" },
              ] as const
            ).map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => setTimeframe(tf.id)}
                className={cn(
                  "px-2.5 py-1 rounded-lg text-xs font-medium transition-colors",
                  timeframe === tf.id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </div>

        {/* Search & Secondary Filters (Ranking, Map, Records) */}
        {activeTab !== "trends" && (
          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1 min-w-[210px]">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por localidad, provincia, barrio, destino o contacto..."
                className="pl-9 rounded-xl h-9 text-sm bg-background"
              />
            </div>

            <Select value={provinceFilter} onValueChange={setProvinceFilter}>
              <SelectTrigger className="w-full sm:w-44 rounded-xl h-9 text-sm bg-background">
                <SelectValue placeholder="Provincia" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las provincias</SelectItem>
                {availableProvinces.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {activeTab !== "records" && (
              <Select
                value={statusFilter}
                onValueChange={(val) =>
                  setStatusFilter(val as ZoneExpansionStatus | "all")
                }
              >
                <SelectTrigger className="w-full sm:w-44 rounded-xl h-9 text-sm bg-background">
                  <SelectValue placeholder="Estado" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los estados</SelectItem>
                  {STATUS_OPTIONS.map((st) => (
                    <SelectItem key={st} value={st}>
                      {ZONE_STATUS_META[st].label} ({analytics.statusCounts[st]})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {activeTab === "ranking" && (
              <>
                <Select
                  value={sortBy}
                  onValueChange={(val) => setSortBy(val as RankingSort)}
                >
                  <SelectTrigger className="w-full sm:w-44 rounded-xl h-9 text-sm bg-background">
                    <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="votes">Más votadas</SelectItem>
                    <SelectItem value="passengers">Más pasajeros est.</SelectItem>
                    <SelectItem value="progress">Mayor % de meta</SelectItem>
                    <SelectItem value="recent">Actividad reciente</SelectItem>
                    <SelectItem value="distance">Más cercanas a base</SelectItem>
                  </SelectContent>
                </Select>

                <div className="inline-flex items-center rounded-xl border border-border/80 bg-background p-0.5 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setGrouping("cities")}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-xs font-medium transition-colors",
                      grouping === "cities"
                        ? "bg-muted text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    Por localidad
                  </button>
                  <button
                    type="button"
                    onClick={() => setGrouping("provinces")}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-xs font-medium transition-colors",
                      grouping === "provinces"
                        ? "bg-muted text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    Por provincia
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Main Workspace Content */}
      {loading ? (
        <Card className="rounded-2xl border-border/80">
          <CardContent className="py-16 flex items-center justify-center text-sm text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin mr-2.5 text-primary" />
            Cargando votos y demanda por zona...
          </CardContent>
        </Card>
      ) : analytics.totalVotes === 0 ? (
        <Card className="rounded-2xl border-border/80">
          <CardContent className="py-16 px-6 text-center max-w-lg mx-auto space-y-4">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
              <MapPin className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-headline font-semibold text-foreground">
                Todavía no hay votos en este período
              </h2>
              <p className="text-sm text-muted-foreground">
                Compartí el link público de votación en redes o WhatsApp para descubrir desde qué localidades quieren viajar tus próximos clientes.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <Button type="button" className="rounded-xl gap-1.5" onClick={handleCopyVoteLink}>
                <Share2 className="w-4 h-4" />
                Copiar link de votación
              </Button>
              <Button
                type="button"
                variant="outline"
                className="rounded-xl gap-1.5"
                onClick={() => setManualOpen(true)}
              >
                <Plus className="w-4 h-4" />
                Cargar voto manualmente
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : activeTab === "ranking" ? (
        grouping === "cities" ? (
          <Card className="rounded-2xl border-border/80 shadow-sm overflow-hidden">
            {filteredCities.length === 0 ? (
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                No se encontraron localidades con los filtros actuales.
              </CardContent>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/80 bg-muted/30 text-xs font-semibold text-muted-foreground">
                      <th className="text-left py-3 px-4">Localidad</th>
                      <th className="text-right py-3 px-3">Votos / Pax</th>
                      <th className="text-left py-3 px-3 min-w-[155px]">Meta</th>
                      <th className="text-left py-3 px-3">Estado</th>
                      <th className="text-left py-3 px-3 hidden lg:table-cell">
                        Cobertura / Señales
                      </th>
                      <th className="text-right py-3 px-4">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredCities.map((cluster, index) => {
                      const statusMeta = ZONE_STATUS_META[cluster.status];
                      return (
                        <tr
                          key={cluster.key}
                          className="hover:bg-muted/25 transition-colors align-middle"
                        >
                          <td className="py-3.5 px-4">
                            <div className="flex items-start gap-2.5">
                              <span className="text-xs font-semibold text-muted-foreground tabular-nums w-5 pt-0.5 shrink-0">
                                {index + 1}.
                              </span>
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => openCityDetail(cluster)}
                                  className="font-semibold text-foreground hover:text-primary transition-colors text-left"
                                >
                                  {cluster.city}
                                </button>
                                <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5">
                                  <span>{cluster.province}</span>
                                  {cluster.distanceFromHubKm !== null && (
                                    <>
                                      <span>·</span>
                                      <span className="tabular-nums">
                                        {cluster.distanceFromHubKm} km
                                      </span>
                                    </>
                                  )}
                                  {cluster.contactableVoters > 0 && (
                                    <>
                                      <span>·</span>
                                      <span className="text-blue-600 dark:text-blue-400 font-medium tabular-nums">
                                        {cluster.contactableVoters} con contacto
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-3 text-right whitespace-nowrap">
                            <div className="font-bold text-base tabular-nums text-foreground">
                              {cluster.votesCount}
                            </div>
                            <div className="text-xs text-muted-foreground tabular-nums">
                              {cluster.estimatedPassengers} pax est.
                            </div>
                          </td>

                          <td className="py-3.5 px-3">
                            <div className="space-y-1.5 max-w-[170px]">
                              <div className="flex items-center justify-between text-xs tabular-nums">
                                <span
                                  className={cn(
                                    "font-semibold",
                                    cluster.goalReached
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-foreground"
                                  )}
                                >
                                  {cluster.votesCount}/{cluster.targetVotes}
                                </span>
                                <span className="text-muted-foreground">
                                  {cluster.goalProgressPct}%
                                </span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                <div
                                  className={cn(
                                    "h-full rounded-full transition-all",
                                    cluster.goalReached ? "bg-emerald-500" : "bg-primary"
                                  )}
                                  style={{ width: `${cluster.goalProgressPct}%` }}
                                />
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-3">
                            <Select
                              value={cluster.status}
                              onValueChange={(val) =>
                                handleInlineStatusChange(
                                  cluster,
                                  val as ZoneExpansionStatus
                                )
                              }
                            >
                              <SelectTrigger className="h-8 w-[148px] rounded-lg text-xs bg-background">
                                <span className="flex items-center gap-1.5 truncate">
                                  <span
                                    className={cn(
                                      "w-2 h-2 rounded-full shrink-0",
                                      statusMeta.dotClass
                                    )}
                                  />
                                  <span className="truncate">{statusMeta.shortLabel}</span>
                                </span>
                              </SelectTrigger>
                              <SelectContent>
                                {STATUS_OPTIONS.map((st) => (
                                  <SelectItem key={st} value={st} className="text-xs">
                                    <span className="flex items-center gap-2">
                                      <span
                                        className={cn(
                                          "w-2 h-2 rounded-full",
                                          ZONE_STATUS_META[st].dotClass
                                        )}
                                      />
                                      {ZONE_STATUS_META[st].label}
                                    </span>
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </td>

                          <td className="py-3.5 px-3 hidden lg:table-cell max-w-[230px]">
                            <div className="text-xs space-y-0.5">
                              {cluster.matchedBoardingPointName ? (
                                <div className="text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1 truncate">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">
                                    {cluster.matchedBoardingPointName}
                                  </span>
                                </div>
                              ) : (
                                <div className="text-muted-foreground">
                                  Sin punto de embarque
                                </div>
                              )}
                              {cluster.topDestinations[0] && (
                                <div className="text-muted-foreground truncate">
                                  Destino: {cluster.topDestinations[0].name}
                                </div>
                              )}
                              {!cluster.topDestinations[0] &&
                                cluster.suggestedNeighborhoods[0] && (
                                  <div className="text-muted-foreground truncate">
                                    Zona: {cluster.suggestedNeighborhoods[0].name}
                                  </div>
                                )}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {!cluster.matchedBoardingPointName &&
                                cluster.status !== "dismissed" && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 text-xs rounded-lg gap-1"
                                    onClick={() => openConvertDialog(cluster)}
                                  >
                                    <Navigation className="w-3.5 h-3.5 text-primary" />
                                    <span className="hidden xl:inline">Crear parada</span>
                                  </Button>
                                )}
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-8 text-xs rounded-lg gap-1"
                                onClick={() => openCityDetail(cluster)}
                              >
                                Detalle
                                <ChevronRight className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        ) : (
          /* Grouped by Province */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {analytics.provinces
              .filter(
                (p) => provinceFilter === "all" || p.province === provinceFilter
              )
              .map((prov) => {
                const provCities = prov.cities.filter((c) =>
                  filteredCities.some((fc) => fc.key === c.key)
                );
                if (provCities.length === 0) return null;
                return (
                  <Card
                    key={prov.provinceKey}
                    className="rounded-2xl border-border/80 shadow-sm"
                  >
                    <CardHeader className="pb-3 border-b border-border/60">
                      <div className="flex items-baseline justify-between gap-2">
                        <CardTitle className="text-base font-headline">
                          {prov.province}
                        </CardTitle>
                        <span className="text-sm font-bold tabular-nums text-primary">
                          {prov.votesCount}{" "}
                          {prov.votesCount === 1 ? "voto" : "votos"}
                        </span>
                      </div>
                      <CardDescription className="text-xs tabular-nums">
                        {prov.citiesCount}{" "}
                        {prov.citiesCount === 1 ? "localidad" : "localidades"} ·{" "}
                        {prov.estimatedPassengers} pax est. ·{" "}
                        {prov.contactableVoters} contactables
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="p-0">
                      <ul className="divide-y divide-border/60">
                        {provCities.map((c) => {
                          const meta = ZONE_STATUS_META[c.status];
                          return (
                            <li
                              key={c.key}
                              className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-muted/25 transition-colors"
                            >
                              <button
                                type="button"
                                onClick={() => openCityDetail(c)}
                                className="text-left min-w-0 flex-1"
                              >
                                <div className="font-medium text-sm text-foreground truncate">
                                  {c.city}
                                </div>
                                <div className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                                  <span
                                    className={cn(
                                      "w-1.5 h-1.5 rounded-full shrink-0",
                                      meta.dotClass
                                    )}
                                  />
                                  <span>{meta.shortLabel}</span>
                                  <span>·</span>
                                  <span className="tabular-nums">
                                    {c.goalProgressPct}% meta
                                  </span>
                                </div>
                              </button>
                              <div className="text-right shrink-0 tabular-nums">
                                <div className="font-bold text-sm">{c.votesCount}</div>
                                <div className="text-[11px] text-muted-foreground">
                                  {c.estimatedPassengers} pax
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </CardContent>
                  </Card>
                );
              })}
          </div>
        )
      ) : activeTab === "map" ? (
        <Card className="rounded-2xl border-border/80 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-headline">
              Mapa geográfico de demanda
            </CardTitle>
            <CardDescription>
              Compará los pedidos entrantes frente a tu radio de cobertura actual ({geoSettings?.zoneName || "Base"}
              {geoSettings?.radiusKm ? ` · ${geoSettings.radiusKm} km` : ""}). Hacé clic en cualquier círculo para abrir contactos o crear la parada.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <VotesDemandMap
              cities={filteredCities}
              geoSettings={geoSettings}
              onSelectCity={openCityDetail}
            />
          </CardContent>
        </Card>
      ) : activeTab === "trends" ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Monthly Trend Chart */}
          <Card className="rounded-2xl border-border/80 shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-headline">
                Evolución mensual de votos
              </CardTitle>
              <CardDescription className="text-xs">
                Últimos 6 meses · Votos vs. pasajeros estimados
              </CardDescription>
            </CardHeader>
            <CardContent className="h-[290px] pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={analytics.monthlySeries}
                  margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="passengers"
                    name="Pasajeros est."
                    stroke="#2563eb"
                    fill="#2563eb"
                    fillOpacity={0.12}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="votes"
                    name="Votos"
                    stroke="#be185d"
                    fill="#be185d"
                    fillOpacity={0.22}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Top 10 Localities Bar Chart */}
          <Card className="rounded-2xl border-border/80 shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-headline">
                Top localidades más votadas
              </CardTitle>
              <CardDescription className="text-xs">
                Volumen de pedidos acumulados por ciudad
              </CardDescription>
            </CardHeader>
            <CardContent className="h-[290px] pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topCitiesChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={110}
                    tick={{ fontSize: 11 }}
                  />
                  <Tooltip />
                  <Bar
                    dataKey="votos"
                    name="Votos"
                    fill="#be185d"
                    radius={[0, 6, 6, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Top Out-of-Zone Desired Destinations */}
          <Card className="rounded-2xl border-border/80 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-headline">
                Destinos más buscados desde zonas nuevas
              </CardTitle>
              <CardDescription className="text-xs">
                Qué viajes intentaron reservar o pidieron quienes votaron
              </CardDescription>
            </CardHeader>
            <CardContent>
              {analytics.topDesiredDestinations.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  Aún no hay destinos asociados en los votos registrados.
                </p>
              ) : (
                <div className="space-y-3">
                  {analytics.topDesiredDestinations.map((dest) => {
                    const maxDest = analytics.topDesiredDestinations[0]?.count || 1;
                    const pct = Math.round((dest.count / maxDest) * 100);
                    return (
                      <div key={dest.name} className="space-y-1">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium text-foreground truncate pr-3">
                            {dest.name}
                          </span>
                          <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                            {dest.count} {dest.count === 1 ? "pedido" : "pedidos"}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Province Share & Pipeline Summary */}
          <Card className="rounded-2xl border-border/80 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-headline">
                Distribución por provincia y estado
              </CardTitle>
              <CardDescription className="text-xs">
                Participación de votos por jurisdicción
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2.5">
                {analytics.provinces.slice(0, 6).map((p) => {
                  const share = Math.round(
                    (p.votesCount / Math.max(1, analytics.totalVotes)) * 100
                  );
                  return (
                    <div key={p.provinceKey} className="space-y-1">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium text-foreground">
                          {p.province}
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {p.votesCount} votos ({share}%) · {p.citiesCount}{" "}
                          {p.citiesCount === 1 ? "ciudad" : "ciudades"}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-600"
                          style={{ width: `${share}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-border/60 grid grid-cols-2 sm:grid-cols-5 gap-3">
                {STATUS_OPTIONS.map((st) => (
                  <div key={st} className="space-y-0.5">
                    <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <span
                        className={cn(
                          "w-2 h-2 rounded-full shrink-0",
                          ZONE_STATUS_META[st].dotClass
                        )}
                      />
                      <span className="truncate">
                        {ZONE_STATUS_META[st].shortLabel}
                      </span>
                    </div>
                    <div className="text-lg font-bold tabular-nums text-foreground">
                      {analytics.statusCounts[st]}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        /* Individual Records Tab with Bulk Selection & Delete */
        <Card className="rounded-2xl border-border/80 shadow-sm overflow-hidden">
          {selectedVoteIds.size > 0 && (
            <div className="px-4 py-2.5 bg-destructive/10 border-b border-destructive/20 flex items-center justify-between gap-3">
              <span className="text-xs sm:text-sm font-medium text-foreground tabular-nums">
                {selectedVoteIds.size}{" "}
                {selectedVoteIds.size === 1
                  ? "registro seleccionado"
                  : "registros seleccionados"}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => setSelectedVoteIds(new Set())}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="h-8 text-xs gap-1.5 rounded-lg"
                  disabled={deletingIds}
                  onClick={() => handleDeleteVotes(Array.from(selectedVoteIds))}
                >
                  {deletingIds ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  Eliminar seleccionados
                </Button>
              </div>
            </div>
          )}

          {filteredRecords.length === 0 ? (
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              No hay registros individuales que coincidan con tu búsqueda.
            </CardContent>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/80 bg-muted/30 text-xs font-semibold text-muted-foreground">
                    <th className="w-10 py-3 px-4">
                      <Checkbox
                        checked={allSelectedRecords}
                        onCheckedChange={toggleSelectAllRecords}
                        aria-label="Seleccionar todos"
                      />
                    </th>
                    <th className="text-left py-3 px-3">Fecha</th>
                    <th className="text-left py-3 px-3">Localidad / Barrio</th>
                    <th className="text-left py-3 px-3">Votante</th>
                    <th className="text-left py-3 px-3 hidden md:table-cell">
                      Interés y Origen
                    </th>
                    <th className="text-right py-3 px-4">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredRecords.map((vote) => {
                    const waUrl = vote.voterWhatsapp
                      ? buildZoneOpeningWhatsAppUrl({
                          phone: vote.voterWhatsapp,
                          voterName: vote.voterName,
                          city: vote.city,
                          province: vote.province,
                        })
                      : null;

                    return (
                      <tr
                        key={vote.id}
                        className="hover:bg-muted/25 transition-colors align-top"
                      >
                        <td className="py-3 px-4 pt-3.5">
                          <Checkbox
                            checked={selectedVoteIds.has(vote.id)}
                            onCheckedChange={() => toggleSelectRecord(vote.id)}
                            aria-label={`Seleccionar voto de ${vote.city}`}
                          />
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                          {formatShortDate(parseVoteDate(vote.createdAt))}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-foreground">
                            {vote.city}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {vote.province}
                            {vote.neighborhood ? ` · ${vote.neighborhood}` : ""}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="text-sm text-foreground">
                            {vote.voterName || "Anónimo"}
                          </div>
                          <div className="text-xs text-muted-foreground tabular-nums">
                            {vote.voterWhatsapp || vote.voterEmail || "Sin contacto"}
                            {" · "}
                            {vote.estimatedPassengers || 1} pax
                          </div>
                        </td>
                        <td className="py-3 px-3 hidden md:table-cell max-w-[260px]">
                          <div className="text-xs text-muted-foreground space-y-0.5">
                            <div>
                              {vote.source
                                ? SOURCE_LABELS[vote.source] || vote.source
                                : "Reserva fuera de zona"}
                              {vote.preferredFrequency
                                ? ` · ${FREQUENCY_LABELS[vote.preferredFrequency]}`
                                : ""}
                            </div>
                            {vote.desiredDestination && (
                              <div className="text-foreground font-medium truncate">
                                Destino: {vote.desiredDestination}
                              </div>
                            )}
                            {vote.comment && (
                              <div className="italic truncate">&ldquo;{vote.comment}&rdquo;</div>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {waUrl && (
                              <Button
                                asChild
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-emerald-600 hover:text-emerald-700"
                                title="Avisar por WhatsApp"
                              >
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <MessageCircle className="w-4 h-4" />
                                </a>
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-muted-foreground hover:text-destructive"
                              disabled={deletingIds}
                              onClick={() => handleDeleteVotes([vote.id])}
                              title="Eliminar voto"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* City Detail, Notes & WhatsApp Outreach Dialog */}
      <Dialog
        open={Boolean(activeDetailCluster)}
        onOpenChange={(open) => {
          if (!open) setDetailCityKey(null);
        }}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl">
          {activeDetailCluster && (
            <>
              <DialogHeader>
                <DialogTitle className="font-headline text-xl flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-primary" />
                  {activeDetailCluster.city}, {activeDetailCluster.province}
                </DialogTitle>
                <DialogDescription className="tabular-nums">
                  {activeDetailCluster.votesCount}{" "}
                  {activeDetailCluster.votesCount === 1 ? "voto" : "votos"} ·{" "}
                  {activeDetailCluster.estimatedPassengers} pasajeros estimados ·{" "}
                  {activeDetailCluster.contactableVoters} con contacto
                  {activeDetailCluster.distanceFromHubKm !== null
                    ? ` · a ${activeDetailCluster.distanceFromHubKm} km de base`
                    : ""}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-5 py-2">
                {/* Plan & Status Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="detail-status">Estado de expansión</Label>
                    <Select
                      value={detailStatus}
                      onValueChange={(v) => setDetailStatus(v as ZoneExpansionStatus)}
                    >
                      <SelectTrigger id="detail-status" className="rounded-xl">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STATUS_OPTIONS.map((st) => (
                          <SelectItem key={st} value={st}>
                            {ZONE_STATUS_META[st].label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="detail-target">Meta de votos para esta ciudad</Label>
                    <Input
                      id="detail-target"
                      type="number"
                      min={1}
                      max={500}
                      value={detailTarget}
                      onChange={(e) => {
                        const v = parseInt(e.target.value, 10);
                        setDetailTarget(Number.isFinite(v) ? Math.max(1, v) : 10);
                      }}
                      className="rounded-xl tabular-nums"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="detail-notes">Notas internas del equipo</Label>
                  <Textarea
                    id="detail-notes"
                    value={detailNotes}
                    onChange={(e) => setDetailNotes(e.target.value)}
                    placeholder="Ej: Evaluar pasada por Ruta 9 con transporte de fin de semana, consultar peajes..."
                    className="rounded-xl min-h-[76px]"
                  />
                </div>

                {/* Boarding point shortcut */}
                <div className="rounded-xl border border-border/80 bg-muted/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-sm">
                    {activeDetailCluster.matchedBoardingPointName ? (
                      <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-medium">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          Punto activo: {activeDetailCluster.matchedBoardingPointName}
                        </span>
                      </div>
                    ) : (
                      <div className="text-muted-foreground">
                        Esta localidad todavía no tiene un punto de embarque cargado.
                      </div>
                    )}
                  </div>
                  {!activeDetailCluster.matchedBoardingPointName && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="rounded-lg gap-1.5 shrink-0"
                      onClick={() => openConvertDialog(activeDetailCluster)}
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      Convertir en Punto de Embarque
                    </Button>
                  )}
                </div>

                {/* Suggested neighborhoods & desired destinations */}
                {(activeDetailCluster.suggestedNeighborhoods.length > 0 ||
                  activeDetailCluster.topDestinations.length > 0) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    {activeDetailCluster.suggestedNeighborhoods.length > 0 && (
                      <div className="space-y-1.5">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Paradas o barrios sugeridos
                        </h4>
                        <ul className="space-y-1 text-xs">
                          {activeDetailCluster.suggestedNeighborhoods.map((n) => (
                            <li
                              key={n.name}
                              className="flex items-center justify-between text-foreground"
                            >
                              <span className="truncate">{n.name}</span>
                              <span className="text-muted-foreground tabular-nums">
                                ×{n.count}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {activeDetailCluster.topDestinations.length > 0 && (
                      <div className="space-y-1.5">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Destinos más pedidos
                        </h4>
                        <ul className="space-y-1 text-xs">
                          {activeDetailCluster.topDestinations.map((d) => (
                            <li
                              key={d.name}
                              className="flex items-center justify-between text-foreground"
                            >
                              <span className="truncate">{d.name}</span>
                              <span className="text-muted-foreground tabular-nums">
                                ×{d.count}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Voters list with 1-click WhatsApp outreach */}
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    Historial de votantes ({activeDetailCluster.votes.length})
                  </h4>
                  <ScrollArea className="max-h-56 rounded-xl border border-border/80">
                    <div className="divide-y divide-border/60">
                      {activeDetailCluster.votes.map((v) => {
                        const waUrl = v.voterWhatsapp
                          ? buildZoneOpeningWhatsAppUrl({
                              phone: v.voterWhatsapp,
                              voterName: v.voterName,
                              city: activeDetailCluster.city,
                              province: activeDetailCluster.province,
                              boardingPointName:
                                activeDetailCluster.matchedBoardingPointName,
                            })
                          : null;
                        return (
                          <div
                            key={v.id}
                            className="p-3 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="font-medium text-foreground">
                                {v.voterName || "Votante anónimo"}{" "}
                                <span className="text-muted-foreground font-normal tabular-nums">
                                  · {v.estimatedPassengers || 1} pax ·{" "}
                                  {formatShortDate(parseVoteDate(v.createdAt))}
                                </span>
                              </div>
                              {(v.voterWhatsapp || v.neighborhood || v.desiredDestination) && (
                                <div className="text-muted-foreground truncate">
                                  {[
                                    v.voterWhatsapp,
                                    v.neighborhood,
                                    v.desiredDestination
                                      ? `Destino: ${v.desiredDestination}`
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </div>
                              )}
                              {v.comment && (
                                <div className="text-muted-foreground italic">
                                  &ldquo;{v.comment}&rdquo;
                                </div>
                              )}
                            </div>

                            {waUrl && (
                              <Button
                                asChild
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs rounded-lg gap-1 shrink-0 text-emerald-700 dark:text-emerald-400"
                              >
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  Avisar
                                  <ExternalLink className="w-3 h-3 opacity-60" />
                                </a>
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </ScrollArea>
                </div>
              </div>

              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-xl"
                  onClick={() => setDetailCityKey(null)}
                >
                  Cerrar
                </Button>
                <Button
                  type="button"
                  className="rounded-xl"
                  disabled={savingDetail}
                  onClick={handleSaveCityDetail}
                >
                  {savingDetail && <Loader2 className="w-4 h-4 animate-spin mr-1.5" />}
                  Guardar cambios
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Convert City to Boarding Point Dialog */}
      <Dialog
        open={Boolean(convertCluster)}
        onOpenChange={(open) => {
          if (!open) setConvertCluster(null);
        }}
      >
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-headline">
              Crear Punto de Embarque
            </DialogTitle>
            <DialogDescription>
              {convertCluster
                ? `Habilitá ${convertCluster.city}, ${convertCluster.province} como nuevo punto de embarque oficial y actualizá su estado a "Zona habilitada".`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateBoardingPoint} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="bp-name">Nombre del punto de embarque *</Label>
              <Input
                id="bp-name"
                value={bpName}
                onChange={(e) => setBpName(e.target.value)}
                placeholder="Ej: Terminal de Casilda"
                className="rounded-xl"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bp-address">Dirección o esquina (opcional)</Label>
              <Input
                id="bp-address"
                value={bpAddress}
                onChange={(e) => setBpAddress(e.target.value)}
                placeholder="Ej: Bv. Lisandro de la Torre y Ruta 33"
                className="rounded-xl"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bp-ref">Referencia (opcional)</Label>
              <Textarea
                id="bp-ref"
                value={bpReference}
                onChange={(e) => setBpReference(e.target.value)}
                className="rounded-xl min-h-[68px]"
              />
            </div>
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                className="rounded-xl"
                onClick={() => setConvertCluster(null)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                className="rounded-xl"
                disabled={creatingBp || !bpName.trim()}
              >
                {creatingBp && <Loader2 className="w-4 h-4 animate-spin mr-1.5" />}
                Crear y habilitar zona
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Manual Vote Dialog */}
      <Dialog open={manualOpen} onOpenChange={setManualOpen}>
        <DialogContent className="max-w-lg rounded-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-headline">
              Registrar voto manualmente
            </DialogTitle>
            <DialogDescription>
              Ideal para cargar consultas recibidas por WhatsApp, teléfono o redes sociales.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveManualVote} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="m-prov">Provincia *</Label>
                <Select
                  value={manualProvince}
                  onValueChange={(v) => {
                    setManualProvince(v);
                    setManualCity("");
                    setManualCustomCity("");
                  }}
                >
                  <SelectTrigger id="m-prov" className="rounded-xl">
                    <SelectValue placeholder="Seleccioná provincia" />
                  </SelectTrigger>
                  <SelectContent>
                    <ScrollArea className="h-64">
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
                <Label htmlFor="m-city">Localidad *</Label>
                <Select
                  value={manualCity}
                  onValueChange={setManualCity}
                  disabled={!manualProvince}
                >
                  <SelectTrigger id="m-city" className="rounded-xl">
                    <SelectValue placeholder="Seleccioná localidad" />
                  </SelectTrigger>
                  <SelectContent>
                    <ScrollArea className="h-64">
                      {manualLocalities.map((loc) => (
                        <SelectItem key={loc} value={loc}>
                          {loc}
                        </SelectItem>
                      ))}
                      <SelectItem value="__other__">
                        Otra localidad (escribir)
                      </SelectItem>
                    </ScrollArea>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {manualCity === "__other__" && (
              <div className="space-y-1.5">
                <Label htmlFor="m-custom-city">Nombre de la localidad *</Label>
                <Input
                  id="m-custom-city"
                  value={manualCustomCity}
                  onChange={(e) => setManualCustomCity(e.target.value)}
                  placeholder="Escribí la localidad"
                  className="rounded-xl"
                  required
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="m-name">Nombre del interesado</Label>
                <Input
                  id="m-name"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Opcional"
                  className="rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="m-wa">WhatsApp</Label>
                <Input
                  id="m-wa"
                  type="tel"
                  value={manualWhatsapp}
                  onChange={(e) => setManualWhatsapp(e.target.value)}
                  placeholder="Ej: 341 555 1234"
                  className="rounded-xl"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="m-pax">Pasajeros estimados</Label>
                <Input
                  id="m-pax"
                  type="number"
                  min={1}
                  max={50}
                  value={manualPassengers}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    setManualPassengers(Number.isFinite(v) ? Math.max(1, v) : 1);
                  }}
                  className="rounded-xl tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="m-dest">Destino consultado</Label>
                <Input
                  id="m-dest"
                  value={manualDestination}
                  onChange={(e) => setManualDestination(e.target.value)}
                  placeholder="Ej: Carlos Paz, Cataratas..."
                  className="rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="m-nb">Barrio o parada sugerida</Label>
              <Input
                id="m-nb"
                value={manualNeighborhood}
                onChange={(e) => setManualNeighborhood(e.target.value)}
                placeholder="Ej: Terminal, Plaza central..."
                className="rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="m-comment">Comentario</Label>
              <Textarea
                id="m-comment"
                value={manualComment}
                onChange={(e) => setManualComment(e.target.value)}
                placeholder="Detalle opcional de la consulta..."
                className="rounded-xl min-h-[68px]"
              />
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                className="rounded-xl"
                onClick={() => setManualOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                className="rounded-xl"
                disabled={savingManual || !manualProvince || !manualCity}
              >
                {savingManual && <Loader2 className="w-4 h-4 animate-spin mr-1.5" />}
                Guardar voto
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Global Goal Dialog */}
      <Dialog open={goalDialogOpen} onOpenChange={setGoalDialogOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-headline">
              Meta global de votos
            </DialogTitle>
            <DialogDescription>
              Definí cuántos votos necesita una localidad para destacarse como lista para evaluar apertura (podés personalizar la meta de cada ciudad por separado).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveGlobalGoal} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="global-goal">Votos objetivo por localidad</Label>
              <Input
                id="global-goal"
                type="number"
                min={1}
                max={500}
                value={globalTargetInput}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  setGlobalTargetInput(Number.isFinite(v) ? Math.max(1, v) : 10);
                }}
                className="rounded-xl tabular-nums"
              />
            </div>
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                className="rounded-xl"
                onClick={() => setGoalDialogOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" className="rounded-xl" disabled={savingGoal}>
                {savingGoal && <Loader2 className="w-4 h-4 animate-spin mr-1.5" />}
                Guardar meta
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

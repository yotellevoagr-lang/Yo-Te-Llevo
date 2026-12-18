"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  Trophy,
  Plus,
  Settings2,
  Users,
  Ticket,
  Sparkles,
  Search,
  Edit3,
  Trash2,
  Play,
  Share2,
  CheckCircle2,
  XCircle,
  Download,
  Coins,
  UserPlus,
  Loader2,
  Eye,
  Briefcase,
  Instagram,
} from "lucide-react";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/components/auth/auth-provider";
import { useFeatureVisibility } from "@/hooks/use-feature-visibility";
import { useToast } from "@/hooks/use-toast";
import { getAllFromCollection_client, getDocumentById } from "@/lib/firestore-services";
import { getAllBenefits } from "@/lib/benefits-services";
import {
  approvePendingMissionEntry,
  deleteRaffle,
  enterRaffleWithTickets,
  getAllPointLedger,
  getAllRaffles,
  getEntriesForRaffle,
  getTravelPointsConfig,
  recordAdminPointAdjustment,
  rejectPendingMissionEntry,
} from "@/lib/raffle-services";
import {
  buildRaffleWhatsAppShareText,
  computePassengerPointsSummary,
  DEFAULT_TRAVEL_POINTS_CONFIG,
  formatTicketNumber,
  getRaffleTimePhase,
  RAFFLE_METHOD_LABELS,
  RAFFLE_PRIZE_CATEGORY_LABELS,
  RAFFLE_STATUS_LABELS,
  type TombolaNameParticipant,
} from "@/lib/raffle-utils";
import { downloadPrettyCsv } from "@/lib/pretty-export";
import type {
  Benefit,
  Passenger,
  Raffle,
  RaffleEntry,
  RafflePointTransaction,
  Reservation,
  Tour,
  TravelPointsConfig,
} from "@/lib/types";
import { RafflePrizeVisual } from "@/components/raffles/raffle-prize-visual";
import { RaffleDrawStage } from "@/components/raffles/raffle-draw-stage";
import { RaffleFormDialog } from "@/components/raffles/raffle-form-dialog";
import { PointsConfigDialog } from "@/components/raffles/points-config-dialog";
import { cn } from "@/lib/utils";

const SocialRaffleStudio = dynamic(
  () =>
    import("@/components/raffles/social-raffle-studio").then(
      (m) => m.SocialRaffleStudio
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center py-16 text-sm text-muted-foreground gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        Cargando Sorteo en Redes...
      </div>
    ),
  }
);

type StudioTab = "raffles" | "social" | "participants" | "draw" | "points";
type StatusFilter = "all" | "active" | "upcoming" | "drawn" | "draft";

export default function AdminRafflesPage() {
  const { user } = useAuth();
  const { visibility, updateVisibility } = useFeatureVisibility();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<StudioTab>("raffles");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);

  const [raffles, setRaffles] = useState<Raffle[]>([]);
  const [selectedRaffleId, setSelectedRaffleId] = useState<string>("");
  const [selectedEntries, setSelectedEntries] = useState<RaffleEntry[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);

  const [tours, setTours] = useState<Tour[]>([]);
  const [benefits, setBenefits] = useState<Benefit[]>([]);
  const [passengers, setPassengers] = useState<Passenger[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [ledger, setLedger] = useState<RafflePointTransaction[]>([]);
  const [pointsConfig, setPointsConfig] = useState<TravelPointsConfig>(DEFAULT_TRAVEL_POINTS_CONFIG);
  const [siteLogoUrl, setSiteLogoUrl] = useState<string | null>(null);
  const [importedTombolaPool, setImportedTombolaPool] = useState<{
    title: string;
    participants: TombolaNameParticipant[];
    nonce: number;
  } | null>(null);

  // Dialogs
  const [formOpen, setFormOpen] = useState(false);
  const [editingRaffle, setEditingRaffle] = useState<Raffle | null>(null);
  const [pointsConfigOpen, setPointsConfigOpen] = useState(false);
  const [grantDialogOpen, setGrantDialogOpen] = useState(false);
  const [grantPassengerId, setGrantPassengerId] = useState("");
  const [grantQty, setGrantQty] = useState(1);
  const [grantNote, setGrantNote] = useState("Chances especiales otorgadas por la agencia");
  const [granting, setGranting] = useState(false);

  // Points manual adjustment
  const [paxSearch, setPaxSearch] = useState("");
  const [adjustPaxId, setAdjustPaxId] = useState("");
  const [adjustType, setAdjustType] = useState<"admin_bonus" | "admin_deduct">("admin_bonus");
  const [adjustAmount, setAdjustAmount] = useState(100);
  const [adjustReason, setAdjustReason] = useState("");
  const [adjustingPoints, setAdjustingPoints] = useState(false);

  const adminId = user?.uid || "admin";

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [rList, ptsCfg, tList, bList, pList, resList, txList, generalSettings] = await Promise.all([
        getAllRaffles().catch(() => []),
        getTravelPointsConfig(),
        getAllFromCollection_client<Tour>("tours").catch(() => []),
        getAllBenefits().catch(() => []),
        getAllFromCollection_client<Passenger>("passengers").catch(() => []),
        getAllFromCollection_client<Reservation>("reservations").catch(() => []),
        getAllPointLedger().catch(() => []),
        getDocumentById<any>("settings", "general").catch(() => null),
      ]);
      setRaffles(rList);
      setPointsConfig(ptsCfg);
      setTours(tList);
      setBenefits(bList);
      setPassengers(pList);
      setReservations(resList);
      setLedger(txList);
      if (generalSettings?.logoUrl) {
        setSiteLogoUrl(generalSettings.logoUrl);
      }
      setSelectedRaffleId((prev) => {
        if (prev === "__free__") return "__free__";
        if (prev && rList.some((r) => r.id === prev)) return prev;
        return rList[0]?.id || "__free__";
      });
    } catch (error) {
      console.error("Error loading admin raffles data:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const loadSelectedEntries = useCallback(async (raffleId: string) => {
    if (!raffleId) {
      setSelectedEntries([]);
      return;
    }
    setLoadingEntries(true);
    try {
      const list = await getEntriesForRaffle(raffleId);
      setSelectedEntries(list);
    } catch (error) {
      console.error("Error loading raffle entries:", error);
    } finally {
      setLoadingEntries(false);
    }
  }, []);

  useEffect(() => {
    if (selectedRaffleId && selectedRaffleId !== "__free__") {
      loadSelectedEntries(selectedRaffleId);
    } else {
      setSelectedEntries([]);
    }
  }, [selectedRaffleId, loadSelectedEntries]);

  const selectedRaffle = useMemo(
    () =>
      selectedRaffleId === "__free__"
        ? null
        : raffles.find((r) => r.id === selectedRaffleId) || null,
    [raffles, selectedRaffleId]
  );

  const filteredRaffles = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return raffles.filter((r) => {
      const phase = getRaffleTimePhase(r);
      if (statusFilter === "active" && phase !== "open") return false;
      if (statusFilter === "upcoming" && phase !== "upcoming") return false;
      if (statusFilter === "drawn" && r.status !== "drawn") return false;
      if (statusFilter === "draft" && r.status !== "draft") return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.prizeName.toLowerCase().includes(q) ||
        (RAFFLE_PRIZE_CATEGORY_LABELS[r.prizeCategory] || "").toLowerCase().includes(q)
      );
    });
  }, [raffles, statusFilter, searchTerm]);

  const kpis = useMemo(() => {
    const activeCount = raffles.filter((r) => getRaffleTimePhase(r) === "open").length;
    const totalTickets = raffles.reduce((s, r) => s + (r.totalTicketsIssued || 0), 0);
    const totalParticipants = raffles.reduce((s, r) => s + (r.uniqueParticipantsCount || 0), 0);
    const drawnCount = raffles.filter((r) => r.status === "drawn").length;
    return { activeCount, totalTickets, totalParticipants, drawnCount };
  }, [raffles]);

  const pendingMissionEntries = useMemo(
    () => selectedEntries.filter((e) => e.status === "pending"),
    [selectedEntries]
  );

  const passengerPointsRows = useMemo(() => {
    const q = paxSearch.trim().toLowerCase();
    return passengers
      .filter((p) => {
        if (!q) return true;
        return (
          (p.fullName || "").toLowerCase().includes(q) ||
          (p.dni || "").toLowerCase().includes(q) ||
          (p.email || "").toLowerCase().includes(q)
        );
      })
      .map((p) => ({
        passenger: p,
        summary: computePassengerPointsSummary(p.id, reservations, ledger, pointsConfig),
      }))
      .sort((a, b) => b.summary.availablePoints - a.summary.availablePoints)
      .slice(0, 60);
  }, [passengers, reservations, ledger, pointsConfig, paxSearch]);

  const handleToggleVisibility = async (
    key: "rafflesClients" | "rafflesEmployees",
    checked: boolean
  ) => {
    try {
      await updateVisibility({ [key]: checked });
      toast({
        title: "Visibilidad actualizada",
        description:
          key === "rafflesClients"
            ? checked
              ? "Los clientes ahora ven la sección de Sorteos."
              : "Se ocultó la sección de Sorteos para los clientes."
            : checked
            ? "Los empleados ahora ven la sección de Sorteos."
            : "Se ocultó la sección de Sorteos para los empleados.",
      });
    } catch {
      toast({
        title: "Error al guardar visibilidad",
        variant: "destructive",
      });
    }
  };

  const handleDeleteRaffle = async (raffle: Raffle) => {
    if (!window.confirm(`¿Eliminar el sorteo "${raffle.title}"? Esta acción no se puede deshacer.`)) {
      return;
    }
    try {
      await deleteRaffle(raffle.id);
      toast({ title: "Sorteo eliminado" });
      await loadAll();
    } catch {
      toast({ title: "Error al eliminar", variant: "destructive" });
    }
  };

  const handleShareWhatsApp = (raffle: Raffle) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const text = buildRaffleWhatsAppShareText(raffle, origin);
    navigator.clipboard.writeText(text).catch(() => {});
    toast({
      title: "Mensaje de invitación copiado",
      description: "Pegalo en WhatsApp, Instagram o difusión de clientes.",
    });
  };

  const handleGrantManualTickets = async () => {
    if (!selectedRaffle || !grantPassengerId) return;
    const pax = passengers.find((p) => p.id === grantPassengerId);
    if (!pax) return;

    setGranting(true);
    try {
      const hasPrior = selectedEntries.some(
        (e) => e.passengerId === pax.id && e.status === "approved"
      );
      const res = await enterRaffleWithTickets({
        raffleId: selectedRaffle.id,
        raffleTitle: selectedRaffle.title,
        passengerId: pax.id,
        passengerName: pax.fullName || pax.email || "Viajero",
        passengerDni: pax.dni,
        method: "admin_grant",
        quantity: Math.max(1, grantQty),
        missionNote: grantNote,
        grantedBy: adminId,
        isFirstEntryForUserInRaffle: !hasPrior,
      });
      toast({
        title: "Chances otorgadas",
        description: `Se asignaron ${res.ticketNumbers.map(formatTicketNumber).join(", ")} a ${pax.fullName}.`,
      });
      setGrantDialogOpen(false);
      setGrantPassengerId("");
      setGrantQty(1);
      await Promise.all([loadAll(), loadSelectedEntries(selectedRaffle.id)]);
    } catch (err: any) {
      toast({
        title: "Error al otorgar chances",
        description: err?.message || "No se pudieron emitir los números.",
        variant: "destructive",
      });
    } finally {
      setGranting(false);
    }
  };

  const handleApproveMission = async (entry: RaffleEntry) => {
    if (!selectedRaffle) return;
    try {
      const hasPrior = selectedEntries.some(
        (e) => e.passengerId === entry.passengerId && e.status === "approved"
      );
      const nums = await approvePendingMissionEntry({
        entry,
        adminId,
        isFirstApprovedForUser: !hasPrior,
      });
      toast({
        title: "Misión aprobada",
        description: `Se emitieron ${nums.map(formatTicketNumber).join(", ")} para ${entry.passengerName}.`,
      });
      await Promise.all([loadAll(), loadSelectedEntries(selectedRaffle.id)]);
    } catch (err: any) {
      toast({
        title: "Error al aprobar",
        description: err?.message || "Intentá nuevamente.",
        variant: "destructive",
      });
    }
  };

  const handleRejectMission = async (entry: RaffleEntry) => {
    if (!selectedRaffle) return;
    try {
      await rejectPendingMissionEntry(entry.id, adminId);
      toast({ title: "Solicitud rechazada" });
      await loadSelectedEntries(selectedRaffle.id);
    } catch {
      toast({ title: "Error al rechazar", variant: "destructive" });
    }
  };

  const handleExportParticipantsCsv = () => {
    if (!selectedRaffle) return;
    const rows = selectedEntries.map((entry) => ({
      participante: entry.passengerName,
      dni: entry.passengerDniMasked || "—",
      modalidad: RAFFLE_METHOD_LABELS[entry.method] || entry.method,
      estado:
        entry.status === "approved"
          ? "Aprobado"
          : entry.status === "pending"
          ? "Pendiente"
          : "Rechazado",
      cantidad: entry.ticketsCount,
      numeros:
        entry.ticketNumbers.length > 0
          ? entry.ticketNumbers.map(formatTicketNumber).join(" / ")
          : "Sin emitir",
      puntosUsados: entry.pointsSpent || 0,
      detalle: entry.codeUsed || entry.missionNote || "—",
      fecha: format(entry.createdAt, "dd/MM/yyyy HH:mm", { locale: es }),
    }));

    downloadPrettyCsv(`sorteo-${selectedRaffle.title.toLowerCase().replace(/\s+/g, "-")}`, {
      name: "Participantes",
      title: `Participantes — ${selectedRaffle.title}`,
      subtitle: `Premio: ${selectedRaffle.prizeName}`,
      kpis: [
        { label: "Total números emitidos", value: String(selectedRaffle.totalTicketsIssued) },
        { label: "Participantes únicos", value: String(selectedRaffle.uniqueParticipantsCount) },
        { label: "Estado", value: RAFFLE_STATUS_LABELS[selectedRaffle.status] },
      ],
      columns: [
        { key: "participante", header: "Participante", minWidth: 22 },
        { key: "dni", header: "DNI", align: "center", minWidth: 10 },
        { key: "modalidad", header: "Modalidad", minWidth: 18 },
        { key: "estado", header: "Estado", align: "center", minWidth: 12 },
        { key: "cantidad", header: "Chances", align: "right", format: "integer", minWidth: 10 },
        { key: "numeros", header: "Números asignados", minWidth: 22 },
        { key: "puntosUsados", header: "Puntos canjeados", align: "right", format: "integer", minWidth: 14 },
        { key: "detalle", header: "Código / Nota", minWidth: 22 },
        { key: "fecha", header: "Fecha", align: "center", minWidth: 16 },
      ],
      rows,
    });
  };

  const handleAdjustPoints = async () => {
    if (!adjustPaxId || adjustAmount <= 0) {
      toast({
        title: "Datos incompletos",
        description: "Seleccioná un pasajero e indicá una cantidad mayor a 0.",
        variant: "destructive",
      });
      return;
    }
    const pax = passengers.find((p) => p.id === adjustPaxId);
    if (!pax) return;
    setAdjustingPoints(true);
    try {
      await recordAdminPointAdjustment({
        passengerId: pax.id,
        passengerName: pax.fullName || pax.email || "Viajero",
        points: adjustAmount,
        type: adjustType,
        reason:
          adjustReason.trim() ||
          (adjustType === "admin_bonus" ? "Puntos bonus otorgados por administración" : "Ajuste manual de puntos"),
        adminId,
      });
      toast({
        title: "Saldo actualizado",
        description: `${adjustType === "admin_bonus" ? "+" : "-"}${adjustAmount} pts para ${pax.fullName}.`,
      });
      setAdjustReason("");
      setAdjustAmount(100);
      await loadAll();
    } catch {
      toast({ title: "Error al registrar puntos", variant: "destructive" });
    } finally {
      setAdjustingPoints(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-border pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Sistema de Sorteos Únicos
          </h1>
          <p className="text-sm text-muted-foreground">
            Creá sorteos de viajes, beneficios, electrodomésticos o premios libres, definí cómo participan tus clientes y realizá sorteos verificables en vivo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Visibility Switches for Clients & Employees */}
          <div className="flex items-center gap-4 rounded-lg border border-border bg-card px-3.5 py-2 text-xs">
            <label className="flex items-center gap-2 cursor-pointer whitespace-nowrap">
              <Eye className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="font-medium text-foreground">Clientes</span>
              <Switch
                checked={visibility.rafflesClients}
                onCheckedChange={(v) => handleToggleVisibility("rafflesClients", v)}
                aria-label="Mostrar sorteos a clientes"
              />
            </label>
            <span className="h-4 w-px bg-border" aria-hidden="true" />
            <label className="flex items-center gap-2 cursor-pointer whitespace-nowrap">
              <Briefcase className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="font-medium text-foreground">Empleados</span>
              <Switch
                checked={visibility.rafflesEmployees}
                onCheckedChange={(v) => handleToggleVisibility("rafflesEmployees", v)}
                aria-label="Mostrar sorteos a empleados"
              />
            </label>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() => setPointsConfigOpen(true)}
            className="whitespace-nowrap shrink-0"
          >
            <Settings2 className="h-4 w-4 mr-2" />
            Reglas de puntos
          </Button>
          <Button
            type="button"
            onClick={() => {
              setEditingRaffle(null);
              setFormOpen(true);
            }}
            className="whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4 mr-2" />
            Nuevo sorteo
          </Button>
        </div>
      </div>

      {/* 4-Column KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Sorteos activos</p>
          <p className="text-2xl font-bold tabular-nums text-foreground">{kpis.activeCount}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Números emitidos</p>
          <p className="text-2xl font-bold tabular-nums text-foreground">{kpis.totalTickets}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Participaciones únicas</p>
          <p className="text-2xl font-bold tabular-nums text-foreground">
            {kpis.totalParticipants}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Sorteos finalizados</p>
          <p className="text-2xl font-bold tabular-nums text-foreground">{kpis.drawnCount}</p>
        </div>
      </div>

      {/* Primary Studio Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-muted rounded-lg overflow-x-auto max-w-full">
          {(
            [
              { id: "raffles", label: "Sorteos", icon: Trophy },
              { id: "social", label: "Sorteo en Redes", icon: Instagram },
              { id: "participants", label: "Participantes y Aprobaciones", icon: Ticket },
              { id: "draw", label: "Tómbola en Vivo", icon: Play },
              { id: "points", label: "Puntos de Viajeros", icon: Coins },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0",
                activeTab === tab.id
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <tab.icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {activeTab === "draw" && (
          <div className="flex items-center gap-2 min-w-[260px]">
            <Label htmlFor="active-raffle-selector" className="text-xs text-muted-foreground whitespace-nowrap">
              Modo tómbola:
            </Label>
            <Select
              value={selectedRaffleId || "__free__"}
              onValueChange={setSelectedRaffleId}
            >
              <SelectTrigger id="active-raffle-selector" className="h-9">
                <SelectValue placeholder="Elegir modo..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__free__">Tómbola libre (números, asignados o nombres)</SelectItem>
                {raffles.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.title} ({r.totalTicketsIssued} nums)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {activeTab === "participants" && raffles.length > 0 && (
          <div className="flex items-center gap-2 min-w-[240px]">
            <Label htmlFor="participants-raffle-selector" className="text-xs text-muted-foreground whitespace-nowrap">
              Sorteo:
            </Label>
            <Select
              value={selectedRaffle?.id || raffles[0]?.id || ""}
              onValueChange={setSelectedRaffleId}
            >
              <SelectTrigger id="participants-raffle-selector" className="h-9">
                <SelectValue placeholder="Elegir sorteo" />
              </SelectTrigger>
              <SelectContent>
                {raffles.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.title} ({r.totalTicketsIssued} nums)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-sm text-muted-foreground gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          Cargando sistema de sorteos...
        </div>
      ) : (
        <>
          {/* TAB 1: RAFFLES CATALOG */}
          {activeTab === "raffles" && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    placeholder="Buscar por título, premio o categoría..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-9"
                  />
                </div>
                <div className="inline-flex items-center gap-1 p-1 bg-muted rounded-lg">
                  {(
                    [
                      { id: "all", label: "Todos" },
                      { id: "active", label: "Activos" },
                      { id: "upcoming", label: "Próximos" },
                      { id: "drawn", label: "Sorteados" },
                      { id: "draft", label: "Borradores" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      className={cn(
                        "px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap",
                        statusFilter === f.id
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredRaffles.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-card p-12 text-center space-y-3">
                  <Trophy className="h-10 w-10 text-muted-foreground/50 mx-auto" />
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-foreground">
                      Todavía no hay sorteos creados
                    </h3>
                    <p className="text-sm text-muted-foreground max-w-md mx-auto">
                      Creá tu primer sorteo de un viaje, beneficio, electrodoméstico o premio especial y habilitá la participación por puntos de viaje o códigos.
                    </p>
                  </div>
                  <Button
                    type="button"
                    onClick={() => {
                      setEditingRaffle(null);
                      setFormOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Crear primer sorteo
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {filteredRaffles.map((raffle) => {
                    const phase = getRaffleTimePhase(raffle);
                    return (
                      <article
                        key={raffle.id}
                        className="rounded-xl border border-border bg-card overflow-hidden flex flex-col"
                      >
                        <div className="p-4 pb-0">
                          <RafflePrizeVisual
                            imageUrl={raffle.prizeImageUrl}
                            prizeName={raffle.prizeName}
                            category={raffle.prizeCategory}
                            accentColor={raffle.accentColor}
                            valueLabel={raffle.prizeValueLabel}
                            compact
                          />
                        </div>

                        <div className="p-4 flex-1 flex flex-col justify-between space-y-4">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                              <span className="font-medium text-foreground">
                                {RAFFLE_STATUS_LABELS[raffle.status]}
                                {phase === "upcoming" ? " · Próximamente" : ""}
                                {raffle.featured ? " · Destacado" : ""}
                              </span>
                              <span className="tabular-nums">
                                Cierra {format(raffle.endsAt, "dd/MM/yyyy", { locale: es })}
                              </span>
                            </div>

                            <h3 className="text-lg font-bold text-foreground leading-snug">
                              {raffle.title}
                            </h3>

                            {raffle.description && (
                              <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                                {raffle.description}
                              </p>
                            )}

                            <div className="text-xs text-muted-foreground pt-1 space-y-1">
                              <p>
                                <strong className="text-foreground">Modos:</strong>{" "}
                                {raffle.allowedMethods
                                  .map((m) =>
                                    m === "points"
                                      ? `Puntos (${raffle.pointsPerTicket} pts)`
                                      : RAFFLE_METHOD_LABELS[m]
                                  )
                                  .join(" · ")}
                              </p>
                              <p className="tabular-nums">
                                <strong className="text-foreground">{raffle.totalTicketsIssued}</strong>{" "}
                                números emitidos ·{" "}
                                <strong className="text-foreground">{raffle.uniqueParticipantsCount}</strong>{" "}
                                participantes ·{" "}
                                <strong className="text-foreground">{raffle.winnersCount}</strong>{" "}
                                {raffle.winnersCount === 1 ? "ganador" : "ganadores"}
                              </p>
                            </div>

                            {raffle.winners && raffle.winners.length > 0 && (
                              <div className="pt-2 border-t border-border text-xs">
                                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                  Ganador:{" "}
                                </span>
                                <span className="font-medium text-foreground">
                                  {raffle.winners[0].passengerName} (
                                  <span className="font-mono tabular-nums">
                                    {formatTicketNumber(raffle.winners[0].ticketNumber)}
                                  </span>
                                  )
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-border">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => {
                                setSelectedRaffleId(raffle.id);
                                setActiveTab("draw");
                              }}
                            >
                              <Play className="h-3.5 w-3.5 mr-1.5" />
                              {raffle.status === "drawn" ? "Ver resultado" : "Sortear en vivo"}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedRaffleId(raffle.id);
                                setActiveTab("participants");
                              }}
                            >
                              <Users className="h-3.5 w-3.5 mr-1.5" />
                              Participantes
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setEditingRaffle(raffle);
                                setFormOpen(true);
                              }}
                            >
                              <Edit3 className="h-3.5 w-3.5 mr-1.5" />
                              Editar
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 ml-auto"
                              aria-label={`Compartir sorteo ${raffle.title}`}
                              onClick={() => handleShareWhatsApp(raffle)}
                            >
                              <Share2 className="h-4 w-4" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-destructive hover:text-destructive"
                              aria-label={`Eliminar sorteo ${raffle.title}`}
                              onClick={() => handleDeleteRaffle(raffle)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: PARTICIPANTS, MISSIONS & MANUAL GRANT */}
          {activeTab === "participants" && (
            <div className="space-y-5">
              {!selectedRaffle ? (
                <div className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
                  Creá un sorteo primero para gestionar sus participantes.
                </div>
              ) : (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
                    <div className="space-y-0.5">
                      <h3 className="text-base font-semibold text-foreground">
                        {selectedRaffle.title}
                      </h3>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {selectedRaffle.totalTicketsIssued} números emitidos ·{" "}
                        {selectedRaffle.uniqueParticipantsCount} participantes ·{" "}
                        {pendingMissionEntries.length} misiones pendientes de revisión
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleExportParticipantsCsv}
                        disabled={selectedEntries.length === 0}
                      >
                        <Download className="h-4 w-4 mr-1.5" />
                        Exportar CSV
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setGrantDialogOpen(true)}
                      >
                        <UserPlus className="h-4 w-4 mr-1.5" />
                        Otorgar chances manuales
                      </Button>
                    </div>
                  </div>

                  {/* Pending Mission / Referral / Custom Approvals */}
                  {pendingMissionEntries.length > 0 && (
                    <div className="rounded-xl border border-amber-300/60 dark:border-amber-700/60 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-3">
                      <h4 className="text-sm font-semibold text-foreground">
                        Solicitudes pendientes de aprobación ({pendingMissionEntries.length})
                      </h4>
                      <div className="divide-y divide-border">
                        {pendingMissionEntries.map((entry) => (
                          <div
                            key={entry.id}
                            className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="space-y-0.5 min-w-0">
                              <p className="text-sm font-semibold text-foreground">
                                {entry.passengerName} ·{" "}
                                <span className="text-xs font-medium text-muted-foreground">
                                  {RAFFLE_METHOD_LABELS[entry.method]}
                                </span>{" "}
                                ·{" "}
                                <span className="tabular-nums text-primary">
                                  +{entry.ticketsCount} {entry.ticketsCount === 1 ? "bolilla" : "bolillas"}
                                </span>
                              </p>
                              <p className="text-xs text-muted-foreground">
                                Detalle enviado: {entry.missionNote || "Sin detalle"}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => handleApproveMission(entry)}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                                Aprobar y emitir
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => handleRejectMission(entry)}
                              >
                                <XCircle className="h-3.5 w-3.5 mr-1.5" />
                                Rechazar
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Entries Table */}
                  <div className="rounded-xl border border-border bg-card overflow-hidden">
                    {loadingEntries ? (
                      <div className="p-10 text-center text-sm text-muted-foreground">
                        Cargando participaciones...
                      </div>
                    ) : selectedEntries.length === 0 ? (
                      <div className="p-10 text-center text-sm text-muted-foreground">
                        Todavía no hay participaciones registradas en este sorteo.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="bg-muted/50 border-b border-border text-xs text-muted-foreground">
                            <tr>
                              <th className="text-left font-medium px-4 py-3">Participante</th>
                              <th className="text-left font-medium px-4 py-3">Modalidad</th>
                              <th className="text-left font-medium px-4 py-3">Números únicos</th>
                              <th className="text-right font-medium px-4 py-3">Puntos</th>
                              <th className="text-left font-medium px-4 py-3">Estado</th>
                              <th className="text-right font-medium px-4 py-3">Fecha</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {selectedEntries.map((entry) => (
                              <tr key={entry.id} className="hover:bg-muted/25 transition-colors">
                                <td className="px-4 py-3 font-medium text-foreground">
                                  {entry.passengerName}
                                  {entry.passengerDniMasked && (
                                    <span className="text-xs text-muted-foreground ml-1.5">
                                      ({entry.passengerDniMasked})
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-xs text-muted-foreground">
                                  {RAFFLE_METHOD_LABELS[entry.method]}
                                  {entry.codeUsed ? ` · ${entry.codeUsed}` : ""}
                                </td>
                                <td className="px-4 py-3 font-mono text-xs tabular-nums text-foreground">
                                  {entry.ticketNumbers.length > 0
                                    ? entry.ticketNumbers.map(formatTicketNumber).join(", ")
                                    : "Pendiente"}
                                </td>
                                <td className="px-4 py-3 text-right tabular-nums text-xs text-muted-foreground">
                                  {entry.pointsSpent > 0 ? `-${entry.pointsSpent} pts` : "—"}
                                </td>
                                <td className="px-4 py-3 text-xs font-medium">
                                  <span
                                    className={cn(
                                      entry.status === "approved" && "text-emerald-600 dark:text-emerald-400",
                                      entry.status === "pending" && "text-amber-600 dark:text-amber-400",
                                      entry.status === "rejected" && "text-destructive"
                                    )}
                                  >
                                    {entry.status === "approved"
                                      ? "Aprobado"
                                      : entry.status === "pending"
                                      ? "Pendiente"
                                      : "Rechazado"}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-right tabular-nums text-xs text-muted-foreground whitespace-nowrap">
                                  {format(entry.createdAt, "dd/MM/yyyy HH:mm", { locale: es })}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB: SOCIAL MEDIA GIVEAWAY STUDIO (AppSorteos-style) */}
          {activeTab === "social" && (
            <SocialRaffleStudio
              siteLogoUrl={siteLogoUrl}
              onSendToTombola={(participants, title) => {
                setSelectedRaffleId("__free__");
                setImportedTombolaPool({
                  title,
                  participants,
                  nonce: Date.now(),
                });
                setActiveTab("draw");
                toast({
                  title: "Participantes cargados en la Tómbola 3D",
                  description: `${participants.length} cuentas listas para sortear en modo "Solo Nombres".`,
                });
              }}
            />
          )}

          {/* TAB 3: LIVE DRAW STAGE (works with any raffle OR standalone 3-mode Free Tombola) */}
          {activeTab === "draw" && (
            <div>
              <RaffleDrawStage
                raffle={selectedRaffle}
                entries={selectedRaffle ? selectedEntries : []}
                adminId={adminId}
                siteLogoUrl={siteLogoUrl}
                registeredPassengers={passengers}
                importedNamePool={importedTombolaPool}
                onDrawCompleted={async () => {
                  if (selectedRaffle) {
                    await Promise.all([loadAll(), loadSelectedEntries(selectedRaffle.id)]);
                  }
                }}
              />
            </div>
          )}

          {/* TAB 4: TRAVEL POINTS LEDGER & ADJUSTMENT */}
          {activeTab === "points" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      placeholder="Buscar viajero por nombre, DNI o email..."
                      value={paxSearch}
                      onChange={(e) => setPaxSearch(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    Fórmula: {pointsConfig.pointsPerConfirmedTrip} pts/viaje · +
                    {pointsConfig.pointsPerPaidReservationBonus} pago total · +
                    {pointsConfig.welcomePoints} bienvenida
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-card overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/50 border-b border-border text-xs text-muted-foreground">
                        <tr>
                          <th className="text-left font-medium px-4 py-3">Viajero</th>
                          <th className="text-right font-medium px-4 py-3">Viajes conf.</th>
                          <th className="text-right font-medium px-4 py-3">Ganados</th>
                          <th className="text-right font-medium px-4 py-3">Canjeados</th>
                          <th className="text-right font-medium px-4 py-3">Disponibles</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {passengerPointsRows.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                              No se encontraron viajeros.
                            </td>
                          </tr>
                        ) : (
                          passengerPointsRows.map(({ passenger, summary }) => (
                            <tr
                              key={passenger.id}
                              className="hover:bg-muted/25 transition-colors cursor-pointer"
                              onClick={() => setAdjustPaxId(passenger.id)}
                            >
                              <td className="px-4 py-3">
                                <p className="font-medium text-foreground">
                                  {passenger.fullName || passenger.email || "Sin nombre"}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {passenger.dni ? `DNI ${passenger.dni}` : passenger.email || ""}
                                </p>
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums">
                                {summary.confirmedTripsCount}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                                {summary.totalEarned}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                                {summary.spentOnRaffles}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums font-bold text-primary">
                                {summary.availablePoints} pts
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Manual Points Adjustment Form */}
              <div className="rounded-xl border border-border bg-card p-5 space-y-4 h-fit">
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" />
                    Acreditar o ajustar puntos
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Sumá puntos bonus por referidos, reseñas o promociones especiales.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="adjust-pax">Viajero</Label>
                    <Select value={adjustPaxId} onValueChange={setAdjustPaxId}>
                      <SelectTrigger id="adjust-pax">
                        <SelectValue placeholder="Elegir viajero..." />
                      </SelectTrigger>
                      <SelectContent>
                        {passengers.slice(0, 150).map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.fullName || p.email} {p.dni ? `(${p.dni})` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="adjust-type">Movimiento</Label>
                      <Select
                        value={adjustType}
                        onValueChange={(v) => setAdjustType(v as "admin_bonus" | "admin_deduct")}
                      >
                        <SelectTrigger id="adjust-type">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="admin_bonus">Sumar bonus (+)</SelectItem>
                          <SelectItem value="admin_deduct">Descontar (-)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="adjust-pts">Cantidad pts</Label>
                      <Input
                        id="adjust-pts"
                        type="number"
                        min={1}
                        value={adjustAmount}
                        onChange={(e) => setAdjustAmount(Number(e.target.value) || 0)}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="adjust-reason">Motivo</Label>
                    <Input
                      id="adjust-reason"
                      placeholder="Ej. Bono por traer un amigo / Cumpleaños"
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                    />
                  </div>

                  <Button
                    type="button"
                    className="w-full"
                    onClick={handleAdjustPoints}
                    disabled={adjustingPoints || !adjustPaxId}
                  >
                    {adjustingPoints && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    Registrar movimiento
                  </Button>
                </div>

                {ledger.length > 0 && (
                  <div className="pt-4 border-t border-border space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground">
                      Últimos movimientos
                    </p>
                    <div className="space-y-2 max-h-56 overflow-y-auto">
                      {ledger.slice(0, 8).map((tx) => (
                        <div
                          key={tx.id}
                          className="flex items-start justify-between gap-2 text-xs py-1.5 border-b border-border/60 last:border-0"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-foreground truncate">
                              {tx.passengerName || "Viajero"}
                            </p>
                            <p className="text-muted-foreground truncate">{tx.reason}</p>
                          </div>
                          <span
                            className={cn(
                              "font-mono tabular-nums font-semibold shrink-0",
                              tx.points >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                            )}
                          >
                            {tx.points >= 0 ? `+${tx.points}` : tx.points}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Create / Edit Raffle Dialog */}
      <RaffleFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editingRaffle={editingRaffle}
        tours={tours}
        benefits={benefits}
        adminId={adminId}
        onSaved={loadAll}
      />

      {/* Travel Points Formula Dialog */}
      <PointsConfigDialog
        open={pointsConfigOpen}
        onOpenChange={setPointsConfigOpen}
        config={pointsConfig}
        adminId={adminId}
        onSaved={(next) => setPointsConfig(next)}
      />

      {/* Manual Chances Grant Dialog */}
      <Dialog open={grantDialogOpen} onOpenChange={setGrantDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Otorgar chances manuales</DialogTitle>
            <DialogDescription>
              Emití números únicos directamente a un viajero para "{selectedRaffle?.title}".
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="grant-pax">Viajero</Label>
              <Select value={grantPassengerId} onValueChange={setGrantPassengerId}>
                <SelectTrigger id="grant-pax">
                  <SelectValue placeholder="Seleccionar viajero..." />
                </SelectTrigger>
                <SelectContent>
                  {passengers.slice(0, 150).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.fullName || p.email} {p.dni ? `(${p.dni})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="grant-qty">Cantidad de números a asignar</Label>
              <Input
                id="grant-qty"
                type="number"
                min={1}
                max={50}
                value={grantQty}
                onChange={(e) => setGrantQty(Math.max(1, Number(e.target.value) || 1))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="grant-note">Motivo / Nota</Label>
              <Input
                id="grant-note"
                value={grantNote}
                onChange={(e) => setGrantNote(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setGrantDialogOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleGrantManualTickets}
              disabled={granting || !grantPassengerId}
            >
              {granting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Emitir números
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

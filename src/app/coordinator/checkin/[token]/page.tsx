"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertTriangle,
  Armchair,
  Bus,
  CheckCircle2,
  HeartPulse,
  Loader2,
  MapPin,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  UserX,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  computeRoundStats,
  isCoordinatorLinkValid,
  snapshotToScannerRows,
} from "@/lib/coordinator-checkin-utils";
import { formatDateAr, type ManifestPassengerRow } from "@/lib/ticket-checkin-utils";
import type { CoordinatorCheckinLink, CoordinatorCheckinRound } from "@/lib/types";

import { QrCheckinScanner } from "@/components/admin/qr-checkin-scanner";

type StatusFilter = "all" | "pending" | "boarded" | "absent";

export default function CoordinatorCheckinPage() {
  const params = useParams();
  const token = typeof params?.token === "string" ? params.token : "";

  const [link, setLink] = useState<CoordinatorCheckinLink | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState<"not_found" | "revoked" | "expired" | "network" | null>(null);

  const [activeRoundId, setActiveRoundId] = useState<string>("ida");
  const [stopFilter, setStopFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const [newRoundOpen, setNewRoundOpen] = useState(false);
  const [newRoundLabel, setNewRoundLabel] = useState("");
  const [creatingRound, setCreatingRound] = useState(false);

  const loadLink = useCallback(async () => {
    if (!token || !db) {
      setErrorState("not_found");
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const snap = await getDoc(doc(db, "coordinator_links", token));
      if (!snap.exists()) {
        setLink(null);
        setErrorState("not_found");
        return;
      }
      const data = { id: snap.id, ...snap.data() } as CoordinatorCheckinLink;
      const check = isCoordinatorLinkValid(data);
      if (!check.valid) {
        setLink(data);
        setErrorState(check.reason || "expired");
        return;
      }
      setLink(data);
      setErrorState(null);
      if (data.rounds?.length) {
        setActiveRoundId((prev) =>
          data.rounds.some((r) => r.id === prev) ? prev : data.rounds[0].id
        );
      }
    } catch {
      setErrorState("network");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadLink();
  }, [loadLink]);

  const activeRound = useMemo(() => {
    if (!link?.rounds?.length) return null;
    return link.rounds.find((r) => r.id === activeRoundId) || link.rounds[0];
  }, [link, activeRoundId]);

  const stats = useMemo(
    () => computeRoundStats(link?.passengersSnapshot || [], activeRound),
    [link, activeRound]
  );

  const boardingStops = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of link?.passengersSnapshot || []) {
      map.set(p.boardingPointName, (map.get(p.boardingPointName) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], "es"));
  }, [link]);

  const filteredPassengers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (link?.passengersSnapshot || []).filter((p) => {
      if (stopFilter !== "all" && p.boardingPointName !== stopFilter) return false;
      const st = activeRound?.checkins?.[p.key]?.status || "pending";
      if (statusFilter !== "all" && st !== statusFilter) return false;
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.dni.toLowerCase().includes(q) ||
        p.seatLabel.toLowerCase().includes(q) ||
        p.boardingPointName.toLowerCase().includes(q)
      );
    });
  }, [link, activeRound, stopFilter, statusFilter, searchQuery]);

  const scannerRows = useMemo(() => {
    if (!link || !activeRound) return [];
    return snapshotToScannerRows(link, activeRound);
  }, [link, activeRound]);

  const persistRounds = useCallback(
    async (nextRounds: CoordinatorCheckinRound[]) => {
      if (!db || !link) return;
      const nowIso = new Date().toISOString();
      setLink((prev) => (prev ? { ...prev, rounds: nextRounds, updatedAt: nowIso } : prev));
      await updateDoc(doc(db, "coordinator_links", link.id), {
        rounds: nextRounds,
        updatedAt: nowIso,
      });
    },
    [link]
  );

  const updatePassengersStatus = useCallback(
    async (
      keys: string[],
      nextStatus: "boarded" | "absent" | "pending",
      method: "qr" | "manual" = "manual"
    ) => {
      if (!link || !activeRound || keys.length === 0) return;
      const nowIso = new Date().toISOString();
      const nextRounds = link.rounds.map((r) => {
        if (r.id !== activeRound.id) return r;
        const nextCheckins = { ...(r.checkins || {}) };
        for (const k of keys) {
          if (nextStatus === "pending") {
            delete nextCheckins[k];
          } else {
            nextCheckins[k] = {
              status: nextStatus,
              checkedInAt: nowIso,
              method,
            };
          }
        }
        return { ...r, checkins: nextCheckins };
      });

      setSavingKey(keys[0]);
      try {
        await persistRounds(nextRounds);
      } catch (err) {
        console.error("Error guardando check-in del coordinador:", err);
      } finally {
        setSavingKey(null);
      }
    },
    [link, activeRound, persistRounds]
  );

  const handleScannerCheckIn = useCallback(
    async (
      targets: ManifestPassengerRow[],
      nextStatus: "boarded" | "absent" | "pending",
      method: "qr" | "manual"
    ) => {
      await updatePassengersStatus(
        targets.map((t) => t.key),
        nextStatus,
        method
      );
    },
    [updatePassengersStatus]
  );

  const handleCreateRound = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!link) return;
    const clean = newRoundLabel.trim();
    if (!clean) return;
    if (link.rounds.length >= 20) return;

    setCreatingRound(true);
    try {
      const nowIso = new Date().toISOString();
      const nextRound: CoordinatorCheckinRound = {
        id: `parada_${Date.now()}`,
        label: clean.slice(0, 48),
        type: "parada",
        createdAt: nowIso,
        checkins: {},
      };
      await persistRounds([...link.rounds, nextRound]);
      setActiveRoundId(nextRound.id);
      setNewRoundLabel("");
      setNewRoundOpen(false);
    } finally {
      setCreatingRound(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background p-6 text-center gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Cargando planilla de embarque...</p>
      </div>
    );
  }

  if (errorState || !link || !activeRound) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background p-6 text-center">
        <div className="max-w-sm w-full rounded-2xl border border-border bg-card p-6 space-y-3 shadow-sm">
          <ShieldAlert className="w-10 h-10 text-destructive mx-auto" />
          <h1 className="text-lg font-bold text-foreground">
            {errorState === "revoked"
              ? "Enlace desactivado"
              : errorState === "expired"
              ? "Enlace vencido"
              : errorState === "network"
              ? "Sin conexión"
              : "Enlace de check-in inválido"}
          </h1>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {errorState === "revoked"
              ? "La agencia desactivó este acceso temporal. Pedí un enlace nuevo si todavía estás en viaje."
              : errorState === "expired"
              ? "El período autorizado para este viaje finalizó automáticamente."
              : errorState === "network"
              ? "No pudimos conectarnos para cargar la lista de pasajeros."
              : "Este enlace no corresponde a ningún viaje activo."}
          </p>
          {errorState === "network" && (
            <Button size="sm" onClick={loadLink} className="mt-2">
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              Reintentar
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-24">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-md">
        <div className="max-w-2xl mx-auto px-4 py-3 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-primary flex items-center gap-1.5">
                <Bus className="w-3.5 h-3.5" />
                Control de Embarque · Coordinador
              </p>
              <h1 className="text-lg font-bold text-foreground truncate leading-tight mt-0.5">
                {link.tripDestination}
              </h1>
              <p className="text-xs text-muted-foreground tabular-nums">
                {formatDateAr(link.tripDateIso)} · {link.coordinatorName}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9 rounded-xl"
                onClick={loadLink}
                title="Actualizar lista"
              >
                <RefreshCw className="w-4 h-4" />
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-9 rounded-xl font-semibold gap-1.5"
                onClick={() => setScannerOpen(true)}
              >
                <QrCode className="w-4 h-4" />
                Escanear QR
              </Button>
            </div>
          </div>

          {/* Rounds Switcher: Ida / Vuelta / + Nueva verificación */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {link.rounds.map((r) => {
              const rStats = computeRoundStats(link.passengersSnapshot, r);
              const isSelected = r.id === activeRound.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setActiveRoundId(r.id)}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors tabular-nums",
                    isSelected
                      ? "bg-primary text-primary-foreground border-primary shadow-sm"
                      : "bg-card text-foreground border-border hover:bg-muted/50"
                  )}
                >
                  {r.label} ({rStats.boarded}/{rStats.total})
                </button>
              );
            })}
            {link.rounds.length < 20 && (
              <button
                type="button"
                onClick={() => setNewRoundOpen(true)}
                className="px-2.5 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap border border-dashed border-border text-muted-foreground hover:text-foreground hover:bg-muted/40 inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Nueva verificación
              </button>
            )}
          </div>

          {/* Live Headcount Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                Presentes: {stats.boarded} / {stats.total} ({stats.percent}%)
              </span>
              <span className="font-semibold text-foreground">
                Faltan: {stats.pending}
                {stats.absent > 0 ? ` · Ausentes: ${stats.absent}` : ""}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${stats.percent}%` }}
              />
            </div>
          </div>
        </div>
      </header>

      {/* Main List */}
      <main className="max-w-2xl mx-auto px-4 pt-4 space-y-3">
        {/* Search & Status Filters */}
        <div className="space-y-2">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nombre, DNI o butaca..."
              className="pl-9 h-10 rounded-xl bg-card"
            />
          </div>

          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-muted border border-border/60">
            {(
              [
                { id: "all" as const, label: `Todos (${stats.total})` },
                { id: "pending" as const, label: `Faltan (${stats.pending})` },
                { id: "boarded" as const, label: `OK (${stats.boarded})` },
                { id: "absent" as const, label: `Aus. (${stats.absent})` },
              ]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={cn(
                  "py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors tabular-nums",
                  statusFilter === tab.id
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {boardingStops.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setStopFilter("all")}
                className={cn(
                  "px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap border",
                  stopFilter === "all"
                    ? "bg-foreground text-background border-foreground"
                    : "bg-card text-muted-foreground border-border"
                )}
              >
                Todas las paradas
              </button>
              {boardingStops.map(([stopName, count]) => (
                <button
                  key={stopName}
                  type="button"
                  onClick={() => setStopFilter(stopName)}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap border tabular-nums",
                    stopFilter === stopName
                      ? "bg-foreground text-background border-foreground"
                      : "bg-card text-muted-foreground border-border"
                  )}
                >
                  {stopName} ({count})
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Passenger Cards */}
        {filteredPassengers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
            {statusFilter === "pending" && stats.pending === 0
              ? "¡Excelente! Todos los pasajeros están presentes en esta verificación."
              : "No hay pasajeros que coincidan con el filtro."}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredPassengers.map((p) => {
              const entry = activeRound.checkins?.[p.key];
              const isBoarded = entry?.status === "boarded";
              const isAbsent = entry?.status === "absent";
              const isBusy = savingKey === p.key;

              return (
                <div
                  key={p.key}
                  className={cn(
                    "rounded-xl border p-3.5 transition-colors bg-card",
                    isBoarded
                      ? "border-emerald-500/45 bg-emerald-500/[0.05]"
                      : isAbsent
                      ? "border-red-500/40 bg-red-500/[0.04]"
                      : "border-border"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="font-bold text-sm text-foreground leading-snug">
                        {p.fullName}
                        {p.isMinor && (
                          <span className="ml-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                            · Menor ({p.age}a)
                          </span>
                        )}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                        <span>DNI {p.dni}</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                          <Armchair className="w-3.5 h-3.5 text-primary" />
                          But. {p.seatLabel}
                          {p.unitLabel !== "—" ? ` (${p.unitLabel})` : ""}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {p.boardingPointName}
                        </span>
                      </div>

                      {(p.dietaryOrMedicalNotes || p.emergencyContactPhone) && (
                        <div className="pt-1.5 space-y-1 text-xs">
                          {p.dietaryOrMedicalNotes && (
                            <p className="text-amber-800 dark:text-amber-300 flex items-start gap-1.5 font-medium">
                              <HeartPulse className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-500" />
                              {p.dietaryOrMedicalNotes}
                            </p>
                          )}
                          {p.emergencyContactPhone && (
                            <a
                              href={`tel:${p.emergencyContactPhone}`}
                              className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
                            >
                              <Phone className="w-3 h-3" />
                              Emergencia: {p.emergencyContactName || "Contacto"} ({p.emergencyContactPhone})
                            </a>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant={isBoarded ? "default" : "outline"}
                        disabled={isBusy}
                        onClick={() =>
                          updatePassengersStatus(
                            [p.key],
                            isBoarded ? "pending" : "boarded",
                            "manual"
                          )
                        }
                        className={cn(
                          "h-10 px-3.5 rounded-xl text-xs font-semibold gap-1.5",
                          isBoarded && "bg-emerald-600 hover:bg-emerald-700 text-white"
                        )}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {isBoarded ? "Presente" : "Subió"}
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant={isAbsent ? "destructive" : "ghost"}
                        disabled={isBusy}
                        onClick={() =>
                          updatePassengersStatus(
                            [p.key],
                            isAbsent ? "pending" : "absent",
                            "manual"
                          )
                        }
                        className="h-10 w-10 rounded-xl"
                        title={isAbsent ? "Quitar ausente" : "Marcar ausente"}
                      >
                        <UserX className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {stats.pending > 0 && activeRound.type === "vuelta" && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Atención regreso: todavía faltan confirmar{" "}
              <strong>{stats.pending}</strong>{" "}
              {stats.pending === 1 ? "pasajero" : "pasajeros"} antes de emprender la vuelta.
            </span>
          </div>
        )}
      </main>

      {/* QR Scanner Modal */}
      {scannerOpen && (
        <QrCheckinScanner
          open={scannerOpen}
          onOpenChange={setScannerOpen}
          tripId={link.tripId}
          tripDestination={`${link.tripDestination} · ${activeRound.label}`}
          rows={scannerRows}
          onCheckInPassengers={handleScannerCheckIn}
        />
      )}

      {/* New Verification Round Modal */}
      <Dialog open={newRoundOpen} onOpenChange={setNewRoundOpen}>
        <DialogContent className="sm:max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base">Nueva lista de verificación</DialogTitle>
            <DialogDescription className="text-xs">
              Creá una ronda adicional para controlar al grupo en paradas, excursiones o regreso al hotel.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateRound} className="space-y-4">
            <Input
              value={newRoundLabel}
              onChange={(e) => setNewRoundLabel(e.target.value)}
              placeholder="Ej: Parada almuerzo / Excursión Cerro"
              maxLength={48}
              autoFocus
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setNewRoundOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" size="sm" disabled={creatingRound || !newRoundLabel.trim()}>
                {creatingRound && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                Crear verificación
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Armchair,
  Award,
  Bus,
  Check,
  HeartPulse,
  Loader2,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Users,
  Wallet,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { savePassenger } from "@/lib/firestore-services";
import { useToast } from "@/hooks/use-toast";
import { calculatePassengerAge, formatDateAr, toSafeDate } from "@/lib/ticket-checkin-utils";
import type { BoardingPoint, Passenger, Reservation, Tour } from "@/lib/types";

interface Passenger360DrawerProps {
  passenger: Passenger | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  allPassengers: Passenger[];
  reservations: Reservation[];
  tours: Tour[];
  boardingPoints: BoardingPoint[];
  onSelectPassenger?: (p: Passenger) => void;
  onPassengerUpdated?: (updated: Passenger) => void;
}

const SEAT_PREF_LABELS: Record<NonNullable<Passenger["seatPreference"]>, string> = {
  sin_preferencia: "Sin preferencia",
  ventana: "Ventana",
  pasillo: "Pasillo",
  planta_baja: "Planta baja",
  planta_alta: "Planta alta",
};

export function Passenger360Drawer({
  passenger,
  open,
  onOpenChange,
  allPassengers,
  reservations,
  tours,
  boardingPoints,
  onSelectPassenger,
  onPassengerUpdated,
}: Passenger360DrawerProps) {
  const { toast } = useToast();
  const [editingOps, setEditingOps] = useState(false);
  const [savingOps, setSavingOps] = useState(false);
  const [medicalNotes, setMedicalNotes] = useState("");
  const [seatPref, setSeatPref] = useState<NonNullable<Passenger["seatPreference"]>>("sin_preferencia");
  const [emergencyName, setEmergencyName] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [isRetired, setIsRetired] = useState(false);

  useEffect(() => {
    if (!passenger) return;
    setMedicalNotes(passenger.dietaryOrMedicalNotes || "");
    setSeatPref(passenger.seatPreference || "sin_preferencia");
    setEmergencyName(passenger.emergencyContactName || "");
    setEmergencyPhone(passenger.emergencyContactPhone || "");
    setIsRetired(Boolean(passenger.isRetired));
    setEditingOps(false);
  }, [passenger]);

  const tourMap = useMemo(() => new Map(tours.map((t) => [t.id, t])), [tours]);
  const bpMap = useMemo(() => new Map(boardingPoints.map((b) => [b.id, b])), [boardingPoints]);

  const passengerHistory = useMemo(() => {
    if (!passenger) return [];
    return reservations
      .filter((r) => (r.passengerIds || []).includes(passenger.id))
      .map((r) => {
        const tour = tourMap.get(r.tripId);
        const paid = (r.installments?.details || []).reduce(
          (sum, inst) => (inst.isPaid ? sum + (inst.amount || 0) : sum),
          0
        );
        const total = r.finalPrice || 0;
        const balance = r.paymentStatus === "Pagado" ? 0 : Math.max(0, total - paid);
        const dateObj = toSafeDate(tour?.date);
        return {
          reservation: r,
          tour,
          paid,
          total,
          balance,
          dateMs: dateObj ? dateObj.getTime() : 0,
        };
      })
      .sort((a, b) => b.dateMs - a.dateMs);
  }, [passenger, reservations, tourMap]);

  const familyMembers = useMemo(() => {
    if (!passenger?.family?.trim()) return [];
    const targetFam = passenger.family.trim().toLowerCase();
    return allPassengers.filter(
      (p) => p.id !== passenger.id && (p.family || "").trim().toLowerCase() === targetFam
    );
  }, [passenger, allPassengers]);

  const kpis = useMemo(() => {
    let totalPaid = 0;
    let totalBalance = 0;
    for (const h of passengerHistory) {
      totalPaid += h.paid;
      totalBalance += h.balance;
    }
    return {
      trips: passengerHistory.length,
      totalPaid,
      totalBalance,
      familyCount: familyMembers.length + (passenger ? 1 : 0),
    };
  }, [passengerHistory, familyMembers.length, passenger]);

  if (!passenger) return null;

  const age = calculatePassengerAge(passenger.dob);
  const boardingPointName = passenger.boardingPointId
    ? bpMap.get(passenger.boardingPointId)?.name || "Sin asignar"
    : "Sin asignar";
  const phoneDigits = (passenger.phone || "").replace(/\D/g, "");

  const handleSaveOperationalPrefs = async () => {
    setSavingOps(true);
    try {
      const updated: Passenger = {
        ...passenger,
        isRetired,
        dietaryOrMedicalNotes: medicalNotes.trim(),
        seatPreference: seatPref,
        emergencyContactName: emergencyName.trim(),
        emergencyContactPhone: emergencyPhone.trim(),
      };
      await savePassenger(updated, passenger.id);
      onPassengerUpdated?.(updated);
      setEditingOps(false);
      toast({
        title: "Ficha actualizada",
        description: "Preferencias médicas, butaca y emergencia guardadas.",
      });
    } catch {
      toast({
        title: "Error al guardar",
        description: "No se pudo actualizar la ficha del pasajero.",
        variant: "destructive",
      });
    } finally {
      setSavingOps(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto p-0">
        <div className="p-6 border-b border-border/70 bg-muted/20 space-y-3">
          <SheetHeader className="text-left space-y-1">
            <div className="flex items-start justify-between gap-2 pr-6">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-primary">
                  Ficha 360° del Pasajero
                </p>
                <SheetTitle className="text-xl font-bold leading-snug mt-0.5 flex items-center gap-2 flex-wrap">
                  <span>{passenger.fullName}</span>
                  {passenger.isRetired && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 border border-indigo-500/25 rounded px-2 py-0.5">
                      <Award className="w-3 h-3" />
                      Jubilado/a
                    </span>
                  )}
                </SheetTitle>
              </div>
              {phoneDigits && (
                <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5 shrink-0" asChild>
                  <a
                    href={`https://wa.me/${phoneDigits}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                    WhatsApp
                  </a>
                </Button>
              )}
            </div>
            <SheetDescription className="text-xs flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
              <span>DNI {passenger.dni || "—"}</span>
              {age !== null && <span>· {age} años ({formatDateAr(passenger.dob)})</span>}
              <span>· {passenger.phone || "Sin teléfono"}</span>
              <span className="inline-flex items-center gap-1">
                · <MapPin className="w-3 h-3" /> {boardingPointName}
              </span>
            </SheetDescription>
          </SheetHeader>

          {/* 4-KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            <div className="rounded-xl border border-border/70 bg-background p-2.5">
              <p className="text-[11px] text-muted-foreground">Viajes</p>
              <p className="text-lg font-bold tabular-nums text-foreground">{kpis.trips}</p>
            </div>
            <div className="rounded-xl border border-border/70 bg-background p-2.5">
              <p className="text-[11px] text-muted-foreground">Total abonado</p>
              <p className="text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400 truncate">
                ${kpis.totalPaid.toLocaleString("es-AR")}
              </p>
            </div>
            <div className="rounded-xl border border-border/70 bg-background p-2.5">
              <p className="text-[11px] text-muted-foreground">Saldo pend.</p>
              <p
                className={cn(
                  "text-base font-bold tabular-nums truncate",
                  kpis.totalBalance > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-foreground"
                )}
              >
                ${kpis.totalBalance.toLocaleString("es-AR")}
              </p>
            </div>
            <div className="rounded-xl border border-border/70 bg-background p-2.5">
              <p className="text-[11px] text-muted-foreground">Familia</p>
              <p className="text-lg font-bold tabular-nums text-foreground">{kpis.familyCount}</p>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Operational / Medical Alerts & Preferences (Inline Editable) */}
          <section className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <HeartPulse className="w-3.5 h-3.5 text-rose-500" />
                Salud, Preferencias y Emergencia
              </h3>
              {!editingOps ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs gap-1"
                  onClick={() => setEditingOps(true)}
                >
                  <Pencil className="w-3 h-3" />
                  Editar
                </Button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => setEditingOps(false)}
                    disabled={savingOps}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 px-2.5 text-xs gap-1"
                    onClick={handleSaveOperationalPrefs}
                    disabled={savingOps}
                  >
                    {savingOps ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Check className="w-3 h-3" />
                    )}
                    Guardar
                  </Button>
                </div>
              )}
            </div>

            {editingOps ? (
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/20 px-3 py-2">
                  <Label htmlFor="drawer-is-retired" className="text-xs font-medium cursor-pointer flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-indigo-600" />
                    Pasajero jubilado/a
                  </Label>
                  <Switch
                    id="drawer-is-retired"
                    checked={isRetired}
                    onCheckedChange={setIsRetired}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Notas médicas / alimentarias</Label>
                  <Textarea
                    value={medicalNotes}
                    onChange={(e) => setMedicalNotes(e.target.value)}
                    placeholder="Ej: Celíaco, hipertensión, requiere asiento planta baja..."
                    className="min-h-[68px] text-xs"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="space-y-1">
                    <Label className="text-xs">Preferencia butaca</Label>
                    <Select
                      value={seatPref}
                      onValueChange={(v) => setSeatPref(v as NonNullable<Passenger["seatPreference"]>)}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(SEAT_PREF_LABELS).map(([k, label]) => (
                          <SelectItem key={k} value={k}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Contacto emergencia</Label>
                    <Input
                      value={emergencyName}
                      onChange={(e) => setEmergencyName(e.target.value)}
                      placeholder="Nombre"
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Tel. emergencia</Label>
                    <Input
                      value={emergencyPhone}
                      onChange={(e) => setEmergencyPhone(e.target.value)}
                      placeholder="Teléfono"
                      className="h-8 text-xs tabular-nums"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                <div
                  className={cn(
                    "rounded-lg p-2.5 border",
                    passenger.dietaryOrMedicalNotes
                      ? "bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200 font-medium"
                      : "bg-muted/30 border-border/50 text-muted-foreground"
                  )}
                >
                  {passenger.dietaryOrMedicalNotes || "Sin alertas médicas ni alimentarias registradas."}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground pt-0.5">
                  <span className="inline-flex items-center gap-1.5">
                    <Armchair className="w-3.5 h-3.5 text-primary" />
                    Butaca:{" "}
                    <strong className="text-foreground">
                      {SEAT_PREF_LABELS[passenger.seatPreference || "sin_preferencia"]}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-primary" />
                    Emergencia:{" "}
                    <strong className="text-foreground">
                      {passenger.emergencyContactName || passenger.emergencyContactPhone
                        ? `${passenger.emergencyContactName || "Contacto"} (${passenger.emergencyContactPhone || "—"})`
                        : "Sin cargar"}
                    </strong>
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* Family Group */}
          {passenger.family && (
            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-primary" />
                Grupo Familiar · {passenger.family}
              </h3>
              {familyMembers.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Es el único integrante cargado en este grupo familiar.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {familyMembers.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => onSelectPassenger?.(member)}
                      className="text-left rounded-xl border border-border/70 bg-card hover:border-primary/50 hover:bg-muted/40 p-2.5 transition-colors"
                    >
                      <p className="text-xs font-semibold text-foreground truncate">
                        {member.fullName}
                      </p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        DNI {member.dni || "—"}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Full Trip & Payment History */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Bus className="w-3.5 h-3.5 text-primary" />
              Historial de Viajes y Pagos ({passengerHistory.length})
            </h3>
            {passengerHistory.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                Este pasajero todavía no figura en ninguna reserva registrada.
              </div>
            ) : (
              <div className="space-y-2">
                {passengerHistory.map(({ reservation: r, tour, paid, total, balance }) => {
                  const seats = (r.assignedSeats || []).map((s) => s.seatId).join(", ");
                  return (
                    <div
                      key={r.id}
                      className="rounded-xl border border-border/70 bg-card p-3 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground truncate">
                            {tour?.destination || "Viaje archivado / eliminado"}
                          </p>
                          <p className="text-[11px] text-muted-foreground tabular-nums">
                            {tour?.date ? formatDateAr(tour.date) : "—"} · {r.paxCount} pax ·{" "}
                            {r.status}
                            {seats ? ` · But. ${seats}` : ""}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "text-[11px] font-semibold shrink-0",
                            r.paymentStatus === "Pagado"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : r.paymentStatus === "Parcial"
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-rose-600 dark:text-rose-400"
                          )}
                        >
                          {r.paymentStatus}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-border/50 text-xs tabular-nums">
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <Wallet className="w-3 h-3" />
                          Total: <strong className="text-foreground">${total.toLocaleString("es-AR")}</strong>
                        </span>
                        <span className="text-muted-foreground">
                          Abonado:{" "}
                          <strong className="text-emerald-600 dark:text-emerald-400">
                            ${paid.toLocaleString("es-AR")}
                          </strong>
                          {balance > 0 && (
                            <span className="text-amber-600 dark:text-amber-400 ml-2">
                              (Saldo ${balance.toLocaleString("es-AR")})
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}

"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Armchair,
  ArrowRight,
  Award,
  BedDouble,
  Bus,
  Calculator,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  MapPin,
  Plane,
  ShieldCheck,
  Ship,
  Sparkles,
  Star,
  Tag,
  Trash2,
  UserPlus,
  Users,
  Utensils,
} from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchableSelect } from "@/components/searchable-select";
import { SeatSelector } from "@/components/booking/seat-selector";
import { DatePicker } from "@/components/ui/date-picker";
import { cn, generateDisplayID } from "@/lib/utils";
import type {
  BoardingPoint,
  LayoutCategory,
  LayoutItemType,
  Passenger,
  PaymentMethod,
  Pension,
  Reservation,
  RoomType,
  SeatLocationPreference,
  Seller,
  Tour,
  TransportUnit,
} from "@/lib/types";
import {
  computeReservationFinancialSummary,
  distributeInstallmentsEvenly,
  formatMoney,
  formatReservationDate,
  parseFirestoreDate,
  resolvePassengerReservationInfo,
} from "@/lib/reservation-utils";

export type ActiveTransportUnitInfo = {
  unitNumber: number;
  category: LayoutCategory;
  type: LayoutItemType;
} | null;

type ManageTab = "passengers" | "seats" | "payments" | "services";

export interface ReservationManageDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  reservation: Reservation | null;
  tour: Tour | null;
  passengers: Passenger[];
  allReservations: Reservation[];
  sellers: Seller[];
  boardingPoints: BoardingPoint[];
  pensions: Pension[];
  roomTypes: RoomType[];
  activeUnit: ActiveTransportUnitInfo;
  onActiveUnitChange: (unit: ActiveTransportUnitInfo) => void;
  onChangeReservation: (updater: (prev: Reservation) => Reservation) => void;
  onUpdatePassengerBoardingPoint: (passengerId: string, boardingPointId: string) => void | Promise<void>;
  onUpdatePassengerSeatType: (passengerId: string, seatType: SeatLocationPreference) => void | Promise<void>;
  onTogglePassengerRetired?: (passengerId: string, isRetired: boolean) => void | Promise<void>;
  onSetPrincipal: (passengerId: string) => void;
  onRemovePassenger: (passengerId: string) => void;
  onAddPassenger: (passengerId: string) => void;
  onOpenNewPassengerForm: () => void;
  onAssignment: (
    reservationId: string,
    assignmentId: string,
    unitNumber: number,
    type: "seat" | "cabin"
  ) => void;
  getOccupiedForTour: (
    tourId: string,
    unitNumber: number,
    currentReservationId: string
  ) => { occupiedSeats: string[]; occupiedCabins: string[] };
  onSave: () => void | Promise<void>;
  onDelete: (reservationId: string) => void | Promise<void>;
  isSaving?: boolean;
}

const categoryIcons: Record<LayoutCategory, React.ElementType> = {
  vehicles: Bus,
  airplanes: Plane,
  cruises: Ship,
};

function getTransportIdentifier(unit: TransportUnit) {
  return `${unit.category}_${unit.type}_${unit.id}`;
}

export function ReservationManageDialog({
  isOpen,
  onOpenChange,
  reservation,
  tour,
  passengers,
  allReservations,
  sellers,
  boardingPoints,
  pensions,
  roomTypes,
  activeUnit,
  onActiveUnitChange,
  onChangeReservation,
  onUpdatePassengerBoardingPoint,
  onUpdatePassengerSeatType,
  onTogglePassengerRetired,
  onSetPrincipal,
  onRemovePassenger,
  onAddPassenger,
  onOpenNewPassengerForm,
  onAssignment,
  getOccupiedForTour,
  onSave,
  onDelete,
  isSaving = false,
}: ReservationManageDialogProps) {
  const [activeTab, setActiveTab] = useState<ManageTab>("passengers");
  const [localInstallmentCount, setLocalInstallmentCount] = useState<string>("1");

  useEffect(() => {
    if (isOpen) {
      setActiveTab("passengers");
    }
  }, [isOpen, reservation?.id]);

  useEffect(() => {
    if (isOpen && reservation) {
      const count =
        reservation.installments?.count ??
        reservation.installments?.details?.length ??
        1;
      setLocalInstallmentCount(String(count));
    }
  }, [isOpen, reservation?.id, reservation?.installments?.count]);

  const orderedPassengers = useMemo(() => {
    if (!reservation) return [];
    return (reservation.passengerIds || [])
      .map((id) => passengers.find((p) => p.id === id))
      .filter((p): p is Passenger => !!p);
  }, [reservation, passengers]);

  const passengerInfos = useMemo(() => {
    if (!reservation || !tour) return [];
    return orderedPassengers.map((p, idx) =>
      resolvePassengerReservationInfo(p, idx, reservation, tour, boardingPoints)
    );
  }, [orderedPassengers, reservation, tour, boardingPoints]);

  const financial = useMemo(() => {
    if (!reservation || !tour) return null;
    return computeReservationFinancialSummary(reservation, orderedPassengers, tour);
  }, [reservation, orderedPassengers, tour]);

  const availablePassengersForAdding = useMemo(() => {
    if (!reservation || !tour) return [];
    return passengers.filter(
      (p) =>
        !reservation.passengerIds.includes(p.id) &&
        !allReservations.some(
          (r) =>
            r.tripId === tour.id &&
            r.id !== reservation.id &&
            r.passengerIds.includes(p.id)
        )
    );
  }, [passengers, reservation, tour, allReservations]);

  const sellerOptions = useMemo(
    () =>
      sellers.map((s) => ({
        value: s.id,
        label: s.name,
        keywords: [s.dni],
      })),
    [sellers]
  );

  const unitList = tour?.transportUnits || [];
  const mainPassenger = orderedPassengers[0];
  const displayId =
    reservation && tour
      ? generateDisplayID("R", reservation, tour, mainPassenger)
      : "";

  const installments = reservation?.installments || {
    count: 1,
    details: [{ amount: reservation?.finalPrice || 0, isPaid: false }],
  };

  const allInsured =
    orderedPassengers.length > 0 &&
    orderedPassengers.every((p) =>
      (reservation?.insuredPassengerIds || []).includes(p.id)
    );

  const handleToggleAllInsurance = () => {
    if (!reservation) return;
    onChangeReservation((prev) => ({
      ...prev,
      insuredPassengerIds: allInsured ? [] : orderedPassengers.map((p) => p.id),
    }));
  };

  const handleTogglePassengerInsurance = (passengerId: string, checked: boolean) => {
    onChangeReservation((prev) => {
      const current = prev.insuredPassengerIds || [];
      const next = checked
        ? Array.from(new Set([...current, passengerId]))
        : current.filter((id) => id !== passengerId);
      return { ...prev, insuredPassengerIds: next };
    });
  };

  const applyInstallmentCount = (rawValue?: string) => {
    const parsed = Math.max(1, Math.min(36, parseInt(rawValue ?? localInstallmentCount, 10) || 1));
    setLocalInstallmentCount(String(parsed));
    onChangeReservation((prev) => {
      const prevInst = prev.installments || { count: 1, details: [] };
      const nextDetails = Array.from({ length: parsed }, (_, i) => {
        return prevInst.details[i] || { amount: 0, isPaid: false };
      });
      return {
        ...prev,
        installments: { count: parsed, details: nextDetails },
      };
    });
  };

  const handleDistributeBalanceEvenly = () => {
    if (!reservation || !financial) return;
    const count = Math.max(1, Math.min(36, parseInt(localInstallmentCount, 10) || installments.count || 1));
    setLocalInstallmentCount(String(count));
    const distributed = distributeInstallmentsEvenly(
      financial.calculatedPrice,
      count,
      installments.details
    );
    onChangeReservation((prev) => ({
      ...prev,
      installments: { count, details: distributed },
    }));
  };

  const statusColorClass =
    financial?.statusTone === "paid"
      ? "bg-emerald-500"
      : financial?.statusTone === "partial"
      ? "bg-amber-500"
      : financial?.statusTone === "free"
      ? "bg-muted-foreground"
      : "bg-rose-500";

  const tabs: Array<{
    id: ManageTab;
    label: string;
    mobileLabel: string;
    icon: React.ElementType;
    meta?: string;
  }> = [
    {
      id: "passengers",
      label: "Pasajeros",
      mobileLabel: "Pasajeros",
      icon: Users,
      meta: reservation ? String(reservation.paxCount) : "0",
    },
    {
      id: "seats",
      label: "Lugares / Asientos",
      mobileLabel: "Lugares",
      icon: Armchair,
      meta:
        reservation && financial
          ? `${financial.assignedLocationsCount}/${reservation.paxCount}`
          : "0/0",
    },
    {
      id: "payments",
      label: "Pagos y Cuotas",
      mobileLabel: "Pagos",
      icon: CreditCard,
      meta: financial
        ? `${financial.paidInstallmentsCount}/${financial.totalInstallmentsCount}`
        : "0/0",
    },
    {
      id: "services",
      label: "Venta y Servicios",
      mobileLabel: "Servicios",
      icon: Tag,
    },
  ];

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-screen h-[100dvh] max-w-none rounded-none sm:w-[95vw] sm:max-w-6xl sm:h-[90vh] sm:rounded-2xl p-0 gap-0 flex flex-col overflow-hidden"
      >
        {reservation && tour && financial ? (
          <>
            {/* Sticky Header */}
            <DialogHeader className="px-4 sm:px-6 pt-4 pb-3 pr-12 border-b border-border/70 bg-muted/25 shrink-0 text-left space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <DialogTitle className="text-base sm:text-lg font-bold tracking-tight">
                      Gestionar Reserva
                    </DialogTitle>
                    <span className="font-mono text-xs text-muted-foreground tabular-nums px-2 py-0.5 rounded-md bg-background border border-border/70">
                      {displayId}
                    </span>
                  </div>
                  <DialogDescription className="text-xs sm:text-sm text-muted-foreground mt-0.5 truncate">
                    <span className="font-semibold text-foreground">{reservation.passenger}</span>
                    {" · "}
                    <span>{tour.destination}</span>
                    {" · "}
                    <span className="tabular-nums">{formatReservationDate(tour.date)}</span>
                  </DialogDescription>
                </div>
              </div>

              {/* Compact Live KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 pt-1">
                <div className="rounded-lg border border-border/65 bg-background px-3 py-2">
                  <p className="text-[11px] text-muted-foreground">Pasajeros</p>
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {reservation.paxCount} {reservation.paxCount === 1 ? "pasajero" : "pasajeros"}
                  </p>
                </div>
                <div className="rounded-lg border border-border/65 bg-background px-3 py-2">
                  <p className="text-[11px] text-muted-foreground">Lugares asignados</p>
                  <p
                    className={cn(
                      "text-sm font-bold tabular-nums",
                      financial.assignedLocationsCount >= reservation.paxCount
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-amber-700 dark:text-amber-400"
                    )}
                  >
                    {financial.assignedLocationsCount} / {reservation.paxCount}
                  </p>
                </div>
                <div className="rounded-lg border border-border/65 bg-background px-3 py-2">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Pagado</span>
                    <span className="tabular-nums font-medium">{financial.paymentProgressPct}%</span>
                  </div>
                  <p className="text-sm font-bold text-foreground tabular-nums truncate">
                    {formatMoney(financial.paidAmount, financial.currency)}
                  </p>
                  <div className="mt-1 h-1 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className={cn("h-full rounded-full transition-all", statusColorClass)}
                      style={{ width: `${financial.paymentProgressPct}%` }}
                    />
                  </div>
                </div>
                <div className="rounded-lg border border-border/65 bg-background px-3 py-2">
                  <p className="text-[11px] text-muted-foreground">Saldo pendiente</p>
                  <p
                    className={cn(
                      "text-sm font-bold tabular-nums truncate",
                      financial.balance <= 0
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-foreground"
                    )}
                  >
                    {formatMoney(financial.balance, financial.currency)}
                  </p>
                </div>
              </div>
            </DialogHeader>

            {/* 4-Tab Navigation */}
            <div
              role="tablist"
              aria-label="Secciones de la reserva"
              className="flex items-center gap-1.5 px-4 sm:px-6 py-2 border-b border-border/60 bg-background shrink-0 overflow-x-auto"
            >
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "inline-flex items-center gap-1.5 px-2.5 sm:px-4 h-9 sm:h-10 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors border",
                      isActive
                        ? "bg-primary text-primary-foreground border-primary shadow-sm"
                        : "bg-transparent text-muted-foreground border-transparent hover:bg-muted/60 hover:text-foreground"
                    )}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">{tab.label}</span>
                    <span className="sm:hidden">{tab.mobileLabel}</span>
                    {tab.meta !== undefined && (
                      <span
                        className={cn(
                          "ml-0.5 text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md",
                          isActive
                            ? "bg-white/20 text-primary-foreground"
                            : "bg-muted text-muted-foreground"
                        )}
                      >
                        {tab.meta}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Tab Workspace Body */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5 bg-muted/10">
              {/* TAB 1: PASAJEROS */}
              {activeTab === "passengers" && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-foreground">
                        Pasajeros en la reserva ({orderedPassengers.length})
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Configurá titular, preferencia de butaca, punto de embarque y seguro médico por cada pasajero.
                      </p>
                    </div>
                    {orderedPassengers.length > 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9 rounded-xl text-xs"
                        onClick={handleToggleAllInsurance}
                      >
                        <ShieldCheck className="w-3.5 h-3.5 mr-1.5 text-emerald-600 dark:text-emerald-400" />
                        {allInsured ? "Quitar seguro a todos" : "Asegurar a todos"}
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                    {passengerInfos.map((info) => {
                      const p = info.passenger;
                      const selectedBoardingPointId = info.resolvedBoardingPointId || "none";
                      return (
                        <div
                          key={p.id}
                          className={cn(
                            "rounded-xl border bg-background p-4 space-y-3.5",
                            info.isPrincipal ? "border-primary/45" : "border-border/75"
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0">
                              {info.isPrincipal ? (
                                <span
                                  className="h-9 w-9 rounded-lg bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0"
                                  title="Pasajero titular"
                                >
                                  <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
                                </span>
                              ) : (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-9 w-9 rounded-lg border border-border/60 shrink-0"
                                  onClick={() => onSetPrincipal(p.id)}
                                  title={`Hacer titular a ${p.fullName}`}
                                  aria-label={`Hacer titular a ${p.fullName}`}
                                >
                                  <Star className="w-4 h-4 text-muted-foreground hover:text-amber-500" />
                                </Button>
                              )}
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <p className="font-semibold text-sm sm:text-[15px] text-foreground truncate">
                                    {p.fullName}
                                  </p>
                                  {info.isPrincipal && (
                                    <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                      Titular
                                    </span>
                                  )}
                                  {info.isRetired && (
                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 border border-indigo-500/25 rounded px-1.5 py-0.5">
                                      Jubilado
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
                                  DNI {info.dni}
                                  {info.age !== null ? ` · ${info.age} años` : ""}
                                  {info.family ? ` · ${info.family}` : ""}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-start gap-1.5 shrink-0">
                              <div className="text-right pr-1">
                                <p className="text-sm font-bold tabular-nums text-foreground">
                                  {formatMoney(info.individualPrice, financial.currency)}
                                </p>
                                <p className="text-[11px] text-muted-foreground leading-tight max-w-[140px] sm:max-w-[175px]">
                                  {info.tierName}
                                </p>
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-9 w-9 rounded-lg text-destructive hover:bg-destructive/10 shrink-0"
                                onClick={() => onRemovePassenger(p.id)}
                                aria-label={`Quitar a ${p.fullName} de la reserva`}
                                title="Quitar de la reserva"
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-muted/40 border border-border/50 text-xs">
                            <span className="flex items-center gap-1.5 text-muted-foreground">
                              <Armchair className="w-3.5 h-3.5 text-primary shrink-0" />
                              Lugar asignado:
                              <strong
                                className={cn(
                                  "tabular-nums",
                                  info.assignedLocationLabel
                                    ? "text-foreground"
                                    : "text-muted-foreground font-medium"
                                )}
                              >
                                {info.assignedLocationLabel || "Sin asignar"}
                              </strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveTab("seats")}
                              className="inline-flex items-center gap-1 text-primary font-semibold hover:underline shrink-0"
                            >
                              <span>{info.assignedLocationLabel ? "Ver mapa" : "Asignar"}</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                              <Label className="text-xs text-muted-foreground flex items-center gap-1.5">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: info.seatPreferenceMeta.hexColor }}
                                />
                                Preferencia de butaca
                              </Label>
                              <Select
                                value={info.seatPreference}
                                onValueChange={(val: SeatLocationPreference) =>
                                  onUpdatePassengerSeatType(p.id, val)
                                }
                              >
                                <SelectTrigger className="h-10 text-xs rounded-lg">
                                  <SelectValue placeholder="Ubicación / Butaca" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="sin_preferencia">Sin preferencia</SelectItem>
                                  <SelectItem value="cama">Butaca Cama</SelectItem>
                                  <SelectItem value="panoramica">Panorámica</SelectItem>
                                  <SelectItem value="cafetera">Cafetera</SelectItem>
                                  <SelectItem value="semicama">Butaca Semicama</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>

                            <div className="space-y-1.5">
                              <Label className="text-xs text-muted-foreground flex items-center gap-1.5">
                                <MapPin className="w-3.5 h-3.5 shrink-0" />
                                Punto de embarque
                              </Label>
                              <Select
                                value={selectedBoardingPointId}
                                onValueChange={(val) =>
                                  onUpdatePassengerBoardingPoint(p.id, val)
                                }
                              >
                                <SelectTrigger className="h-10 text-xs rounded-lg">
                                  <SelectValue placeholder="Sin embarque asignado" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="none">Sin embarque asignado</SelectItem>
                                  {boardingPoints.map((bp) => (
                                    <SelectItem key={bp.id} value={bp.id}>
                                      {bp.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <label
                              htmlFor={`pax-insure-${p.id}`}
                              className={cn(
                                "flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border cursor-pointer transition-colors",
                                info.isInsured
                                  ? "border-emerald-500/40 bg-emerald-500/10"
                                  : "border-border/60 bg-muted/20 hover:bg-muted/40"
                              )}
                            >
                              <span className="flex items-center gap-2 text-xs font-medium text-foreground">
                                <Checkbox
                                  id={`pax-insure-${p.id}`}
                                  checked={info.isInsured}
                                  onCheckedChange={(checked) =>
                                    handleTogglePassengerInsurance(p.id, !!checked)
                                  }
                                />
                                <span>Seguro médico incluido</span>
                              </span>
                              <ShieldCheck
                                className={cn(
                                  "w-4 h-4 shrink-0",
                                  info.isInsured
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-muted-foreground/50"
                                )}
                              />
                            </label>

                            {onTogglePassengerRetired && (
                              <label
                                htmlFor={`pax-retired-${p.id}`}
                                className={cn(
                                  "flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border cursor-pointer transition-colors",
                                  info.isRetired
                                    ? "border-indigo-500/40 bg-indigo-500/10"
                                    : "border-border/60 bg-muted/20 hover:bg-muted/40"
                                )}
                              >
                                <span className="flex items-center gap-2 text-xs font-medium text-foreground">
                                  <Checkbox
                                    id={`pax-retired-${p.id}`}
                                    checked={info.isRetired}
                                    onCheckedChange={(checked) =>
                                      onTogglePassengerRetired(p.id, !!checked)
                                    }
                                  />
                                  <span>Pasajero jubilado/a</span>
                                </span>
                                <Award
                                  className={cn(
                                    "w-4 h-4 shrink-0",
                                    info.isRetired
                                      ? "text-indigo-600 dark:text-indigo-400"
                                      : "text-muted-foreground/50"
                                  )}
                                />
                              </label>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="rounded-xl border border-dashed border-border bg-background p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <UserPlus className="w-4 h-4 text-primary" />
                      <h4 className="text-sm font-semibold text-foreground">
                        Añadir Pasajero a la Reserva
                      </h4>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-8 space-y-1.5">
                        <Label className="text-xs text-muted-foreground">
                          Buscar en pasajeros existentes
                        </Label>
                        <SearchableSelect
                          options={availablePassengersForAdding.map((p) => ({
                            value: p.id,
                            label: `${p.fullName} (${p.dni})`,
                            keywords: [p.dni],
                          }))}
                          value=""
                          onChange={onAddPassenger}
                          placeholder="Buscar por nombre o DNI..."
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <Button
                          type="button"
                          variant="outline"
                          className="w-full h-10 rounded-xl"
                          onClick={onOpenNewPassengerForm}
                        >
                          <UserPlus className="mr-2 h-4 w-4" />
                          Crear Nuevo Pasajero
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: LUGARES / ASIENTOS */}
              {activeTab === "seats" && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <div className="lg:col-span-4 space-y-4">
                    <div className="rounded-xl border border-border/75 bg-background p-4 space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                          <Armchair className="w-4 h-4 text-primary" />
                          Asignación ({financial.assignedLocationsCount}/{reservation.paxCount})
                        </h3>
                        {financial.assignedLocationsCount >= reservation.paxCount ? (
                          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            Completo
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                            Faltan {reservation.paxCount - financial.assignedLocationsCount}
                          </span>
                        )}
                      </div>

                      {activeUnit && unitList.length > 1 && (
                        <div className="space-y-1.5 pt-1 border-t border-border/50">
                          <Label className="text-xs text-muted-foreground">Unidad de transporte</Label>
                          <Select
                            value={
                              activeUnit && unitList.find((b) => b.id === activeUnit.unitNumber)
                                ? getTransportIdentifier(
                                    unitList.find((b) => b.id === activeUnit.unitNumber)!
                                  )
                                : ""
                            }
                            onValueChange={(val) => {
                              const selectedUnit = unitList.find(
                                (b) => getTransportIdentifier(b) === val
                              );
                              if (selectedUnit) {
                                onActiveUnitChange({
                                  unitNumber: selectedUnit.id,
                                  category: selectedUnit.category,
                                  type: selectedUnit.type,
                                });
                              }
                            }}
                          >
                            <SelectTrigger className="h-10 rounded-lg">
                              <SelectValue placeholder="Seleccionar unidad" />
                            </SelectTrigger>
                            <SelectContent>
                              {unitList.map((unit) => {
                                const Icon = categoryIcons[unit.category];
                                return (
                                  <SelectItem key={unit.id} value={getTransportIdentifier(unit)}>
                                    <div className="flex items-center gap-2">
                                      <Icon className="w-4 h-4 text-muted-foreground" />
                                      <span>
                                        {unit.type} (Unidad {unit.id})
                                      </span>
                                    </div>
                                  </SelectItem>
                                );
                              })}
                            </SelectContent>
                          </Select>
                        </div>
                      )}

                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-muted-foreground">
                          Preferencias y lugares por pasajero
                        </p>
                        {passengerInfos.map((info) => (
                          <div
                            key={info.passenger.id}
                            className="rounded-lg border border-border/60 bg-muted/25 p-2.5 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-foreground truncate flex items-center gap-1.5">
                                {info.isPrincipal && (
                                  <Star className="w-3 h-3 text-amber-500 fill-amber-400 shrink-0" />
                                )}
                                <span className="truncate">
                                  {info.index + 1}. {info.fullName}
                                </span>
                              </span>
                              <span
                                className={cn(
                                  "text-xs font-bold tabular-nums shrink-0",
                                  info.assignedLocationLabel
                                    ? "text-primary"
                                    : "text-muted-foreground"
                                )}
                              >
                                {info.assignedLocationLabel || "Sin asignar"}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                              <span className="inline-flex items-center gap-1.5 truncate">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: info.seatPreferenceMeta.hexColor }}
                                />
                                <span className="truncate">{info.seatPreferenceMeta.label}</span>
                              </span>
                              {info.resolvedBoardingPointName && (
                                <span className="truncate max-w-[120px]">
                                  {info.resolvedBoardingPointName}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      <p className="text-[11px] text-muted-foreground leading-relaxed pt-1 border-t border-border/50">
                        Tocá una butaca libre en el mapa para asignarla, o tocá una seleccionada para liberarla.
                      </p>
                    </div>
                  </div>

                  <div className="lg:col-span-8 rounded-xl border border-border/75 bg-background p-3 sm:p-4 overflow-x-auto">
                    {activeUnit ? (
                      <SeatSelector
                        category={activeUnit.category}
                        layoutType={activeUnit.type}
                        occupiedSeats={
                          getOccupiedForTour(
                            reservation.tripId,
                            activeUnit.unitNumber,
                            reservation.id
                          ).occupiedSeats
                        }
                        occupiedCabins={
                          getOccupiedForTour(
                            reservation.tripId,
                            activeUnit.unitNumber,
                            reservation.id
                          ).occupiedCabins
                        }
                        selectedSeats={(reservation.assignedSeats || [])
                          .filter((s) => s.unit === activeUnit.unitNumber)
                          .map((s) => String(s.seatId))}
                        selectedCabins={(reservation.assignedCabins || [])
                          .filter((c) => c.unit === activeUnit.unitNumber)
                          .map((c) => String(c.cabinId))}
                        onAssignment={(id, type) =>
                          onAssignment(
                            reservation.id,
                            id,
                            activeUnit.unitNumber,
                            type as "seat" | "cabin"
                          )
                        }
                        maxAssignments={reservation.paxCount}
                      />
                    ) : (
                      <div className="py-12 text-center text-sm text-muted-foreground">
                        Este viaje todavía no tiene una unidad de transporte asignada.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: PAGOS Y CUOTAS */}
              {activeTab === "payments" && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <div className="rounded-xl border border-border/75 bg-background p-4 space-y-2">
                      <Label
                        htmlFor="manage-total-price"
                        className="text-xs font-semibold text-muted-foreground flex items-center justify-between"
                      >
                        <span>Precio Final</span>
                        <span className="tabular-nums font-normal">
                          Tarifas: {formatMoney(financial.calculatedPrice, financial.currency)}
                        </span>
                      </Label>
                      <Input
                        id="manage-total-price"
                        type="number"
                        className="h-10 font-mono text-base font-bold tabular-nums rounded-lg"
                        value={reservation.finalPrice || ""}
                        onChange={(e) =>
                          onChangeReservation((prev) => ({
                            ...prev,
                            finalPrice:
                              e.target.value === "" ? 0 : parseFloat(e.target.value) || 0,
                          }))
                        }
                      />
                      <p className="text-[11px] text-muted-foreground">
                        Al guardar se sincroniza con la suma de las tarifas de los pasajeros.
                      </p>
                    </div>

                    <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 flex flex-col justify-between">
                      <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                        Total Pagado
                      </p>
                      <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                        {formatMoney(financial.paidAmount, financial.currency)}
                      </p>
                      <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80 mt-1 tabular-nums">
                        {financial.paidInstallmentsCount} de {financial.totalInstallmentsCount}{" "}
                        {financial.totalInstallmentsCount === 1 ? "cuota pagada" : "cuotas pagadas"}
                      </p>
                    </div>

                    <div className="rounded-xl border border-border/75 bg-background p-4 flex flex-col justify-between">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold text-muted-foreground">
                          Saldo Pendiente
                        </p>
                        <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                          {financial.paymentProgressPct}%
                        </span>
                      </div>
                      <p
                        className={cn(
                          "text-2xl font-bold tabular-nums mt-1",
                          financial.balance <= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-foreground"
                        )}
                      >
                        {formatMoney(financial.balance, financial.currency)}
                      </p>
                      <div className="mt-2 h-2 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className={cn("h-full rounded-full transition-all", statusColorClass)}
                          style={{ width: `${financial.paymentProgressPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/75 bg-background p-4 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-3 border-b border-border/55">
                      <div className="flex items-end gap-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="manage-installments-count" className="text-xs">
                            Cantidad de Cuotas
                          </Label>
                          <Input
                            id="manage-installments-count"
                            type="number"
                            min={1}
                            max={36}
                            className="w-28 h-10 tabular-nums rounded-lg"
                            value={localInstallmentCount}
                            onChange={(e) => setLocalInstallmentCount(e.target.value)}
                            onBlur={() => applyInstallmentCount()}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") applyInstallmentCount();
                            }}
                          />
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          className="h-10 rounded-lg"
                          onClick={() => applyInstallmentCount()}
                        >
                          Aplicar
                        </Button>
                      </div>

                      <Button
                        type="button"
                        variant="secondary"
                        className="h-10 rounded-xl"
                        onClick={handleDistributeBalanceEvenly}
                      >
                        <Calculator className="w-4 h-4 mr-2" />
                        Distribuir saldo en cuotas
                      </Button>
                    </div>

                    <div className="space-y-2.5">
                      {installments.details.map((inst, index) => {
                        const paidAtDate = parseFirestoreDate(inst.paidAt) || undefined;
                        return (
                          <div
                            key={index}
                            className={cn(
                              "rounded-xl border p-3 sm:p-3.5 transition-colors space-y-3",
                              inst.isPaid
                                ? "border-emerald-500/40 bg-emerald-500/10"
                                : "border-border/70 bg-muted/20"
                            )}
                          >
                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
                              <div className="flex items-center gap-2 min-w-[96px]">
                                {inst.isPaid ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                ) : (
                                  <Clock className="w-4 h-4 text-muted-foreground shrink-0" />
                                )}
                                <span className="text-sm font-semibold text-foreground">
                                  Cuota {index + 1}
                                </span>
                              </div>

                              <div className="relative flex-1 min-w-[140px]">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-mono">
                                  $
                                </span>
                                <Input
                                  type="number"
                                  aria-label={`Monto cuota ${index + 1}`}
                                  className="pl-7 h-10 bg-background font-mono tabular-nums rounded-lg"
                                  value={inst.amount || ""}
                                  onChange={(e) => {
                                    const nextVal =
                                      e.target.value === ""
                                        ? 0
                                        : parseFloat(e.target.value) || 0;
                                    onChangeReservation((prev) => {
                                      const prevInst = prev.installments || installments;
                                      const nextDetails = prevInst.details.map((item, i) =>
                                        i === index ? { ...item, amount: nextVal } : item
                                      );
                                      return {
                                        ...prev,
                                        installments: { ...prevInst, details: nextDetails },
                                      };
                                    });
                                  }}
                                />
                              </div>

                              <label
                                htmlFor={`inst-paid-${index}`}
                                className="inline-flex items-center gap-2 h-10 px-3 rounded-lg border border-border/60 bg-background cursor-pointer shrink-0 select-none"
                              >
                                <Checkbox
                                  id={`inst-paid-${index}`}
                                  checked={inst.isPaid}
                                  onCheckedChange={(checked) => {
                                    const isNowPaid = !!checked;
                                    onChangeReservation((prev) => {
                                      const prevInst = prev.installments || installments;
                                      const nextDetails = prevInst.details.map((item, i) => {
                                        if (i !== index) return item;
                                        return {
                                          ...item,
                                          isPaid: isNowPaid,
                                          paidAt:
                                            isNowPaid && !item.paidAt
                                              ? new Date()
                                              : item.paidAt,
                                        };
                                      });
                                      return {
                                        ...prev,
                                        installments: { ...prevInst, details: nextDetails },
                                      };
                                    });
                                  }}
                                />
                                <span className="text-xs font-semibold text-foreground">
                                  Pagada
                                </span>
                              </label>
                            </div>

                            {inst.isPaid && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-emerald-500/25">
                                <div className="space-y-1">
                                  <Label className="text-[11px] text-muted-foreground">
                                    Método de pago
                                  </Label>
                                  <Select
                                    value={inst.paymentMethod}
                                    onValueChange={(method: PaymentMethod) => {
                                      onChangeReservation((prev) => {
                                        const prevInst = prev.installments || installments;
                                        const nextDetails = prevInst.details.map((item, i) =>
                                          i === index
                                            ? { ...item, paymentMethod: method }
                                            : item
                                        );
                                        return {
                                          ...prev,
                                          installments: { ...prevInst, details: nextDetails },
                                        };
                                      });
                                    }}
                                  >
                                    <SelectTrigger className="h-9 bg-background rounded-lg text-xs">
                                      <SelectValue placeholder="Seleccionar método..." />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="Tarjeta">Tarjeta</SelectItem>
                                      <SelectItem value="Transferencia">Transferencia</SelectItem>
                                      <SelectItem value="Efectivo">Efectivo</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>

                                <div className="space-y-1">
                                  <Label className="text-[11px] text-muted-foreground">
                                    Fecha de pago
                                  </Label>
                                  <DatePicker
                                    date={paidAtDate}
                                    setDate={(d) => {
                                      onChangeReservation((prev) => {
                                        const prevInst = prev.installments || installments;
                                        const nextDetails = prevInst.details.map((item, i) =>
                                          i === index ? { ...item, paidAt: d } : item
                                        );
                                        return {
                                          ...prev,
                                          installments: { ...prevInst, details: nextDetails },
                                        };
                                      });
                                    }}
                                    className="h-9 bg-background w-full"
                                    placeholder="Fecha de pago"
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: VENTA Y SERVICIOS */}
              {activeTab === "services" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-border/75 bg-background p-4 sm:p-5 space-y-4">
                    <h3 className="text-sm font-bold text-foreground flex items-center gap-2 pb-2 border-b border-border/55">
                      <Tag className="w-4 h-4 text-primary" />
                      Datos de Venta y Embarque
                    </h3>

                    <div className="space-y-1.5">
                      <Label htmlFor="manage-seller">Vendedor/a Asignado</Label>
                      <SearchableSelect
                        options={sellerOptions}
                        value={reservation.sellerId}
                        onChange={(sellerId) =>
                          onChangeReservation((prev) => ({ ...prev, sellerId }))
                        }
                        placeholder="Buscar y seleccionar vendedor..."
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="manage-reservation-bp">
                        Punto de Embarque de la Reserva (opcional)
                      </Label>
                      <Select
                        value={
                          reservation.boardingPointId &&
                          boardingPoints.some((bp) => bp.id === reservation.boardingPointId)
                            ? reservation.boardingPointId
                            : "default"
                        }
                        onValueChange={(value) =>
                          onChangeReservation((prev) => ({
                            ...prev,
                            boardingPointId: value === "default" ? (null as any) : value,
                          }))
                        }
                      >
                        <SelectTrigger id="manage-reservation-bp" className="h-10 rounded-lg">
                          <SelectValue placeholder="Embarque del pasajero" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="default">
                            Usar el predeterminado de cada pasajero
                          </SelectItem>
                          {boardingPoints.map((bp) => (
                            <SelectItem key={bp.id} value={bp.id}>
                              {bp.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Anula el punto de embarque por defecto solo para este viaje cuando el pasajero no tiene uno asignado.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/75 bg-background p-4 sm:p-5 space-y-4">
                    <h3 className="text-sm font-bold text-foreground flex items-center gap-2 pb-2 border-b border-border/55">
                      <Sparkles className="w-4 h-4 text-primary" />
                      Servicios Adicionales
                    </h3>

                    <div className="space-y-1.5">
                      <Label htmlFor="manage-pension" className="flex items-center gap-1.5">
                        <Utensils className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        Tipo de Pensión
                      </Label>
                      <Select
                        value={reservation.pensionId || "none"}
                        onValueChange={(val) =>
                          onChangeReservation((prev) => ({
                            ...prev,
                            pensionId: val,
                          }))
                        }
                      >
                        <SelectTrigger id="manage-pension" className="h-10 rounded-lg">
                          <SelectValue placeholder="Seleccionar pensión..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sin Pensión Asignada</SelectItem>
                          {pensions.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="manage-room-type" className="flex items-center gap-1.5">
                        <BedDouble className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        Tipo de Habitación
                      </Label>
                      <Select
                        value={reservation.roomTypeId || "none"}
                        onValueChange={(val) =>
                          onChangeReservation((prev) => ({
                            ...prev,
                            roomTypeId: val,
                          }))
                        }
                      >
                        <SelectTrigger id="manage-room-type" className="h-10 rounded-lg">
                          <SelectValue placeholder="Seleccionar habitación..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sin Habitación Asignada</SelectItem>
                          {roomTypes.map((rt) => (
                            <SelectItem key={rt.id} value={rt.id}>
                              {rt.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          Seguro Médico por Pasajero
                        </Label>
                        <button
                          type="button"
                          onClick={handleToggleAllInsurance}
                          className="text-xs font-semibold text-primary hover:underline"
                        >
                          {allInsured ? "Desmarcar todos" : "Marcar todos"}
                        </button>
                      </div>
                      <div className="space-y-1.5 p-2.5 border border-border/65 rounded-xl bg-muted/20 max-h-48 overflow-y-auto">
                        {orderedPassengers.map((p) => {
                          const checked = (reservation.insuredPassengerIds || []).includes(p.id);
                          return (
                            <label
                              key={p.id}
                              htmlFor={`srv-insure-${p.id}`}
                              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-background cursor-pointer text-xs"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <Checkbox
                                  id={`srv-insure-${p.id}`}
                                  checked={checked}
                                  onCheckedChange={(val) =>
                                    handleTogglePassengerInsurance(p.id, !!val)
                                  }
                                />
                                <span className="font-medium text-foreground truncate">
                                  {p.fullName}
                                </span>
                              </span>
                              <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                                {p.dni}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Footer */}
            <div className="px-3.5 sm:px-6 py-2.5 sm:py-3 border-t border-border/70 bg-background shrink-0 flex items-center justify-between gap-2">
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="h-10 w-10 sm:w-auto sm:px-3.5 rounded-xl shrink-0"
                    aria-label="Eliminar Reserva"
                    title="Eliminar Reserva"
                  >
                    <Trash2 className="h-4 w-4 sm:mr-1.5" />
                    <span className="hidden sm:inline">Eliminar Reserva</span>
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>¿Confirmas la eliminación?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Esta acción no se puede deshacer. Se eliminará permanentemente la reserva de{" "}
                      <strong>{reservation.passenger}</strong>.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => onDelete(reservation.id)}
                      className="bg-destructive hover:bg-destructive/90"
                    >
                      Eliminar
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>

              <div className="flex items-center gap-2 ml-auto">
                <DialogClose asChild>
                  <Button type="button" variant="outline" className="h-10 px-3 sm:px-4 rounded-xl">
                    Cancelar
                  </Button>
                </DialogClose>
                <Button
                  type="button"
                  onClick={onSave}
                  disabled={isSaving}
                  className="h-10 rounded-xl px-4 sm:px-5"
                >
                  {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Guardar Cambios
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

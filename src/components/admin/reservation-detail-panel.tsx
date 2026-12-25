"use client";

import React, { useMemo, useState } from "react";
import {
  Armchair,
  Award,
  BadgePercent,
  BedDouble,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  Edit,
  MapPin,
  PercentSquare,
  Phone,
  ShieldCheck,
  ShieldOff,
  Star,
  Tag,
  Users,
  Utensils,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, generateDisplayID } from "@/lib/utils";
import type {
  BoardingPoint,
  Passenger,
  Pension,
  Reservation,
  RoomType,
  Seller,
  Tour,
} from "@/lib/types";
import { TOUR_CATEGORY_LABELS } from "@/lib/types";
import {
  PAYMENT_METHOD_ABBR,
  computeReservationFinancialSummary,
  formatMoney,
  formatShortDate,
  resolvePassengerReservationInfo,
} from "@/lib/reservation-utils";

export interface ReservationDetailPanelProps {
  reservation: Reservation;
  tour: Tour;
  passengers: Passenger[];
  boardingPoints: BoardingPoint[];
  sellers: Seller[];
  pensions: Pension[];
  roomTypes: RoomType[];
  onManage: () => void;
  onAssignTier: () => void;
  onTogglePassengerRetired?: (passengerId: string, isRetired: boolean) => void | Promise<void>;
  canEdit?: boolean;
  readOnlyReason?: string;
}

export function ReservationDetailPanel({
  reservation,
  tour,
  passengers,
  boardingPoints,
  sellers,
  pensions,
  roomTypes,
  onManage,
  onAssignTier,
  onTogglePassengerRetired,
  canEdit = true,
  readOnlyReason = "No puedes editar esta reserva porque te pertenece a ti o a un familiar.",
}: ReservationDetailPanelProps) {
  const [passengersExpanded, setPassengersExpanded] = useState(false);

  const orderedPassengers = useMemo(() => {
    const resolved: Passenger[] = [];
    for (const id of reservation.passengerIds || []) {
      const found = passengers.find((p) => p.id === id);
      if (found) resolved.push(found);
    }
    return resolved;
  }, [passengers, reservation.passengerIds]);

  const missingPassengerCount = Math.max(
    0,
    (reservation.passengerIds?.length || 0) - orderedPassengers.length
  );

  const passengerInfos = useMemo(
    () =>
      orderedPassengers.map((p, idx) =>
        resolvePassengerReservationInfo(p, idx, reservation, tour, boardingPoints)
      ),
    [orderedPassengers, reservation, tour, boardingPoints]
  );

  const financial = useMemo(
    () => computeReservationFinancialSummary(reservation, orderedPassengers, tour),
    [reservation, orderedPassengers, tour]
  );

  const mainPassenger = orderedPassengers[0];
  const displayId = generateDisplayID("R", reservation, tour, mainPassenger);
  const sellerName = sellers.find((s) => s.id === reservation.sellerId)?.name || "Sin asignar";
  const pensionName = pensions.find((p) => p.id === reservation.pensionId)?.name || "No incluida";
  const roomTypeName = roomTypes.find((rt) => rt.id === reservation.roomTypeId)?.name || "Sin asignar";
  const reservationBoardingName =
    boardingPoints.find((bp) => bp.id === reservation.boardingPointId)?.name || null;

  const allAssignedLocations = useMemo(() => {
    const multiUnit = (tour.transportUnits?.length || 0) > 1;
    const seats = (reservation.assignedSeats || []).map((s) =>
      multiUnit ? `U${s.unit}·#${s.seatId}` : `#${s.seatId}`
    );
    const cabins = (reservation.assignedCabins || []).map((c) =>
      multiUnit ? `U${c.unit}·Cab ${c.cabinId}` : `Cab ${c.cabinId}`
    );
    return [...seats, ...cabins];
  }, [reservation.assignedSeats, reservation.assignedCabins, tour.transportUnits]);

  const statusIndicatorColor =
    financial.statusTone === "paid"
      ? "bg-emerald-500"
      : financial.statusTone === "partial"
      ? "bg-amber-500"
      : financial.statusTone === "free"
      ? "bg-muted-foreground"
      : "bg-rose-500";

  const statusTextColor =
    financial.statusTone === "paid"
      ? "text-emerald-700 dark:text-emerald-400"
      : financial.statusTone === "partial"
      ? "text-amber-700 dark:text-amber-400"
      : financial.statusTone === "free"
      ? "text-muted-foreground"
      : "text-rose-700 dark:text-rose-400";

  const installments = reservation.installments?.details || [];
  const insuredCount = reservation.insuredPassengerIds?.length || 0;
  const releasedCount = reservation.releasedPassengerIds?.length || 0;

  return (
    <div className="space-y-4">
      {/* Top KPI & Actions Bar */}
      <div className="rounded-xl border border-border/75 bg-background p-3.5 sm:p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-5 gap-y-3 flex-1 min-w-0">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium">
                ID Reserva
              </p>
              <p className="font-mono text-sm font-semibold text-foreground tabular-nums truncate mt-0.5">
                {displayId}
              </p>
              <p className="text-[11px] text-muted-foreground truncate">
                {tour.category ? TOUR_CATEGORY_LABELS[tour.category] : "Sin clasificar"}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium">
                Lugares
              </p>
              <p className="text-sm font-semibold text-foreground tabular-nums mt-0.5">
                {financial.assignedLocationsCount} / {reservation.paxCount} asignados
              </p>
              <p className="text-[11px] text-muted-foreground truncate tabular-nums">
                {allAssignedLocations.length > 0
                  ? allAssignedLocations.join(", ")
                  : "Pendientes de asignar"}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium">
                Cobranza
              </p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className={cn("w-2 h-2 rounded-full shrink-0", statusIndicatorColor)} />
                <span className={cn("text-sm font-semibold tabular-nums", statusTextColor)}>
                  {financial.paymentStatus} · {financial.paymentProgressPct}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full max-w-[140px] rounded-full bg-muted overflow-hidden">
                <div
                  className={cn("h-full rounded-full transition-all", statusIndicatorColor)}
                  style={{ width: `${financial.paymentProgressPct}%` }}
                />
              </div>
            </div>

            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium">
                Saldo Pendiente
              </p>
              <p
                className={cn(
                  "text-sm font-bold tabular-nums mt-0.5",
                  financial.balance <= 0
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-foreground"
                )}
              >
                {formatMoney(financial.balance, financial.currency)}
              </p>
              <p className="text-[11px] text-muted-foreground tabular-nums leading-tight">
                {formatMoney(financial.paidAmount, financial.currency)} /{" "}
                {formatMoney(financial.calculatedPrice, financial.currency)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-border/50">
            {canEdit ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-xl h-9 flex-1 sm:flex-none"
                  onClick={onAssignTier}
                >
                  <BadgePercent className="mr-1.5 h-4 w-4" />
                  Asignar Tarifas
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="rounded-xl h-9 flex-1 sm:flex-none"
                  onClick={onManage}
                >
                  <Edit className="mr-1.5 h-4 w-4" />
                  Gestionar Reserva
                </Button>
              </>
            ) : (
              <p className="text-xs text-muted-foreground max-w-xs text-left lg:text-right">
                {readOnlyReason}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Sections Grid: 3-column side-by-side when Passengers is collapsed; full-width Passengers + 2-column bottom when expanded */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        {/* Section 1: Passengers (Collapsible) */}
        <section
          aria-label="Pasajeros de la reserva"
          className={cn(
            passengersExpanded
              ? "lg:col-span-12 space-y-2.5"
              : "lg:col-span-4 rounded-xl border border-border/75 bg-background p-3.5 sm:p-4 flex flex-col"
          )}
        >
          {passengersExpanded ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-primary" />
                    Pasajeros de la Reserva ({reservation.paxCount})
                  </h4>
                  {missingPassengerCount > 0 && (
                    <span className="text-xs text-amber-700 dark:text-amber-400">
                      {missingPassengerCount} pasajero(s) sin ficha vinculada
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setPassengersExpanded(false)}
                  aria-expanded={true}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-primary/80 transition-colors px-2 py-1 rounded-lg hover:bg-primary/5"
                >
                  <span>Plegar</span>
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
              </div>

              <div
                className={cn(
                  "grid gap-3",
                  passengerInfos.length === 1
                    ? "grid-cols-1"
                    : "grid-cols-1 xl:grid-cols-2"
                )}
              >
                {passengerInfos.map((info) => {
                  const metaParts: string[] = [`DNI ${info.dni}`];
                  if (info.age !== null) {
                    metaParts.push(`${info.age} años (${info.dobFormatted})`);
                  } else if (info.dobFormatted !== "—") {
                    metaParts.push(`Nac. ${info.dobFormatted}`);
                  }
                  if (info.family) metaParts.push(`Grupo: ${info.family}`);

                  return (
                    <article
                      key={info.passenger.id}
                      className={cn(
                        "rounded-xl border bg-background p-3.5 sm:p-4 transition-colors",
                        info.isPrincipal
                          ? "border-primary/40"
                          : "border-border/75"
                      )}
                    >
                      {/* Header: Name + Principal + Individual Tariff/Price */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div
                            className={cn(
                              "h-8 w-8 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold tabular-nums",
                              info.isPrincipal
                                ? "bg-primary/12 text-primary border border-primary/25"
                                : "bg-muted text-muted-foreground border border-border/60"
                            )}
                            aria-hidden="true"
                          >
                            {info.isPrincipal ? (
                              <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
                            ) : (
                              info.index + 1
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <p className="font-semibold text-sm sm:text-[15px] text-foreground leading-snug truncate">
                                {info.fullName}
                              </p>
                              {info.isPrincipal && (
                                <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                  Titular
                                </span>
                              )}
                              {info.isRetired && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 border border-indigo-500/25 rounded px-1.5 py-0.5">
                                  <Award className="w-3 h-3" />
                                  Jubilado
                                </span>
                              )}
                              {canEdit && onTogglePassengerRetired && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onTogglePassengerRetired(info.passenger.id, !info.isRetired)
                                  }
                                  className="text-[11px] text-primary hover:underline font-medium"
                                  title={
                                    info.isRetired
                                      ? "Quitar marca de jubilado"
                                      : "Marcar este pasajero como jubilado"
                                  }
                                >
                                  {info.isRetired ? "(quitar)" : "· Marcar jubilado"}
                                </button>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5 tabular-nums break-words">
                              {metaParts.join(" · ")}
                            </p>
                            {info.phone && (
                              <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1 tabular-nums">
                                <Phone className="w-3 h-3 shrink-0" />
                                <span>{info.phone}</span>
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <p className="text-sm font-bold text-foreground tabular-nums">
                            {formatMoney(info.individualPrice, financial.currency)}
                          </p>
                          <p className="text-[11px] text-muted-foreground leading-tight max-w-[140px]">
                            {info.tierName}
                          </p>
                        </div>
                      </div>

                      {/* Structured 3-Cell Travel Breakdown */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 mt-3 border-t border-border/55">
                        <div className="min-w-0">
                          <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                            <Armchair className="w-3 h-3 shrink-0" />
                            Butaca y preferencia
                          </p>
                          <p
                            className={cn(
                              "text-xs font-semibold mt-0.5 truncate tabular-nums",
                              info.assignedLocationLabel
                                ? "text-primary"
                                : "text-muted-foreground"
                            )}
                          >
                            {info.assignedLocationLabel || "Sin asignar"}
                          </p>
                          <p className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1.5 truncate">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: info.seatPreferenceMeta.hexColor }}
                            />
                            <span className="truncate">{info.seatPreferenceMeta.label}</span>
                          </p>
                        </div>

                        <div className="min-w-0">
                          <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                            <MapPin className="w-3 h-3 shrink-0" />
                            Embarque
                          </p>
                          <p
                            className={cn(
                              "text-xs font-semibold mt-0.5 truncate",
                              info.resolvedBoardingPointName
                                ? "text-foreground"
                                : "text-muted-foreground"
                            )}
                          >
                            {info.resolvedBoardingPointName || "Sin embarque"}
                          </p>
                          <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                            {info.boardingSource === "passenger"
                              ? "Asignado al pasajero"
                              : info.boardingSource === "reservation"
                              ? "General de la reserva"
                              : "Sin definir"}
                          </p>
                        </div>

                        <div className="min-w-0">
                          <p className="text-[11px] text-muted-foreground">Cobertura y estado</p>
                          <p
                            className={cn(
                              "text-xs font-semibold mt-0.5 flex items-center gap-1",
                              info.isInsured
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-muted-foreground"
                            )}
                          >
                            {info.isInsured ? (
                              <>
                                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                <span>Seguro médico</span>
                              </>
                            ) : (
                              <>
                                <ShieldOff className="w-3.5 h-3.5 shrink-0 opacity-70" />
                                <span>Sin seguro</span>
                              </>
                            )}
                          </p>
                          {info.isReleased && (
                            <p className="text-[11px] font-medium text-blue-700 dark:text-blue-400 mt-0.5 flex items-center gap-1">
                              <BadgePercent className="w-3 h-3 shrink-0" />
                              <span>Pasajero liberado</span>
                            </p>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setPassengersExpanded(true)}
                aria-expanded={false}
                className="w-full flex items-center justify-between gap-2 pb-2.5 border-b border-border/55 text-left group"
              >
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5 min-w-0">
                  <Users className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="truncate">Pasajeros de la Reserva ({reservation.paxCount})</span>
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-primary group-hover:text-primary/80 transition-colors shrink-0">
                  <span>Desplegar</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </span>
              </button>

              {passengerInfos.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4 text-center">
                  Sin pasajeros vinculados.
                </p>
              ) : (
                <ul className="divide-y divide-border/45 pt-1">
                  {passengerInfos.map((info) => (
                    <li
                      key={info.passenger.id}
                      className="flex items-center justify-between gap-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-foreground truncate">
                        {info.fullName}
                      </span>
                      <span className="font-mono text-muted-foreground tabular-nums shrink-0">
                        DNI {info.dni}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>

        {/* Section 2: Installments */}
        <section
          aria-label="Plan de cuotas y pagos"
          className={cn(
            "rounded-xl border border-border/75 bg-background p-3.5 sm:p-4 flex flex-col",
            passengersExpanded ? "lg:col-span-7" : "lg:col-span-4"
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pb-2.5 border-b border-border/55">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-primary shrink-0" />
              Plan de Cuotas ({financial.paidInstallmentsCount}/{financial.totalInstallmentsCount} pagadas)
            </h4>
            <div className="flex items-center gap-2.5 text-xs tabular-nums">
              <span className="text-muted-foreground">
                Total:{" "}
                <strong className="text-foreground">
                  {formatMoney(financial.calculatedPrice, financial.currency)}
                </strong>
              </span>
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                Pagado: {formatMoney(financial.paidAmount, financial.currency)}
              </span>
            </div>
          </div>

          {installments.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4 text-center">
              Sin cuotas configuradas todavía.
            </p>
          ) : (
            <div
              className={cn(
                "grid gap-2 pt-3",
                passengersExpanded ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"
              )}
            >
              {installments.map((inst, idx) => {
                const paidDateStr = formatShortDate(inst.paidAt);
                return (
                  <div
                    key={idx}
                    className={cn(
                      "flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs",
                      inst.isPaid
                        ? "border-emerald-500/35 bg-emerald-500/10"
                        : "border-border/65 bg-muted/20"
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {inst.isPaid ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 text-muted-foreground shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground leading-tight">
                          Cuota {idx + 1}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate flex items-center gap-1">
                          {inst.isPaid ? (
                            <>
                              <span>{inst.paymentMethod ? PAYMENT_METHOD_ABBR[inst.paymentMethod] : "OK"}</span>
                              {paidDateStr && (
                                <>
                                  <span>·</span>
                                  <Calendar className="w-2.5 h-2.5 inline shrink-0" />
                                  <span className="tabular-nums">{paidDateStr}</span>
                                </>
                              )}
                            </>
                          ) : (
                            <span>Pendiente</span>
                          )}
                        </p>
                      </div>
                    </div>

                    <p className="font-mono text-xs sm:text-sm font-bold text-foreground tabular-nums shrink-0">
                      {formatMoney(inst.amount || 0, financial.currency)}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section
          aria-label="Venta y servicios del viaje"
          className={cn(
            "rounded-xl border border-border/75 bg-background p-3.5 sm:p-4 flex flex-col",
            passengersExpanded ? "lg:col-span-5" : "lg:col-span-4"
          )}
        >
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5 pb-2.5 border-b border-border/55">
            <Tag className="w-3.5 h-3.5 text-primary" />
            Venta y Servicios
          </h4>
          <dl className="divide-y divide-border/45 text-xs pt-1">
            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="text-muted-foreground flex items-center gap-1.5">
                <PercentSquare className="w-3.5 h-3.5 text-primary shrink-0" />
                Vendedor/a
              </dt>
              <dd className="font-semibold text-foreground text-right truncate">{sellerName}</dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="text-muted-foreground flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
                Embarque general
              </dt>
              <dd className="font-semibold text-foreground text-right truncate">
                {reservationBoardingName || "Según cada pasajero"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="text-muted-foreground flex items-center gap-1.5">
                <Utensils className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                Pensión
              </dt>
              <dd className="font-semibold text-foreground text-right truncate">{pensionName}</dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="text-muted-foreground flex items-center gap-1.5">
                <BedDouble className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                Habitación
              </dt>
              <dd className="font-semibold text-foreground text-right truncate">{roomTypeName}</dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="text-muted-foreground flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                Seguros / Liberados
              </dt>
              <dd className="font-semibold text-foreground text-right tabular-nums">
                {insuredCount}/{reservation.paxCount} aseg. · {releasedCount} lib.
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}

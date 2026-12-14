"use client";

import React, { useState, useEffect } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import QRCode from "qrcode";
import type {
  Ticket as TicketType,
  Tour,
  Seller,
  BoardingPoint,
  Pension,
  Passenger,
  RoomType,
  GeneralSettings,
} from "@/lib/types";
import { TOUR_CATEGORY_LABELS } from "@/lib/types";
import { cn, generateDisplayID } from "@/lib/utils";
import { Logo } from "@/components/logo";
import {
  buildTicketQrPayload,
  calculatePassengerAge,
  toSafeDate,
} from "@/lib/ticket-checkin-utils";
import {
  Users,
  MapPin,
  CalendarDays,
  BedDouble,
  Bus,
  Clock,
  Armchair,
  UserSquare,
  Phone,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  QrCode,
  ArrowRight,
  Utensils,
} from "lucide-react";

interface TravelTicketProps {
  ticket: TicketType;
  passenger: Passenger | null;
  allPassengers: Passenger[];
  tour?: Tour;
  seller?: Seller;
  boardingPoint?: BoardingPoint;
  pension?: Pension;
  roomType?: RoomType;
  generalSettings?: GeneralSettings | null;
}

export const TravelTicket = React.forwardRef<HTMLDivElement, TravelTicketProps>(
  (
    {
      ticket,
      passenger,
      allPassengers,
      tour,
      seller,
      boardingPoint,
      pension,
      roomType,
      generalSettings,
    },
    ref
  ) => {
    const reservation = ticket.reservation;
    const [qrDataUrl, setQrDataUrl] = useState<string>("");

    const reservationPassengers = (reservation.passengerIds || [])
      .map((id) => allPassengers.find((p) => p.id === id))
      .filter(Boolean) as Passenger[];

    const unitWithCoordinator = tour?.transportUnits?.find((u) => u.coordinator);
    const coordinatorName = tour?.coordinator || unitWithCoordinator?.coordinator;
    const coordinatorPhone = tour?.coordinatorPhone || unitWithCoordinator?.coordinatorPhone;

    const assignedSlots = [
      ...(reservation.assignedSeats || []).map((s) =>
        s.unit && s.unit > 1 ? `U${s.unit} · ${s.seatId}` : s.seatId
      ),
      ...(reservation.assignedCabins || []).map((c) =>
        c.unit && c.unit > 1 ? `U${c.unit} · Cam. ${c.cabinId}` : `Cam. ${c.cabinId}`
      ),
    ];
    const assignedLocations =
      assignedSlots.length > 0 ? assignedSlots.join(", ") : "A asignar por coordinador";

    const durationText = (() => {
      if (!tour) return "—";
      const days = tour.days;
      const nights = tour.nights;
      if (days && nights) return `${days} días / ${nights} noches`;
      if (nights) return `${nights} ${nights > 1 ? "noches" : "noche"}`;
      if (days) return `${days} ${days > 1 ? "días" : "día"}`;
      return "Ida y vuelta";
    })();

    const displayReservationID = generateDisplayID("R", reservation, tour, passenger || undefined);
    const displayTicketID = generateDisplayID("T", reservation, tour, passenger || undefined);

    const passengerName = passenger?.fullName || ticket.passengerName || "Sin pasajero";
    const passengerDni = passenger?.dni || ticket.passengerDni || "N/A";
    const passengerPhone = passenger?.phone || "—";
    const tourDate = toSafeDate(tour?.date);
    const formattedDateLong = tourDate
      ? format(tourDate, "EEEE dd 'de' MMMM yyyy", { locale: es })
      : "Fecha a confirmar";
    const formattedDateShort = tourDate
      ? format(tourDate, "dd/MM/yyyy", { locale: es })
      : "—";

    const companions = reservationPassengers.filter((p) => p.id !== passenger?.id);
    const totalPax = Math.max(reservation.paxCount || 0, reservationPassengers.length || 1);
    const hasInsurance =
      Boolean(tour?.insurance?.active) ||
      (reservation.insuredPassengerIds?.length || 0) > 0;

    const titularCheckin =
      passenger?.id && reservation.boardingCheckins?.[passenger.id]?.status === "boarded";

    // Generate crisp local QR code (no external API or CORS issues during PDF/PNG capture)
    useEffect(() => {
      let active = true;
      const payload = buildTicketQrPayload(
        reservation.id,
        passenger?.id || ticket.passengerId || "sin-pasajero",
        reservation.tripId
      );
      QRCode.toDataURL(payload, {
        width: 340,
        margin: 1,
        errorCorrectionLevel: "M",
        color: {
          dark: "#0f172a",
          light: "#ffffff",
        },
      })
        .then((url) => {
          if (active) setQrDataUrl(url);
        })
        .catch(() => {
          if (active) setQrDataUrl("");
        });
      return () => {
        active = false;
      };
    }, [reservation.id, reservation.tripId, passenger?.id, ticket.passengerId]);

    const legajoEvyt = generalSettings?.contact?.legajoEvyt;
    const emergencyPhone =
      generalSettings?.contact?.emergencyPhone || generalSettings?.contact?.phone;

    return (
      <div
        ref={ref}
        className={cn(
          "w-[820px] bg-white text-slate-900 rounded-2xl overflow-hidden border border-slate-200 shadow-lg font-sans select-none"
        )}
      >
        {/* Top Executive Header Band */}
        <div className="bg-slate-950 text-white px-7 py-5">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
            <div className="flex items-center gap-3">
              <div className="bg-white rounded-xl px-2.5 py-1.5 shadow-sm">
                <Logo />
              </div>
              <div className="leading-tight">
                <p className="text-[11px] font-medium tracking-wider text-slate-300 uppercase">
                  Pase de Abordo Oficial
                </p>
                {legajoEvyt && (
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    EVyT Legajo {legajoEvyt}
                  </p>
                )}
              </div>
            </div>

            <div className="text-right font-mono tabular-nums">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">
                Código de Ticket
              </p>
              <p className="text-sm font-bold text-white tracking-wide">
                {displayTicketID}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Reserva: {displayReservationID}
              </p>
            </div>
          </div>

          {/* Route Hero */}
          <div className="pt-4 flex items-end justify-between gap-6">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs text-slate-300 mb-1">
                <span>{tour?.category ? TOUR_CATEGORY_LABELS[tour.category] : "Viaje Grupal"}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{formattedDateLong}</span>
                <span aria-hidden="true">·</span>
                <span>{durationText}</span>
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-xl font-semibold text-slate-300 tracking-tight">
                  {tour?.origin || "Salida"}
                </span>
                <ArrowRight className="w-5 h-5 text-primary shrink-0" />
                <h2 className="text-3xl font-extrabold tracking-tight text-white leading-none">
                  {tour?.destination || "Destino"}
                </h2>
              </div>
            </div>

            <div className="shrink-0 text-right">
              <p className="text-[11px] text-slate-400 uppercase tracking-wider">Estado</p>
              <p className="text-sm font-semibold text-emerald-400 flex items-center justify-end gap-1.5 mt-0.5">
                <CheckCircle2 className="w-4 h-4" />
                {titularCheckin ? "Embarcado" : reservation.status}
              </p>
            </div>
          </div>
        </div>

        {/* Key Operational 4-Column Strip */}
        <div className="grid grid-cols-4 divide-x divide-slate-200 border-b border-slate-200 bg-slate-50">
          <div className="px-5 py-3.5">
            <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              Presentación
            </p>
            <p className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
              {tour?.presentationTime || "A confirmar"}
            </p>
          </div>
          <div className="px-5 py-3.5">
            <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
              <CalendarDays className="w-3.5 h-3.5 text-slate-400" />
              Salida
            </p>
            <p className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
              {tour?.departureTime || formattedDateShort}
            </p>
          </div>
          <div className="px-5 py-3.5">
            <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-slate-400" />
              Punto de Embarque
            </p>
            <p className="text-sm font-bold text-slate-900 leading-snug mt-0.5 line-clamp-2">
              {boardingPoint?.name || tour?.departurePoint || "A confirmar"}
            </p>
            {tour?.platform && (
              <p className="text-[11px] text-slate-500 mt-0.5">
                Plataforma: {tour.platform}
              </p>
            )}
          </div>
          <div className="px-5 py-3.5 bg-primary/[0.06]">
            <p className="text-[11px] font-semibold text-primary flex items-center gap-1.5">
              <Armchair className="w-3.5 h-3.5" />
              Butaca / Ubicación
            </p>
            <p className="text-lg font-extrabold text-slate-950 tabular-nums mt-0.5 leading-tight">
              {assignedLocations}
            </p>
          </div>
        </div>

        {/* Main 2-Column Body with Perforated Tear-Off Stub */}
        <div className="grid grid-cols-12 relative">
          {/* Left Main Boarding Pass Details */}
          <div className="col-span-8 p-6 space-y-5 border-r-2 border-dashed border-slate-300 relative">
            {/* Semicircular Perforation Notches */}
            <div
              aria-hidden="true"
              className="w-5 h-5 rounded-full bg-slate-200 border border-slate-300 absolute -top-2.5 -right-[11px]"
            />
            <div
              aria-hidden="true"
              className="w-5 h-5 rounded-full bg-slate-200 border border-slate-300 absolute -bottom-2.5 -right-[11px]"
            />

            {/* Passenger Titular */}
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-primary" />
                  Pasajero Titular ({totalPax} {totalPax === 1 ? "pasajero" : "pasajeros"})
                </h3>
                <span className="text-xs text-slate-500 tabular-nums">
                  DNI {passengerDni}
                </span>
              </div>

              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xl font-bold text-slate-950 leading-tight">
                    {passengerName}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    Tel: {passengerPhone} · {passenger?.nationality || "Argentina"}
                  </p>
                </div>
                <div className="text-right text-xs">
                  <p className="text-slate-500">Pago</p>
                  <p
                    className={cn(
                      "font-semibold mt-0.5",
                      reservation.paymentStatus === "Pagado"
                        ? "text-emerald-700"
                        : "text-amber-700"
                    )}
                  >
                    {reservation.paymentStatus}
                  </p>
                </div>
              </div>

              {/* Group Companions List */}
              {companions.length > 0 && (
                <div className="pt-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                    Acompañantes incluidos en esta reserva
                  </p>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                    {companions.slice(0, 8).map((comp, idx) => {
                      const age = calculatePassengerAge(comp.dob, tourDate || new Date());
                      const compSeat = assignedSlots[idx + 1];
                      return (
                        <div
                          key={comp.id}
                          className="px-3 py-1.5 flex items-center justify-between text-xs bg-white"
                        >
                          <span className="font-medium text-slate-900">
                            {comp.fullName}
                            {age !== null && age < 18 && (
                              <span className="ml-1.5 text-[10px] font-semibold text-amber-700">
                                (Menor · {age} años)
                              </span>
                            )}
                          </span>
                          <span className="text-slate-500 font-mono tabular-nums">
                            DNI {comp.dni || "—"}
                            {compSeat ? ` · But. ${compSeat}` : ""}
                          </span>
                        </div>
                      );
                    })}
                    {companions.length > 8 && (
                      <div className="px-3 py-1.5 text-xs text-slate-500 bg-slate-50">
                        + {companions.length - 8} acompañantes adicionales registrados en el manifiesto
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Services & Logistics Grid */}
            <div className="grid grid-cols-2 gap-x-6 gap-y-3 pt-1 border-t border-slate-200 text-xs">
              <div>
                <p className="text-slate-500 flex items-center gap-1.5">
                  <Bus className="w-3.5 h-3.5 text-slate-400" />
                  Transporte / Empresa
                </p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {tour?.bus || "Unidad turística habilitada"}
                </p>
              </div>
              <div>
                <p className="text-slate-500 flex items-center gap-1.5">
                  <Utensils className="w-3.5 h-3.5 text-slate-400" />
                  Régimen de Comidas
                </p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {pension?.name || "Sin pensión"}
                </p>
              </div>
              <div>
                <p className="text-slate-500 flex items-center gap-1.5">
                  <BedDouble className="w-3.5 h-3.5 text-slate-400" />
                  Alojamiento / Habitación
                </p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {roomType?.name || tour?.roomType || "Según paquete"}
                </p>
              </div>
              <div>
                <p className="text-slate-500 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                  Asistencia / Seguro
                </p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {hasInsurance
                    ? tour?.insurance?.maxAge
                      ? `Incluido (${tour.insurance.minAge ?? 0} a ${tour.insurance.maxAge} años)`
                      : "Cobertura médica incluida"
                    : "No incluido"}
                </p>
              </div>
            </div>

            {/* Coordinator & Seller */}
            <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-200 text-xs">
              <div className="bg-slate-50 rounded-lg p-3 border border-slate-200/80">
                <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
                  <UserSquare className="w-3.5 h-3.5 text-primary" />
                  Coordinador/a en Viaje
                </p>
                <p className="font-bold text-slate-900 mt-1">
                  {coordinatorName || "Asignado al embarque"}
                </p>
                <p className="text-slate-600 tabular-nums mt-0.5 flex items-center gap-1">
                  <Phone className="w-3 h-3" />
                  {coordinatorPhone || emergencyPhone || "Consultar con agencia"}
                </p>
              </div>
              <div className="bg-slate-50 rounded-lg p-3 border border-slate-200/80">
                <p className="text-[11px] font-semibold text-slate-500">
                  Agencia y Atención
                </p>
                <p className="font-bold text-slate-900 mt-1">YO TE LLEVO</p>
                <p className="text-slate-600 mt-0.5">
                  Vendedor/a: {seller?.name || "Venta Directa"}
                </p>
              </div>
            </div>

            {/* Observations & Cancellation */}
            <div className="pt-2 border-t border-slate-200 space-y-1.5 text-[11px] text-slate-600 leading-relaxed">
              <p>
                <span className="font-semibold text-slate-800">Observaciones: </span>
                {tour?.observations || "Obligatorio presentar DNI físico vigente al momento de abordar."}
              </p>
              {tour?.cancellationPolicy && (
                <p className="text-slate-500">
                  <span className="font-semibold text-slate-700">Condiciones: </span>
                  {tour.cancellationPolicy}
                </p>
              )}
            </div>
          </div>

          {/* Right Perforated QR Check-in Stub */}
          <div className="col-span-4 p-6 bg-slate-50/70 flex flex-col justify-between items-center text-center">
            <div className="space-y-1 w-full">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Control de Embarque
              </p>
              <p className="text-xs text-slate-600">
                Mostrá este QR al coordinador al subir
              </p>
            </div>

            {/* Local QR Code Frame */}
            <div className="my-4 p-3 bg-white rounded-xl border border-slate-200 shadow-sm">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Código QR pase ${displayTicketID}`}
                  width={176}
                  height={176}
                  className="w-[176px] h-[176px] block"
                />
              ) : (
                <div className="w-[176px] h-[176px] flex flex-col items-center justify-center text-slate-400">
                  <QrCode className="w-10 h-10 mb-1" />
                  <span className="text-[11px]">Generando QR...</span>
                </div>
              )}
            </div>

            {/* Stub Summary */}
            <div className="w-full space-y-1.5 text-xs border-t border-slate-200 pt-3 text-left">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Fecha</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {formattedDateShort}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Pasajeros</span>
                <span className="font-semibold text-slate-900 tabular-nums">{totalPax}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Butacas</span>
                <span className="font-semibold text-slate-900 tabular-nums text-right">
                  {assignedSlots.length > 0 ? assignedSlots.join(", ") : "A asignar"}
                </span>
              </div>
              <div className="flex justify-between gap-2 pt-1 border-t border-slate-200">
                <span className="text-slate-500">Ticket</span>
                <span className="font-mono font-bold text-slate-900 text-[11px]">
                  {displayTicketID}
                </span>
              </div>
            </div>

            {/* Punctuality & DNI Notice */}
            <div className="w-full mt-4 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-left flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-[11px] leading-snug text-amber-900">
                <p className="font-bold">Puntualidad y DNI obligatorio</p>
                <p className="text-amber-800/90 mt-0.5">
                  Presentate 15 min antes con tu DNI físico vigente.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

TravelTicket.displayName = "TravelTicket";

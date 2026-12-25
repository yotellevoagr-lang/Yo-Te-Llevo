"use client";

import React from "react";
import { ChevronDown, ChevronRight, Settings2, UserRoundSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ReservationDetailPanel } from "@/components/admin/reservation-detail-panel";
import type {
  BoardingPoint,
  Passenger,
  Pension,
  Reservation,
  RoomType,
  Seller,
  Tour,
} from "@/lib/types";

interface ReservationsCompactTableProps {
  tour: Tour;
  tripReservations: Reservation[];
  passengers: Passenger[];
  boardingPoints: BoardingPoint[];
  sellers: Seller[];
  pensions: Pension[];
  roomTypes: RoomType[];
  openResIds: Record<string, string>;
  onToggleExpand: (resId: string) => void;
  onAssignTier: (resId: string) => void;
  onManage: (tour: Tour, res: Reservation) => void;
  onOpenPassenger360?: (passenger: Passenger) => void;
}

function getPaymentDotColor(finalPrice: number, balance: number): string {
  if (finalPrice === 0) return "bg-gray-400";
  if (balance <= 0) return "bg-emerald-500";
  if (balance < finalPrice) return "bg-amber-500";
  return "bg-rose-500";
}

export function ReservationsCompactTable({
  tour,
  tripReservations,
  passengers,
  boardingPoints,
  sellers,
  pensions,
  roomTypes,
  openResIds,
  onToggleExpand,
  onAssignTier,
  onManage,
  onOpenPassenger360,
}: ReservationsCompactTableProps) {
  const passengerMap = React.useMemo(
    () => new Map(passengers.map((p) => [p.id, p])),
    [passengers]
  );
  const bpMap = React.useMemo(
    () => new Map(boardingPoints.map((b) => [b.id, b])),
    [boardingPoints]
  );
  const sellerMap = React.useMemo(
    () => new Map(sellers.map((s) => [s.id, s])),
    [sellers]
  );

  return (
    <div className="w-full overflow-x-auto rounded-xl border border-border/70 bg-background">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="border-b border-border/70 bg-muted/40 text-muted-foreground text-[11px] uppercase tracking-wider">
            <th className="w-8 px-2 py-2 text-center" />
            <th className="px-3 py-2 text-left font-semibold">Titular / Pax</th>
            <th className="px-3 py-2 text-left font-semibold hidden md:table-cell">Embarque</th>
            <th className="px-3 py-2 text-left font-semibold">Lugares</th>
            <th className="px-3 py-2 text-right font-semibold">Total / Saldo</th>
            <th className="px-3 py-2 text-left font-semibold hidden lg:table-cell">Vendedor</th>
            <th className="px-3 py-2 text-right font-semibold">Acciones</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {tripReservations.map((res) => {
            const isOpen = openResIds[res.id] === res.id;
            const resPassengers = (res.passengerIds || [])
              .map((pid) => passengerMap.get(pid))
              .filter((p): p is Passenger => Boolean(p));
            const mainPassenger = resPassengers[0];

            const calculatedPrice = resPassengers.reduce((total, p) => {
              const tier = tour.pricingTiers?.find((t) => t.id === p.tierId);
              return total + (tier?.price ?? tour.price);
            }, 0);
            const paidAmount =
              res.installments?.details.reduce(
                (sum, inst) => (inst.isPaid ? sum + inst.amount : sum),
                0
              ) || 0;
            const balance = Math.max(0, calculatedPrice - paidAmount);
            const dotColor = getPaymentDotColor(calculatedPrice, calculatedPrice - paidAmount);

            const assignedCount =
              (res.assignedSeats?.length || 0) + (res.assignedCabins?.length || 0);
            const seatLabels = (res.assignedSeats || []).map((s) => s.seatId).join(", ");
            const bpId = mainPassenger?.boardingPointId || res.boardingPointId;
            const bpName = bpId ? bpMap.get(bpId)?.name || "—" : "—";
            const sellerName =
              res.sellerId && res.sellerId !== "unassigned"
                ? sellerMap.get(res.sellerId)?.name || "—"
                : "Directo";

            return (
              <React.Fragment key={res.id}>
                <tr
                  className={cn(
                    "h-10 hover:bg-muted/35 transition-colors",
                    isOpen && "bg-muted/25"
                  )}
                >
                  <td className="px-2 text-center">
                    <button
                      type="button"
                      onClick={() => onToggleExpand(res.id)}
                      className="p-1 rounded hover:bg-muted text-muted-foreground"
                      aria-label={isOpen ? "Contraer detalle" : "Expandir detalle"}
                    >
                      {isOpen ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </td>
                  <td className="px-3 py-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={cn("w-2 h-2 rounded-full shrink-0", dotColor)} />
                      <button
                        type="button"
                        onClick={() => onToggleExpand(res.id)}
                        className="font-semibold text-foreground hover:underline truncate text-left"
                      >
                        {res.passenger}
                      </button>
                      <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                        ({res.paxCount}p · {res.status})
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-1.5 text-muted-foreground truncate max-w-[160px] hidden md:table-cell">
                    {bpName}
                  </td>
                  <td className="px-3 py-1.5 tabular-nums">
                    <span
                      className={cn(
                        "font-medium",
                        assignedCount >= res.paxCount
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-amber-700 dark:text-amber-400"
                      )}
                    >
                      {seatLabels || `${assignedCount}/${res.paxCount}`}
                    </span>
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">
                    <span className="font-semibold text-foreground">
                      ${calculatedPrice.toLocaleString("es-AR")}
                    </span>
                    {balance > 0 && (
                      <span className="ml-1.5 text-amber-700 dark:text-amber-400 font-medium">
                        (−${balance.toLocaleString("es-AR")})
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-1.5 text-muted-foreground truncate max-w-[120px] hidden lg:table-cell">
                    {sellerName}
                  </td>
                  <td className="px-3 py-1.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {onOpenPassenger360 && mainPassenger && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          title="Abrir Ficha 360°"
                          onClick={() => onOpenPassenger360(mainPassenger)}
                        >
                          <UserRoundSearch className="w-3.5 h-3.5 text-primary" />
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-[11px] gap-1"
                        onClick={() => onManage(tour, res)}
                      >
                        <Settings2 className="w-3 h-3" />
                        Gestionar
                      </Button>
                    </div>
                  </td>
                </tr>
                {isOpen && (
                  <tr>
                    <td colSpan={7} className="p-3 bg-muted/20 border-t border-border/50">
                      <ReservationDetailPanel
                        reservation={res}
                        tour={tour}
                        passengers={passengers}
                        boardingPoints={boardingPoints}
                        sellers={sellers}
                        pensions={pensions}
                        roomTypes={roomTypes}
                        onAssignTier={() => onAssignTier(res.id)}
                        onManage={() => onManage(tour, res)}
                      />
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

"use client";

import React, { useMemo, useState } from "react";
import { Armchair, Check, Coffee, DoorOpen, Tv, User, Waves, X } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { AssignedSeat, CustomLayoutConfig, LayoutCategory, Reservation, Tour } from "@/lib/types";
import type { Cell } from "@/lib/layouts";

interface ClientSeatPickerProps {
  tour: Tour;
  reservations: Reservation[];
  layoutConfig: Record<LayoutCategory, Record<string, CustomLayoutConfig>> | null;
  requiredCount: number;
  selectedSeats: AssignedSeat[];
  onChange: (seats: AssignedSeat[]) => void;
  disabled?: boolean;
}

function renderSpecialCell(cell: Cell) {
  switch (cell.type) {
    case "pasillo":
    case "empty":
      return <div className="h-9 w-full" aria-hidden="true" />;
    case "chofer":
      return (
        <div
          className="h-9 w-full rounded-lg bg-muted/70 border border-border/60 flex items-center justify-center text-[10px] font-semibold text-muted-foreground"
          title="Chofer"
        >
          <User className="w-3.5 h-3.5" />
        </div>
      );
    case "baño":
      return (
        <div
          className="h-9 w-full rounded-lg bg-sky-500/10 border border-sky-500/25 flex items-center justify-center text-[10px] font-semibold text-sky-700 dark:text-sky-300"
          title="Baño"
        >
          WC
        </div>
      );
    case "escalera":
      return (
        <div
          className="h-9 w-full rounded-lg bg-muted/60 border border-border/60 flex items-center justify-center text-[10px] font-semibold text-muted-foreground"
          title="Escalera"
        >
          Esc.
        </div>
      );
    case "cafetera":
      return (
        <div
          className="h-9 w-full rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-700 dark:text-amber-300"
          title="Cafetera"
        >
          <Coffee className="w-3.5 h-3.5" />
        </div>
      );
    case "tv":
      return (
        <div
          className="h-9 w-full rounded-lg bg-muted/60 border border-border/60 flex items-center justify-center text-muted-foreground"
          title="TV"
        >
          <Tv className="w-3.5 h-3.5" />
        </div>
      );
    case "puerta":
      return (
        <div
          className="h-9 w-full rounded-lg bg-muted/50 border border-dashed border-border flex items-center justify-center text-muted-foreground"
          title="Puerta"
        >
          <DoorOpen className="w-3.5 h-3.5" />
        </div>
      );
    case "waves":
      return (
        <div className="h-9 w-full flex items-center justify-center text-sky-500/60">
          <Waves className="w-3.5 h-3.5" />
        </div>
      );
    default:
      return (
        <div className="h-9 w-full rounded-lg bg-muted/40 border border-border/40 flex items-center justify-center text-[10px] text-muted-foreground">
          {cell.type}
        </div>
      );
  }
}

export function ClientSeatPicker({
  tour,
  reservations,
  layoutConfig,
  requiredCount,
  selectedSeats,
  onChange,
  disabled = false,
}: ClientSeatPickerProps) {
  const units = useMemo(
    () => (tour.transportUnits || []).filter((u) => u.category !== "cruises"),
    [tour.transportUnits]
  );

  const [activeUnitId, setActiveUnitId] = useState<number>(() => units[0]?.id ?? 1);
  const currentUnit = units.find((u) => u.id === activeUnitId) || units[0];

  const unitLayout = useMemo(() => {
    if (!currentUnit || !layoutConfig) return null;
    return layoutConfig[currentUnit.category]?.[currentUnit.type]?.layout || null;
  }, [currentUnit, layoutConfig]);

  const floorEntries = useMemo(() => {
    if (!unitLayout?.floors) return [];
    return Object.entries(unitLayout.floors);
  }, [unitLayout]);

  const [activeFloorKey, setActiveFloorKey] = useState<string>("");
  const effectiveFloorKey =
    floorEntries.find(([k]) => k === activeFloorKey)?.[0] || floorEntries[0]?.[0] || "";
  const activeFloor = effectiveFloorKey ? unitLayout?.floors?.[effectiveFloorKey] : null;

  const occupiedSeatKeys = useMemo(() => {
    const set = new Set<string>();
    for (const res of reservations) {
      if (res.tripId !== tour.id) continue;
      for (const s of res.assignedSeats || []) {
        set.add(`${s.unit || 1}:${String(s.seatId)}`);
      }
    }
    return set;
  }, [reservations, tour.id]);

  const selectedKeys = useMemo(
    () => new Set(selectedSeats.map((s) => `${s.unit}:${String(s.seatId)}`)),
    [selectedSeats]
  );

  if (!currentUnit || !activeFloor) {
    return null;
  }

  const toggleSeat = (seatId: string) => {
    if (disabled) return;
    const unitNum = currentUnit.id;
    const key = `${unitNum}:${seatId}`;
    if (occupiedSeatKeys.has(key)) return;

    if (selectedKeys.has(key)) {
      onChange(selectedSeats.filter((s) => !(s.unit === unitNum && String(s.seatId) === seatId)));
      return;
    }

    if (selectedSeats.length >= requiredCount) {
      // Replace the oldest seat if picking a single seat, otherwise keep limit
      if (requiredCount === 1) {
        onChange([{ seatId, unit: unitNum }]);
      }
      return;
    }

    onChange([...selectedSeats, { seatId, unit: unitNum }]);
  };

  const cols = Math.max(1, activeFloor.grid?.cols || 5);
  const gridData = activeFloor.grid?.gridData || [];

  return (
    <Card className="rounded-2xl border-border/80 shadow-sm mt-5">
      <CardHeader className="pb-4 border-b border-border/60">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg sm:text-xl font-headline">
              <Armchair className="w-5 h-5 text-primary" />
              Elegí tus butacas
            </CardTitle>
            <CardDescription className="text-xs mt-1">
              Seleccioná hasta{" "}
              <strong className="text-foreground">
                {requiredCount} {requiredCount === 1 ? "butaca" : "butacas"}
              </strong>{" "}
              disponibles en tiempo real. Si preferís, también podés dejarlo a cargo de la agencia.
            </CardDescription>
          </div>
          <Badge
            variant={selectedSeats.length === requiredCount ? "default" : "secondary"}
            className="w-fit tabular-nums"
          >
            {selectedSeats.length} / {requiredCount} elegidas
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="pt-5 space-y-4">
        {/* Unit & Floor Switchers */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {units.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {units.map((u, idx) => (
                <Button
                  key={u.id}
                  type="button"
                  size="sm"
                  variant={currentUnit.id === u.id ? "default" : "outline"}
                  className="h-8 text-xs rounded-lg"
                  onClick={() => setActiveUnitId(u.id)}
                >
                  Unidad {idx + 1}
                </Button>
              ))}
            </div>
          )}

          {floorEntries.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {floorEntries.map(([key, fl]) => (
                <Button
                  key={key}
                  type="button"
                  size="sm"
                  variant={effectiveFloorKey === key ? "default" : "outline"}
                  className="h-8 text-xs rounded-lg"
                  onClick={() => setActiveFloorKey(key)}
                >
                  {fl.name || key}
                </Button>
              ))}
            </div>
          )}
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-4 w-4 rounded border border-border bg-background inline-block" />
            Disponible
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-4 w-4 rounded bg-primary inline-block" />
            Tu elección
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-4 w-4 rounded bg-muted border border-border/60 inline-block" />
            Ocupada
          </span>
        </div>

        {/* Bus Grid */}
        <div className="mx-auto max-w-sm rounded-2xl border border-border/80 bg-muted/20 p-3.5">
          <div className="text-center text-[11px] font-semibold uppercase tracking-widest text-muted-foreground pb-2.5 mb-2.5 border-b border-border/60">
            Frente · {activeFloor.name || "Salón"}
          </div>
          <div
            className="grid gap-1.5"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {gridData.map((cell, idx) => {
              if (cell.type === "seat") {
                const seatNum = String(cell.number ?? "").trim();
                if (!seatNum) {
                  return <div key={idx} className="h-9 w-full" />;
                }
                const key = `${currentUnit.id}:${seatNum}`;
                const isOccupied = occupiedSeatKeys.has(key);
                const isSelected = selectedKeys.has(key);
                const isMaxedOut = !isSelected && selectedSeats.length >= requiredCount && requiredCount > 1;

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={disabled || isOccupied || isMaxedOut}
                    onClick={() => toggleSeat(seatNum)}
                    title={
                      isOccupied
                        ? `Butaca ${seatNum} ocupada`
                        : isSelected
                        ? `Quitar butaca ${seatNum}`
                        : `Elegir butaca ${seatNum}`
                    }
                    className={cn(
                      "h-9 w-full rounded-lg text-xs font-bold tabular-nums transition-all flex items-center justify-center border",
                      isOccupied
                        ? "bg-muted/80 text-muted-foreground/50 border-border/50 cursor-not-allowed line-through"
                        : isSelected
                        ? "bg-primary text-primary-foreground border-primary shadow-sm scale-[1.03]"
                        : isMaxedOut
                        ? "bg-background text-muted-foreground/60 border-border/60 cursor-not-allowed"
                        : "bg-background text-foreground border-border hover:border-primary hover:bg-primary/5 cursor-pointer"
                    )}
                  >
                    {isSelected ? (
                      <span className="inline-flex items-center gap-0.5">
                        <Check className="w-3 h-3" />
                        {seatNum}
                      </span>
                    ) : (
                      seatNum
                    )}
                  </button>
                );
              }

              return <div key={idx}>{renderSpecialCell(cell)}</div>;
            })}
          </div>
        </div>

        {/* Selected Seats Summary */}
        {selectedSeats.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-foreground">Elegidas:</span>
              {selectedSeats.map((s) => (
                <button
                  key={`${s.unit}:${s.seatId}`}
                  type="button"
                  onClick={() =>
                    onChange(
                      selectedSeats.filter(
                        (item) => !(item.unit === s.unit && item.seatId === s.seatId)
                      )
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-md bg-primary text-primary-foreground px-2 py-0.5 font-semibold tabular-nums hover:opacity-90"
                >
                  But. {s.seatId}
                  {units.length > 1 ? ` (U${s.unit})` : ""}
                  <X className="w-3 h-3" />
                </button>
              ))}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => onChange([])}
            >
              Limpiar
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

"use client";

import { cn } from "@/lib/utils";
import { LayoutItemType, LayoutCategory } from "@/lib/types";
import { getLayoutForType, Cell, Layout } from "@/lib/layouts";
import {
  VEHICLE_SECTION_MAP,
  VEHICLE_SECTIONS,
  getRowDominantSection,
  getSeatPositionTag,
  getSectionBandStyles,
  getSectionSeatStyles,
  unflattenGrid,
} from "@/lib/vehicle-layout-utils";
import {
  Armchair,
  ShieldIcon,
  Waves,
  PersonStandingIcon,
  BusIcon,
  ChefHatIcon,
  BedDouble,
  Anchor,
  Loader2,
  DoorOpen,
  UserCheck,
  Tv,
  UtensilsCrossed,
  Luggage,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

interface SeatSelectorProps {
  category: LayoutCategory;
  layoutType: LayoutItemType;
  occupiedSeats: string[];
  occupiedCabins: string[];
  selectedSeats: string[];
  selectedCabins: string[];
  onAssignment: (id: string, type: "seat" | "cabin") => void;
  maxAssignments: number;
  /** Optional direct layout injection for live preview inside VehicleLayoutEditor */
  previewLayout?: Layout | null;
}

const SpecialCell = ({ type }: { type: Cell["type"] }) => {
  let content = null;
  const className =
    "text-muted-foreground/80 flex flex-col items-center justify-center text-center text-[9px] leading-tight font-medium h-full w-full rounded-md bg-muted/40 border border-border/50";
  switch (type) {
    case "pasillo":
      return (
        <div className="w-full h-full flex items-center justify-center">
          <div className="w-2.5 h-full rounded-sm bg-muted/60" />
        </div>
      );
    case "escalera":
      content = (
        <>
          <PersonStandingIcon className="w-3.5 h-3.5 mb-0.5" /> Esc.
        </>
      );
      break;
    case "baño":
      content = <div className="text-xs font-bold">WC</div>;
      break;
    case "cafetera":
      content = (
        <>
          <ChefHatIcon className="w-3.5 h-3.5 mb-0.5" /> Café
        </>
      );
      break;
    case "chofer":
      content = (
        <>
          <BusIcon className="w-3.5 h-3.5 mb-0.5" /> Chofer
        </>
      );
      break;
    case "puerta":
      content = (
        <>
          <DoorOpen className="w-3.5 h-3.5 mb-0.5" /> Puerta
        </>
      );
      break;
    case "guia":
      content = (
        <>
          <UserCheck className="w-3.5 h-3.5 mb-0.5" /> Guía
        </>
      );
      break;
    case "tv":
      content = (
        <>
          <Tv className="w-3.5 h-3.5 mb-0.5" /> TV
        </>
      );
      break;
    case "mesa":
      content = (
        <>
          <UtensilsCrossed className="w-3.5 h-3.5 mb-0.5" /> Mesa
        </>
      );
      break;
    case "equipaje":
      content = (
        <>
          <Luggage className="w-3.5 h-3.5 mb-0.5" /> Equip.
        </>
      );
      break;
    case "cabina":
      content = (
        <>
          <ShieldIcon className="w-3.5 h-3.5 mb-0.5" /> Cabina
        </>
      );
      break;
    case "anchor":
      content = (
        <>
          <Anchor className="w-3.5 h-3.5 mb-0.5" /> Común
        </>
      );
      break;
    case "waves":
      content = (
        <>
          <Waves className="w-3.5 h-3.5 mb-0.5" /> Piscina
        </>
      );
      break;
    case "empty":
    default:
      return <div className="w-full h-full" />;
  }
  return <div className={className}>{content}</div>;
};

export function SeatSelector({
  category,
  layoutType,
  occupiedSeats,
  occupiedCabins,
  selectedSeats,
  selectedCabins,
  onAssignment,
  maxAssignments,
  previewLayout = null,
}: SeatSelectorProps) {
  const [fetchedLayout, setFetchedLayout] = useState<Layout | null>(null);
  const [isLoading, setIsLoading] = useState(!previewLayout);

  useEffect(() => {
    if (previewLayout) {
      setIsLoading(false);
      return;
    }
    if (!layoutType || !category) return;

    setIsLoading(true);
    const fetchLayout = async () => {
      const layoutData = await getLayoutForType(category, layoutType);
      setFetchedLayout(layoutData);
      setIsLoading(false);
    };
    fetchLayout();
  }, [category, layoutType, previewLayout]);

  const layout = previewLayout ?? fetchedLayout;

  const usedSections = useMemo(() => {
    if (!layout || category !== "vehicles") return [];
    const found = new Set<string>();
    for (const floor of Object.values(layout.floors || {})) {
      for (const cell of floor.grid.gridData || []) {
        if (cell.type === "seat" && cell.section) {
          found.add(cell.section);
        }
      }
    }
    return VEHICLE_SECTIONS.filter((s) => found.has(s.id));
  }, [layout, category]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-48">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!layout) {
    return (
      <div className="text-center text-muted-foreground p-4">
        No se encontró el layout para este transporte.
      </div>
    );
  }

  const floorsArray = Object.values(layout.floors);

  const handleAssignmentClick = (id: string, type: "seat" | "cabin") => {
    const totalSelected = selectedSeats.length + selectedCabins.length;
    const isSelected =
      type === "seat" ? selectedSeats.includes(id) : selectedCabins.includes(id);

    if (isSelected) {
      onAssignment(id, type);
    } else if (totalSelected < maxAssignments) {
      onAssignment(id, type);
    }
  };

  return (
    <div className="p-2 sm:p-4 border rounded-xl bg-card space-y-6">
      <div
        className={cn(
          "grid gap-6 justify-items-center",
          floorsArray.length > 1 ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"
        )}
      >
        {floorsArray.map((floor, floorIndex) => {
          const grid = unflattenGrid(floor.grid.gridData, floor.grid.cols);
          if (grid.length === 0) return null;
          const cols = floor.grid.cols || grid[0]?.length || 1;

          return (
            <div
              key={floorIndex}
              className="w-full max-w-[340px] flex flex-col items-center rounded-3xl border-2 border-border/80 bg-background/70 px-3 pt-3 pb-4"
            >
              {floorsArray.length > 1 && (
                <h3 className="mb-2 text-sm font-bold text-center">{floor.name}</h3>
              )}
              <div className="w-full mb-3 py-1.5 px-3 text-center rounded-t-2xl rounded-b-md border border-dashed border-muted-foreground/50 bg-muted/50 text-[11px] font-semibold tracking-wider uppercase text-muted-foreground">
                Frente
              </div>

              <div className="w-full space-y-1.5">
                {grid.map((row, rowIndex) => {
                  const dominant =
                    category === "vehicles" ? getRowDominantSection(row) : "service";
                  const prevDominant =
                    category === "vehicles" && rowIndex > 0
                      ? getRowDominantSection(grid[rowIndex - 1])
                      : null;
                  const showSectionBanner =
                    category === "vehicles" &&
                    dominant !== "service" &&
                    dominant !== "unassigned" &&
                    dominant !== prevDominant;
                  const bandMeta =
                    dominant !== "service" && dominant !== "unassigned"
                      ? VEHICLE_SECTION_MAP[dominant]
                      : null;

                  return (
                    <div key={rowIndex} className="space-y-1">
                      {showSectionBanner && bandMeta && (
                        <div
                          style={getSectionBandStyles(bandMeta.id)}
                          className="px-2 py-0.5 rounded border text-[10px] font-semibold text-center mt-1"
                        >
                          {bandMeta.label}
                        </div>
                      )}
                      <div
                        className="grid gap-1 justify-items-center"
                        style={{
                          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                        }}
                      >
                        {row.map((cell, cellIndex) => {
                          const key = `${floorIndex}-${rowIndex}-${cellIndex}`;

                          if (cell.type !== "seat" && cell.type !== "cabin") {
                            return (
                              <div
                                key={key}
                                className="flex items-center justify-center w-full aspect-square max-w-[48px] p-0.5"
                              >
                                <SpecialCell type={cell.type} />
                              </div>
                            );
                          }

                          const isSeat = cell.type === "seat";
                          const id = String(cell.number);
                          const isOccupied = isSeat
                            ? occupiedSeats.includes(id)
                            : occupiedCabins.includes(id);
                          const isSelected = isSeat
                            ? selectedSeats.includes(id)
                            : selectedCabins.includes(id);
                          const Icon = isSeat ? Armchair : BedDouble;
                          const seatSectionMeta =
                            isSeat && cell.section
                              ? VEHICLE_SECTION_MAP[cell.section]
                              : null;
                          const posTag =
                            isSeat && category === "vehicles"
                              ? getSeatPositionTag(grid, rowIndex, cellIndex)
                              : null;

                          return (
                            <div
                              key={key}
                              className="flex items-center justify-center w-full aspect-square max-w-[48px] p-0.5"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  handleAssignmentClick(id, cell.type as "seat" | "cabin")
                                }
                                disabled={isOccupied}
                                style={
                                  !isOccupied && !isSelected && seatSectionMeta
                                    ? getSectionSeatStyles(seatSectionMeta.id)
                                    : undefined
                                }
                                title={
                                  seatSectionMeta
                                    ? `Asiento ${id} · ${seatSectionMeta.label}`
                                    : `Asiento ${id}`
                                }
                                className={cn(
                                  "relative flex items-center justify-center w-full h-full rounded-md transition-colors font-mono tabular-nums text-xs",
                                  isOccupied
                                    ? "bg-destructive/50 text-destructive-foreground/80 cursor-not-allowed border border-destructive/40"
                                    : isSelected
                                    ? "bg-primary text-primary-foreground ring-2 ring-offset-1 ring-primary border border-primary"
                                    : seatSectionMeta
                                    ? "border-2 text-foreground hover:brightness-95"
                                    : "bg-secondary hover:bg-primary/20 border border-border/60"
                                )}
                              >
                                <Icon className="w-4 h-4 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 opacity-15" />
                                {posTag && (
                                  <span className="absolute top-0.5 right-1 text-[7px] font-sans font-bold opacity-60">
                                    {posTag}
                                  </span>
                                )}
                                <span className="relative font-bold">{id}</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Status + Section Legends */}
      <div className="space-y-2.5 pt-2 border-t border-border/60">
        <div className="flex flex-wrap justify-center gap-4 text-xs">
          <div className="flex items-center gap-1.5">
            <div className="w-3.5 h-3.5 rounded-sm bg-secondary border" />
            <span>Disponible</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-3.5 h-3.5 rounded-sm bg-primary" />
            <span>Seleccionado</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-3.5 h-3.5 rounded-sm bg-destructive/50" />
            <span>Ocupado</span>
          </div>
        </div>

        {usedSections.length > 0 && (
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
            {usedSections.map((sec) => (
              <div key={sec.id} className="flex items-center gap-1.5">
                <span
                  className="w-3 h-3 rounded-sm border-2"
                  style={getSectionSeatStyles(sec.id)}
                />
                <span>{sec.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

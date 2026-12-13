"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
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
import { useToast } from "@/hooks/use-toast";
import type { CustomLayoutConfig } from "@/lib/types";
import type { Cell, Layout, VehicleSectionType } from "@/lib/layouts";
import {
  VEHICLE_SECTIONS,
  VEHICLE_SECTION_MAP,
  VEHICLE_TEMPLATES,
  type VehicleToolType,
  type RenumberMode,
  analyzeVehicleLayout,
  applySectionToCell,
  applySectionToRow,
  applyToolToCell,
  cloneLayout,
  createEmptyGrid,
  flattenGrid,
  getRowDominantSection,
  getSeatPositionTag,
  getSectionBandStyles,
  getSectionChipStyles,
  getSectionSeatStyles,
  insertColInFloor,
  insertRowInFloor,
  removeColInFloor,
  removeRowInFloor,
  renumberSeats,
  resizeFloorGrid,
  unflattenGrid,
  updateSeatNumber,
} from "@/lib/vehicle-layout-utils";
import { downloadVehicleLayoutPdf } from "@/lib/vehicle-pdf-export";
import { SeatSelector } from "@/components/booking/seat-selector";
import { cn } from "@/lib/utils";
import {
  Armchair,
  Bus,
  ChefHat,
  DoorOpen,
  Eraser,
  Eye,
  FileDown,
  Hash,
  Layers,
  Luggage,
  Paintbrush,
  PersonStanding,
  Plus,
  PlusCircle,
  Redo2,
  RotateCcw,
  Sparkles,
  Trash2,
  Tv,
  Undo2,
  UserCheck,
  UtensilsCrossed,
  AlertTriangle,
  Check,
  X,
  ArrowDownUp,
  Columns3,
  Rows3,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
} from "lucide-react";

export interface VehicleLayoutEditorProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onSave: (originalKey: string | null, config: CustomLayoutConfig) => void;
  layoutKey?: string | null;
  layoutConfig?: CustomLayoutConfig;
  activeTripsUsingLayout?: { id: string; destination: string }[];
}

type EditorLayer = "structure" | "sections" | "preview";

const TOOL_ITEMS: {
  id: VehicleToolType;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "seat", label: "Asiento", shortLabel: "Asiento", icon: Armchair },
  { id: "edit_number", label: "Editar N°", shortLabel: "N°", icon: Hash },
  { id: "pasillo", label: "Pasillo", shortLabel: "Pasillo", icon: ArrowDownUp },
  { id: "chofer", label: "Chofer", shortLabel: "Chofer", icon: Bus },
  { id: "puerta", label: "Puerta", shortLabel: "Puerta", icon: DoorOpen },
  { id: "baño", label: "Baño", shortLabel: "Baño", icon: Sparkles },
  { id: "escalera", label: "Escalera", shortLabel: "Escal.", icon: PersonStanding },
  { id: "cafetera", label: "Cafetera", shortLabel: "Café", icon: ChefHat },
  { id: "guia", label: "Guía / Coord.", shortLabel: "Guía", icon: UserCheck },
  { id: "tv", label: "TV / Pantalla", shortLabel: "TV", icon: Tv },
  { id: "mesa", label: "Mesa", shortLabel: "Mesa", icon: UtensilsCrossed },
  { id: "equipaje", label: "Equipaje", shortLabel: "Equip.", icon: Luggage },
  { id: "empty", label: "Borrador", shortLabel: "Borrar", icon: Eraser },
];

const MAX_HISTORY = 40;

function createInitialBlankLayout(): Layout {
  return {
    floors: {
      floor_0: {
        name: "Planta Baja",
        grid: {
          gridData: flattenGrid(createEmptyGrid(6, 5)),
          cols: 5,
        },
      },
    },
  };
}

function SpecialVehicleCell({ type }: { type: Cell["type"] }) {
  switch (type) {
    case "pasillo":
      return (
        <div className="w-full h-full flex items-center justify-center rounded-md bg-muted/50 border border-dashed border-border/70">
          <span className="text-[9px] font-medium text-muted-foreground/80 tracking-tight">
            Pasillo
          </span>
        </div>
      );
    case "chofer":
      return (
        <div className="w-full h-full flex flex-col items-center justify-center rounded-md bg-slate-200/80 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-[9px] font-semibold">
          <Bus className="w-3.5 h-3.5 mb-0.5" />
          Chofer
        </div>
      );
    case "puerta":
      return (
        <div className="w-full h-full flex flex-col items-center justify-center rounded-md bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 text-[9px] font-semibold">
          <DoorOpen className="w-3.5 h-3.5 mb-0.5" />
          Puerta
        </div>
      );
    case "baño":
      return (
        <div className="w-full h-full flex flex-col items-center justify-center rounded-md bg-sky-100/80 dark:bg-sky-950/60 text-sky-900 dark:text-sky-200 text-[9px] font-semibold">
          <span className="text-sm leading-none">WC</span>
          <span className="text-[8px] mt-0.5">Baño</span>
        </div>
      );
    case "escalera":
      return (
        <div className="w-full h-full flex flex-col items-center justify-center rounded-md bg-muted text-foreground/80 text-[9px] font-semibold">
          <PersonStanding className="w-3.5 h-3.5 mb-0.5" />
          Escal.
        </div>
      );
    case "cafetera":
      return (
        <div className="w-full h-full flex flex-col items-center justify-center rounded-md bg-amber-100/90 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 text-[9px] font-semibold">
          <ChefHat className="w-3.5 h-3.5 mb-0.5" />
          Café
        </div>
      );
    case "guia":
      return (
        <div className="w-full h-full flex flex-col items-center justify-center rounded-md bg-purple-100/80 dark:bg-purple-950/60 text-purple-900 dark:text-purple-200 text-[9px] font-semibold">
          <UserCheck className="w-3.5 h-3.5 mb-0.5" />
          Guía
        </div>
      );
    case "tv":
      return (
        <div className="w-full h-full flex flex-col items-center justify-center rounded-md bg-slate-200/70 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-[9px] font-semibold">
          <Tv className="w-3.5 h-3.5 mb-0.5" />
          TV
        </div>
      );
    case "mesa":
      return (
        <div className="w-full h-full flex flex-col items-center justify-center rounded-md bg-orange-100/80 dark:bg-orange-950/60 text-orange-900 dark:text-orange-200 text-[9px] font-semibold">
          <UtensilsCrossed className="w-3.5 h-3.5 mb-0.5" />
          Mesa
        </div>
      );
    case "equipaje":
      return (
        <div className="w-full h-full flex flex-col items-center justify-center rounded-md bg-muted text-muted-foreground text-[9px] font-semibold">
          <Luggage className="w-3.5 h-3.5 mb-0.5" />
          Equip.
        </div>
      );
    default:
      return (
        <div className="w-full h-full rounded-md border border-dashed border-border/50 bg-background/40" />
      );
  }
}

export function VehicleLayoutEditor({
  isOpen,
  onOpenChange,
  onSave,
  layoutKey,
  layoutConfig,
  activeTripsUsingLayout = [],
}: VehicleLayoutEditorProps) {
  const { toast } = useToast();

  const [name, setName] = useState("");
  const [layout, setLayout] = useState<Layout>(createInitialBlankLayout);
  const [history, setHistory] = useState<Layout[]>([]);
  const [future, setFuture] = useState<Layout[]>([]);

  const [activeLayer, setActiveLayer] = useState<EditorLayer>("structure");
  const [activeTool, setActiveTool] = useState<VehicleToolType>("seat");
  const [activeSection, setActiveSection] = useState<VehicleSectionType | null>("semicama");
  const [activeFloorKey, setActiveFloorKey] = useState<string>("floor_0");
  const [dragPaintEnabled, setDragPaintEnabled] = useState<boolean>(true);
  const [showRowColControls, setShowRowColControls] = useState<boolean>(false);
  const [showTemplatesPanel, setShowTemplatesPanel] = useState<boolean>(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState<boolean>(false);

  // Inline seat number editor state
  const [editingSeatTarget, setEditingSeatTarget] = useState<{
    floorKey: string;
    row: number;
    col: number;
    value: string;
  } | null>(null);

  // Auto-renumber controls
  const [renumberMode, setRenumberMode] = useState<RenumberMode>("row-ltr");
  const [renumberStart, setRenumberStart] = useState<string>("1");

  // Pointer drag tracking
  const isPointerDownRef = useRef(false);
  const dragSnapshotPushedRef = useRef(false);

  // Initialize state when modal opens
  useEffect(() => {
    if (!isOpen) return;

    if (layoutConfig) {
      setName(layoutConfig.name || "");
      const cloned = cloneLayout(layoutConfig.layout);
      setLayout(cloned);
      setActiveFloorKey(Object.keys(cloned.floors)[0] || "floor_0");
      setShowTemplatesPanel(false);
    } else {
      setName("");
      const blank = createInitialBlankLayout();
      setLayout(blank);
      setActiveFloorKey("floor_0");
      setShowTemplatesPanel(true);
    }
    setHistory([]);
    setFuture([]);
    setActiveLayer("structure");
    setActiveTool("seat");
    setActiveSection("semicama");
    setEditingSeatTarget(null);
    setShowRowColControls(false);
    setMobileDrawerOpen(!layoutConfig);

    // Disable drag-paint by default on coarse-pointer (mobile touch) devices so vertical scrolling stays smooth
    if (typeof window !== "undefined" && window.matchMedia) {
      const isTouch = window.matchMedia("(pointer: coarse)").matches;
      setDragPaintEnabled(!isTouch);
    }
  }, [isOpen, layoutConfig]);

  // Global pointer-up listener to end drag painting cleanly
  useEffect(() => {
    const handlePointerUp = () => {
      isPointerDownRef.current = false;
      dragSnapshotPushedRef.current = false;
    };
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, []);

  const commitLayoutChange = useCallback(
    (updater: (prev: Layout) => Layout, pushToHistory = true) => {
      setLayout((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        if (pushToHistory) {
          setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), prev]);
          setFuture([]);
        }
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setLayout((curr) => {
        setFuture((f) => [curr, ...f.slice(0, MAX_HISTORY - 1)]);
        return previous;
      });
      return h.slice(0, -1);
    });
    setEditingSeatTarget(null);
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const nextState = f[0];
      setLayout((curr) => {
        setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), curr]);
        return nextState;
      });
      return f.slice(1);
    });
    setEditingSeatTarget(null);
  }, []);

  // Keyboard shortcuts Ctrl+Z / Ctrl+Y
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))
      ) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, handleUndo, handleRedo]);

  const analysis = useMemo(() => analyzeVehicleLayout(layout), [layout]);
  const floorKeys = useMemo(() => Object.keys(layout.floors), [layout.floors]);
  const safeActiveFloorKey = layout.floors[activeFloorKey]
    ? activeFloorKey
    : floorKeys[0] || "floor_0";
  const currentFloor = layout.floors[safeActiveFloorKey];

  const duplicateSet = useMemo(
    () => new Set(analysis.duplicateSeatNumbers),
    [analysis.duplicateSeatNumbers]
  );

  // Cell interaction handler
  const applyInteraction = useCallback(
    (floorKey: string, row: number, col: number, isDragStep: boolean) => {
      const floor = layout.floors[floorKey];
      if (!floor) return;
      const grid = unflattenGrid(floor.grid.gridData, floor.grid.cols);
      const cell = grid[row]?.[col];
      if (!cell) return;

      if (activeLayer === "sections") {
        // Overlay layer ONLY updates sections on seats
        if (cell.type !== "seat") return;
        const shouldPush = !isDragStep || !dragSnapshotPushedRef.current;
        if (isDragStep) dragSnapshotPushedRef.current = true;
        commitLayoutChange(
          (prev) => applySectionToCell(prev, floorKey, row, col, activeSection),
          shouldPush
        );
        return;
      }

      if (activeTool === "edit_number") {
        if (cell.type === "seat") {
          setEditingSeatTarget({
            floorKey,
            row,
            col,
            value: cell.number ? String(cell.number) : "",
          });
        }
        return;
      }

      const shouldPush = !isDragStep || !dragSnapshotPushedRef.current;
      if (isDragStep) dragSnapshotPushedRef.current = true;
      commitLayoutChange(
        (prev) =>
          applyToolToCell(
            prev,
            floorKey,
            row,
            col,
            activeTool,
            activeTool === "seat" ? activeSection : null
          ),
        shouldPush
      );
    },
    [layout, activeLayer, activeSection, activeTool, commitLayoutChange]
  );

  const handleApplyTemplate = (templateId: string) => {
    const tpl = VEHICLE_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const built = tpl.build();
    commitLayoutChange(() => built, true);
    if (!name.trim()) {
      setName(tpl.name);
    }
    setActiveFloorKey(Object.keys(built.floors)[0] || "floor_0");
    setShowTemplatesPanel(false);
    setEditingSeatTarget(null);
    toast({
      title: "Plantilla aplicada",
      description: `Se cargó "${tpl.name}" con ${tpl.capacity} plazas y secciones precargadas.`,
    });
  };

  const handleAddFloor = () => {
    const newKey = `floor_${Date.now()}`;
    const idx = floorKeys.length + 1;
    const defaultName = idx === 2 ? "Planta Alta" : `Piso ${idx}`;
    const cols = currentFloor?.grid.cols || 5;
    commitLayoutChange((prev) => ({
      ...prev,
      floors: {
        ...prev.floors,
        [newKey]: {
          name: defaultName,
          grid: {
            gridData: flattenGrid(createEmptyGrid(8, cols)),
            cols,
          },
        },
      },
    }));
    setActiveFloorKey(newKey);
  };

  const handleRemoveFloor = (keyToRemove: string) => {
    if (floorKeys.length <= 1) return;
    commitLayoutChange((prev) => {
      const nextFloors = { ...prev.floors };
      delete nextFloors[keyToRemove];
      return { ...prev, floors: nextFloors };
    });
    const remaining = floorKeys.filter((k) => k !== keyToRemove);
    setActiveFloorKey(remaining[0] || "floor_0");
    setEditingSeatTarget(null);
  };

  const handleClearFloor = (floorKey: string) => {
    commitLayoutChange((prev) => {
      const floor = prev.floors[floorKey];
      if (!floor) return prev;
      const rows = unflattenGrid(floor.grid.gridData, floor.grid.cols).length || 6;
      const cols = floor.grid.cols || 5;
      return {
        ...prev,
        floors: {
          ...prev.floors,
          [floorKey]: {
            ...floor,
            grid: {
              gridData: flattenGrid(createEmptyGrid(rows, cols)),
              cols,
            },
          },
        },
      };
    });
    setEditingSeatTarget(null);
  };

  const handleSaveSeatNumber = () => {
    if (!editingSeatTarget) return;
    const parsed = editingSeatTarget.value.trim() === "" ? "" : parseInt(editingSeatTarget.value, 10);
    if (parsed !== "" && (Number.isNaN(parsed) || parsed <= 0)) {
      toast({
        title: "Número inválido",
        description: "Ingresá un número de asiento mayor a 0.",
        variant: "destructive",
      });
      return;
    }
    commitLayoutChange((prev) =>
      updateSeatNumber(
        prev,
        editingSeatTarget.floorKey,
        editingSeatTarget.row,
        editingSeatTarget.col,
        parsed
      )
    );
    setEditingSeatTarget(null);
  };

  const handleRenumber = () => {
    const startNum = Math.max(1, parseInt(renumberStart, 10) || 1);
    commitLayoutChange((prev) => renumberSeats(prev, renumberMode, startNum));
    setEditingSeatTarget(null);
    toast({
      title: "Asientos renumerados",
      description: `Se renumeraron ${analysis.totalSeats} plazas correlativamente desde el N° ${startNum}.`,
    });
  };

  const handleExportPdf = () => {
    try {
      downloadVehicleLayoutPdf({
        name: name.trim() || "Vehículo sin nombre",
        capacity: analysis.totalSeats,
        layout,
      });
      toast({
        title: "PDF exportado",
        description: "Se descargó la vista superior con las secciones separadas.",
      });
    } catch (error) {
      console.error("Error exporting vehicle PDF:", error);
      toast({
        title: "Error al exportar PDF",
        description: "No se pudo generar el plano en PDF.",
        variant: "destructive",
      });
    }
  };

  const handleSaveClick = () => {
    if (!name.trim()) {
      toast({
        title: "Nombre obligatorio",
        description: "Escribí un nombre para este tipo de vehículo.",
        variant: "destructive",
      });
      return;
    }
    if (analysis.duplicateSeatNumbers.length > 0) {
      toast({
        title: "Números de asiento duplicados",
        description: `Corregí o renumerá los asientos repetidos: ${analysis.duplicateSeatNumbers.join(", ")}.`,
        variant: "destructive",
      });
      return;
    }
    if (analysis.unnumberedSeatsCount > 0) {
      toast({
        title: "Asientos sin número",
        description: `Hay ${analysis.unnumberedSeatsCount} asiento(s) sin número asignado. Usá "Autonumerar" o editalos manualmente.`,
        variant: "destructive",
      });
      return;
    }

    onSave(layoutKey ?? null, {
      name: name.trim(),
      capacity: analysis.totalSeats,
      layout: cloneLayout(layout),
    });
  };

  const renderFloorCanvas = (floorKey: string) => {
    const floor = layout.floors[floorKey];
    if (!floor) return null;
    const grid = unflattenGrid(floor.grid.gridData, floor.grid.cols);
    const numRows = grid.length;
    const numCols = floor.grid.cols || grid[0]?.length || 4;
    const floorSeatCount = analysis.perFloorSeats[floorKey] || 0;

    return (
      <div className="space-y-3">
        {/* Floor header bar: rename, dimensions, row/col toggle, clear/delete */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/70">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Input
              aria-label="Nombre del piso"
              value={floor.name}
              onChange={(e) => {
                const val = e.target.value;
                setLayout((prev) => ({
                  ...prev,
                  floors: {
                    ...prev.floors,
                    [floorKey]: { ...prev.floors[floorKey], name: val },
                  },
                }));
              }}
              className="h-9 max-w-[220px] font-semibold text-sm"
            />
            <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
              {floorSeatCount} plazas · {numRows}×{numCols}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="flex items-center gap-1 text-xs">
              <Label htmlFor={`rows-${floorKey}`} className="text-xs text-muted-foreground">
                Filas
              </Label>
              <Input
                id={`rows-${floorKey}`}
                type="number"
                min={1}
                max={30}
                value={numRows}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  if (!Number.isNaN(val) && val >= 1 && val <= 30) {
                    commitLayoutChange((prev) => ({
                      ...prev,
                      floors: {
                        ...prev.floors,
                        [floorKey]: resizeFloorGrid(prev.floors[floorKey], val, numCols),
                      },
                    }));
                  }
                }}
                className="w-14 h-8 text-center tabular-nums px-1.5"
              />
            </div>

            <div className="flex items-center gap-1 text-xs">
              <Label htmlFor={`cols-${floorKey}`} className="text-xs text-muted-foreground">
                Col.
              </Label>
              <Input
                id={`cols-${floorKey}`}
                type="number"
                min={1}
                max={10}
                value={numCols}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  if (!Number.isNaN(val) && val >= 1 && val <= 10) {
                    commitLayoutChange((prev) => ({
                      ...prev,
                      floors: {
                        ...prev.floors,
                        [floorKey]: resizeFloorGrid(prev.floors[floorKey], numRows, val),
                      },
                    }));
                  }
                }}
                className="w-14 h-8 text-center tabular-nums px-1.5"
              />
            </div>

            <Button
              type="button"
              variant={showRowColControls ? "secondary" : "outline"}
              size="sm"
              className="h-8 px-2 text-xs"
              onClick={() => setShowRowColControls((v) => !v)}
              title="Mostrar controles para insertar/quitar filas y columnas"
            >
              <Rows3 className="w-3.5 h-3.5 mr-1" />
              Filas/Col
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-destructive"
              onClick={() => handleClearFloor(floorKey)}
              title="Limpiar este piso"
              aria-label="Limpiar este piso"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </Button>

            {floorKeys.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-destructive hover:bg-destructive/10"
                onClick={() => handleRemoveFloor(floorKey)}
                title="Eliminar piso"
                aria-label="Eliminar piso"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        </div>

        {/* Inline seat number editor bar (appears when editing a specific seat) */}
        {editingSeatTarget && editingSeatTarget.floorKey === floorKey && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border border-primary/40 bg-primary/5">
            <div className="flex items-center gap-2 text-xs font-medium">
              <Hash className="w-4 h-4 text-primary" />
              <span>
                Editando asiento (Fila {editingSeatTarget.row + 1}, Col {editingSeatTarget.col + 1})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={1}
                autoFocus
                aria-label="Número de asiento"
                value={editingSeatTarget.value}
                onChange={(e) =>
                  setEditingSeatTarget((prev) =>
                    prev ? { ...prev, value: e.target.value } : null
                  )
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSaveSeatNumber();
                  if (e.key === "Escape") setEditingSeatTarget(null);
                }}
                className="w-20 h-9 text-center font-mono font-bold tabular-nums"
              />
              <Button type="button" size="sm" className="h-9" onClick={handleSaveSeatNumber}>
                <Check className="w-4 h-4 mr-1" />
                Aplicar
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-9 w-9"
                onClick={() => setEditingSeatTarget(null)}
                aria-label="Cancelar edición de número"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}

        {/* Top-Down Vehicle Chassis */}
        <div className="flex justify-center overflow-x-auto pb-2">
          <div className="relative inline-flex flex-col items-center rounded-[28px] border-2 border-border bg-card px-3 sm:px-5 pt-3 pb-4 shadow-sm select-none min-w-fit">
            {/* Windshield / Front Hood */}
            <div className="w-full max-w-[340px] mb-3 rounded-t-2xl rounded-b-md border border-border/80 bg-muted/60 py-1.5 px-3 text-center">
              <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Frente / Parabrisas
              </span>
            </div>

            {/* Optional Column Insert/Delete Controls */}
            {showRowColControls && (
              <div
                className="grid gap-1.5 mb-1.5 w-full items-center"
                style={{
                  gridTemplateColumns: `34px repeat(${numCols}, minmax(44px, 52px))`,
                }}
              >
                <div className="flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() =>
                      commitLayoutChange((prev) => ({
                        ...prev,
                        floors: {
                          ...prev.floors,
                          [floorKey]: insertColInFloor(prev.floors[floorKey], 0),
                        },
                      }))
                    }
                    className="h-6 w-6 rounded border border-border hover:bg-primary/10 text-muted-foreground hover:text-primary flex items-center justify-center text-[10px]"
                    title="Insertar columna al inicio"
                    aria-label="Insertar columna al inicio"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
                {Array.from({ length: numCols }).map((_, cIdx) => (
                  <div key={cIdx} className="flex items-center justify-center gap-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        commitLayoutChange((prev) => ({
                          ...prev,
                          floors: {
                            ...prev.floors,
                            [floorKey]: removeColInFloor(prev.floors[floorKey], cIdx),
                          },
                        }))
                      }
                      disabled={numCols <= 1}
                      className="h-6 px-1 rounded border border-border/70 text-[10px] text-muted-foreground hover:text-destructive hover:border-destructive/50 disabled:opacity-30"
                      title={`Quitar columna ${cIdx + 1}`}
                      aria-label={`Quitar columna ${cIdx + 1}`}
                    >
                      -C{cIdx + 1}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commitLayoutChange((prev) => ({
                          ...prev,
                          floors: {
                            ...prev.floors,
                            [floorKey]: insertColInFloor(prev.floors[floorKey], cIdx + 1),
                          },
                        }))
                      }
                      disabled={numCols >= 10}
                      className="h-6 w-5 rounded border border-border/70 text-[10px] text-muted-foreground hover:text-primary hover:border-primary/50 disabled:opacity-30 flex items-center justify-center"
                      title={`Insertar columna después de ${cIdx + 1}`}
                      aria-label={`Insertar columna después de ${cIdx + 1}`}
                    >
                      +
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Rows with automatic Section Divider Bands */}
            <div className="space-y-1.5 w-full">
              {grid.map((row, rowIndex) => {
                const dominant = getRowDominantSection(row);
                const prevDominant =
                  rowIndex > 0 ? getRowDominantSection(grid[rowIndex - 1]) : null;
                const showSectionHeader =
                  dominant !== "service" &&
                  dominant !== "unassigned" &&
                  dominant !== prevDominant;
                const sectionMeta =
                  dominant !== "service" && dominant !== "unassigned"
                    ? VEHICLE_SECTION_MAP[dominant]
                    : null;
                const rowHasSeats = row.some((c) => c.type === "seat");

                return (
                  <div key={rowIndex} className="space-y-1">
                    {showSectionHeader && sectionMeta && (
                      <div
                        style={getSectionBandStyles(sectionMeta.id)}
                        className="flex items-center justify-between px-2.5 py-1 rounded-md border text-[11px] font-semibold mt-1.5"
                      >
                        <span className="flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: sectionMeta.hexBanner }}
                            aria-hidden="true"
                          />
                          {sectionMeta.label}
                        </span>
                        <span className="text-[10px] opacity-80">Fila {rowIndex + 1}+</span>
                      </div>
                    )}

                    <div
                      className="grid gap-1.5 items-center"
                      style={{
                        gridTemplateColumns: `34px repeat(${numCols}, minmax(44px, 52px))`,
                      }}
                    >
                      {/* Row gutter: row index OR 1-tap Section Row Paint OR insert/delete row */}
                      <div className="flex items-center justify-center">
                        {activeLayer === "sections" && rowHasSeats ? (
                          <button
                            type="button"
                            onClick={() =>
                              commitLayoutChange((prev) =>
                                applySectionToRow(prev, floorKey, rowIndex, activeSection)
                              )
                            }
                            style={activeSection ? getSectionBandStyles(activeSection) : undefined}
                            title={`Pintar toda la fila ${rowIndex + 1} con ${
                              activeSection ? VEHICLE_SECTION_MAP[activeSection].label : "Sin sección"
                            }`}
                            aria-label={`Aplicar sección a toda la fila ${rowIndex + 1}`}
                            className={cn(
                              "h-9 w-8 rounded-md border text-[10px] font-bold flex flex-col items-center justify-center transition-colors",
                              !activeSection && "border-border text-muted-foreground hover:bg-muted"
                            )}
                          >
                            <span>F{rowIndex + 1}</span>
                            <span className="text-[8px] font-normal">Fila</span>
                          </button>
                        ) : showRowColControls ? (
                          <div className="flex flex-col gap-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                commitLayoutChange((prev) => ({
                                  ...prev,
                                  floors: {
                                    ...prev.floors,
                                    [floorKey]: insertRowInFloor(prev.floors[floorKey], rowIndex),
                                  },
                                }))
                              }
                              className="h-5 w-7 rounded border border-border text-[10px] hover:bg-primary/10 hover:text-primary flex items-center justify-center"
                              title={`Insertar fila arriba de F${rowIndex + 1}`}
                              aria-label={`Insertar fila arriba de ${rowIndex + 1}`}
                            >
                              +
                            </button>
                            <button
                              type="button"
                              disabled={numRows <= 1}
                              onClick={() =>
                                commitLayoutChange((prev) => ({
                                  ...prev,
                                  floors: {
                                    ...prev.floors,
                                    [floorKey]: removeRowInFloor(prev.floors[floorKey], rowIndex),
                                  },
                                }))
                              }
                              className="h-5 w-7 rounded border border-border text-[10px] hover:bg-destructive/10 hover:text-destructive disabled:opacity-30 flex items-center justify-center"
                              title={`Eliminar fila F${rowIndex + 1}`}
                              aria-label={`Eliminar fila ${rowIndex + 1}`}
                            >
                              −
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                            F{rowIndex + 1}
                          </span>
                        )}
                      </div>

                      {/* Grid cells */}
                      {row.map((cell, colIndex) => {
                        const cellKey = `${floorKey}-${rowIndex}-${colIndex}`;
                        const isSeat = cell.type === "seat";
                        const seatNum = isSeat && typeof cell.number === "number" ? cell.number : null;
                        const isDuplicate = seatNum !== null && duplicateSet.has(seatNum);
                        const isMissingNum = isSeat && (cell.number === "" || !cell.number);
                        const seatSectionMeta =
                          isSeat && cell.section ? VEHICLE_SECTION_MAP[cell.section] : null;
                        const posTag = isSeat ? getSeatPositionTag(grid, rowIndex, colIndex) : null;
                        const isEditingThis =
                          editingSeatTarget?.floorKey === floorKey &&
                          editingSeatTarget?.row === rowIndex &&
                          editingSeatTarget?.col === colIndex;

                        return (
                          <button
                            key={cellKey}
                            type="button"
                            onPointerDown={(e) => {
                              // Only capture drag-paint for mouse or when dragPaintEnabled
                              if (dragPaintEnabled && e.pointerType === "mouse") {
                                e.preventDefault();
                                isPointerDownRef.current = true;
                                dragSnapshotPushedRef.current = false;
                                applyInteraction(floorKey, rowIndex, colIndex, true);
                              } else {
                                applyInteraction(floorKey, rowIndex, colIndex, false);
                              }
                            }}
                            onPointerEnter={(e) => {
                              if (
                                dragPaintEnabled &&
                                isPointerDownRef.current &&
                                e.pointerType === "mouse"
                              ) {
                                applyInteraction(floorKey, rowIndex, colIndex, true);
                              }
                            }}
                            onDoubleClick={() => {
                              if (isSeat) {
                                setEditingSeatTarget({
                                  floorKey,
                                  row: rowIndex,
                                  col: colIndex,
                                  value: cell.number ? String(cell.number) : "",
                                });
                              }
                            }}
                            style={
                              isSeat && seatSectionMeta && !isDuplicate && !isMissingNum
                                ? getSectionSeatStyles(seatSectionMeta.id)
                                : undefined
                            }
                            aria-label={
                              isSeat
                                ? `Asiento ${cell.number || "sin número"}${
                                    seatSectionMeta ? `, ${seatSectionMeta.label}` : ""
                                  }, fila ${rowIndex + 1} columna ${colIndex + 1}`
                                : `${cell.type}, fila ${rowIndex + 1} columna ${colIndex + 1}`
                            }
                            className={cn(
                              "relative h-11 sm:h-12 w-full rounded-lg transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                              isSeat &&
                                (seatSectionMeta
                                  ? "border-2 text-foreground"
                                  : "border-2 border-primary/40 bg-secondary/80 text-foreground hover:bg-primary/15"),
                              isDuplicate && "ring-2 ring-destructive border-destructive bg-destructive/15",
                              isMissingNum && "ring-2 ring-amber-500 border-amber-500 bg-amber-500/15",
                              isEditingThis && "ring-2 ring-offset-2 ring-primary",
                              activeLayer === "sections" && !isSeat && "opacity-45 cursor-default"
                            )}
                          >
                            {isSeat ? (
                              <div className="flex flex-col items-center justify-center w-full h-full px-0.5">
                                {posTag && (
                                  <span className="absolute top-0.5 right-1 text-[8px] font-bold opacity-60">
                                    {posTag}
                                  </span>
                                )}
                                <span className="font-mono text-xs sm:text-sm font-bold tabular-nums leading-none">
                                  {cell.number || "?"}
                                </span>
                                <span className="text-[8px] leading-tight truncate max-w-full opacity-80 mt-0.5">
                                  {seatSectionMeta ? seatSectionMeta.shortLabel : "General"}
                                </span>
                                {/* Subtle backrest bar at bottom of top-down seat */}
                                <span
                                  aria-hidden="true"
                                  className="absolute bottom-0.5 left-2 right-2 h-1 rounded-full opacity-45"
                                  style={{
                                    backgroundColor: seatSectionMeta
                                      ? seatSectionMeta.hexBorder
                                      : "hsl(var(--primary))",
                                  }}
                                />
                              </div>
                            ) : (
                              <SpecialVehicleCell type={cell.type} />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Quick Add Row Button at Rear */}
            {showRowColControls && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2 h-8 text-xs w-full"
                onClick={() =>
                  commitLayoutChange((prev) => ({
                    ...prev,
                    floors: {
                      ...prev.floors,
                      [floorKey]: insertRowInFloor(prev.floors[floorKey], numRows),
                    },
                  }))
                }
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Agregar fila al final
              </Button>
            )}

            {/* Rear reference */}
            <div className="mt-3 text-[10px] tracking-widest uppercase text-muted-foreground/70">
              Parte Trasera
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-screen h-[100dvh] max-w-none sm:w-[96vw] sm:max-w-7xl sm:h-[92vh] sm:rounded-2xl rounded-none p-0 gap-0 flex flex-col overflow-hidden"
        data-testid="vehicle-layout-editor"
      >
        {/* Compact Top Bar */}
        <DialogHeader className="px-3 sm:px-5 py-2.5 sm:py-3 border-b bg-card shrink-0 space-y-0">
          <div className="flex items-center justify-between gap-2 pr-8">
            <div className="min-w-0">
              <DialogTitle className="text-base sm:text-lg font-semibold truncate">
                {layoutConfig ? `Editar Vehículo` : `Nuevo Vehículo`}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground truncate hidden sm:block">
                Pintá asientos y elementos, dividí secciones desde el selector superior y exportá el plano en PDF.
              </DialogDescription>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9"
                disabled={history.length === 0}
                onClick={handleUndo}
                title="Deshacer (Ctrl+Z)"
                aria-label="Deshacer"
              >
                <Undo2 className="w-4 h-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9"
                disabled={future.length === 0}
                onClick={handleRedo}
                title="Rehacer (Ctrl+Y)"
                aria-label="Rehacer"
              >
                <Redo2 className="w-4 h-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-2.5 sm:px-3 whitespace-nowrap"
                onClick={handleExportPdf}
                data-testid="editor-export-pdf"
              >
                <FileDown className="w-4 h-4 sm:mr-1.5" />
                <span className="hidden sm:inline">Exportar PDF</span>
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Top-Level Layer Switcher (Estructura | Selector de Secciones por encima | Vista Previa) */}
        <div className="px-2.5 sm:px-5 py-2 border-b bg-muted/30 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Modo de edición del vehículo"
            className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-lg bg-muted border border-border/70 w-full sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeLayer === "structure"}
              onClick={() => setActiveLayer("structure")}
              className={cn(
                "min-h-[38px] px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap",
                activeLayer === "structure"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Paintbrush className="w-3.5 h-3.5 shrink-0" />
              <span>Estructura</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeLayer === "sections"}
              onClick={() => setActiveLayer("sections")}
              data-testid="tab-sections-overlay"
              className={cn(
                "min-h-[38px] px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap",
                activeLayer === "sections"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Secciones</span>
              <span className="hidden sm:inline">Secciones (capa)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeLayer === "preview"}
              onClick={() => setActiveLayer("preview")}
              data-testid="tab-preview-mode"
              className={cn(
                "min-h-[38px] px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap",
                activeLayer === "preview"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Previa</span>
              <span className="hidden sm:inline">Vista Previa</span>
            </button>
          </div>

          {/* Live unboxed summary metrics */}
          <div className="hidden md:flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
            <span className="font-semibold text-foreground">{analysis.totalSeats} plazas</span>
            <span aria-hidden="true">·</span>
            <span>
              {analysis.floorCount} {analysis.floorCount === 1 ? "piso" : "pisos"}
            </span>
            {analysis.usedSections.map((secId) => (
              <span key={secId} className="inline-flex items-center gap-1">
                <span aria-hidden="true">·</span>
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: VEHICLE_SECTION_MAP[secId].hexBanner }}
                  aria-hidden="true"
                />
                <span>
                  {VEHICLE_SECTION_MAP[secId].shortLabel}: {analysis.sectionCounts[secId]}
                </span>
              </span>
            ))}
          </div>
        </div>

        {/* Mobile Compact Settings Toggle Bar (keeps >65% of phone screen open for the top-down canvas) */}
        <div className="lg:hidden px-3 py-1.5 border-b bg-card flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen((v) => !v)}
            className="flex items-center justify-between w-full min-h-[36px] text-left gap-2"
            aria-expanded={mobileDrawerOpen}
          >
            <span className="flex items-center gap-2 min-w-0">
              <SlidersHorizontal className="w-3.5 h-3.5 text-primary shrink-0" />
              <span className="text-xs font-semibold truncate">
                {name.trim() || "Sin nombre"}
              </span>
              <span className="text-[11px] text-muted-foreground whitespace-nowrap shrink-0">
                · Ajustes / Plantillas
              </span>
            </span>
            {mobileDrawerOpen ? (
              <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
            )}
          </button>
        </div>

        {/* Main Workspace Body */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Desktop Left Sidebar / Collapsible Mobile Settings Panel */}
          <aside
            className={cn(
              "lg:w-80 lg:border-r border-b lg:border-b-0 bg-card/50 overflow-y-auto shrink-0 p-3 sm:p-4 space-y-4",
              mobileDrawerOpen ? "block max-h-[42vh] lg:max-h-none" : "hidden lg:block"
            )}
          >
            {/* Vehicle Name + Templates trigger */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="vehicle-layout-name" className="text-xs font-semibold">
                  Nombre del Vehículo
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-primary"
                  onClick={() => setShowTemplatesPanel((v) => !v)}
                >
                  {showTemplatesPanel ? "Ocultar plantillas" : "Plantillas listas"}
                </Button>
              </div>
              <Input
                id="vehicle-layout-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej: Doble Piso 60 Semi-Cama"
                className="h-10"
              />
            </div>

            {/* Active trips warning banner */}
            {activeTripsUsingLayout.length > 0 && (
              <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="font-semibold">
                    En uso en {activeTripsUsingLayout.length} viaje(s)
                  </p>
                  <p className="text-[11px] opacity-85">
                    Evitá eliminar números de asiento ya vendidos ({activeTripsUsingLayout.slice(0, 2).map((t) => t.destination).join(", ")}
                    {activeTripsUsingLayout.length > 2 ? "…" : ""}).
                  </p>
                </div>
              </div>
            )}

            {/* Prebuilt Vehicle Templates Picker */}
            {showTemplatesPanel && (
              <div className="space-y-2 p-3 rounded-xl border bg-muted/40">
                <p className="text-xs font-semibold">Plantillas de Vehículos</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5">
                  {VEHICLE_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleApplyTemplate(tpl.id)}
                      className="text-left p-2 rounded-lg border border-border/70 bg-card hover:border-primary/60 hover:bg-primary/5 transition-colors"
                    >
                      <div className="text-xs font-semibold">{tpl.name}</div>
                      <div className="text-[11px] text-muted-foreground">{tpl.subtitle}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Brush Palette (shown when Estructura layer is active) */}
            {activeLayer === "structure" && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Pincel de Estructura</span>
                  <label className="hidden sm:flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer">
                    <Switch
                      checked={dragPaintEnabled}
                      onCheckedChange={setDragPaintEnabled}
                      aria-label="Pintar al arrastrar"
                    />
                    Arrastrar
                  </label>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-3 gap-1.5">
                  {TOOL_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const isSelected = activeTool === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTool(item.id)}
                        aria-pressed={isSelected}
                        className={cn(
                          "min-h-[44px] px-1.5 py-1.5 rounded-lg border text-[11px] font-medium flex flex-col items-center justify-center gap-1 transition-colors",
                          isSelected
                            ? "bg-primary text-primary-foreground border-primary shadow-xs"
                            : "bg-card border-border/80 text-foreground hover:bg-muted"
                        )}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate max-w-full leading-none">{item.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Renumbering Controls (visible on desktop or when in structure mode) */}
            {activeLayer === "structure" && (
              <div className="space-y-2 pt-2 border-t border-border/70">
                <span className="text-xs font-semibold block">Autonumeración correlativa</span>
                <div className="flex items-center gap-1.5">
                  <Select
                    value={renumberMode}
                    onValueChange={(v) => setRenumberMode(v as RenumberMode)}
                  >
                    <SelectTrigger className="h-9 text-xs flex-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="row-ltr">Filas (izq → der)</SelectItem>
                      <SelectItem value="zigzag">Zig-Zag por fila</SelectItem>
                      <SelectItem value="col-ttb">Por columnas</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    type="number"
                    min={1}
                    aria-label="Empezar numeración en"
                    value={renumberStart}
                    onChange={(e) => setRenumberStart(e.target.value)}
                    className="w-14 h-9 text-center text-xs font-mono tabular-nums"
                    title="Número inicial"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-9 text-xs shrink-0"
                    onClick={handleRenumber}
                  >
                    Numerar
                  </Button>
                </div>
              </div>
            )}

            {/* Section Summary in sidebar when in Sections Layer */}
            {activeLayer === "sections" && (
              <div className="space-y-2">
                <p className="text-xs font-semibold">Resumen de Secciones</p>
                <p className="text-[11px] text-muted-foreground">
                  Esta capa trabaja por encima del plano: tocá asientos o el botón{" "}
                  <strong>Fila</strong> para dividir sectores sin alterar los números ni pasillos.
                </p>
                <div className="space-y-1.5 pt-1">
                  {VEHICLE_SECTIONS.map((sec) => {
                    const count = analysis.sectionCounts[sec.id];
                    return (
                      <div
                        key={sec.id}
                        className="flex items-center justify-between text-xs py-1 border-b border-border/50 last:border-b-0"
                      >
                        <span className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: sec.hexBanner }}
                            aria-hidden="true"
                          />
                          <span>{sec.label}</span>
                        </span>
                        <span className="font-mono tabular-nums font-semibold">{count}</span>
                      </div>
                    );
                  })}
                  <div className="flex items-center justify-between text-xs py-1 text-muted-foreground">
                    <span>Sin asignar (General)</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {analysis.sectionCounts.unassigned}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Floor management */}
            <div className="pt-2 border-t border-border/70 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold">
                Pisos ({floorKeys.length})
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={handleAddFloor}
              >
                <PlusCircle className="w-3.5 h-3.5 mr-1" />
                Añadir piso
              </Button>
            </div>
          </aside>

          {/* Main Interactive Canvas Area */}
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-muted/15">
            {/* Mobile Quick Brush Strip (when Estructura is active on phone/tablet) */}
            {activeLayer === "structure" && (
              <div className="lg:hidden px-3 py-2 border-b bg-card shrink-0">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {TOOL_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const isSelected = activeTool === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTool(item.id)}
                        aria-pressed={isSelected}
                        className={cn(
                          "min-h-[40px] px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors",
                          isSelected
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-card border-border text-foreground"
                        )}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{item.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* DEDICATED OVERLAY SECTION SELECTOR BAR (works ON TOP of the floor plan!) */}
            {activeLayer === "sections" && (
              <div
                data-testid="section-overlay-selector"
                className="px-3 sm:px-5 py-2.5 border-b bg-card shadow-xs shrink-0 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-primary" />
                    Selector de Secciones por encima
                  </span>
                  <span className="text-[11px] text-muted-foreground hidden sm:inline">
                    Tocá asientos o usá el botón <strong>Fila</strong> a la izquierda
                  </span>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {VEHICLE_SECTIONS.map((sec) => {
                    const isSelected = activeSection === sec.id;
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => setActiveSection(sec.id)}
                        aria-pressed={isSelected}
                        data-testid={`section-btn-${sec.id}`}
                        style={getSectionChipStyles(sec.id, isSelected)}
                        className={cn(
                          "min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors",
                          !isSelected && "bg-card text-foreground hover:bg-muted"
                        )}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: isSelected ? "#FFFFFF" : sec.hexBanner,
                          }}
                          aria-hidden="true"
                        />
                        {sec.label}
                        <span className="font-mono tabular-nums text-[11px] opacity-85">
                          ({analysis.sectionCounts[sec.id]})
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setActiveSection(null)}
                    aria-pressed={activeSection === null}
                    data-testid="section-btn-clear"
                    className={cn(
                      "min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors",
                      activeSection === null
                        ? "bg-foreground text-background border-foreground"
                        : "bg-card border-border text-muted-foreground hover:bg-muted"
                    )}
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    Quitar sección
                  </button>
                </div>
              </div>
            )}

            {/* Live Validation Alerts */}
            {(analysis.duplicateSeatNumbers.length > 0 ||
              analysis.unnumberedSeatsCount > 0 ||
              analysis.missingNumbers.length > 0) &&
              activeLayer !== "preview" && (
                <div className="px-3 sm:px-5 py-2 border-b bg-amber-500/10 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex flex-wrap items-center gap-3 text-amber-950 dark:text-amber-200">
                    {analysis.duplicateSeatNumbers.length > 0 && (
                      <span className="font-semibold text-destructive">
                        Duplicados: {analysis.duplicateSeatNumbers.join(", ")}
                      </span>
                    )}
                    {analysis.unnumberedSeatsCount > 0 && (
                      <span className="font-semibold">
                        Sin número: {analysis.unnumberedSeatsCount}
                      </span>
                    )}
                    {analysis.missingNumbers.length > 0 && (
                      <span>
                        Huecos en secuencia:{" "}
                        {analysis.missingNumbers.slice(0, 6).join(", ")}
                        {analysis.missingNumbers.length > 6 ? "…" : ""}
                      </span>
                    )}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs bg-card"
                    onClick={handleRenumber}
                  >
                    Corregir numeración
                  </Button>
                </div>
              )}

            {/* Scrollable Canvas Content */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-5">
              {activeLayer === "preview" ? (
                <div className="max-w-3xl mx-auto space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold">
                        Vista previa real del selector de asientos
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Así verán este vehículo los operadores y pasajeros al asignar lugares.
                      </p>
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={handleExportPdf}>
                      <FileDown className="w-4 h-4 mr-1.5" />
                      Exportar PDF
                    </Button>
                  </div>
                  <SeatSelector
                    category="vehicles"
                    layoutType="preview"
                    previewLayout={layout}
                    occupiedSeats={[]}
                    occupiedCabins={[]}
                    selectedSeats={[]}
                    selectedCabins={[]}
                    onAssignment={() => {}}
                    maxAssignments={0}
                  />
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Floor Tabs */}
                  {floorKeys.length > 1 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      {floorKeys.map((fKey) => {
                        const f = layout.floors[fKey];
                        const isSelected = fKey === safeActiveFloorKey;
                        return (
                          <button
                            key={fKey}
                            type="button"
                            onClick={() => setActiveFloorKey(fKey)}
                            className={cn(
                              "min-h-[40px] px-3.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors",
                              isSelected
                                ? "bg-primary text-primary-foreground border-primary"
                                : "bg-card border-border text-foreground hover:bg-muted"
                            )}
                          >
                            {f.name}{" "}
                            <span className="font-mono tabular-nums opacity-85">
                              ({analysis.perFloorSeats[fKey] || 0})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {renderFloorCanvas(safeActiveFloorKey)}

                  {/* Quick legend under chassis */}
                  <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground pt-2">
                    <span>
                      <strong>V</strong> = Ventanilla
                    </span>
                    <span>
                      <strong>P</strong> = Pasillo
                    </span>
                    <span className="hidden sm:inline">
                      Doble clic en un asiento para editar su número
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sticky Compact Footer CTA Bar */}
        <div className="px-3 sm:px-5 py-2.5 border-t bg-card flex items-center justify-between gap-2 shrink-0">
          <div className="text-xs text-muted-foreground tabular-nums">
            <span className="font-semibold text-foreground">{analysis.totalSeats} plazas</span>
            <span className="hidden sm:inline">
              {" "}
              · {analysis.floorCount} {analysis.floorCount === 1 ? "piso" : "pisos"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-10 px-4"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              className="h-10 px-5 font-semibold"
              onClick={handleSaveClick}
              data-testid="save-vehicle-layout-btn"
            >
              Guardar Vehículo
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

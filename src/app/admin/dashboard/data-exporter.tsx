"use client";

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Download,
  Copy,
  Check,
  GripVertical,
  Settings2,
  Bus,
  FileSpreadsheet,
  FileText,
  ClipboardList,
  Search,
  RefreshCw,
  MessageSquare,
  ChevronUp,
  ChevronDown,
  X,
  RotateCcw,
  Lock,
  Loader2,
  SlidersHorizontal,
  Columns3,
  MapPin,
  FileDown,
  Table as TableIcon,
  LayoutList,
  Maximize2,
  Minimize2,
  ArrowRight,
  ChevronLeft,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/components/auth/auth-provider";
import {
  getAllFromCollection_client,
  getCachedCollectionSync,
  getPassengersByIds,
  getReservationsByTripId,
} from "@/lib/firestore-services";
import { useDevFeatureFlags } from "@/lib/dev-feature-flags";
import {
  exportCoordinatorManifestPdf,
  exportDriverManifestPdf,
  exportProManifestExcel,
} from "@/lib/pro-manifest-export";
import {
  EXPORT_COLUMNS,
  EXPORT_COLUMN_CATEGORY_LABELS,
  EXPORT_COLUMN_MAP,
  EXPORT_PRESETS,
  buildTripExportDataset,
  filterToursByScope,
  formatCurrencyAr,
  formatRowsAsTsv,
  formatTripForWhatsApp,
  getRowCellValue,
  type ExportColumnCategory,
  type ExportColumnKey,
  type ExportGroupBy,
  type ExportPaymentFilter,
  type ExportPdfOrientation,
  type ExportPreset,
  type ExportReservationStatusFilter,
  type ExportSortMode,
  type ExportTimeScope,
  type TripExportDataset,
} from "@/lib/data-exporter-utils";
import {
  exportDatasetsToCsv,
  exportDatasetsToExcel,
  exportDatasetsToPdf,
} from "@/lib/data-exporter-files";
import { formatDateAr, toSafeDate } from "@/lib/ticket-checkin-utils";
import type {
  BoardingPoint,
  Passenger,
  Pension,
  Reservation,
  RoomType,
  Seller,
  Tour,
  TourCategory,
} from "@/lib/types";
import { cn } from "@/lib/utils";

interface DataExporterProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

const PREFS_STORAGE_KEY = "ytl_data_exporter_prefs_v1";

interface SavedExporterPrefs {
  presetId?: string;
  columns?: ExportColumnKey[];
  sortMode?: ExportSortMode;
  groupBy?: ExportGroupBy;
  pdfOrientation?: ExportPdfOrientation;
  includeSummarySheet?: boolean;
}

function SortableBoardingItem({ id, name, count }: { id: string; name: string; count: number }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      className="flex items-center justify-between gap-2 px-2.5 py-2 bg-background rounded-md border border-border"
    >
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          {...listeners}
          className="cursor-grab active:cursor-grabbing p-1 text-muted-foreground hover:text-foreground touch-none"
          aria-label={`Mover ${name}`}
        >
          <GripVertical className="h-4 w-4" />
        </button>
        <span className="text-sm font-medium truncate">{name}</span>
      </div>
      <span className="text-xs text-muted-foreground tabular-nums shrink-0">{count} pax</span>
    </div>
  );
}

export function DataExporter({ isOpen, onOpenChange }: DataExporterProps) {
  const { toast } = useToast();
  const { userRole, securityPolicies } = useAuth();
  const { flags: devFlags } = useDevFeatureFlags();

  // Remote data (loaded lazily & targeted to minimize Firestore reads)
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);
  const [isLoadingSelectedTrips, setIsLoadingSelectedTrips] = useState(false);
  const [tours, setTours] = useState<Tour[]>([]);
  const [reservationsByTrip, setReservationsByTrip] = useState<Record<string, Reservation[]>>({});
  const [passengersById, setPassengersById] = useState<Record<string, Passenger>>({});
  const [boardingPoints, setBoardingPoints] = useState<BoardingPoint[]>([]);
  const [pensions, setPensions] = useState<Pension[]>([]);
  const [roomTypes, setRoomTypes] = useState<RoomType[]>([]);
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [cachedPaxCountByTour, setCachedPaxCountByTour] = useState<Record<string, number>>({});

  // Track what has already been fetched to prevent duplicate reads
  const loadedTripIdsRef = useRef<Set<string>>(new Set());
  const auxCatalogLoadedRef = useRef<boolean>(false);

  // Mobile view switcher ('config' | 'preview') + preview display mode ('table' | 'cards') + fullscreen table tripId
  const [mobilePane, setMobilePane] = useState<"config" | "preview">("config");
  const [previewMode, setPreviewMode] = useState<"table" | "cards">("table");
  const [expandedTripId, setExpandedTripId] = useState<string | null>(null);

  // Configuration Rail Tabs
  const [railTab, setRailTab] = useState<"trips" | "filters" | "columns">("trips");

  // Trip selection & scope
  const [timeScope, setTimeScope] = useState<ExportTimeScope>("active");
  const [categoryFilter, setCategoryFilter] = useState<"all" | TourCategory>("all");
  const [tripSearch, setTripSearch] = useState("");
  const [selectedTripIds, setSelectedTripIds] = useState<string[]>([]);

  // Preset & columns
  const [activePresetId, setActivePresetId] = useState<string>("coordinador");
  const [selectedColumns, setSelectedColumns] = useState<ExportColumnKey[]>(
    EXPORT_PRESETS[1].columns
  );

  // Passenger-level filters
  const [passengerSearch, setPassengerSearch] = useState("");
  const [showInsuredOnly, setShowInsuredOnly] = useState(false);
  const [showRetiredOnly, setShowRetiredOnly] = useState(false);
  const [showMedicalOnly, setShowMedicalOnly] = useState(false);
  const [paymentFilter, setPaymentFilter] = useState<ExportPaymentFilter>("all");
  const [reservationStatusFilter, setReservationStatusFilter] =
    useState<ExportReservationStatusFilter>("all");
  const [boardingPointFilter, setBoardingPointFilter] = useState<string>("all");
  const [unitFilter, setUnitFilter] = useState<string>("all");

  // Sorting, grouping & document formatting
  const [sortMode, setSortMode] = useState<ExportSortMode>("boarding_asc");
  const [groupBy, setGroupBy] = useState<ExportGroupBy>("boardingPoint");
  const [pdfOrientation, setPdfOrientation] = useState<ExportPdfOrientation>("auto");
  const [includeSummarySheet, setIncludeSummarySheet] = useState<boolean>(true);
  const [customBoardingOrder, setCustomBoardingOrder] = useState<BoardingPoint[]>([]);
  const [isSortModalOpen, setIsSortModalOpen] = useState(false);

  // Action feedback states
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedActionKey, setCopiedActionKey] = useState<string | null>(null);

  const isExportRestricted =
    userRole === "employee" && securityPolicies?.employees?.allowEmployeeExports === false;
  const shouldMaskContacts =
    userRole === "employee" && securityPolicies?.employees?.maskClientContactInfo === true;

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Restore saved preferences once
  useEffect(() => {
    try {
      const raw = localStorage.getItem(PREFS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as SavedExporterPrefs;
      if (parsed.presetId) setActivePresetId(parsed.presetId);
      if (Array.isArray(parsed.columns) && parsed.columns.length > 0) {
        const validCols = parsed.columns.filter((c) => Boolean(EXPORT_COLUMN_MAP[c]));
        if (validCols.length > 0) setSelectedColumns(validCols);
      }
      if (parsed.sortMode) setSortMode(parsed.sortMode);
      if (parsed.groupBy) setGroupBy(parsed.groupBy);
      if (parsed.pdfOrientation) setPdfOrientation(parsed.pdfOrientation);
      if (typeof parsed.includeSummarySheet === "boolean") {
        setIncludeSummarySheet(parsed.includeSummarySheet);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Persist preferences
  useEffect(() => {
    try {
      const prefs: SavedExporterPrefs = {
        presetId: activePresetId,
        columns: selectedColumns,
        sortMode,
        groupBy,
        pdfOrientation,
        includeSummarySheet,
      };
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [activePresetId, selectedColumns, sortMode, groupBy, pdfOrientation, includeSummarySheet]);

  // Step 1 (ZERO wasted reads on open): Only fetch lightweight `tours` & `boarding_points` (both cached!)
  const fetchBaseCatalog = useCallback(
    async (forceRefresh = false) => {
      setIsLoadingCatalog(true);
      try {
        const [toursData, boardingPointsData] = await Promise.all([
          getAllFromCollection_client<Tour>("tours", { forceRefresh }),
          getAllFromCollection_client<BoardingPoint>("boarding_points", { forceRefresh }),
        ]);

        setTours(
          toursData.map((t) => ({
            ...t,
            date: toSafeDate(t.date) || new Date(t.date),
          }))
        );
        setBoardingPoints(boardingPointsData);

        // Read warm local/RAM reservations cache synchronously (0 Firestore reads!) to show pax badges if already cached
        const warmReservations = getCachedCollectionSync<Reservation>("reservations");
        if (warmReservations && warmReservations.length > 0) {
          const counts: Record<string, number> = {};
          for (const r of warmReservations) {
            const count =
              Array.isArray(r.passengerIds) && r.passengerIds.length > 0
                ? r.passengerIds.length
                : r.paxCount || 0;
            counts[r.tripId] = (counts[r.tripId] || 0) + count;
          }
          setCachedPaxCountByTour(counts);
        }
      } catch {
        toast({
          title: "Error al cargar viajes",
          description: "No se pudieron obtener los viajes disponibles. Intenta actualizar.",
          variant: "destructive",
        });
      } finally {
        setIsLoadingCatalog(false);
      }
    },
    [toast]
  );

  // Step 2 (TARGETED reads per selected trip): Only fetch reservations & passengers for selectedTripIds!
  const loadTripsData = useCallback(
    async (tripIds: string[], forceRefresh = false) => {
      if (tripIds.length === 0) return;

      const idsToLoad = forceRefresh
        ? tripIds
        : tripIds.filter((id) => !loadedTripIdsRef.current.has(id));

      const needAuxCatalog = forceRefresh || !auxCatalogLoadedRef.current;
      if (idsToLoad.length === 0 && !needAuxCatalog) return;

      setIsLoadingSelectedTrips(true);
      try {
        const [tripResLists, auxResults] = await Promise.all([
          Promise.all(
            idsToLoad.map(async (tripId) => ({
              tripId,
              rows: await getReservationsByTripId(tripId, { forceRefresh }),
            }))
          ),
          needAuxCatalog
            ? Promise.all([
                getAllFromCollection_client<Pension>("pensions", { forceRefresh }),
                getAllFromCollection_client<RoomType>("room_types", { forceRefresh }),
                getAllFromCollection_client<Seller>("sellers", { forceRefresh }),
              ])
            : Promise.resolve(null),
        ]);

        if (auxResults) {
          setPensions(auxResults[0]);
          setRoomTypes(auxResults[1]);
          setSellers(auxResults[2]);
          auxCatalogLoadedRef.current = true;
        }

        // Collect ONLY passengerIds referenced by these selected trips
        const neededPassengerIds = new Set<string>();
        const newCounts: Record<string, number> = {};

        for (const { tripId, rows } of tripResLists) {
          loadedTripIdsRef.current.add(tripId);
          let paxSum = 0;
          for (const r of rows) {
            const pIds = Array.isArray(r.passengerIds) ? r.passengerIds : [];
            paxSum += pIds.length > 0 ? pIds.length : r.paxCount || 0;
            for (const pid of pIds) {
              if (pid) neededPassengerIds.add(pid);
            }
          }
          newCounts[tripId] = paxSum;
        }

        const fetchedPassengers =
          neededPassengerIds.size > 0
            ? await getPassengersByIds(Array.from(neededPassengerIds), { forceRefresh })
            : [];

        if (tripResLists.length > 0) {
          setReservationsByTrip((prev) => {
            const next = { ...prev };
            for (const { tripId, rows } of tripResLists) {
              next[tripId] = rows;
            }
            return next;
          });
          setCachedPaxCountByTour((prev) => ({ ...prev, ...newCounts }));
        }

        if (fetchedPassengers.length > 0) {
          setPassengersById((prev) => {
            const next = { ...prev };
            for (const p of fetchedPassengers) {
              next[p.id] = p;
            }
            return next;
          });
        }
      } catch {
        toast({
          title: "Error al cargar pasajeros",
          description: "No se pudieron cargar las reservas de los viajes seleccionados.",
          variant: "destructive",
        });
      } finally {
        setIsLoadingSelectedTrips(false);
      }
    },
    [toast]
  );

  // Load lightweight base catalog when dialog opens
  useEffect(() => {
    if (isOpen) {
      fetchBaseCatalog(false);
    } else {
      setExpandedTripId(null);
    }
  }, [isOpen, fetchBaseCatalog]);

  // Lazily fetch ONLY newly selected trips' reservations & passengers
  useEffect(() => {
    if (isOpen && selectedTripIds.length > 0) {
      loadTripsData(selectedTripIds, false);
    }
  }, [isOpen, selectedTripIds, loadTripsData]);

  // Explicit Refresh button: refreshes base catalog + ONLY selected trips (never full reservations/passengers scans!)
  const handleForceRefresh = async () => {
    loadedTripIdsRef.current.clear();
    auxCatalogLoadedRef.current = false;
    await fetchBaseCatalog(true);
    if (selectedTripIds.length > 0) {
      await loadTripsData(selectedTripIds, true);
    }
    toast({
      title: "Datos actualizados",
      description:
        selectedTripIds.length > 0
          ? `Se actualizaron los viajes seleccionados desde Firestore.`
          : `Catálogo de viajes actualizado.`,
    });
  };

  // Flat arrays scoped strictly to loaded selected trips
  const loadedReservations = useMemo(
    () => selectedTripIds.flatMap((id) => reservationsByTrip[id] || []),
    [selectedTripIds, reservationsByTrip]
  );

  const loadedPassengers = useMemo(() => Object.values(passengersById), [passengersById]);

  const scopeCounts = useMemo(() => {
    const active = filterToursByScope({ tours, timeScope: "active" }).length;
    const past = filterToursByScope({ tours, timeScope: "past" }).length;
    return { active, past, all: tours.length };
  }, [tours]);

  const visibleTours = useMemo(
    () =>
      filterToursByScope({
        tours,
        timeScope,
        category: categoryFilter,
        searchQuery: tripSearch,
      }),
    [tours, timeScope, categoryFilter, tripSearch]
  );

  // Unfiltered boarding points & units across selected trips
  const { availableBoardingPoints, availableUnits, boardingCountsInSelected } = useMemo(() => {
    const bpCounts = new Map<string, number>();
    const unitSet = new Set<string>();

    for (const r of loadedReservations) {
      const seats = r.assignedSeats || [];
      const cabins = r.assignedCabins || [];
      seats.forEach((s) => unitSet.add(`U${s.unit || 1}`));
      cabins.forEach((c) => unitSet.add(`U${c.unit || 1}`));

      const ids = Array.isArray(r.passengerIds) ? r.passengerIds : [];
      ids.forEach((pid) => {
        const pax = passengersById[pid];
        const bpId = pax?.boardingPointId || r.boardingPointId;
        if (bpId) bpCounts.set(bpId, (bpCounts.get(bpId) || 0) + 1);
      });
    }

    const bps = boardingPoints.filter((bp) => bpCounts.has(bp.id));
    const units = Array.from(unitSet).sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
    return { availableBoardingPoints: bps, availableUnits: units, boardingCountsInSelected: bpCounts };
  }, [loadedReservations, passengersById, boardingPoints]);

  // Build datasets for every selected trip
  const exportDatasets: TripExportDataset[] = useMemo(() => {
    const selectedSet = new Set(selectedTripIds);
    const chosenTours = tours
      .filter((t) => selectedSet.has(t.id))
      .sort((a, b) => (toSafeDate(a.date)?.getTime() ?? 0) - (toSafeDate(b.date)?.getTime() ?? 0));

    return chosenTours.map((tour) =>
      buildTripExportDataset({
        tour,
        reservations: reservationsByTrip[tour.id] || [],
        passengers: loadedPassengers,
        boardingPoints,
        pensions,
        roomTypes,
        sellers,
        options: {
          searchQuery: passengerSearch,
          showInsuredOnly,
          showRetiredOnly,
          showMedicalOnly,
          paymentFilter,
          reservationStatusFilter,
          boardingPointFilter,
          unitFilter,
          sortMode,
          customBoardingOrderIds: customBoardingOrder.map((bp) => bp.id),
          groupBy,
          maskContacts: shouldMaskContacts,
        },
      })
    );
  }, [
    selectedTripIds,
    tours,
    reservationsByTrip,
    loadedPassengers,
    boardingPoints,
    pensions,
    roomTypes,
    sellers,
    passengerSearch,
    showInsuredOnly,
    showRetiredOnly,
    showMedicalOnly,
    paymentFilter,
    reservationStatusFilter,
    boardingPointFilter,
    unitFilter,
    sortMode,
    customBoardingOrder,
    groupBy,
    shouldMaskContacts,
  ]);

  // Global Executive KPIs across all selected trips
  const globalStats = useMemo(() => {
    return exportDatasets.reduce(
      (acc, ds) => ({
        trips: acc.trips + 1,
        passengers: acc.passengers + ds.summary.totalPassengers,
        reservations: acc.reservations + ds.summary.totalReservations,
        insured: acc.insured + ds.summary.insuredCount,
        retired: acc.retired + ds.summary.retiredCount,
        medical: acc.medical + ds.summary.medicalAlertsCount,
        expected: acc.expected + ds.summary.totalExpected,
        paid: acc.paid + ds.summary.totalPaid,
        pending: acc.pending + ds.summary.totalPending,
        currency: ds.summary.currency,
      }),
      {
        trips: 0,
        passengers: 0,
        reservations: 0,
        insured: 0,
        retired: 0,
        medical: 0,
        expected: 0,
        paid: 0,
        pending: 0,
        currency: "ARS" as "ARS" | "USD",
      }
    );
  }, [exportDatasets]);

  const hasFinancialColumns = useMemo(
    () => selectedColumns.some((c) => EXPORT_COLUMN_MAP[c]?.isFinancial),
    [selectedColumns]
  );

  const activeFilterChips = useMemo(() => {
    const items: string[] = [];
    if (passengerSearch.trim()) items.push(`Búsqueda: "${passengerSearch.trim()}"`);
    if (showInsuredOnly) items.push("Solo con seguro");
    if (showRetiredOnly) items.push("Solo jubilados");
    if (showMedicalOnly) items.push("Solo notas médicas");
    if (paymentFilter === "paid") items.push("Pagado completo");
    if (paymentFilter === "pending") items.push("Con saldo pendiente");
    if (reservationStatusFilter !== "all") items.push(`Reserva: ${reservationStatusFilter}`);
    if (boardingPointFilter !== "all") {
      const bpName =
        boardingPoints.find((b) => b.id === boardingPointFilter)?.name || boardingPointFilter;
      items.push(`Embarque: ${bpName}`);
    }
    if (unitFilter !== "all") items.push(`Unidad: ${unitFilter}`);
    return items;
  }, [
    passengerSearch,
    showInsuredOnly,
    showRetiredOnly,
    showMedicalOnly,
    paymentFilter,
    reservationStatusFilter,
    boardingPointFilter,
    unitFilter,
    boardingPoints,
  ]);

  const filterSummaryText = activeFilterChips.join(" · ");
  const activePreset = EXPORT_PRESETS.find((p) => p.id === activePresetId);

  const applyPreset = (preset: ExportPreset) => {
    setActivePresetId(preset.id);
    setSelectedColumns([...preset.columns]);
    setSortMode(preset.sortMode);
    setGroupBy(preset.groupBy);
    setShowInsuredOnly(Boolean(preset.showInsuredOnly));
    setShowRetiredOnly(Boolean(preset.showRetiredOnly));
    setShowMedicalOnly(Boolean(preset.showMedicalOnly));
    setPaymentFilter(preset.paymentFilter || "all");
    toast({
      title: `Plantilla "${preset.name}" aplicada`,
      description: `${preset.columns.length} columnas configuradas.`,
    });
  };

  const resetAllFilters = () => {
    setPassengerSearch("");
    setShowInsuredOnly(false);
    setShowRetiredOnly(false);
    setShowMedicalOnly(false);
    setPaymentFilter("all");
    setReservationStatusFilter("all");
    setBoardingPointFilter("all");
    setUnitFilter("all");
  };

  const toggleColumn = (col: ExportColumnKey, checked: boolean) => {
    setActivePresetId("custom");
    setSelectedColumns((prev) => {
      if (checked) return prev.includes(col) ? prev : [...prev, col];
      if (prev.length <= 1) return prev;
      return prev.filter((c) => c !== col);
    });
  };

  const moveColumn = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= selectedColumns.length) return;
    setActivePresetId("custom");
    setSelectedColumns((prev) => arrayMove(prev, index, target));
  };

  const handleOpenSortModal = () => {
    setCustomBoardingOrder((prev) => {
      const prevIds = new Set(prev.map((b) => b.id));
      const kept = prev.filter((b) => availableBoardingPoints.some((ab) => ab.id === b.id));
      const added = availableBoardingPoints.filter((ab) => !prevIds.has(ab.id));
      return [...kept, ...added];
    });
    setIsSortModalOpen(true);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      setCustomBoardingOrder((items) => {
        const oldIdx = items.findIndex((i) => i.id === active.id);
        const newIdx = items.findIndex((i) => i.id === over.id);
        return arrayMove(items, oldIdx, newIdx);
      });
    }
  };

  const markCopied = (key: string) => {
    setCopiedActionKey(key);
    setTimeout(() => {
      setCopiedActionKey((curr) => (curr === key ? null : curr));
    }, 2000);
  };

  const handleCopyTsv = async (ds: TripExportDataset) => {
    try {
      const tsv = formatRowsAsTsv(ds.rows, selectedColumns);
      await navigator.clipboard.writeText(tsv);
      markCopied(`tsv-${ds.trip.id}`);
      toast({
        title: "Tabla copiada",
        description: `${ds.rows.length} filas de ${ds.trip.destination} listas para pegar en Excel o Sheets.`,
      });
    } catch {
      toast({ title: "No se pudo copiar al portapapeles", variant: "destructive" });
    }
  };

  const handleCopyWhatsApp = async (ds: TripExportDataset) => {
    try {
      const text = formatTripForWhatsApp(ds, selectedColumns);
      await navigator.clipboard.writeText(text);
      markCopied(`wa-${ds.trip.id}`);
      toast({
        title: "Lista para WhatsApp copiada",
        description: `Resumen formateado de ${ds.trip.destination} copiado al portapapeles.`,
      });
    } catch {
      toast({ title: "No se pudo copiar el texto", variant: "destructive" });
    }
  };

  const runExport = async (actionKey: string, task: () => Promise<void> | void, successMsg: string) => {
    if (selectedColumns.length === 0) {
      toast({ title: "Selecciona al menos una columna", variant: "destructive" });
      return;
    }
    setBusyAction(actionKey);
    try {
      await task();
      toast({ title: "Exportación completada", description: successMsg });
    } catch (err) {
      console.error("Export error:", err);
      toast({
        title: "Error al exportar",
        description: "Ocurrió un problema generando el archivo. Intenta nuevamente.",
        variant: "destructive",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const exportDocOptions = {
    columns: selectedColumns,
    groupBy,
    pdfOrientation,
    includeSummarySheet,
    filterSummaryText: filterSummaryText || undefined,
    presetName: activePreset?.name,
  };

  const categories: ExportColumnCategory[] = ["identidad", "logistica", "alojamiento", "pagos"];
  const expandedDataset = expandedTripId
    ? exportDatasets.find((d) => d.trip.id === expandedTripId) || null
    : null;

  // Reusable Full-Table Renderer (native touch scrolling + sticky header & left columns)
  const renderTripTable = (ds: TripExportDataset, isFullHeight = false) => {
    const showMedicalHighlight = selectedColumns.includes("medicalNotes");
    const firstColKey = selectedColumns[0];

    return (
      <div className="flex flex-col min-h-0 flex-1">
        {selectedColumns.length > 4 && (
          <div className="lg:hidden px-3 py-1.5 bg-muted/40 border-b border-border text-[11px] text-muted-foreground flex items-center justify-between gap-2">
            <span>Desliza horizontalmente para ver las {selectedColumns.length} columnas</span>
            <ArrowRight className="h-3 w-3 shrink-0" />
          </div>
        )}
        <div
          className={cn(
            "w-full overflow-x-auto overflow-y-auto overscroll-contain touch-pan-x touch-pan-y",
            isFullHeight ? "flex-1" : "max-h-[54dvh] lg:max-h-80"
          )}
          style={{ WebkitOverflowScrolling: "touch" }}
        >
          <table className="w-max min-w-full border-collapse text-xs">
            <thead className="sticky top-0 z-20 bg-muted/95 backdrop-blur-sm">
              <tr className="border-b border-border">
                <th className="sticky left-0 z-30 bg-muted/95 w-9 text-center h-9 px-2 font-semibold text-foreground/80 border-r border-border/60">
                  #
                </th>
                {selectedColumns.map((colKey, colIdx) => {
                  const def = EXPORT_COLUMN_MAP[colKey];
                  const isStickyFirst = colIdx === 0;
                  return (
                    <th
                      key={colKey}
                      className={cn(
                        "h-9 px-2.5 font-semibold whitespace-nowrap text-foreground/80 text-left",
                        def?.align === "right" && "text-right",
                        def?.align === "center" && "text-center",
                        isStickyFirst &&
                          "sticky left-9 z-30 bg-muted/95 border-r border-border/60 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]"
                      )}
                    >
                      {def?.shortLabel || colKey}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {(() => {
                let seq = 0;
                return ds.groups.flatMap((group) => {
                  const items = [];
                  if (groupBy !== "none") {
                    items.push(
                      <tr
                        key={`grp-${ds.trip.id}-${group.groupKey}`}
                        className="bg-muted/60"
                      >
                        <td
                          colSpan={selectedColumns.length + 1}
                          className="py-1.5 px-3 font-semibold text-xs text-foreground tabular-nums sticky left-0"
                        >
                          {group.groupLabel} — {group.passengerCount} pax
                          {group.insuredCount > 0 && ` · ${group.insuredCount} seg.`}
                          {group.retiredCount > 0 && ` · ${group.retiredCount} jub.`}
                        </td>
                      </tr>
                    );
                  }
                  for (const row of group.rows) {
                    seq += 1;
                    const hasMed = showMedicalHighlight && row.medicalNotes !== "—";
                    const rowBg = hasMed
                      ? "bg-amber-50 dark:bg-amber-950/40"
                      : "bg-background hover:bg-muted/30";
                    items.push(
                      <tr key={row.rowKey} className={cn("h-9 transition-colors", rowBg)}>
                        <td
                          className={cn(
                            "sticky left-0 z-10 text-center px-2 py-1.5 text-muted-foreground tabular-nums border-r border-border/50",
                            hasMed ? "bg-amber-50 dark:bg-amber-950/90" : "bg-background"
                          )}
                        >
                          {seq}
                        </td>
                        {selectedColumns.map((colKey, colIdx) => {
                          const def = EXPORT_COLUMN_MAP[colKey];
                          const val = getRowCellValue(row, colKey);
                          const isStickyFirst = colIdx === 0 && colKey === firstColKey;
                          return (
                            <td
                              key={colKey}
                              className={cn(
                                "px-2.5 py-1.5 whitespace-nowrap tabular-nums",
                                def?.align === "right" && "text-right",
                                def?.align === "center" && "text-center",
                                colKey === "fullName" && "font-medium",
                                colKey === "balance" &&
                                  row.balanceNum > 0 &&
                                  "text-rose-600 dark:text-rose-400 font-medium",
                                colKey === "paymentStatus" &&
                                  val === "Pagado" &&
                                  "text-emerald-600 dark:text-emerald-400 font-medium",
                                colKey === "paymentStatus" &&
                                  val !== "Pagado" &&
                                  "text-amber-600 dark:text-amber-400 font-medium",
                                isStickyFirst &&
                                  cn(
                                    "sticky left-9 z-10 border-r border-border/50 max-w-[170px] truncate shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]",
                                    hasMed ? "bg-amber-50 dark:bg-amber-950/90" : "bg-background"
                                  )
                              )}
                              title={val}
                            >
                              {val}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  }
                  return items;
                });
              })()}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  // Mobile-friendly vertical cards view (zero horizontal scroll!)
  const renderTripCards = (ds: TripExportDataset) => {
    const showMedicalHighlight = selectedColumns.includes("medicalNotes");
    let seq = 0;

    return (
      <div className="divide-y divide-border">
        {ds.groups.map((group) => (
          <div key={`card-grp-${ds.trip.id}-${group.groupKey}`}>
            {groupBy !== "none" && (
              <div className="px-3.5 py-2 bg-muted/60 text-xs font-semibold tabular-nums border-b border-border">
                {group.groupLabel} · {group.passengerCount} pax
              </div>
            )}
            <div className="divide-y divide-border">
              {group.rows.map((row) => {
                seq += 1;
                const hasMed = showMedicalHighlight && row.medicalNotes !== "—";
                return (
                  <div
                    key={row.rowKey}
                    className={cn(
                      "px-3.5 py-3 space-y-2",
                      hasMed && "bg-amber-50/70 dark:bg-amber-950/30"
                    )}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="text-sm font-semibold truncate">
                        <span className="text-muted-foreground font-normal tabular-nums mr-1.5">
                          #{seq}
                        </span>
                        {row.fullName}
                      </div>
                      {row.assignedSeat !== "A asignar" && (
                        <span className="text-xs font-medium tabular-nums shrink-0 text-muted-foreground">
                          But. {row.assignedSeat}
                          {row.transportUnit !== "—" ? ` (${row.transportUnit})` : ""}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                      {selectedColumns
                        .filter((c) => c !== "fullName")
                        .map((colKey) => {
                          const def = EXPORT_COLUMN_MAP[colKey];
                          const val = getRowCellValue(row, colKey);
                          return (
                            <div key={colKey} className="min-w-0">
                              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                                {def?.shortLabel || colKey}
                              </div>
                              <div
                                className={cn(
                                  "truncate tabular-nums font-medium",
                                  colKey === "balance" &&
                                    row.balanceNum > 0 &&
                                    "text-rose-600 dark:text-rose-400",
                                  colKey === "paymentStatus" &&
                                    val === "Pagado" &&
                                    "text-emerald-600 dark:text-emerald-400"
                                )}
                                title={val}
                              >
                                {val}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <>
      {/* Custom Boarding Point Order Modal */}
      <Dialog open={isSortModalOpen} onOpenChange={setIsSortModalOpen}>
        <DialogContent className="max-w-md w-[94vw] rounded-lg">
          <DialogHeader>
            <DialogTitle>Orden personalizado de embarques</DialogTitle>
            <DialogDescription>
              Arrastra las paradas en el orden exacto del recorrido para la tabla y los archivos exportados.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2 max-h-[60dvh] overflow-y-auto overscroll-contain pr-1">
            {customBoardingOrder.length > 0 ? (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={customBoardingOrder.map((item) => item.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-2">
                    {customBoardingOrder.map((bp) => (
                      <SortableBoardingItem
                        key={bp.id}
                        id={bp.id}
                        name={bp.name}
                        count={boardingCountsInSelected.get(bp.id) || 0}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            ) : (
              <div className="text-center text-sm text-muted-foreground py-12">
                Selecciona al menos un viaje con paradas asignadas para ordenar los embarques.
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsSortModalOpen(false)}>
              Aplicar orden
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Main Export Studio Dialog */}
      <Dialog open={isOpen} onOpenChange={onOpenChange}>
        <DialogContent className="w-[100vw] max-w-[100vw] h-[100dvh] max-h-[100dvh] rounded-none lg:rounded-lg lg:w-[96vw] lg:max-w-[96vw] xl:max-w-7xl lg:h-[92vh] lg:max-h-[92vh] p-0 gap-0 flex flex-col overflow-hidden">
          {/* Top Header Bar */}
          <div className="px-4 sm:px-5 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0 bg-background pr-11">
            <div className="min-w-0">
              <DialogTitle className="text-sm sm:text-lg font-semibold tracking-tight truncate">
                Centro de Exportación
              </DialogTitle>
              <DialogDescription className="hidden sm:block text-xs text-muted-foreground mt-0.5 truncate">
                Planillas profesionales en Excel, PDF ejecutivo, CSV o listas para WhatsApp.
              </DialogDescription>
            </div>

            {!isExportRestricted && (
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 px-2 sm:px-2.5 text-xs whitespace-nowrap shrink-0"
                  onClick={handleForceRefresh}
                  disabled={isLoadingCatalog || isLoadingSelectedTrips}
                  title="Actualizar datos desde Firestore"
                >
                  <RefreshCw
                    className={cn(
                      "h-3.5 w-3.5 sm:mr-1.5",
                      (isLoadingCatalog || isLoadingSelectedTrips) && "animate-spin"
                    )}
                  />
                  <span className="hidden sm:inline">Actualizar</span>
                </Button>

                {exportDatasets.length > 0 && (
                  <>
                    <div className="h-4 w-px bg-border hidden md:block" />
                    <Button
                      size="sm"
                      variant="outline"
                      className="hidden md:inline-flex h-8 text-xs whitespace-nowrap shrink-0"
                      disabled={busyAction !== null || globalStats.passengers === 0}
                      onClick={() =>
                        runExport(
                          "all-csv",
                          () => exportDatasetsToCsv(exportDatasets, selectedColumns),
                          `CSV descargado (${globalStats.passengers} pasajeros).`
                        )
                      }
                    >
                      <FileDown className="h-3.5 w-3.5 mr-1.5" />
                      CSV
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="hidden sm:inline-flex h-8 text-xs whitespace-nowrap shrink-0"
                      disabled={busyAction !== null || globalStats.passengers === 0}
                      onClick={() =>
                        runExport(
                          "all-pdf",
                          () => exportDatasetsToPdf(exportDatasets, exportDocOptions),
                          `PDF generado para ${exportDatasets.length} viaje${exportDatasets.length === 1 ? "" : "s"}.`
                        )
                      }
                    >
                      {busyAction === "all-pdf" ? (
                        <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                      ) : (
                        <FileText className="h-3.5 w-3.5 mr-1.5" />
                      )}
                      {exportDatasets.length > 1 ? "PDF Consolidado" : "PDF"}
                    </Button>
                    <Button
                      size="sm"
                      className="h-8 px-2.5 sm:px-3 text-xs whitespace-nowrap shrink-0"
                      disabled={busyAction !== null || globalStats.passengers === 0}
                      onClick={() =>
                        runExport(
                          "all-excel",
                          () => exportDatasetsToExcel(exportDatasets, exportDocOptions),
                          `Excel profesional generado (${exportDatasets.length} viaje${exportDatasets.length === 1 ? "" : "s"}).`
                        )
                      }
                    >
                      {busyAction === "all-excel" ? (
                        <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                      ) : (
                        <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5" />
                      )}
                      <span>{exportDatasets.length > 1 ? "Excel Todo" : "Excel"}</span>
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Mobile Primary Switcher: Configurar vs Vista previa y Exportar */}
          {!isExportRestricted && !expandedDataset && (
            <div className="lg:hidden grid grid-cols-2 border-b border-border bg-muted/30 p-1 gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setMobilePane("config")}
                className={cn(
                  "py-2 px-3 rounded-md text-xs font-medium transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap",
                  mobilePane === "config"
                    ? "bg-background text-foreground shadow-sm border border-border/80"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Configurar ({selectedTripIds.length})
              </button>
              <button
                type="button"
                onClick={() => setMobilePane("preview")}
                className={cn(
                  "py-2 px-3 rounded-md text-xs font-medium transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap tabular-nums",
                  mobilePane === "preview"
                    ? "bg-background text-foreground shadow-sm border border-border/80"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <TableIcon className="h-3.5 w-3.5" />
                Tabla y Exportar ({globalStats.passengers})
              </button>
            </div>
          )}

          {isExportRestricted ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <div className="h-11 w-11 rounded-full bg-muted flex items-center justify-center mb-3">
                <Lock className="h-5 w-5 text-muted-foreground" />
              </div>
              <h3 className="text-base font-semibold">Exportación restringida para empleados</h3>
              <p className="text-sm text-muted-foreground max-w-md mt-1">
                Un administrador deshabilitó la exportación de listados para cuentas de empleado desde Configuración de Seguridad.
              </p>
            </div>
          ) : expandedDataset ? (
            /* Full-Viewport Expanded Table Mode (great for mobile & large manifests!) */
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-background">
              <div className="px-4 py-2.5 border-b border-border bg-muted/30 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 px-2.5 text-xs shrink-0"
                    onClick={() => setExpandedTripId(null)}
                  >
                    <ChevronLeft className="h-3.5 w-3.5 mr-1" />
                    Volver
                  </Button>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">
                      {expandedDataset.trip.destination}
                    </div>
                    <div className="text-[11px] text-muted-foreground tabular-nums truncate">
                      {expandedDataset.tripDateText} · {expandedDataset.summary.totalPassengers} pax ·{" "}
                      {selectedColumns.length} cols
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 px-2.5 text-xs"
                    onClick={() => handleCopyWhatsApp(expandedDataset)}
                  >
                    <MessageSquare className="h-3.5 w-3.5 sm:mr-1" />
                    <span className="hidden sm:inline">WhatsApp</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 px-2.5 text-xs"
                    disabled={busyAction !== null}
                    onClick={() =>
                      runExport(
                        `pdf-${expandedDataset.trip.id}`,
                        () => exportDatasetsToPdf([expandedDataset], exportDocOptions),
                        `PDF de ${expandedDataset.trip.destination} generado.`
                      )
                    }
                  >
                    <FileText className="h-3.5 w-3.5 sm:mr-1" />
                    <span className="hidden sm:inline">PDF</span>
                  </Button>
                  <Button
                    size="sm"
                    className="h-8 px-2.5 text-xs"
                    disabled={busyAction !== null}
                    onClick={() =>
                      runExport(
                        `xlsx-${expandedDataset.trip.id}`,
                        () => exportDatasetsToExcel([expandedDataset], exportDocOptions),
                        `Excel de ${expandedDataset.trip.destination} generado.`
                      )
                    }
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 sm:mr-1" />
                    <span className="hidden sm:inline">Excel</span>
                  </Button>
                </div>
              </div>
              {renderTripTable(expandedDataset, true)}
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[340px_1fr] overflow-hidden">
              {/* Left Configuration Rail (Full height on mobile when mobilePane === 'config', always visible on desktop lg+) */}
              <div
                className={cn(
                  "lg:border-r border-border bg-muted/20 flex-col min-h-0 flex-1 lg:flex-none overflow-hidden",
                  mobilePane === "config" ? "flex" : "hidden lg:flex"
                )}
              >
                {/* Rail Sub-Tabs */}
                <div className="grid grid-cols-3 border-b border-border bg-background/80 shrink-0">
                  <button
                    type="button"
                    onClick={() => setRailTab("trips")}
                    className={cn(
                      "flex items-center justify-center gap-1 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap",
                      railTab === "trips"
                        ? "border-primary text-foreground bg-background"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Viajes
                    <span className="text-[11px] tabular-nums text-muted-foreground">
                      ({selectedTripIds.length})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRailTab("filters")}
                    className={cn(
                      "flex items-center justify-center gap-1 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap",
                      railTab === "filters"
                        ? "border-primary text-foreground bg-background"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    Filtros
                    {activeFilterChips.length > 0 && (
                      <span className="text-[11px] tabular-nums text-primary font-semibold">
                        ({activeFilterChips.length})
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRailTab("columns")}
                    className={cn(
                      "flex items-center justify-center gap-1 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap",
                      railTab === "columns"
                        ? "border-primary text-foreground bg-background"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Columns3 className="h-3.5 w-3.5" />
                    Cols
                    <span className="text-[11px] tabular-nums text-muted-foreground">
                      ({selectedColumns.length})
                    </span>
                  </button>
                </div>

                {/* Native Scrollable Rail Content */}
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
                  <div className="p-4 space-y-5">
                    {railTab === "trips" && (
                      <>
                        {/* Quick Presets */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Plantilla rápida
                            </Label>
                            <span className="text-[11px] text-muted-foreground">
                              {activePreset ? activePreset.name : "Personalizada"}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {EXPORT_PRESETS.map((preset) => {
                              const isSelected = activePresetId === preset.id;
                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  onClick={() => applyPreset(preset)}
                                  title={preset.description}
                                  className={cn(
                                    "text-left px-2.5 py-2 rounded-md border text-xs transition-colors",
                                    isSelected
                                      ? "border-primary bg-primary/10 text-foreground font-semibold"
                                      : "border-border bg-background hover:bg-muted/60 text-foreground/90"
                                  )}
                                >
                                  <div className="truncate">{preset.name}</div>
                                  <div className="text-[10px] text-muted-foreground font-normal truncate mt-0.5 tabular-nums">
                                    {preset.columns.length} cols
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="border-t border-border pt-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Seleccionar viajes
                            </Label>
                            <div className="flex items-center gap-2 text-xs">
                              <button
                                type="button"
                                className="text-primary hover:underline font-medium"
                                onClick={() => setSelectedTripIds(visibleTours.map((t) => t.id))}
                              >
                                Todos
                              </button>
                              <span className="text-muted-foreground">·</span>
                              <button
                                type="button"
                                className="text-muted-foreground hover:text-foreground"
                                onClick={() => setSelectedTripIds([])}
                              >
                                Limpiar
                              </button>
                            </div>
                          </div>

                          {/* Time scope segmented control */}
                          <div className="grid grid-cols-3 rounded-md border border-border bg-background p-0.5 text-xs">
                            {(
                              [
                                { id: "active", label: `Próximos (${scopeCounts.active})` },
                                { id: "past", label: `Pasados (${scopeCounts.past})` },
                                { id: "all", label: `Todos (${scopeCounts.all})` },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setTimeScope(opt.id)}
                                className={cn(
                                  "py-1.5 rounded text-[11px] font-medium transition-colors tabular-nums",
                                  timeScope === opt.id
                                    ? "bg-foreground text-background"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          {/* Trip search + category */}
                          <div className="flex gap-1.5">
                            <div className="relative flex-1">
                              <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                              <Input
                                value={tripSearch}
                                onChange={(e) => setTripSearch(e.target.value)}
                                placeholder="Buscar destino o fecha..."
                                className="h-8 pl-8 text-xs bg-background"
                              />
                            </div>
                            <Select
                              value={categoryFilter}
                              onValueChange={(v) => setCategoryFilter(v as "all" | TourCategory)}
                            >
                              <SelectTrigger className="h-8 w-[112px] text-xs bg-background">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="all">Todas</SelectItem>
                                <SelectItem value="miniturismo">Miniturismo</SelectItem>
                                <SelectItem value="nacional">Nacional</SelectItem>
                                <SelectItem value="internacional">Internacional</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          {/* Trip Checklist */}
                          <div className="border border-border rounded-md bg-background divide-y divide-border">
                            {isLoadingCatalog ? (
                              <div className="p-3 space-y-2.5">
                                <Skeleton className="h-8 w-full" />
                                <Skeleton className="h-8 w-full" />
                                <Skeleton className="h-8 w-full" />
                              </div>
                            ) : visibleTours.length > 0 ? (
                              visibleTours.map((tour) => {
                                const isChecked = selectedTripIds.includes(tour.id);
                                const knownPax = cachedPaxCountByTour[tour.id];
                                return (
                                  <label
                                    key={tour.id}
                                    htmlFor={`exp-trip-${tour.id}`}
                                    className={cn(
                                      "flex items-start gap-2.5 px-3 py-2.5 cursor-pointer transition-colors hover:bg-muted/50",
                                      isChecked && "bg-primary/5"
                                    )}
                                  >
                                    <Checkbox
                                      id={`exp-trip-${tour.id}`}
                                      checked={isChecked}
                                      className="mt-0.5"
                                      onCheckedChange={(checked) => {
                                        setSelectedTripIds((prev) =>
                                          checked
                                            ? [...prev, tour.id]
                                            : prev.filter((id) => id !== tour.id)
                                        );
                                      }}
                                    />
                                    <div className="min-w-0 flex-1">
                                      <div className="text-xs font-medium leading-snug truncate">
                                        {tour.destination}
                                      </div>
                                      <div className="text-[11px] text-muted-foreground tabular-nums mt-0.5">
                                        {formatDateAr(tour.date)}
                                        {typeof knownPax === "number" ? ` · ${knownPax} pax` : ""}
                                      </div>
                                    </div>
                                  </label>
                                );
                              })
                            ) : (
                              <div className="p-6 text-center text-xs text-muted-foreground">
                                No hay viajes que coincidan con este filtro.
                              </div>
                            )}
                          </div>
                        </div>
                      </>
                    )}

                    {railTab === "filters" && (
                      <>
                        {/* Passenger Search */}
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Buscar pasajero
                          </Label>
                          <div className="relative">
                            <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                            <Input
                              value={passengerSearch}
                              onChange={(e) => setPassengerSearch(e.target.value)}
                              placeholder="Nombre, DNI, butaca, parada, vendedor..."
                              className="h-8 pl-8 text-xs bg-background"
                            />
                          </div>
                        </div>

                        {/* Quick boolean filters */}
                        <div className="space-y-2.5 pt-1">
                          <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Condición del pasajero
                          </Label>
                          <div className="space-y-2.5 bg-background border border-border rounded-md p-3">
                            <label className="flex items-center gap-2 text-xs cursor-pointer">
                              <Checkbox
                                checked={showInsuredOnly}
                                onCheckedChange={(v) => setShowInsuredOnly(!!v)}
                              />
                              <span>Solo pasajeros con seguro médico</span>
                            </label>
                            <label className="flex items-center gap-2 text-xs cursor-pointer">
                              <Checkbox
                                checked={showRetiredOnly}
                                onCheckedChange={(v) => setShowRetiredOnly(!!v)}
                              />
                              <span>Solo pasajeros jubilados</span>
                            </label>
                            <label className="flex items-center gap-2 text-xs cursor-pointer">
                              <Checkbox
                                checked={showMedicalOnly}
                                onCheckedChange={(v) => setShowMedicalOnly(!!v)}
                              />
                              <span>Solo con notas médicas o dieta</span>
                            </label>
                          </div>
                        </div>

                        {/* Payment & Reservation Status */}
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="space-y-1.5">
                            <Label className="text-xs font-medium">Estado de pago</Label>
                            <Select
                              value={paymentFilter}
                              onValueChange={(v) => setPaymentFilter(v as ExportPaymentFilter)}
                            >
                              <SelectTrigger className="h-8 text-xs bg-background">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="all">Todos</SelectItem>
                                <SelectItem value="paid">Pagado completo</SelectItem>
                                <SelectItem value="pending">Con saldo pendiente</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs font-medium">Estado reserva</Label>
                            <Select
                              value={reservationStatusFilter}
                              onValueChange={(v) =>
                                setReservationStatusFilter(v as ExportReservationStatusFilter)
                              }
                            >
                              <SelectTrigger className="h-8 text-xs bg-background">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="all">Todas</SelectItem>
                                <SelectItem value="Confirmado">Confirmado</SelectItem>
                                <SelectItem value="Pendiente">Pendiente</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        {/* Specific Boarding Point & Unit */}
                        <div className="space-y-2.5">
                          <div className="space-y-1.5">
                            <Label className="text-xs font-medium">Punto de embarque específico</Label>
                            <Select value={boardingPointFilter} onValueChange={setBoardingPointFilter}>
                              <SelectTrigger className="h-8 text-xs bg-background">
                                <SelectValue placeholder="Todos los embarques" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="all">Todos los embarques</SelectItem>
                                {availableBoardingPoints.map((bp) => (
                                  <SelectItem key={bp.id} value={bp.id}>
                                    {bp.name} ({boardingCountsInSelected.get(bp.id) || 0})
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          {availableUnits.length > 0 && (
                            <div className="space-y-1.5">
                              <Label className="text-xs font-medium">Unidad / Micro</Label>
                              <Select value={unitFilter} onValueChange={setUnitFilter}>
                                <SelectTrigger className="h-8 text-xs bg-background">
                                  <SelectValue placeholder="Todas las unidades" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="all">Todas las unidades</SelectItem>
                                  {availableUnits.map((u) => (
                                    <SelectItem key={u} value={u}>
                                      Unidad {u}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          )}
                        </div>

                        {/* Sorting & Grouping */}
                        <div className="border-t border-border pt-4 space-y-3">
                          <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Orden, agrupación y formato
                          </Label>

                          <div className="space-y-1.5">
                            <Label className="text-xs font-medium">Ordenar filas por</Label>
                            <Select
                              value={sortMode}
                              onValueChange={(v) => setSortMode(v as ExportSortMode)}
                            >
                              <SelectTrigger className="h-8 text-xs bg-background">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="boarding_asc">Embarque (A → Z)</SelectItem>
                                <SelectItem value="boarding_desc">Embarque (Z → A)</SelectItem>
                                <SelectItem value="boarding_custom">Embarque (Orden personalizado)</SelectItem>
                                <SelectItem value="seat_asc">Asiento / Butaca (numérico)</SelectItem>
                                <SelectItem value="name_asc">Apellido y Nombre (A → Z)</SelectItem>
                                <SelectItem value="room_asc">Habitación y Grupo</SelectItem>
                                <SelectItem value="balance_desc">Mayor saldo pendiente</SelectItem>
                              </SelectContent>
                            </Select>
                            {sortMode === "boarding_custom" && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="w-full h-8 text-xs mt-1.5"
                                onClick={handleOpenSortModal}
                              >
                                <Settings2 className="h-3.5 w-3.5 mr-1.5" />
                                Personalizar orden de paradas
                              </Button>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-xs font-medium">Agrupar listado por</Label>
                            <Select
                              value={groupBy}
                              onValueChange={(v) => setGroupBy(v as ExportGroupBy)}
                            >
                              <SelectTrigger className="h-8 text-xs bg-background">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="none">Sin agrupar (tabla continua)</SelectItem>
                                <SelectItem value="boardingPoint">Punto de Embarque</SelectItem>
                                <SelectItem value="transportUnit">Unidad / Micro</SelectItem>
                                <SelectItem value="roomType">Tipo de Habitación</SelectItem>
                                <SelectItem value="paymentStatus">Estado de Pago</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-xs font-medium">Orientación del PDF</Label>
                            <Select
                              value={pdfOrientation}
                              onValueChange={(v) => setPdfOrientation(v as ExportPdfOrientation)}
                            >
                              <SelectTrigger className="h-8 text-xs bg-background">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="auto">Automática (según columnas)</SelectItem>
                                <SelectItem value="portrait">Vertical (A4)</SelectItem>
                                <SelectItem value="landscape">Horizontal (A4 Apaisado)</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          <label className="flex items-center gap-2 text-xs cursor-pointer pt-1">
                            <Checkbox
                              checked={includeSummarySheet}
                              onCheckedChange={(v) => setIncludeSummarySheet(!!v)}
                            />
                            <span>Incluir hoja &quot;Resumen Ejecutivo&quot; en Excel</span>
                          </label>
                        </div>

                        {activeFilterChips.length > 0 && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="w-full h-8 text-xs"
                            onClick={resetAllFilters}
                          >
                            <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                            Restablecer filtros
                          </Button>
                        )}
                      </>
                    )}

                    {railTab === "columns" && (
                      <>
                        {/* Active Column Order */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Orden activo ({selectedColumns.length})
                            </Label>
                            <div className="flex items-center gap-2 text-xs">
                              <button
                                type="button"
                                className="text-primary hover:underline font-medium"
                                onClick={() => {
                                  setActivePresetId("custom");
                                  setSelectedColumns(EXPORT_COLUMNS.map((c) => c.key));
                                }}
                              >
                                Todas
                              </button>
                              <span className="text-muted-foreground">·</span>
                              <button
                                type="button"
                                className="text-muted-foreground hover:text-foreground"
                                onClick={() => {
                                  setActivePresetId("custom");
                                  setSelectedColumns([
                                    "fullName",
                                    "dni",
                                    "boardingPoint",
                                    "assignedSeat",
                                  ]);
                                }}
                              >
                                Básicas
                              </button>
                            </div>
                          </div>

                          <div className="border border-border rounded-md bg-background divide-y divide-border">
                            {selectedColumns.map((colKey, idx) => (
                              <div
                                key={colKey}
                                className="flex items-center justify-between px-2.5 py-2 text-xs"
                              >
                                <span className="truncate font-medium">
                                  <span className="text-muted-foreground mr-1.5 tabular-nums">
                                    {idx + 1}.
                                  </span>
                                  {EXPORT_COLUMN_MAP[colKey]?.label || colKey}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => moveColumn(idx, -1)}
                                    className="p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"
                                    aria-label="Subir columna"
                                  >
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === selectedColumns.length - 1}
                                    onClick={() => moveColumn(idx, 1)}
                                    className="p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"
                                    aria-label="Bajar columna"
                                  >
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={selectedColumns.length <= 1}
                                    onClick={() => toggleColumn(colKey, false)}
                                    className="p-1 text-muted-foreground hover:text-destructive disabled:opacity-30"
                                    aria-label="Quitar columna"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Column Catalog by Category */}
                        <div className="space-y-3.5 pt-1">
                          {categories.map((cat) => {
                            const cols = EXPORT_COLUMNS.filter((c) => c.category === cat);
                            return (
                              <div key={cat} className="space-y-1.5">
                                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                  {EXPORT_COLUMN_CATEGORY_LABELS[cat]}
                                </div>
                                <div className="bg-background border border-border rounded-md p-2.5 grid grid-cols-1 gap-2">
                                  {cols.map((col) => (
                                    <label
                                      key={col.key}
                                      className="flex items-center gap-2 text-xs cursor-pointer"
                                    >
                                      <Checkbox
                                        checked={selectedColumns.includes(col.key)}
                                        onCheckedChange={(checked) =>
                                          toggleColumn(col.key, !!checked)
                                        }
                                      />
                                      <span className="truncate">{col.label}</span>
                                    </label>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Mobile Sticky Bottom CTA to jump straight to Table & Export */}
                {selectedTripIds.length > 0 && (
                  <div className="lg:hidden px-4 py-2.5 border-t border-border bg-background shrink-0">
                    <Button
                      className="w-full h-9 text-xs font-medium"
                      onClick={() => setMobilePane("preview")}
                    >
                      {isLoadingSelectedTrips ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                          Cargando pasajeros...
                        </>
                      ) : (
                        <>
                          Ver tabla y exportar ({selectedTripIds.length}{" "}
                          {selectedTripIds.length === 1 ? "viaje" : "viajes"} ·{" "}
                          {globalStats.passengers} pax)
                          <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </div>

              {/* Right Live Preview & Export Workspace (Full height on mobile when mobilePane === 'preview', always visible on desktop lg+) */}
              <div
                className={cn(
                  "flex-col min-h-0 flex-1 overflow-hidden bg-background",
                  mobilePane === "preview" ? "flex" : "hidden lg:flex"
                )}
              >
                {/* Executive Summary Strip */}
                {exportDatasets.length > 0 && (
                  <div className="px-4 sm:px-5 py-2.5 border-b border-border bg-muted/15 shrink-0 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                        <div>
                          <span className="text-muted-foreground">Viajes: </span>
                          <span className="font-semibold tabular-nums">{globalStats.trips}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Pasajeros: </span>
                          <span className="font-semibold tabular-nums">{globalStats.passengers}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Seguro: </span>
                          <span className="font-semibold tabular-nums">{globalStats.insured}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Jubilados: </span>
                          <span className="font-semibold tabular-nums">{globalStats.retired}</span>
                        </div>
                        {globalStats.medical > 0 && (
                          <div>
                            <span className="text-muted-foreground">Alertas méd.: </span>
                            <span className="font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                              {globalStats.medical}
                            </span>
                          </div>
                        )}
                        {hasFinancialColumns && (
                          <>
                            <div>
                              <span className="text-muted-foreground">Pagado: </span>
                              <span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                                {formatCurrencyAr(globalStats.paid, globalStats.currency)}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Saldo: </span>
                              <span className="font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                                {formatCurrencyAr(globalStats.pending, globalStats.currency)}
                              </span>
                            </div>
                          </>
                        )}
                      </div>

                      {/* Table vs Cards View Toggle */}
                      <div className="inline-flex rounded-md border border-border bg-background p-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewMode("table")}
                          className={cn(
                            "px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 transition-colors",
                            previewMode === "table"
                              ? "bg-foreground text-background"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          <TableIcon className="h-3 w-3" />
                          Tabla
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewMode("cards")}
                          className={cn(
                            "px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 transition-colors",
                            previewMode === "cards"
                              ? "bg-foreground text-background"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          <LayoutList className="h-3 w-3" />
                          Tarjetas
                        </button>
                      </div>
                    </div>

                    {activeFilterChips.length > 0 && (
                      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span className="truncate">Filtros: {filterSummaryText}</span>
                        <button
                          type="button"
                          onClick={resetAllFilters}
                          className="text-primary hover:underline font-medium shrink-0"
                        >
                          Quitar filtros
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Native Scrollable Preview List */}
                <div
                  className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
                  style={{ WebkitOverflowScrolling: "touch" }}
                >
                  <div className="p-3.5 sm:p-5 space-y-4">
                    {isLoadingCatalog || (isLoadingSelectedTrips && globalStats.passengers === 0) ? (
                      <div className="space-y-4">
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Cargando reservas y pasajeros seleccionados...
                        </div>
                        <Skeleton className="h-12 w-full" />
                        <Skeleton className="h-48 w-full" />
                      </div>
                    ) : exportDatasets.length === 0 ? (
                      <div className="border border-dashed border-border rounded-lg py-14 px-5 text-center max-w-lg mx-auto my-4">
                        <FileSpreadsheet className="h-8 w-8 mx-auto text-muted-foreground/70 mb-3" />
                        <h3 className="text-sm font-semibold">Selecciona uno o más viajes</h3>
                        <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                          Solo consultamos las reservas y pasajeros de los viajes que selecciones, ahorrando lecturas de base de datos.
                        </p>
                        {visibleTours.length > 0 && (
                          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                            <Button
                              size="sm"
                              onClick={() => setSelectedTripIds([visibleTours[0].id])}
                            >
                              Seleccionar {visibleTours[0].destination}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="lg:hidden"
                              onClick={() => setMobilePane("config")}
                            >
                              Elegir viajes y filtros
                            </Button>
                          </div>
                        )}
                      </div>
                    ) : (
                      exportDatasets.map((ds) => {
                        const tsvCopied = copiedActionKey === `tsv-${ds.trip.id}`;
                        const waCopied = copiedActionKey === `wa-${ds.trip.id}`;
                        const tripExcelBusy = busyAction === `xlsx-${ds.trip.id}`;
                        const tripPdfBusy = busyAction === `pdf-${ds.trip.id}`;

                        return (
                          <section
                            key={ds.trip.id}
                            className="border border-border rounded-lg overflow-hidden bg-background"
                          >
                            {/* Trip Section Header */}
                            <div className="px-3.5 sm:px-4 py-3 bg-muted/30 border-b border-border flex flex-col gap-2.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <h3 className="text-sm font-semibold truncate">
                                    {ds.trip.destination}
                                  </h3>
                                  <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
                                    {ds.tripDateText} · {ds.summary.totalPassengers} pax ·{" "}
                                    {ds.summary.boardingPointCounts.length} paradas ·{" "}
                                    {ds.summary.insuredCount} seg. · {ds.summary.retiredCount} jub.
                                  </p>
                                </div>
                                {previewMode === "table" && ds.rows.length > 0 && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2 text-xs shrink-0 text-muted-foreground hover:text-foreground"
                                    onClick={() => setExpandedTripId(ds.trip.id)}
                                    title="Ver tabla a pantalla completa"
                                  >
                                    <Maximize2 className="h-3.5 w-3.5 sm:mr-1" />
                                    <span className="hidden sm:inline">Expandir</span>
                                  </Button>
                                )}
                              </div>

                              {/* Per-Trip Export Actions */}
                              <div className="flex items-center flex-wrap gap-1.5">
                                <Button
                                  size="sm"
                                  variant="default"
                                  className="h-8 px-2.5 text-xs whitespace-nowrap shrink-0"
                                  disabled={ds.rows.length === 0 || busyAction !== null}
                                  onClick={() =>
                                    runExport(
                                      `xlsx-${ds.trip.id}`,
                                      () => exportDatasetsToExcel([ds], exportDocOptions),
                                      `Excel profesional de ${ds.trip.destination} generado.`
                                    )
                                  }
                                >
                                  {tripExcelBusy ? (
                                    <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                                  ) : (
                                    <FileSpreadsheet className="h-3.5 w-3.5 mr-1" />
                                  )}
                                  Excel
                                </Button>

                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 px-2.5 text-xs whitespace-nowrap shrink-0"
                                  disabled={ds.rows.length === 0 || busyAction !== null}
                                  onClick={() =>
                                    runExport(
                                      `pdf-${ds.trip.id}`,
                                      () => exportDatasetsToPdf([ds], exportDocOptions),
                                      `PDF de ${ds.trip.destination} generado.`
                                    )
                                  }
                                >
                                  {tripPdfBusy ? (
                                    <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                                  ) : (
                                    <Download className="h-3.5 w-3.5 mr-1" />
                                  )}
                                  PDF
                                </Button>

                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 px-2.5 text-xs whitespace-nowrap shrink-0"
                                  disabled={ds.rows.length === 0 || busyAction !== null}
                                  onClick={() =>
                                    runExport(
                                      `csv-${ds.trip.id}`,
                                      () => exportDatasetsToCsv([ds], selectedColumns),
                                      `CSV de ${ds.trip.destination} descargado.`
                                    )
                                  }
                                >
                                  <FileDown className="h-3.5 w-3.5 mr-1" />
                                  CSV
                                </Button>

                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 px-2.5 text-xs whitespace-nowrap shrink-0"
                                  disabled={ds.rows.length === 0}
                                  onClick={() => handleCopyTsv(ds)}
                                >
                                  {tsvCopied ? (
                                    <Check className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5 mr-1" />
                                  )}
                                  {tsvCopied ? "Copiado" : "Tabla"}
                                </Button>

                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 px-2.5 text-xs whitespace-nowrap shrink-0"
                                  disabled={ds.rows.length === 0}
                                  onClick={() => handleCopyWhatsApp(ds)}
                                >
                                  {waCopied ? (
                                    <Check className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                                  ) : (
                                    <MessageSquare className="h-3.5 w-3.5 mr-1" />
                                  )}
                                  {waCopied ? "Copiado" : "WhatsApp"}
                                </Button>

                                {devFlags.proTripManifest && (
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        className="h-8 px-2.5 text-xs whitespace-nowrap shrink-0"
                                      >
                                        <ClipboardList className="h-3.5 w-3.5 mr-1" />
                                        Planillas Pro
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="w-52">
                                      <DropdownMenuLabel className="text-xs">
                                        Manifiestos Operativos
                                      </DropdownMenuLabel>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        onClick={() =>
                                          exportDriverManifestPdf({
                                            tour: ds.trip,
                                            reservations: reservationsByTrip[ds.trip.id] || [],
                                            passengers: loadedPassengers,
                                            boardingPoints,
                                            pensions,
                                            roomTypes,
                                          })
                                        }
                                      >
                                        <Bus className="h-3.5 w-3.5 mr-2" />
                                        Planilla Chofer (PDF)
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onClick={() =>
                                          exportProManifestExcel(
                                            {
                                              tour: ds.trip,
                                              reservations: reservationsByTrip[ds.trip.id] || [],
                                              passengers: loadedPassengers,
                                              boardingPoints,
                                              pensions,
                                              roomTypes,
                                            },
                                            "chofer"
                                          )
                                        }
                                      >
                                        <FileSpreadsheet className="h-3.5 w-3.5 mr-2 text-emerald-600" />
                                        Planilla Chofer (Excel)
                                      </DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        onClick={() =>
                                          exportCoordinatorManifestPdf({
                                            tour: ds.trip,
                                            reservations: reservationsByTrip[ds.trip.id] || [],
                                            passengers: loadedPassengers,
                                            boardingPoints,
                                            pensions,
                                            roomTypes,
                                          })
                                        }
                                      >
                                        <ClipboardList className="h-3.5 w-3.5 mr-2" />
                                        Planilla Coordinador (PDF)
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onClick={() =>
                                          exportProManifestExcel(
                                            {
                                              tour: ds.trip,
                                              reservations: reservationsByTrip[ds.trip.id] || [],
                                              passengers: loadedPassengers,
                                              boardingPoints,
                                              pensions,
                                              roomTypes,
                                            },
                                            "coordinador"
                                          )
                                        }
                                      >
                                        <FileSpreadsheet className="h-3.5 w-3.5 mr-2 text-emerald-600" />
                                        Planilla Coordinador (Excel)
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                )}
                              </div>
                            </div>

                            {/* Quiet Boarding Stops Summary Strip */}
                            {ds.summary.boardingPointCounts.length > 0 && (
                              <div className="px-3.5 sm:px-4 py-1.5 border-b border-border bg-background text-[11px] text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
                                <span className="font-medium text-foreground/80">Paradas:</span>
                                {ds.summary.boardingPointCounts.map((bp) => (
                                  <span key={bp.id}>
                                    {bp.name}:{" "}
                                    <strong className="text-foreground">{bp.count}</strong>
                                  </span>
                                ))}
                              </div>
                            )}

                            {/* Live Data Preview (Table or Mobile Cards) */}
                            {isLoadingSelectedTrips && !loadedTripIdsRef.current.has(ds.trip.id) ? (
                              <div className="p-4 space-y-2">
                                <Skeleton className="h-7 w-full" />
                                <Skeleton className="h-7 w-full" />
                                <Skeleton className="h-7 w-full" />
                              </div>
                            ) : ds.rows.length === 0 ? (
                              <div className="py-10 text-center text-xs text-muted-foreground px-4">
                                Ningún pasajero coincide con los filtros activos en este viaje.
                              </div>
                            ) : previewMode === "cards" ? (
                              renderTripCards(ds)
                            ) : (
                              renderTripTable(ds, false)
                            )}
                          </section>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Compact Bottom Footer */}
          <div className="px-4 sm:px-5 py-2.5 border-t border-border bg-background flex items-center justify-between gap-2 shrink-0">
            <div className="text-[11px] sm:text-xs text-muted-foreground tabular-nums truncate">
              {exportDatasets.length > 0
                ? `${selectedColumns.length} cols · PDF ${
                    pdfOrientation === "auto"
                      ? selectedColumns.length > 6
                        ? "Horizontal"
                        : "Vertical"
                      : pdfOrientation === "landscape"
                      ? "Horizontal"
                      : "Vertical"
                  }${shouldMaskContacts ? " · Contactos protegidos" : ""}`
                : "Sin viajes seleccionados"}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {expandedDataset && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => setExpandedTripId(null)}
                >
                  <Minimize2 className="h-3.5 w-3.5 mr-1" />
                  Salir pantalla completa
                </Button>
              )}
              <Button variant="outline" size="sm" className="h-8" onClick={() => onOpenChange(false)}>
                Cerrar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

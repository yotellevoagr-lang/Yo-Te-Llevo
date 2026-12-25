"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import {
  useNotificationHighlight,
  type NotificationTargetParams,
} from "@/hooks/use-notification-highlight";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Search,
  PlusCircle,
  MoreHorizontal,
  Edit,
  Trash2,
  UserPlus,
  Pencil,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  MessageCircle,
  ShieldCheck,
  ShieldOff,
  AlertTriangle,
  Users,
  List,
  Loader2,
  X,
  HeartPulse,
  Phone,
  MapPin,
  Award,
} from "lucide-react";
import type { Passenger, Employee, BoardingPoint, Reservation, Tour } from "@/lib/types";
import { PassengerForm } from "@/components/admin/passenger-form";
import { Passenger360Drawer } from "@/components/admin/passenger-360-drawer";
import { useDevFeatureFlags } from "@/lib/dev-feature-flags";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  getAllFromCollection_client,
  savePassenger,
  deleteDocument,
} from "@/lib/firestore-services";
import { deleteUser } from "@/ai/flows/delete-user-flow";
import {
  type PassengerQuickFilter,
  type PassengerSortBy,
  buildDniCounts,
  calculateAgeSafe,
  computePassengerStats,
  filterPassengersList,
  formatDobSafe,
  groupPassengersByFamily,
  hasPassengerAccount,
  isPassengerIncomplete,
  normalizeDigits,
  paginateArray,
} from "@/lib/people-utils";
import { openExternalSafely } from "@/lib/flyers-utils";
import {
  downloadPrettyCsv,
  downloadPrettyExcel,
  type ExportSheetConfig,
} from "@/lib/pretty-export";
import { ExportMenuButton } from "@/components/admin/export-menu-button";

interface PassengersWorkspaceProps {
  role: "admin" | "employee";
}

const QUICK_FILTER_TABS: Array<{ key: PassengerQuickFilter; label: string }> = [
  { key: "all", label: "Todos" },
  { key: "retired", label: "Jubilados" },
  { key: "incomplete", label: "Incompletos" },
  { key: "with_account", label: "Con cuenta" },
  { key: "no_account", label: "Sin cuenta" },
  { key: "duplicates", label: "DNI duplicado" },
  { key: "medical_notes", label: "Notas médicas" },
  { key: "suspended", label: "Suspendidos" },
];

export function PassengersWorkspace({ role }: PassengersWorkspaceProps) {
  const { toast } = useToast();
  const { flags: devFlags } = useDevFeatureFlags();

  const [passengers, setPassengers] = useState<Passenger[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [boardingPoints, setBoardingPoints] = useState<BoardingPoint[]>([]);
  const [reservations360, setReservations360] = useState<Reservation[]>([]);
  const [tours360, setTours360] = useState<Tour[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [quickFilter, setQuickFilter] = useState<PassengerQuickFilter>("all");
  const [boardingPointFilter, setBoardingPointFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<PassengerSortBy>("name_asc");
  const [viewMode, setViewMode] = useState<"table" | "families">("table");

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [openFamilies, setOpenFamilies] = useState<string[]>([]);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [selectedPassenger, setSelectedPassenger] = useState<Passenger | null>(null);
  const [prefilledFamily, setPrefilledFamily] = useState<string | undefined>(undefined);
  const [viewingPassenger, setViewingPassenger] = useState<Passenger | null>(null);

  const [passengerToDelete, setPassengerToDelete] = useState<Passenger | null>(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  const [renameFamilyDialog, setRenameFamilyDialog] = useState<{
    open: boolean;
    oldName: string;
    newName: string;
    saving: boolean;
  }>({ open: false, oldName: "", newName: "", saving: false });

  // Debounce search so typing stays instant even with thousands of passengers
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 160);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchData = useCallback(async () => {
    try {
      const [passengersData, boardingPointsData, employeesData] = await Promise.all([
        getAllFromCollection_client<Passenger>("passengers"),
        getAllFromCollection_client<BoardingPoint>("boarding_points"),
        getAllFromCollection_client<Employee>("employees"),
      ]);
      setPassengers(passengersData);
      setBoardingPoints(boardingPointsData);
      setEmployees(employeesData);
    } catch (error) {
      console.error("Error cargando pasajeros:", error);
      toast({
        title: "Error al cargar pasajeros",
        description: "Intentá recargar la página en unos segundos.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Lazy-load reservations & tours ONLY when Passenger 360° Drawer flag is ON (0 extra reads when OFF)
  useEffect(() => {
    if (!devFlags.passenger360Drawer) return;
    let cancelled = false;
    (async () => {
      try {
        const [resData, toursData] = await Promise.all([
          getAllFromCollection_client<Reservation>("reservations"),
          getAllFromCollection_client<Tour>("tours"),
        ]);
        if (!cancelled) {
          setReservations360(resData);
          setTours360(toursData);
        }
      } catch {
        // Non-blocking enrichment
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [devFlags.passenger360Drawer]);

  // O(1) lookup maps instead of Array.find inside every row
  const boardingPointMap = useMemo(() => {
    const map = new Map<string, BoardingPoint>();
    for (const bp of boardingPoints) {
      map.set(bp.id, bp);
    }
    return map;
  }, [boardingPoints]);

  const dniCounts = useMemo(
    () => buildDniCounts(passengers, employees),
    [passengers, employees]
  );

  const stats = useMemo(
    () => computePassengerStats(passengers, dniCounts),
    [passengers, dniCounts]
  );

  const filteredPassengers = useMemo(
    () =>
      filterPassengersList({
        passengers,
        query: debouncedSearch,
        quickFilter,
        boardingPointId: boardingPointFilter,
        sortBy,
        dniCounts,
      }),
    [passengers, debouncedSearch, quickFilter, boardingPointFilter, sortBy, dniCounts]
  );

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [quickFilter, boardingPointFilter, sortBy, viewMode, pageSize]);

  const paginatedTable = useMemo(
    () => paginateArray(filteredPassengers, page, pageSize),
    [filteredPassengers, page, pageSize]
  );

  const allFamilyGroups = useMemo(() => {
    if (viewMode !== "families") return [];
    return groupPassengersByFamily(filteredPassengers);
  }, [filteredPassengers, viewMode]);

  const paginatedFamilies = useMemo(
    () => paginateArray(allFamilyGroups, page, 15),
    [allFamilyGroups, page]
  );

  // Only auto-expand families when actively searching (and capped to current page's 15 families)
  useEffect(() => {
    if (viewMode !== "families") return;
    if (debouncedSearch.trim()) {
      setOpenFamilies(paginatedFamilies.items.map((g) => g.familyName));
    } else {
      setOpenFamilies([]);
    }
  }, [debouncedSearch, viewMode, paginatedFamilies.currentPage, paginatedFamilies.items]);

  const handleNotifTarget = useCallback((params: NotificationTargetParams) => {
    setSearchInput("");
    setDebouncedSearch("");
    setViewMode("table");
    if (params.highlight === "pax-incomplete") {
      setQuickFilter("incomplete");
    } else {
      setQuickFilter("all");
    }
    setPage(1);
  }, []);

  useNotificationHighlight({
    ready: !isLoading && passengers.length > 0,
    onTarget: handleNotifTarget,
  });

  const handleCreate = () => {
    setSelectedPassenger(null);
    setPrefilledFamily(undefined);
    setIsFormOpen(true);
  };

  const handleEdit = (passenger: Passenger) => {
    setSelectedPassenger(passenger);
    setPrefilledFamily(undefined);
    setIsFormOpen(true);
  };

  const handleCreateInFamily = (familyName: string) => {
    setSelectedPassenger(null);
    setPrefilledFamily(familyName);
    setIsFormOpen(true);
  };

  const handleSave = async (passengerData: Passenger) => {
    try {
      await savePassenger(passengerData, passengerData.id);
      await fetchData();
      window.dispatchEvent(new Event("storage"));
      toast({
        title: selectedPassenger ? "Pasajero actualizado" : "Pasajero creado",
        description: "Los datos se guardaron correctamente.",
      });
      setIsFormOpen(false);
    } catch (error) {
      console.error("Error saving passenger:", error);
      toast({
        title: "Error al guardar",
        description: "No se pudieron guardar los datos del pasajero.",
        variant: "destructive",
      });
    }
  };

  const handleToggleSuspend = async (passenger: Passenger) => {
    const nextSuspended = !passenger.suspended;
    try {
      await savePassenger(
        {
          ...passenger,
          suspended: nextSuspended,
          suspendedReason: nextSuspended ? "Suspendido por administración" : "",
        },
        passenger.id
      );
      setPassengers((prev) =>
        prev.map((p) =>
          p.id === passenger.id ? { ...p, suspended: nextSuspended } : p
        )
      );
      if (viewingPassenger?.id === passenger.id) {
        setViewingPassenger((prev) =>
          prev ? { ...prev, suspended: nextSuspended } : null
        );
      }
      toast({
        title: nextSuspended ? "Cuenta suspendida" : "Cuenta reactivada",
        description: `${passenger.fullName || "El pasajero"} fue actualizado.`,
      });
    } catch (error) {
      console.error("Error toggling suspend:", error);
      toast({
        title: "No se pudo actualizar el estado",
        variant: "destructive",
      });
    }
  };

  const handleToggleRetired = async (passenger: Passenger) => {
    const nextRetired = !passenger.isRetired;
    try {
      await savePassenger(
        {
          ...passenger,
          isRetired: nextRetired,
        },
        passenger.id
      );
      setPassengers((prev) =>
        prev.map((p) =>
          p.id === passenger.id ? { ...p, isRetired: nextRetired } : p
        )
      );
      if (viewingPassenger?.id === passenger.id) {
        setViewingPassenger((prev) =>
          prev ? { ...prev, isRetired: nextRetired } : null
        );
      }
      toast({
        title: nextRetired ? "Marcado como jubilado/a" : "Marca de jubilado quitada",
        description: `${passenger.fullName || "El pasajero"} fue actualizado.`,
      });
    } catch (error) {
      console.error("Error toggling retired:", error);
      toast({
        title: "No se pudo actualizar la condición de jubilado",
        variant: "destructive",
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!passengerToDelete) return;
    const target = passengerToDelete;
    setIsDeleteDialogOpen(false);
    setPassengerToDelete(null);

    try {
      if (role === "admin") {
        try {
          await deleteUser(target.id);
        } catch {
          // Passenger may not have an Auth UID
        }
      }

      await deleteDocument("passengers", target.id);

      if (role === "admin") {
        const linkedEmployee = employees.find((e) => e.id === target.id);
        if (linkedEmployee) {
          await deleteDocument("employees", target.id);
        }
      }

      setPassengers((prev) => prev.filter((p) => p.id !== target.id));
      if (viewingPassenger?.id === target.id) setViewingPassenger(null);
      window.dispatchEvent(new Event("storage"));
      toast({
        title: "Pasajero eliminado",
        description: `${target.fullName || "El registro"} fue eliminado correctamente.`,
      });
    } catch (error: any) {
      console.error("Error deleting passenger:", error);
      toast({
        title: "Error al eliminar",
        description: error?.message || "No se pudo eliminar el pasajero.",
        variant: "destructive",
      });
    }
  };

  const handleConfirmFamilyRename = async () => {
    const oldName = renameFamilyDialog.oldName;
    const newName = renameFamilyDialog.newName.trim();
    if (!newName || oldName === newName) {
      setRenameFamilyDialog((prev) => ({ ...prev, open: false }));
      return;
    }

    setRenameFamilyDialog((prev) => ({ ...prev, saving: true }));
    try {
      const members = passengers.filter((p) => p.family === oldName);
      await Promise.all(
        members.map((p) => savePassenger({ ...p, family: newName }, p.id))
      );
      await fetchData();
      window.dispatchEvent(new Event("storage"));
      toast({
        title: "Grupo familiar actualizado",
        description: `'${oldName}' ahora se llama '${newName}'.`,
      });
      setRenameFamilyDialog({ open: false, oldName: "", newName: "", saving: false });
    } catch (error) {
      console.error("Error renaming family:", error);
      toast({
        title: "Error al renombrar",
        description: "No se pudo actualizar el nombre del grupo familiar.",
        variant: "destructive",
      });
      setRenameFamilyDialog((prev) => ({ ...prev, saving: false }));
    }
  };

  const buildPassengersExportSheet = (): ExportSheetConfig => {
    const activeFilterLabel =
      QUICK_FILTER_TABS.find((t) => t.key === quickFilter)?.label || "Todos";
    const filterParts = [`Filtro: ${activeFilterLabel}`];
    if (debouncedSearch.trim()) filterParts.push(`Búsqueda: "${debouncedSearch.trim()}"`);

    const withAccountCount = filteredPassengers.filter(hasPassengerAccount).length;
    const incompleteCount = filteredPassengers.filter(isPassengerIncomplete).length;
    const familiesCount = new Set(
      filteredPassengers.map((p) => (p.family || "").trim()).filter(Boolean)
    ).size;

    const rows = filteredPassengers.map((p) => {
      const bp = p.boardingPointId ? boardingPointMap.get(p.boardingPointId)?.name || "" : "";
      const age = calculateAgeSafe(p.dob);
      const emergency = [p.emergencyContactName, p.emergencyContactPhone]
        .filter(Boolean)
        .join(" - ");
      const status = p.suspended
        ? "Suspendido"
        : isPassengerIncomplete(p)
        ? "Incompleto"
        : "Activo";

      return {
        fullName: p.fullName || "Sin nombre",
        dni: p.dni || "—",
        isRetired: p.isRetired ? "Sí" : "No",
        nationality: p.nationality || "—",
        dob: formatDobSafe(p.dob) || "—",
        age: age ?? "",
        phone: p.phone || "—",
        email: p.email || "—",
        family: p.family || "Sin grupo",
        boardingPoint: bp || "Sin asignar",
        city: [p.city, p.province].filter(Boolean).join(", ") || "—",
        status,
        emergency: emergency || "—",
        notes: p.dietaryOrMedicalNotes || "",
      };
    });

    return {
      name: "Pasajeros",
      title: "Padrón de Pasajeros",
      subtitle: filterParts.join(" · "),
      kpis: [
        {
          label: "Total Pasajeros",
          value: filteredPassengers.length.toLocaleString("es-AR"),
          tone: "info",
        },
        {
          label: "Con Cuenta Web",
          value: withAccountCount.toLocaleString("es-AR"),
          tone: "success",
        },
        {
          label: "Grupos Familiares",
          value: familiesCount.toLocaleString("es-AR"),
          tone: "neutral",
        },
        {
          label: "Fichas Incompletas",
          value: incompleteCount.toLocaleString("es-AR"),
          tone: incompleteCount > 0 ? "warning" : "success",
        },
      ],
      columns: [
        { key: "fullName", header: "Nombre Completo", minWidth: 24, maxWidth: 34 },
        { key: "dni", header: "DNI", align: "center", minWidth: 13 },
        { key: "isRetired", header: "Jubilado", align: "center", minWidth: 10 },
        { key: "nationality", header: "Nacionalidad", minWidth: 14 },
        { key: "dob", header: "Fecha Nac.", align: "center", minWidth: 13 },
        { key: "age", header: "Edad", format: "integer", align: "center", minWidth: 8 },
        { key: "phone", header: "Teléfono / WhatsApp", minWidth: 16 },
        { key: "email", header: "Email", minWidth: 22, maxWidth: 32 },
        { key: "family", header: "Grupo Familiar", minWidth: 16 },
        { key: "boardingPoint", header: "Punto de Embarque", minWidth: 18 },
        { key: "city", header: "Ciudad / Provincia", minWidth: 18 },
        {
          key: "status",
          header: "Estado",
          align: "center",
          minWidth: 13,
          tone: (v) =>
            v === "Activo" ? "success" : v === "Suspendido" ? "danger" : "warning",
        },
        { key: "emergency", header: "Contacto de Emergencia", minWidth: 22, maxWidth: 30 },
        { key: "notes", header: "Notas Médicas / Alimentarias", wrap: true, minWidth: 20, maxWidth: 38 },
      ],
      rows,
    };
  };

  const handleExportExcel = () => {
    if (filteredPassengers.length === 0) {
      toast({ title: "No hay pasajeros para exportar" });
      return;
    }
    const sheet = buildPassengersExportSheet();
    downloadPrettyExcel(`Pasajeros_${new Date().toISOString().slice(0, 10)}`, [sheet]);
    toast({
      title: "Excel con diseño descargado",
      description: `${filteredPassengers.length.toLocaleString("es-AR")} pasajeros exportados con formato.`,
    });
  };

  const handleExportCsv = () => {
    if (filteredPassengers.length === 0) {
      toast({ title: "No hay pasajeros para exportar" });
      return;
    }
    const sheet = buildPassengersExportSheet();
    downloadPrettyCsv(`Pasajeros_${new Date().toISOString().slice(0, 10)}`, sheet);
    toast({
      title: "CSV prolijo exportado",
      description: `${filteredPassengers.length.toLocaleString("es-AR")} registros listos para Excel o Google Sheets.`,
    });
  };

  const handleWhatsApp = (phone?: string) => {
    const digits = normalizeDigits(phone);
    if (!digits) {
      toast({
        title: "Sin teléfono cargado",
        description: "Editá el pasajero para agregar un número de WhatsApp.",
      });
      return;
    }
    openExternalSafely(`https://wa.me/${digits}`);
  };

  const renderPassengerRow = (p: Passenger, showFamilyCol: boolean) => {
    const bp = p.boardingPointId ? boardingPointMap.get(p.boardingPointId) : undefined;
    const age = calculateAgeSafe(p.dob);
    const dniKey = normalizeDigits(p.dni);
    const dupCount = dniKey ? dniCounts.get(dniKey) || 1 : 1;
    const incomplete = isPassengerIncomplete(p);
    const withAccount = hasPassengerAccount(p);

    return (
      <TableRow
        key={p.id}
        data-notif-tags={incomplete ? "pax-incomplete" : undefined}
        className={cn(p.suspended && "opacity-60")}
      >
        <TableCell className="py-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => setViewingPassenger(p)}
                className="font-medium text-foreground hover:text-primary hover:underline text-left truncate max-w-[210px]"
              >
                {p.fullName || "Sin nombre"}
              </button>
              {p.isRetired && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 border border-indigo-500/25 rounded px-1.5 py-0.5 shrink-0">
                  Jubilado
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5 truncate max-w-[240px]">
              {[
                withAccount ? (p.email || "Cuenta web") : "Sin cuenta web",
                dupCount > 1 ? `DNI repetido (${dupCount})` : null,
                incomplete ? "Datos incompletos" : null,
                p.suspended ? "Suspendido" : null,
                p.dietaryOrMedicalNotes ? "Nota médica" : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </TableCell>
        <TableCell className="tabular-nums font-mono text-xs">
          {p.dni || "—"}
        </TableCell>
        {showFamilyCol && (
          <TableCell className="text-xs text-muted-foreground max-w-[160px] truncate">
            {p.family || "Individual"}
          </TableCell>
        )}
        <TableCell className="tabular-nums text-xs">
          {p.phone || "—"}
        </TableCell>
        <TableCell className="text-xs text-muted-foreground max-w-[150px] truncate">
          {bp?.name || "—"}
        </TableCell>
        <TableCell className="tabular-nums text-xs text-muted-foreground whitespace-nowrap">
          {formatDobSafe(p.dob)}
          {age !== null ? ` (${age})` : ""}
        </TableCell>
        <TableCell className="text-right py-2">
          <div className="inline-flex items-center justify-end gap-0.5">
            {p.phone && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10"
                title="Abrir WhatsApp"
                onClick={() => handleWhatsApp(p.phone)}
              >
                <MessageCircle className="h-4 w-4" />
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              title="Ver ficha completa"
              onClick={() => setViewingPassenger(p)}
            >
              <Eye className="h-4 w-4" />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-8 w-8 p-0">
                  <span className="sr-only">Abrir menú</span>
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={() => setViewingPassenger(p)}>
                  <Eye className="mr-2 h-4 w-4" /> Ver ficha
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleEdit(p)}>
                  <Edit className="mr-2 h-4 w-4" /> Editar datos
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleToggleRetired(p)}>
                  <Award className="mr-2 h-4 w-4 text-indigo-600" />
                  {p.isRetired ? "Quitar marca jubilado" : "Marcar como jubilado"}
                </DropdownMenuItem>
                {role === "admin" && (
                  <DropdownMenuItem onClick={() => handleToggleSuspend(p)}>
                    {p.suspended ? (
                      <>
                        <ShieldCheck className="mr-2 h-4 w-4 text-emerald-600" />
                        Reactivar cuenta
                      </>
                    ) : (
                      <>
                        <ShieldOff className="mr-2 h-4 w-4 text-amber-600" />
                        Suspender cuenta
                      </>
                    )}
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    setPassengerToDelete(p);
                    setIsDeleteDialogOpen(true);
                  }}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="mr-2 h-4 w-4" /> Eliminar
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </TableCell>
      </TableRow>
    );
  };

  const activePagination =
    viewMode === "table" ? paginatedTable : paginatedFamilies;

  return (
    <>
      {/* Delete confirmation */}
      <AlertDialog
        open={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar pasajero?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Se eliminará permanentemente a{" "}
              <strong>{passengerToDelete?.fullName || "este pasajero"}</strong>
              {role === "admin" ? " y su acceso asociado" : ""}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPassengerToDelete(null)}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Rename Family Dialog */}
      <Dialog
        open={renameFamilyDialog.open}
        onOpenChange={(open) =>
          !renameFamilyDialog.saving &&
          setRenameFamilyDialog((prev) => ({ ...prev, open }))
        }
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Renombrar grupo familiar</DialogTitle>
            <DialogDescription>
              Se actualizará el nombre del grupo para todos sus integrantes.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3 space-y-2">
            <Label htmlFor="rename-family-input">Nuevo nombre del grupo</Label>
            <Input
              id="rename-family-input"
              value={renameFamilyDialog.newName}
              onChange={(e) =>
                setRenameFamilyDialog((prev) => ({
                  ...prev,
                  newName: e.target.value,
                }))
              }
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() =>
                setRenameFamilyDialog((prev) => ({ ...prev, open: false }))
              }
              disabled={renameFamilyDialog.saving}
            >
              Cancelar
            </Button>
            <Button
              onClick={handleConfirmFamilyRename}
              disabled={renameFamilyDialog.saving}
            >
              {renameFamilyDialog.saving && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Guardar nombre
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Passenger 360° Drawer (when flag ON) OR Classic Passenger Detail Modal (when flag OFF) */}
      {devFlags.passenger360Drawer ? (
        <Passenger360Drawer
          passenger={viewingPassenger}
          open={Boolean(viewingPassenger)}
          onOpenChange={(open) => {
            if (!open) setViewingPassenger(null);
          }}
          allPassengers={passengers}
          reservations={reservations360}
          tours={tours360}
          boardingPoints={boardingPoints}
          onSelectPassenger={(p) => setViewingPassenger(p)}
          onPassengerUpdated={(updated) => {
            setPassengers((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
            setViewingPassenger(updated);
          }}
        />
      ) : (
      <Dialog
        open={Boolean(viewingPassenger)}
        onOpenChange={(open) => {
          if (!open) setViewingPassenger(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {viewingPassenger && (() => {
            const bp = viewingPassenger.boardingPointId
              ? boardingPointMap.get(viewingPassenger.boardingPointId)
              : undefined;
            const age = calculateAgeSafe(viewingPassenger.dob);
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="text-xl font-headline flex items-center gap-2 flex-wrap">
                    <span>{viewingPassenger.fullName || "Sin nombre"}</span>
                    {viewingPassenger.isRetired && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 border border-indigo-500/25 rounded px-2 py-0.5">
                        <Award className="w-3 h-3" />
                        Jubilado/a
                      </span>
                    )}
                  </DialogTitle>
                  <DialogDescription className="tabular-nums">
                    DNI {viewingPassenger.dni || "Sin cargar"}
                    {viewingPassenger.nationality ? ` · ${viewingPassenger.nationality}` : ""}
                    {viewingPassenger.family
                      ? ` · ${viewingPassenger.family}`
                      : " · Pasajero individual"}
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-2 text-sm">
                  <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/25 p-3.5">
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Nacimiento / Edad
                      </p>
                      <p className="font-medium tabular-nums mt-0.5">
                        {formatDobSafe(viewingPassenger.dob)}
                        {age !== null ? ` (${age} años)` : ""}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Teléfono
                      </p>
                      <p className="font-medium tabular-nums mt-0.5">
                        {viewingPassenger.phone || "No informado"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Email
                      </p>
                      <p className="font-medium truncate mt-0.5">
                        {viewingPassenger.email || "Sin cuenta web"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Embarque habitual
                      </p>
                      <p className="font-medium truncate mt-0.5">
                        {bp?.name || "Sin asignar"}
                      </p>
                    </div>
                  </div>

                  {(viewingPassenger.city || viewingPassenger.province) && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <MapPin className="w-4 h-4 shrink-0" />
                      <span>
                        {[
                          viewingPassenger.street,
                          viewingPassenger.addressNumber,
                          viewingPassenger.city,
                          viewingPassenger.province,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                    </div>
                  )}

                  {(viewingPassenger.emergencyContactName ||
                    viewingPassenger.emergencyContactPhone) && (
                    <div className="rounded-lg border p-3 space-y-1">
                      <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-primary" />
                        Contacto de emergencia
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {[
                          viewingPassenger.emergencyContactName,
                          viewingPassenger.emergencyContactPhone,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  )}

                  {viewingPassenger.dietaryOrMedicalNotes && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 space-y-1">
                      <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                        <HeartPulse className="w-3.5 h-3.5" />
                        Notas médicas / alimentación
                      </p>
                      <p className="text-xs text-foreground">
                        {viewingPassenger.dietaryOrMedicalNotes}
                      </p>
                    </div>
                  )}

                  <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 border-t">
                    <span>
                      Estado:{" "}
                      <strong className="text-foreground">
                        {viewingPassenger.suspended ? "Suspendido" : "Activo"}
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      2FA:{" "}
                      <strong className="text-foreground">
                        {viewingPassenger.twoFactor?.enabled ? "Activado" : "No"}
                      </strong>
                    </span>
                    {viewingPassenger.lastLoginAt && (
                      <>
                        <span>·</span>
                        <span>
                          Último acceso:{" "}
                          {formatDobSafe(viewingPassenger.lastLoginAt)}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <DialogFooter className="flex flex-row items-center justify-between sm:justify-end gap-2">
                  {viewingPassenger.phone && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleWhatsApp(viewingPassenger.phone)}
                    >
                      <MessageCircle className="mr-2 h-4 w-4 text-emerald-600" />
                      WhatsApp
                    </Button>
                  )}
                  <Button
                    type="button"
                    onClick={() => {
                      const target = viewingPassenger;
                      setViewingPassenger(null);
                      handleEdit(target);
                    }}
                  >
                    <Edit className="mr-2 h-4 w-4" />
                    Editar pasajero
                  </Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
      )}

      {/* Passenger Create / Edit Form */}
      <PassengerForm
        isOpen={isFormOpen}
        onOpenChange={setIsFormOpen}
        onSave={handleSave}
        passenger={selectedPassenger}
        prefilledFamily={prefilledFamily}
        allPassengers={passengers}
        boardingPoints={boardingPoints}
      />

      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight font-headline">
              Gestión de Pasajeros
            </h2>
            <p className="text-sm text-muted-foreground">
              Buscá, filtrá y administrá fichas de pasajeros y grupos familiares con carga paginada rápida.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ExportMenuButton
              onExportExcel={handleExportExcel}
              onExportCsv={handleExportCsv}
              disabled={filteredPassengers.length === 0}
              size="default"
            />
            <Button onClick={handleCreate}>
              <PlusCircle className="mr-2 h-4 w-4" />
              Nuevo Pasajero
            </Button>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setQuickFilter("all")}
            className={cn(
              "text-left rounded-xl border bg-card p-4 transition-colors hover:border-primary/40",
              quickFilter === "all" && "border-primary ring-1 ring-primary/30"
            )}
          >
            <p className="text-xs font-medium text-muted-foreground">
              Total de pasajeros
            </p>
            <p className="text-2xl font-bold tabular-nums mt-1">
              {stats.total.toLocaleString("es-AR")}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
              {stats.familiesCount.toLocaleString("es-AR")} grupos ·{" "}
              {stats.retired.toLocaleString("es-AR")} jubilados
            </p>
          </button>

          <button
            type="button"
            onClick={() => setQuickFilter("incomplete")}
            className={cn(
              "text-left rounded-xl border bg-card p-4 transition-colors hover:border-primary/40",
              quickFilter === "incomplete" && "border-primary ring-1 ring-primary/30"
            )}
          >
            <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
              {stats.incomplete > 0 && (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              )}
              Datos incompletos
            </p>
            <p
              className={cn(
                "text-2xl font-bold tabular-nums mt-1",
                stats.incomplete > 0
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-foreground"
              )}
            >
              {stats.incomplete.toLocaleString("es-AR")}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Falta nombre, apellido, DNI, nacionalidad o provincia
            </p>
          </button>

          <button
            type="button"
            onClick={() => setQuickFilter("with_account")}
            className={cn(
              "text-left rounded-xl border bg-card p-4 transition-colors hover:border-primary/40",
              quickFilter === "with_account" && "border-primary ring-1 ring-primary/30"
            )}
          >
            <p className="text-xs font-medium text-muted-foreground">
              Con cuenta web
            </p>
            <p className="text-2xl font-bold tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
              {stats.withAccount.toLocaleString("es-AR")}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
              {stats.suspended} suspendidos · {stats.withMedicalNotes} con nota médica
            </p>
          </button>

          <button
            type="button"
            onClick={() => setQuickFilter("duplicates")}
            className={cn(
              "text-left rounded-xl border bg-card p-4 transition-colors hover:border-primary/40",
              quickFilter === "duplicates" && "border-primary ring-1 ring-primary/30"
            )}
          >
            <p className="text-xs font-medium text-muted-foreground">
              DNI duplicados
            </p>
            <p
              className={cn(
                "text-2xl font-bold tabular-nums mt-1",
                stats.duplicateDnis > 0
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-foreground"
              )}
            >
              {stats.duplicateDnis.toLocaleString("es-AR")}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Registros para unificar o revisar
            </p>
          </button>
        </div>

        {/* Search & Filters Toolbar */}
        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="flex flex-col lg:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar por nombre, DNI, teléfono, email, ciudad o familia..."
                  className="pl-9 pr-9"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
                {searchInput && (
                  <button
                    type="button"
                    aria-label="Limpiar búsqueda"
                    onClick={() => setSearchInput("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <Select
                  value={boardingPointFilter}
                  onValueChange={setBoardingPointFilter}
                >
                  <SelectTrigger className="w-full sm:w-[190px]">
                    <SelectValue placeholder="Embarque" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos los embarques</SelectItem>
                    <SelectItem value="none">Sin embarque</SelectItem>
                    {boardingPoints.map((bp) => (
                      <SelectItem key={bp.id} value={bp.id}>
                        {bp.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={sortBy}
                  onValueChange={(v) => setSortBy(v as PassengerSortBy)}
                >
                  <SelectTrigger className="w-full sm:w-[165px]">
                    <SelectValue placeholder="Ordenar" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="name_asc">Nombre (A–Z)</SelectItem>
                    <SelectItem value="name_desc">Nombre (Z–A)</SelectItem>
                    <SelectItem value="family_asc">Por familia</SelectItem>
                    <SelectItem value="dni_asc">Por DNI</SelectItem>
                  </SelectContent>
                </Select>

                <div className="inline-flex rounded-lg border bg-muted/40 p-0.5 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant={viewMode === "table" ? "secondary" : "ghost"}
                    className="h-8 px-2.5 text-xs"
                    onClick={() => setViewMode("table")}
                  >
                    <List className="w-3.5 h-3.5 mr-1.5" />
                    Tabla
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={viewMode === "families" ? "secondary" : "ghost"}
                    className="h-8 px-2.5 text-xs"
                    onClick={() => setViewMode("families")}
                  >
                    <Users className="w-3.5 h-3.5 mr-1.5" />
                    Familias
                  </Button>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {QUICK_FILTER_TABS.map((tab) => {
                const active = quickFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setQuickFilter(tab.key)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors",
                      active
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted/50 text-muted-foreground hover:text-foreground hover:bg-muted"
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}

              {(quickFilter !== "all" ||
                boardingPointFilter !== "all" ||
                searchInput) && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickFilter("all");
                    setBoardingPointFilter("all");
                    setSearchInput("");
                    setDebouncedSearch("");
                  }}
                  className="ml-auto text-xs text-primary hover:underline whitespace-nowrap px-2"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Main Data Surface */}
        <Card>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="flex items-center justify-center py-20 gap-2 text-muted-foreground">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
                <span className="text-sm">Cargando pasajeros...</span>
              </div>
            ) : filteredPassengers.length === 0 ? (
              <div className="py-16 text-center space-y-2 px-4">
                <p className="font-semibold text-foreground">
                  {passengers.length === 0
                    ? "No hay pasajeros registrados todavía"
                    : "No se encontraron pasajeros con estos filtros"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {passengers.length === 0
                    ? "Creá el primer pasajero con el botón superior."
                    : "Probá con otro nombre, DNI o limpiá los filtros activos."}
                </p>
              </div>
            ) : viewMode === "table" ? (
              <div className="w-full overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Pasajero</TableHead>
                      <TableHead>DNI</TableHead>
                      <TableHead>Familia</TableHead>
                      <TableHead>Teléfono</TableHead>
                      <TableHead>Embarque</TableHead>
                      <TableHead>Nacimiento</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedTable.items.map((p) =>
                      renderPassengerRow(p, true)
                    )}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="tabular-nums">
                    Mostrando grupos {paginatedFamilies.startIndex}–
                    {paginatedFamilies.endIndex} de{" "}
                    {paginatedFamilies.totalItems.toLocaleString("es-AR")}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="text-primary hover:underline"
                      onClick={() =>
                        setOpenFamilies(
                          paginatedFamilies.items.map((g) => g.familyName)
                        )
                      }
                    >
                      Expandir esta página
                    </button>
                    <span>·</span>
                    <button
                      type="button"
                      className="hover:underline"
                      onClick={() => setOpenFamilies([])}
                    >
                      Contraer todo
                    </button>
                  </div>
                </div>

                <Accordion
                  type="multiple"
                  className="w-full"
                  value={openFamilies}
                  onValueChange={setOpenFamilies}
                >
                  {paginatedFamilies.items.map((group) => (
                    <AccordionItem
                      value={group.familyName}
                      key={group.familyName}
                    >
                      <AccordionTrigger className="hover:no-underline py-3">
                        <div className="flex items-center justify-between w-full pr-3 gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-semibold text-sm truncate">
                              {group.familyName}
                            </span>
                            <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                              · {group.members.length}{" "}
                              {group.members.length === 1
                                ? "integrante"
                                : "integrantes"}
                            </span>
                          </div>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent>
                        <div className="space-y-3 pt-1">
                          {!group.isIndividualBucket && (
                            <div className="flex flex-wrap justify-end gap-2">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-8 text-xs"
                                onClick={() =>
                                  setRenameFamilyDialog({
                                    open: true,
                                    oldName: group.familyName,
                                    newName: group.familyName,
                                    saving: false,
                                  })
                                }
                              >
                                <Pencil className="mr-1.5 h-3.5 w-3.5" />
                                Renombrar grupo
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-8 text-xs"
                                onClick={() =>
                                  handleCreateInFamily(group.familyName)
                                }
                              >
                                <UserPlus className="mr-1.5 h-3.5 w-3.5" />
                                Añadir integrante
                              </Button>
                            </div>
                          )}
                          <div className="w-full overflow-x-auto rounded-lg border">
                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead>Pasajero</TableHead>
                                  <TableHead>DNI</TableHead>
                                  <TableHead>Teléfono</TableHead>
                                  <TableHead>Embarque</TableHead>
                                  <TableHead>Nacimiento</TableHead>
                                  <TableHead className="text-right">
                                    Acciones
                                  </TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {group.members.map((p) =>
                                  renderPassengerRow(p, false)
                                )}
                              </TableBody>
                            </Table>
                          </div>
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </div>
            )}

            {/* Pagination Footer */}
            {!isLoading && filteredPassengers.length > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t bg-muted/20 text-xs text-muted-foreground">
                <div className="flex items-center gap-3 tabular-nums">
                  <span>
                    Mostrando {activePagination.startIndex.toLocaleString("es-AR")}–
                    {activePagination.endIndex.toLocaleString("es-AR")} de{" "}
                    {activePagination.totalItems.toLocaleString("es-AR")}{" "}
                    {viewMode === "table" ? "pasajeros" : "grupos"}
                  </span>
                  {viewMode === "table" && (
                    <Select
                      value={String(pageSize)}
                      onValueChange={(v) => setPageSize(Number(v))}
                    >
                      <SelectTrigger className="h-8 w-[115px] text-xs bg-background">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="25">25 / página</SelectItem>
                        <SelectItem value="50">50 / página</SelectItem>
                        <SelectItem value="100">100 / página</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="tabular-nums">
                    Página {activePagination.currentPage} de{" "}
                    {activePagination.totalPages}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      disabled={activePagination.currentPage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      disabled={
                        activePagination.currentPage >=
                        activePagination.totalPages
                      }
                      onClick={() =>
                        setPage((p) =>
                          Math.min(activePagination.totalPages, p + 1)
                        )
                      }
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

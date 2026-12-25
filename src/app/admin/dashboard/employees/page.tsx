"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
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
} from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MoreHorizontal,
  Edit,
  Redo,
  Archive,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  MessageSquareWarning,
  Trash,
  UserPlus,
  Loader2,
  AlertTriangle,
  Search,
  MessageCircle,
  X,
  Sliders,
  Crown,
  UserCheck,
  Save,
} from "lucide-react";
import type {
  Employee,
  EmployeeAccessLevel,
  EmployeeTierPermissions,
  GeneralSettings,
  Passenger,
} from "@/lib/types";
import { useToast } from "@/hooks/use-toast";
import {
  getAllFromCollection_client,
  saveDocument,
  deleteDocument,
  getDocumentById,
} from "@/lib/firestore-services";
import { SearchableSelect } from "@/components/searchable-select";
import { cn } from "@/lib/utils";
import {
  type EmployeeStatusFilter,
  computeEmployeeStats,
  filterEmployeesList,
  formatDobSafe,
  normalizeDigits,
} from "@/lib/people-utils";
import {
  EMPLOYEE_TRIP_PERMISSION_ITEMS,
  getEmployeeAccessLevel,
  getEmployeeAccessLevelLabel,
  resolveEmployeeTierPermissions,
} from "@/lib/employee-permissions";
import { openExternalSafely } from "@/lib/flyers-utils";

type WarningState = {
  isOpen: boolean;
  employee: Employee | null;
  text: string;
};

type EditEmployeeState = {
  isOpen: boolean;
  employee: Employee | null;
  formData: Partial<Employee>;
};

type ConfirmActionState = {
  open: boolean;
  mode: "archive" | "revoke_active" | "revoke_archived";
  employee: Employee | null;
};

const STATUS_TABS: Array<{ key: EmployeeStatusFilter; label: string }> = [
  { key: "all", label: "Todos" },
  { key: "active", label: "Activos" },
  { key: "total", label: "Empleado Total" },
  { key: "common", label: "Empleado Común" },
  { key: "suspended", label: "Suspendidos" },
  { key: "with_2fa", label: "Con 2FA" },
  { key: "no_account", label: "Sin cuenta web" },
];

function AddEmployeeDialog({
  isOpen,
  onOpenChange,
  onPromote,
  onCreateManual,
  employees,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onPromote: (
    passenger: Passenger,
    fixedSalary: number,
    accessLevel: EmployeeAccessLevel
  ) => Promise<void>;
  onCreateManual: (data: Omit<Employee, "id">) => Promise<void>;
  employees: Employee[];
}) {
  const { toast } = useToast();
  const [tab, setTab] = useState<"promote" | "manual">("promote");
  const [passengers, setPassengers] = useState<Passenger[]>([]);
  const [loadingPassengers, setLoadingPassengers] = useState(false);
  const [passengersLoaded, setPassengersLoaded] = useState(false);

  const [selectedPassengerId, setSelectedPassengerId] = useState("");
  const [promoteSalary, setPromoteSalary] = useState("");
  const [promoteAccessLevel, setPromoteAccessLevel] =
    useState<EmployeeAccessLevel>("common");
  const [manualForm, setManualForm] = useState({
    name: "",
    dni: "",
    phone: "",
    email: "",
    fixedSalary: "",
    accessLevel: "common" as EmployeeAccessLevel,
  });
  const [isSaving, setIsSaving] = useState(false);

  // Lazy-load passengers ONLY when modal is opened
  useEffect(() => {
    if (!isOpen) return;
    setSelectedPassengerId("");
    setPromoteSalary("");
    setPromoteAccessLevel("common");
    setManualForm({
      name: "",
      dni: "",
      phone: "",
      email: "",
      fixedSalary: "",
      accessLevel: "common",
    });
    if (!passengersLoaded) {
      setLoadingPassengers(true);
      getAllFromCollection_client<Passenger>("passengers")
        .then((data) => {
          setPassengers(data);
          setPassengersLoaded(true);
        })
        .catch(() => {
          toast({
            title: "Error al cargar pasajeros",
            variant: "destructive",
          });
        })
        .finally(() => setLoadingPassengers(false));
    }
  }, [isOpen, passengersLoaded, toast]);

  const passengerOptions = useMemo(() => {
    if (!isOpen) return [];
    const employeeDnis = new Set(
      employees.map((e) => normalizeDigits(e.dni)).filter(Boolean)
    );
    return passengers
      .filter((p) => {
        const dniKey = normalizeDigits(p.dni);
        return !dniKey || !employeeDnis.has(dniKey);
      })
      .map((p) => ({
        value: p.id,
        label: `${p.fullName || "Sin nombre"} (${p.dni || "Sin DNI"})`,
        keywords: [p.dni || "", p.email || "", p.phone || ""].filter(Boolean),
      }));
  }, [passengers, employees, isOpen]);

  const handlePromoteSubmit = async () => {
    if (!selectedPassengerId) {
      toast({
        title: "Seleccioná un pasajero",
        description: "Buscá y elegí un pasajero para promoverlo.",
        variant: "destructive",
      });
      return;
    }
    const target = passengers.find((p) => p.id === selectedPassengerId);
    if (!target) return;
    setIsSaving(true);
    try {
      await onPromote(target, Number(promoteSalary) || 0, promoteAccessLevel);
      onOpenChange(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleManualSubmit = async () => {
    if (!manualForm.name.trim() || !manualForm.dni.trim()) {
      toast({
        title: "Datos incompletos",
        description: "Nombre y DNI son obligatorios.",
        variant: "destructive",
      });
      return;
    }
    setIsSaving(true);
    try {
      await onCreateManual({
        name: manualForm.name.trim(),
        dni: manualForm.dni.trim(),
        phone: manualForm.phone.trim(),
        email: manualForm.email.trim() || undefined,
        fixedSalary: Number(manualForm.fixedSalary) || 0,
        accessLevel: manualForm.accessLevel,
      });
      onOpenChange(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(o) => !isSaving && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Nuevo Empleado</DialogTitle>
          <DialogDescription>
            Promové un pasajero ya registrado o creá un perfil de empleado directamente.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v as "promote" | "manual")}
          className="pt-2"
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="promote">Promover pasajero</TabsTrigger>
            <TabsTrigger value="manual">Alta manual</TabsTrigger>
          </TabsList>

          <TabsContent value="promote" className="space-y-4 pt-4">
            <div className="space-y-1.5">
              <Label>Buscar pasajero por nombre o DNI</Label>
              {loadingPassengers ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground h-10 px-3 border rounded-md">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Cargando lista de pasajeros...
                </div>
              ) : (
                <SearchableSelect
                  options={passengerOptions}
                  value={selectedPassengerId}
                  onChange={setSelectedPassengerId}
                  placeholder="Escribí nombre o DNI..."
                />
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="promote-tier">Tipo de empleado</Label>
                <Select
                  value={promoteAccessLevel}
                  onValueChange={(v) =>
                    setPromoteAccessLevel(v as EmployeeAccessLevel)
                  }
                >
                  <SelectTrigger id="promote-tier">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="common">Empleado Común</SelectItem>
                    <SelectItem value="total">Empleado Total</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="promote-salary">Sueldo fijo mensual (Opcional)</Label>
                <Input
                  id="promote-salary"
                  type="number"
                  min={0}
                  placeholder="Ej: 450000"
                  value={promoteSalary}
                  onChange={(e) => setPromoteSalary(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter className="pt-2">
              <Button
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isSaving}
              >
                Cancelar
              </Button>
              <Button
                onClick={handlePromoteSubmit}
                disabled={!selectedPassengerId || isSaving}
              >
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Convertir en empleado
              </Button>
            </DialogFooter>
          </TabsContent>

          <TabsContent value="manual" className="space-y-3 pt-4">
            <div className="space-y-1.5">
              <Label htmlFor="emp-manual-name">Nombre completo *</Label>
              <Input
                id="emp-manual-name"
                value={manualForm.name}
                onChange={(e) =>
                  setManualForm((p) => ({ ...p, name: e.target.value }))
                }
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="emp-manual-dni">DNI *</Label>
                <Input
                  id="emp-manual-dni"
                  value={manualForm.dni}
                  onChange={(e) =>
                    setManualForm((p) => ({ ...p, dni: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="emp-manual-phone">Teléfono</Label>
                <Input
                  id="emp-manual-phone"
                  value={manualForm.phone}
                  onChange={(e) =>
                    setManualForm((p) => ({ ...p, phone: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="emp-manual-email">Email</Label>
                <Input
                  id="emp-manual-email"
                  type="email"
                  value={manualForm.email}
                  onChange={(e) =>
                    setManualForm((p) => ({ ...p, email: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="emp-manual-salary">Sueldo fijo</Label>
                <Input
                  id="emp-manual-salary"
                  type="number"
                  min={0}
                  value={manualForm.fixedSalary}
                  onChange={(e) =>
                    setManualForm((p) => ({ ...p, fixedSalary: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-manual-tier">Tipo de empleado</Label>
              <Select
                value={manualForm.accessLevel}
                onValueChange={(v) =>
                  setManualForm((p) => ({
                    ...p,
                    accessLevel: v as EmployeeAccessLevel,
                  }))
                }
              >
                <SelectTrigger id="emp-manual-tier">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="common">Empleado Común</SelectItem>
                  <SelectItem value="total">Empleado Total</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter className="pt-2">
              <Button
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isSaving}
              >
                Cancelar
              </Button>
              <Button onClick={handleManualSubmit} disabled={isSaving}>
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Crear empleado
              </Button>
            </DialogFooter>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

export default function EmployeesPage() {
  const { toast } = useToast();

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [exEmployees, setExEmployees] = useState<Employee[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<EmployeeStatusFilter>("all");
  const [archiveSearch, setArchiveSearch] = useState("");

  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [warningState, setWarningState] = useState<WarningState>({
    isOpen: false,
    employee: null,
    text: "",
  });
  const [editState, setEditState] = useState<EditEmployeeState>({
    isOpen: false,
    employee: null,
    formData: {},
  });
  const [confirmAction, setConfirmAction] = useState<ConfirmActionState>({
    open: false,
    mode: "archive",
    employee: null,
  });

  const [isPermissionsOpen, setIsPermissionsOpen] = useState(false);
  const [savingPermissions, setSavingPermissions] = useState(false);
  const [tierPermissions, setTierPermissions] = useState<{
    common: EmployeeTierPermissions;
    total: EmployeeTierPermissions;
  }>(() => resolveEmployeeTierPermissions(null));

  const fetchData = useCallback(async () => {
    try {
      const [employeesData, exEmployeesData, generalSettings] = await Promise.all([
        getAllFromCollection_client<Employee>("employees"),
        getAllFromCollection_client<Employee>("ex_employees"),
        getDocumentById<GeneralSettings>("settings", "general"),
      ]);
      setEmployees(employeesData);
      setExEmployees(exEmployeesData);
      setTierPermissions(
        resolveEmployeeTierPermissions(generalSettings?.employeeTierPermissions)
      );
    } catch (error) {
      console.error("Error cargando empleados:", error);
      toast({
        title: "Error al cargar empleados",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const stats = useMemo(
    () => computeEmployeeStats(employees, exEmployees),
    [employees, exEmployees]
  );

  const filteredEmployees = useMemo(
    () => filterEmployeesList(employees, searchQuery, statusFilter),
    [employees, searchQuery, statusFilter]
  );

  const filteredArchived = useMemo(() => {
    const q = archiveSearch.trim().toLowerCase();
    if (!q) return exEmployees;
    return exEmployees.filter(
      (e) =>
        String(e.name || "").toLowerCase().includes(q) ||
        String(e.dni || "").toLowerCase().includes(q) ||
        String(e.warning || "").toLowerCase().includes(q)
    );
  }, [exEmployees, archiveSearch]);

  const handlePromotePassenger = async (
    passenger: Passenger,
    fixedSalary: number,
    accessLevel: EmployeeAccessLevel
  ) => {
    try {
      const newEmployeeData: Omit<Employee, "id"> = {
        name: passenger.fullName,
        dni: passenger.dni,
        phone: passenger.phone || "",
        email: passenger.email,
        username: passenger.username,
        fixedSalary,
        accessLevel,
      };
      const employeeId = passenger.id.startsWith("P-") ? undefined : passenger.id;
      await saveDocument("employees", newEmployeeData, employeeId);
      await fetchData();
      toast({
        title: "Empleado creado",
        description: `${passenger.fullName} ahora es ${getEmployeeAccessLevelLabel(accessLevel)}.`,
      });
    } catch (error) {
      console.error("Error promoting passenger:", error);
      toast({
        title: "Error",
        description: "No se pudo convertir al pasajero en empleado.",
        variant: "destructive",
      });
    }
  };

  const handleCreateManualEmployee = async (data: Omit<Employee, "id">) => {
    try {
      await saveDocument("employees", data);
      await fetchData();
      toast({
        title: "Empleado registrado",
        description: `${data.name} fue agregado al equipo.`,
      });
    } catch (error) {
      console.error("Error creating employee:", error);
      toast({
        title: "Error",
        description: "No se pudo crear el perfil de empleado.",
        variant: "destructive",
      });
    }
  };

  const handleToggleAccessLevel = async (employee: Employee) => {
    const current = getEmployeeAccessLevel(employee);
    const nextLevel: EmployeeAccessLevel = current === "total" ? "common" : "total";
    try {
      await saveDocument(
        "employees",
        {
          ...employee,
          accessLevel: nextLevel,
        },
        employee.id
      );
      setEmployees((prev) =>
        prev.map((e) =>
          e.id === employee.id ? { ...e, accessLevel: nextLevel } : e
        )
      );
      toast({
        title: `Nivel cambiado a ${getEmployeeAccessLevelLabel(nextLevel)}`,
        description: `${employee.name} ahora tiene permisos de ${getEmployeeAccessLevelLabel(nextLevel)}.`,
      });
    } catch {
      toast({
        title: "No se pudo cambiar el tipo de empleado",
        variant: "destructive",
      });
    }
  };

  const handleSaveTierPermissions = async () => {
    setSavingPermissions(true);
    try {
      const existing =
        (await getDocumentById<GeneralSettings>("settings", "general")) || {};
      const updatedSettings: GeneralSettings = {
        ...existing,
        employeeTierPermissions: {
          common: tierPermissions.common,
          total: tierPermissions.total,
          updatedAt: new Date().toISOString(),
        },
      };
      await saveDocument("settings", updatedSettings, "general");
      try {
        localStorage.setItem(
          "ytl_general_settings",
          JSON.stringify(updatedSettings)
        );
        window.dispatchEvent(new Event("storage"));
      } catch {}
      toast({
        title: "Permisos guardados",
        description:
          "Las limitaciones para Empleado Común y Empleado Total ya están activas.",
      });
      setIsPermissionsOpen(false);
    } catch (error) {
      console.error("Error saving tier permissions:", error);
      toast({
        title: "Error al guardar permisos",
        description: "No se pudieron guardar las limitaciones de empleados.",
        variant: "destructive",
      });
    } finally {
      setSavingPermissions(false);
    }
  };

  const handleToggleSuspend = async (employee: Employee) => {
    const nextSuspended = !employee.suspended;
    try {
      await saveDocument(
        "employees",
        {
          ...employee,
          suspended: nextSuspended,
          suspendedReason: nextSuspended ? "Suspendido desde gestión de empleados" : "",
        },
        employee.id
      );
      setEmployees((prev) =>
        prev.map((e) =>
          e.id === employee.id ? { ...e, suspended: nextSuspended } : e
        )
      );
      toast({
        title: nextSuspended ? "Acceso suspendido" : "Acceso reactivado",
        description: `${employee.name} fue actualizado.`,
      });
    } catch {
      toast({ title: "No se pudo actualizar el estado", variant: "destructive" });
    }
  };

  const handleExecuteConfirmAction = async () => {
    const { mode, employee } = confirmAction;
    setConfirmAction({ open: false, mode: "archive", employee: null });
    if (!employee) return;

    try {
      if (mode === "archive") {
        const employeeInDb = await getDocumentById<Employee>(
          "employees",
          employee.id
        );
        if (!employeeInDb) {
          toast({
            title: "Error",
            description: "No se encontró el empleado para archivar.",
            variant: "destructive",
          });
          return;
        }
        await saveDocument("ex_employees", employeeInDb, employeeInDb.id);
        await deleteDocument("employees", employeeInDb.id);
        await fetchData();
        toast({
          title: "Empleado archivado",
          description: `${employee.name} fue movido a ex-empleados.`,
        });
      } else {
        const fromArchive = mode === "revoke_archived";
        await deleteDocument(fromArchive ? "ex_employees" : "employees", employee.id);
        await fetchData();
        toast({
          title: "Rol de empleado revocado",
          description:
            "Se eliminó el perfil de empleado. Si tenía perfil de pasajero, permanece intacto.",
        });
      }
    } catch (error) {
      console.error("Error executing employee action:", error);
      toast({
        title: "Error al procesar acción",
        variant: "destructive",
      });
    }
  };

  const handleReactivate = async (employeeToReactivate: Employee) => {
    await saveDocument(
      "employees",
      employeeToReactivate,
      employeeToReactivate.id
    );
    await deleteDocument("ex_employees", employeeToReactivate.id);
    await fetchData();
    toast({
      title: "Empleado reactivado",
      description: `${employeeToReactivate.name} volvió a la lista de activos.`,
    });
  };

  const handleSaveWarning = async () => {
    if (!warningState.employee) return;
    await saveDocument(
      "ex_employees",
      { ...warningState.employee, warning: warningState.text.trim() },
      warningState.employee.id
    );
    await fetchData();
    toast({ title: "Advertencia guardada" });
    setWarningState({ isOpen: false, employee: null, text: "" });
  };

  const handleRemoveWarning = async (employeeId: string) => {
    const employee = exEmployees.find((e) => e.id === employeeId);
    if (!employee) return;
    const { warning: _ignored, ...employeeWithoutWarning } = employee;
    await saveDocument("ex_employees", employeeWithoutWarning, employeeId);
    await fetchData();
    toast({ title: "Advertencia eliminada" });
  };

  const handleSaveEdit = async () => {
    if (!editState.employee) return;
    if (!String(editState.formData.name || "").trim()) {
      toast({
        title: "Nombre obligatorio",
        variant: "destructive",
      });
      return;
    }
    try {
      const dataToSave = {
        ...editState.employee,
        ...editState.formData,
        name: String(editState.formData.name || "").trim(),
        dni: String(editState.formData.dni || "").trim(),
        phone: String(editState.formData.phone || "").trim(),
        email: String(editState.formData.email || "").trim() || undefined,
        fixedSalary: Number(editState.formData.fixedSalary) || 0,
        accessLevel: getEmployeeAccessLevel(editState.formData as Employee),
      };
      await saveDocument("employees", dataToSave, editState.employee.id);
      await fetchData();
      toast({
        title: "Empleado actualizado",
        description: "Los cambios se guardaron correctamente.",
      });
      setEditState({ isOpen: false, employee: null, formData: {} });
    } catch {
      toast({
        title: "Error al guardar cambios",
        variant: "destructive",
      });
    }
  };

  const handleWhatsApp = (phone?: string) => {
    const digits = normalizeDigits(phone);
    if (!digits) {
      toast({ title: "Este empleado no tiene teléfono cargado" });
      return;
    }
    openExternalSafely(`https://wa.me/${digits}`);
  };

  return (
    <div className="space-y-6">
      <AddEmployeeDialog
        isOpen={isAddDialogOpen}
        onOpenChange={setIsAddDialogOpen}
        onPromote={handlePromotePassenger}
        onCreateManual={handleCreateManualEmployee}
        employees={employees}
      />

      {/* Confirmation AlertDialog */}
      <AlertDialog
        open={confirmAction.open}
        onOpenChange={(open) =>
          !open && setConfirmAction({ open: false, mode: "archive", employee: null })
        }
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction.mode === "archive"
                ? "¿Archivar empleado?"
                : "¿Revocar rol de empleado?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction.mode === "archive" ? (
                <>
                  <strong>{confirmAction.employee?.name}</strong> pasará a la lista
                  de ex-empleados y perderá acceso al panel. Podrás reactivarlo más
                  adelante.
                </>
              ) : (
                <>
                  Se eliminará permanentemente el perfil de empleado de{" "}
                  <strong>{confirmAction.employee?.name}</strong>. Su perfil de
                  pasajero (si existe) no se verá afectado.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleExecuteConfirmAction}
              className={
                confirmAction.mode === "archive"
                  ? "bg-amber-600 text-white hover:bg-amber-700"
                  : "bg-destructive text-destructive-foreground hover:bg-destructive/90"
              }
            >
              {confirmAction.mode === "archive" ? "Archivar" : "Revocar rol"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Archived Employees Dialog */}
      <Dialog open={isArchiveOpen} onOpenChange={setIsArchiveOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Empleados Archivados ({exEmployees.length})</DialogTitle>
            <DialogDescription>
              Historial de ex-empleados, notas de recontratación y reactivación rápida.
            </DialogDescription>
          </DialogHeader>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar ex-empleado por nombre, DNI o advertencia..."
              className="pl-9"
              value={archiveSearch}
              onChange={(e) => setArchiveSearch(e.target.value)}
            />
          </div>
          <ScrollArea className="max-h-[55vh]">
            <div className="pr-3">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nombre</TableHead>
                    <TableHead>DNI</TableHead>
                    <TableHead>Advertencia / Nota</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredArchived.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={4}
                        className="h-24 text-center text-muted-foreground"
                      >
                        No hay empleados archivados que coincidan.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredArchived.map((employee) => (
                      <TableRow key={employee.id}>
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-2">
                            {employee.warning && (
                              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                            )}
                            <span>{employee.name}</span>
                          </div>
                        </TableCell>
                        <TableCell className="tabular-nums font-mono text-xs">
                          {employee.dni || "—"}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground max-w-xs truncate">
                          {employee.warning || "Sin notas"}
                        </TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" className="h-8 w-8 p-0">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onClick={() => handleReactivate(employee)}
                              >
                                <Redo className="mr-2 h-4 w-4" />
                                Reactivar
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() =>
                                  setWarningState({
                                    isOpen: true,
                                    employee,
                                    text: employee.warning || "",
                                  })
                                }
                              >
                                <MessageSquareWarning className="mr-2 h-4 w-4" />
                                Añadir / editar advertencia
                              </DropdownMenuItem>
                              {employee.warning && (
                                <DropdownMenuItem
                                  onClick={() => handleRemoveWarning(employee.id)}
                                  className="text-amber-600"
                                >
                                  <Trash className="mr-2 h-4 w-4" />
                                  Eliminar advertencia
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() =>
                                  setConfirmAction({
                                    open: true,
                                    mode: "revoke_archived",
                                    employee,
                                  })
                                }
                                className="text-destructive focus:text-destructive"
                              >
                                <ShieldAlert className="mr-2 h-4 w-4" />
                                Eliminar definitivamente
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </ScrollArea>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsArchiveOpen(false)}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Warning Dialog */}
      <Dialog
        open={warningState.isOpen}
        onOpenChange={(open) =>
          !open && setWarningState({ isOpen: false, employee: null, text: "" })
        }
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Advertencia para {warningState.employee?.name}</DialogTitle>
            <DialogDescription>
              Anotá un recordatorio interno en caso de evaluar una futura recontratación.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3">
            <Textarea
              value={warningState.text}
              onChange={(e) =>
                setWarningState((prev) => ({ ...prev, text: e.target.value }))
              }
              placeholder="Ej: No recontratar por ausencias injustificadas."
              className="h-28"
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() =>
                setWarningState({ isOpen: false, employee: null, text: "" })
              }
            >
              Cancelar
            </Button>
            <Button onClick={handleSaveWarning}>Guardar advertencia</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Employee Dialog */}
      <Dialog
        open={editState.isOpen}
        onOpenChange={(open) =>
          setEditState((prev) => ({ ...prev, isOpen: open }))
        }
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Editar Empleado</DialogTitle>
            <DialogDescription>
              Actualizá los datos laborales y el estado de acceso de{" "}
              {editState.employee?.name}.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3 space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="edit-emp-name">Nombre completo</Label>
              <Input
                id="edit-emp-name"
                value={editState.formData.name || ""}
                onChange={(e) =>
                  setEditState((p) => ({
                    ...p,
                    formData: { ...p.formData, name: e.target.value },
                  }))
                }
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-emp-dni">DNI</Label>
                <Input
                  id="edit-emp-dni"
                  value={editState.formData.dni || ""}
                  onChange={(e) =>
                    setEditState((p) => ({
                      ...p,
                      formData: { ...p.formData, dni: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-emp-phone">Teléfono</Label>
                <Input
                  id="edit-emp-phone"
                  value={editState.formData.phone || ""}
                  onChange={(e) =>
                    setEditState((p) => ({
                      ...p,
                      formData: { ...p.formData, phone: e.target.value },
                    }))
                  }
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-emp-email">Email</Label>
                <Input
                  id="edit-emp-email"
                  type="email"
                  value={editState.formData.email || ""}
                  onChange={(e) =>
                    setEditState((p) => ({
                      ...p,
                      formData: { ...p.formData, email: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-emp-salary">Sueldo fijo ($)</Label>
                <Input
                  id="edit-emp-salary"
                  type="number"
                  min={0}
                  value={editState.formData.fixedSalary ?? ""}
                  onChange={(e) =>
                    setEditState((p) => ({
                      ...p,
                      formData: {
                        ...p.formData,
                        fixedSalary: Number(e.target.value) || 0,
                      },
                    }))
                  }
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-emp-tier">Tipo de empleado</Label>
              <Select
                value={getEmployeeAccessLevel(editState.formData as Employee)}
                onValueChange={(v) =>
                  setEditState((p) => ({
                    ...p,
                    formData: {
                      ...p.formData,
                      accessLevel: v as EmployeeAccessLevel,
                    },
                  }))
                }
              >
                <SelectTrigger id="edit-emp-tier">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="common">Empleado Común</SelectItem>
                  <SelectItem value="total">Empleado Total</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Determina qué acciones de viajes puede realizar según las reglas configuradas.
              </p>
            </div>

            <div className="rounded-lg border bg-muted/30 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <Label
                    htmlFor="edit-emp-suspended"
                    className="text-sm font-medium cursor-pointer"
                  >
                    Suspender acceso al panel
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Bloquea temporalmente el inicio de sesión sin archivar al empleado.
                  </p>
                </div>
                <Switch
                  id="edit-emp-suspended"
                  checked={Boolean(editState.formData.suspended)}
                  onCheckedChange={(checked) =>
                    setEditState((p) => ({
                      ...p,
                      formData: { ...p.formData, suspended: checked },
                    }))
                  }
                />
              </div>
              {editState.formData.suspended && (
                <Input
                  placeholder="Motivo de la suspensión (opcional)"
                  value={editState.formData.suspendedReason || ""}
                  onChange={(e) =>
                    setEditState((p) => ({
                      ...p,
                      formData: { ...p.formData, suspendedReason: e.target.value },
                    }))
                  }
                />
              )}
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() =>
                setEditState((prev) => ({ ...prev, isOpen: false }))
              }
            >
              Cancelar
            </Button>
            <Button onClick={handleSaveEdit}>Guardar cambios</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Employee Tier Permissions Dialog */}
      <Dialog
        open={isPermissionsOpen}
        onOpenChange={(open) => !savingPermissions && setIsPermissionsOpen(open)}
      >
        <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sliders className="w-5 h-5 text-primary" />
              Limitaciones al Crear y Editar Viajes
            </DialogTitle>
            <DialogDescription>
              Todos los empleados pueden ver, crear y editar viajes como siempre. Acá definís qué secciones u opciones dentro de cada viaje puede modificar un{" "}
              <strong>Empleado Común</strong> y un{" "}
              <strong>Empleado Total</strong>. Los cambios se aplican al instante.
            </DialogDescription>
          </DialogHeader>

          <div className="overflow-y-auto pr-1 py-2 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(["common", "total"] as const).map((tier) => {
                const isTotal = tier === "total";
                const perms = tierPermissions[tier];
                return (
                  <div
                    key={tier}
                    className={cn(
                      "rounded-xl border p-4 space-y-3",
                      isTotal
                        ? "border-primary/40 bg-primary/5"
                        : "border-border bg-muted/20"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/60">
                      <div className="flex items-center gap-2">
                        {isTotal ? (
                          <Crown className="w-4 h-4 text-primary" />
                        ) : (
                          <UserCheck className="w-4 h-4 text-muted-foreground" />
                        )}
                        <div>
                          <h4 className="text-sm font-bold text-foreground">
                            {isTotal ? "Empleado Total" : "Empleado Común"}
                          </h4>
                          <p className="text-[11px] text-muted-foreground">
                            {isTotal
                              ? "Puede crear/editar viajes con los controles habilitados abajo"
                              : "Puede crear/editar viajes con limitaciones en secciones sensibles"}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      {EMPLOYEE_TRIP_PERMISSION_ITEMS.map((item) => (
                        <div
                          key={`${tier}-${item.key}`}
                          className="flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <Label
                              htmlFor={`perm-${tier}-${item.key}`}
                              className="text-xs font-semibold text-foreground cursor-pointer block"
                            >
                              {item.label}
                            </Label>
                            <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                              {item.description}
                            </p>
                          </div>
                          <Switch
                            id={`perm-${tier}-${item.key}`}
                            checked={Boolean(perms[item.key])}
                            onCheckedChange={(checked) =>
                              setTierPermissions((prev) => ({
                                ...prev,
                                [tier]: {
                                  ...prev[tier],
                                  [item.key]: checked,
                                },
                              }))
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <DialogFooter className="pt-3 border-t">
            <Button
              variant="outline"
              onClick={() => setIsPermissionsOpen(false)}
              disabled={savingPermissions}
            >
              Cancelar
            </Button>
            <Button
              onClick={handleSaveTierPermissions}
              disabled={savingPermissions}
            >
              {savingPermissions ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-2 h-4 w-4" />
              )}
              Guardar permisos
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight font-headline">
            Gestión de Empleados
          </h2>
          <p className="text-sm text-muted-foreground">
            Administrá el equipo activo, tipos de empleado (Común / Total), permisos de viajes y sueldos.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="outline"
            onClick={() => setIsPermissionsOpen(true)}
          >
            <Sliders className="mr-2 h-4 w-4 text-primary" />
            Permisos (Común / Total)
          </Button>
          <Button variant="outline" onClick={() => setIsArchiveOpen(true)}>
            <Archive className="mr-2 h-4 w-4" />
            Archivados ({exEmployees.length})
          </Button>
          <Button onClick={() => setIsAddDialogOpen(true)}>
            <UserPlus className="mr-2 h-4 w-4" />
            Nuevo Empleado
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter("active")}
          className={cn(
            "text-left rounded-xl border bg-card p-4 transition-colors hover:border-primary/40",
            statusFilter === "active" && "border-primary ring-1 ring-primary/30"
          )}
        >
          <p className="text-xs font-medium text-muted-foreground">
            Equipo activo
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1">
            {stats.active - stats.suspended}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
            {stats.active} totales · {stats.suspended} suspendidos
          </p>
        </button>

        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            Masa salarial fija
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1 text-primary">
            ${stats.totalPayroll.toLocaleString("es-AR")}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Suma mensual configurada
          </p>
        </div>

        <button
          type="button"
          onClick={() => setStatusFilter("with_2fa")}
          className={cn(
            "text-left rounded-xl border bg-card p-4 transition-colors hover:border-primary/40",
            statusFilter === "with_2fa" && "border-primary ring-1 ring-primary/30"
          )}
        >
          <p className="text-xs font-medium text-muted-foreground">
            Seguridad 2FA
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
            {stats.with2FA}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
            {stats.withoutAccount} sin cuenta web vinculada
          </p>
        </button>

        <button
          type="button"
          onClick={() => setIsArchiveOpen(true)}
          className="text-left rounded-xl border bg-card p-4 transition-colors hover:border-primary/40"
        >
          <p className="text-xs font-medium text-muted-foreground">
            Ex-empleados
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1">
            {stats.archived}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
            {stats.withWarnings}{" "}
            {stats.withWarnings === 1 ? "con advertencia" : "con advertencias"}
          </p>
        </button>
      </div>

      {/* Search & Status Filters */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar empleado por nombre, DNI, email o teléfono..."
              className="pl-9 pr-9"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors",
                  statusFilter === tab.key
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted/50 text-muted-foreground hover:text-foreground hover:bg-muted"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Employees Table */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center py-16 gap-2 text-muted-foreground">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <span className="text-sm">Cargando empleados...</span>
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <Table>
                <TableHeader>
                    <TableRow>
                      <TableHead>Empleado</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>DNI</TableHead>
                      <TableHead>Teléfono</TableHead>
                      <TableHead>Acceso y seguridad</TableHead>
                      <TableHead className="text-right">Sueldo fijo</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredEmployees.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={7}
                          className="h-24 text-center text-muted-foreground"
                        >
                          {employees.length === 0
                            ? "No hay empleados registrados."
                            : "Ningún empleado coincide con el filtro."}
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredEmployees.map((employee) => {
                        const tier = getEmployeeAccessLevel(employee);
                        const isTotal = tier === "total";
                        return (
                        <TableRow
                          key={employee.id}
                          className={cn(employee.suspended && "opacity-65")}
                        >
                          <TableCell className="py-3">
                            <div className="min-w-0">
                              <p className="font-medium text-foreground">
                                {employee.name || "Sin nombre"}
                              </p>
                              {employee.suspended && (
                                <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                                  Acceso suspendido
                                  {employee.suspendedReason
                                    ? ` · ${employee.suspendedReason}`
                                    : ""}
                                </p>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold border whitespace-nowrap",
                                isTotal
                                  ? "bg-primary/10 text-primary border-primary/30"
                                  : "bg-muted text-muted-foreground border-border"
                              )}
                            >
                              {isTotal ? (
                                <Crown className="w-3 h-3" />
                              ) : (
                                <UserCheck className="w-3 h-3" />
                              )}
                              {isTotal ? "Total" : "Común"}
                            </span>
                          </TableCell>
                          <TableCell className="tabular-nums font-mono text-xs">
                            {employee.dni || "—"}
                          </TableCell>
                        <TableCell className="tabular-nums text-xs">
                          {employee.phone || "—"}
                        </TableCell>
                        <TableCell>
                          <div className="text-xs">
                            <p
                              className={cn(
                                employee.email
                                  ? "text-foreground"
                                  : "text-amber-600 dark:text-amber-400 font-medium"
                              )}
                            >
                              {employee.email || "Pendiente de registro web"}
                            </p>
                            <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
                              {[
                                employee.twoFactor?.enabled
                                  ? "2FA activo"
                                  : "Sin 2FA",
                                employee.lastLoginAt
                                  ? `Últ. ingreso ${formatDobSafe(employee.lastLoginAt)}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
                          ${(Number(employee.fixedSalary) || 0).toLocaleString("es-AR")}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center justify-end gap-0.5">
                            {employee.phone && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10"
                                title="Abrir WhatsApp"
                                onClick={() => handleWhatsApp(employee.phone)}
                              >
                                <MessageCircle className="h-4 w-4" />
                              </Button>
                            )}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" className="h-8 w-8 p-0">
                                  <span className="sr-only">Abrir menú</span>
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-52">
                                <DropdownMenuItem
                                  onClick={() =>
                                    setEditState({
                                      isOpen: true,
                                      employee,
                                      formData: { ...employee },
                                    })
                                  }
                                >
                                  <Edit className="mr-2 h-4 w-4" />
                                  Editar datos
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleToggleAccessLevel(employee)}
                                >
                                  {isTotal ? (
                                    <>
                                      <UserCheck className="mr-2 h-4 w-4 text-muted-foreground" />
                                      Cambiar a Empleado Común
                                    </>
                                  ) : (
                                    <>
                                      <Crown className="mr-2 h-4 w-4 text-primary" />
                                      Cambiar a Empleado Total
                                    </>
                                  )}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleToggleSuspend(employee)}
                                >
                                  {employee.suspended ? (
                                    <>
                                      <ShieldCheck className="mr-2 h-4 w-4 text-emerald-600" />
                                      Reactivar acceso
                                    </>
                                  ) : (
                                    <>
                                      <ShieldOff className="mr-2 h-4 w-4 text-amber-600" />
                                      Suspender acceso
                                    </>
                                  )}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() =>
                                    setConfirmAction({
                                      open: true,
                                      mode: "archive",
                                      employee,
                                    })
                                  }
                                  className="text-amber-600 focus:text-amber-600"
                                >
                                  <Archive className="mr-2 h-4 w-4" />
                                  Archivar empleado
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() =>
                                    setConfirmAction({
                                      open: true,
                                      mode: "revoke_active",
                                      employee,
                                    })
                                  }
                                  className="text-destructive focus:text-destructive"
                                >
                                  <ShieldAlert className="mr-2 h-4 w-4" />
                                  Revocar rol
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                        );
                      })
                    )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

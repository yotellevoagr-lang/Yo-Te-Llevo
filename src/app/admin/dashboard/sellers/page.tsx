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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  PlusCircle,
  MoreHorizontal,
  Edit,
  Trash2,
  InfinityIcon,
  Save,
  Settings,
  Search,
  MessageCircle,
  Eye,
  Loader2,
  X,
  Calculator,
} from "lucide-react";
import type {
  Seller,
  CommissionRule,
  CommissionSettings,
  Reservation,
} from "@/lib/types";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { Switch } from "@/components/ui/switch";
import {
  getAllFromCollection_client,
  getDocumentById,
  saveDocument,
  deleteDocument,
  saveCommissionSettings,
} from "@/lib/firestore-services";
import { cn } from "@/lib/utils";
import {
  type SellerFilter,
  type SellerMetrics,
  type SellerSortBy,
  computeSellerMetrics,
  filterAndSortSellerMetrics,
  normalizeDigits,
  resolveCommissionRate,
  validateCommissionRules,
} from "@/lib/people-utils";
import { openExternalSafely } from "@/lib/flyers-utils";

type SellerFormState = {
  name: string;
  username: string;
  dni: string;
  phone: string;
  useFixedCommission: boolean;
  fixedCommissionRate: string;
};

type RuleDraft = {
  id: string;
  from: string;
  to: string | "infinite";
  rate: string;
};

const FILTER_TABS: Array<{ key: SellerFilter; label: string }> = [
  { key: "all", label: "Todos" },
  { key: "with_sales", label: "Con ventas" },
  { key: "fixed", label: "Comisión fija" },
  { key: "tiered", label: "Por rangos" },
];

export default function SellersPage() {
  const { toast } = useToast();

  const [sellers, setSellers] = useState<Seller[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [commissionSettings, setCommissionSettings] = useState<CommissionSettings>({
    rules: [],
  });
  const [isLoading, setIsLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<SellerFilter>("all");
  const [sortBy, setSortBy] = useState<SellerSortBy>("sales_desc");

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [selectedSeller, setSelectedSeller] = useState<Seller | null>(null);
  const [formData, setFormData] = useState<SellerFormState>({
    name: "",
    username: "",
    dni: "",
    phone: "",
    useFixedCommission: false,
    fixedCommissionRate: "",
  });

  const [isCommissionSettingsOpen, setIsCommissionSettingsOpen] = useState(false);
  const [ruleDrafts, setRuleDrafts] = useState<RuleDraft[]>([]);
  const [simulatorPax, setSimulatorPax] = useState("10");

  const [viewingMetrics, setViewingMetrics] = useState<SellerMetrics | null>(null);
  const [sellerToDelete, setSellerToDelete] = useState<Seller | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [sellersData, commissionSettingsData, reservationsData] =
        await Promise.all([
          getAllFromCollection_client<Seller>("sellers"),
          getDocumentById<CommissionSettings>("settings", "commissions").catch(
            () => null
          ),
          getAllFromCollection_client<Reservation>("reservations").catch(
            () => []
          ),
        ]);
      setSellers(sellersData);
      if (commissionSettingsData) setCommissionSettings(commissionSettingsData);
      setReservations(reservationsData);
    } catch (error) {
      console.error("Error cargando vendedores:", error);
      toast({ title: "Error al cargar vendedores", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (!isFormOpen) return;
    if (selectedSeller) {
      setFormData({
        name: selectedSeller.name || "",
        username: selectedSeller.username || "",
        dni: selectedSeller.dni || "",
        phone: selectedSeller.phone || "",
        useFixedCommission: Boolean(selectedSeller.useFixedCommission),
        fixedCommissionRate:
          selectedSeller.fixedCommissionRate !== undefined
            ? String(selectedSeller.fixedCommissionRate)
            : "",
      });
    } else {
      setFormData({
        name: "",
        username: "",
        dni: "",
        phone: "",
        useFixedCommission: false,
        fixedCommissionRate: "",
      });
    }
  }, [selectedSeller, isFormOpen]);

  const openCommissionModal = () => {
    setRuleDrafts(
      (commissionSettings.rules || []).map((r) => ({
        id: r.id,
        from: String(r.from ?? 0),
        to: r.to === "infinite" ? "infinite" : String(r.to ?? 0),
        rate: String(r.rate ?? 0),
      }))
    );
    setIsCommissionSettingsOpen(true);
  };

  const allMetrics = useMemo(
    () => computeSellerMetrics(sellers, reservations, commissionSettings),
    [sellers, reservations, commissionSettings]
  );

  const displayedMetrics = useMemo(
    () => filterAndSortSellerMetrics(allMetrics, searchQuery, filter, sortBy),
    [allMetrics, searchQuery, filter, sortBy]
  );

  const totals = useMemo(() => {
    let fixedCount = 0;
    let totalReservations = 0;
    let totalPax = 0;
    let totalSales = 0;
    let totalCommissions = 0;

    for (const m of allMetrics) {
      if (m.seller.useFixedCommission) fixedCount += 1;
      totalReservations += m.reservationCount;
      totalPax += m.totalPax;
      totalSales += m.totalSales;
      totalCommissions += m.estimatedCommission;
    }

    return {
      totalSellers: allMetrics.length,
      fixedCount,
      tieredCount: allMetrics.length - fixedCount,
      totalReservations,
      totalPax,
      totalSales,
      totalCommissions,
    };
  }, [allMetrics]);

  const draftRulesParsed: CommissionRule[] = useMemo(
    () =>
      ruleDrafts.map((d) => ({
        id: d.id,
        from: d.from === "" ? 0 : Number(d.from),
        to: d.to === "infinite" ? "infinite" : d.to === "" ? 0 : Number(d.to),
        rate: d.rate === "" ? 0 : Number(d.rate),
      })),
    [ruleDrafts]
  );

  const simulatedRate = useMemo(() => {
    const pax = Math.max(0, Number(simulatorPax) || 0);
    const dummySeller: Seller = {
      id: "sim",
      name: "",
      dni: "",
      phone: "",
      useFixedCommission: false,
    };
    return resolveCommissionRate(dummySeller, pax, draftRulesParsed);
  }, [simulatorPax, draftRulesParsed]);

  const handleCreate = () => {
    setSelectedSeller(null);
    setIsFormOpen(true);
  };

  const handleEdit = (seller: Seller) => {
    setSelectedSeller(seller);
    setIsFormOpen(true);
  };

  const handleSaveSeller = async () => {
    const name = formData.name.trim();
    if (!name) {
      toast({
        title: "Datos incompletos",
        description: "El nombre del vendedor es obligatorio.",
        variant: "destructive",
      });
      return;
    }

    const parsedRate = Number(formData.fixedCommissionRate) || 0;
    if (formData.useFixedCommission && (parsedRate < 0 || parsedRate > 100)) {
      toast({
        title: "Porcentaje inválido",
        description: "La comisión fija debe estar entre 0% y 100%.",
        variant: "destructive",
      });
      return;
    }

    const sellerData: Partial<Seller> = {
      name,
      username: formData.username.trim() || undefined,
      dni: formData.dni.trim(),
      phone: formData.phone.trim(),
      useFixedCommission: formData.useFixedCommission,
      fixedCommissionRate: formData.useFixedCommission ? parsedRate : 0,
    };

    try {
      await saveDocument("sellers", sellerData, selectedSeller?.id);
      await fetchData();
      setIsFormOpen(false);
      setSelectedSeller(null);
      toast({
        title: selectedSeller ? "Vendedor actualizado" : "Vendedor creado",
        description: "Los datos se guardaron correctamente.",
      });
    } catch {
      toast({
        title: "Error al guardar vendedor",
        variant: "destructive",
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!sellerToDelete) return;
    const target = sellerToDelete;
    setSellerToDelete(null);
    try {
      await deleteDocument("sellers", target.id);
      setSellers((prev) => prev.filter((s) => s.id !== target.id));
      if (viewingMetrics?.seller.id === target.id) setViewingMetrics(null);
      toast({
        title: "Vendedor eliminado",
        description: `${target.name} fue borrado del sistema.`,
      });
    } catch {
      toast({
        title: "Error al eliminar vendedor",
        variant: "destructive",
      });
    }
  };

  const handleRuleDraftChange = (
    id: string,
    field: "from" | "to" | "rate",
    value: string
  ) => {
    setRuleDrafts((prev) =>
      prev.map((rule) => (rule.id === id ? { ...rule, [field]: value } : rule))
    );
  };

  const handleAddRuleDraft = () => {
    const last = ruleDrafts[ruleDrafts.length - 1];
    const nextFrom =
      last && last.to !== "infinite" ? String((Number(last.to) || 0) + 1) : "1";
    setRuleDrafts((prev) => [
      ...prev,
      { id: `C-${Date.now()}`, from: nextFrom, to: "infinite", rate: "5" },
    ]);
  };

  const handleRemoveRuleDraft = (id: string) => {
    setRuleDrafts((prev) => prev.filter((r) => r.id !== id));
  };

  const handleSaveCommissionSettings = async () => {
    const validationError = validateCommissionRules(draftRulesParsed);
    if (validationError) {
      toast({
        title: "Revisá los rangos",
        description: validationError,
        variant: "destructive",
      });
      return;
    }

    const sortedRules = [...draftRulesParsed].sort((a, b) => a.from - b.from);
    try {
      await saveCommissionSettings({ rules: sortedRules });
      setCommissionSettings({ rules: sortedRules });
      toast({ title: "Escala de comisiones guardada" });
      setIsCommissionSettingsOpen(false);
    } catch {
      toast({
        title: "No se pudo guardar la configuración",
        variant: "destructive",
      });
    }
  };

  const handleWhatsApp = (phone?: string) => {
    const digits = normalizeDigits(phone);
    if (!digits) {
      toast({ title: "Este vendedor no tiene teléfono cargado" });
      return;
    }
    openExternalSafely(`https://wa.me/${digits}`);
  };

  return (
    <div className="space-y-6">
      {/* Delete Confirmation */}
      <AlertDialog
        open={Boolean(sellerToDelete)}
        onOpenChange={(open) => !open && setSellerToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar vendedor?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará a <strong>{sellerToDelete?.name}</strong> del listado de
              vendedores. Las reservas históricas ya cargadas conservarán su registro.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Create / Edit Seller Dialog */}
      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {selectedSeller ? "Editar Vendedor" : "Nuevo Vendedor"}
            </DialogTitle>
            <DialogDescription>
              {selectedSeller
                ? "Modificá los datos de contacto y el esquema de comisiones."
                : "Registrá un nuevo vendedor o agencia asociada."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3.5 py-3">
            <div className="space-y-1.5">
              <Label htmlFor="seller-name">Nombre completo *</Label>
              <Input
                id="seller-name"
                value={formData.name}
                onChange={(e) =>
                  setFormData((p) => ({ ...p, name: e.target.value }))
                }
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="seller-dni">DNI</Label>
                <Input
                  id="seller-dni"
                  value={formData.dni}
                  onChange={(e) =>
                    setFormData((p) => ({ ...p, dni: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="seller-phone">Teléfono</Label>
                <Input
                  id="seller-phone"
                  value={formData.phone}
                  onChange={(e) =>
                    setFormData((p) => ({ ...p, phone: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="seller-username">
                Alias / Código interno (Opcional)
              </Label>
              <Input
                id="seller-username"
                placeholder="Ej: laura_ventas"
                value={formData.username}
                onChange={(e) =>
                  setFormData((p) => ({ ...p, username: e.target.value }))
                }
              />
            </div>

            <div className="rounded-lg border bg-muted/30 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <Label
                    htmlFor="useFixedCommission"
                    className="text-sm font-medium cursor-pointer"
                  >
                    Usar comisión fija
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Si está desactivado, aplicará la escala general por cantidad de pasajeros.
                  </p>
                </div>
                <Switch
                  id="useFixedCommission"
                  checked={formData.useFixedCommission}
                  onCheckedChange={(c) =>
                    setFormData((p) => ({ ...p, useFixedCommission: c }))
                  }
                />
              </div>
              {formData.useFixedCommission && (
                <div className="space-y-1.5 pt-1">
                  <Label htmlFor="fixedCommissionRate">Comisión fija (%)</Label>
                  <Input
                    id="fixedCommissionRate"
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={formData.fixedCommissionRate}
                    onChange={(e) =>
                      setFormData((p) => ({
                        ...p,
                        fixedCommissionRate: e.target.value,
                      }))
                    }
                    placeholder="Ej: 12"
                  />
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsFormOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSaveSeller}>Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Commission Settings Dialog */}
      <Dialog
        open={isCommissionSettingsOpen}
        onOpenChange={setIsCommissionSettingsOpen}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Escala de Comisiones por Rangos</DialogTitle>
            <DialogDescription>
              Definí los tramos por cantidad de pasajeros vendidos para vendedores sin porcentaje fijo.
            </DialogDescription>
          </DialogHeader>

          <div className="py-3 space-y-3">
            {ruleDrafts.length > 0 && (
              <div className="grid grid-cols-12 gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-1">
                <span className="col-span-3">Desde (pax)</span>
                <span className="col-span-4">Hasta (pax)</span>
                <span className="col-span-3">Comisión %</span>
                <span className="col-span-2 text-right">Quitar</span>
              </div>
            )}

            {ruleDrafts.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6 border border-dashed rounded-lg">
                No hay rangos definidos. Agregá el primero para calcular comisiones escalonadas.
              </p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {ruleDrafts.map((rule) => (
                  <div
                    key={rule.id}
                    className="grid grid-cols-12 items-center gap-2"
                  >
                    <Input
                      type="number"
                      min={0}
                      placeholder="1"
                      value={rule.from}
                      onChange={(e) =>
                        handleRuleDraftChange(rule.id, "from", e.target.value)
                      }
                      className="col-span-3 tabular-nums"
                    />
                    <div className="col-span-4 flex items-center gap-1">
                      <Input
                        type="number"
                        min={0}
                        placeholder="∞"
                        disabled={rule.to === "infinite"}
                        value={rule.to === "infinite" ? "" : rule.to}
                        onChange={(e) =>
                          handleRuleDraftChange(rule.id, "to", e.target.value)
                        }
                        className="tabular-nums"
                      />
                      <Button
                        type="button"
                        variant={rule.to === "infinite" ? "default" : "outline"}
                        size="icon"
                        className="shrink-0 h-9 w-9"
                        title="Sin límite superior (en adelante)"
                        onClick={() =>
                          handleRuleDraftChange(
                            rule.id,
                            "to",
                            rule.to === "infinite"
                              ? String((Number(rule.from) || 0) + 9)
                              : "infinite"
                          )
                        }
                      >
                        <InfinityIcon className="w-4 h-4" />
                      </Button>
                    </div>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      placeholder="%"
                      value={rule.rate}
                      onChange={(e) =>
                        handleRuleDraftChange(rule.id, "rate", e.target.value)
                      }
                      className="col-span-3 tabular-nums"
                    />
                    <div className="col-span-2 flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveRuleDraft(rule.id)}
                      >
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddRuleDraft}
            >
              <PlusCircle className="mr-2 h-4 w-4" />
              Añadir rango
            </Button>

            {/* Quick Simulator */}
            <div className="rounded-lg border bg-muted/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-primary shrink-0" />
                <span>Simulador: con</span>
                <Input
                  type="number"
                  min={0}
                  value={simulatorPax}
                  onChange={(e) => setSimulatorPax(e.target.value)}
                  className="h-7 w-16 text-xs tabular-nums"
                />
                <span>pasajeros vendidos</span>
              </div>
              <span className="font-semibold text-primary tabular-nums">
                Aplica {simulatedRate}%
              </span>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsCommissionSettingsOpen(false)}
            >
              Cancelar
            </Button>
            <Button onClick={handleSaveCommissionSettings}>
              <Save className="mr-2 h-4 w-4" />
              Guardar escala
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Seller Performance Detail Dialog */}
      <Dialog
        open={Boolean(viewingMetrics)}
        onOpenChange={(open) => !open && setViewingMetrics(null)}
      >
        <DialogContent className="sm:max-w-xl">
          {viewingMetrics && (
            <>
              <DialogHeader>
                <DialogTitle className="font-headline text-xl">
                  {viewingMetrics.seller.name}
                </DialogTitle>
                <DialogDescription className="tabular-nums">
                  {[
                    viewingMetrics.seller.dni
                      ? `DNI ${viewingMetrics.seller.dni}`
                      : null,
                    viewingMetrics.seller.phone || null,
                    viewingMetrics.seller.useFixedCommission
                      ? `Comisión fija ${viewingMetrics.applicableRate}%`
                      : `Escala por rangos (${viewingMetrics.applicableRate}% actual)`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-3 gap-3 py-2">
                <div className="rounded-lg border bg-muted/25 p-3">
                  <p className="text-[11px] text-muted-foreground">Pasajeros</p>
                  <p className="text-lg font-bold tabular-nums">
                    {viewingMetrics.totalPax}
                  </p>
                  <p className="text-[11px] text-muted-foreground tabular-nums">
                    en {viewingMetrics.reservationCount} reservas
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/25 p-3">
                  <p className="text-[11px] text-muted-foreground">
                    Volumen vendido
                  </p>
                  <p className="text-lg font-bold tabular-nums">
                    ${viewingMetrics.totalSales.toLocaleString("es-AR")}
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/25 p-3">
                  <p className="text-[11px] text-muted-foreground">
                    Comisión ({viewingMetrics.applicableRate}%)
                  </p>
                  <p className="text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    ${viewingMetrics.estimatedCommission.toLocaleString("es-AR")}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Reservas asignadas ({viewingMetrics.reservations.length})
                </p>
                <ScrollArea className="max-h-56 rounded-lg border">
                  {viewingMetrics.reservations.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-8">
                      Todavía no tiene reservas activas asignadas.
                    </p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Titular</TableHead>
                          <TableHead className="text-right">Pax</TableHead>
                          <TableHead>Estado</TableHead>
                          <TableHead className="text-right">Monto</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {viewingMetrics.reservations.slice(0, 50).map((r) => (
                          <TableRow key={r.id}>
                            <TableCell className="text-xs font-medium">
                              {r.passenger || "Sin titular"}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {r.paxCount || r.passengerIds?.length || 0}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {r.paymentStatus}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums font-medium">
                              ${(Number(r.finalPrice) || 0).toLocaleString("es-AR")}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </ScrollArea>
              </div>

              <DialogFooter className="flex flex-row items-center justify-between sm:justify-end gap-2">
                {viewingMetrics.seller.phone && (
                  <Button
                    variant="outline"
                    onClick={() => handleWhatsApp(viewingMetrics.seller.phone)}
                  >
                    <MessageCircle className="mr-2 h-4 w-4 text-emerald-600" />
                    WhatsApp
                  </Button>
                )}
                <Button
                  onClick={() => {
                    const target = viewingMetrics.seller;
                    setViewingMetrics(null);
                    handleEdit(target);
                  }}
                >
                  <Edit className="mr-2 h-4 w-4" />
                  Editar vendedor
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight font-headline">
            Gestión de Vendedores
          </h2>
          <p className="text-sm text-muted-foreground">
            Controlá tu red comercial, ventas asignadas y reglas de comisiones fijas o por rangos.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" onClick={openCommissionModal}>
            <Settings className="mr-2 h-4 w-4" />
            Escala de Comisiones
          </Button>
          <Button onClick={handleCreate}>
            <PlusCircle className="mr-2 h-4 w-4" />
            Nuevo Vendedor
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            Vendedores activos
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1">
            {totals.totalSellers}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
            {totals.fixedCount} fija · {totals.tieredCount} por rangos
          </p>
        </div>

        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            Pasajeros vendidos
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1">
            {totals.totalPax.toLocaleString("es-AR")}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
            en {totals.totalReservations} reservas activas
          </p>
        </div>

        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            Volumen atribuido
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1">
            ${totals.totalSales.toLocaleString("es-AR")}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Reservas no canceladas
          </p>
        </div>

        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            Comisiones estimadas
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
            ${totals.totalCommissions.toLocaleString("es-AR")}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
            {(commissionSettings.rules || []).length}{" "}
            {(commissionSettings.rules || []).length === 1 ? "tramo" : "tramos"} configurados
          </p>
        </div>
      </div>

      {/* Search & Filters */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar vendedor por nombre, DNI o teléfono..."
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

            <Select
              value={sortBy}
              onValueChange={(v) => setSortBy(v as SellerSortBy)}
            >
              <SelectTrigger className="w-full sm:w-[190px]">
                <SelectValue placeholder="Ordenar por" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="sales_desc">Mayor volumen vendido</SelectItem>
                <SelectItem value="pax_desc">Más pasajeros vendidos</SelectItem>
                <SelectItem value="name_asc">Nombre (A–Z)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors",
                  filter === tab.key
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

      {/* Sellers Table */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center py-16 gap-2 text-muted-foreground">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <span className="text-sm">Cargando vendedores...</span>
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Vendedor</TableHead>
                    <TableHead>DNI / Teléfono</TableHead>
                    <TableHead>Esquema</TableHead>
                    <TableHead className="text-right">Ventas</TableHead>
                    <TableHead className="text-right">Comisión est.</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {displayedMetrics.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="h-24 text-center text-muted-foreground"
                      >
                        {sellers.length === 0
                          ? "No hay vendedores registrados."
                          : "Ningún vendedor coincide con la búsqueda."}
                      </TableCell>
                    </TableRow>
                  ) : (
                    displayedMetrics.map((m) => (
                      <TableRow key={m.seller.id}>
                        <TableCell className="py-3">
                          <button
                            type="button"
                            onClick={() => setViewingMetrics(m)}
                            className="font-medium text-foreground hover:text-primary hover:underline text-left"
                          >
                            {m.seller.name}
                          </button>
                          {m.seller.username && (
                            <p className="text-[11px] text-muted-foreground">
                              @{m.seller.username}
                            </p>
                          )}
                        </TableCell>
                        <TableCell className="text-xs tabular-nums text-muted-foreground">
                          <p className="font-mono text-foreground">
                            {m.seller.dni || "—"}
                          </p>
                          <p>{m.seller.phone || "Sin teléfono"}</p>
                        </TableCell>
                        <TableCell className="text-xs">
                          <p className="font-medium text-foreground tabular-nums">
                            {m.seller.useFixedCommission
                              ? `${m.applicableRate}% fija`
                              : `Por rangos (${m.applicableRate}%)`}
                          </p>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <p className="font-medium text-sm">
                            ${m.totalSales.toLocaleString("es-AR")}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {m.totalPax} pax · {m.reservationCount} res.
                          </p>
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                          ${m.estimatedCommission.toLocaleString("es-AR")}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center justify-end gap-0.5">
                            {m.seller.phone && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10"
                                title="Abrir WhatsApp"
                                onClick={() => handleWhatsApp(m.seller.phone)}
                              >
                                <MessageCircle className="h-4 w-4" />
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-muted-foreground hover:text-foreground"
                              title="Ver detalle de ventas"
                              onClick={() => setViewingMetrics(m)}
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
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  onClick={() => setViewingMetrics(m)}
                                >
                                  <Eye className="mr-2 h-4 w-4" />
                                  Ver detalle de ventas
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleEdit(m.seller)}
                                >
                                  <Edit className="mr-2 h-4 w-4" />
                                  Editar
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() => setSellerToDelete(m.seller)}
                                  className="text-destructive focus:text-destructive"
                                >
                                  <Trash2 className="mr-2 h-4 w-4" />
                                  Eliminar
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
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

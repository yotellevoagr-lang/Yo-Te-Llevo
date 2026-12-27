"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Gift,
  Copy,
  Check,
  Loader2,
  Search,
  Eye,
  Lock,
  ArrowLeft,
  Share2,
  Download,
  ScanLine,
  CheckCircle2,
  AlertCircle,
  Star,
} from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { useAuth } from "@/components/auth/auth-provider";
import { useFeatureVisibility } from "@/hooks/use-feature-visibility";
import {
  getAllBenefits,
  getRedemptionsByBenefit,
  getBenefitByCode,
  redeemBenefit,
} from "@/lib/benefits-services";
import { getAllFromCollection_client } from "@/lib/firestore-services";
import type { Benefit, BenefitRedemption, Passenger, Tour } from "@/lib/types";
import {
  BENEFIT_CATEGORY_LABELS,
  buildBenefitWhatsAppText,
  calculateBenefitDiscount,
  renderCouponCanvasPngAsync,
} from "@/lib/community-benefits-utils";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export default function EmployeeBenefitsPage() {
  const { user, userRole } = useAuth();
  const { visibility, loaded: visLoaded } = useFeatureVisibility();
  const [benefits, setBenefits] = useState<Benefit[]>([]);
  const [passengers, setPassengers] = useState<Passenger[]>([]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"active" | "all">("active");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [redemptionsDialog, setRedemptionsDialog] = useState<{
    open: boolean;
    benefit: Benefit | null;
    redemptions: BenefitRedemption[];
    loading: boolean;
  }>({ open: false, benefit: null, redemptions: [], loading: false });

  const [validatorDialog, setValidatorDialog] = useState<{
    open: boolean;
    code: string;
    orderAmount: string;
    paxCount: string;
    passengerId: string;
    passengerName: string;
    tripId: string;
    loading: boolean;
    redeeming: boolean;
    foundBenefit: Benefit | null;
    notFound: boolean;
  }>({
    open: false,
    code: "",
    orderAmount: "150000",
    paxCount: "2",
    passengerId: "",
    passengerName: "",
    tripId: "",
    loading: false,
    redeeming: false,
    foundBenefit: null,
    notFound: false,
  });

  const { toast } = useToast();
  const isBenefitsAllowed = visibility.benefitsEmployees || userRole === "admin";

  const loadData = async () => {
    setLoading(true);
    try {
      const [list, paxList, tourList] = await Promise.all([
        getAllBenefits(),
        getAllFromCollection_client<Passenger>("passengers").catch(() => [] as Passenger[]),
        getAllFromCollection_client<Tour>("tours").catch(() => [] as Tour[]),
      ]);
      setBenefits(list);
      setPassengers(paxList);
      setTours(tourList);
    } catch {
      toast({
        title: "Error",
        description: "No se pudieron cargar los beneficios.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!visLoaded) return;
    if (!isBenefitsAllowed) {
      setLoading(false);
      return;
    }
    loadData();
  }, [visLoaded, isBenefitsAllowed]);

  const filteredBenefits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = new Date();
    return benefits.filter((b) => {
      const isExpired = b.status === "expired" || new Date(b.validUntil) < now;
      if (statusFilter === "active" && (b.status !== "active" || isExpired)) return false;
      if (categoryFilter !== "all" && (b.category || "general") !== categoryFilter) return false;
      if (!q) return true;
      return `${b.title} ${b.code} ${b.description}`.toLowerCase().includes(q);
    });
  }, [benefits, searchQuery, statusFilter, categoryFilter]);

  const validatorCalculation = useMemo(() => {
    if (!validatorDialog.foundBenefit) return null;
    return calculateBenefitDiscount(
      validatorDialog.foundBenefit,
      Number(validatorDialog.orderAmount) || 0,
      {
        paxCount: Number(validatorDialog.paxCount) || 1,
        tripId: validatorDialog.tripId || undefined,
      }
    );
  }, [
    validatorDialog.foundBenefit,
    validatorDialog.orderAmount,
    validatorDialog.paxCount,
    validatorDialog.tripId,
  ]);

  const handleCopyCode = async (benefit: Benefit) => {
    try {
      await navigator.clipboard.writeText(benefit.code);
      setCopiedId(benefit.id);
      toast({ title: "Código copiado", description: benefit.code });
      setTimeout(() => setCopiedId((prev) => (prev === benefit.id ? null : prev)), 2000);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleCopyWhatsApp = async (benefit: Benefit) => {
    try {
      await navigator.clipboard.writeText(buildBenefitWhatsAppText(benefit));
      toast({
        title: "Mensaje copiado para WhatsApp",
        description: "Listo para enviar al cliente.",
      });
    } catch {
      toast({ title: "No se pudo copiar", variant: "destructive" });
    }
  };

  const handleDownloadPng = async (benefit: Benefit) => {
    const dataUrl = await renderCouponCanvasPngAsync(benefit);
    if (!dataUrl) return;
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `cupon-${benefit.code.toLowerCase()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast({ title: "Cupón descargado en PNG" });
  };

  const openRedemptions = async (benefit: Benefit) => {
    setRedemptionsDialog({ open: true, benefit, redemptions: [], loading: true });
    try {
      const list = await getRedemptionsByBenefit(benefit.id);
      setRedemptionsDialog({ open: true, benefit, redemptions: list, loading: false });
    } catch {
      setRedemptionsDialog({ open: true, benefit, redemptions: [], loading: false });
    }
  };

  const handleSearchValidatorCode = async () => {
    const clean = validatorDialog.code.trim().toUpperCase();
    if (!clean) return;
    setValidatorDialog((prev) => ({ ...prev, loading: true, notFound: false, foundBenefit: null }));
    try {
      const found = await getBenefitByCode(clean);
      setValidatorDialog((prev) => ({
        ...prev,
        loading: false,
        foundBenefit: found,
        notFound: !found,
      }));
    } catch {
      setValidatorDialog((prev) => ({ ...prev, loading: false, notFound: true }));
    }
  };

  const handleManualRedeem = async () => {
    if (!validatorDialog.foundBenefit || !validatorCalculation?.valid) return;
    setValidatorDialog((prev) => ({ ...prev, redeeming: true }));
    try {
      const selectedPax = passengers.find((p) => p.id === validatorDialog.passengerId);
      const actorName = (user as any)?.name || (user as any)?.fullName || "Empleado";
      const res = await redeemBenefit(
        validatorDialog.foundBenefit.id,
        selectedPax?.id || "manual-counter",
        selectedPax?.fullName || validatorDialog.passengerName.trim() || "Cliente en mostrador",
        `MANUAL-${Date.now()}`,
        validatorDialog.tripId || "",
        actorName,
        {
          source: "manual",
          orderAmount: validatorCalculation.originalAmount,
          savingsAmount: validatorCalculation.discountAmount,
        }
      );
      if (res.success) {
        toast({
          title: "Canje registrado",
          description: `Descuento aplicado: $${validatorCalculation.discountAmount.toLocaleString("es-AR")}.`,
        });
        setValidatorDialog((prev) => ({
          ...prev,
          open: false,
          redeeming: false,
          code: "",
          foundBenefit: null,
          notFound: false,
        }));
        await loadData();
      } else {
        toast({
          title: "No se pudo canjear",
          description: res.error,
          variant: "destructive",
        });
        setValidatorDialog((prev) => ({ ...prev, redeeming: false }));
      }
    } catch {
      toast({ title: "Error al registrar canje", variant: "destructive" });
      setValidatorDialog((prev) => ({ ...prev, redeeming: false }));
    }
  };

  if (!visLoaded || loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!isBenefitsAllowed) {
    return (
      <Card className="max-w-lg mx-auto my-12 border-border/80">
        <CardContent className="p-8 text-center space-y-4">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">Sección deshabilitada para empleados</h2>
            <p className="text-sm text-muted-foreground">
              El administrador desactivó temporalmente el acceso a Beneficios para el equipo.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/employee/dashboard">
              <ArrowLeft className="w-4 h-4 mr-1.5" />
              Volver al panel
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-headline">Beneficios y Cupones</h1>
          <p className="text-sm text-muted-foreground">
            Consultá descuentos vigentes, validá y canjeá códigos en mostrador o compartilos por WhatsApp.
          </p>
        </div>
        <Button
          size="sm"
          onClick={() =>
            setValidatorDialog((prev) => ({
              ...prev,
              open: true,
              foundBenefit: null,
              notFound: false,
            }))
          }
          className="shrink-0"
        >
          <ScanLine className="h-4 w-4 mr-1.5" />
          Validar / Canjear Código
        </Button>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar beneficio o código..."
              className="pl-9 h-9 bg-card"
            />
          </div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-full sm:w-[180px] h-9 bg-card text-xs">
              <SelectValue placeholder="Categoría" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas las categorías</SelectItem>
              {Object.entries(BENEFIT_CATEGORY_LABELS).map(([k, label]) => (
                <SelectItem key={k} value={k}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-muted/60 border border-border/60 self-start md:self-auto">
          {(
            [
              { key: "active", label: "Vigentes" },
              { key: "all", label: "Todos" },
            ] as const
          ).map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={cn(
                "px-3 py-1 rounded-md text-xs font-semibold transition-colors",
                statusFilter === key
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <Card className="border-border/80">
        <CardContent className="p-0 overflow-x-auto">
          {filteredBenefits.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground space-y-2">
              <Gift className="h-10 w-10 mx-auto opacity-40" />
              <p className="text-sm">No hay beneficios para mostrar con este filtro.</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Beneficio</TableHead>
                  <TableHead>Código</TableHead>
                  <TableHead>Descuento</TableHead>
                  <TableHead>Usos</TableHead>
                  <TableHead>Vigencia</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredBenefits.map((benefit) => (
                  <TableRow key={benefit.id}>
                    <TableCell className="max-w-[260px]">
                      <div className="flex items-center gap-1.5">
                        {benefit.featured && (
                          <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500 shrink-0" />
                        )}
                        <p className="font-medium truncate">{benefit.title}</p>
                      </div>
                      <p className="text-xs text-muted-foreground truncate">
                        {BENEFIT_CATEGORY_LABELS[benefit.category || "general"]}
                        {benefit.description ? ` · ${benefit.description}` : ""}
                      </p>
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => handleCopyCode(benefit)}
                        className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold px-2 py-1 rounded-md bg-muted/60 hover:bg-muted"
                      >
                        <span>{benefit.code}</span>
                        {copiedId === benefit.id ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3 text-muted-foreground" />
                        )}
                      </button>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <span className="font-semibold text-primary tabular-nums text-sm block">
                        {benefit.discountType === "percentage"
                          ? `${benefit.discountValue}% OFF`
                          : `$${benefit.discountValue.toLocaleString("es-AR")} OFF`}
                      </span>
                      {(benefit.minPurchaseAmount || benefit.minPassengers) && (
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                          {[
                            benefit.minPurchaseAmount
                              ? `Mín $${benefit.minPurchaseAmount.toLocaleString("es-AR")}`
                              : "",
                            benefit.minPassengers && benefit.minPassengers > 1
                              ? `${benefit.minPassengers}+ pax`
                              : "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {benefit.currentUsesTotal}
                      {benefit.maxUsesTotal > 0 ? ` / ${benefit.maxUsesTotal}` : " / ∞"}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                      {format(new Date(benefit.validUntil), "dd/MM/yyyy", { locale: es })}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-0.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => handleCopyWhatsApp(benefit)}
                          title="Copiar para WhatsApp"
                          aria-label={`Compartir ${benefit.title} por WhatsApp`}
                        >
                          <Share2 className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => handleDownloadPng(benefit)}
                          title="Descargar cupón PNG"
                          aria-label={`Descargar PNG de ${benefit.title}`}
                        >
                          <Download className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => openRedemptions(benefit)}
                          title="Ver canjes"
                          aria-label={`Ver canjes de ${benefit.title}`}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Live Validator & Counter Redemption Dialog */}
      <Dialog
        open={validatorDialog.open}
        onOpenChange={(open) => setValidatorDialog((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Validar y Canjear Código</DialogTitle>
            <DialogDescription>
              Comprobá la validez de un cupón, calculá el monto final y registrá el canje en mostrador.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="flex gap-2">
              <Input
                value={validatorDialog.code}
                onChange={(e) =>
                  setValidatorDialog((p) => ({
                    ...p,
                    code: e.target.value.toUpperCase(),
                    notFound: false,
                  }))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSearchValidatorCode();
                  }
                }}
                placeholder="Ingresá código ej: YTL-AB12"
                className="font-mono uppercase"
              />
              <Button
                type="button"
                onClick={handleSearchValidatorCode}
                disabled={validatorDialog.loading || !validatorDialog.code.trim()}
              >
                {validatorDialog.loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  "Verificar"
                )}
              </Button>
            </div>

            {validatorDialog.notFound && (
              <div className="p-3 rounded-lg border border-destructive/40 bg-destructive/10 text-sm text-destructive flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>No existe ningún beneficio con ese código.</span>
              </div>
            )}

            {validatorDialog.foundBenefit && (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl border border-border/80 bg-muted/20 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-sm">{validatorDialog.foundBenefit.title}</p>
                    <span className="font-semibold text-primary text-sm tabular-nums">
                      {validatorDialog.foundBenefit.discountType === "percentage"
                        ? `${validatorDialog.foundBenefit.discountValue}% OFF`
                        : `$${validatorDialog.foundBenefit.discountValue.toLocaleString("es-AR")} OFF`}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Usos: {validatorDialog.foundBenefit.currentUsesTotal}
                    {validatorDialog.foundBenefit.maxUsesTotal > 0
                      ? ` / ${validatorDialog.foundBenefit.maxUsesTotal}`
                      : " / ∞"}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Monto reserva (ARS)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={validatorDialog.orderAmount}
                      onChange={(e) =>
                        setValidatorDialog((p) => ({ ...p, orderAmount: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Pasajeros</Label>
                    <Input
                      type="number"
                      min={1}
                      value={validatorDialog.paxCount}
                      onChange={(e) =>
                        setValidatorDialog((p) => ({ ...p, paxCount: e.target.value }))
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Pasajero (opcional)</Label>
                    <Select
                      value={validatorDialog.passengerId || "none"}
                      onValueChange={(v) =>
                        setValidatorDialog((p) => ({
                          ...p,
                          passengerId: v === "none" ? "" : v,
                        }))
                      }
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Cliente en mostrador" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Cliente en mostrador</SelectItem>
                        {passengers.slice(0, 80).map((pax) => (
                          <SelectItem key={pax.id} value={pax.id}>
                            {pax.fullName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Viaje (opcional)</Label>
                    <Select
                      value={validatorDialog.tripId || "none"}
                      onValueChange={(v) =>
                        setValidatorDialog((p) => ({
                          ...p,
                          tripId: v === "none" ? "" : v,
                        }))
                      }
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Cualquier viaje" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Cualquier viaje</SelectItem>
                        {tours.slice(0, 50).map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.destination}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {!validatorDialog.passengerId && (
                  <div className="space-y-1">
                    <Label className="text-xs">Nombre del cliente</Label>
                    <Input
                      value={validatorDialog.passengerName}
                      onChange={(e) =>
                        setValidatorDialog((p) => ({ ...p, passengerName: e.target.value }))
                      }
                      placeholder="Nombre para el historial de canjes"
                      className="h-9"
                    />
                  </div>
                )}

                {validatorCalculation && (
                  <div
                    className={cn(
                      "p-3.5 rounded-xl border text-sm space-y-2",
                      validatorCalculation.valid
                        ? "border-emerald-500/40 bg-emerald-500/10"
                        : "border-destructive/40 bg-destructive/10"
                    )}
                  >
                    <div className="flex items-center gap-2 font-semibold">
                      {validatorCalculation.valid ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-emerald-700 dark:text-emerald-300">
                            Cupón válido
                          </span>
                        </>
                      ) : (
                        <>
                          <AlertCircle className="h-4 w-4 text-destructive" />
                          <span className="text-destructive">{validatorCalculation.reason}</span>
                        </>
                      )}
                    </div>
                    {validatorCalculation.valid && (
                      <div className="grid grid-cols-3 gap-2 pt-1 text-xs tabular-nums">
                        <div>
                          <p className="text-muted-foreground">Subtotal</p>
                          <p className="font-semibold">
                            ${validatorCalculation.originalAmount.toLocaleString("es-AR")}
                          </p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Descuento</p>
                          <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                            -${validatorCalculation.discountAmount.toLocaleString("es-AR")}
                          </p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Total final</p>
                          <p className="font-bold">
                            ${validatorCalculation.finalAmount.toLocaleString("es-AR")}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setValidatorDialog((prev) => ({ ...prev, open: false }))}
            >
              Cerrar
            </Button>
            {validatorDialog.foundBenefit && validatorCalculation?.valid && (
              <Button onClick={handleManualRedeem} disabled={validatorDialog.redeeming}>
                {validatorDialog.redeeming ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Registrando...
                  </>
                ) : (
                  "Registrar canje"
                )}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Redemptions History Dialog */}
      <Dialog
        open={redemptionsDialog.open}
        onOpenChange={(open) => setRedemptionsDialog((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Canjes Registrados</DialogTitle>
            <DialogDescription>
              {redemptionsDialog.benefit?.title} ({redemptionsDialog.benefit?.code})
            </DialogDescription>
          </DialogHeader>
          {redemptionsDialog.loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : redemptionsDialog.redemptions.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              Sin canjes registrados aún.
            </p>
          ) : (
            <div className="space-y-2">
              {redemptionsDialog.redemptions.map((r) => {
                const when = r.usedAt || r.appliedAt;
                return (
                  <div
                    key={r.id}
                    className="p-3 rounded-lg border border-border/70 flex items-center justify-between text-sm gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{r.passengerName}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {when ? format(new Date(when), "dd/MM/yyyy HH:mm", { locale: es }) : "—"}
                        {" · "}
                        {r.source === "manual" ? "Mostrador" : "Reserva"}
                      </p>
                    </div>
                    <span className="font-semibold text-primary tabular-nums shrink-0">
                      {r.discountType === "percentage"
                        ? `${r.discountApplied}% OFF`
                        : `$${r.discountApplied.toLocaleString("es-AR")}`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

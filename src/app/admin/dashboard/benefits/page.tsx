"use client";

import { useState, useEffect, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Plus,
  Trash2,
  Edit,
  Gift,
  CalendarIcon,
  Copy,
  Check,
  Loader2,
  Eye,
  Search,
  PauseCircle,
  PlayCircle,
  Sparkles,
  X,
  Send,
  Download,
  FileSpreadsheet,
  Share2,
  CopyPlus,
  ScanLine,
  Star,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { useAuth } from "@/components/auth/auth-provider";
import {
  getAllBenefits,
  createBenefit,
  updateBenefit,
  deleteBenefit,
  generateBenefitCode,
  getRedemptionsByBenefit,
  giftBenefitToPassengers,
  getBenefitByCode,
  redeemBenefit,
} from "@/lib/benefits-services";
import { createCommunityPost } from "@/lib/community-services";
import { getAllFromCollection_client, getDocumentById } from "@/lib/firestore-services";
import { uploadFileToStorage } from "@/lib/storage-service";
import type {
  Benefit,
  BenefitCategory,
  BenefitDesign,
  BenefitRedemption,
  GeneralSettings,
  Tour,
  Passenger,
  DiscountType,
  EligibleAudience,
  VisibilityScope,
} from "@/lib/types";
import {
  BENEFIT_CATEGORY_LABELS,
  BENEFIT_TEMPLATES,
  COUPON_COLOR_PALETTES,
  COUPON_DESIGN_PRESETS,
  COUPON_PATTERN_OPTIONS,
  buildBenefitWhatsAppText,
  calculateBenefitDiscount,
  formatBenefitCascadeDeleteMessage,
  renderCouponCanvasPngAsync,
  resolveBenefitDesign,
  type BenefitTemplatePreset,
} from "@/lib/community-benefits-utils";
import { downloadPrettyExcel } from "@/lib/pretty-export";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { AudienceVisibilityBar } from "@/components/admin/audience-visibility-bar";
import { CouponVisualCard } from "@/components/benefits/coupon-visual-card";

type StatusTab = "all" | "active" | "inactive" | "expired";

export default function AdminBenefitsPage() {
  const { user } = useAuth();
  const [benefits, setBenefits] = useState<Benefit[]>([]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [passengers, setPassengers] = useState<Passenger[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusTab, setStatusTab] = useState<StatusTab>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingBenefit, setEditingBenefit] = useState<Benefit | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [passengerSearch, setPassengerSearch] = useState("");
  const [siteLogoUrl, setSiteLogoUrl] = useState<string | null>(null);
  const [uploadingCouponBg, setUploadingCouponBg] = useState(false);

  // Redemptions history dialog
  const [redemptionsDialog, setRedemptionsDialog] = useState<{
    open: boolean;
    benefit: Benefit | null;
    redemptions: BenefitRedemption[];
    loading: boolean;
  }>({ open: false, benefit: null, redemptions: [], loading: false });

  // Direct gifting dialog
  const [giftDialog, setGiftDialog] = useState<{
    open: boolean;
    benefit: Benefit | null;
    selectedIds: string[];
    search: string;
    sending: boolean;
  }>({ open: false, benefit: null, selectedIds: [], search: "", sending: false });

  // Live code validator & counter redemption dialog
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

  const [formData, setFormData] = useState({
    code: "",
    title: "",
    description: "",
    category: "general" as BenefitCategory,
    discountType: "percentage" as DiscountType,
    discountValue: 10,
    minPurchaseAmount: 0,
    minPassengers: 1,
    maxUsesTotal: 0,
    maxUsesPerPassenger: 1,
    maxPassengersPerUse: 1,
    eligibleAudience: "all" as EligibleAudience,
    selectedPassengerIds: [] as string[],
    applicableTripIds: [] as string[],
    visibilityScope: "public" as VisibilityScope,
    validFrom: new Date(),
    validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    status: "active" as "active" | "inactive" | "expired",
    featured: false,
    terms: "",
    publishToCommunity: false,
    design: {
      layoutPreset: "bold",
      accentColor: "#E95289",
      secondaryColor: "#1E1B4B",
      pattern: "none",
      badgeText: "",
      footerText: "",
      backgroundImageUrl: "",
      showLogo: true,
      showDashedCut: false,
    } as BenefitDesign,
  });

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [benefitsData, toursData, passengersData, generalSettings] = await Promise.all([
        getAllBenefits(),
        getAllFromCollection_client<Tour>("tours"),
        getAllFromCollection_client<Passenger>("passengers"),
        getDocumentById<GeneralSettings>("settings", "general").catch(() => null),
      ]);
      setBenefits(benefitsData);
      setTours(toursData);
      setPassengers(passengersData);
      setSiteLogoUrl(generalSettings?.logoUrl || null);
    } catch (error) {
      console.error("Error loading data:", error);
      toast({
        title: "Error",
        description: "No se pudieron cargar los beneficios.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const getEffectiveStatus = (b: Benefit): "active" | "inactive" | "expired" => {
    if (b.status === "inactive" || b.status === "draft") return "inactive";
    if (b.status === "expired" || new Date(b.validUntil) < new Date()) return "expired";
    return "active";
  };

  const kpis = useMemo(() => {
    const active = benefits.filter((b) => getEffectiveStatus(b) === "active").length;
    const paused = benefits.filter((b) => getEffectiveStatus(b) === "inactive").length;
    const featured = benefits.filter((b) => b.featured && getEffectiveStatus(b) === "active").length;
    const totalRedemptions = benefits.reduce((sum, b) => sum + (b.currentUsesTotal || 0), 0);
    return { total: benefits.length, active, paused, featured, totalRedemptions };
  }, [benefits]);

  const filteredBenefits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return benefits.filter((b) => {
      const eff = getEffectiveStatus(b);
      if (statusTab !== "all" && eff !== statusTab) return false;
      if (categoryFilter !== "all" && (b.category || "general") !== categoryFilter) return false;
      if (!q) return true;
      return `${b.title} ${b.code} ${b.description} ${b.terms || ""}`.toLowerCase().includes(q);
    });
  }, [benefits, statusTab, categoryFilter, searchQuery]);

  const filteredPassengersForPicker = useMemo(() => {
    const q = passengerSearch.trim().toLowerCase();
    const list = q
      ? passengers.filter((p) =>
          `${p.fullName || ""} ${p.dni || ""} ${p.email || ""}`.toLowerCase().includes(q)
        )
      : passengers;
    return list.slice(0, 30);
  }, [passengers, passengerSearch]);

  const filteredGiftPassengers = useMemo(() => {
    const q = giftDialog.search.trim().toLowerCase();
    const list = q
      ? passengers.filter((p) =>
          `${p.fullName || ""} ${p.dni || ""} ${p.email || ""}`.toLowerCase().includes(q)
        )
      : passengers;
    return list.slice(0, 60);
  }, [passengers, giftDialog.search]);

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

  const openCreateDialog = () => {
    setEditingBenefit(null);
    setPassengerSearch("");
    setFormData({
      code: generateBenefitCode("YTL"),
      title: "",
      description: "",
      category: "general",
      discountType: "percentage",
      discountValue: 10,
      minPurchaseAmount: 0,
      minPassengers: 1,
      maxUsesTotal: 0,
      maxUsesPerPassenger: 1,
      maxPassengersPerUse: 1,
      eligibleAudience: "all",
      selectedPassengerIds: [],
      applicableTripIds: [],
      visibilityScope: "public",
      validFrom: new Date(),
      validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      status: "active",
      featured: false,
      terms: "",
      publishToCommunity: false,
      design: { layoutPreset: "bold", accentColor: "#E95289" },
    });
    setIsDialogOpen(true);
  };

  const applyTemplate = (tpl: BenefitTemplatePreset) => {
    const now = new Date();
    setFormData((prev) => ({
      ...prev,
      code: generateBenefitCode(tpl.codePrefix),
      title: tpl.title,
      description: tpl.description,
      category: tpl.category,
      discountType: tpl.discountType,
      discountValue: tpl.discountValue,
      minPurchaseAmount: tpl.minPurchaseAmount,
      minPassengers: tpl.minPassengers,
      maxUsesTotal: tpl.maxUsesTotal,
      maxUsesPerPassenger: tpl.maxUsesPerPassenger,
      maxPassengersPerUse: tpl.maxPassengersPerUse,
      eligibleAudience: tpl.eligibleAudience,
      visibilityScope: tpl.visibilityScope,
      validFrom: now,
      validUntil: new Date(now.getTime() + tpl.validDays * 24 * 60 * 60 * 1000),
      terms: tpl.terms,
      design: { ...tpl.design },
    }));
    toast({ title: `Plantilla "${tpl.label}" aplicada` });
  };

  const openEditDialog = (benefit: Benefit) => {
    setEditingBenefit(benefit);
    setPassengerSearch("");
    setFormData({
      code: benefit.code,
      title: benefit.title,
      description: benefit.description,
      category: benefit.category || "general",
      discountType: benefit.discountType,
      discountValue: benefit.discountValue,
      minPurchaseAmount: benefit.minPurchaseAmount || 0,
      minPassengers: benefit.minPassengers || 1,
      maxUsesTotal: benefit.maxUsesTotal,
      maxUsesPerPassenger: benefit.maxUsesPerPassenger,
      maxPassengersPerUse: benefit.maxPassengersPerUse,
      eligibleAudience: benefit.eligibleAudience,
      selectedPassengerIds: benefit.selectedPassengerIds || [],
      applicableTripIds: benefit.applicableTripIds || [],
      visibilityScope: benefit.visibilityScope,
      validFrom: new Date(benefit.validFrom),
      validUntil: new Date(benefit.validUntil),
      status: benefit.status === "inactive" ? "inactive" : benefit.status === "expired" ? "expired" : "active",
      featured: Boolean(benefit.featured),
      terms: benefit.terms || "",
      publishToCommunity: false,
      design: benefit.design || { layoutPreset: "bold", accentColor: "#E95289" },
    });
    setIsDialogOpen(true);
  };

  const openDuplicateDialog = (benefit: Benefit) => {
    setEditingBenefit(null);
    setPassengerSearch("");
    setFormData({
      code: generateBenefitCode(benefit.code.slice(0, 4)),
      title: `${benefit.title} (Copia)`,
      description: benefit.description,
      category: benefit.category || "general",
      discountType: benefit.discountType,
      discountValue: benefit.discountValue,
      minPurchaseAmount: benefit.minPurchaseAmount || 0,
      minPassengers: benefit.minPassengers || 1,
      maxUsesTotal: benefit.maxUsesTotal,
      maxUsesPerPassenger: benefit.maxUsesPerPassenger,
      maxPassengersPerUse: benefit.maxPassengersPerUse,
      eligibleAudience: benefit.eligibleAudience,
      selectedPassengerIds: benefit.selectedPassengerIds || [],
      applicableTripIds: benefit.applicableTripIds || [],
      visibilityScope: benefit.visibilityScope,
      validFrom: new Date(),
      validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      status: "active",
      featured: Boolean(benefit.featured),
      terms: benefit.terms || "",
      publishToCommunity: false,
      design: benefit.design || { layoutPreset: "bold", accentColor: "#E95289" },
    });
    setIsDialogOpen(true);
  };

  const handleToggleActiveStatus = async (benefit: Benefit) => {
    const nextStatus = benefit.status === "active" ? "inactive" : "active";
    setTogglingId(benefit.id);
    try {
      await updateBenefit(benefit.id, { status: nextStatus });
      setBenefits((prev) =>
        prev.map((b) => (b.id === benefit.id ? { ...b, status: nextStatus } : b))
      );
      toast({
        title: nextStatus === "active" ? "Beneficio reactivado" : "Beneficio pausado",
      });
    } catch {
      toast({
        title: "Error",
        description: "No se pudo cambiar el estado del beneficio.",
        variant: "destructive",
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleSubmit = async () => {
    if (!formData.title.trim() || !formData.code.trim()) {
      toast({
        title: "Campos incompletos",
        description: "Completá al menos el título y el código del beneficio.",
        variant: "destructive",
      });
      return;
    }

    setIsSaving(true);
    try {
      const cleanCode = formData.code.trim().toUpperCase();
      const actorName = (user as any)?.fullName || (user as any)?.name || "Administrador";

      if (editingBenefit) {
        await updateBenefit(editingBenefit.id, {
          ...formData,
          code: cleanCode,
        });
        toast({ title: "Beneficio actualizado" });
      } else {
        const benefitId = await createBenefit({
          ...formData,
          code: cleanCode,
          createdBy: {
            uid: user?.id || "",
            name: actorName,
          },
        });

        if (formData.publishToCommunity) {
          const discountLabel =
            formData.discountType === "percentage"
              ? `${formData.discountValue}% OFF`
              : `$${formData.discountValue.toLocaleString("es-AR")} OFF`;
          await createCommunityPost({
            title: `Nuevo beneficio: ${formData.title}`,
            content: `${formData.description || "Aprovechá este descuento exclusivo para nuestra comunidad."}\n\nDescuento: ${discountLabel} · Código: ${cleanCode}`,
            category: "promo",
            pinned: formData.featured,
            commentsEnabled: true,
            benefitId,
            visibility: formData.visibilityScope === "public" ? "public" : "registered",
            status: "active",
            createdBy: {
              uid: user?.id || "",
              role: "admin",
              name: actorName,
            },
          });
        }

        toast({
          title: formData.publishToCommunity
            ? "Beneficio creado y publicado en Comunidad"
            : "Beneficio creado",
        });
      }
      setIsDialogOpen(false);
      await loadData();
    } catch (error) {
      console.error("Error saving benefit:", error);
      toast({
        title: "Error",
        description: "No se pudo guardar el beneficio.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (benefitId: string) => {
    try {
      const { deletedCommunityPosts } = await deleteBenefit(benefitId);
      toast({
        title: "Beneficio eliminado",
        description: formatBenefitCascadeDeleteMessage(deletedCommunityPosts),
      });
      await loadData();
    } catch {
      toast({
        title: "Error",
        description: "No se pudo eliminar el beneficio.",
        variant: "destructive",
      });
    }
  };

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
    const text = buildBenefitWhatsAppText(benefit);
    try {
      await navigator.clipboard.writeText(text);
      toast({
        title: "Mensaje de WhatsApp copiado",
        description: "Listo para pegar en grupos o chats con clientes.",
      });
    } catch {
      toast({
        title: "No se pudo copiar",
        variant: "destructive",
      });
    }
  };

  const handleUploadCouponBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCouponBg(true);
    try {
      const url = await uploadFileToStorage(file, "settings");
      setFormData((prev) => ({
        ...prev,
        design: { ...prev.design, backgroundImageUrl: url },
      }));
      toast({ title: "Imagen de fondo cargada" });
    } catch {
      toast({
        title: "Error al subir imagen",
        description: "No se pudo subir la imagen de fondo del cupón.",
        variant: "destructive",
      });
    } finally {
      setUploadingCouponBg(false);
      e.target.value = "";
    }
  };

  const handleDownloadCouponPng = async (
    benefit: Pick<
      Benefit,
      "title" | "code" | "discountType" | "discountValue" | "description" | "validUntil" | "design" | "terms"
    >
  ) => {
    const dataUrl = await renderCouponCanvasPngAsync(benefit, {
      brandName: "YO TE LLEVO",
      logoUrl: siteLogoUrl,
    });
    if (!dataUrl) return;
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `cupon-${(benefit.code || "beneficio").toLowerCase()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast({ title: "Cupón descargado en PNG" });
  };

  const handleExportExcel = () => {
    downloadPrettyExcel(`beneficios-${format(new Date(), "yyyy-MM-dd")}`, [
      {
        name: "Beneficios",
        title: "Catálogo de Beneficios y Cupones",
        subtitle: `Mostrando ${filteredBenefits.length} cupones`,
        kpis: [
          { label: "Total", value: String(kpis.total), tone: "info" },
          { label: "Activos", value: String(kpis.active), tone: "success" },
          { label: "Pausados", value: String(kpis.paused), tone: "warning" },
          { label: "Canjes totales", value: String(kpis.totalRedemptions), tone: "neutral" },
        ],
        columns: [
          { key: "code", header: "Código", minWidth: 16 },
          { key: "title", header: "Título", minWidth: 26 },
          { key: "category", header: "Categoría", minWidth: 16 },
          { key: "discount", header: "Descuento", align: "right", minWidth: 14 },
          { key: "uses", header: "Usos", align: "right", format: "integer", minWidth: 10 },
          { key: "quota", header: "Cupo Máx.", minWidth: 12 },
          { key: "validUntil", header: "Vigencia", format: "date", minWidth: 14 },
          {
            key: "statusLabel",
            header: "Estado",
            minWidth: 12,
            tone: (v) =>
              v === "Activo" ? "success" : v === "Pausado" ? "warning" : "neutral",
          },
        ],
        rows: filteredBenefits.map((b) => {
          const eff = getEffectiveStatus(b);
          return {
            code: b.code,
            title: b.title,
            category: BENEFIT_CATEGORY_LABELS[b.category || "general"],
            discount:
              b.discountType === "percentage"
                ? `${b.discountValue}% OFF`
                : `$${b.discountValue.toLocaleString("es-AR")} OFF`,
            uses: b.currentUsesTotal || 0,
            quota: b.maxUsesTotal > 0 ? String(b.maxUsesTotal) : "Ilimitado",
            validUntil: format(new Date(b.validUntil), "dd/MM/yyyy"),
            statusLabel: eff === "active" ? "Activo" : eff === "inactive" ? "Pausado" : "Expirado",
          };
        }),
      },
    ]);
    toast({ title: "Excel exportado correctamente" });
  };

  const openRedemptionsDialog = async (benefit: Benefit) => {
    setRedemptionsDialog({ open: true, benefit, redemptions: [], loading: true });
    try {
      const list = await getRedemptionsByBenefit(benefit.id);
      setRedemptionsDialog({ open: true, benefit, redemptions: list, loading: false });
    } catch {
      setRedemptionsDialog({ open: true, benefit, redemptions: [], loading: false });
    }
  };

  const openGiftDialog = (benefit: Benefit) => {
    setGiftDialog({
      open: true,
      benefit,
      selectedIds: [],
      search: "",
      sending: false,
    });
  };

  const handleConfirmGift = async () => {
    if (!giftDialog.benefit || giftDialog.selectedIds.length === 0) return;
    setGiftDialog((prev) => ({ ...prev, sending: true }));
    try {
      const targets = passengers
        .filter((p) => giftDialog.selectedIds.includes(p.id))
        .map((p) => ({ id: p.id, fullName: p.fullName }));
      const actorName = (user as any)?.fullName || (user as any)?.name || "Administrador";
      const res = await giftBenefitToPassengers(giftDialog.benefit.id, targets, actorName);
      toast({
        title: `Cupón enviado a ${res.giftedCount} pasajero${res.giftedCount === 1 ? "" : "s"}`,
        description:
          res.skippedCount > 0
            ? `${res.skippedCount} ya contaban con este cupón en su billetera.`
            : "Ya aparece disponible en Mis Beneficios de cada pasajero.",
      });
      setGiftDialog({ open: false, benefit: null, selectedIds: [], search: "", sending: false });
    } catch {
      toast({
        title: "Error al enviar",
        description: "No se pudo acreditar el beneficio a los pasajeros seleccionados.",
        variant: "destructive",
      });
      setGiftDialog((prev) => ({ ...prev, sending: false }));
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
      const actorName = (user as any)?.fullName || (user as any)?.name || "Administrador";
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
      toast({
        title: "Error al registrar canje",
        variant: "destructive",
      });
      setValidatorDialog((prev) => ({ ...prev, redeeming: false }));
    }
  };

  const toggleSelectedPassenger = (id: string) => {
    setFormData((prev) => ({
      ...prev,
      selectedPassengerIds: prev.selectedPassengerIds.includes(id)
        ? prev.selectedPassengerIds.filter((pid) => pid !== id)
        : [...prev.selectedPassengerIds, id],
    }));
  };

  const toggleApplicableTrip = (tripId: string) => {
    setFormData((prev) => ({
      ...prev,
      applicableTripIds: prev.applicableTripIds.includes(tripId)
        ? prev.applicableTripIds.filter((id) => id !== tripId)
        : [...prev.applicableTripIds, tripId],
    }));
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const resolvedDesign = resolveBenefitDesign(formData.design);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-headline">Beneficios y Cupones</h1>
          <p className="text-sm text-muted-foreground">
            Creá campañas promocionales, regalá cupones directos a pasajeros, validá códigos en mostrador y exportá reportes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setValidatorDialog((prev) => ({
                ...prev,
                open: true,
                foundBenefit: null,
                notFound: false,
              }))
            }
          >
            <ScanLine className="h-4 w-4 mr-1.5" />
            Validar / Canjear
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportExcel}>
            <FileSpreadsheet className="h-4 w-4 mr-1.5" />
            Exportar Excel
          </Button>
          <Button size="sm" onClick={openCreateDialog}>
            <Plus className="h-4 w-4 mr-1.5" />
            Nuevo Beneficio
          </Button>
        </div>
      </div>

      {/* Audience Visibility Controls (Clients + Employees) */}
      <AudienceVisibilityBar feature="benefits" />

      {/* Compact KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border/80">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total de beneficios</p>
            <p className="text-2xl font-bold tabular-nums mt-1">{kpis.total}</p>
          </CardContent>
        </Card>
        <Card className="border-border/80">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Activos</p>
            <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
              {kpis.active}
            </p>
          </CardContent>
        </Card>
        <Card className="border-border/80">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Destacados / Pausados</p>
            <p className="text-2xl font-bold tabular-nums mt-1">
              <span className="text-primary">{kpis.featured}</span>
              <span className="text-muted-foreground text-base font-normal mx-1.5">/</span>
              <span className="text-amber-600 dark:text-amber-400">{kpis.paused}</span>
            </p>
          </CardContent>
        </Card>
        <Card className="border-border/80">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Canjes realizados</p>
            <p className="text-2xl font-bold tabular-nums mt-1">{kpis.totalRedemptions}</p>
          </CardContent>
        </Card>
      </div>

      {/* Search, Category Filter & Status Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por título, código o condiciones..."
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

        <div className="inline-flex items-center p-1 rounded-lg bg-muted/60 border border-border/60 overflow-x-auto">
          {(
            [
              { key: "all", label: "Todos" },
              { key: "active", label: "Activos" },
              { key: "inactive", label: "Pausados" },
              { key: "expired", label: "Expirados" },
            ] as const
          ).map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusTab(key)}
              className={cn(
                "px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap",
                statusTab === key
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Benefits Table */}
      <Card className="border-border/80">
        <CardContent className="p-0">
          {filteredBenefits.length === 0 ? (
            <div className="text-center py-14 space-y-3">
              <Gift className="h-11 w-11 mx-auto text-muted-foreground/40" />
              <div className="space-y-1">
                <p className="font-semibold">
                  {benefits.length === 0
                    ? "No hay beneficios creados todavía"
                    : "No hay beneficios que coincidan con tu búsqueda"}
                </p>
                <p className="text-sm text-muted-foreground">
                  Usá una de las plantillas rápidas para lanzar un cupón promocional en segundos.
                </p>
              </div>
              {benefits.length === 0 && (
                <Button size="sm" onClick={openCreateDialog}>
                  <Plus className="h-4 w-4 mr-1.5" />
                  Crear primer beneficio
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Beneficio</TableHead>
                    <TableHead>Código</TableHead>
                    <TableHead>Descuento y Reglas</TableHead>
                    <TableHead>Uso / Cupo</TableHead>
                    <TableHead>Vigencia</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredBenefits.map((benefit) => {
                    const effStatus = getEffectiveStatus(benefit);
                    const pct =
                      benefit.maxUsesTotal > 0
                        ? Math.min(
                            100,
                            Math.round((benefit.currentUsesTotal / benefit.maxUsesTotal) * 100)
                          )
                        : 0;
                    const catLabel = BENEFIT_CATEGORY_LABELS[benefit.category || "general"];

                    return (
                      <TableRow key={benefit.id}>
                        <TableCell className="max-w-[260px]">
                          <div className="flex items-center gap-1.5">
                            {benefit.featured && (
                              <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500 shrink-0" />
                            )}
                            <p className="font-semibold truncate">{benefit.title}</p>
                          </div>
                          <p className="text-xs text-muted-foreground truncate mt-0.5">
                            {catLabel}
                            {benefit.description ? ` · ${benefit.description}` : ""}
                          </p>
                        </TableCell>
                        <TableCell>
                          <button
                            type="button"
                            onClick={() => handleCopyCode(benefit)}
                            className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold px-2 py-1 rounded-md bg-muted/60 hover:bg-muted transition-colors"
                            title="Copiar código"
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
                          <p className="font-semibold text-primary tabular-nums text-sm">
                            {benefit.discountType === "percentage"
                              ? `${benefit.discountValue}% OFF`
                              : `$${benefit.discountValue.toLocaleString("es-AR")} OFF`}
                          </p>
                          {(benefit.minPurchaseAmount || benefit.minPassengers) && (
                            <p className="text-[11px] text-muted-foreground tabular-nums">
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
                            </p>
                          )}
                        </TableCell>
                        <TableCell className="min-w-[130px]">
                          <div className="space-y-1">
                            <p className="text-xs tabular-nums">
                              <span className="font-semibold">{benefit.currentUsesTotal}</span>
                              {benefit.maxUsesTotal > 0
                                ? ` / ${benefit.maxUsesTotal} usos`
                                : " usos (ilimitado)"}
                            </p>
                            {benefit.maxUsesTotal > 0 && (
                              <Progress value={pct} className="h-1.5" />
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                          {format(new Date(benefit.validUntil), "dd/MM/yyyy", { locale: es })}
                        </TableCell>
                        <TableCell>
                          <span
                            className={cn(
                              "text-xs font-semibold",
                              effStatus === "active"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : effStatus === "inactive"
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-muted-foreground"
                            )}
                          >
                            {effStatus === "active"
                              ? "Activo"
                              : effStatus === "inactive"
                              ? "Pausado"
                              : "Expirado"}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => openGiftDialog(benefit)}
                              title="Regalar a pasajeros"
                              aria-label={`Regalar ${benefit.title}`}
                            >
                              <Send className="h-3.5 w-3.5 text-primary" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => handleCopyWhatsApp(benefit)}
                              title="Copiar mensaje para WhatsApp"
                              aria-label={`Compartir ${benefit.title} por WhatsApp`}
                            >
                              <Share2 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => handleDownloadCouponPng(benefit)}
                              title="Descargar imagen PNG del cupón"
                              aria-label={`Descargar PNG de ${benefit.title}`}
                            >
                              <Download className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => openDuplicateDialog(benefit)}
                              title="Duplicar beneficio"
                              aria-label={`Duplicar ${benefit.title}`}
                            >
                              <CopyPlus className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => handleToggleActiveStatus(benefit)}
                              disabled={togglingId === benefit.id}
                              title={
                                benefit.status === "active"
                                  ? "Pausar beneficio"
                                  : "Reactivar beneficio"
                              }
                              aria-label={
                                benefit.status === "active"
                                  ? `Pausar ${benefit.title}`
                                  : `Reactivar ${benefit.title}`
                              }
                            >
                              {togglingId === benefit.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : benefit.status === "active" ? (
                                <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
                              ) : (
                                <PlayCircle className="h-3.5 w-3.5 text-emerald-600" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => openRedemptionsDialog(benefit)}
                              title="Ver historial de canjes"
                              aria-label={`Ver canjes de ${benefit.title}`}
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => openEditDialog(benefit)}
                              title="Editar"
                              aria-label={`Editar ${benefit.title}`}
                            >
                              <Edit className="h-3.5 w-3.5" />
                            </Button>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-destructive"
                                  title="Eliminar"
                                  aria-label={`Eliminar ${benefit.title}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>¿Eliminar beneficio?</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    Esta acción eliminará permanentemente &ldquo;{benefit.title}&rdquo; y también borrará cualquier anuncio vinculado en la Comunidad.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                  <AlertDialogAction onClick={() => handleDelete(benefit.id)}>
                                    Eliminar
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create / Edit Dialog with Templates & Styled PNG Coupon Designer */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingBenefit ? "Editar Beneficio" : "Nuevo Beneficio"}
            </DialogTitle>
            <DialogDescription>
              Configurá el descuento, reglas mínimas, diseño visual del cupón y publicación en Comunidad.
            </DialogDescription>
          </DialogHeader>

          {/* 1-Click Campaign Templates (when creating) */}
          {!editingBenefit && (
            <div className="space-y-2 pb-2 border-b border-border/60">
              <p className="text-xs font-semibold text-muted-foreground">
                Plantillas rápidas de campaña
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {BENEFIT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className="text-left p-2.5 rounded-lg border border-border/70 bg-muted/20 hover:bg-muted/60 hover:border-primary/40 transition-colors"
                  >
                    <p className="text-xs font-semibold truncate">{tpl.label}</p>
                    <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                      {tpl.subtitle}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid md:grid-cols-5 gap-6 py-2">
            {/* Form (3 cols) */}
            <div className="md:col-span-3 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Título *</Label>
                  <Input
                    value={formData.title}
                    onChange={(e) => setFormData((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Ej: 15% OFF Verano"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Código *</Label>
                  <div className="flex gap-1.5">
                    <Input
                      value={formData.code}
                      onChange={(e) =>
                        setFormData((p) => ({ ...p, code: e.target.value.toUpperCase() }))
                      }
                      className="font-mono uppercase"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setFormData((p) => ({ ...p, code: generateBenefitCode("YTL") }))
                      }
                    >
                      Auto
                    </Button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Categoría</Label>
                  <Select
                    value={formData.category}
                    onValueChange={(v) =>
                      setFormData((p) => ({ ...p, category: v as BenefitCategory }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(BENEFIT_CATEGORY_LABELS).map(([k, label]) => (
                        <SelectItem key={k} value={k}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Visibilidad del cupón</Label>
                  <Select
                    value={formData.visibilityScope}
                    onValueChange={(v) =>
                      setFormData((p) => ({ ...p, visibilityScope: v as VisibilityScope }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="public">Público (descubrible)</SelectItem>
                      <SelectItem value="registered">Solo clientes registrados</SelectItem>
                      <SelectItem value="private">Privado (solo con código)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Descripción</Label>
                <Textarea
                  value={formData.description}
                  onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Detalle visible para el cliente al reclamar..."
                  rows={2}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Tipo de descuento</Label>
                  <Select
                    value={formData.discountType}
                    onValueChange={(v) =>
                      setFormData((p) => ({ ...p, discountType: v as DiscountType }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percentage">Porcentaje (%)</SelectItem>
                      <SelectItem value="fixed">Monto fijo ($)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Valor</Label>
                  <Input
                    type="number"
                    min={1}
                    value={formData.discountValue}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, discountValue: Number(e.target.value) || 0 }))
                    }
                  />
                </div>
              </div>

              {/* Minimum rules */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Compra mínima ARS (0 = sin mínimo)</Label>
                  <Input
                    type="number"
                    min={0}
                    step={5000}
                    value={formData.minPurchaseAmount}
                    onChange={(e) =>
                      setFormData((p) => ({
                        ...p,
                        minPurchaseAmount: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Mínimo de pasajeros</Label>
                  <Input
                    type="number"
                    min={1}
                    value={formData.minPassengers}
                    onChange={(e) =>
                      setFormData((p) => ({
                        ...p,
                        minPassengers: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Cupo total (0 = ∞)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={formData.maxUsesTotal}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, maxUsesTotal: Number(e.target.value) || 0 }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Usos por cliente</Label>
                  <Input
                    type="number"
                    min={1}
                    value={formData.maxUsesPerPassenger}
                    onChange={(e) =>
                      setFormData((p) => ({
                        ...p,
                        maxUsesPerPassenger: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Pax por uso</Label>
                  <Input
                    type="number"
                    min={1}
                    value={formData.maxPassengersPerUse}
                    onChange={(e) =>
                      setFormData((p) => ({
                        ...p,
                        maxPassengersPerUse: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Válido desde</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="w-full justify-start font-normal">
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {format(formData.validFrom, "dd/MM/yyyy", { locale: es })}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0">
                      <Calendar
                        mode="single"
                        selected={formData.validFrom}
                        onSelect={(d) => d && setFormData((p) => ({ ...p, validFrom: d }))}
                        locale={es}
                      />
                    </PopoverContent>
                  </Popover>
                </div>
                <div className="space-y-1.5">
                  <Label>Válido hasta</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="w-full justify-start font-normal">
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {format(formData.validUntil, "dd/MM/yyyy", { locale: es })}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0">
                      <Calendar
                        mode="single"
                        selected={formData.validUntil}
                        onSelect={(d) => d && setFormData((p) => ({ ...p, validUntil: d }))}
                        locale={es}
                      />
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Destinatarios</Label>
                <Select
                  value={formData.eligibleAudience}
                  onValueChange={(v) =>
                    setFormData((p) => ({ ...p, eligibleAudience: v as EligibleAudience }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos los pasajeros</SelectItem>
                    <SelectItem value="recurrent">Viajeros frecuentes</SelectItem>
                    <SelectItem value="selected">Pasajeros seleccionados</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {formData.eligibleAudience === "selected" && (
                <div className="space-y-2 p-3 rounded-lg border border-border/70 bg-muted/20">
                  <Label className="text-xs">
                    Pasajeros elegibles ({formData.selectedPassengerIds.length})
                  </Label>
                  <Input
                    value={passengerSearch}
                    onChange={(e) => setPassengerSearch(e.target.value)}
                    placeholder="Buscar pasajero por nombre o DNI..."
                    className="h-8 text-xs bg-background"
                  />
                  <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
                    {filteredPassengersForPicker.map((p) => {
                      const checked = formData.selectedPassengerIds.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => toggleSelectedPassenger(p.id)}
                          className={cn(
                            "w-full text-left px-2.5 py-1.5 rounded-md text-xs flex items-center justify-between transition-colors",
                            checked
                              ? "bg-primary/10 text-primary font-medium"
                              : "hover:bg-muted"
                          )}
                        >
                          <span className="truncate">
                            {p.fullName} {p.dni ? `· ${p.dni}` : ""}
                          </span>
                          {checked && <Check className="h-3.5 w-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {tours.length > 0 && (
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    Viajes aplicables (
                    {formData.applicableTripIds.length === 0
                      ? "Todos los viajes"
                      : `${formData.applicableTripIds.length} seleccionados`}
                    )
                  </Label>
                  <div className="max-h-24 overflow-y-auto rounded-lg border border-border/70 p-2 space-y-1">
                    {tours.slice(0, 40).map((tour) => {
                      const selected = formData.applicableTripIds.includes(tour.id);
                      return (
                        <button
                          key={tour.id}
                          type="button"
                          onClick={() => toggleApplicableTrip(tour.id)}
                          className={cn(
                            "w-full text-left px-2 py-1 rounded text-xs flex items-center justify-between",
                            selected
                              ? "bg-primary/10 text-primary font-medium"
                              : "hover:bg-muted"
                          )}
                        >
                          <span className="truncate">{tour.destination}</span>
                          {selected && <X className="h-3 w-3 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label>Términos y condiciones (opcional)</Label>
                <Textarea
                  value={formData.terms}
                  onChange={(e) => setFormData((p) => ({ ...p, terms: e.target.value }))}
                  placeholder="Ej: No acumulable con otras promociones. Sujeto a disponibilidad..."
                  rows={2}
                />
              </div>

              <div className="flex flex-col gap-3 pt-1">
                <div className="flex items-center justify-between gap-3 rounded-lg border border-border/70 px-3 py-2.5">
                  <div>
                    <p className="text-sm font-medium">Destacar beneficio</p>
                    <p className="text-xs text-muted-foreground">
                      Aparece resaltado para los clientes en su billetera.
                    </p>
                  </div>
                  <Switch
                    checked={formData.featured}
                    onCheckedChange={(v) => setFormData((p) => ({ ...p, featured: v }))}
                  />
                </div>

                {!editingBenefit && (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border/70 px-3 py-2.5">
                    <div>
                      <p className="text-sm font-medium">Anunciar automáticamente en Comunidad</p>
                      <p className="text-xs text-muted-foreground">
                        Crea una publicación con este cupón listo para reclamar.
                      </p>
                    </div>
                    <Switch
                      checked={formData.publishToCommunity}
                      onCheckedChange={(v) =>
                        setFormData((p) => ({ ...p, publishToCommunity: v }))
                      }
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Live Styled Coupon Designer (2 cols) */}
            <div className="md:col-span-2 space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Estudio de diseño del cupón
                </p>

                <CouponVisualCard
                  title={formData.title || "Título del beneficio"}
                  description={formData.description || "Descripción visible para el cliente."}
                  code={formData.code || "CODIGO"}
                  discountType={formData.discountType}
                  discountValue={formData.discountValue}
                  category={formData.category}
                  validUntil={formData.validUntil}
                  quotaLabel={
                    formData.maxUsesTotal > 0 ? `${formData.maxUsesTotal} usos` : "Cupo ilimitado"
                  }
                  terms={formData.terms}
                  design={formData.design}
                  logoUrl={siteLogoUrl}
                />
              </div>

              {/* Designer Controls */}
              <div className="space-y-3.5 rounded-xl border border-border/70 bg-muted/20 p-3.5">
                <div className="space-y-1.5">
                  <Label className="text-xs">Plantilla visual</Label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {COUPON_DESIGN_PRESETS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setFormData((p) => ({
                            ...p,
                            design: {
                              ...p.design,
                              layoutPreset: opt.id,
                              showDashedCut:
                                opt.id === "ticket" ? true : p.design?.showDashedCut ?? false,
                            },
                          }))
                        }
                        className={cn(
                          "px-2 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap",
                          resolvedDesign.layoutPreset === opt.id
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border/70 bg-background hover:bg-muted"
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Paletas rápidas y colores</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    {COUPON_COLOR_PALETTES.map((pal) => (
                      <button
                        key={pal.label}
                        type="button"
                        onClick={() =>
                          setFormData((p) => ({
                            ...p,
                            design: {
                              ...p.design,
                              accentColor: pal.accentColor,
                              secondaryColor: pal.secondaryColor,
                            },
                          }))
                        }
                        aria-label={`Paleta ${pal.label}`}
                        title={pal.label}
                        className={cn(
                          "w-7 h-7 rounded-full border-2 transition-transform overflow-hidden",
                          resolvedDesign.accentColor.toLowerCase() === pal.accentColor.toLowerCase()
                            ? "border-foreground scale-110"
                            : "border-border/60"
                        )}
                        style={{
                          background: `linear-gradient(135deg, ${pal.accentColor} 55%, ${pal.secondaryColor} 55%)`,
                        }}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-border/70 bg-background text-xs">
                      <span className="text-muted-foreground">Acento</span>
                      <input
                        type="color"
                        value={resolvedDesign.accentColor}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            design: { ...p.design, accentColor: e.target.value },
                          }))
                        }
                        className="w-6 h-5 cursor-pointer bg-transparent border-0 p-0"
                        aria-label="Color principal del cupón"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-border/70 bg-background text-xs">
                      <span className="text-muted-foreground">Fondo</span>
                      <input
                        type="color"
                        value={resolvedDesign.secondaryColor}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            design: { ...p.design, secondaryColor: e.target.value },
                          }))
                        }
                        className="w-6 h-5 cursor-pointer bg-transparent border-0 p-0"
                        aria-label="Color secundario del cupón"
                      />
                    </label>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Trama de fondo</Label>
                  <div className="grid grid-cols-5 gap-1">
                    {COUPON_PATTERN_OPTIONS.map((pat) => (
                      <button
                        key={pat.id}
                        type="button"
                        onClick={() =>
                          setFormData((p) => ({
                            ...p,
                            design: { ...p.design, pattern: pat.id },
                          }))
                        }
                        className={cn(
                          "px-1.5 py-1.5 rounded-md text-[11px] font-medium border transition-colors truncate",
                          resolvedDesign.pattern === pat.id
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border/70 bg-background hover:bg-muted"
                        )}
                      >
                        {pat.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Subtítulo / Etiqueta</Label>
                    <Input
                      value={formData.design?.badgeText || ""}
                      onChange={(e) =>
                        setFormData((p) => ({
                          ...p,
                          design: { ...p.design, badgeText: e.target.value },
                        }))
                      }
                      placeholder="Ej: Edición limitada"
                      className="h-8 text-xs bg-background"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Pie personalizado</Label>
                    <Input
                      value={formData.design?.footerText || ""}
                      onChange={(e) =>
                        setFormData((p) => ({
                          ...p,
                          design: { ...p.design, footerText: e.target.value },
                        }))
                      }
                      placeholder="Ej: Presentalo al reservar"
                      className="h-8 text-xs bg-background"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs">Imagen de fondo (opcional)</Label>
                    {resolvedDesign.backgroundImageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setFormData((p) => ({
                            ...p,
                            design: { ...p.design, backgroundImageUrl: "" },
                          }))
                        }
                        className="text-[11px] text-destructive hover:underline"
                      >
                        Quitar fondo
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={uploadingCouponBg}
                      onChange={handleUploadCouponBg}
                      className="h-8 text-xs bg-background file:mr-2 file:py-0.5 file:px-2 file:rounded file:border-0 file:bg-primary/10 file:text-primary file:text-xs"
                    />
                    {uploadingCouponBg && (
                      <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
                    )}
                  </div>
                </div>

                <div className="space-y-2 pt-1 border-t border-border/60">
                  <div className="flex items-center justify-between text-xs">
                    <span>Mostrar logo de la empresa</span>
                    <Switch
                      checked={resolvedDesign.showLogo}
                      onCheckedChange={(v) =>
                        setFormData((p) => ({
                          ...p,
                          design: { ...p.design, showLogo: v },
                        }))
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span>Línea de corte tipo ticket</span>
                    <Switch
                      checked={resolvedDesign.showDashedCut}
                      onCheckedChange={(v) =>
                        setFormData((p) => ({
                          ...p,
                          design: { ...p.design, showDashedCut: v },
                        }))
                      }
                    />
                  </div>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full bg-background"
                  onClick={() => handleDownloadCouponPng(formData)}
                >
                  <Download className="h-3.5 w-3.5 mr-1.5" />
                  Descargar cupón en PNG
                </Button>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSubmit} disabled={isSaving}>
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Guardando...
                </>
              ) : editingBenefit ? (
                "Guardar Cambios"
              ) : (
                "Crear Beneficio"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Gift Benefit Directly to Passengers Dialog */}
      <Dialog
        open={giftDialog.open}
        onOpenChange={(open) => setGiftDialog((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Regalar cupón a pasajeros</DialogTitle>
            <DialogDescription>
              Acreditá &ldquo;{giftDialog.benefit?.title}&rdquo; ({giftDialog.benefit?.code}) directo en la billetera Mis Beneficios de los pasajeros elegidos.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={giftDialog.search}
                  onChange={(e) => setGiftDialog((p) => ({ ...p, search: e.target.value }))}
                  placeholder="Buscar por nombre, DNI o email..."
                  className="pl-9 h-9"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setGiftDialog((p) => ({
                    ...p,
                    selectedIds:
                      p.selectedIds.length === passengers.length
                        ? []
                        : passengers.map((pax) => pax.id),
                  }))
                }
              >
                {giftDialog.selectedIds.length === passengers.length
                  ? "Limpiar"
                  : `Todos (${passengers.length})`}
              </Button>
            </div>

            <div className="max-h-60 overflow-y-auto rounded-lg border border-border/70 p-2 space-y-1">
              {filteredGiftPassengers.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">
                  No se encontraron pasajeros.
                </p>
              ) : (
                filteredGiftPassengers.map((p) => {
                  const selected = giftDialog.selectedIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        setGiftDialog((prev) => ({
                          ...prev,
                          selectedIds: prev.selectedIds.includes(p.id)
                            ? prev.selectedIds.filter((id) => id !== p.id)
                            : [...prev.selectedIds, p.id],
                        }))
                      }
                      className={cn(
                        "w-full text-left px-3 py-2 rounded-md text-xs flex items-center justify-between transition-colors",
                        selected
                          ? "bg-primary/10 text-primary font-medium"
                          : "hover:bg-muted"
                      )}
                    >
                      <span className="truncate">
                        {p.fullName} {p.dni ? `· DNI ${p.dni}` : ""}
                      </span>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>

            <p className="text-xs text-muted-foreground tabular-nums">
              {giftDialog.selectedIds.length} pasajero
              {giftDialog.selectedIds.length === 1 ? "" : "s"} seleccionado
              {giftDialog.selectedIds.length === 1 ? "" : "s"}
            </p>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setGiftDialog((prev) => ({ ...prev, open: false }))}
            >
              Cancelar
            </Button>
            <Button
              onClick={handleConfirmGift}
              disabled={giftDialog.sending || giftDialog.selectedIds.length === 0}
            >
              {giftDialog.sending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Enviando...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 mr-1.5" />
                  Enviar cupón ({giftDialog.selectedIds.length})
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Live Code Validator & Counter Redemption Dialog */}
      <Dialog
        open={validatorDialog.open}
        onOpenChange={(open) => setValidatorDialog((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Validar y Canjear Código en Mostrador</DialogTitle>
            <DialogDescription>
              Verificá si un cupón es válido, calculá el ahorro exacto y registrá el canje al instante.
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
                <span>No se encontró ningún beneficio con ese código.</span>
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
                    Código {validatorDialog.foundBenefit.code} · Usos:{" "}
                    {validatorDialog.foundBenefit.currentUsesTotal}
                    {validatorDialog.foundBenefit.maxUsesTotal > 0
                      ? ` / ${validatorDialog.foundBenefit.maxUsesTotal}`
                      : " / ∞"}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Monto de la reserva (ARS)</Label>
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
                    <Label className="text-xs">Cantidad de pasajeros</Label>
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
                    <Label className="text-xs">Nombre del cliente (para el registro)</Label>
                    <Input
                      value={validatorDialog.passengerName}
                      onChange={(e) =>
                        setValidatorDialog((p) => ({ ...p, passengerName: e.target.value }))
                      }
                      placeholder="Ej: Laura González"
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
                            Código válido para aplicar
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
                  "Registrar canje ahora"
                )}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Redemptions Dialog */}
      <Dialog
        open={redemptionsDialog.open}
        onOpenChange={(open) => setRedemptionsDialog((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Historial de Canjes</DialogTitle>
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
              Todavía no se registró ningún canje para este beneficio.
            </p>
          ) : (
            <div className="space-y-2.5">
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
                        {r.source === "manual"
                          ? "Mostrador"
                          : r.source === "auto"
                          ? "Automático"
                          : "Reserva"}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-semibold text-primary tabular-nums block">
                        {r.discountType === "percentage"
                          ? `${r.discountApplied}% OFF`
                          : `$${r.discountApplied.toLocaleString("es-AR")}`}
                      </span>
                      {typeof r.savingsAmount === "number" && r.savingsAmount > 0 && (
                        <span className="text-[11px] text-emerald-600 dark:text-emerald-400 tabular-nums">
                          Ahorro ${r.savingsAmount.toLocaleString("es-AR")}
                        </span>
                      )}
                    </div>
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

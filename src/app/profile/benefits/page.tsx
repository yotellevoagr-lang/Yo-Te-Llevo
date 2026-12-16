"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { useAuth } from "@/components/auth/auth-provider";
import { useFeatureVisibility } from "@/hooks/use-feature-visibility";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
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
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ArrowLeft,
  Gift,
  Ticket,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  ArrowRight,
  Copy,
  Check,
  Sparkles,
  MessageCircle,
  Compass,
  Lock,
  EyeOff,
  QrCode,
  Share2,
  Award,
  Star,
} from "lucide-react";
import { format, differenceInDays } from "date-fns";
import { es } from "date-fns/locale";
import {
  getPassengerBenefits,
  getAvailableBenefitsForUser,
  getPassengerRedemptions,
  claimBenefit,
  getBenefitByCode,
} from "@/lib/benefits-services";
import { getAllFromCollection_client, getDocumentById } from "@/lib/firestore-services";
import type {
  Benefit,
  BenefitRedemption,
  GeneralSettings,
  PassengerBenefit,
  Reservation,
} from "@/lib/types";
import {
  BENEFIT_CATEGORY_LABELS,
  buildBenefitWhatsAppText,
  computeLoyaltyTier,
} from "@/lib/community-benefits-utils";
import { CouponVisualCard } from "@/components/benefits/coupon-visual-card";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

type BenefitTab = "available" | "used" | "expired" | "all";

export default function MyBenefitsPage() {
  const { user, userRole, loading: authLoading } = useAuth();
  const { visibility, loaded: visLoaded } = useFeatureVisibility();
  const router = useRouter();
  const { toast } = useToast();

  const [benefits, setBenefits] = useState<PassengerBenefit[]>([]);
  const [discoverableBenefits, setDiscoverableBenefits] = useState<Benefit[]>([]);
  const [redemptions, setRedemptions] = useState<BenefitRedemption[]>([]);
  const [userTripsCount, setUserTripsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<BenefitTab>("available");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [redeemCode, setRedeemCode] = useState("");
  const [isRedeeming, setIsRedeeming] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [siteLogoUrl, setSiteLogoUrl] = useState<string | null>(null);

  const [qrModal, setQrModal] = useState<{
    open: boolean;
    benefit: PassengerBenefit | null;
    dataUrl: string | null;
  }>({ open: false, benefit: null, dataUrl: null });

  const isAdminPreview = userRole === "admin" && !visibility.benefitsClients;
  const canViewBenefits = visibility.benefitsClients || userRole === "admin";

  const loadBenefits = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [owned, availableForUser, userRedemptions, allReservations, generalSettings] = await Promise.all([
        getPassengerBenefits(user.id),
        getAvailableBenefitsForUser(user.id).catch(() => [] as Benefit[]),
        getPassengerRedemptions(user.id).catch(() => [] as BenefitRedemption[]),
        getAllFromCollection_client<Reservation>("reservations").catch(() => [] as Reservation[]),
        getDocumentById<GeneralSettings>("settings", "general").catch(() => null),
      ]);
      setBenefits(owned);
      setRedemptions(userRedemptions);
      setSiteLogoUrl(generalSettings?.logoUrl || null);
      const ownedIds = new Set(owned.map((b) => b.benefitId));
      setDiscoverableBenefits(availableForUser.filter((b) => !ownedIds.has(b.id)));

      const tripsForUser = allReservations.filter(
        (r) =>
          Array.isArray(r.passengerIds) &&
          r.passengerIds.includes(user.id) &&
          r.status !== "Cancelado"
      );
      setUserTripsCount(tripsForUser.length);
    } catch (error) {
      console.error("Error loading benefits:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!visLoaded) return;
    if (!canViewBenefits) {
      setLoading(false);
      return;
    }
    if (user) {
      loadBenefits();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [user, authLoading, visLoaded, canViewBenefits]);

  const handleGoBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/profile");
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      toast({
        title: "Código copiado",
        description: `Pegá ${code} al confirmar tu próxima reserva.`,
      });
      setTimeout(() => {
        setCopiedCode((prev) => (prev === code ? null : prev));
      }, 2200);
    } catch {
      toast({
        title: "No se pudo copiar",
        description: "Copiá el código manualmente.",
        variant: "destructive",
      });
    }
  };

  const handleShareBenefit = async (benefit: PassengerBenefit) => {
    const msg = buildBenefitWhatsAppText({
      title: benefit.title,
      code: benefit.benefitCode,
      discountType: benefit.discountType,
      discountValue: benefit.discountValue,
      description: benefit.description,
      validUntil: benefit.expiresAt,
      minPurchaseAmount: benefit.minPurchaseAmount,
      minPassengers: benefit.minPassengers,
    });
    try {
      await navigator.clipboard.writeText(msg);
      toast({
        title: "Beneficio copiado",
        description: "Listo para compartir por WhatsApp.",
      });
    } catch {
      toast({ title: "No se pudo copiar", variant: "destructive" });
    }
  };

  const openQrModal = async (benefit: PassengerBenefit) => {
    setQrModal({ open: true, benefit, dataUrl: null });
    try {
      const url = await QRCode.toDataURL(benefit.benefitCode, {
        width: 260,
        margin: 2,
        color: { dark: "#0F172A", light: "#FFFFFF" },
      });
      setQrModal({ open: true, benefit, dataUrl: url });
    } catch {
      setQrModal({ open: true, benefit, dataUrl: null });
    }
  };

  const handleRedeemCode = async () => {
    if (!redeemCode.trim() || !user) return;

    setIsRedeeming(true);
    try {
      const benefit = await getBenefitByCode(redeemCode.trim());

      if (!benefit) {
        toast({
          title: "Código no encontrado",
          description: "El código ingresado no existe o ya no está vigente.",
          variant: "destructive",
        });
        return;
      }

      const result = await claimBenefit(
        benefit.id,
        user.id,
        (user as any).fullName || (user as any).name || "Usuario"
      );

      if (result.success) {
        toast({
          title: "¡Beneficio agregado!",
          description: `"${benefit.title}" ya está listo para usar en tus viajes.`,
        });
        setRedeemCode("");
        setActiveTab("available");
        await loadBenefits();
      } else {
        toast({
          title: "No se pudo canjear",
          description: result.error,
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: "Error",
        description: "No se pudo procesar el código.",
        variant: "destructive",
      });
    } finally {
      setIsRedeeming(false);
    }
  };

  const handleClaimDiscoverable = async (benefit: Benefit) => {
    if (!user) return;
    setClaimingId(benefit.id);
    try {
      const result = await claimBenefit(
        benefit.id,
        user.id,
        (user as any).fullName || (user as any).name || "Usuario"
      );
      if (result.success) {
        toast({
          title: "¡Beneficio reclamado!",
          description: `"${benefit.title}" ya está en tus beneficios disponibles.`,
        });
        setActiveTab("available");
        await loadBenefits();
      } else {
        toast({
          title: "No se pudo reclamar",
          description: result.error,
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: "Error",
        description: "No se pudo reclamar el beneficio.",
        variant: "destructive",
      });
    } finally {
      setClaimingId(null);
    }
  };

  const loyalty = useMemo(() => computeLoyaltyTier(userTripsCount), [userTripsCount]);

  const totalSavings = useMemo(
    () =>
      redemptions.reduce((sum, r) => {
        if (typeof r.savingsAmount === "number" && r.savingsAmount > 0) {
          return sum + r.savingsAmount;
        }
        if (r.discountType === "fixed") return sum + (r.discountApplied || 0);
        return sum;
      }, 0),
    [redemptions]
  );

  const counts = useMemo(() => {
    const available = benefits.filter((b) => b.status === "available");
    const used = benefits.filter((b) => b.status === "used");
    const expired = benefits.filter((b) => b.status === "expired");
    return { available, used, expired };
  }, [benefits]);

  const visibleBenefits = useMemo(() => {
    const base =
      activeTab === "available"
        ? counts.available
        : activeTab === "used"
        ? counts.used
        : activeTab === "expired"
        ? counts.expired
        : benefits;

    if (categoryFilter === "all") return base;
    return base.filter((b) => (b.category || "general") === categoryFilter);
  }, [activeTab, categoryFilter, benefits, counts]);

  if (authLoading || !visLoaded) {
    return (
      <div className="flex flex-col min-h-screen bg-background">
        <SiteHeader />
        <main className="flex-1 flex items-center justify-center py-16">
          <Loader2 className="h-9 w-9 animate-spin text-primary" />
        </main>
        <SiteFooter />
      </div>
    );
  }

  if (!canViewBenefits) {
    return (
      <div className="flex flex-col min-h-screen bg-background">
        <SiteHeader />
        <main className="flex-1 py-16">
          <div className="container max-w-lg">
            <Card className="border-border/80">
              <CardContent className="p-8 text-center space-y-5">
                <div className="mx-auto w-14 h-14 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h1 className="text-xl font-bold font-headline">
                    Beneficios no disponibles por el momento
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    Esta sección está temporalmente oculta. Podés volver a tu perfil o explorar nuestros viajes.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <Button variant="outline" size="sm" onClick={handleGoBack}>
                    <ArrowLeft className="w-4 h-4 mr-1.5" />
                    Volver atrás
                  </Button>
                  <Button asChild size="sm">
                    <Link href="/profile">Ir a Mi Perfil</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </main>
        <SiteFooter />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex flex-col min-h-screen bg-background">
        <SiteHeader />
        <main className="flex-1 py-16">
          <div className="container max-w-lg">
            <Card className="border-border/80">
              <CardContent className="p-8 text-center space-y-5">
                <div className="mx-auto w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
                  <Gift className="w-7 h-7" />
                </div>
                <div className="space-y-1.5">
                  <h1 className="text-2xl font-bold font-headline">Mis Beneficios</h1>
                  <p className="text-sm text-muted-foreground">
                    Iniciá sesión para acceder al Club de Viajeros, guardar cupones y aplicar descuentos en tus próximos viajes.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" size="sm" onClick={handleGoBack}>
                    <ArrowLeft className="w-4 h-4 mr-1.5" />
                    Volver
                  </Button>
                  <Button asChild size="sm">
                    <Link href="/login">Iniciar Sesión</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </main>
        <SiteFooter />
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-muted/20">
      <SiteHeader />

      {/* QR Code Modal for Counter Redemption */}
      <Dialog
        open={qrModal.open}
        onOpenChange={(open) => setQrModal((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="max-w-sm text-center">
          <DialogHeader>
            <DialogTitle className="text-center">QR del Cupón</DialogTitle>
            <DialogDescription className="text-center">
              Mostrá este código en la agencia o dictalo al confirmar tu reserva.
            </DialogDescription>
          </DialogHeader>
          {qrModal.benefit && (
            <div className="space-y-4 py-2 flex flex-col items-center">
              <div className="p-3 bg-white rounded-2xl border border-border/80">
                {qrModal.dataUrl ? (
                  <img
                    src={qrModal.dataUrl}
                    alt={`QR ${qrModal.benefit.benefitCode}`}
                    className="w-52 h-52 object-contain"
                  />
                ) : (
                  <div className="w-52 h-52 flex items-center justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  </div>
                )}
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-base">{qrModal.benefit.title}</p>
                <p className="font-mono text-lg font-bold tracking-wider text-primary">
                  {qrModal.benefit.benefitCode}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  Válido hasta{" "}
                  {format(new Date(qrModal.benefit.expiresAt), "dd/MM/yyyy", { locale: es })}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => handleCopyCode(qrModal.benefit!.benefitCode)}
              >
                <Copy className="h-3.5 w-3.5 mr-1.5" />
                Copiar código
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <main className="flex-1 py-8 md:py-12">
        <div className="container max-w-4xl space-y-6">
          {/* Top Navigation Bar with Back Button */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="rounded-xl -ml-2 text-muted-foreground hover:text-foreground"
            >
              <Link href="/profile">
                <ArrowLeft className="mr-1.5 h-4 w-4" />
                Volver a Mi Perfil
              </Link>
            </Button>

            <div className="flex flex-wrap items-center gap-2">
              {visibility.communityClients && (
                <Button asChild variant="outline" size="sm" className="rounded-xl">
                  <Link href="/community">
                    <MessageCircle className="mr-1.5 h-4 w-4 text-primary" />
                    Comunidad
                  </Link>
                </Button>
              )}
              <Button asChild variant="outline" size="sm" className="rounded-xl">
                <Link href="/tours">
                  <Compass className="mr-1.5 h-4 w-4 text-primary" />
                  Explorar Viajes
                </Link>
              </Button>
            </div>
          </div>

          {/* Admin preview notice when hidden from clients */}
          {isAdminPreview && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-sm">
              <div className="flex items-center gap-2.5">
                <EyeOff className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="text-foreground/90">
                  <strong>Vista previa de administrador:</strong> Beneficios está oculta para los clientes.
                </span>
              </div>
              <Button asChild size="sm" variant="outline" className="shrink-0 h-8">
                <Link href="/admin/dashboard/benefits">Configurar visibilidad</Link>
              </Button>
            </div>
          )}

          {/* Club de Viajeros / Loyalty Tier Card */}
          <Card className="border-border/80 rounded-2xl">
            <CardContent className="p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                    <Award className="h-4 w-4 shrink-0" />
                    <span>Club de Viajeros · Nivel {loyalty.name}</span>
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold font-headline">
                    Mis Beneficios y Descuentos
                  </h1>
                  <p className="text-sm text-muted-foreground max-w-xl">
                    Canjeá códigos promocionales, presentá tu QR en mostrador y desbloqueá beneficios exclusivos viajando con nosotros.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-4 sm:gap-6 shrink-0 pt-2 lg:pt-0 lg:pl-6 lg:border-l border-border/60">
                  <div>
                    <p className="text-xs text-muted-foreground">Disponibles</p>
                    <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {counts.available.length}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Viajes</p>
                    <p className="text-2xl font-bold text-foreground tabular-nums">
                      {loyalty.tripsCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Ahorrado</p>
                    <p className="text-xl sm:text-2xl font-bold text-primary tabular-nums">
                      ${totalSavings.toLocaleString("es-AR")}
                    </p>
                  </div>
                </div>
              </div>

              {/* Tier Progress */}
              <div className="space-y-2 pt-4 border-t border-border/60">
                <div className="flex items-center justify-between text-xs gap-2 flex-wrap">
                  <span className="font-medium text-foreground">
                    {loyalty.nextTierName
                      ? `Te faltan ${loyalty.tripsToNext} viaje${loyalty.tripsToNext === 1 ? "" : "s"} para alcanzar el nivel ${loyalty.nextTierName}`
                      : "¡Alcanzaste el nivel máximo del Club de Viajeros!"}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {loyalty.progressPercent}%
                  </span>
                </div>
                <Progress value={loyalty.progressPercent} className="h-2" />
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground pt-0.5">
                  {loyalty.perks.map((perk, idx) => (
                    <span key={idx}>· {perk}</span>
                  ))}
                </div>
              </div>

              {/* Inline Redeem Code Bar */}
              <div className="pt-4 border-t border-border/60">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex items-center gap-2 text-sm font-medium shrink-0">
                    <Ticket className="h-4 w-4 text-primary" />
                    <span>¿Tenés un código promocional?</span>
                  </div>
                  <div className="flex gap-2 flex-1">
                    <Input
                      value={redeemCode}
                      onChange={(e) => setRedeemCode(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleRedeemCode();
                        }
                      }}
                      placeholder="Ej: VERANO2026"
                      className="font-mono uppercase bg-background h-9"
                    />
                    <Button
                      size="sm"
                      className="h-9 px-4 shrink-0"
                      onClick={handleRedeemCode}
                      disabled={!redeemCode.trim() || isRedeeming}
                    >
                      {isRedeeming ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        "Canjear"
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Status & Category Filter Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 rounded-xl bg-muted/60 border border-border/60 overflow-x-auto">
              {(
                [
                  { key: "available", label: `Disponibles (${counts.available.length})` },
                  { key: "used", label: `Usados (${counts.used.length})` },
                  { key: "expired", label: `Expirados (${counts.expired.length})` },
                  { key: "all", label: `Todos (${benefits.length})` },
                ] as const
              ).map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={cn(
                    "px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap tabular-nums",
                    activeTab === key
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-full sm:w-[190px] h-9 bg-card text-xs">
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

          {/* Owned Benefits List */}
          {loading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : visibleBenefits.length === 0 ? (
            <Card className="border-border/80 rounded-2xl">
              <CardContent className="py-12 text-center space-y-3">
                <Gift className="h-12 w-12 mx-auto text-muted-foreground/40" />
                <div className="space-y-1">
                  <h2 className="text-base font-semibold">
                    {activeTab === "available"
                      ? "No tenés cupones disponibles con este filtro"
                      : activeTab === "used"
                      ? "Todavía no utilizaste ningún beneficio"
                      : activeTab === "expired"
                      ? "No tenés beneficios expirados"
                      : "Aún no tenés beneficios en tu billetera"}
                  </h2>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto">
                    Ingresá un código arriba, reclamá una oferta activa abajo o explorá las novedades de la comunidad.
                  </p>
                </div>
                {visibility.communityClients && (
                  <Button asChild variant="outline" size="sm">
                    <Link href="/community">
                      Ver novedades en Comunidad
                      <ArrowRight className="h-4 w-4 ml-1.5" />
                    </Link>
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4">
              {visibleBenefits.map((benefit) => {
                const expiresDate = new Date(benefit.expiresAt);
                const daysLeft = differenceInDays(expiresDate, new Date());
                const isAvailable = benefit.status === "available";
                const isExpiringSoon = isAvailable && daysLeft <= 7;
                const isCopied = copiedCode === benefit.benefitCode;
                const discountLabel =
                  benefit.discountType === "percentage"
                    ? `${benefit.discountValue}%`
                    : `$${benefit.discountValue.toLocaleString("es-AR")}`;
                const targetHref =
                  benefit.applicableTripIds.length === 1
                    ? `/booking/${benefit.applicableTripIds[0]}`
                    : "/tours";

                const hasCustomDesign = Boolean(benefit.design);

                return (
                  <Card
                    key={benefit.id}
                    className={cn(
                      "rounded-2xl border-border/80 transition-colors overflow-hidden",
                      !isAvailable && "opacity-75 bg-muted/20"
                    )}
                  >
                    {hasCustomDesign && (
                      <div className="p-4 sm:p-5 pb-0">
                        <CouponVisualCard
                          title={benefit.title}
                          description={benefit.description}
                          code={benefit.benefitCode}
                          discountType={benefit.discountType}
                          discountValue={benefit.discountValue}
                          category={benefit.category}
                          validUntil={benefit.expiresAt}
                          terms={benefit.terms}
                          design={benefit.design}
                          logoUrl={siteLogoUrl}
                          compact
                          dimmed={!isAvailable}
                        />
                      </div>
                    )}
                    <CardContent className="p-5 sm:p-6">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                        {/* Left: Discount display + info */}
                        <div className="flex items-start gap-4 min-w-0">
                          {!hasCustomDesign && (
                          <div
                            className={cn(
                              "w-20 sm:w-24 shrink-0 rounded-xl border p-3 text-center flex flex-col items-center justify-center",
                              isAvailable
                                ? "bg-primary/[0.06] border-primary/25 text-primary"
                                : "bg-muted border-border/60 text-muted-foreground"
                            )}
                          >
                            <span className="text-xl sm:text-2xl font-extrabold font-headline tabular-nums leading-none">
                              {discountLabel}
                            </span>
                            <span className="text-[11px] font-semibold mt-1 uppercase tracking-wide">
                              OFF
                            </span>
                          </div>
                          )}

                          <div className="space-y-1.5 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap text-xs">
                              {isAvailable ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Disponible
                                </span>
                              ) : benefit.status === "used" ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-muted-foreground">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Usado
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-semibold text-muted-foreground">
                                  <XCircle className="h-3.5 w-3.5" />
                                  Expirado
                                </span>
                              )}

                              {benefit.category && (
                                <>
                                  <span aria-hidden="true" className="text-muted-foreground">
                                    ·
                                  </span>
                                  <span className="text-muted-foreground">
                                    {BENEFIT_CATEGORY_LABELS[benefit.category]}
                                  </span>
                                </>
                              )}

                              {benefit.featured && isAvailable && (
                                <>
                                  <span aria-hidden="true" className="text-muted-foreground">
                                    ·
                                  </span>
                                  <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                                    <Star className="h-3 w-3 fill-current" />
                                    Destacado
                                  </span>
                                </>
                              )}

                              {benefit.giftedBy && (
                                <>
                                  <span aria-hidden="true" className="text-muted-foreground">
                                    ·
                                  </span>
                                  <span className="font-medium text-primary">
                                    Regalo de la agencia
                                  </span>
                                </>
                              )}

                              <span aria-hidden="true" className="text-muted-foreground">
                                ·
                              </span>

                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 tabular-nums",
                                  isExpiringSoon
                                    ? "text-destructive font-semibold"
                                    : "text-muted-foreground"
                                )}
                              >
                                <Clock className="h-3 w-3" />
                                {benefit.status === "used" && benefit.usedAt
                                  ? `Usado el ${format(new Date(benefit.usedAt), "dd/MM/yyyy", {
                                      locale: es,
                                    })}`
                                  : isExpiringSoon
                                  ? daysLeft <= 0
                                    ? "Vence hoy"
                                    : `Vence en ${daysLeft} día${daysLeft === 1 ? "" : "s"}`
                                  : `Válido hasta ${format(expiresDate, "dd/MM/yyyy", {
                                      locale: es,
                                    })}`}
                              </span>
                            </div>

                            <h3 className="font-semibold text-base sm:text-lg leading-snug">
                              {benefit.title}
                            </h3>

                            {benefit.description && (
                              <p className="text-sm text-muted-foreground">
                                {benefit.description}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-muted-foreground">
                              <span>
                                Código:{" "}
                                <code className="font-mono font-semibold text-foreground">
                                  {benefit.benefitCode}
                                </code>
                              </span>
                              {benefit.minPurchaseAmount && benefit.minPurchaseAmount > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">
                                    Compra mín. ${benefit.minPurchaseAmount.toLocaleString("es-AR")}
                                  </span>
                                </>
                              )}
                              {benefit.minPassengers && benefit.minPassengers > 1 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">
                                    Desde {benefit.minPassengers} pasajeros
                                  </span>
                                </>
                              )}
                              {benefit.remainingUses > 1 && isAvailable && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">
                                    Hasta {benefit.remainingUses} pax por uso
                                  </span>
                                </>
                              )}
                            </div>

                            {benefit.terms && (
                              <p className="text-[11px] text-muted-foreground/90 pt-0.5">
                                Condiciones: {benefit.terms}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Right: Actions */}
                        {isAvailable && (
                          <div className="flex sm:flex-col items-stretch gap-2 shrink-0 sm:min-w-[162px]">
                            <div className="flex gap-1.5">
                              <Button
                                variant="outline"
                                size="sm"
                                className="flex-1 h-9 text-xs font-mono"
                                onClick={() => handleCopyCode(benefit.benefitCode)}
                              >
                                {isCopied ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                                    Copiado
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5 mr-1" />
                                    Copiar
                                  </>
                                )}
                              </Button>
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-9 w-9 shrink-0"
                                onClick={() => openQrModal(benefit)}
                                title="Mostrar QR del cupón"
                                aria-label={`Ver QR de ${benefit.title}`}
                              >
                                <QrCode className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-9 w-9 shrink-0"
                                onClick={() => handleShareBenefit(benefit)}
                                title="Compartir por WhatsApp"
                                aria-label={`Compartir ${benefit.title}`}
                              >
                                <Share2 className="h-4 w-4" />
                              </Button>
                            </div>
                            <Button asChild size="sm" className="h-9 text-xs">
                              <Link href={targetHref}>
                                Usar en un viaje
                                <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                              </Link>
                            </Button>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Discoverable Benefits Section */}
          {!loading && discoverableBenefits.length > 0 && (
            <section className="space-y-4 pt-4">
              <div className="space-y-0.5">
                <h2 className="text-lg sm:text-xl font-headline font-bold flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-primary" />
                  Beneficios disponibles para reclamar
                </h2>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  Ofertas activas que podés sumar ahora mismo a tu cuenta con un clic.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                {discoverableBenefits.map((benefit) => (
                  <CouponVisualCard
                    key={benefit.id}
                    title={benefit.title}
                    description={benefit.description}
                    code={benefit.code}
                    discountType={benefit.discountType}
                    discountValue={benefit.discountValue}
                    category={benefit.category}
                    validUntil={benefit.validUntil}
                    terms={
                      [
                        benefit.minPurchaseAmount
                          ? `Mín. $${benefit.minPurchaseAmount.toLocaleString("es-AR")}`
                          : "",
                        benefit.minPassengers && benefit.minPassengers > 1
                          ? `${benefit.minPassengers}+ pax`
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" · ") || benefit.terms
                    }
                    design={benefit.design}
                    logoUrl={siteLogoUrl}
                    compact
                    footerActions={
                      <Button
                        size="sm"
                        variant={benefit.design?.layoutPreset === "minimal" ? "default" : "secondary"}
                        onClick={() => handleClaimDiscoverable(benefit)}
                        disabled={claimingId === benefit.id}
                        className="h-8 text-xs font-semibold"
                      >
                        {claimingId === benefit.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <>
                            <Gift className="h-3.5 w-3.5 mr-1.5" />
                            Reclamar
                          </>
                        )}
                      </Button>
                    }
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  ArrowLeft,
  Trophy,
  Coins,
  Ticket,
  KeyRound,
  Plane,
  CheckCircle2,
  ShieldCheck,
  Gift,
  Loader2,
  EyeOff,
  Minus,
  Plus,
  Send,
  Calendar,
  LogIn,
  BadgeCheck,
  Wallet,
  Crown,
  HelpCircle,
  Cake,
  UserPlus,
  Sparkles,
  Play,
  Radio,
} from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/components/auth/auth-provider";
import { useFeatureVisibility } from "@/hooks/use-feature-visibility";
import { useToast } from "@/hooks/use-toast";
import { getReservationsForPassenger } from "@/lib/firestore-services";
import {
  enterRaffleWithTickets,
  getAllRaffles,
  getEntriesForPassenger,
  getPassengerPointLedger,
  getRaffleById,
  getTravelPointsConfig,
} from "@/lib/raffle-services";
import {
  computePassengerPointsSummary,
  DEFAULT_TRAVEL_POINTS_CONFIG,
  evaluateEntryMethodEligibility,
  formatTicketNumber,
  getRaffleTimePhase,
  maskParticipantName,
  RAFFLE_LOYALTY_TIER_META,
  RAFFLE_METHOD_LABELS,
} from "@/lib/raffle-utils";
import type {
  Passenger,
  Raffle,
  RaffleEntry,
  RaffleEntryMethod,
  RafflePointTransaction,
  Reservation,
  TravelPointsConfig,
} from "@/lib/types";
import { RafflePrizeVisual } from "@/components/raffles/raffle-prize-visual";
import { RaffleTombolaPreviewDialog } from "@/components/raffles/raffle-tombola-preview-dialog";
import { getLiveBroadcastState } from "@/lib/tombola-live-service";
import type { LiveBroadcastState } from "@/lib/tombola-live-utils";
import {
  getCachedPublicCatalogSync,
  getPublicCatalog,
  hydrateCatalogRaffles,
  isPublicCatalogConfigured,
} from "@/lib/public-catalog-client";
import { cn } from "@/lib/utils";

type ClientRaffleTab = "active" | "upcoming" | "drawn" | "mine";
type ClientMethod = Exclude<RaffleEntryMethod, "admin_grant">;

export default function ClientRafflesPage() {
  const { user, userRole, loading: authLoading } = useAuth();
  const { visibility, loaded: visLoaded } = useFeatureVisibility();
  const router = useRouter();
  const { toast } = useToast();

  const [tab, setTab] = useState<ClientRaffleTab>("active");
  const [loading, setLoading] = useState(true);
  const [tombolaPreviewOpen, setTombolaPreviewOpen] = useState(false);
  const [liveBroadcast, setLiveBroadcast] = useState<LiveBroadcastState | null>(null);

  const [raffles, setRaffles] = useState<Raffle[]>([]);
  const [myEntries, setMyEntries] = useState<RaffleEntry[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [ledger, setLedger] = useState<RafflePointTransaction[]>([]);
  const [pointsConfig, setPointsConfig] = useState<TravelPointsConfig>(DEFAULT_TRAVEL_POINTS_CONFIG);

  const [pointsQtyByRaffle, setPointsQtyByRaffle] = useState<Record<string, number>>({});
  const [codeByRaffle, setCodeByRaffle] = useState<Record<string, string>>({});
  const [triviaByRaffle, setTriviaByRaffle] = useState<Record<string, string>>({});
  const [inviteFriendNameByRaffle, setInviteFriendNameByRaffle] = useState<Record<string, string>>({});
  const [inviteFriendPhoneByRaffle, setInviteFriendPhoneByRaffle] = useState<Record<string, string>>({});
  const [missionNoteByRaffle, setMissionNoteByRaffle] = useState<Record<string, string>>({});
  const [customNoteByRaffle, setCustomNoteByRaffle] = useState<Record<string, string>>({});
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);

  const passengerProfile = user as (Passenger & { uid?: string; name?: string; displayName?: string }) | null;
  const userId = passengerProfile?.uid || passengerProfile?.id || "";

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      let loadedFromR2 = false;
      if (isPublicCatalogConfigured()) {
        const cached = getCachedPublicCatalogSync();
        if (cached) {
          setRaffles(hydrateCatalogRaffles(cached.raffles));
          setPointsConfig(cached.settings?.travelPointsConfig || DEFAULT_TRAVEL_POINTS_CONFIG);
          setLiveBroadcast(cached.settings?.tombolaLive || null);
        }
        const catalog = await getPublicCatalog();
        if (catalog) {
          setRaffles(hydrateCatalogRaffles(catalog.raffles));
          setPointsConfig(catalog.settings?.travelPointsConfig || DEFAULT_TRAVEL_POINTS_CONFIG);
          setLiveBroadcast(catalog.settings?.tombolaLive || null);
          loadedFromR2 = true;
        }
      }
      if (!loadedFromR2) {
        const [allRaffles, cfg, liveState] = await Promise.all([
          getAllRaffles().catch(() => []),
          getTravelPointsConfig(),
          getLiveBroadcastState().catch(() => null),
        ]);
        const visibleRaffles = allRaffles.filter(
          (r) => r.status !== "draft" && r.status !== "cancelled"
        );
        setRaffles(visibleRaffles);
        setPointsConfig(cfg);
        setLiveBroadcast(liveState);
      }

      if (userId) {
        const [entriesList, resList, txList] = await Promise.all([
          getEntriesForPassenger(userId).catch(() => []),
          getReservationsForPassenger(userId).catch(() => []),
          getPassengerPointLedger(userId).catch(() => []),
        ]);
        setMyEntries(entriesList);
        setReservations(resList);
        setLedger(txList);
      } else {
        setMyEntries([]);
        setLedger([]);
      }
    } catch (error) {
      console.error("Error loading client raffles:", error);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!authLoading) {
      loadData();
    }
  }, [authLoading, loadData]);

  const pointsSummary = useMemo(
    () =>
      userId
        ? computePassengerPointsSummary(userId, reservations, ledger, pointsConfig)
        : computePassengerPointsSummary("", [], [], pointsConfig),
    [userId, reservations, ledger, pointsConfig]
  );

  const entriesByRaffle = useMemo(() => {
    const map: Record<string, RaffleEntry[]> = {};
    for (const entry of myEntries) {
      if (!map[entry.raffleId]) map[entry.raffleId] = [];
      map[entry.raffleId].push(entry);
    }
    return map;
  }, [myEntries]);

  const activeRaffles = useMemo(
    () => raffles.filter((r) => getRaffleTimePhase(r) === "open"),
    [raffles]
  );
  const upcomingRaffles = useMemo(
    () => raffles.filter((r) => getRaffleTimePhase(r) === "upcoming"),
    [raffles]
  );
  const drawnRaffles = useMemo(
    () => raffles.filter((r) => r.status === "drawn" || getRaffleTimePhase(r) === "ended"),
    [raffles]
  );

  const totalMyApprovedTickets = useMemo(
    () =>
      myEntries
        .filter((e) => e.status === "approved")
        .reduce((sum, e) => sum + (e.ticketsCount || 0), 0),
    [myEntries]
  );

  const handleParticipate = async (raffle: Raffle, method: ClientMethod) => {
    if (!userId) {
      router.push("/login");
      return;
    }

    const userEntries = entriesByRaffle[raffle.id] || [];
    const qty = method === "points" ? Math.max(1, pointsQtyByRaffle[raffle.id] || 1) : 1;

    const codeInput = codeByRaffle[raffle.id] || "";
    const triviaInput = triviaByRaffle[raffle.id] || "";

    if (method === "trivia_question" && !triviaInput.trim()) {
      toast({
        title: "Escribí tu respuesta",
        description: "Respondé la pregunta para validar tus bolillas al instante.",
        variant: "destructive",
      });
      return;
    }

    const friendName = (inviteFriendNameByRaffle[raffle.id] || "").trim();
    const friendPhone = (inviteFriendPhoneByRaffle[raffle.id] || "").trim();
    if (method === "invite_friend" && (!friendName || !friendPhone)) {
      toast({
        title: "Datos del referido incompletos",
        description: "Indicá el nombre y WhatsApp/teléfono de tu amigo para enviarlo a revisión.",
        variant: "destructive",
      });
      return;
    }

    const missionText = (missionNoteByRaffle[raffle.id] || "").trim();
    if (method === "referral_mission" && !missionText) {
      toast({
        title: "Completá tu comprobante",
        description: "Escribí tu usuario o referencia para que el equipo valide la misión.",
        variant: "destructive",
      });
      return;
    }

    const customText = (customNoteByRaffle[raffle.id] || "").trim();
    if (method === "custom_method" && !customText) {
      toast({
        title: "Completá el detalle solicitado",
        description: "Escribí tu comprobante o referencia para que el equipo lo apruebe.",
        variant: "destructive",
      });
      return;
    }

    // Secret codes and trivia answers are intentionally stripped from public R2 catalogo.json.
    // Load the authoritative single raffle document ONLY when an authenticated user validates a code or trivia answer.
    let raffleForValidation = raffle;
    if (
      (method === "code" && (!raffle.secretCodes || raffle.secretCodes.length === 0)) ||
      (method === "trivia_question" &&
        (!raffle.triviaAcceptedAnswers || raffle.triviaAcceptedAnswers.length === 0))
    ) {
      const fullRaffle = await getRaffleById(raffle.id).catch(() => null);
      if (fullRaffle) {
        raffleForValidation = fullRaffle;
      }
    }

    const check = evaluateEntryMethodEligibility({
      raffle: raffleForValidation,
      method,
      quantity: qty,
      secretCodeInput: method === "code" ? codeInput : undefined,
      triviaAnswerInput: method === "trivia_question" ? triviaInput : undefined,
      passengerDob: passengerProfile?.dob,
      pointsSummary,
      userEntries,
    });

    if (!check.canUse) {
      toast({
        title: "No pudiste participar",
        description: check.reason || "Revisá los requisitos de esta modalidad.",
        variant: "destructive",
      });
      return;
    }

    const finalQty = method === "points" ? qty : check.maxTicketsNow;
    const pointsSpent = method === "points" ? finalQty * raffle.pointsPerTicket : 0;

    let missionNote: string | undefined;
    if (method === "referral_mission") missionNote = missionText;
    else if (method === "invite_friend") missionNote = `Referido: ${friendName} (${friendPhone})`;
    else if (method === "custom_method") missionNote = customText;
    else if (method === "trivia_question") missionNote = `Respuesta: ${triviaInput.trim()}`;

    const key = `${raffle.id}-${method}`;
    setSubmittingKey(key);
    try {
      const hasPrior = userEntries.some((e) => e.status === "approved");
      const displayName =
        passengerProfile?.fullName ||
        passengerProfile?.name ||
        passengerProfile?.displayName ||
        user?.email?.split("@")[0] ||
        "Viajero";

      const res = await enterRaffleWithTickets({
        raffleId: raffle.id,
        raffleTitle: raffle.title,
        passengerId: userId,
        passengerName: displayName,
        passengerDni: passengerProfile?.dni,
        method,
        quantity: finalQty,
        pointsSpent,
        codeUsed: method === "code" ? codeInput.trim().toUpperCase() : undefined,
        missionNote,
        isFirstEntryForUserInRaffle: !hasPrior,
      });

      if (res.status === "pending") {
        toast({
          title: "Solicitud enviada a revisión",
          description: "Cuando el equipo la apruebe, verás tus nuevas bolillas acreditadas aquí.",
        });
        if (method === "referral_mission") {
          setMissionNoteByRaffle((prev) => ({ ...prev, [raffle.id]: "" }));
        } else if (method === "invite_friend") {
          setInviteFriendNameByRaffle((prev) => ({ ...prev, [raffle.id]: "" }));
          setInviteFriendPhoneByRaffle((prev) => ({ ...prev, [raffle.id]: "" }));
        } else if (method === "custom_method") {
          setCustomNoteByRaffle((prev) => ({ ...prev, [raffle.id]: "" }));
        }
      } else {
        toast({
          title: "¡Ya estás participando!",
          description: `Tus bolillas asignadas: ${res.ticketNumbers.map(formatTicketNumber).join(", ")}.`,
        });
        if (method === "code") {
          setCodeByRaffle((prev) => ({ ...prev, [raffle.id]: "" }));
        } else if (method === "trivia_question") {
          setTriviaByRaffle((prev) => ({ ...prev, [raffle.id]: "" }));
        }
      }

      await loadData();
    } catch (error: any) {
      toast({
        title: "Error al participar",
        description: error?.message || "No se pudo completar la inscripción.",
        variant: "destructive",
      });
    } finally {
      setSubmittingKey(null);
    }
  };

  if (!visLoaded) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <SiteHeader />
        <main className="flex-1 container max-w-2xl py-16 px-4 flex items-center justify-center">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            Cargando sorteos...
          </div>
        </main>
        <SiteFooter />
      </div>
    );
  }

  if (!visibility.rafflesClients && userRole !== "admin") {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <SiteHeader />
        <main className="flex-1 container max-w-2xl py-16 px-4 flex items-center justify-center">
          <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-4 w-full">
            <EyeOff className="h-10 w-10 text-muted-foreground mx-auto" />
            <h1 className="text-xl font-bold text-foreground">Sección no disponible</h1>
            <p className="text-sm text-muted-foreground">
              Los sorteos están pausados temporalmente por el equipo de la agencia.
            </p>
            <Button asChild variant="outline">
              <Link href="/">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Volver al inicio
              </Link>
            </Button>
          </div>
        </main>
        <SiteFooter />
      </div>
    );
  }

  const displayedRaffles =
    tab === "active"
      ? activeRaffles
      : tab === "upcoming"
      ? upcomingRaffles
      : tab === "drawn"
      ? drawnRaffles
      : raffles.filter((r) => (entriesByRaffle[r.id]?.length || 0) > 0);

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <SiteHeader />

      <main className="flex-1 container max-w-6xl py-8 sm:py-10 px-4 space-y-8">
        {liveBroadcast?.status === "live" && (
          <div className="rounded-2xl border border-rose-500/40 bg-slate-950 text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                <Radio className="h-5 w-5" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-bold tracking-wider uppercase text-rose-400">
                  <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                  <span>Tómbola en Vivo Ahora</span>
                </div>
                <p className="text-sm sm:text-base font-bold text-white truncate">
                  {liveBroadcast.title}
                </p>
                {liveBroadcast.announcement && (
                  <p className="text-xs text-slate-300 truncate">
                    {liveBroadcast.announcement}
                  </p>
                )}
              </div>
            </div>
            <Button
              asChild
              size="sm"
              className="rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold shrink-0 whitespace-nowrap"
            >
              <Link href="/raffles/live">
                <Play className="h-4 w-4 mr-1.5" />
                Entrar a ver en vivo
              </Link>
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => router.back()}
            className="text-muted-foreground hover:text-foreground -ml-2 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Volver
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setTombolaPreviewOpen(true)}
              data-testid="btn-open-tombola-preview"
              className="whitespace-nowrap shrink-0"
            >
              <Play className="h-3.5 w-3.5 mr-1.5 text-primary" />
              Ver tómbola en acción
            </Button>
            {visibility.benefitsClients && (
              <Button asChild variant="outline" size="sm" className="whitespace-nowrap shrink-0">
                <Link href="/profile/benefits">
                  <Gift className="h-4 w-4 mr-1.5" />
                  Mis Beneficios
                </Link>
              </Button>
            )}
          </div>
        </div>

        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-6 sm:p-8 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-primary">
                Club de Viajeros · Tómbola Verificable
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold font-headline tracking-tight text-foreground text-balance leading-tight">
                Participá por viajes, beneficios y premios exclusivos
              </h1>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed max-w-xl">
                Sumá bolillas únicas con tus puntos de viaje, trivias, bonos por pagos, códigos especiales, tu mes de cumpleaños o trayendo amigos. Cada sorteo se define en nuestra tómbola verificable.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-4 border-t border-border">
              <div>
                <p className="text-xs text-muted-foreground">Sorteos activos</p>
                <p className="text-xl font-bold tabular-nums text-foreground">
                  {activeRaffles.length}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Puntos / viaje</p>
                <p className="text-xl font-bold tabular-nums text-foreground">
                  +{pointsConfig.pointsPerConfirmedTrip}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Tus bolillas</p>
                <p className="text-xl font-bold tabular-nums text-primary">
                  {userId ? totalMyApprovedTickets : "—"}
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-border bg-slate-950 text-white p-6 sm:p-7 flex flex-col justify-between space-y-5">
            {userId ? (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
                      <Coins className="h-4 w-4 text-amber-400" />
                      Tu billetera de puntos de viaje
                    </span>
                    <span className="tabular-nums">
                      {pointsSummary.confirmedTripsCount}{" "}
                      {pointsSummary.confirmedTripsCount === 1 ? "viaje conf." : "viajes conf."}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span
                      data-testid="client-available-points"
                      className="text-4xl sm:text-5xl font-extrabold font-mono tabular-nums text-white"
                    >
                      {pointsSummary.availablePoints}
                    </span>
                    <span className="text-sm font-medium text-slate-400">pts disponibles</span>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs text-slate-300 border-t border-white/10 pt-4 tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Bienvenida + viajes confirmados</span>
                    <span>+{pointsSummary.welcomePoints + pointsSummary.earnedFromTrips} pts</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Bono pagos y consumo</span>
                    <span>+{pointsSummary.earnedFromPaidBonus + pointsSummary.earnedFromSpend} pts</span>
                  </div>
                  {pointsSummary.earnedManual !== 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-400">Bonos especiales</span>
                      <span>
                        {pointsSummary.earnedManual >= 0
                          ? `+${pointsSummary.earnedManual}`
                          : pointsSummary.earnedManual}{" "}
                        pts
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-400">Canjeados en sorteos</span>
                    <span>-{pointsSummary.spentOnRaffles} pts</span>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col justify-between space-y-5">
                <div className="space-y-2">
                  <p className="text-xs font-medium text-amber-300 flex items-center gap-1.5">
                    <Coins className="h-4 w-4" />
                    Acumulá puntos con cada salida
                  </p>
                  <h2 className="text-xl font-bold text-white leading-snug">
                    Iniciá sesión para ver tus puntos y sumar bolillas
                  </h2>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Al registrarte recibís +{pointsConfig.welcomePoints} pts de bienvenida y +{pointsConfig.pointsPerConfirmedTrip} pts por cada viaje confirmado.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <Button asChild className="flex-1 bg-primary hover:bg-primary/90">
                    <Link href="/login">
                      <LogIn className="h-4 w-4 mr-2" />
                      Iniciar sesión
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
                  >
                    <Link href="/login?mode=register">Crear cuenta</Link>
                  </Button>
                </div>
              </div>
            )}
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-muted rounded-lg overflow-x-auto max-w-full">
            {(
              [
                { id: "active", label: `Activos (${activeRaffles.length})` },
                { id: "upcoming", label: `Próximos (${upcomingRaffles.length})` },
                { id: "drawn", label: `Finalizados y Ganadores (${drawnRaffles.length})` },
                ...(userId
                  ? [{ id: "mine" as const, label: `Mis bolillas (${totalMyApprovedTickets})` }]
                  : []),
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={cn(
                  "px-3.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums",
                  tab === item.id
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-sm text-muted-foreground gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Cargando sorteos...
          </div>
        ) : displayedRaffles.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center space-y-3">
            <Trophy className="h-10 w-10 text-muted-foreground/50 mx-auto" />
            <h2 className="text-lg font-semibold text-foreground">
              {tab === "mine"
                ? "Todavía no tenés bolillas en ningún sorteo"
                : tab === "drawn"
                ? "Aún no hay sorteos finalizados"
                : tab === "upcoming"
                ? "No hay sorteos programados por ahora"
                : "No hay sorteos activos en este momento"}
            </h2>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              {tab === "mine"
                ? "Elegí un sorteo activo para canjear tus puntos de viaje, responder una trivia o usar un código promocional."
                : "Volvé pronto o revisá nuestra tómbola verificable para ver cómo definimos cada ganador."}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {tab !== "active" && activeRaffles.length > 0 && (
                <Button type="button" variant="outline" onClick={() => setTab("active")}>
                  Ver sorteos activos
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => setTombolaPreviewOpen(true)}
              >
                <Play className="h-4 w-4 mr-1.5 text-primary" />
                Probar tómbola interactiva
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {displayedRaffles.map((raffle) => {
              const phase = getRaffleTimePhase(raffle);
              const myRaffleEntries = entriesByRaffle[raffle.id] || [];
              const myApprovedNumbers = myRaffleEntries
                .filter((e) => e.status === "approved")
                .flatMap((e) => e.ticketNumbers)
                .sort((a, b) => a - b);
              const pendingEntries = myRaffleEntries.filter((e) => e.status === "pending");

              const pointsQty = pointsQtyByRaffle[raffle.id] || 1;
              const checkFor = (m: ClientMethod, qty = 1) =>
                userId
                  ? evaluateEntryMethodEligibility({
                      raffle,
                      method: m,
                      quantity: qty,
                      passengerDob: passengerProfile?.dob,
                      pointsSummary,
                      userEntries: myRaffleEntries,
                    })
                  : null;

              const pointsElig = checkFor("points", pointsQty);
              const freeElig = checkFor("free");
              const tripElig = checkFor("trip_holder");
              const paidElig = checkFor("paid_reservation");
              const spendElig = checkFor("min_spend");
              const tierElig = checkFor("loyalty_tier");
              const triviaElig = checkFor("trivia_question");
              const bdayElig = checkFor("birthday_month");
              const inviteElig = checkFor("invite_friend");
              const missionElig = checkFor("referral_mission");
              const customElig = checkFor("custom_method");

              const tierMeta =
                RAFFLE_LOYALTY_TIER_META[raffle.requiredLoyaltyTier || "viajero"];

              return (
                <article
                  key={raffle.id}
                  className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col"
                >
                  <div className="p-5 pb-0">
                    <RafflePrizeVisual
                      imageUrl={raffle.prizeImageUrl}
                      prizeName={raffle.prizeName}
                      category={raffle.prizeCategory}
                      accentColor={raffle.accentColor}
                      valueLabel={raffle.prizeValueLabel}
                    />
                  </div>

                  <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between space-y-5">
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5" />
                          {phase === "drawn" && raffle.drawnAt
                            ? `Sorteado el ${format(raffle.drawnAt, "dd/MM/yyyy", { locale: es })}`
                            : phase === "upcoming"
                            ? `Abre el ${format(raffle.startsAt, "dd/MM/yyyy", { locale: es })}`
                            : `Participás hasta el ${format(raffle.endsAt, "dd/MM/yyyy", { locale: es })}`}
                        </span>
                        <span className="tabular-nums font-medium text-foreground">
                          {raffle.totalTicketsIssued} bolillas emitidas
                          {raffle.maxTotalTickets > 0 ? ` / ${raffle.maxTotalTickets}` : ""}
                        </span>
                      </div>

                      <h2 className="text-xl font-bold text-foreground leading-snug">
                        {raffle.title}
                      </h2>

                      {raffle.description && (
                        <p className="text-sm text-muted-foreground leading-relaxed">
                          {raffle.description}
                        </p>
                      )}

                      {myApprovedNumbers.length > 0 && (
                        <div className="rounded-xl border border-primary/25 bg-primary/5 p-3.5 space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-primary inline-flex items-center gap-1.5">
                              <Ticket className="h-3.5 w-3.5" />
                              Tus bolillas confirmadas ({myApprovedNumbers.length})
                            </span>
                            {raffle.maxTicketsPerUser > 0 && (
                              <span className="text-muted-foreground tabular-nums">
                                Máx. {raffle.maxTicketsPerUser}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {myApprovedNumbers.map((num) => (
                              <span
                                key={num}
                                className="font-mono tabular-nums text-xs font-bold px-2 py-0.5 rounded bg-background border border-primary/30 text-foreground"
                              >
                                {formatTicketNumber(num)}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {pendingEntries.length > 0 && (
                        <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                          Tenés {pendingEntries.length}{" "}
                          {pendingEntries.length === 1 ? "solicitud pendiente" : "solicitudes pendientes"}{" "}
                          de revisión por el equipo. Apenas se aprueben recibirás tus bolillas.
                        </p>
                      )}
                    </div>

                    {raffle.status === "drawn" && raffle.winners && raffle.winners.length > 0 ? (
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
                            <Trophy className="h-4 w-4" />
                            Resultado oficial de la tómbola
                          </p>
                          {raffle.drawVerificationCode && (
                            <span className="text-[11px] font-mono text-muted-foreground inline-flex items-center gap-1">
                              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                              {raffle.drawVerificationCode}
                            </span>
                          )}
                        </div>
                        <div className="divide-y divide-border/60">
                          {raffle.winners.map((w) => (
                            <div
                              key={`${w.rank}-${w.ticketNumber}`}
                              className="py-2 flex items-center justify-between gap-2 text-sm"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-foreground truncate">
                                  {maskParticipantName(w.passengerName)}
                                  {w.passengerDniMasked ? ` (${w.passengerDniMasked})` : ""}
                                </p>
                                <p className="text-xs text-muted-foreground truncate">
                                  {w.prizeLabel}
                                </p>
                              </div>
                              <span className="font-mono tabular-nums font-bold text-primary shrink-0">
                                {formatTicketNumber(w.ticketNumber)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : phase === "open" ? (
                      <div className="space-y-3 pt-4 border-t border-border">
                        <p className="text-xs font-semibold text-muted-foreground">
                          Elegí cómo sumar bolillas en este sorteo:
                        </p>

                        {raffle.allowedMethods.includes("points") && (
                          <div className="rounded-xl border border-border p-3.5 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                                <Coins className="h-4 w-4 text-amber-500 shrink-0" />
                                <span>Canjear puntos de viaje</span>
                              </div>
                              <span className="text-xs font-mono tabular-nums text-muted-foreground">
                                {raffle.pointsPerTicket} pts / bolilla
                              </span>
                            </div>

                            {userId ? (
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="inline-flex items-center gap-1.5">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-8 w-8"
                                    aria-label="Restar una bolilla"
                                    onClick={() =>
                                      setPointsQtyByRaffle((prev) => ({
                                        ...prev,
                                        [raffle.id]: Math.max(1, (prev[raffle.id] || 1) - 1),
                                      }))
                                    }
                                  >
                                    <Minus className="h-3.5 w-3.5" />
                                  </Button>
                                  <span className="w-8 text-center font-mono tabular-nums text-sm font-bold">
                                    {pointsQty}
                                  </span>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-8 w-8"
                                    aria-label="Sumar una bolilla"
                                    onClick={() =>
                                      setPointsQtyByRaffle((prev) => ({
                                        ...prev,
                                        [raffle.id]: Math.min(
                                          Math.max(1, pointsElig?.maxTicketsNow || 1),
                                          (prev[raffle.id] || 1) + 1
                                        ),
                                      }))
                                    }
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={
                                    !pointsElig?.canUse ||
                                    submittingKey === `${raffle.id}-points`
                                  }
                                  onClick={() => handleParticipate(raffle, "points")}
                                >
                                  {submittingKey === `${raffle.id}-points` && (
                                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                                  )}
                                  Canjear {pointsQty * raffle.pointsPerTicket} pts
                                </Button>
                              </div>
                            ) : (
                              <Button asChild size="sm" variant="outline" className="w-full">
                                <Link href="/login">Iniciá sesión para usar tus puntos</Link>
                              </Button>
                            )}

                            {userId && pointsElig && !pointsElig.canUse && (
                              <p className="text-xs text-muted-foreground">{pointsElig.reason}</p>
                            )}
                          </div>
                        )}

                        {raffle.allowedMethods.includes("free") && (
                          <div className="rounded-xl border border-border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="space-y-0.5">
                              <p className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5">
                                <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                                Participación gratuita (+{raffle.freeTicketsPerUser})
                              </p>
                              {userId && freeElig && !freeElig.canUse && (
                                <p className="text-xs text-muted-foreground">{freeElig.reason}</p>
                              )}
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={
                                Boolean(userId && !freeElig?.canUse) ||
                                submittingKey === `${raffle.id}-free`
                              }
                              onClick={() => handleParticipate(raffle, "free")}
                            >
                              {submittingKey === `${raffle.id}-free` && (
                                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                              )}
                              {userId ? "Reclamar gratis" : "Ingresar"}
                            </Button>
                          </div>
                        )}

                        {raffle.allowedMethods.includes("trip_holder") && (
                          <div className="rounded-xl border border-border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="space-y-0.5">
                              <p className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5">
                                <Plane className="h-4 w-4 text-primary shrink-0" />
                                Bono viajero confirmado (+{raffle.tripHolderTicketsGranted})
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {userId && tripElig && !tripElig.canUse
                                  ? tripElig.reason
                                  : `Requiere al menos ${raffle.tripHolderMinTrips} viaje confirmado.`}
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={
                                Boolean(userId && !tripElig?.canUse) ||
                                submittingKey === `${raffle.id}-trip_holder`
                              }
                              onClick={() => handleParticipate(raffle, "trip_holder")}
                            >
                              {submittingKey === `${raffle.id}-trip_holder` && (
                                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                              )}
                              Acreditar
                            </Button>
                          </div>
                        )}

                        {raffle.allowedMethods.includes("paid_reservation") && (
                          <div className="rounded-xl border border-border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="space-y-0.5">
                              <p className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5">
                                <BadgeCheck className="h-4 w-4 text-emerald-500 shrink-0" />
                                Reserva 100% pagada (+{raffle.paidReservationTicketsGranted || 2})
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {userId && paidElig && !paidElig.canUse
                                  ? paidElig.reason
                                  : `Premio por tener al menos ${raffle.paidReservationMinCount || 1} viaje abonado en su totalidad.`}
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={
                                Boolean(userId && !paidElig?.canUse) ||
                                submittingKey === `${raffle.id}-paid_reservation`
                              }
                              onClick={() => handleParticipate(raffle, "paid_reservation")}
                            >
                              {submittingKey === `${raffle.id}-paid_reservation` && (
                                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                              )}
                              Acreditar
                            </Button>
                          </div>
                        )}

                        {raffle.allowedMethods.includes("min_spend") && (
                          <div className="rounded-xl border border-border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="space-y-0.5">
                              <p className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5">
                                <Wallet className="h-4 w-4 text-sky-500 shrink-0" />
                                Bono por consumo en viajes (+{raffle.minSpendTicketsGranted || 2})
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {userId && spendElig && !spendElig.canUse
                                  ? spendElig.reason
                                  : `Al superar $${(raffle.minSpendAmount || 200000).toLocaleString("es-AR")} acumulados en viajes confirmados.`}
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={
                                Boolean(userId && !spendElig?.canUse) ||
                                submittingKey === `${raffle.id}-min_spend`
                              }
                              onClick={() => handleParticipate(raffle, "min_spend")}
                            >
                              {submittingKey === `${raffle.id}-min_spend` && (
                                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                              )}
                              Acreditar
                            </Button>
                          </div>
                        )}

                        {raffle.allowedMethods.includes("loyalty_tier") && (
                          <div className="rounded-xl border border-border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="space-y-0.5">
                              <p className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5">
                                <Crown className="h-4 w-4 text-amber-500 shrink-0" />
                                Nivel Club de Viajeros (+{raffle.loyaltyTierTicketsGranted || 3})
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {userId && tierElig && !tierElig.canUse
                                  ? tierElig.reason
                                  : `Exclusivo para nivel ${tierMeta.label}.`}
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={
                                Boolean(userId && !tierElig?.canUse) ||
                                submittingKey === `${raffle.id}-loyalty_tier`
                              }
                              onClick={() => handleParticipate(raffle, "loyalty_tier")}
                            >
                              {submittingKey === `${raffle.id}-loyalty_tier` && (
                                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                              )}
                              Reclamar VIP
                            </Button>
                          </div>
                        )}

                        {raffle.allowedMethods.includes("birthday_month") && (
                          <div className="rounded-xl border border-border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="space-y-0.5">
                              <p className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5">
                                <Cake className="h-4 w-4 text-pink-500 shrink-0" />
                                Regalo mes de cumpleaños (+{raffle.birthdayTicketsGranted || 2})
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {userId && bdayElig && !bdayElig.canUse
                                  ? bdayElig.reason
                                  : "Si cumplís años este mes, reclamá tus bolillas de regalo al instante."}
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={
                                Boolean(userId && !bdayElig?.canUse) ||
                                submittingKey === `${raffle.id}-birthday_month`
                              }
                              onClick={() => handleParticipate(raffle, "birthday_month")}
                            >
                              {submittingKey === `${raffle.id}-birthday_month` && (
                                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                              )}
                              Reclamar regalo
                            </Button>
                          </div>
                        )}

                        {raffle.allowedMethods.includes("trivia_question") && (
                          <div className="rounded-xl border border-border p-3.5 space-y-2">
                            <Label
                              htmlFor={`trivia-${raffle.id}`}
                              className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5"
                            >
                              <HelpCircle className="h-4 w-4 text-violet-500 shrink-0" />
                              Trivia instantánea (+{raffle.triviaTicketsGranted || 1})
                            </Label>
                            <p className="text-xs font-medium text-foreground">
                              {raffle.triviaQuestion || "Respondé la pregunta del sorteo"}
                            </p>
                            {raffle.triviaHint && (
                              <p className="text-[11px] text-muted-foreground">
                                Pista: {raffle.triviaHint}
                              </p>
                            )}
                            {userId && triviaElig && !triviaElig.canUse ? (
                              <p className="text-xs text-muted-foreground">{triviaElig.reason}</p>
                            ) : (
                              <div className="flex gap-2">
                                <Input
                                  id={`trivia-${raffle.id}`}
                                  placeholder="Escribí tu respuesta..."
                                  value={triviaByRaffle[raffle.id] || ""}
                                  onChange={(e) =>
                                    setTriviaByRaffle((prev) => ({
                                      ...prev,
                                      [raffle.id]: e.target.value,
                                    }))
                                  }
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={submittingKey === `${raffle.id}-trivia_question`}
                                  onClick={() => handleParticipate(raffle, "trivia_question")}
                                >
                                  {submittingKey === `${raffle.id}-trivia_question` ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    "Responder"
                                  )}
                                </Button>
                              </div>
                            )}
                          </div>
                        )}

                        {raffle.allowedMethods.includes("code") && (
                          <div className="rounded-xl border border-border p-3.5 space-y-2">
                            <Label
                              htmlFor={`code-${raffle.id}`}
                              className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5"
                            >
                              <KeyRound className="h-4 w-4 text-indigo-500 shrink-0" />
                              ¿Tenés un código secreto?
                            </Label>
                            <div className="flex gap-2">
                              <Input
                                id={`code-${raffle.id}`}
                                placeholder="Ingresá tu código..."
                                className="font-mono uppercase"
                                value={codeByRaffle[raffle.id] || ""}
                                onChange={(e) =>
                                  setCodeByRaffle((prev) => ({
                                    ...prev,
                                    [raffle.id]: e.target.value.toUpperCase(),
                                  }))
                                }
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={submittingKey === `${raffle.id}-code`}
                                onClick={() => handleParticipate(raffle, "code")}
                              >
                                {submittingKey === `${raffle.id}-code` ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  "Canjear"
                                )}
                              </Button>
                            </div>
                          </div>
                        )}

                        {raffle.allowedMethods.includes("invite_friend") && (
                          <div className="rounded-xl border border-border p-3.5 space-y-2">
                            <p className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5">
                              <UserPlus className="h-4 w-4 text-teal-500 shrink-0" />
                              Traer un amigo (+{raffle.inviteFriendTicketsGranted || 2} por referido)
                            </p>
                            {userId && inviteElig && !inviteElig.canUse ? (
                              <p className="text-xs text-muted-foreground">{inviteElig.reason}</p>
                            ) : (
                              <>
                                <p className="text-xs text-muted-foreground">
                                  Dejá los datos de un amigo interesado en viajar (hasta{" "}
                                  {raffle.inviteFriendMaxPerUser || 3} referidos). Al validarlo te sumamos tus bolillas.
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                  <Input
                                    className="sm:col-span-5"
                                    placeholder="Nombre del amigo"
                                    value={inviteFriendNameByRaffle[raffle.id] || ""}
                                    onChange={(e) =>
                                      setInviteFriendNameByRaffle((prev) => ({
                                        ...prev,
                                        [raffle.id]: e.target.value,
                                      }))
                                    }
                                  />
                                  <Input
                                    className="sm:col-span-4"
                                    placeholder="WhatsApp / Teléfono"
                                    value={inviteFriendPhoneByRaffle[raffle.id] || ""}
                                    onChange={(e) =>
                                      setInviteFriendPhoneByRaffle((prev) => ({
                                        ...prev,
                                        [raffle.id]: e.target.value,
                                      }))
                                    }
                                  />
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="sm:col-span-3"
                                    disabled={submittingKey === `${raffle.id}-invite_friend`}
                                    onClick={() => handleParticipate(raffle, "invite_friend")}
                                  >
                                    {submittingKey === `${raffle.id}-invite_friend` ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <>
                                        <Send className="h-3.5 w-3.5 mr-1.5" />
                                        Referir
                                      </>
                                    )}
                                  </Button>
                                </div>
                              </>
                            )}
                          </div>
                        )}

                        {raffle.allowedMethods.includes("referral_mission") && (
                          <div className="rounded-xl border border-border p-3.5 space-y-2">
                            <Label
                              htmlFor={`mission-${raffle.id}`}
                              className="text-sm font-semibold text-foreground block"
                            >
                              {raffle.missionTitle || "Misión en redes"} (+
                              {raffle.missionTicketsGranted}{" "}
                              {raffle.missionTicketsGranted === 1 ? "bolilla" : "bolillas"})
                            </Label>
                            {raffle.missionInstructions && (
                              <p className="text-xs text-muted-foreground leading-relaxed">
                                {raffle.missionInstructions}
                              </p>
                            )}
                            {userId && missionElig && !missionElig.canUse ? (
                              <p className="text-xs text-muted-foreground">{missionElig.reason}</p>
                            ) : (
                              <div className="flex gap-2">
                                <Input
                                  id={`mission-${raffle.id}`}
                                  placeholder="Tu @usuario o referencia..."
                                  value={missionNoteByRaffle[raffle.id] || ""}
                                  onChange={(e) =>
                                    setMissionNoteByRaffle((prev) => ({
                                      ...prev,
                                      [raffle.id]: e.target.value,
                                    }))
                                  }
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={submittingKey === `${raffle.id}-referral_mission`}
                                  onClick={() => handleParticipate(raffle, "referral_mission")}
                                >
                                  {submittingKey === `${raffle.id}-referral_mission` ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <>
                                      <Send className="h-3.5 w-3.5 mr-1.5" />
                                      Enviar
                                    </>
                                  )}
                                </Button>
                              </div>
                            )}
                          </div>
                        )}

                        {raffle.allowedMethods.includes("custom_method") && (
                          <div className="rounded-xl border border-border p-3.5 space-y-2">
                            <Label
                              htmlFor={`custom-${raffle.id}`}
                              className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5"
                            >
                              <Sparkles className="h-4 w-4 text-primary shrink-0" />
                              {raffle.customMethodTitle || "Modalidad especial"} (+
                              {raffle.customMethodTicketsGranted || 1})
                            </Label>
                            {raffle.customMethodInstructions && (
                              <p className="text-xs text-muted-foreground leading-relaxed">
                                {raffle.customMethodInstructions}
                              </p>
                            )}
                            {userId && customElig && !customElig.canUse ? (
                              <p className="text-xs text-muted-foreground">{customElig.reason}</p>
                            ) : (
                              <div className="flex gap-2">
                                <Input
                                  id={`custom-${raffle.id}`}
                                  placeholder={
                                    raffle.customMethodInputPlaceholder ||
                                    "Comprobante o detalle..."
                                  }
                                  value={customNoteByRaffle[raffle.id] || ""}
                                  onChange={(e) =>
                                    setCustomNoteByRaffle((prev) => ({
                                      ...prev,
                                      [raffle.id]: e.target.value,
                                    }))
                                  }
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={submittingKey === `${raffle.id}-custom_method`}
                                  onClick={() => handleParticipate(raffle, "custom_method")}
                                >
                                  {submittingKey === `${raffle.id}-custom_method` ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <>
                                      <Send className="h-3.5 w-3.5 mr-1.5" />
                                      Enviar
                                    </>
                                  )}
                                </Button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="pt-3 border-t border-border text-xs text-muted-foreground">
                        {phase === "upcoming"
                          ? `Este sorteo abrirá inscripciones el ${format(raffle.startsAt, "dd/MM/yyyy", { locale: es })}. Modalidades: ${raffle.allowedMethods.map((m) => RAFFLE_METHOD_LABELS[m]).join(", ")}.`
                          : "Las inscripciones cerraron. Pronto se anunciará el ganador oficial en la tómbola."}
                      </div>
                    )}

                    {raffle.terms && (
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        {raffle.terms}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <RaffleTombolaPreviewDialog
        open={tombolaPreviewOpen}
        onOpenChange={setTombolaPreviewOpen}
      />

      <SiteFooter />
    </div>
  );
}

"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Radio,
  Volume2,
  VolumeX,
  Trophy,
  Users,
  Ticket,
  ShieldCheck,
  Share2,
  Check,
  ArrowLeft,
  Send,
  Loader2,
  Sparkles,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  RaffleBolilleroCanvas,
  type BolilleroPhase,
} from "@/components/raffles/raffle-bolillero-canvas";
import { getLiveBroadcastState } from "@/lib/tombola-live-service";
import { getPublicCatalog, isPublicCatalogConfigured } from "@/lib/public-catalog-client";
import {
  computeSpinCountdown,
  resolveSpectatorPhase,
  sanitizeStudioTheme,
  STUDIO_THEME_PRESETS,
  type LiveBroadcastState,
} from "@/lib/tombola-live-utils";
import type {
  LiveCheerMessage,
  LiveReactionEmoji,
} from "@/lib/tombola-live-hub";
import {
  buildDemoBolilleroPool,
  buildBolilleroVisualBalls,
  formatTicketNumber,
  getInitialsMonogram,
} from "@/lib/raffle-utils";
import { useAuth } from "@/components/auth/auth-provider";
import { getDisplayUrl, cn } from "@/lib/utils";

interface FloatingReaction {
  id: string;
  emoji: LiveReactionEmoji;
  leftPct: number;
}

const REACTION_BUTTONS: LiveReactionEmoji[] = ["🎉", "🔥", "👏", "🍀", "❤️"];

function TombolaLiveViewerContent() {
  const searchParams = useSearchParams();
  const isCleanMode = searchParams.get("clean") === "1";
  const isVertical = searchParams.get("aspect") === "9:16";

  const { user } = useAuth();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const timersRef = useRef<number[]>([]);

  const [liveState, setLiveState] = useState<LiveBroadcastState | null>(null);
  const [loading, setLoading] = useState(true);

  // Local synchronized bolillero state
  const [localPhase, setLocalPhase] = useState<BolilleroPhase>("idle");
  const [countdownSec, setCountdownSec] = useState<3 | 2 | 1 | null>(null);
  const [displayTicket, setDisplayTicket] = useState<string>("----");
  const [displayName, setDisplayName] = useState<string>("Esperando inicio del giro...");
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  // Real-time SSE presence, reactions & cheers
  const [viewersCount, setViewersCount] = useState<number>(1);
  const [totalReactions, setTotalReactions] = useState<number>(0);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [cheers, setCheers] = useState<LiveCheerMessage[]>([]);
  const [cheerAuthor, setCheerAuthor] = useState<string>("");
  const [cheerText, setCheerText] = useState<string>("");
  const [sendingCheer, setSendingCheer] = useState<boolean>(false);

  const lastSpinIdRef = useRef<string>("");

  // Pre-fill viewer name if signed in
  useEffect(() => {
    const profileName =
      (user as { fullName?: string; name?: string; displayName?: string } | null)?.fullName ||
      (user as { name?: string } | null)?.name ||
      (user as { displayName?: string } | null)?.displayName ||
      "";
    if (profileName && !cheerAuthor) {
      setCheerAuthor(profileName.split(" ")[0]);
    }
  }, [user, cheerAuthor]);

  // Load live broadcast state from Cloudflare R2 catalog (0 Firestore onSnapshot listeners)
  useEffect(() => {
    let active = true;
    const pullLiveState = async (forceRefresh = false) => {
      try {
        if (isPublicCatalogConfigured()) {
          const catalog = await getPublicCatalog({ forceRefresh });
          if (active) {
            setLiveState(catalog?.settings?.tombolaLive ?? null);
            setLoading(false);
          }
          return;
        }
        const state = await getLiveBroadcastState();
        if (active) {
          setLiveState(state);
          setLoading(false);
        }
      } catch {
        if (active) setLoading(false);
      }
    };

    const isHidden = () => typeof document !== "undefined" && document.hidden;
    if (!isHidden()) pullLiveState(false);
    const interval = window.setInterval(() => {
      if (isHidden()) return;
      pullLiveState(true);
    }, 5000);
    const onVisibility = () => {
      if (!isHidden()) pullLiveState(true);
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Subscribe to real-time SSE hub for viewers count, reactions & cheers
  useEffect(() => {
    const es = new EventSource("/api/tombola-live/stream?role=viewer");

    const onInit = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data);
        if (typeof data.viewersCount === "number") setViewersCount(Math.max(1, data.viewersCount));
        if (typeof data.totalReactions === "number") setTotalReactions(data.totalReactions);
        if (Array.isArray(data.recentCheers)) setCheers(data.recentCheers);
      } catch {
        // Ignore
      }
    };

    const onPresence = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data);
        if (typeof data.viewersCount === "number") setViewersCount(Math.max(1, data.viewersCount));
        if (typeof data.totalReactions === "number") setTotalReactions(data.totalReactions);
      } catch {
        // Ignore
      }
    };

    const onReaction = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data) as {
          id: string;
          emoji: LiveReactionEmoji;
          totalReactions?: number;
        };
        if (typeof data.totalReactions === "number") {
          setTotalReactions(data.totalReactions);
        }
        const item: FloatingReaction = {
          id: data.id || `rx-${Date.now()}-${Math.random()}`,
          emoji: data.emoji,
          leftPct: 12 + Math.random() * 76,
        };
        setFloatingReactions((prev) => [...prev.slice(-18), item]);
        window.setTimeout(() => {
          setFloatingReactions((prev) => prev.filter((r) => r.id !== item.id));
        }, 2600);
      } catch {
        // Ignore
      }
    };

    const onCheer = (ev: MessageEvent) => {
      try {
        const msg = JSON.parse(ev.data) as LiveCheerMessage;
        setCheers((prev) => [...prev.slice(-29), msg]);
      } catch {
        // Ignore
      }
    };

    es.addEventListener("init", onInit);
    es.addEventListener("presence", onPresence);
    es.addEventListener("reaction", onReaction);
    es.addEventListener("cheer", onCheer);

    return () => {
      es.close();
    };
  }, []);

  // Fullscreen listener
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      timersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  // Synchronize spectator local bolillero phase & display text with authoritative Firestore state
  useEffect(() => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];

    if (!liveState) return;

    const resolved = resolveSpectatorPhase(liveState, Date.now());
    setLocalPhase(resolved);

    if (resolved === "revealed") {
      setDisplayTicket(
        liveState.targetTicket != null
          ? formatTicketNumber(liveState.targetTicket)
          : "----"
      );
      setDisplayName(liveState.targetName || "Ganador confirmado");
      lastSpinIdRef.current = liveState.spinId;
      return;
    }

    if (resolved === "extracting") {
      setDisplayTicket(
        liveState.drawMode === "names_only"
          ? "★"
          : liveState.targetTicket != null
          ? formatTicketNumber(liveState.targetTicket)
          : "----"
      );
      setDisplayName("Extrayendo bolilla ganadora...");
      return;
    }

    if (resolved === "spinning") {
      lastSpinIdRef.current = liveState.spinId;
      // Local fallback timer in case Firestore update lags slightly
      const totalMs = Math.max(2500, (liveState.spinDurationSec || 7) * 1000);
      const elapsed = Math.max(0, Date.now() - (liveState.spinStartedAtMs || Date.now()));
      const remainingToExtract = Math.max(0, totalMs - 1150 - elapsed);
      if (remainingToExtract > 0) {
        const t = window.setTimeout(() => {
          setLocalPhase((curr) => (curr === "spinning" ? "extracting" : curr));
        }, remainingToExtract);
        timersRef.current.push(t);
      }
      return;
    }

    // Idle
    setDisplayTicket("----");
    setDisplayName(liveState.targetName || "Bolillero listo · Esperando giro en vivo");
  }, [liveState]);

  // Synchronized 3-2-1 dramatic countdown on spectator screen
  useEffect(() => {
    if (localPhase !== "spinning" || !liveState?.spinStartedAtMs) {
      setCountdownSec(null);
      return;
    }
    const update = () => {
      setCountdownSec(
        computeSpinCountdown(
          localPhase,
          liveState.spinStartedAtMs,
          liveState.spinDurationSec || 7,
          Date.now()
        )
      );
    };
    update();
    const id = window.setInterval(update, 100);
    return () => window.clearInterval(id);
  }, [localPhase, liveState?.spinStartedAtMs, liveState?.spinDurationSec]);

  const visualBalls = useMemo(() => {
    if (liveState?.sampleBalls && liveState.sampleBalls.length > 0) {
      return liveState.sampleBalls;
    }
    return buildBolilleroVisualBalls(buildDemoBolilleroPool(), 38, liveState?.targetTicket);
  }, [liveState?.sampleBalls, liveState?.targetTicket]);

  const handleRollingSample = useCallback(
    (ticketNum: number, passengerName: string) => {
      if (!liveState) return;
      if (liveState.drawMode === "names_only") {
        setDisplayTicket("···");
        setDisplayName(passengerName);
      } else if (liveState.drawMode === "numbers") {
        setDisplayTicket(formatTicketNumber(ticketNum));
        setDisplayName(`Bolilla ${formatTicketNumber(ticketNum)}`);
      } else {
        setDisplayTicket(formatTicketNumber(ticketNum));
        setDisplayName(passengerName);
      }
    },
    [liveState]
  );

  const handleSendReaction = async (emoji: LiveReactionEmoji) => {
    try {
      await fetch("/api/tombola-live/interact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "reaction", emoji }),
      });
    } catch {
      // Non-blocking
    }
  };

  const handleSendCheer = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = cheerText.trim();
    if (!clean) return;
    setSendingCheer(true);
    try {
      const res = await fetch("/api/tombola-live/interact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "cheer",
          author: cheerAuthor.trim() || "Viajero",
          text: clean,
        }),
      });
      if (res.ok) {
        setCheerText("");
      }
    } finally {
      setSendingCheer(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore
    }
  };

  const handleToggleFullscreen = async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore
    }
  };

  const isLive = liveState?.status === "live";
  const isEnded = liveState?.status === "ended";
  const drawMode = liveState?.drawMode || "numbers";
  const activeStudioTheme = sanitizeStudioTheme(liveState?.studioTheme);
  const themePreset = STUDIO_THEME_PRESETS[activeStudioTheme];

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050914] text-white flex items-center justify-center gap-2.5 text-sm">
        <Loader2 className="h-5 w-5 animate-spin text-rose-500" />
        <span>Conectando a la transmisión en vivo...</span>
      </div>
    );
  }

  return (
    <div
      ref={stageRef}
      style={{
        background: `linear-gradient(180deg, ${themePreset.bgTop} 0%, ${themePreset.bgMid} 58%, ${themePreset.bgBottom} 100%)`,
      }}
      className={cn(
        "min-h-screen text-white flex flex-col",
        isCleanMode && "justify-center items-center p-4"
      )}
    >
      {/* Top Broadcast Bar (hidden in OBS clean mode) */}
      {!isCleanMode && (
        <header className="border-b border-white/10 bg-slate-950/90 backdrop-blur px-4 sm:px-8 py-3.5">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <Link
                href="/raffles"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white transition-colors shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
                <span className="hidden sm:inline">Sorteos</span>
              </Link>
              <span className="h-4 w-px bg-white/15 shrink-0" />
              {liveState?.siteLogoUrl && (
                <div className="h-8 max-w-[116px] rounded-lg bg-white/95 px-2 py-1 flex items-center justify-center shrink-0 shadow-sm">
                  <img
                    src={getDisplayUrl(liveState.siteLogoUrl)}
                    alt="Logo empresa"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              )}
              <div className="flex items-center gap-2.5 min-w-0">
                {isLive ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase text-rose-400 shrink-0">
                    <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                    EN VIVO
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-slate-400 shrink-0">
                    {isEnded ? "Finalizado" : "Sala de Sorteos"}
                  </span>
                )}
                <span className="text-sm font-bold text-white truncate">
                  {liveState?.title || "Tómbola Oficial en Vivo"}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isLive && (
                <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-300 tabular-nums mr-1">
                  <Users className="h-3.5 w-3.5 text-rose-400" />
                  {viewersCount} mirando
                </span>
              )}

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setSoundEnabled((v) => !v)}
                className="border-white/15 bg-slate-900 text-slate-200 hover:bg-white/10 hover:text-white rounded-xl gap-1.5"
              >
                {soundEnabled ? (
                  <>
                    <Volume2 className="h-4 w-4 text-emerald-400" />
                    <span className="hidden sm:inline">Sonido</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="h-4 w-4 text-slate-400" />
                    <span className="hidden sm:inline">Activar sonido</span>
                  </>
                )}
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleCopyShareLink}
                className="border-white/15 bg-slate-900 text-slate-200 hover:bg-white/10 hover:text-white rounded-xl gap-1.5"
              >
                {copiedLink ? (
                  <Check className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Share2 className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">Compartir</span>
              </Button>

              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={handleToggleFullscreen}
                className="h-9 w-9 text-slate-300 hover:text-white hover:bg-white/10 rounded-xl"
                title="Pantalla completa"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </Button>
            </div>
          </div>
        </header>
      )}

      {/* Main Broadcast Stage */}
      <main
        className={cn(
          "flex-1 w-full mx-auto px-4 sm:px-8 py-6",
          isVertical ? "max-w-[460px]" : "max-w-7xl"
        )}
      >
        {!liveState ? (
          /* Standby state before any broadcast exists */
          <div className="max-w-lg mx-auto my-16 rounded-2xl border border-white/10 bg-slate-900/70 p-10 text-center space-y-4">
            <div className="mx-auto h-14 w-14 rounded-2xl bg-white/10 text-rose-400 flex items-center justify-center">
              <Radio className="h-7 w-7" />
            </div>
            <h1 className="text-xl font-bold text-white">
              Todavía no comenzó la transmisión en vivo
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              Quedate en esta pantalla: apenas el organizador inicie el sorteo, la tómbola 3D aparecerá automáticamente aquí en tiempo real.
            </p>
            <Button asChild variant="secondary" className="rounded-xl">
              <Link href="/raffles">Ver sorteos disponibles</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Live Announcement Lower-Third Ticker */}
            {liveState.announcement && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {isLive && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase text-rose-300 shrink-0">
                      <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                      EN VIVO
                    </span>
                  )}
                  <p className="text-sm font-semibold text-white truncate">
                    {liveState.announcement}
                  </p>
                </div>
              </div>
            )}

            {/* Ended Summary Banner */}
            {isEnded && !isCleanMode && (
              <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
                <span>
                  Esta transmisión finalizó. Abajo podés consultar todos los ganadores oficiales extraídos.
                </span>
                <Link
                  href="/raffles"
                  className="font-semibold text-white underline underline-offset-4"
                >
                  Volver a Sorteos
                </Link>
              </div>
            )}

            {/* Studio Canvas + Synchronized Readout */}
            <div
              className={cn(
                "grid gap-6 items-stretch",
                isVertical ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-12"
              )}
            >
              {/* 3D Bolillero Canvas + Floating Spectator Reactions */}
              <div
                className={cn(
                  "relative rounded-2xl border border-white/10 bg-slate-950/80 p-3 sm:p-4 overflow-hidden flex flex-col justify-center",
                  isVertical ? "" : "lg:col-span-7"
                )}
              >
                {isCleanMode && (
                  <div className="flex items-center justify-between gap-3 px-2 pb-2 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {liveState.siteLogoUrl && (
                        <div className="h-7 max-w-[96px] rounded-md bg-white/95 px-1.5 py-0.5 flex items-center justify-center shrink-0">
                          <img
                            src={getDisplayUrl(liveState.siteLogoUrl)}
                            alt="Logo empresa"
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      )}
                      {isLive && (
                        <span className="inline-flex items-center gap-1.5 font-bold text-rose-400 shrink-0">
                          <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                          EN VIVO
                        </span>
                      )}
                      <span className="font-bold text-white truncate">
                        {liveState.title}
                      </span>
                    </div>
                    {isLive && (
                      <span className="text-slate-400 tabular-nums shrink-0">
                        {viewersCount} mirando
                      </span>
                    )}
                  </div>
                )}

                <RaffleBolilleroCanvas
                  balls={visualBalls}
                  phase={localPhase}
                  winningTicketNumber={liveState.targetTicket}
                  winningName={displayName}
                  accentColor={liveState.accentColor || "#E95289"}
                  studioTheme={activeStudioTheme}
                  prizeImageUrl={liveState.prizeImageUrl || null}
                  countdownSec={countdownSec}
                  soundEnabled={soundEnabled}
                  onRollingSample={handleRollingSample}
                  className="w-full"
                />

                {/* Floating Reactions Overlay */}
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-4 top-8 overflow-hidden"
                  aria-hidden="true"
                >
                  {floatingReactions.map((rx) => (
                    <span
                      key={rx.id}
                      style={{ left: `${rx.leftPct}%` }}
                      className="absolute bottom-0 text-2xl sm:text-3xl animate-bounce opacity-90 drop-shadow-lg transition-transform duration-1000"
                    >
                      {rx.emoji}
                    </span>
                  ))}
                </div>
              </div>

              {/* Synchronized Hero Winner Readout & Quick Reactions */}
              <div
                className={cn(
                  "rounded-2xl border p-6 flex flex-col justify-between space-y-4 transition-all duration-300",
                  localPhase === "revealed"
                    ? "border-amber-400/70 bg-gradient-to-b from-amber-500/20 via-slate-900/95 to-slate-950/95 shadow-[0_0_50px_-14px_rgba(245,158,11,0.5)]"
                    : "border-white/10 bg-slate-900/80",
                  isVertical ? "" : "lg:col-span-5"
                )}
              >
                {liveState.prizeImageUrl && (
                  <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
                    <img
                      src={getDisplayUrl(liveState.prizeImageUrl)}
                      alt={liveState.title}
                      className="h-12 w-16 rounded-lg object-cover border border-white/15 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-amber-300">
                        Premio en juego
                      </p>
                      <p className="text-xs font-bold text-white truncate">
                        {liveState.title}
                      </p>
                    </div>
                  </div>
                )}

                <div className="space-y-1 border-b border-white/10 pb-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400 tabular-nums">
                    <span className="truncate">{liveState.subtitle}</span>
                    {liveState.totalParticipants > 0 && (
                      <span className="inline-flex items-center gap-1 shrink-0">
                        <Ticket className="h-3.5 w-3.5" />
                        {liveState.totalParticipants} part.
                      </span>
                    )}
                  </div>
                  <h1 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                    <Trophy className="h-5 w-5 text-amber-400 shrink-0" />
                    <span className="truncate">{liveState.title}</span>
                  </h1>
                </div>

                {/* Live Readout Display */}
                <div className="py-5 text-center space-y-3 flex-1 flex flex-col items-center justify-center">
                  <p className="text-xs font-medium text-slate-400">
                    {localPhase === "spinning"
                      ? drawMode === "names_only"
                        ? "Mezclando participantes en vivo..."
                        : "Girando bolillero en vivo..."
                      : localPhase === "extracting"
                      ? "Extrayendo bolilla ganadora..."
                      : localPhase === "revealed"
                      ? drawMode === "names_only"
                        ? "¡Participante ganador!"
                        : drawMode === "assigned_number"
                        ? "¡Bolilla y ganador oficial!"
                        : "¡Número ganador!"
                      : isLive
                      ? "En vivo · Esperando el próximo giro"
                      : "Sorteo finalizado"}
                  </p>

                  {drawMode === "names_only" ? (
                    <div className="space-y-3 w-full px-2">
                      {localPhase === "revealed" && (
                        <div className="mx-auto h-14 w-14 rounded-full bg-gradient-to-br from-amber-200 via-amber-400 to-amber-600 text-slate-950 font-black text-xl flex items-center justify-center shadow-lg">
                          {getInitialsMonogram(displayName)}
                        </div>
                      )}
                      <div
                        className={cn(
                          "font-extrabold tracking-tight leading-tight break-words transition-colors",
                          localPhase === "revealed"
                            ? "text-3xl sm:text-4xl text-amber-300"
                            : localPhase === "spinning"
                            ? "text-2xl sm:text-3xl text-amber-200"
                            : "text-xl sm:text-2xl text-white"
                        )}
                      >
                        {displayName}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div
                        className={cn(
                          "font-mono tabular-nums font-extrabold tracking-widest text-5xl sm:text-6xl transition-colors",
                          localPhase === "spinning"
                            ? "text-amber-300"
                            : localPhase === "revealed"
                            ? "text-amber-400"
                            : "text-white"
                        )}
                      >
                        {displayTicket}
                      </div>
                      <p
                        className={cn(
                          "font-bold text-white px-2 break-words",
                          drawMode === "assigned_number" && localPhase === "revealed"
                            ? "text-2xl text-amber-100"
                            : "text-lg"
                        )}
                      >
                        {displayName}
                      </p>
                    </>
                  )}

                  {liveState.targetSubtitle && localPhase === "revealed" && (
                    <p className="text-xs text-slate-400 max-w-xs">
                      {liveState.targetSubtitle}
                    </p>
                  )}
                </div>

                {/* Spectator Live Reactions Bar (hidden in clean OBS mode) */}
                {!isCleanMode && isLive && (
                  <div className="pt-3 border-t border-white/10 space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>Reaccioná en vivo</span>
                      <span className="tabular-nums">{totalReactions} reacciones</span>
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {REACTION_BUTTONS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => handleSendReaction(emoji)}
                          className="h-10 rounded-xl border border-white/10 bg-white/5 hover:bg-white/15 active:scale-95 transition-all text-lg flex items-center justify-center"
                          aria-label={`Reaccionar ${emoji}`}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* TV Broadcast Lower-Third Winners Ticker (visible in both Public & OBS Clean Mode) */}
            {liveState.winners.length > 0 && (
              <div className="rounded-xl border border-white/10 bg-black/45 px-4 py-2.5 flex items-center gap-3 overflow-x-auto">
                <span className="text-[11px] font-bold text-amber-300 whitespace-nowrap shrink-0">
                  Últimos ganadores
                </span>
                <span className="h-3.5 w-px bg-white/15 shrink-0" />
                <div className="flex items-center gap-3 text-xs text-slate-200 whitespace-nowrap">
                  {liveState.winners.slice(0, 8).map((w, idx) => (
                    <span
                      key={`ticker-${w.order}-${w.participantName}-${idx}`}
                      className="inline-flex items-center gap-1.5"
                    >
                      <span className="font-mono tabular-nums font-bold text-amber-400">
                        {w.order}º
                      </span>
                      <span className="font-medium text-white">
                        {w.mode === "names_only" || w.ticketNumber == null
                          ? w.participantName
                          : `${formatTicketNumber(w.ticketNumber)} ${w.participantName}`}
                      </span>
                      {idx < Math.min(liveState.winners.length, 8) - 1 && (
                        <span className="text-slate-500 ml-1.5" aria-hidden="true">
                          ·
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Bottom Split: Official Winners Podium + Live Spectator Cheers (hidden in OBS clean mode) */}
            {!isCleanMode && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Winners Podium */}
                <section className="lg:col-span-7 rounded-2xl border border-white/10 bg-slate-900/60 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <Trophy className="h-4 w-4 text-amber-400" />
                      Ganadores de esta transmisión ({liveState.winners.length})
                    </h2>
                    <span className="text-xs text-slate-400 font-mono">
                      {liveState.streamId}
                    </span>
                  </div>

                  {liveState.winners.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400 space-y-1.5">
                      <Sparkles className="h-5 w-5 mx-auto text-slate-500" />
                      <p>Todavía no se extrajeron ganadores. ¡Mucha suerte a todos!</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-white/10">
                      {liveState.winners.map((w, idx) => (
                        <div
                          key={`${w.order}-${w.participantName}-${idx}`}
                          className="py-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {w.mode === "names_only" || w.ticketNumber == null ? (
                              <span className="h-9 w-9 rounded-full bg-amber-400/15 text-amber-300 font-bold text-xs flex items-center justify-center shrink-0">
                                {w.order}º
                              </span>
                            ) : (
                              <span className="font-mono tabular-nums text-sm font-bold px-2.5 py-1 rounded-lg bg-amber-400/15 text-amber-300 shrink-0">
                                {formatTicketNumber(w.ticketNumber)}
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-white truncate">
                                {w.participantName}
                              </p>
                              {w.prizeLabel && (
                                <p className="text-xs text-slate-400 truncate">
                                  {w.prizeLabel}
                                </p>
                              )}
                            </div>
                          </div>
                          {w.verificationHash && (
                            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400 shrink-0">
                              <ShieldCheck className="h-3.5 w-3.5" />
                              {w.verificationHash.slice(0, 14)}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Live Spectator Cheers */}
                <section className="lg:col-span-5 rounded-2xl border border-white/10 bg-slate-900/60 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-white">
                      Saludos en vivo
                    </h2>
                    <span className="text-xs text-slate-400 tabular-nums">
                      {viewersCount} {viewersCount === 1 ? "conectado" : "conectados"}
                    </span>
                  </div>

                  <div className="h-48 overflow-y-auto space-y-2 pr-1">
                    {cheers.length === 0 ? (
                      <p className="text-xs text-slate-400 py-8 text-center">
                        Dejá un saludo o alentá a tus amigos mientras gira la tómbola.
                      </p>
                    ) : (
                      cheers.map((msg) => (
                        <div
                          key={msg.id}
                          className="rounded-lg bg-white/[0.04] px-3 py-2 text-xs leading-snug"
                        >
                          <span className="font-bold text-rose-300">{msg.author}: </span>
                          <span className="text-slate-200">{msg.text}</span>
                        </div>
                      ))
                    )}
                  </div>

                  {isLive && (
                    <form onSubmit={handleSendCheer} className="space-y-2 pt-2 border-t border-white/10">
                      <Input
                        value={cheerAuthor}
                        onChange={(e) => setCheerAuthor(e.target.value)}
                        maxLength={32}
                        placeholder="Tu nombre"
                        className="h-8 text-xs rounded-lg bg-slate-950/80 border-white/15 text-white placeholder:text-slate-500"
                      />
                      <div className="flex gap-2">
                        <Input
                          value={cheerText}
                          onChange={(e) => setCheerText(e.target.value)}
                          maxLength={140}
                          placeholder="Escribí un mensaje en vivo..."
                          className="h-9 text-xs rounded-lg bg-slate-950/80 border-white/15 text-white placeholder:text-slate-500 flex-1"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          disabled={sendingCheer || !cheerText.trim()}
                          className="h-9 rounded-lg bg-rose-600 hover:bg-rose-500 text-white shrink-0"
                        >
                          <Send className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </form>
                  )}
                </section>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

export default function TombolaLivePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#050914] text-white flex items-center justify-center gap-2 text-sm">
          <Loader2 className="h-5 w-5 animate-spin text-rose-500" />
          <span>Cargando transmisión en vivo...</span>
        </div>
      }
    >
      <TombolaLiveViewerContent />
    </Suspense>
  );
}

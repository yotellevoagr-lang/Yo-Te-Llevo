"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Trophy,
  Play,
  RotateCcw,
  ShieldCheck,
  Copy,
  Check,
  Users,
  Ticket,
  Share2,
  Loader2,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Download,
  Timer,
  Sparkles,
  Hash,
  Trash2,
  UserPlus,
  Plus,
  X,
  ListChecks,
  UserCheck,
  ClipboardPaste,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
} from "lucide-react";
import type { Passenger, Raffle, RaffleEntry, RaffleWinnerRecord } from "@/lib/types";
import {
  buildBolilleroVisualBalls,
  buildDemoBolilleroPool,
  buildFreeTombolaPool,
  computeAuditFingerprint,
  flattenApprovedTicketPool,
  formatTicketNumber,
  getInitialsMonogram,
  normalizeAnswerText,
  parseAssignedSlotsText,
  parseParticipantNamesText,
  pickRaffleWinners,
  type TombolaAssignedSlot,
  type TombolaDrawMode,
  type TombolaNameParticipant,
} from "@/lib/raffle-utils";
import { executeOfficialRaffleDraw } from "@/lib/raffle-services";
import { auth } from "@/lib/firebase";
import { downloadRaffleWinnerCertificatePng } from "@/lib/raffle-audio-certificate";
import {
  RaffleBolilleroCanvas,
  type BolilleroPhase,
} from "./raffle-bolillero-canvas";
import { TombolaLiveDirectorBar } from "./tombola-live-director-bar";
import { SocialRtmpBroadcasterPanel } from "./social-rtmp-broadcaster";
import type { SocialStreamPlatform } from "@/lib/rtmp-relay-utils";
import {
  computeSpinCountdown,
  createLiveStreamId,
  sanitizeStudioTheme,
  STUDIO_THEME_PRESETS,
  type LiveBroadcastState,
  type LiveBroadcastWinner,
  type StudioThemeId,
} from "@/lib/tombola-live-utils";
import {
  getLiveBroadcastState,
  publishLiveBroadcastState,
} from "@/lib/tombola-live-service";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

interface RaffleDrawStageProps {
  raffle: Raffle | null;
  entries: RaffleEntry[];
  adminId: string;
  siteLogoUrl?: string | null;
  registeredPassengers?: Passenger[];
  importedNamePool?: {
    title: string;
    participants: TombolaNameParticipant[];
    nonce: number;
  } | null;
  onDrawCompleted: () => Promise<void> | void;
}

type SpinDurationSec = 4 | 7 | 10;

interface FreeDrawRecord {
  order: number;
  mode: TombolaDrawMode;
  excludeKey: string;
  ticketNumber?: number;
  participantName: string;
  drawnAt: Date;
  verificationHash: string;
}

const DEFAULT_ASSIGNED_SLOTS: TombolaAssignedSlot[] = [
  { ticketNumber: 1, participantName: "Lucía Fernández" },
  { ticketNumber: 2, participantName: "Martín Gómez" },
  { ticketNumber: 3, participantName: "Camila Rossi" },
  { ticketNumber: 4, participantName: "Santiago Pérez" },
  { ticketNumber: 5, participantName: "Valentina Díaz" },
];

const DEFAULT_NAME_PARTICIPANTS: TombolaNameParticipant[] = [
  { id: "init-1", name: "Lucía Fernández", weight: 1 },
  { id: "init-2", name: "Martín Gómez", weight: 1 },
  { id: "init-3", name: "Camila Rossi", weight: 1 },
  { id: "init-4", name: "Santiago Pérez", weight: 1 },
  { id: "init-5", name: "Valentina Díaz", weight: 1 },
];

export function RaffleDrawStage({
  raffle,
  entries,
  adminId,
  siteLogoUrl,
  registeredPassengers = [],
  importedNamePool = null,
  onDrawCompleted,
}: RaffleDrawStageProps) {
  const { toast } = useToast();
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const timersRef = useRef<number[]>([]);

  const isFreeMode = !raffle;

  const [phase, setPhase] = useState<BolilleroPhase>("idle");
  const [isSimulating, setIsSimulating] = useState(false);
  const [usingDemoPool, setUsingDemoPool] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [durationSec, setDurationSec] = useState<SpinDurationSec>(7);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [downloadingCertKey, setDownloadingCertKey] = useState<string | null>(null);

  // Linked raffle display preference: number+name or names_only
  const [linkedDisplayMode, setLinkedDisplayMode] = useState<"assigned_number" | "names_only">(
    "assigned_number"
  );

  // Free / Standalone 3-Mode Tombola state
  const [freeDrawMode, setFreeDrawMode] = useState<TombolaDrawMode>("numbers");
  const [freeTotalNumbers, setFreeTotalNumbers] = useState<number>(50);
  const [freeNoRepeat, setFreeNoRepeat] = useState<boolean>(true);
  const [freeTitle, setFreeTitle] = useState<string>("Sorteo en Vivo");
  const [freeHistory, setFreeHistory] = useState<FreeDrawRecord[]>([]);

  // Mode 2: Assigned Number -> Name state
  const [assignedSlots, setAssignedSlots] = useState<TombolaAssignedSlot[]>(DEFAULT_ASSIGNED_SLOTS);
  const [newSlotNumber, setNewSlotNumber] = useState<string>("6");
  const [newSlotName, setNewSlotName] = useState<string>("");
  const [showBulkAssigned, setShowBulkAssigned] = useState<boolean>(false);
  const [bulkAssignedText, setBulkAssignedText] = useState<string>("");

  // Mode 3: Names Only state
  const [nameParticipants, setNameParticipants] = useState<TombolaNameParticipant[]>(
    DEFAULT_NAME_PARTICIPANTS
  );
  const [newParticipantName, setNewParticipantName] = useState<string>("");
  const [newParticipantWeight, setNewParticipantWeight] = useState<number>(1);
  const [showBulkNames, setShowBulkNames] = useState<boolean>(false);
  const [bulkNamesText, setBulkNamesText] = useState<string>("");

  // Sync imported participant pool from Social Media Giveaway studio
  useEffect(() => {
    if (!importedNamePool || importedNamePool.participants.length === 0) return;
    setFreeDrawMode("names_only");
    setFreeTitle(importedNamePool.title || "Sorteo en Redes");
    setNameParticipants(importedNamePool.participants);
    setFreeHistory([]);
  }, [importedNamePool]);

  // Readout state
  const [activeWinningTicket, setActiveWinningTicket] = useState<number | null>(null);
  const [displayTicket, setDisplayTicket] = useState<string>("----");
  const [displayName, setDisplayName] = useState<string>("Listo para sortear");
  const [displaySubtitle, setDisplaySubtitle] = useState<string>("");
  const [lastRevealed, setLastRevealed] = useState<RaffleWinnerRecord[]>([]);
  const [pendingRevealQueue, setPendingRevealQueue] = useState<RaffleWinnerRecord[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);

  // Live broadcast director state
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [togglingLive, setTogglingLive] = useState(false);
  const [liveStreamId, setLiveStreamId] = useState<string>("");
  const [liveStartedAtIso, setLiveStartedAtIso] = useState<string>("");
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>("");
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [customLiveLogoUrl, setCustomLiveLogoUrl] = useState<string | null>(null);
  const [studioTheme, setStudioTheme] = useState<StudioThemeId>("gala_gold");
  const [configExpanded, setConfigExpanded] = useState<boolean>(true);
  const [activeSpinStartedAtMs, setActiveSpinStartedAtMs] = useState<number>(0);
  const [countdownSec, setCountdownSec] = useState<3 | 2 | 1 | null>(null);
  const [socialPanelOpen, setSocialPanelOpen] = useState(false);
  const [isSocialStreaming, setIsSocialStreaming] = useState(false);
  const [socialLivePlatforms, setSocialLivePlatforms] = useState<SocialStreamPlatform[]>([]);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bolilleroWrapperRef = useRef<HTMLDivElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const isBroadcastingRef = useRef(false);
  isBroadcastingRef.current = isBroadcasting;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("tombola_live_company_logo");
      if (saved) setCustomLiveLogoUrl(saved);
      const savedTheme = window.localStorage.getItem("tombola_studio_theme");
      if (savedTheme) setStudioTheme(sanitizeStudioTheme(savedTheme));
    } catch {
      // Ignore storage access errors
    }
  }, []);

  // Auto-collapse free configuration panel when going live so the 3D bolillero stays dominant
  useEffect(() => {
    if (isBroadcasting || isSocialStreaming) {
      setConfigExpanded(false);
    }
  }, [isBroadcasting, isSocialStreaming]);

  // Synchronized 3-2-1 dramatic countdown during final 3 seconds before extraction
  useEffect(() => {
    if (phase !== "spinning" || !activeSpinStartedAtMs) {
      setCountdownSec(null);
      return;
    }
    const update = () => {
      setCountdownSec(
        computeSpinCountdown(phase, activeSpinStartedAtMs, durationSec, Date.now())
      );
    };
    update();
    const id = window.setInterval(update, 100);
    return () => window.clearInterval(id);
  }, [phase, activeSpinStartedAtMs, durationSec]);

  const effectiveLogoUrl = customLiveLogoUrl || siteLogoUrl || null;
  const activeThemePreset =
    STUDIO_THEME_PRESETS[studioTheme] || STUDIO_THEME_PRESETS.gala_gold;

  const getBolilleroCanvas = useCallback((): HTMLCanvasElement | null => {
    return bolilleroWrapperRef.current?.querySelector("canvas") ?? null;
  }, []);

  const getPresenterVideo = useCallback((): HTMLVideoElement | null => {
    return videoRef.current;
  }, []);

  const handleSocialStreamingStateChange = useCallback(
    (isLive: boolean, active: SocialStreamPlatform[]) => {
      setIsSocialStreaming(isLive);
      setSocialLivePlatforms(active);
    },
    []
  );

  const effectiveDrawMode: TombolaDrawMode = isFreeMode ? freeDrawMode : linkedDisplayMode;

  const realPool = useMemo(
    () => (raffle ? flattenApprovedTicketPool(entries) : []),
    [raffle, entries]
  );
  const demoPool = useMemo(() => buildDemoBolilleroPool(), []);

  const freeExcludedKeys = useMemo(
    () =>
      freeNoRepeat
        ? new Set(freeHistory.map((h) => h.excludeKey))
        : new Set<string>(),
    [freeNoRepeat, freeHistory]
  );

  const freePool = useMemo(
    () =>
      isFreeMode
        ? buildFreeTombolaPool({
            mode: freeDrawMode,
            totalNumbers: freeTotalNumbers,
            assignedSlots,
            participants: nameParticipants,
            excludedKeys: freeExcludedKeys,
          })
        : [],
    [isFreeMode, freeDrawMode, freeTotalNumbers, assignedSlots, nameParticipants, freeExcludedKeys]
  );

  const freeTotalConfigured = useMemo(() => {
    if (freeDrawMode === "numbers") return freeTotalNumbers;
    if (freeDrawMode === "assigned_number") return assignedSlots.length;
    return nameParticipants.reduce((sum, p) => sum + Math.max(1, p.weight || 1), 0);
  }, [freeDrawMode, freeTotalNumbers, assignedSlots, nameParticipants]);

  const activePool = useMemo(() => {
    if (isFreeMode) return freePool;
    return realPool.length > 0 && !usingDemoPool ? realPool : demoPool;
  }, [isFreeMode, freePool, realPool, demoPool, usingDemoPool]);

  const visualBalls = useMemo(
    () => buildBolilleroVisualBalls(activePool, 38, activeWinningTicket),
    [activePool, activeWinningTicket]
  );

  const uniqueParticipants = useMemo(() => {
    if (isFreeMode) {
      if (freeDrawMode === "assigned_number") return assignedSlots.length;
      if (freeDrawMode === "names_only") return nameParticipants.length;
      return freeTotalNumbers;
    }
    const set = new Set(realPool.map((item) => item.passengerId));
    return set.size;
  }, [isFreeMode, freeDrawMode, assignedSlots.length, nameParticipants.length, freeTotalNumbers, realPool]);

  const clearScheduledTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearScheduledTimers();
  }, [clearScheduledTimers]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  // Hydrate live broadcast status on mount if a stream is currently active
  useEffect(() => {
    let active = true;
    getLiveBroadcastState().then((existing) => {
      if (!active || !existing) return;
      if (existing.status === "live") {
        setIsBroadcasting(true);
        setLiveStreamId(existing.streamId || createLiveStreamId());
        setLiveStartedAtIso(existing.startedAtIso || new Date().toISOString());
        setLiveAnnouncement(existing.announcement || "");
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Manage optional presenter Picture-in-Picture webcam
  useEffect(() => {
    let cancelled = false;
    async function syncCamera() {
      if (!cameraEnabled) {
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = null;
        }
        return;
      }

      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraEnabled(false);
        toast({
          title: "Cámara no disponible",
          description: "Tu navegador no permite acceso a la cámara en este contexto.",
          variant: "destructive",
        });
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 480 }, height: { ideal: 360 }, facingMode: "user" },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mediaStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        if (!cancelled) {
          setCameraEnabled(false);
          toast({
            title: "Sin permiso de cámara",
            description: "Autorizá la cámara en el navegador para mostrar al conductor.",
            variant: "destructive",
          });
        }
      }
    }
    syncCamera();
    return () => {
      cancelled = true;
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
    };
  }, [cameraEnabled, toast]);

  const buildCurrentLiveWinners = useCallback(
    (overrideFreeHistory?: FreeDrawRecord[], overrideLinked?: RaffleWinnerRecord[]): LiveBroadcastWinner[] => {
      if (isFreeMode) {
        const list = overrideFreeHistory ?? freeHistory;
        return list.map((item) => ({
          order: item.order,
          mode: item.mode,
          ticketNumber: item.mode === "names_only" ? null : item.ticketNumber ?? null,
          participantName: item.participantName,
          prizeLabel: freeTitle || "Sorteo en Vivo",
          verificationHash: item.verificationHash,
          drawnAtIso:
            item.drawnAt instanceof Date
              ? item.drawnAt.toISOString()
              : new Date(item.drawnAt).toISOString(),
        }));
      }
      const list = overrideLinked ?? lastRevealed;
      return list.map((w) => ({
        order: w.rank,
        mode: linkedDisplayMode,
        ticketNumber: linkedDisplayMode === "names_only" ? null : w.ticketNumber,
        participantName: w.passengerName,
        prizeLabel: w.prizeLabel,
        verificationHash: w.verificationHash,
        drawnAtIso:
          w.drawnAt instanceof Date
            ? w.drawnAt.toISOString()
            : new Date(w.drawnAt).toISOString(),
      }));
    },
    [isFreeMode, freeHistory, freeTitle, lastRevealed, linkedDisplayMode]
  );

  const pushLiveState = useCallback(
    async (overrides?: Partial<LiveBroadcastState>) => {
      const streamId = overrides?.streamId || liveStreamId || createLiveStreamId();
      const startedAtIso = overrides?.startedAtIso || liveStartedAtIso || new Date().toISOString();
      const title = isFreeMode
        ? freeTitle.trim() || "Sorteo en Vivo"
        : raffle?.prizeName || raffle?.title || "Sorteo Oficial en Vivo";
      const subtitle = isFreeMode
        ? freeDrawMode === "numbers"
          ? `Tómbola Oficial · Bolillas #0001 al ${formatTicketNumber(freeTotalNumbers)}`
          : freeDrawMode === "assigned_number"
          ? `Tómbola Oficial · ${assignedSlots.length} números asignados`
          : `Tómbola Oficial · ${nameParticipants.length} participantes`
        : raffle?.title || "Sorteo Verificable";

      const payload: LiveBroadcastState = {
        status: overrides?.status ?? "live",
        streamId,
        title,
        subtitle,
        drawMode: effectiveDrawMode,
        studioTheme: overrides?.studioTheme ?? studioTheme,
        accentColor: raffle?.accentColor || "#E95289",
        phase: overrides?.phase ?? phase,
        spinId: overrides?.spinId ?? "",
        spinDurationSec: overrides?.spinDurationSec ?? durationSec,
        spinStartedAtMs: overrides?.spinStartedAtMs ?? 0,
        targetTicket:
          overrides?.targetTicket !== undefined ? overrides.targetTicket : activeWinningTicket,
        targetName: overrides?.targetName !== undefined ? overrides.targetName : displayName,
        targetSubtitle:
          overrides?.targetSubtitle !== undefined ? overrides.targetSubtitle : displaySubtitle,
        totalTickets: isFreeMode ? freePool.length : realPool.length,
        totalParticipants: uniqueParticipants,
        announcement:
          overrides?.announcement !== undefined ? overrides.announcement : liveAnnouncement,
        siteLogoUrl:
          overrides?.siteLogoUrl !== undefined
            ? overrides.siteLogoUrl
            : effectiveLogoUrl || "",
        prizeImageUrl:
          !isFreeMode && raffle?.prizeImageUrl ? raffle.prizeImageUrl : "",
        sampleBalls: visualBalls,
        winners: overrides?.winners ?? buildCurrentLiveWinners(),
        startedAtIso,
        updatedAtIso: new Date().toISOString(),
        ...(overrides?.endedAtIso ? { endedAtIso: overrides.endedAtIso } : {}),
      };

      await publishLiveBroadcastState(payload);
    },
    [
      liveStreamId,
      liveStartedAtIso,
      isFreeMode,
      freeTitle,
      raffle,
      freeDrawMode,
      freeTotalNumbers,
      assignedSlots.length,
      nameParticipants.length,
      effectiveDrawMode,
      studioTheme,
      phase,
      durationSec,
      activeWinningTicket,
      displayName,
      displaySubtitle,
      freePool.length,
      realPool.length,
      uniqueParticipants,
      liveAnnouncement,
      effectiveLogoUrl,
      visualBalls,
      buildCurrentLiveWinners,
    ]
  );

  const handleStartBroadcast = async () => {
    setTogglingLive(true);
    try {
      const nextStreamId = createLiveStreamId();
      const nowIso = new Date().toISOString();
      setLiveStreamId(nextStreamId);
      setLiveStartedAtIso(nowIso);
      setIsBroadcasting(true);
      isBroadcastingRef.current = true;

      await pushLiveState({
        status: "live",
        streamId: nextStreamId,
        startedAtIso: nowIso,
      });

      // Reset live spectator cheers room for the new broadcast
      auth.currentUser
        ?.getIdToken()
        .then((idToken: string) =>
          fetch("/api/tombola-live/interact", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
            },
            body: JSON.stringify({ type: "reset" }),
          })
        )
        .catch(() => {});

      toast({
        title: "¡Transmisión en vivo iniciada!",
        description: "Copiá el link público o invitá por WhatsApp para que entren los espectadores.",
      });
    } catch (err) {
      setIsBroadcasting(false);
      isBroadcastingRef.current = false;
      toast({
        title: "No se pudo iniciar la transmisión",
        description:
          err instanceof Error ? err.message : "Verificá tu sesión de administrador.",
        variant: "destructive",
      });
    } finally {
      setTogglingLive(false);
    }
  };

  const handleStopBroadcast = async () => {
    setTogglingLive(true);
    try {
      await pushLiveState({
        status: "ended",
        endedAtIso: new Date().toISOString(),
      });
      setIsBroadcasting(false);
      isBroadcastingRef.current = false;
      toast({
        title: "Transmisión finalizada",
        description: "Los espectadores verán el resumen final de ganadores.",
      });
    } catch {
      toast({ title: "Error al finalizar transmisión", variant: "destructive" });
    } finally {
      setTogglingLive(false);
    }
  };

  const handleSendLiveAnnouncement = async (text: string) => {
    setLiveAnnouncement(text);
    if (!isBroadcastingRef.current) return;
    try {
      await pushLiveState({ status: "live", announcement: text });
      toast({
        title: text ? "Cartel publicado en vivo" : "Cartel retirado de pantalla",
      });
    } catch {
      toast({ title: "No se pudo actualizar el cartel", variant: "destructive" });
    }
  };

  const handleUploadLiveLogo = async (dataUrl: string) => {
    setCustomLiveLogoUrl(dataUrl);
    try {
      window.localStorage.setItem("tombola_live_company_logo", dataUrl);
    } catch {
      // Ignore quota errors
    }
    if (isBroadcastingRef.current) {
      await pushLiveState({ status: "live", siteLogoUrl: dataUrl }).catch(() => {});
    }
  };

  const handleClearCustomLogo = async () => {
    setCustomLiveLogoUrl(null);
    try {
      window.localStorage.removeItem("tombola_live_company_logo");
    } catch {
      // Ignore
    }
    if (isBroadcastingRef.current) {
      await pushLiveState({ status: "live", siteLogoUrl: siteLogoUrl || "" }).catch(() => {});
    }
    toast({ title: "Logo personalizado quitado" });
  };

  const handleChangeStudioTheme = (nextTheme: StudioThemeId) => {
    setStudioTheme(nextTheme);
    try {
      window.localStorage.setItem("tombola_studio_theme", nextTheme);
    } catch {
      // Ignore
    }
    if (isBroadcastingRef.current) {
      pushLiveState({ status: "live", studioTheme: nextTheme }).catch(() => {});
    }
  };

  // Sync stage display when switching raffle or changing free mode
  useEffect(() => {
    clearScheduledTimers();
    setPendingRevealQueue([]);
    setIsSimulating(false);

    if (!raffle) {
      setUsingDemoPool(false);
      setPhase("idle");
      setActiveWinningTicket(null);
      setDisplayTicket("----");
      if (freeDrawMode === "numbers") {
        setDisplayName(`Bolillas del #0001 al ${formatTicketNumber(freeTotalNumbers)}`);
        setDisplaySubtitle("Elegí la cantidad de números y presioná girar");
      } else if (freeDrawMode === "assigned_number") {
        setDisplayName(
          assignedSlots.length > 0
            ? `${assignedSlots.length} números con nombre asignado`
            : "Agregá números con nombre asignado"
        );
        setDisplaySubtitle("Cada bolilla revela su número y el nombre asignado");
      } else {
        setDisplayName(
          nameParticipants.length > 0
            ? `${nameParticipants.length} participantes listos`
            : "Agregá nombres de participantes"
        );
        setDisplaySubtitle("Cada bolilla extrae directamente un nombre ganador");
      }
      setLastRevealed([]);
      return;
    }

    setUsingDemoPool(realPool.length === 0);

    if (raffle.winners && raffle.winners.length > 0) {
      const top = raffle.winners[0];
      setPhase("revealed");
      setActiveWinningTicket(top.ticketNumber);
      setDisplayTicket(formatTicketNumber(top.ticketNumber));
      setDisplayName(top.passengerName);
      setDisplaySubtitle(top.prizeLabel);
      setLastRevealed(raffle.winners);
    } else {
      setPhase("idle");
      setActiveWinningTicket(null);
      setDisplayTicket("----");
      setDisplayName(
        realPool.length > 0
          ? `${realPool.length} bolillas cargadas en el bolillero`
          : "Tómbola lista (sin participantes aún — podés probar simulacro)"
      );
      setDisplaySubtitle(raffle.prizeName);
      setLastRevealed([]);
    }
  }, [
    raffle?.id,
    raffle?.winners,
    raffle?.prizeName,
    realPool.length,
    clearScheduledTimers,
    freeDrawMode,
    freeTotalNumbers,
    assignedSlots.length,
    nameParticipants.length,
    raffle,
  ]);

  const handleRollingSample = useCallback(
    (ticketNum: number, passengerName: string) => {
      if (effectiveDrawMode === "names_only") {
        setDisplayTicket("···");
        setDisplayName(passengerName);
      } else if (effectiveDrawMode === "numbers") {
        setDisplayTicket(formatTicketNumber(ticketNum));
        setDisplayName(`Bolilla ${formatTicketNumber(ticketNum)}`);
      } else {
        setDisplayTicket(formatTicketNumber(ticketNum));
        setDisplayName(passengerName);
      }
    },
    [effectiveDrawMode]
  );

  const runBolilleroSpinSequence = useCallback(
    (
      targetTicket: number,
      targetName: string,
      targetSubtitle: string,
      onComplete: () => LiveBroadcastWinner[] | void | Promise<LiveBroadcastWinner[] | void>
    ) => {
      clearScheduledTimers();

      const prefersReducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      const spinId = `spin-${Date.now()}`;
      const spinStartedAtMs = Date.now();

      setActiveWinningTicket(targetTicket);
      setDisplaySubtitle(targetSubtitle);

      if (prefersReducedMotion) {
        setPhase("revealed");
        setDisplayTicket(formatTicketNumber(targetTicket));
        setDisplayName(targetName);
        Promise.resolve(onComplete()).then((updatedWinners) => {
          if (isBroadcastingRef.current) {
            pushLiveState({
              status: "live",
              phase: "revealed",
              spinId,
              spinDurationSec: durationSec,
              spinStartedAtMs,
              targetTicket,
              targetName,
              targetSubtitle,
              ...(Array.isArray(updatedWinners) ? { winners: updatedWinners } : {}),
            }).catch(() => {});
          }
        });
        return;
      }

      const totalMs = durationSec * 1000;
      const extractMs = 1150;
      const spinMs = Math.max(1500, totalMs - extractMs);

      setPhase("spinning");
      setActiveSpinStartedAtMs(spinStartedAtMs);
      if (isBroadcastingRef.current) {
        pushLiveState({
          status: "live",
          phase: "spinning",
          spinId,
          spinDurationSec: durationSec,
          spinStartedAtMs,
          targetTicket,
          targetName,
          targetSubtitle,
        }).catch(() => {});
      }

      const t1 = window.setTimeout(() => {
        setPhase("extracting");
        setDisplayTicket(
          effectiveDrawMode === "names_only" ? "★" : formatTicketNumber(targetTicket)
        );
        setDisplayName("Extrayendo bolilla ganadora...");
        if (isBroadcastingRef.current) {
          pushLiveState({
            status: "live",
            phase: "extracting",
            spinId,
            spinDurationSec: durationSec,
            spinStartedAtMs,
            targetTicket,
            targetName,
            targetSubtitle,
          }).catch(() => {});
        }
      }, spinMs);

      const t2 = window.setTimeout(() => {
        setPhase("revealed");
        setDisplayTicket(formatTicketNumber(targetTicket));
        setDisplayName(targetName);
        Promise.resolve(onComplete()).then((updatedWinners) => {
          if (isBroadcastingRef.current) {
            pushLiveState({
              status: "live",
              phase: "revealed",
              spinId,
              spinDurationSec: durationSec,
              spinStartedAtMs,
              targetTicket,
              targetName,
              targetSubtitle,
              ...(Array.isArray(updatedWinners) ? { winners: updatedWinners } : {}),
            }).catch(() => {});
          }
        });
      }, spinMs + extractMs);

      timersRef.current.push(t1, t2);
    },
    [clearScheduledTimers, durationSec, effectiveDrawMode, pushLiveState]
  );

  const isBusy = phase === "spinning" || phase === "extracting";

  // ==========================================
  // MODE 2 & MODE 3 LIST MANAGEMENT HANDLERS
  // ==========================================

  const handleAddAssignedSlot = () => {
    const parsedNum = Math.max(1, Math.min(9999, Math.floor(Number(newSlotNumber) || 0)));
    const cleanName = newSlotName.trim();
    if (!parsedNum || !cleanName) {
      toast({
        title: "Completá número y nombre",
        description: "Indicá un número de bola y el nombre asignado.",
        variant: "destructive",
      });
      return;
    }
    setAssignedSlots((prev) => {
      const withoutDup = prev.filter((s) => s.ticketNumber !== parsedNum);
      return [...withoutDup, { ticketNumber: parsedNum, participantName: cleanName }].sort(
        (a, b) => a.ticketNumber - b.ticketNumber
      );
    });
    setNewSlotNumber(String(Math.min(9999, parsedNum + 1)));
    setNewSlotName("");
  };

  const handleApplyBulkAssigned = () => {
    const parsed = parseAssignedSlotsText(bulkAssignedText);
    if (parsed.length === 0) {
      toast({
        title: "Lista vacía",
        description: "Escribí al menos una línea (ej. 1 - María López).",
        variant: "destructive",
      });
      return;
    }
    setAssignedSlots((prev) => {
      const merged = new Map<number, string>();
      prev.forEach((s) => merged.set(s.ticketNumber, s.participantName));
      parsed.forEach((s) => merged.set(s.ticketNumber, s.participantName));
      return Array.from(merged.entries())
        .map(([ticketNumber, participantName]) => ({ ticketNumber, participantName }))
        .sort((a, b) => a.ticketNumber - b.ticketNumber);
    });
    setBulkAssignedText("");
    setShowBulkAssigned(false);
    toast({
      title: `${parsed.length} asignaciones cargadas`,
      description: "Ya están listas en el bolillero.",
    });
  };

  const handleLoadPassengersIntoAssigned = () => {
    const valid = registeredPassengers.filter((p) => (p.fullName || p.email || "").trim().length > 0);
    if (valid.length === 0) {
      toast({
        title: "Sin clientes registrados",
        description: "Podés agregar los nombres manualmente o pegando una lista.",
        variant: "destructive",
      });
      return;
    }
    const slots: TombolaAssignedSlot[] = valid.slice(0, 9999).map((p, idx) => ({
      ticketNumber: idx + 1,
      participantName: (p.fullName || p.email || `Cliente ${idx + 1}`).trim(),
    }));
    setAssignedSlots(slots);
    setNewSlotNumber(String(slots.length + 1));
    setFreeHistory([]);
    toast({
      title: `${slots.length} clientes asignados`,
      description: `Se asignaron números del #0001 al ${formatTicketNumber(slots.length)}.`,
    });
  };

  const handleAddNameParticipant = () => {
    const clean = newParticipantName.trim();
    if (!clean) {
      toast({
        title: "Ingresá un nombre",
        description: "Escribí el nombre del participante para sumarlo a la tómbola.",
        variant: "destructive",
      });
      return;
    }
    const safeWeight = Math.max(1, Math.min(50, Math.floor(newParticipantWeight) || 1));
    setNameParticipants((prev) => [
      ...prev,
      { id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: clean, weight: safeWeight },
    ]);
    setNewParticipantName("");
    setNewParticipantWeight(1);
  };

  const handleApplyBulkNames = () => {
    const parsed = parseParticipantNamesText(bulkNamesText);
    if (parsed.length === 0) {
      toast({
        title: "Lista vacía",
        description: "Pegá al menos un nombre para agregar.",
        variant: "destructive",
      });
      return;
    }
    setNameParticipants((prev) => [
      ...prev,
      ...parsed.map((item, idx) => ({
        ...item,
        id: `bulk-${Date.now()}-${idx}`,
      })),
    ]);
    setBulkNamesText("");
    setShowBulkNames(false);
    toast({
      title: `${parsed.length} participantes agregados`,
      description: "Ya están cargados en la tómbola por nombres.",
    });
  };

  const handleLoadPassengersIntoNames = () => {
    const valid = registeredPassengers.filter((p) => (p.fullName || p.email || "").trim().length > 0);
    if (valid.length === 0) {
      toast({
        title: "Sin clientes registrados",
        description: "Podés agregar los nombres manualmente o pegando una lista.",
        variant: "destructive",
      });
      return;
    }
    const list: TombolaNameParticipant[] = valid.map((p) => ({
      id: `pax-${p.id}`,
      name: (p.fullName || p.email || "Viajero").trim(),
      weight: 1,
    }));
    setNameParticipants(list);
    setFreeHistory([]);
    toast({
      title: `${list.length} clientes cargados`,
      description: "Cada cliente participa directamente con su nombre.",
    });
  };

  // ==========================================
  // STANDALONE / FREE MODE DRAW
  // ==========================================

  const handleFreeSpin = () => {
    if (isBusy) return;
    if (freePool.length === 0) {
      toast({
        title: "No quedan bolillas disponibles",
        description:
          freeDrawMode === "numbers"
            ? "Reiniciá la tómbola o aumentá la cantidad de números."
            : "Agregá más participantes o reiniciá la tómbola.",
        variant: "destructive",
      });
      return;
    }

    const picked = freePool[Math.floor(Math.random() * freePool.length)];
    const nextOrder = freeHistory.length + 1;
    const now = new Date();
    const excludeKey =
      freeDrawMode === "names_only"
        ? `name:${normalizeAnswerText(picked.passengerName)}`
        : `num:${picked.ticketNumber}`;

    const hash = computeAuditFingerprint(
      `FREE|${freeDrawMode}|${freeTitle}|${nextOrder}|${picked.ticketNumber}|${picked.passengerName}|${now.getTime()}`
    );

    const winnerHeadline =
      freeDrawMode === "numbers"
        ? `Bolilla ganadora #${nextOrder}`
        : picked.passengerName;

    const subtitleText =
      freeDrawMode === "numbers"
        ? `${freeTitle || "Sorteo en Vivo"} · Rango 1 al ${freeTotalNumbers}`
        : freeDrawMode === "assigned_number"
        ? `${freeTitle || "Sorteo en Vivo"} · Bolilla ${formatTicketNumber(picked.ticketNumber)}`
        : `${freeTitle || "Sorteo en Vivo"} · ${nextOrder}º Ganador por nombre`;

    runBolilleroSpinSequence(picked.ticketNumber, winnerHeadline, subtitleText, () => {
      const record: FreeDrawRecord = {
        order: nextOrder,
        mode: freeDrawMode,
        excludeKey,
        ticketNumber: freeDrawMode === "names_only" ? undefined : picked.ticketNumber,
        participantName:
          freeDrawMode === "numbers"
            ? `Número ${formatTicketNumber(picked.ticketNumber)}`
            : picked.passengerName,
        drawnAt: now,
        verificationHash: hash,
      };
      const nextHistory = [record, ...freeHistory];
      setFreeHistory(nextHistory);

      toast({
        title:
          freeDrawMode === "names_only"
            ? `¡Ganó ${picked.passengerName}!`
            : freeDrawMode === "assigned_number"
            ? `¡${formatTicketNumber(picked.ticketNumber)} — ${picked.passengerName}!`
            : `¡Salió el ${formatTicketNumber(picked.ticketNumber)}!`,
        description: `Extracción #${nextOrder} registrada en el historial.`,
      });

      return buildCurrentLiveWinners(nextHistory);
    });
  };

  const handleResetFreeTombola = () => {
    clearScheduledTimers();
    setFreeHistory([]);
    setActiveWinningTicket(null);
    setPhase("idle");
    setDisplayTicket("----");
    setDisplayName("Tómbola reiniciada y lista");
    setDisplaySubtitle("Presioná girar para realizar una nueva extracción");
    if (isBroadcastingRef.current) {
      pushLiveState({
        status: "live",
        phase: "idle",
        targetTicket: null,
        targetName: "Tómbola lista para el próximo giro",
        targetSubtitle: "Esperando nueva extracción en vivo",
        winners: [],
      }).catch(() => {});
    }
  };

  const handleCopyFreeResults = () => {
    if (freeHistory.length === 0) return;
    const ordered = [...freeHistory].reverse();
    const lines = [
      `🏆 *Resultado Tómbola — ${freeTitle || "Sorteo en Vivo"}*`,
      "",
      ...ordered.map((item) => {
        if (item.mode === "names_only") {
          return `• ${item.order}º Ganador: *${item.participantName}*`;
        }
        if (item.mode === "assigned_number" && item.ticketNumber) {
          return `• ${item.order}º Ganador: *${item.participantName}* — Bolilla *${formatTicketNumber(item.ticketNumber)}*`;
        }
        return `• ${item.order}º Número sorteado: *${formatTicketNumber(item.ticketNumber || 1)}*`;
      }),
    ];
    navigator.clipboard.writeText(lines.join("\n")).catch(() => {});
    toast({
      title: "Resultados copiados",
      description: "Listos para pegar en WhatsApp o redes sociales.",
    });
  };

  const handleDownloadFreeCertificate = async (item: FreeDrawRecord) => {
    const key = `free-${item.order}-${item.excludeKey}`;
    setDownloadingCertKey(key);
    try {
      await downloadRaffleWinnerCertificatePng({
        raffleTitle: freeTitle || "Sorteo en Vivo",
        prizeName: freeTitle || "Sorteo en Vivo",
        prizeLabel:
          item.mode === "numbers"
            ? `Extracción #${item.order} · Rango 1 al ${freeTotalNumbers}`
            : item.mode === "assigned_number"
            ? `${item.order}º Ganador · Bolilla asignada`
            : `${item.order}º Ganador · Sorteo por participantes`,
        winnerName: item.participantName,
        ticketNumber: item.mode === "names_only" ? null : item.ticketNumber ?? null,
        drawMode: item.mode,
        verificationHash: item.verificationHash,
        drawnAt: item.drawnAt,
        accentColor: "#E95289",
        logoUrl: siteLogoUrl,
      });
      toast({
        title: "Certificado descargado",
        description: `Imagen PNG de ${item.participantName} lista para compartir.`,
      });
    } catch {
      toast({ title: "No se pudo generar el certificado", variant: "destructive" });
    } finally {
      setDownloadingCertKey(null);
    }
  };

  // ==========================================
  // LINKED RAFFLE SIMULATION & OFFICIAL DRAW
  // ==========================================

  const handleSimulation = () => {
    if (!raffle || isBusy) return;
    setIsSimulating(true);
    const useDemo = realPool.length === 0;
    setUsingDemoPool(useDemo);

    let chosenTicket = 1;
    let chosenName = "Participante de prueba";

    if (!useDemo) {
      const preview = pickRaffleWinners({
        raffleId: raffle.id,
        prizeName: raffle.prizeName,
        entries,
        winnersCount: 1,
        allowMultipleWinsPerUser: raffle.allowMultipleWinsPerUser,
      });
      const first = preview.winners[0];
      if (first) {
        chosenTicket = first.ticketNumber;
        chosenName = first.passengerName;
      }
    } else {
      const pick = demoPool[Math.floor(Math.random() * demoPool.length)];
      chosenTicket = pick.ticketNumber;
      chosenName = pick.passengerName;
    }

    runBolilleroSpinSequence(
      chosenTicket,
      `${chosenName} (Simulacro)`,
      useDemo
        ? "Simulacro con participantes de demostración — no se guardan datos"
        : "Simulacro con participantes reales — no se guardan datos",
      () => {
        setIsSimulating(false);
        toast({
          title: "Simulacro finalizado",
          description:
            linkedDisplayMode === "names_only"
              ? `Ganador de prueba: ${chosenName}. Ningún cambio fue guardado.`
              : `Salió la bolilla ${formatTicketNumber(chosenTicket)} (${chosenName}). Ningún cambio fue guardado.`,
        });
      }
    );
  };

  const handleOfficialDraw = async (isAlternate = false) => {
    if (!raffle || realPool.length === 0 || isBusy) return;
    setIsSimulating(false);
    setUsingDemoPool(false);

    try {
      const result = await executeOfficialRaffleDraw({
        raffle,
        entries,
        adminId,
        isAlternate,
      });

      const [firstWinner, ...remainingWinners] = result.newWinners;
      if (!firstWinner) return;

      runBolilleroSpinSequence(
        firstWinner.ticketNumber,
        firstWinner.passengerName,
        firstWinner.prizeLabel,
        async () => {
          const nextRevealed =
            remainingWinners.length > 0
              ? [...(raffle.winners || []), firstWinner]
              : result.allWinners;
          if (remainingWinners.length > 0) {
            setPendingRevealQueue(remainingWinners);
            setLastRevealed(nextRevealed);
          } else {
            setLastRevealed(nextRevealed);
          }

          toast({
            title: isAlternate
              ? "Suplente sorteado y guardado"
              : remainingWinners.length > 0
              ? `1º ganador revelado (${remainingWinners.length} más por extraer)`
              : "¡Sorteo oficial realizado!",
            description:
              linkedDisplayMode === "names_only"
                ? `Ganador: ${firstWinner.passengerName}.`
                : `Ganador: ${firstWinner.passengerName} con la bolilla ${formatTicketNumber(firstWinner.ticketNumber)}.`,
          });

          if (remainingWinners.length === 0) {
            await onDrawCompleted();
          }

          return buildCurrentLiveWinners(undefined, nextRevealed);
        }
      );
    } catch (error: any) {
      setPhase("idle");
      toast({
        title: "No se pudo realizar el sorteo",
        description: error?.message || "Verificá que existan participantes aprobados.",
        variant: "destructive",
      });
    }
  };

  const handleRevealNextQueuedWinner = () => {
    if (isBusy || pendingRevealQueue.length === 0) return;
    const [nextWinner, ...rest] = pendingRevealQueue;

    runBolilleroSpinSequence(
      nextWinner.ticketNumber,
      nextWinner.passengerName,
      nextWinner.prizeLabel,
      async () => {
        setPendingRevealQueue(rest);
        const nextRevealed = [...lastRevealed, nextWinner];
        setLastRevealed(nextRevealed);
        toast({
          title: `${nextWinner.rank}º ganador revelado`,
          description:
            linkedDisplayMode === "names_only"
              ? `${nextWinner.passengerName}`
              : `${nextWinner.passengerName} — Bolilla ${formatTicketNumber(nextWinner.ticketNumber)}.`,
        });
        if (rest.length === 0) {
          await onDrawCompleted();
        }
        return buildCurrentLiveWinners(undefined, nextRevealed);
      }
    );
  };

  const handleToggleFullscreen = async () => {
    const el = stageContainerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be restricted in embedded iframes
    }
  };

  const handleCopyAudit = () => {
    const code = raffle?.drawVerificationCode || lastRevealed[0]?.verificationHash || "";
    if (!code) return;
    navigator.clipboard.writeText(code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleCopyWhatsAppResult = () => {
    if (!raffle) {
      handleCopyFreeResults();
      return;
    }
    const winnersToShare = lastRevealed.length > 0 ? lastRevealed : raffle.winners;
    if (!winnersToShare || winnersToShare.length === 0) return;
    const lines = [
      `🏆 *Resultado Oficial — ${raffle.title}*`,
      `🎁 Premio: ${raffle.prizeName}`,
      "",
      ...winnersToShare.map((w) => {
        const prefix = w.isAlternate ? "• Suplente" : `• ${w.rank}º Ganador`;
        return linkedDisplayMode === "names_only"
          ? `${prefix}: *${w.passengerName}*`
          : `${prefix}: *${w.passengerName}* — Bolilla *${formatTicketNumber(w.ticketNumber)}*`;
      }),
      "",
      raffle.drawVerificationCode
        ? `🔐 Código de verificación: ${raffle.drawVerificationCode}`
        : "",
    ].filter(Boolean);
    navigator.clipboard.writeText(lines.join("\n")).catch(() => {});
    toast({
      title: "Resultado copiado",
      description: "Listo para pegar en WhatsApp o Instagram.",
    });
  };

  const handleDownloadCertificate = async (winner: RaffleWinnerRecord) => {
    if (!raffle) return;
    const key = `${winner.rank}-${winner.ticketNumber}`;
    setDownloadingCertKey(key);
    try {
      await downloadRaffleWinnerCertificatePng({
        raffleTitle: raffle.title,
        prizeName: raffle.prizeName,
        prizeLabel: winner.prizeLabel,
        winnerName: winner.passengerName,
        winnerDniMasked: winner.passengerDniMasked,
        ticketNumber: linkedDisplayMode === "names_only" ? null : winner.ticketNumber,
        drawMode: linkedDisplayMode,
        verificationHash: winner.verificationHash,
        drawnAt: winner.drawnAt instanceof Date ? winner.drawnAt : new Date(winner.drawnAt),
        accentColor: raffle.accentColor,
        logoUrl: siteLogoUrl,
      });
      toast({
        title: "Certificado descargado",
        description: `Imagen PNG oficial de ${winner.passengerName} lista para compartir.`,
      });
    } catch {
      toast({
        title: "No se pudo generar el certificado",
        variant: "destructive",
      });
    } finally {
      setDownloadingCertKey(null);
    }
  };

  const alreadyDrawn = Boolean(
    raffle &&
      ((raffle.status === "drawn" && (raffle.winners?.length || 0) > 0) ||
        (lastRevealed.length > 0 && !isSimulating && pendingRevealQueue.length === 0))
  );

  const remainingPoolForAlternate = useMemo(() => {
    if (!raffle) return 0;
    const wonIds = new Set(
      (lastRevealed.length > 0 ? lastRevealed : raffle.winners || []).map((w) => w.passengerId)
    );
    return realPool.filter((item) => !wonIds.has(item.passengerId)).length;
  }, [raffle, realPool, lastRevealed]);

  const recentTickerWinners = useMemo(() => {
    if (isFreeMode) {
      return freeHistory.slice(0, 8).map((item) => ({
        order: item.order,
        label:
          item.mode === "names_only"
            ? item.participantName
            : item.mode === "assigned_number" && item.ticketNumber
            ? `${formatTicketNumber(item.ticketNumber)} ${item.participantName}`
            : formatTicketNumber(item.ticketNumber || 1),
      }));
    }
    const list = lastRevealed.length > 0 ? lastRevealed : raffle?.winners || [];
    return list.slice(0, 8).map((w) => ({
      order: w.rank,
      label:
        linkedDisplayMode === "names_only"
          ? w.passengerName
          : `${formatTicketNumber(w.ticketNumber)} ${w.passengerName}`,
    }));
  }, [isFreeMode, freeHistory, lastRevealed, raffle?.winners, linkedDisplayMode]);

  return (
    <div className="space-y-6">
      {/* Live Broadcast Director Control Bar */}
      <TombolaLiveDirectorBar
        isBroadcasting={isBroadcasting}
        togglingLive={togglingLive}
        broadcastTitle={
          isFreeMode
            ? freeTitle || "Sorteo en Vivo"
            : raffle?.prizeName || raffle?.title || "Sorteo Oficial"
        }
        announcement={liveAnnouncement}
        cameraEnabled={cameraEnabled}
        companyLogoUrl={effectiveLogoUrl}
        hasCustomLogo={Boolean(customLiveLogoUrl)}
        socialPanelOpen={socialPanelOpen}
        isSocialStreaming={isSocialStreaming}
        socialPlatformsCount={socialLivePlatforms.length}
        onStartBroadcast={handleStartBroadcast}
        onStopBroadcast={handleStopBroadcast}
        onSendAnnouncement={handleSendLiveAnnouncement}
        onToggleCamera={() => setCameraEnabled((v) => !v)}
        onUploadLogo={handleUploadLiveLogo}
        onClearCustomLogo={handleClearCustomLogo}
        onToggleSocialPanel={() => setSocialPanelOpen((v) => !v)}
      />

      {/* Direct Multi-Platform RTMPS Live Stream Studio (Instagram / Facebook / YouTube / TikTok) */}
      <SocialRtmpBroadcasterPanel
        open={socialPanelOpen}
        onClose={() => setSocialPanelOpen(false)}
        cameraEnabled={cameraEnabled}
        onToggleCamera={() => setCameraEnabled((v) => !v)}
        getSourceCanvas={getBolilleroCanvas}
        getWebcamVideo={getPresenterVideo}
        onStreamingStateChange={handleSocialStreamingStateChange}
        overlaySnapshot={{
          title: isFreeMode
            ? freeTitle || "Sorteo en Vivo"
            : raffle?.prizeName || raffle?.title || "Sorteo Oficial en Vivo",
          subtitle: isFreeMode
            ? freeDrawMode === "numbers"
              ? `Tómbola Oficial · Bolillas #0001 al ${formatTicketNumber(freeTotalNumbers)}`
              : freeDrawMode === "assigned_number"
              ? `Tómbola Oficial · ${assignedSlots.length} números asignados`
              : `Tómbola Oficial · ${nameParticipants.length} participantes`
            : raffle?.title || "Sorteo Oficial Verificable",
          drawMode: effectiveDrawMode,
          studioTheme,
          phase,
          displayTicket,
          displayName,
          displaySubtitle,
          announcement: liveAnnouncement,
          accentColor: raffle?.accentColor || "#E95289",
          totalTickets: isFreeMode ? freePool.length : realPool.length,
          winnersCount: isFreeMode ? freeHistory.length : lastRevealed.length,
          recentWinners: recentTickerWinners,
          prizeImageUrl: !isFreeMode ? raffle?.prizeImageUrl || null : null,
          countdownSec,
          siteLogoUrl: effectiveLogoUrl,
        }}
      />

      {/* Hero-First Layout: 3D Studio Bolillero on Top (order-1), Collapsible Config Below (order-2) */}
      <div className="flex flex-col gap-6">
      {/* Standalone 3-Mode Free Tombola Configuration Panel (Collapsible, below hero bolillero) */}
      {isFreeMode && (
        <div className="order-2 rounded-xl border border-border bg-card overflow-hidden">
          <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-muted/20">
            <div className="flex items-center gap-2.5 min-w-0">
              <SlidersHorizontal className="h-4 w-4 text-primary shrink-0" />
              <div className="min-w-0">
                <h4 className="text-sm font-semibold text-foreground">
                  Configuración de Tómbola Libre
                </h4>
                <p className="text-xs text-muted-foreground truncate">
                  {freeDrawMode === "numbers"
                    ? `Solo números (#0001 al ${formatTicketNumber(freeTotalNumbers)})`
                    : freeDrawMode === "assigned_number"
                    ? `Número + Nombre (${assignedSlots.length} cargados)`
                    : `Solo nombres (${nameParticipants.length} participantes)`}
                  {" · "}
                  {freeNoRepeat ? "Sin repetir ganadores" : "Permite repetir"}
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setConfigExpanded((v) => !v)}
              className="rounded-lg gap-1.5 text-xs shrink-0"
            >
              {configExpanded ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  Ocultar configuración
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  Editar lista y modo
                </>
              )}
            </Button>
          </div>

          {configExpanded && (
            <div className="p-5 border-t border-border space-y-5">
              {/* 3-Mode Segmented Control */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-border pb-4">
                <p className="text-xs text-muted-foreground">
                  Elegí si querés sortear solo por números, por número asignado a un nombre, o directamente por nombres de participantes.
                </p>

                <div className="inline-flex items-center gap-1 p-1 bg-muted rounded-lg overflow-x-auto max-w-full">
                  {(
                    [
                      { id: "numbers", label: "Solo números", icon: Hash },
                      { id: "assigned_number", label: "Número + Nombre", icon: ListChecks },
                      { id: "names_only", label: "Solo nombres", icon: UserCheck },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setFreeDrawMode(m.id);
                        setFreeHistory([]);
                      }}
                      className={cn(
                        "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0",
                        freeDrawMode === m.id
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <m.icon className="h-3.5 w-3.5" />
                      <span>{m.label}</span>
                    </button>
                  ))}
                </div>
              </div>

          {/* Shared Title + No-Repeat Controls */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-7 space-y-1.5">
              <Label htmlFor="free-tombola-title" className="text-xs">
                Título / Premio en pantalla
              </Label>
              <Input
                id="free-tombola-title"
                disabled={isBusy}
                placeholder="Ej. Sorteo Especial en Vivo / Viaje Sorpresa"
                value={freeTitle}
                onChange={(e) => setFreeTitle(e.target.value)}
              />
            </div>

            <div className="md:col-span-3 flex items-center justify-between rounded-lg border border-border px-3 py-2 h-10">
              <Label htmlFor="free-no-repeat" className="text-xs cursor-pointer whitespace-nowrap">
                Sin repetir ganadores
              </Label>
              <Switch
                id="free-no-repeat"
                checked={freeNoRepeat}
                onCheckedChange={setFreeNoRepeat}
                disabled={isBusy}
              />
            </div>

            <div className="md:col-span-2">
              <Button
                type="button"
                variant="outline"
                disabled={isBusy || freeHistory.length === 0}
                onClick={handleResetFreeTombola}
                className="w-full h-10 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                Reiniciar
              </Button>
            </div>
          </div>

          {/* MODE 1: NUMBERS ONLY */}
          {freeDrawMode === "numbers" && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end pt-2 border-t border-border">
              <div className="md:col-span-5 space-y-1.5">
                <Label htmlFor="free-tombola-count" className="text-xs">
                  Cantidad total de números en la tómbola (2 a 9999)
                </Label>
                <Input
                  id="free-tombola-count"
                  type="number"
                  min={2}
                  max={9999}
                  disabled={isBusy}
                  value={freeTotalNumbers}
                  onChange={(e) => {
                    const val = Math.max(2, Math.min(9999, Math.floor(Number(e.target.value) || 2)));
                    setFreeTotalNumbers(val);
                  }}
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="md:col-span-7 flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground mr-1">Accesos rápidos:</span>
                {[10, 20, 50, 100, 200, 500].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={isBusy}
                    onClick={() => setFreeTotalNumbers(preset)}
                    className={cn(
                      "px-3 py-1.5 rounded-md border text-xs font-mono tabular-nums transition-colors",
                      freeTotalNumbers === preset
                        ? "border-primary bg-primary/10 text-primary font-semibold"
                        : "border-border text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* MODE 2: ASSIGNED NUMBER -> NAME */}
          {freeDrawMode === "assigned_number" && (
            <div className="space-y-4 pt-2 border-t border-border">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="grid grid-cols-12 gap-2 flex-1">
                  <div className="col-span-3 sm:col-span-2 space-y-1">
                    <Label htmlFor="slot-num-input" className="text-xs">
                      Nº Bola
                    </Label>
                    <Input
                      id="slot-num-input"
                      type="number"
                      min={1}
                      max={9999}
                      disabled={isBusy}
                      value={newSlotNumber}
                      onChange={(e) => setNewSlotNumber(e.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </div>
                  <div className="col-span-6 sm:col-span-7 space-y-1">
                    <Label htmlFor="slot-name-input" className="text-xs">
                      Nombre asignado a ese número
                    </Label>
                    <Input
                      id="slot-name-input"
                      disabled={isBusy}
                      placeholder="Ej. María López"
                      value={newSlotName}
                      onChange={(e) => setNewSlotName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddAssignedSlot();
                        }
                      }}
                    />
                  </div>
                  <div className="col-span-3 space-y-1 flex items-end">
                    <Button
                      type="button"
                      disabled={isBusy}
                      onClick={handleAddAssignedSlot}
                      className="w-full whitespace-nowrap"
                    >
                      <Plus className="h-4 w-4 mr-1" />
                      Asignar
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isBusy}
                    onClick={() => setShowBulkAssigned((v) => !v)}
                    className="whitespace-nowrap"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5 mr-1.5" />
                    Pegar lista
                  </Button>
                  {registeredPassengers.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={handleLoadPassengersIntoAssigned}
                      className="whitespace-nowrap"
                    >
                      <UserPlus className="h-3.5 w-3.5 mr-1.5" />
                      Cargar clientes ({registeredPassengers.length})
                    </Button>
                  )}
                  {assignedSlots.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={isBusy}
                      onClick={() => {
                        setAssignedSlots([]);
                        setNewSlotNumber("1");
                        setFreeHistory([]);
                      }}
                      className="text-destructive hover:text-destructive whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1" />
                      Vaciar
                    </Button>
                  )}
                </div>
              </div>

              {showBulkAssigned && (
                <div className="rounded-lg border border-border bg-muted/30 p-3.5 space-y-2.5">
                  <Label htmlFor="bulk-assigned-textarea" className="text-xs">
                    Pegá una línea por participante (ej. <span className="font-mono">1 - María López</span> o solo nombres uno por línea para numerarlos automáticamente):
                  </Label>
                  <Textarea
                    id="bulk-assigned-textarea"
                    rows={4}
                    placeholder={"1 - María López\n14 - Juan Pérez\n25 - Sofía Morales"}
                    value={bulkAssignedText}
                    onChange={(e) => setBulkAssignedText(e.target.value)}
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setShowBulkAssigned(false)}
                    >
                      Cancelar
                    </Button>
                    <Button type="button" size="sm" onClick={handleApplyBulkAssigned}>
                      Importar asignaciones
                    </Button>
                  </div>
                </div>
              )}

              {assignedSlots.length > 0 && (
                <div className="rounded-lg border border-border max-h-44 overflow-y-auto divide-y divide-border">
                  {assignedSlots.map((slot) => {
                    const alreadyDrawnSlot = freeExcludedKeys.has(`num:${slot.ticketNumber}`);
                    return (
                      <div
                        key={slot.ticketNumber}
                        className={cn(
                          "px-3 py-2 flex items-center justify-between gap-3 text-xs",
                          alreadyDrawnSlot && "opacity-45 bg-muted/40"
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono tabular-nums font-semibold text-primary shrink-0">
                            {formatTicketNumber(slot.ticketNumber)}
                          </span>
                          <span className="font-medium text-foreground truncate">
                            {slot.participantName}
                          </span>
                          {alreadyDrawnSlot && (
                            <span className="text-[11px] text-muted-foreground">· Ya sorteado</span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            setAssignedSlots((prev) =>
                              prev.filter((s) => s.ticketNumber !== slot.ticketNumber)
                            )
                          }
                          aria-label={`Quitar número ${slot.ticketNumber}`}
                          className="text-muted-foreground hover:text-destructive p-1"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* MODE 3: NAMES ONLY (NO NUMBERS) */}
          {freeDrawMode === "names_only" && (
            <div className="space-y-4 pt-2 border-t border-border">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="grid grid-cols-12 gap-2 flex-1">
                  <div className="col-span-6 sm:col-span-7 space-y-1">
                    <Label htmlFor="participant-name-input" className="text-xs">
                      Nombre del participante
                    </Label>
                    <Input
                      id="participant-name-input"
                      disabled={isBusy}
                      placeholder="Ej. Ana Gómez"
                      value={newParticipantName}
                      onChange={(e) => setNewParticipantName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddNameParticipant();
                        }
                      }}
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-2 space-y-1">
                    <Label htmlFor="participant-weight-input" className="text-xs">
                      Chances
                    </Label>
                    <Input
                      id="participant-weight-input"
                      type="number"
                      min={1}
                      max={50}
                      disabled={isBusy}
                      value={newParticipantWeight}
                      onChange={(e) =>
                        setNewParticipantWeight(Math.max(1, Math.min(50, Number(e.target.value) || 1)))
                      }
                      className="font-mono tabular-nums"
                    />
                  </div>
                  <div className="col-span-3 space-y-1 flex items-end">
                    <Button
                      type="button"
                      disabled={isBusy}
                      onClick={handleAddNameParticipant}
                      className="w-full whitespace-nowrap"
                    >
                      <Plus className="h-4 w-4 mr-1" />
                      Sumar
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isBusy}
                    onClick={() => setShowBulkNames((v) => !v)}
                    className="whitespace-nowrap"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5 mr-1.5" />
                    Pegar nombres
                  </Button>
                  {registeredPassengers.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={handleLoadPassengersIntoNames}
                      className="whitespace-nowrap"
                    >
                      <UserPlus className="h-3.5 w-3.5 mr-1.5" />
                      Cargar clientes ({registeredPassengers.length})
                    </Button>
                  )}
                  {nameParticipants.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={isBusy}
                      onClick={() => {
                        setNameParticipants([]);
                        setFreeHistory([]);
                      }}
                      className="text-destructive hover:text-destructive whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1" />
                      Vaciar
                    </Button>
                  )}
                </div>
              </div>

              {showBulkNames && (
                <div className="rounded-lg border border-border bg-muted/30 p-3.5 space-y-2.5">
                  <Label htmlFor="bulk-names-textarea" className="text-xs">
                    Pegá los nombres uno por línea o separados por coma (opcional: agregá <span className="font-mono">x2</span> para dar más bolillas a esa persona):
                  </Label>
                  <Textarea
                    id="bulk-names-textarea"
                    rows={4}
                    placeholder={"Lucía Fernández\nMartín Gómez x2\nSofía Morales"}
                    value={bulkNamesText}
                    onChange={(e) => setBulkNamesText(e.target.value)}
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setShowBulkNames(false)}
                    >
                      Cancelar
                    </Button>
                    <Button type="button" size="sm" onClick={handleApplyBulkNames}>
                      Importar participantes
                    </Button>
                  </div>
                </div>
              )}

              {nameParticipants.length > 0 && (
                <div className="rounded-lg border border-border max-h-44 overflow-y-auto divide-y divide-border">
                  {nameParticipants.map((p) => {
                    const alreadyWon = freeExcludedKeys.has(`name:${normalizeAnswerText(p.name)}`);
                    return (
                      <div
                        key={p.id}
                        className={cn(
                          "px-3 py-2 flex items-center justify-between gap-3 text-xs",
                          alreadyWon && "opacity-45 bg-muted/40"
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="h-6 w-6 rounded-full bg-primary/10 text-primary font-semibold text-[11px] flex items-center justify-center shrink-0">
                            {getInitialsMonogram(p.name)}
                          </span>
                          <span className="font-medium text-foreground truncate">{p.name}</span>
                          {p.weight > 1 && (
                            <span className="font-mono tabular-nums text-[11px] text-muted-foreground">
                              · {p.weight} bolillas
                            </span>
                          )}
                          {alreadyWon && (
                            <span className="text-[11px] text-muted-foreground">· Ya ganó</span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            setNameParticipants((prev) => prev.filter((item) => item.id !== p.id))
                          }
                          aria-label={`Quitar a ${p.name}`}
                          className="text-muted-foreground hover:text-destructive p-1"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
            </div>
          )}
        </div>
      )}

      {/* Studio Broadcast Live Bolillero Stage (Hero Protagonist on Top: order-1) */}
      <div
        ref={stageContainerRef}
        style={{
          background: `linear-gradient(180deg, ${activeThemePreset.bgTop} 0%, ${activeThemePreset.bgMid} 65%, ${activeThemePreset.bgBottom} 100%)`,
        }}
        className={cn(
          "order-1 rounded-2xl border border-slate-800 text-white p-5 sm:p-7 space-y-5 shadow-2xl transition-colors",
          phase === "revealed" && "border-amber-400/50",
          isFullscreen && "rounded-none border-0 min-h-screen flex flex-col justify-between p-8"
        )}
      >
        {/* Top Header & Stage Preferences */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {effectiveLogoUrl && (
              <div className="h-11 max-w-[120px] rounded-xl bg-white/95 px-2.5 py-1.5 flex items-center justify-center shrink-0 shadow-sm">
                <img
                  src={effectiveLogoUrl}
                  alt="Logo de la empresa"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            )}
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-medium text-slate-400">
                {isFreeMode
                  ? freeDrawMode === "numbers"
                    ? `Tómbola Oficial · Solo números (#0001 al ${formatTicketNumber(freeTotalNumbers)})`
                    : freeDrawMode === "assigned_number"
                    ? `Tómbola Oficial · Número asignado a nombre (${assignedSlots.length} cargados)`
                    : `Tómbola Oficial · Por nombres de participantes (${nameParticipants.length} personas)`
                  : `Tómbola Oficial Verificable · ${raffle.title}`}
              </p>
              <h3 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2 truncate">
                <Trophy className="h-5 w-5 text-amber-400 shrink-0" />
                <span className="truncate">
                  {isFreeMode ? freeTitle || "Sorteo en Vivo" : raffle.prizeName}
                </span>
              </h3>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 4 Studio Ambience Themes Switcher */}
            <div
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-slate-950/70 p-1 text-xs"
              role="group"
              aria-label="Escenario visual de estudio"
            >
              {(
                Object.values(STUDIO_THEME_PRESETS)
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleChangeStudioTheme(preset.id)}
                  title={preset.shortDesc}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors whitespace-nowrap",
                    studioTheme === preset.id
                      ? "bg-white/15 text-white font-semibold"
                      : "text-slate-400 hover:text-white"
                  )}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0 border border-white/30"
                    style={{ backgroundColor: preset.swatchHex }}
                  />
                  <span className="hidden xl:inline">{preset.label}</span>
                </button>
              ))}
            </div>

            {/* Linked Raffle Reveal Mode Toggle (Number+Name vs Names Only) */}
            {!isFreeMode && (
              <div className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 p-1 text-xs">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setLinkedDisplayMode("assigned_number")}
                  className={cn(
                    "px-2.5 py-1 rounded transition-colors whitespace-nowrap",
                    linkedDisplayMode === "assigned_number"
                      ? "bg-white/15 text-white font-semibold"
                      : "text-slate-400 hover:text-white"
                  )}
                >
                  Nº y Nombre
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setLinkedDisplayMode("names_only")}
                  className={cn(
                    "px-2.5 py-1 rounded transition-colors whitespace-nowrap",
                    linkedDisplayMode === "names_only"
                      ? "bg-white/15 text-white font-semibold"
                      : "text-slate-400 hover:text-white"
                  )}
                >
                  Solo Nombre
                </button>
              </div>
            )}

            {/* Spin Duration Control */}
            <div className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 p-1 text-xs">
              <Timer className="h-3.5 w-3.5 text-slate-400 ml-1.5 mr-0.5" />
              {([4, 7, 10] as SpinDurationSec[]).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={isBusy}
                  onClick={() => setDurationSec(sec)}
                  className={cn(
                    "px-2 py-1 rounded font-mono tabular-nums transition-colors whitespace-nowrap",
                    durationSec === sec
                      ? "bg-white/15 text-white font-semibold"
                      : "text-slate-400 hover:text-white"
                  )}
                >
                  {sec}s
                </button>
              ))}
            </div>

            {/* Sound Toggle */}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setSoundEnabled((v) => !v)}
              className="border-white/15 bg-slate-900 text-slate-200 hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0"
              aria-label={soundEnabled ? "Silenciar sonido" : "Activar sonido"}
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 mr-1.5 text-emerald-400" />
              ) : (
                <VolumeX className="h-4 w-4 mr-1.5 text-slate-500" />
              )}
              {soundEnabled ? "Sonido" : "Silencio"}
            </Button>

            {/* Fullscreen TV / Streaming Mode */}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleToggleFullscreen}
              className="border-white/15 bg-slate-900 text-slate-200 hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0"
              aria-label={isFullscreen ? "Salir de pantalla completa" : "Modo pantalla completa"}
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4 mr-1.5" />
              ) : (
                <Maximize2 className="h-4 w-4 mr-1.5" />
              )}
              {isFullscreen ? "Salir" : "Modo Vivo"}
            </Button>
          </div>
        </div>

        {/* Live Announcement Lower-Third Banner (if active) */}
        {liveAnnouncement && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {isBroadcasting && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase text-rose-300 shrink-0">
                  <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                  EN VIVO
                </span>
              )}
              <p className="text-xs sm:text-sm font-semibold text-white truncate">
                {liveAnnouncement}
              </p>
            </div>
          </div>
        )}

        {/* Main Split: Numberless 3D Studio Bolillero + Broadcast Readout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div
            ref={bolilleroWrapperRef}
            className="lg:col-span-7 flex flex-col justify-center relative"
          >
            <RaffleBolilleroCanvas
              balls={visualBalls}
              phase={phase}
              winningTicketNumber={activeWinningTicket}
              winningName={displayName}
              accentColor={raffle?.accentColor || "#E95289"}
              studioTheme={studioTheme}
              prizeImageUrl={!isFreeMode ? raffle?.prizeImageUrl || null : null}
              countdownSec={countdownSec}
              soundEnabled={soundEnabled}
              onRollingSample={handleRollingSample}
              className="w-full"
            />
            {cameraEnabled && (
              <div className="absolute bottom-3 right-3 w-36 sm:w-44 aspect-[4/3] rounded-xl overflow-hidden border-2 border-white/30 bg-black shadow-2xl">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />
                {isBroadcasting && (
                  <span className="absolute top-1.5 left-2 inline-flex items-center gap-1 text-[10px] font-bold text-white bg-rose-600/90 px-1.5 py-0.5 rounded">
                    EN VIVO
                  </span>
                )}
              </div>
            )}
          </div>

          <div
            className={cn(
              "lg:col-span-5 flex flex-col justify-between space-y-4 rounded-2xl border p-5 sm:p-6 transition-all duration-300",
              phase === "revealed"
                ? "border-amber-400/70 bg-gradient-to-b from-amber-500/20 via-slate-900/95 to-slate-950/95 shadow-[0_0_50px_-14px_rgba(245,158,11,0.5)]"
                : "border-white/10 bg-slate-900/75"
            )}
          >
            {/* Optional Prize Showcase Visual Strip (Linked Raffle) */}
            {!isFreeMode && raffle?.prizeImageUrl && (
              <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
                <img
                  src={raffle.prizeImageUrl}
                  alt={raffle.prizeName}
                  className="h-12 w-16 rounded-lg object-cover border border-white/15 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-amber-300">
                    Premio en juego
                  </p>
                  <p className="text-xs font-bold text-white truncate">
                    {raffle.prizeName}
                  </p>
                </div>
              </div>
            )}

            {/* Clean Unboxed Metadata Strip */}
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400 tabular-nums border-b border-white/10 pb-3">
              {isFreeMode ? (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <Ticket className="h-3.5 w-3.5 text-slate-400" />
                    {freePool.length} disponibles de {freeTotalConfigured}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Trophy className="h-3.5 w-3.5 text-amber-400" />
                    {freeHistory.length} extraídas
                  </span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <Ticket className="h-3.5 w-3.5 text-slate-400" />
                    {realPool.length} {realPool.length === 1 ? "bolilla real" : "bolillas reales"}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-slate-400" />
                    {uniqueParticipants} participantes
                  </span>
                </>
              )}
            </div>

            {/* Adaptive Hero Reveal Readout (Mode-Aware) */}
            <div className="py-4 text-center space-y-3 flex-1 flex flex-col items-center justify-center">
              <p className="text-xs font-medium text-slate-400">
                {phase === "spinning"
                  ? isSimulating
                    ? "Girando tómbola en simulacro..."
                    : effectiveDrawMode === "names_only"
                    ? "Mezclando participantes..."
                    : "Mezclando bolillas..."
                  : phase === "extracting"
                  ? "Extrayendo bolilla ganadora..."
                  : phase === "revealed"
                  ? isSimulating
                    ? "Resultado de simulacro"
                    : effectiveDrawMode === "names_only"
                    ? "Participante ganador"
                    : effectiveDrawMode === "assigned_number"
                    ? "Bolilla y ganador oficial"
                    : "Número ganador"
                  : "Bolillero listo"}
              </p>

              {effectiveDrawMode === "names_only" ? (
                /* NAMES ONLY HERO DISPLAY (ZERO NUMBERS SHOWN) */
                <div className="space-y-3 w-full px-2">
                  {phase === "revealed" && (
                    <div className="mx-auto h-14 w-14 rounded-full bg-gradient-to-br from-amber-200 via-amber-400 to-amber-600 text-slate-950 font-black text-xl flex items-center justify-center shadow-lg">
                      {getInitialsMonogram(displayName)}
                    </div>
                  )}
                  <div
                    data-testid="raffle-drum-readout"
                    className={cn(
                      "font-extrabold tracking-tight leading-tight break-words transition-colors",
                      phase === "revealed"
                        ? "text-3xl sm:text-4xl text-amber-300"
                        : phase === "spinning"
                        ? "text-2xl sm:text-3xl text-amber-200"
                        : "text-xl sm:text-2xl text-white"
                    )}
                  >
                    {displayName}
                  </div>
                </div>
              ) : (
                /* NUMBERS OR ASSIGNED NUMBER + NAME HERO DISPLAY */
                <>
                  <div
                    data-testid="raffle-drum-readout"
                    className={cn(
                      "font-mono tabular-nums font-extrabold tracking-widest text-5xl sm:text-6xl transition-colors",
                      phase === "spinning"
                        ? "text-amber-300"
                        : phase === "revealed"
                        ? "text-amber-400"
                        : "text-white"
                    )}
                  >
                    {displayTicket}
                  </div>
                  <p
                    className={cn(
                      "font-bold text-white px-2 break-words",
                      effectiveDrawMode === "assigned_number" && phase === "revealed"
                        ? "text-2xl text-amber-100"
                        : "text-lg"
                    )}
                  >
                    {displayName}
                  </p>
                </>
              )}

              {displaySubtitle && (
                <p className="text-xs text-slate-400 leading-relaxed max-w-xs">
                  {displaySubtitle}
                </p>
              )}

              {raffle?.drawVerificationCode && phase === "revealed" && !isSimulating && (
                <button
                  type="button"
                  onClick={handleCopyAudit}
                  className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-400 hover:text-emerald-300 transition-colors pt-1"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Auditoría: {raffle.drawVerificationCode}</span>
                  {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              )}
            </div>

            {/* Action Buttons */}
            <div className="space-y-2.5 pt-3 border-t border-white/10">
              {isFreeMode ? (
                <>
                  <Button
                    type="button"
                    onClick={handleFreeSpin}
                    disabled={isBusy || freePool.length === 0}
                    className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
                  >
                    {isBusy ? (
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4 mr-2" />
                    )}
                    {freeHistory.length === 0
                      ? "Girar tómbola y sacar ganador"
                      : "Sacar siguiente ganador"}
                  </Button>
                  {freeHistory.length > 0 && (
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        onClick={handleCopyFreeResults}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        <Share2 className="h-4 w-4 mr-1.5" />
                        Copiar lista
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isBusy}
                        onClick={handleResetFreeTombola}
                        className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
                      >
                        <RotateCcw className="h-4 w-4 mr-1.5" />
                        Reiniciar
                      </Button>
                    </div>
                  )}
                </>
              ) : pendingRevealQueue.length > 0 ? (
                <Button
                  type="button"
                  onClick={handleRevealNextQueuedWinner}
                  disabled={isBusy}
                  className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold"
                >
                  <Sparkles className="h-4 w-4 mr-2" />
                  Extraer siguiente ganador ({pendingRevealQueue.length} pendiente
                  {pendingRevealQueue.length === 1 ? "" : "s"})
                </Button>
              ) : !alreadyDrawn ? (
                <>
                  <Button
                    type="button"
                    onClick={() => handleOfficialDraw(false)}
                    disabled={isBusy || realPool.length === 0}
                    className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
                  >
                    {isBusy && !isSimulating ? (
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4 mr-2" />
                    )}
                    Realizar sorteo oficial ({raffle.winnersCount}{" "}
                    {raffle.winnersCount === 1 ? "ganador" : "ganadores"})
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleSimulation}
                    disabled={isBusy}
                    className="w-full border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
                  >
                    <RotateCcw className="h-4 w-4 mr-2" />
                    {realPool.length === 0
                      ? "Probar tómbola con demostración"
                      : "Probar simulacro (sin guardar)"}
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    type="button"
                    onClick={handleCopyWhatsAppResult}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    <Share2 className="h-4 w-4 mr-2" />
                    Copiar resultado para WhatsApp
                  </Button>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleOfficialDraw(true)}
                      disabled={isBusy || remainingPoolForAlternate === 0}
                      className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
                    >
                      <RotateCcw className="h-4 w-4 mr-1.5" />
                      Suplente
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleSimulation}
                      disabled={isBusy}
                      className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
                    >
                      <Play className="h-4 w-4 mr-1.5" />
                      Simulacro
                    </Button>
                  </div>
                </>
              )}

              {!isFreeMode && realPool.length === 0 && (
                <p className="text-[11px] text-amber-300/90 text-center">
                  Cuando haya participantes aprobados podrás ejecutar el sorteo oficial, o cambiar arriba a &ldquo;Tómbola libre&rdquo; para sortear ahora mismo.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* TV Broadcast Lower-Third Winners Ticker */}
        {recentTickerWinners.length > 0 && (
          <div className="rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 flex items-center gap-3 overflow-x-auto">
            <span className="text-[11px] font-bold text-amber-300 whitespace-nowrap shrink-0">
              Últimos ganadores
            </span>
            <span className="h-3.5 w-px bg-white/15 shrink-0" />
            <div className="flex items-center gap-3 text-xs text-slate-200 whitespace-nowrap">
              {recentTickerWinners.map((item, idx) => (
                <span key={`${item.order}-${item.label}-${idx}`} className="inline-flex items-center gap-1.5">
                  <span className="font-mono tabular-nums font-bold text-amber-400">
                    {item.order}º
                  </span>
                  <span className="font-medium text-white">{item.label}</span>
                  {idx < recentTickerWinners.length - 1 && (
                    <span className="text-slate-500 ml-1.5" aria-hidden="true">
                      ·
                    </span>
                  )}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
      </div>

      {/* Free Tombola Results History */}
      {isFreeMode && freeHistory.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-foreground">
              Resultados extraídos ({freeHistory.length})
            </h4>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCopyFreeResults}
              className="whitespace-nowrap shrink-0"
            >
              <Share2 className="h-3.5 w-3.5 mr-1.5" />
              Copiar para WhatsApp
            </Button>
          </div>
          <div className="divide-y divide-border">
            {freeHistory.map((item) => {
              const rowKey = `free-${item.order}-${item.excludeKey}`;
              return (
                <div
                  key={rowKey}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {item.mode === "names_only" ? (
                      <span className="h-9 w-9 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0">
                        {getInitialsMonogram(item.participantName)}
                      </span>
                    ) : (
                      <span className="font-mono tabular-nums text-sm font-bold px-2.5 py-1 rounded-md bg-primary/10 text-primary shrink-0">
                        {formatTicketNumber(item.ticketNumber || 1)}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">
                        {item.order}º — {item.participantName}
                      </p>
                      <p className="text-xs text-muted-foreground font-mono truncate">
                        {item.verificationHash}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={downloadingCertKey === rowKey}
                    onClick={() => handleDownloadFreeCertificate(item)}
                    className="whitespace-nowrap shrink-0"
                  >
                    {downloadingCertKey === rowKey ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    Certificado PNG
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Linked Raffle Winners Podium List with Certificate PNG Export */}
      {!isFreeMode && lastRevealed.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-foreground">
              Ganadores registrados ({lastRevealed.length})
            </h4>
            <span className="text-xs text-muted-foreground">
              Cada resultado tiene código de auditoría y certificado PNG descargable
            </span>
          </div>
          <div className="divide-y divide-border">
            {lastRevealed.map((winner) => {
              const rowKey = `${winner.rank}-${winner.ticketNumber}`;
              return (
                <div
                  key={rowKey}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {linkedDisplayMode === "names_only" ? (
                      <span className="h-9 w-9 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0">
                        {getInitialsMonogram(winner.passengerName)}
                      </span>
                    ) : (
                      <span className="font-mono tabular-nums text-sm font-bold px-2.5 py-1 rounded-md bg-primary/10 text-primary shrink-0">
                        {formatTicketNumber(winner.ticketNumber)}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">
                        {winner.passengerName}
                        {winner.passengerDniMasked ? ` (${winner.passengerDniMasked})` : ""}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        {winner.prizeLabel} ·{" "}
                        <span className="font-mono">{winner.verificationHash}</span>
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={downloadingCertKey === rowKey}
                    onClick={() => handleDownloadCertificate(winner)}
                    className="whitespace-nowrap shrink-0"
                  >
                    {downloadingCertKey === rowKey ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    Certificado PNG
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

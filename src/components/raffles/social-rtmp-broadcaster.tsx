"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Radio,
  Square,
  Mic,
  MicOff,
  Camera,
  CameraOff,
  Smartphone,
  Monitor,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  Download,
  Video,
  CheckCircle2,
  X,
  ShieldCheck,
} from "lucide-react";
import {
  SOCIAL_RTMP_PRESETS,
  type SocialStreamPlatform,
  type StreamAspectRatio,
} from "@/lib/rtmp-relay-utils";
import {
  SocialBroadcastCompositor,
  type CompositorOverlaySnapshot,
} from "@/lib/social-stream-compositor";
import { useToast } from "@/hooks/use-toast";
import { auth } from "@/lib/firebase";
import { cn } from "@/lib/utils";

interface PlatformDraft {
  enabled: boolean;
  serverUrl: string;
  streamKey: string;
  showKey: boolean;
}

type BroadcastStatus = "idle" | "connecting" | "live" | "error";

interface SocialRtmpBroadcasterPanelProps {
  open: boolean;
  onClose: () => void;
  cameraEnabled: boolean;
  onToggleCamera: () => void;
  getSourceCanvas: () => HTMLCanvasElement | null;
  getWebcamVideo: () => HTMLVideoElement | null;
  overlaySnapshot: CompositorOverlaySnapshot;
  onStreamingStateChange?: (isLive: boolean, platforms: SocialStreamPlatform[]) => void;
}

const PLATFORM_ORDER: SocialStreamPlatform[] = [
  "instagram",
  "facebook",
  "youtube",
  "tiktok",
];

const PLATFORM_BADGE_STYLES: Record<SocialStreamPlatform, string> = {
  instagram: "border-pink-500/50 bg-pink-500/10 text-pink-600 dark:text-pink-300",
  facebook: "border-blue-500/50 bg-blue-500/10 text-blue-600 dark:text-blue-300",
  youtube: "border-red-500/50 bg-red-500/10 text-red-600 dark:text-red-300",
  tiktok: "border-slate-500/50 bg-slate-500/10 text-foreground",
};

function formatElapsed(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "video/webm;codecs=vp8,opus",
    "video/webm;codecs=vp9,opus",
    "video/webm",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return "";
}

export function SocialRtmpBroadcasterPanel({
  open,
  onClose,
  cameraEnabled,
  onToggleCamera,
  getSourceCanvas,
  getWebcamVideo,
  overlaySnapshot,
  onStreamingStateChange,
}: SocialRtmpBroadcasterPanelProps) {
  const { toast } = useToast();

  // Stream keys are strictly kept in React memory — NEVER persisted to localStorage/Firestore
  const [platforms, setPlatforms] = useState<Record<SocialStreamPlatform, PlatformDraft>>({
    instagram: {
      enabled: true,
      serverUrl: SOCIAL_RTMP_PRESETS.instagram.defaultServerUrl,
      streamKey: "",
      showKey: false,
    },
    facebook: {
      enabled: false,
      serverUrl: SOCIAL_RTMP_PRESETS.facebook.defaultServerUrl,
      streamKey: "",
      showKey: false,
    },
    youtube: {
      enabled: false,
      serverUrl: SOCIAL_RTMP_PRESETS.youtube.defaultServerUrl,
      streamKey: "",
      showKey: false,
    },
    tiktok: {
      enabled: false,
      serverUrl: SOCIAL_RTMP_PRESETS.tiktok.defaultServerUrl,
      streamKey: "",
      showKey: false,
    },
  });

  const [aspect, setAspect] = useState<StreamAspectRatio>("9:16");
  const [micEnabled, setMicEnabled] = useState<boolean>(true);
  const [micMutedLive, setMicMutedLive] = useState<boolean>(false);

  const [status, setStatus] = useState<BroadcastStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activePlatforms, setActivePlatforms] = useState<SocialStreamPlatform[]>([]);
  const [bytesSent, setBytesSent] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [isRecordingLocal, setIsRecordingLocal] = useState<boolean>(false);

  // Refs for real-time compositor & sequential chunk pump
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<CompositorOverlaySnapshot>(overlaySnapshot);
  overlayRef.current = overlaySnapshot;

  const compositorRef = useRef<SocialBroadcastCompositor | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const sessionRef = useRef<{ sessionId: string; token: string } | null>(null);
  const chunkQueueRef = useRef<Blob[]>([]);
  const pumpingRef = useRef<boolean>(false);
  const stoppingRef = useRef<boolean>(false);

  // Local recording fallback state
  const localRecorderRef = useRef<MediaRecorder | null>(null);
  const localChunksRef = useRef<Blob[]>([]);

  const enabledPlatformsList = useMemo(
    () => PLATFORM_ORDER.filter((p) => platforms[p].enabled),
    [platforms]
  );

  // Keep compositor alive while panel is open OR while actively streaming
  const shouldKeepCompositor = open || status === "connecting" || status === "live" || isRecordingLocal;

  useEffect(() => {
    if (!shouldKeepCompositor) {
      if (compositorRef.current) {
        compositorRef.current.destroy();
        compositorRef.current = null;
      }
      return;
    }

    if (!compositorRef.current) {
      try {
        const comp = new SocialBroadcastCompositor({
          aspect,
          getSourceCanvas,
          getWebcamVideo,
          getOverlaySnapshot: () => overlayRef.current,
          getPreviewCanvas: () => previewCanvasRef.current,
        });
        comp.startRendering();
        compositorRef.current = comp;
      } catch {
        // Ignore if canvas 2D unavailable
      }
    }
  }, [shouldKeepCompositor, aspect, getSourceCanvas, getWebcamVideo]);

  useEffect(() => {
    compositorRef.current?.setAspect(aspect);
  }, [aspect]);

  // Elapsed live timer
  useEffect(() => {
    if (status !== "live" && status !== "connecting") {
      setElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [status]);

  // Notify parent bar about live social status
  useEffect(() => {
    onStreamingStateChange?.(status === "live" || status === "connecting", activePlatforms);
  }, [status, activePlatforms, onStreamingStateChange]);

  const stopLiveStream = useCallback(
    async (silent = false) => {
      stoppingRef.current = true;
      chunkQueueRef.current = [];

      if (recorderRef.current) {
        try {
          if (recorderRef.current.state !== "inactive") {
            recorderRef.current.stop();
          }
        } catch {
          // Ignore
        }
        recorderRef.current = null;
      }

      compositorRef.current?.disposeAudio();

      const currentSession = sessionRef.current;
      sessionRef.current = null;

      if (currentSession) {
        try {
          await fetch("/api/social-stream/stop", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-stream-session": currentSession.sessionId,
              "x-stream-token": currentSession.token,
            },
            body: JSON.stringify(currentSession),
          });
        } catch {
          // Best-effort cleanup
        }
      }

      setStatus("idle");
      setActivePlatforms([]);
      setBytesSent(0);
      setMicMutedLive(false);
      stoppingRef.current = false;

      if (!silent) {
        toast({
          title: "Transmisión a redes detenida",
          description: "El directo se cerró correctamente.",
        });
      }
    },
    [toast]
  );

  // Clean up on unmount or browser tab close
  useEffect(() => {
    const handleUnload = () => {
      const s = sessionRef.current;
      if (s && navigator.sendBeacon) {
        const blob = new Blob([JSON.stringify(s)], { type: "application/json" });
        navigator.sendBeacon("/api/social-stream/stop", blob);
      }
    };
    window.addEventListener("beforeunload", handleUnload);
    return () => {
      window.removeEventListener("beforeunload", handleUnload);
      if (sessionRef.current) {
        stopLiveStream(true);
      }
      compositorRef.current?.destroy();
      compositorRef.current = null;
    };
  }, [stopLiveStream]);

  const pumpChunkQueue = useCallback(async () => {
    if (pumpingRef.current) return;
    pumpingRef.current = true;

    try {
      while (chunkQueueRef.current.length > 0 && !stoppingRef.current) {
        const session = sessionRef.current;
        if (!session) break;

        // Drop oldest excess backlog if network stalls to keep live latency low
        if (chunkQueueRef.current.length > 8) {
          chunkQueueRef.current = chunkQueueRef.current.slice(-3);
        }

        const blob = chunkQueueRef.current.shift();
        if (!blob || blob.size === 0) continue;

        const res = await fetch("/api/social-stream/chunk", {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream",
            "x-stream-session": session.sessionId,
            "x-stream-token": session.token,
          },
          body: blob,
        });

        const data = await res.json().catch(() => null);

        if (!res.ok || !data?.ok) {
          const errText =
            data?.lastError ||
            data?.error ||
            "La red social cerró la conexión. Verificá tu Clave de transmisión.";
          setErrorMessage(errText);
          setStatus("error");
          await stopLiveStream(true);
          setStatus("error");
          setErrorMessage(errText);
          toast({
            title: "Se interrumpió la transmisión",
            description: errText,
            variant: "destructive",
          });
          break;
        }

        if (typeof data.bytesSent === "number") {
          setBytesSent(data.bytesSent);
        }
        if (data.status === "live") {
          setStatus("live");
        }
      }
    } catch {
      // Transient fetch hiccup; next chunk retries or server watchdog handles it
    } finally {
      pumpingRef.current = false;
    }
  }, [stopLiveStream, toast]);

  const handleTogglePlatform = (platform: SocialStreamPlatform) => {
    if (status === "live" || status === "connecting") return;
    setPlatforms((prev) => {
      const next = {
        ...prev,
        [platform]: { ...prev[platform], enabled: !prev[platform].enabled },
      };
      // Smart aspect default when only 1 platform is selected
      const active = PLATFORM_ORDER.filter((p) => next[p].enabled);
      if (active.length === 1) {
        setAspect(SOCIAL_RTMP_PRESETS[active[0]].recommendedAspect);
      }
      return next;
    });
  };

  const handleStartLiveStream = async () => {
    setErrorMessage(null);

    if (typeof MediaRecorder === "undefined") {
      setErrorMessage(
        "Tu navegador no soporta codificación de video en vivo (MediaRecorder). Usá Chrome, Edge o Firefox actualizado."
      );
      return;
    }

    const targets = enabledPlatformsList.map((p) => ({
      platform: p,
      serverUrl: platforms[p].serverUrl.trim(),
      streamKey: platforms[p].streamKey.trim(),
    }));

    if (targets.length === 0) {
      setErrorMessage("Seleccioná al menos una red social para transmitir.");
      return;
    }

    const missingKey = targets.find((t) => !t.streamKey);
    if (missingKey) {
      setErrorMessage(
        `Pegá la Clave de transmisión (Stream Key) de ${SOCIAL_RTMP_PRESETS[missingKey.platform].label}.`
      );
      return;
    }

    const missingServer = targets.find((t) => !t.serverUrl);
    if (missingServer) {
      setErrorMessage(
        `Ingresá la URL del servidor RTMPS de ${SOCIAL_RTMP_PRESETS[missingServer.platform].label}.`
      );
      return;
    }

    setStatus("connecting");
    stoppingRef.current = false;
    chunkQueueRef.current = [];

    try {
      const idToken = await auth.currentUser?.getIdToken().catch(() => null);
      if (!idToken) {
        setStatus("error");
        setErrorMessage("Sesión de administrador requerida para iniciar la transmisión.");
        return;
      }

      // 1. Start server-side ffmpeg RTMPS relay
      const startRes = await fetch("/api/social-stream/start", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ targets, aspect }),
      });

      const startData = await startRes.json().catch(() => null);
      if (!startRes.ok || !startData?.sessionId || !startData?.token) {
        const msg =
          startData?.error || "No se pudo iniciar el servidor de transmisión.";
        setStatus("error");
        setErrorMessage(msg);
        return;
      }

      sessionRef.current = {
        sessionId: startData.sessionId,
        token: startData.token,
      };
      setActivePlatforms(startData.platforms || enabledPlatformsList);

      // 2. Ensure compositor is ready and create MediaStream (30fps video + WebAudio/mic)
      if (!compositorRef.current) {
        compositorRef.current = new SocialBroadcastCompositor({
          aspect,
          getSourceCanvas,
          getWebcamVideo,
          getOverlaySnapshot: () => overlayRef.current,
          getPreviewCanvas: () => previewCanvasRef.current,
        });
      }
      compositorRef.current.setAspect(aspect);

      const { stream, micActive } =
        await compositorRef.current.createBroadcastMediaStream({
          includeMic: micEnabled,
        });

      if (micEnabled && !micActive) {
        toast({
          title: "Transmitiendo sin micrófono",
          description:
            "No se obtuvo permiso de micrófono; el video se emite igual con pista de audio silenciosa.",
        });
      }

      // 3. Launch MediaRecorder sending 500ms WebM chunks to /api/social-stream/chunk
      const mimeType = pickSupportedRecorderMime();
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: 2_500_000,
        audioBitsPerSecond: 128_000,
      });

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0 && !stoppingRef.current) {
          chunkQueueRef.current.push(ev.data);
          pumpChunkQueue();
        }
      };

      recorder.onerror = () => {
        setErrorMessage("Error en el codificador de video del navegador.");
        stopLiveStream(true);
        setStatus("error");
      };

      recorderRef.current = recorder;
      recorder.start(500);

      toast({
        title: "Conectando con tus redes sociales...",
        description: `Emitiendo la Tómbola 3D en ${aspect} hacia ${targets
          .map((t) => SOCIAL_RTMP_PRESETS[t.platform].label)
          .join(" + ")}.`,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "No se pudo iniciar la transmisión en vivo.";
      await stopLiveStream(true);
      setStatus("error");
      setErrorMessage(msg);
    }
  };

  const handleToggleLiveMicMute = () => {
    const nextMuted = !micMutedLive;
    setMicMutedLive(nextMuted);
    compositorRef.current?.setMicMuted(nextMuted);
  };

  const handleToggleLocalRecording = async () => {
    if (isRecordingLocal) {
      try {
        localRecorderRef.current?.stop();
      } catch {
        // Ignore
      }
      setIsRecordingLocal(false);
      return;
    }

    if (typeof MediaRecorder === "undefined" || !compositorRef.current) {
      toast({
        title: "Grabación no disponible",
        description: "Tu navegador no soporta grabación de video local.",
        variant: "destructive",
      });
      return;
    }

    try {
      const { stream } = await compositorRef.current.createBroadcastMediaStream({
        includeMic: micEnabled,
      });
      const mimeType = pickSupportedRecorderMime();
      localChunksRef.current = [];
      const rec = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: 3_000_000,
      });

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          localChunksRef.current.push(ev.data);
        }
      };

      rec.onstop = () => {
        const blob = new Blob(localChunksRef.current, {
          type: mimeType || "video/webm",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `tombola-en-vivo-${aspect.replace(":", "x")}-${Date.now()}.webm`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        if (status !== "live" && status !== "connecting") {
          compositorRef.current?.disposeAudio();
        }
        toast({
          title: "Video grabado y descargado",
          description: "Listo para subir como Reel, Short o Historia.",
        });
      };

      localRecorderRef.current = rec;
      rec.start(500);
      setIsRecordingLocal(true);
      toast({
        title: "Grabando tómbola en video...",
        description: "Girala abajo y tocá 'Detener grabación' cuando termines.",
      });
    } catch {
      toast({
        title: "No se pudo iniciar la grabación",
        variant: "destructive",
      });
    }
  };

  if (!open) return null;

  const isStreaming = status === "connecting" || status === "live";
  const mbSent = (bytesSent / (1024 * 1024)).toFixed(1);

  return (
    <div className="rounded-2xl border border-primary/30 bg-card shadow-lg overflow-hidden">
      {/* Header */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-border bg-muted/30 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={cn(
              "h-9 w-9 rounded-xl flex items-center justify-center shrink-0",
              status === "live"
                ? "bg-rose-600 text-white"
                : "bg-primary/15 text-primary"
            )}
          >
            <Radio className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm font-bold text-foreground">
                Transmisión Directa a Redes Sociales
              </h4>
              {status === "live" && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                  <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                  EN VIVO · {formatElapsed(elapsedSec)} · {mbSent} MB
                </span>
              )}
              {status === "connecting" && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Conectando señal RTMPS...
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Emití esta Tómbola 3D directamente en Instagram Live, Facebook Live, YouTube Live o TikTok Live sin instalar OBS.
            </p>
          </div>
        </div>

        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="h-8 w-8 rounded-lg shrink-0"
          onClick={onClose}
          title={isStreaming ? "Minimizar panel (la transmisión sigue activa)" : "Cerrar panel"}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Body Grid: Config (left) + Live Monitor Preview (right) */}
      <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Destinations + Stream Keys + Controls */}
        <div className="lg:col-span-7 space-y-4">
          {/* Step 1: Select Platforms */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-foreground">
              1. Elegí las redes donde querés salir en vivo (podés activar varias a la vez)
            </Label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PLATFORM_ORDER.map((platform) => {
                const preset = SOCIAL_RTMP_PRESETS[platform];
                const active = platforms[platform].enabled;
                return (
                  <button
                    key={platform}
                    type="button"
                    disabled={isStreaming}
                    onClick={() => handleTogglePlatform(platform)}
                    className={cn(
                      "rounded-xl border px-3 py-2.5 text-left transition-all text-xs font-semibold flex flex-col gap-1 disabled:opacity-60",
                      active
                        ? PLATFORM_BADGE_STYLES[platform]
                        : "border-border bg-background text-muted-foreground hover:border-foreground/30"
                    )}
                  >
                    <span className="flex items-center justify-between gap-1">
                      <span className="truncate">{preset.label}</span>
                      {active && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                    </span>
                    <span className="text-[10px] font-normal opacity-80">
                      Ideal {preset.recommendedAspect}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Stream Keys for enabled platforms */}
          {enabledPlatformsList.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-semibold text-foreground">
                  2. Pegá tu Clave de transmisión (Stream Key)
                </Label>
                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                  Solo en memoria, nunca se guarda
                </span>
              </div>

              <div className="space-y-2.5">
                {enabledPlatformsList.map((platform) => {
                  const preset = SOCIAL_RTMP_PRESETS[platform];
                  const draft = platforms[platform];
                  return (
                    <div
                      key={platform}
                      className="rounded-xl border border-border bg-muted/20 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-foreground">
                          {preset.label}
                        </span>
                        <span className="text-[11px] text-muted-foreground truncate">
                          {preset.recommendedAspect === "9:16" ? "Vertical 9:16" : "Horizontal 16:9"}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground leading-snug">
                        {preset.guideShort}
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <div className="sm:col-span-5 space-y-1">
                          <Label className="text-[11px] text-muted-foreground">
                            URL del servidor RTMPS
                          </Label>
                          <Input
                            disabled={isStreaming}
                            value={draft.serverUrl}
                            onChange={(e) =>
                              setPlatforms((prev) => ({
                                ...prev,
                                [platform]: {
                                  ...prev[platform],
                                  serverUrl: e.target.value,
                                },
                              }))
                            }
                            placeholder="rtmps://..."
                            className="h-8 text-xs font-mono bg-background"
                          />
                        </div>

                        <div className="sm:col-span-7 space-y-1">
                          <Label className="text-[11px] text-muted-foreground">
                            Clave de transmisión (Stream Key)
                          </Label>
                          <div className="relative">
                            <Input
                              type={draft.showKey ? "text" : "password"}
                              disabled={isStreaming}
                              autoComplete="off"
                              spellCheck={false}
                              value={draft.streamKey}
                              onChange={(e) =>
                                setPlatforms((prev) => ({
                                  ...prev,
                                  [platform]: {
                                    ...prev[platform],
                                    streamKey: e.target.value,
                                  },
                                }))
                              }
                              placeholder="Pegá aquí la clave de transmisión..."
                              className="h-8 text-xs font-mono pr-9 bg-background"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setPlatforms((prev) => ({
                                  ...prev,
                                  [platform]: {
                                    ...prev[platform],
                                    showKey: !prev[platform].showKey,
                                  },
                                }))
                              }
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                              aria-label={draft.showKey ? "Ocultar clave" : "Mostrar clave"}
                            >
                              {draft.showKey ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Step 3: Aspect, Audio & Camera Controls */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <div className="inline-flex items-center gap-1 rounded-xl border border-border bg-muted/40 p-1 text-xs">
              <button
                type="button"
                disabled={isStreaming}
                onClick={() => setAspect("9:16")}
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap disabled:opacity-60",
                  aspect === "9:16"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Smartphone className="h-3.5 w-3.5" />
                Vertical 9:16
              </button>
              <button
                type="button"
                disabled={isStreaming}
                onClick={() => setAspect("16:9")}
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap disabled:opacity-60",
                  aspect === "16:9"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Monitor className="h-3.5 w-3.5" />
                Horizontal 16:9
              </button>
            </div>

            {isStreaming ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleToggleLiveMicMute}
                className="rounded-xl gap-1.5 text-xs"
              >
                {micMutedLive ? (
                  <>
                    <MicOff className="h-3.5 w-3.5 text-rose-500" />
                    Mic silenciado
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5 text-emerald-500" />
                    Mic activo
                  </>
                )}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setMicEnabled((v) => !v)}
                className="rounded-xl gap-1.5 text-xs"
              >
                {micEnabled ? (
                  <>
                    <Mic className="h-3.5 w-3.5 text-emerald-500" />
                    Micrófono ON
                  </>
                ) : (
                  <>
                    <MicOff className="h-3.5 w-3.5 text-muted-foreground" />
                    Sin micrófono
                  </>
                )}
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onToggleCamera}
              className="rounded-xl gap-1.5 text-xs"
            >
              {cameraEnabled ? (
                <>
                  <Camera className="h-3.5 w-3.5 text-emerald-500" />
                  Cámara ON
                </>
              ) : (
                <>
                  <CameraOff className="h-3.5 w-3.5 text-muted-foreground" />
                  Cámara OFF
                </>
              )}
            </Button>
          </div>

          {/* Error Banner */}
          {errorMessage && (
            <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <p className="leading-snug">{errorMessage}</p>
            </div>
          )}

          {/* Primary Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {isStreaming ? (
              <Button
                type="button"
                variant="destructive"
                onClick={() => stopLiveStream(false)}
                className="rounded-xl gap-2 font-semibold"
              >
                <Square className="h-4 w-4 fill-current" />
                Detener transmisión en redes
              </Button>
            ) : (
              <Button
                type="button"
                onClick={handleStartLiveStream}
                disabled={enabledPlatformsList.length === 0}
                className="rounded-xl bg-rose-600 hover:bg-rose-500 text-white gap-2 font-semibold"
              >
                <Radio className="h-4 w-4" />
                Salir EN VIVO en{" "}
                {enabledPlatformsList.length === 1
                  ? SOCIAL_RTMP_PRESETS[enabledPlatformsList[0]].label
                  : `${enabledPlatformsList.length} redes`}
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              onClick={handleToggleLocalRecording}
              className="rounded-xl gap-1.5 text-xs"
            >
              {isRecordingLocal ? (
                <>
                  <Download className="h-3.5 w-3.5 text-rose-500 animate-pulse" />
                  Detener y descargar video
                </>
              ) : (
                <>
                  <Video className="h-3.5 w-3.5" />
                  Grabar video local (.webm)
                </>
              )}
            </Button>
          </div>

          {status === "live" && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
              ¡Ya estás transmitiendo en vivo! Ahora podés girar la tómbola 3D aquí abajo y los espectadores en{" "}
              {activePlatforms.map((p) => SOCIAL_RTMP_PRESETS[p].label).join(", ")} verán todo en tiempo real.
            </p>
          )}
        </div>

        {/* Right: Real-Time Composed Broadcast Preview Monitor */}
        <div className="lg:col-span-5 flex flex-col items-center justify-center rounded-xl border border-border bg-slate-950 p-3.5 space-y-2.5">
          <div className="w-full flex items-center justify-between text-[11px] text-slate-400">
            <span className="font-semibold text-slate-200">
              Monitor de salida ({aspect})
            </span>
            <span className="tabular-nums">
              {aspect === "9:16" ? "720×1280 · 30fps" : "1280×720 · 30fps"}
            </span>
          </div>

          <div
            className={cn(
              "relative overflow-hidden rounded-lg border border-white/15 bg-black flex items-center justify-center shadow-inner",
              aspect === "9:16" ? "w-[185px] aspect-[9/16]" : "w-full aspect-video"
            )}
          >
            <canvas
              ref={previewCanvasRef}
              className="w-full h-full object-contain block"
            />
          </div>

          <p className="text-[11px] text-slate-400 text-center leading-snug">
            Así es exactamente como se verá el vivo en tus redes sociales.
          </p>
        </div>
      </div>
    </div>
  );
}

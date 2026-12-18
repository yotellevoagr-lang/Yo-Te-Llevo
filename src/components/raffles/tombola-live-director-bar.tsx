"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Radio,
  Square,
  Copy,
  Check,
  ExternalLink,
  Share2,
  Eye,
  Send,
  Monitor,
  Smartphone,
  Camera,
  CameraOff,
  MessageSquare,
  Loader2,
  X,
  Tv,
  ImagePlus,
} from "lucide-react";
import {
  buildLiveBroadcastShareUrl,
  buildLiveBroadcastWhatsAppText,
} from "@/lib/tombola-live-utils";
import type { LiveCheerMessage } from "@/lib/tombola-live-hub";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

interface TombolaLiveDirectorBarProps {
  isBroadcasting: boolean;
  togglingLive: boolean;
  broadcastTitle: string;
  announcement: string;
  cameraEnabled: boolean;
  companyLogoUrl?: string | null;
  hasCustomLogo?: boolean;
  socialPanelOpen?: boolean;
  isSocialStreaming?: boolean;
  socialPlatformsCount?: number;
  onStartBroadcast: () => Promise<void> | void;
  onStopBroadcast: () => Promise<void> | void;
  onSendAnnouncement: (text: string) => Promise<void> | void;
  onToggleCamera: () => void;
  onUploadLogo?: (dataUrl: string) => Promise<void> | void;
  onClearCustomLogo?: () => Promise<void> | void;
  onToggleSocialPanel?: () => void;
}

function compressLogoFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Formato de imagen inválido."));
      img.onload = () => {
        const maxW = 320;
        const maxH = 160;
        const scale = Math.min(1, maxW / img.width, maxH / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("No se pudo procesar el logo."));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        let dataUrl = canvas.toDataURL("image/png");
        if (dataUrl.length > 140_000) {
          dataUrl = canvas.toDataURL("image/webp", 0.85);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

export function TombolaLiveDirectorBar({
  isBroadcasting,
  togglingLive,
  broadcastTitle,
  announcement,
  cameraEnabled,
  companyLogoUrl,
  hasCustomLogo = false,
  socialPanelOpen = false,
  isSocialStreaming = false,
  socialPlatformsCount = 0,
  onStartBroadcast,
  onStopBroadcast,
  onSendAnnouncement,
  onToggleCamera,
  onUploadLogo,
  onClearCustomLogo,
  onToggleSocialPanel,
}: TombolaLiveDirectorBarProps) {
  const { toast } = useToast();
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [viewersCount, setViewersCount] = useState<number>(0);
  const [totalReactions, setTotalReactions] = useState<number>(0);
  const [recentCheers, setRecentCheers] = useState<LiveCheerMessage[]>([]);
  const [draftAnnouncement, setDraftAnnouncement] = useState<string>(announcement);
  const [sendingAnnouncement, setSendingAnnouncement] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showCheers, setShowCheers] = useState(false);

  useEffect(() => {
    setDraftAnnouncement(announcement);
  }, [announcement]);

  // Connect to real-time SSE hub as director while broadcasting
  useEffect(() => {
    if (!isBroadcasting) {
      setViewersCount(0);
      setTotalReactions(0);
      setRecentCheers([]);
      return;
    }

    const es = new EventSource("/api/tombola-live/stream?role=director");

    const onInit = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data);
        if (typeof data.viewersCount === "number") setViewersCount(data.viewersCount);
        if (typeof data.totalReactions === "number") setTotalReactions(data.totalReactions);
        if (Array.isArray(data.recentCheers)) setRecentCheers(data.recentCheers);
      } catch {
        // Ignore malformed SSE payloads
      }
    };

    const onPresence = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data);
        if (typeof data.viewersCount === "number") setViewersCount(data.viewersCount);
        if (typeof data.totalReactions === "number") setTotalReactions(data.totalReactions);
      } catch {
        // Ignore
      }
    };

    const onReaction = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data);
        if (typeof data.totalReactions === "number") setTotalReactions(data.totalReactions);
      } catch {
        // Ignore
      }
    };

    const onCheer = (ev: MessageEvent) => {
      try {
        const msg = JSON.parse(ev.data) as LiveCheerMessage;
        setRecentCheers((prev) => [...prev.slice(-24), msg]);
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
  }, [isBroadcasting]);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const publicLiveUrl = origin ? buildLiveBroadcastShareUrl(origin) : "/raffles/live";
  const obs16x9Url = origin
    ? buildLiveBroadcastShareUrl(origin, { clean: true, aspect: "16:9" })
    : "/raffles/live?clean=1&aspect=16:9";
  const obs9x16Url = origin
    ? buildLiveBroadcastShareUrl(origin, { clean: true, aspect: "9:16" })
    : "/raffles/live?clean=1&aspect=9:16";

  const copyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast({ title: label });
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      toast({ title: "No se pudo copiar al portapapeles", variant: "destructive" });
    }
  };

  const handleSubmitAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingAnnouncement(true);
    try {
      await onSendAnnouncement(draftAnnouncement.trim());
    } finally {
      setSendingAnnouncement(false);
    }
  };

  return (
    <div
      className={cn(
        "rounded-2xl border p-4 sm:p-5 transition-colors space-y-4",
        isBroadcasting
          ? "border-rose-500/50 bg-rose-500/[0.06] dark:bg-rose-950/20"
          : "border-border bg-card"
      )}
    >
      {/* Top Row: Live Status + Primary Broadcast Action */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={cn(
              "h-10 w-10 rounded-xl flex items-center justify-center shrink-0",
              isBroadcasting
                ? "bg-rose-600 text-white"
                : "bg-muted text-muted-foreground"
            )}
          >
            <Radio className="h-5 w-5" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-bold text-foreground">
                {isBroadcasting
                  ? "Transmisión en Vivo Activa"
                  : "Transmitir Tómbola en Vivo"}
              </h4>
              {isBroadcasting && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                  <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                  EN VIVO
                </span>
              )}
              {isBroadcasting && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  · {viewersCount} {viewersCount === 1 ? "espectador" : "espectadores"} ·{" "}
                  {totalReactions} reacciones
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {isBroadcasting
                ? "Cada giro, extracción y ganador de la tómbola se sincroniza al instante en la pantalla pública de tus espectadores y en OBS / YouTube / Instagram Live."
                : "Activá la transmisión para generar un enlace público en tiempo real donde tus clientes ven girar la tómbola 3D en vivo, o usá la vista limpia en OBS / Instagram Live."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onToggleSocialPanel && (
            <Button
              type="button"
              size="sm"
              variant={isSocialStreaming ? "destructive" : socialPanelOpen ? "secondary" : "default"}
              onClick={onToggleSocialPanel}
              className={cn(
                "rounded-xl gap-1.5 font-semibold whitespace-nowrap",
                !isSocialStreaming &&
                  !socialPanelOpen &&
                  "bg-gradient-to-r from-pink-600 via-rose-600 to-orange-500 hover:opacity-95 text-white border-0"
              )}
            >
              {isSocialStreaming ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                  EN VIVO en {socialPlatformsCount || 1}{" "}
                  {socialPlatformsCount === 1 ? "red" : "redes"}
                </>
              ) : (
                <>
                  <Tv className="h-3.5 w-3.5" />
                  Transmitir a Redes (IG / FB / YT)
                </>
              )}
            </Button>
          )}

          {onUploadLogo && (
            <div className="inline-flex items-center gap-1">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  if (file.size > 5 * 1024 * 1024) {
                    toast({
                      title: "Imagen demasiado grande",
                      description: "Elegí un logo de hasta 5 MB (PNG, JPG o WebP).",
                      variant: "destructive",
                    });
                    return;
                  }
                  setUploadingLogo(true);
                  try {
                    const dataUrl = await compressLogoFileToDataUrl(file);
                    await onUploadLogo(dataUrl);
                    toast({
                      title: "Logo de empresa cargado en vivo",
                      description:
                        "Se mostrará en la tómbola, en la sala pública y en tus transmisiones a redes.",
                    });
                  } catch (err) {
                    toast({
                      title: "No se pudo cargar el logo",
                      description:
                        err instanceof Error ? err.message : "Probá con otro archivo PNG o JPG.",
                      variant: "destructive",
                    });
                  } finally {
                    setUploadingLogo(false);
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploadingLogo}
                onClick={() => logoInputRef.current?.click()}
                className="rounded-xl gap-1.5 whitespace-nowrap"
              >
                {uploadingLogo ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : companyLogoUrl ? (
                  <img
                    src={companyLogoUrl}
                    alt="Logo empresa"
                    className="h-4 w-4 rounded-sm object-contain bg-white/90 p-0.5"
                  />
                ) : (
                  <ImagePlus className="h-3.5 w-3.5" />
                )}
                {companyLogoUrl ? "Cambiar logo" : "Logo empresa"}
              </Button>
              {hasCustomLogo && onClearCustomLogo && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 rounded-lg text-muted-foreground hover:text-destructive"
                  title="Quitar logo personalizado"
                  onClick={() => onClearCustomLogo()}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onToggleCamera}
            className="rounded-xl gap-1.5 whitespace-nowrap"
          >
            {cameraEnabled ? (
              <>
                <CameraOff className="h-3.5 w-3.5 text-rose-500" />
                Apagar cámara
              </>
            ) : (
              <>
                <Camera className="h-3.5 w-3.5" />
                Cámara conductor
              </>
            )}
          </Button>

          {isBroadcasting ? (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={togglingLive}
              onClick={onStopBroadcast}
              className="rounded-xl gap-1.5 font-semibold whitespace-nowrap"
            >
              {togglingLive ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Square className="h-3.5 w-3.5 fill-current" />
              )}
              Finalizar vivo
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={togglingLive}
              onClick={onStartBroadcast}
              className="rounded-xl bg-rose-600 hover:bg-rose-500 text-white gap-1.5 font-semibold whitespace-nowrap"
            >
              {togglingLive ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Radio className="h-3.5 w-3.5" />
              )}
              Iniciar transmisión en vivo
            </Button>
          )}
        </div>
      </div>

      {/* Active Broadcast Sharing, OBS Links & On-Screen Banner Controls */}
      {isBroadcasting && (
        <div className="space-y-3 pt-3 border-t border-border/70">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="rounded-xl gap-1.5 text-xs"
              onClick={() =>
                copyText("public", publicLiveUrl, "Enlace público en vivo copiado")
              }
            >
              {copiedKey === "public" ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copiar link espectadores
            </Button>

            <Button
              type="button"
              size="sm"
              className="rounded-xl gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={() =>
                copyText(
                  "wa",
                  buildLiveBroadcastWhatsAppText(broadcastTitle, publicLiveUrl),
                  "Invitación de WhatsApp copiada"
                )
              }
            >
              {copiedKey === "wa" ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
              Invitar por WhatsApp
            </Button>

            <Button
              asChild
              type="button"
              size="sm"
              variant="outline"
              className="rounded-xl gap-1.5 text-xs"
            >
              <a href="/raffles/live" target="_blank" rel="noopener noreferrer">
                <Eye className="h-3.5 w-3.5" />
                Abrir sala pública
                <ExternalLink className="h-3 w-3 opacity-70" />
              </a>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-xl gap-1.5 text-xs"
              onClick={() =>
                copyText(
                  "obs16",
                  obs16x9Url,
                  "Enlace limpio 16:9 copiado (para OBS / YouTube Live)"
                )
              }
            >
              {copiedKey === "obs16" ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Monitor className="h-3.5 w-3.5" />
              )}
              OBS / YouTube (16:9)
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-xl gap-1.5 text-xs"
              onClick={() =>
                copyText(
                  "obs9",
                  obs9x16Url,
                  "Enlace vertical 9:16 copiado (para Instagram / TikTok Live)"
                )
              }
            >
              {copiedKey === "obs9" ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Smartphone className="h-3.5 w-3.5" />
              )}
              Vertical (9:16)
            </Button>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="rounded-xl gap-1.5 text-xs ml-auto"
              onClick={() => setShowCheers((v) => !v)}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Mensajes del público ({recentCheers.length})
            </Button>
          </div>

          {/* Live Lower-Third Announcement Ticker Input */}
          <form
            onSubmit={handleSubmitAnnouncement}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
          >
            <Input
              value={draftAnnouncement}
              onChange={(e) => setDraftAnnouncement(e.target.value)}
              maxLength={180}
              placeholder="Cartel en pantalla en vivo (ej: ¡Sorteando el 1º Premio — Viaje a Cataratas!)"
              className="h-9 text-xs rounded-xl flex-1 bg-background"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                type="submit"
                size="sm"
                variant="secondary"
                disabled={sendingAnnouncement}
                className="h-9 rounded-xl gap-1.5 text-xs"
              >
                {sendingAnnouncement ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Mostrar cartel
              </Button>
              {announcement && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-9 w-9 rounded-xl text-muted-foreground hover:text-destructive"
                  title="Quitar cartel en pantalla"
                  onClick={() => {
                    setDraftAnnouncement("");
                    onSendAnnouncement("");
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
          </form>

          {/* Live Spectator Cheers Panel */}
          {showCheers && (
            <div className="rounded-xl border border-border bg-background/80 p-3 space-y-2">
              <div className="text-xs font-semibold text-foreground">
                Mensajes en vivo de espectadores
              </div>
              {recentCheers.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Todavía no llegaron mensajes del público. Cuando los espectadores envíen saludos desde la sala pública aparecerán aquí al instante.
                </p>
              ) : (
                <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                  {recentCheers.map((msg) => (
                    <div key={msg.id} className="text-xs leading-snug">
                      <span className="font-semibold text-foreground">{msg.author}: </span>
                      <span className="text-muted-foreground">{msg.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

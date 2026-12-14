"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import jsQR from "jsqr";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Camera,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  Volume2,
  VolumeX,
  Search,
  Users,
  Armchair,
  MapPin,
} from "lucide-react";
import {
  matchScannedQrToManifestRow,
  type ManifestPassengerRow,
  type QrScanMatchResult,
} from "@/lib/ticket-checkin-utils";
import { cn } from "@/lib/utils";

interface QrCheckinScannerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  tripDestination: string;
  rows: ManifestPassengerRow[];
  onCheckInPassengers: (
    targets: ManifestPassengerRow[],
    status: "boarded" | "absent" | "pending",
    method: "qr" | "manual"
  ) => Promise<void>;
}

function playFeedbackTone(type: "success" | "error") {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = type === "success" ? "sine" : "triangle";
    osc.frequency.value = type === "success" ? 880 : 280;
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
  } catch {
    // Ignore audio context restrictions
  }
}

export function QrCheckinScanner({
  open,
  onOpenChange,
  tripId,
  tripDestination,
  rows,
  onCheckInPassengers,
}: QrCheckinScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<{ value: string; time: number }>({ value: "", time: 0 });

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [manualInput, setManualInput] = useState("");
  const [scanResult, setScanResult] = useState<QrScanMatchResult | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const handleDecodedValue = useCallback(
    async (raw: string, method: "qr" | "manual") => {
      const result = matchScannedQrToManifestRow(raw, rows, tripId);
      setScanResult(result);

      if (result.matched && result.primaryRow) {
        if (soundEnabled) playFeedbackTone("success");
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          try {
            navigator.vibrate(70);
          } catch {}
        }

        // Auto-check-in immediately if it's a single-passenger ticket and not yet boarded
        if (result.groupRows.length === 1 && result.primaryRow.checkinStatus !== "boarded") {
          setIsUpdating(true);
          try {
            await onCheckInPassengers([result.primaryRow], "boarded", method);
          } finally {
            setIsUpdating(false);
          }
        }
      } else {
        if (soundEnabled) playFeedbackTone("error");
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          try {
            navigator.vibrate([90, 60, 90]);
          } catch {}
        }
      }
    },
    [rows, tripId, soundEnabled, onCheckInPassengers]
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError(null);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("Este navegador no permite acceso directo a la cámara. Usá la búsqueda por DNI o código debajo.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
        setCameraActive(true);

        let lastTick = 0;
        const tick = (ts: number) => {
          if (!streamRef.current) return;
          if (ts - lastTick >= 110 && video.readyState === video.HAVE_ENOUGH_DATA) {
            lastTick = ts;
            const canvas = canvasRef.current;
            if (canvas) {
              const ctx = canvas.getContext("2d", { willReadFrequently: true });
              if (ctx && video.videoWidth > 0 && video.videoHeight > 0) {
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const code = jsQR(imgData.data, imgData.width, imgData.height, {
                  inversionAttempts: "dontInvert",
                });
                if (code?.data) {
                  const now = Date.now();
                  if (
                    code.data !== lastScanRef.current.value ||
                    now - lastScanRef.current.time > 2500
                  ) {
                    lastScanRef.current = { value: code.data, time: now };
                    handleDecodedValue(code.data, "qr");
                  }
                }
              }
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };

        rafRef.current = requestAnimationFrame(tick);
      }
    } catch {
      setCameraError(
        "No se pudo activar la cámara (verificá el permiso del navegador). Podés ingresar el DNI o código manualmente debajo."
      );
    }
  }, [facingMode, stopCamera, handleDecodedValue]);

  useEffect(() => {
    if (open) {
      setScanResult(null);
      setManualInput("");
      startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [open, startCamera, stopCamera]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    handleDecodedValue(manualInput.trim(), "manual");
    setManualInput("");
  };

  // Keep matched group rows synced with latest check-in statuses
  const liveGroupRows = scanResult?.groupRows
    ? scanResult.groupRows.map(
        (gr) => rows.find((r) => r.key === gr.key) || gr
      )
    : [];
  const livePrimary = scanResult?.primaryRow
    ? rows.find((r) => r.key === scanResult.primaryRow!.key) || scanResult.primaryRow
    : undefined;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[92vh] overflow-y-auto p-0 gap-0 rounded-2xl">
        <DialogHeader className="px-5 pt-5 pb-3 border-b border-border/60">
          <div className="flex items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <Camera className="w-4 h-4 text-primary" />
                Escáner QR de Embarque
              </DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                {tripDestination} · Apuntá la cámara al QR del pase de abordo
              </DialogDescription>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => setSoundEnabled((v) => !v)}
                aria-label="Sonido de escaneo"
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() =>
                  setFacingMode((prev) => (prev === "environment" ? "user" : "environment"))
                }
                aria-label="Cambiar cámara"
              >
                <RefreshCw className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="p-4 space-y-4">
          {/* Camera Viewfinder */}
          <div className="relative w-full aspect-[4/3] bg-slate-950 rounded-xl overflow-hidden border border-border">
            <video
              ref={videoRef}
              playsInline
              muted
              className={cn(
                "w-full h-full object-cover",
                !cameraActive && "hidden"
              )}
            />
            <canvas ref={canvasRef} className="hidden" />

            {cameraActive && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-52 h-52 rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)] relative">
                  <div className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-4 border-l-4 border-primary rounded-tl-xl" />
                  <div className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-4 border-r-4 border-primary rounded-tr-xl" />
                  <div className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-4 border-l-4 border-primary rounded-bl-xl" />
                  <div className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-4 border-r-4 border-primary rounded-br-xl" />
                </div>
              </div>
            )}

            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center text-slate-300 gap-2">
                <Camera className="w-9 h-9 text-slate-500" />
                <p className="text-xs leading-relaxed max-w-xs">
                  {cameraError || "Iniciando cámara del dispositivo..."}
                </p>
                {cameraError && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="mt-1 h-8 text-xs"
                    onClick={startCamera}
                  >
                    Reintentar cámara
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Scan Result Feedback Panel */}
          {scanResult && (
            <div
              className={cn(
                "rounded-xl border p-3.5 space-y-3",
                scanResult.matched
                  ? "bg-emerald-500/[0.07] border-emerald-500/35"
                  : "bg-red-500/[0.07] border-red-500/35"
              )}
            >
              {scanResult.matched && livePrimary ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-foreground truncate">
                          {livePrimary.fullName}
                        </p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          DNI {livePrimary.dni} ·{" "}
                          {livePrimary.checkinStatus === "boarded"
                            ? "Embarcado"
                            : "Listo para abordar"}
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => {
                        setScanResult(null);
                        lastScanRef.current = { value: "", time: 0 };
                      }}
                    >
                      Siguiente
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1 font-medium text-foreground">
                      <Armchair className="w-3.5 h-3.5 text-primary" />
                      Butaca {livePrimary.seatLabel}
                      {livePrimary.unitLabel !== "—" ? ` (${livePrimary.unitLabel})` : ""}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {livePrimary.boardingPointName}
                    </span>
                  </div>

                  {/* Operational Warnings (Balance / Minor) */}
                  {(livePrimary.balance > 0 && !livePrimary.isReleased) ||
                  liveGroupRows.some((r) => r.isMinor) ? (
                    <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        {livePrimary.balance > 0 && !livePrimary.isReleased && (
                          <p className="font-semibold">
                            Saldo pendiente: ${livePrimary.balance.toLocaleString("es-AR")} (
                            {livePrimary.paymentStatus})
                          </p>
                        )}
                        {liveGroupRows.some((r) => r.isMinor) && (
                          <p>Incluye menor de 18 años · Verificar autorización y DNI.</p>
                        )}
                      </div>
                    </div>
                  ) : null}

                  {/* Multi-passenger group check-in controls */}
                  {liveGroupRows.length > 1 ? (
                    <div className="space-y-2 pt-1 border-t border-border/60">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-primary" />
                          Reserva grupal ({liveGroupRows.length} pasajeros)
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          disabled={
                            isUpdating ||
                            liveGroupRows.every((r) => r.checkinStatus === "boarded")
                          }
                          className="h-8 text-xs"
                          onClick={async () => {
                            setIsUpdating(true);
                            try {
                              await onCheckInPassengers(liveGroupRows, "boarded", "qr");
                            } finally {
                              setIsUpdating(false);
                            }
                          }}
                        >
                          Subir grupo completo
                        </Button>
                      </div>
                      <div className="divide-y divide-border/60 rounded-lg border border-border/70 bg-background overflow-hidden">
                        {liveGroupRows.map((member) => {
                          const isBoarded = member.checkinStatus === "boarded";
                          return (
                            <div
                              key={member.key}
                              className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-medium truncate">{member.fullName}</p>
                                <p className="text-[11px] text-muted-foreground tabular-nums">
                                  DNI {member.dni} · But. {member.seatLabel}
                                </p>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant={isBoarded ? "default" : "outline"}
                                disabled={isUpdating}
                                className={cn(
                                  "h-8 px-3 text-xs shrink-0",
                                  isBoarded && "bg-emerald-600 hover:bg-emerald-700 text-white"
                                )}
                                onClick={async () => {
                                  setIsUpdating(true);
                                  try {
                                    await onCheckInPassengers(
                                      [member],
                                      isBoarded ? "pending" : "boarded",
                                      "qr"
                                    );
                                  } finally {
                                    setIsUpdating(false);
                                  }
                                }}
                              >
                                {isBoarded ? "Subió" : "Marcar"}
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        {livePrimary.checkinStatus === "boarded"
                          ? "Pasajero registrado a bordo."
                          : "Pendiente de confirmación."}
                      </span>
                      {livePrimary.checkinStatus === "boarded" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isUpdating}
                          className="h-8 text-xs"
                          onClick={async () => {
                            setIsUpdating(true);
                            try {
                              await onCheckInPassengers([livePrimary], "pending", "manual");
                            } finally {
                              setIsUpdating(false);
                            }
                          }}
                        >
                          Deshacer
                        </Button>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="flex items-start gap-2.5">
                  <XCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <div className="text-xs space-y-0.5">
                    <p className="font-bold text-red-700 dark:text-red-400">
                      {scanResult.reason === "wrong_trip"
                        ? "Ticket de otro viaje"
                        : "Pasajero no encontrado en este viaje"}
                    </p>
                    <p className="text-muted-foreground">
                      {scanResult.reason === "wrong_trip"
                        ? "Este pase de abordo pertenece a una salida distinta. Verificá que esté subiendo al micro correcto."
                        : "No coincide con ninguna reserva activa de este viaje. Probá buscar por DNI."}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Manual DNI / Code Fallback */}
          <form onSubmit={handleManualSubmit} className="flex items-center gap-2 pt-1">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Ingresar DNI o código manualmente..."
                className="pl-9 h-10 text-sm rounded-xl"
              />
            </div>
            <Button type="submit" className="h-10 px-4 rounded-xl shrink-0">
              Validar
            </Button>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Play, ShieldCheck, Volume2, VolumeX, RotateCcw } from "lucide-react";
import {
  buildBolilleroVisualBalls,
  buildDemoBolilleroPool,
  formatTicketNumber,
} from "@/lib/raffle-utils";
import {
  RaffleBolilleroCanvas,
  type BolilleroPhase,
} from "./raffle-bolillero-canvas";

interface RaffleTombolaPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function RaffleTombolaPreviewDialog({
  open,
  onOpenChange,
}: RaffleTombolaPreviewDialogProps) {
  const timersRef = useRef<number[]>([]);
  const demoPool = useMemo(() => buildDemoBolilleroPool(), []);

  const [phase, setPhase] = useState<BolilleroPhase>("idle");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [winningTicket, setWinningTicket] = useState<number | null>(null);
  const [displayTicket, setDisplayTicket] = useState("----");
  const [displayName, setDisplayName] = useState("Presioná girar para ver el sorteo");

  const visualBalls = useMemo(
    () => buildBolilleroVisualBalls(demoPool, 36, winningTicket),
    [demoPool, winningTicket]
  );

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => {
    if (!open) {
      clearTimers();
      setPhase("idle");
      setWinningTicket(null);
      setDisplayTicket("----");
      setDisplayName("Presioná girar para ver el sorteo");
    }
    return () => clearTimers();
  }, [open, clearTimers]);

  const handleRollingSample = useCallback((num: number, name: string) => {
    setDisplayTicket(formatTicketNumber(num));
    setDisplayName(name);
  }, []);

  const handleSpinDemo = () => {
    if (phase === "spinning" || phase === "extracting") return;
    clearTimers();

    const pick = demoPool[Math.floor(Math.random() * demoPool.length)];
    setWinningTicket(pick.ticketNumber);

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      setPhase("revealed");
      setDisplayTicket(formatTicketNumber(pick.ticketNumber));
      setDisplayName(pick.passengerName);
      return;
    }

    setPhase("spinning");
    const t1 = window.setTimeout(() => {
      setPhase("extracting");
      setDisplayTicket(formatTicketNumber(pick.ticketNumber));
      setDisplayName("Extrayendo bolilla...");
    }, 2400);

    const t2 = window.setTimeout(() => {
      setPhase("revealed");
      setDisplayTicket(formatTicketNumber(pick.ticketNumber));
      setDisplayName(pick.passengerName);
    }, 3550);

    timersRef.current.push(t1, t2);
  };

  const isBusy = phase === "spinning" || phase === "extracting";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl bg-slate-950 text-white border-slate-800 p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-white flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0" />
            Así funciona nuestra Tómbola Verificable
          </DialogTitle>
          <DialogDescription className="text-slate-400">
            Cada número asignado entra como una bolilla única al bolillero. Esta es una demostración interactiva con bolillas de ejemplo.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <RaffleBolilleroCanvas
            balls={visualBalls}
            phase={phase}
            winningTicketNumber={winningTicket}
            winningName={displayName}
            soundEnabled={soundEnabled}
            onRollingSample={handleRollingSample}
          />

          <div className="rounded-xl border border-white/10 bg-slate-900/90 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-400">
                {phase === "revealed"
                  ? "Bolilla ganadora de ejemplo"
                  : phase === "spinning"
                  ? "Mezclando bolillas..."
                  : phase === "extracting"
                  ? "Extrayendo bolilla..."
                  : "Demostración interactiva"}
              </p>
              <div className="flex items-baseline gap-2.5">
                <span
                  data-testid="demo-bolillero-readout"
                  className="font-mono tabular-nums text-2xl font-extrabold text-amber-400"
                >
                  {displayTicket}
                </span>
                <span className="text-sm font-semibold text-white truncate">
                  {displayName}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                size="icon"
                variant="outline"
                onClick={() => setSoundEnabled((v) => !v)}
                aria-label={soundEnabled ? "Silenciar demostración" : "Activar sonido"}
                className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
              >
                {soundEnabled ? (
                  <Volume2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <VolumeX className="h-4 w-4 text-slate-500" />
                )}
              </Button>

              <Button
                type="button"
                onClick={handleSpinDemo}
                disabled={isBusy}
                data-testid="btn-spin-demo-bolillero"
                className="bg-primary hover:bg-primary/90 text-primary-foreground whitespace-nowrap shrink-0"
              >
                {phase === "revealed" ? (
                  <RotateCcw className="h-4 w-4 mr-1.5" />
                ) : (
                  <Play className="h-4 w-4 mr-1.5" />
                )}
                {phase === "revealed" ? "Girar otra vez" : "Girar tómbola de prueba"}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

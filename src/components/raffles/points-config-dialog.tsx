"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Save } from "lucide-react";
import type { TravelPointsConfig } from "@/lib/types";
import { resolveTravelPointsConfig } from "@/lib/raffle-utils";
import { saveTravelPointsConfig } from "@/lib/raffle-services";
import { useToast } from "@/hooks/use-toast";

interface PointsConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: TravelPointsConfig;
  adminId: string;
  onSaved: (next: TravelPointsConfig) => void;
}

export function PointsConfigDialog({
  open,
  onOpenChange,
  config,
  adminId,
  onSaved,
}: PointsConfigDialogProps) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<TravelPointsConfig>(resolveTravelPointsConfig(config));

  useEffect(() => {
    if (open) {
      setForm(resolveTravelPointsConfig(config));
    }
  }, [open, config]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await saveTravelPointsConfig(form, adminId);
      onSaved(saved);
      toast({
        title: "Reglas de puntos guardadas",
        description: "Los saldos de puntos de todos los viajeros se actualizan con esta fórmula.",
      });
      onOpenChange(false);
    } catch (err) {
      console.error("Error saving points config:", err);
      toast({
        title: "Error al guardar",
        description: "No se pudo guardar la configuración de puntos.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Reglas de puntos por viajes</DialogTitle>
          <DialogDescription>
            Definí cuántos puntos gana automáticamente cada cliente por registrarse, confirmar viajes y abonar sus reservas.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="pts-trip">Puntos por viaje confirmado</Label>
              <Input
                id="pts-trip"
                type="number"
                min={0}
                value={form.pointsPerConfirmedTrip}
                onChange={(e) =>
                  setForm((p) => ({ ...p, pointsPerConfirmedTrip: Number(e.target.value) || 0 }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pts-paid">Bono extra si está 100% pagado</Label>
              <Input
                id="pts-paid"
                type="number"
                min={0}
                value={form.pointsPerPaidReservationBonus}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    pointsPerPaidReservationBonus: Number(e.target.value) || 0,
                  }))
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="pts-spend-unit">Puntos extra por monto gastado</Label>
              <Input
                id="pts-spend-unit"
                type="number"
                min={0}
                value={form.pointsPerSpentUnit}
                onChange={(e) =>
                  setForm((p) => ({ ...p, pointsPerSpentUnit: Number(e.target.value) || 0 }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pts-spend-step">Cada cuántos pesos ($ ARS)</Label>
              <Input
                id="pts-spend-step"
                type="number"
                min={100}
                step={1000}
                value={form.pointsPerSpentStep}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    pointsPerSpentStep: Math.max(1, Number(e.target.value) || 10000),
                  }))
                }
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pts-welcome">Puntos de bienvenida al registrarse</Label>
            <Input
              id="pts-welcome"
              type="number"
              min={0}
              value={form.welcomePoints}
              onChange={(e) =>
                setForm((p) => ({ ...p, welcomePoints: Number(e.target.value) || 0 }))
              }
            />
          </div>

          <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground leading-relaxed tabular-nums">
            Ejemplo: Un pasajero con 1 viaje confirmado y pagado de $200.000 acumula{" "}
            <strong className="text-foreground">
              {form.welcomePoints +
                form.pointsPerConfirmedTrip +
                form.pointsPerPaidReservationBonus +
                Math.floor(200000 / Math.max(1, form.pointsPerSpentStep)) *
                  form.pointsPerSpentUnit}{" "}
              puntos
            </strong>
            .
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
            Guardar fórmula
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

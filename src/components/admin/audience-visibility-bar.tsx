"use client";

import { useState } from "react";
import Link from "next/link";
import { Users, Briefcase, ExternalLink, Loader2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { useFeatureVisibility } from "@/hooks/use-feature-visibility";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

interface AudienceVisibilityBarProps {
  feature: "community" | "benefits";
}

export function AudienceVisibilityBar({ feature }: AudienceVisibilityBarProps) {
  const { visibility, loaded, updateVisibility } = useFeatureVisibility();
  const { toast } = useToast();
  const [savingKey, setSavingKey] = useState<"clients" | "employees" | null>(null);

  const clientKey = feature === "community" ? "communityClients" : "benefitsClients";
  const employeeKey = feature === "community" ? "communityEmployees" : "benefitsEmployees";
  const clientHref = feature === "community" ? "/community" : "/profile/benefits";
  const featureName = feature === "community" ? "Comunidad" : "Beneficios";

  const clientsEnabled = visibility[clientKey];
  const employeesEnabled = visibility[employeeKey];

  const handleToggle = async (target: "clients" | "employees", checked: boolean) => {
    setSavingKey(target);
    try {
      await updateVisibility({
        [target === "clients" ? clientKey : employeeKey]: checked,
      });
      toast({
        title: `${featureName} actualizada`,
        description:
          target === "clients"
            ? checked
              ? `Ahora los clientes pueden ver ${featureName}.`
              : `${featureName} quedó oculta para los clientes.`
            : checked
            ? `Ahora los empleados pueden gestionar ${featureName} en su panel.`
            : `Se desactivó el acceso a ${featureName} para empleados.`,
      });
    } catch {
      toast({
        title: "No se pudo guardar el cambio",
        description: "Intentá nuevamente en unos segundos.",
        variant: "destructive",
      });
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="rounded-xl border border-border/80 bg-card p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
        {/* Clients Toggle */}
        <label
          className={cn(
            "flex items-center justify-between sm:justify-start gap-3 px-3.5 py-2 rounded-lg border transition-colors cursor-pointer select-none",
            clientsEnabled
              ? "border-emerald-500/35 bg-emerald-500/[0.06]"
              : "border-border/70 bg-muted/30"
          )}
        >
          <div className="flex items-center gap-2.5">
            <Users
              className={cn(
                "w-4 h-4 shrink-0",
                clientsEnabled ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"
              )}
            />
            <div className="leading-tight">
              <p className="text-xs font-semibold text-foreground">Mostrar a Clientes</p>
              <p className="text-[11px] text-muted-foreground">
                {clientsEnabled ? "Visible en la web y perfil" : "Oculto para clientes"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {savingKey === "clients" && (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
            )}
            <Switch
              checked={clientsEnabled}
              disabled={!loaded || savingKey !== null}
              onCheckedChange={(checked) => handleToggle("clients", checked)}
              aria-label={`Mostrar ${featureName} a clientes`}
            />
          </div>
        </label>

        {/* Employees Toggle */}
        <label
          className={cn(
            "flex items-center justify-between sm:justify-start gap-3 px-3.5 py-2 rounded-lg border transition-colors cursor-pointer select-none",
            employeesEnabled
              ? "border-primary/35 bg-primary/[0.06]"
              : "border-border/70 bg-muted/30"
          )}
        >
          <div className="flex items-center gap-2.5">
            <Briefcase
              className={cn(
                "w-4 h-4 shrink-0",
                employeesEnabled ? "text-primary" : "text-muted-foreground"
              )}
            />
            <div className="leading-tight">
              <p className="text-xs font-semibold text-foreground">Uso para Empleados</p>
              <p className="text-[11px] text-muted-foreground">
                {employeesEnabled ? "Habilitado en panel de empleados" : "Deshabilitado para empleados"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {savingKey === "employees" && (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
            )}
            <Switch
              checked={employeesEnabled}
              disabled={!loaded || savingKey !== null}
              onCheckedChange={(checked) => handleToggle("employees", checked)}
              aria-label={`Habilitar ${featureName} para empleados`}
            />
          </div>
        </label>
      </div>

      <Button asChild variant="outline" size="sm" className="shrink-0 h-9">
        <Link href={clientHref} target="_blank">
          <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
          Ver vista cliente
        </Link>
      </Button>
    </div>
  );
}

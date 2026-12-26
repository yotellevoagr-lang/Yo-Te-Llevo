"use client";

import React, { useEffect, useState } from "react";
import {
  Armchair,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FlaskConical,
  Gift,
  KeyRound,
  Layers,
  LayoutList,
  Loader2,
  Lock,
  MessageCircle,
  QrCode,
  Receipt,
  Settings2,
  ShieldCheck,
  UserRoundSearch,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/components/auth/auth-provider";
import { getDocumentById, saveDocument } from "@/lib/firestore-services";
import { getInMemoryDevSession } from "@/lib/dev-panel-shortcut";
import {
  DEV_LAB_FLAGS,
  DEV_SYSTEM_MODULES,
  graduateFeatureFlag,
  isFlagGraduated,
  type DevFeaturesConfig,
  type DevLabFlagKey,
  type DevSystemModuleKey,
  type GraduatableFlagKey,
} from "@/lib/dev-feature-flags";
import type { GeneralSettings } from "@/lib/types";

const LAB_FLAG_ICONS: Record<DevLabFlagKey, React.ComponentType<{ className?: string }>> = {
  realtimeSeatSelection: Armchair,
  onlinePaymentGateway: CreditCard,
  coordinatorCheckinLink: QrCode,
  proTripManifest: FileSpreadsheet,
  compactAdminDensity: LayoutList,
  passenger360Drawer: UserRoundSearch,
  groupedAdminSections: Layers,
};

const SYSTEM_MODULE_ICONS: Record<
  DevSystemModuleKey,
  { Icon: React.ComponentType<{ className?: string }>; colorClass: string }
> = {
  showCommunity: { Icon: MessageCircle, colorClass: "text-blue-500" },
  showBenefits: { Icon: Gift, colorClass: "text-amber-500" },
  showBilling: { Icon: Receipt, colorClass: "text-emerald-500" },
};

interface GraduatingTarget {
  key: GraduatableFlagKey;
  title: string;
  shortLabel: string;
  confirmWord: string;
}

export function DevSecurityFlagsTab() {
  const { toast } = useToast();
  const { firebaseUser } = useAuth();

  // Existing + Lab Feature Flags
  const [loadingFlags, setLoadingFlags] = useState(true);
  const [savingFlags, setSavingFlags] = useState(false);
  const [features, setFeatures] = useState<DevFeaturesConfig>({
    showCommunity: false,
    showBenefits: false,
    showBilling: false,
    realtimeSeatSelection: false,
    onlinePaymentGateway: false,
    coordinatorCheckinLink: false,
    proTripManifest: false,
    compactAdminDensity: false,
    passenger360Drawer: false,
    groupedAdminSections: false,
    graduatedFlags: [],
  });

  // Permanent graduation confirmation modal (supports both lab flags and system modules)
  const [graduatingFlag, setGraduatingFlag] = useState<GraduatingTarget | null>(null);
  const [confirmWordInput, setConfirmWordInput] = useState("");
  const [graduatingSaving, setGraduatingSaving] = useState(false);

  // Password Rotation
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPass, setChangingPass] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const settings = await getDocumentById<GeneralSettings>("settings", "general");
        if (settings?.devFeatures) {
          setFeatures({
            showCommunity: settings.devFeatures.showCommunity ?? false,
            showBenefits: settings.devFeatures.showBenefits ?? false,
            showBilling: settings.devFeatures.showBilling ?? false,
            realtimeSeatSelection: settings.devFeatures.realtimeSeatSelection ?? false,
            onlinePaymentGateway: settings.devFeatures.onlinePaymentGateway ?? false,
            coordinatorCheckinLink: settings.devFeatures.coordinatorCheckinLink ?? false,
            proTripManifest: settings.devFeatures.proTripManifest ?? false,
            compactAdminDensity: settings.devFeatures.compactAdminDensity ?? false,
            passenger360Drawer: settings.devFeatures.passenger360Drawer ?? false,
            groupedAdminSections: settings.devFeatures.groupedAdminSections ?? false,
            graduatedFlags: Array.isArray(settings.devFeatures.graduatedFlags)
              ? settings.devFeatures.graduatedFlags
              : [],
          });
        }
      } catch {
      } finally {
        setLoadingFlags(false);
      }
    };
    load();
  }, []);

  const persistDevFeatures = async (nextFeatures: DevFeaturesConfig, toastMsg: string) => {
    const current = (await getDocumentById<GeneralSettings>("settings", "general")) || {};
    const updated = { ...current, devFeatures: nextFeatures };
    await saveDocument("settings", updated, "general");
    try {
      localStorage.setItem("ytl_general_settings", JSON.stringify(updated));
    } catch {}
    window.dispatchEvent(new Event("storage"));
    setFeatures(nextFeatures);
    toast({
      title: "Guardado",
      description: toastMsg,
    });
  };

  const handleSaveFlags = async () => {
    setSavingFlags(true);
    try {
      await persistDevFeatures(features, "Visibilidad de módulos y funciones actualizada.");
    } catch {
      toast({
        title: "Error",
        description: "No se pudo guardar la configuración.",
        variant: "destructive",
      });
    } finally {
      setSavingFlags(false);
    }
  };

  const handleConfirmGraduate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!graduatingFlag) return;
    const result = graduateFeatureFlag(features, graduatingFlag.key, confirmWordInput);
    if (!result.ok || !result.nextDevFeatures) {
      toast({
        title: "Confirmación incorrecta",
        description: result.error || "Palabra de confirmación inválida.",
        variant: "destructive",
      });
      return;
    }

    setGraduatingSaving(true);
    try {
      await persistDevFeatures(
        result.nextDevFeatures,
        `"${graduatingFlag.shortLabel}" quedó fijada permanentemente y su interruptor fue eliminado.`
      );
      setGraduatingFlag(null);
      setConfirmWordInput("");
    } catch {
      toast({
        title: "Error",
        description: "No se pudo fijar la función permanentemente.",
        variant: "destructive",
      });
    } finally {
      setGraduatingSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || newPassword.length < 8) {
      toast({
        title: "Datos incompletos",
        description: "Ingresá tu contraseña actual y una nueva de al menos 8 caracteres.",
        variant: "destructive",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast({
        title: "No coinciden",
        description: "La confirmación de la nueva contraseña no coincide.",
        variant: "destructive",
      });
      return;
    }

    setChangingPass(true);
    try {
      const idToken = firebaseUser ? await firebaseUser.getIdToken() : null;
      const devSession = getInMemoryDevSession();
      if (!idToken || !devSession?.token) {
        toast({
          title: "Sesión expirada",
          description: "Volvé a ingresar desde Configuración.",
          variant: "destructive",
        });
        return;
      }

      const res = await fetch("/api/dev-panel/auth", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
          "X-Dev-Session": devSession.token,
        },
        body: JSON.stringify({
          action: "change",
          currentPassword,
          newPassword,
          confirmPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({
          title: "No se pudo cambiar la contraseña",
          description: data.error || "Revisá la clave actual.",
          variant: "destructive",
        });
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast({
        title: "Contraseña actualizada",
        description: "Tu nueva clave de programador ya está activa y cifrada.",
      });
    } catch {
      toast({
        title: "Error de red",
        variant: "destructive",
      });
    } finally {
      setChangingPass(false);
    }
  };

  const activeLabSwitches = DEV_LAB_FLAGS.filter((f) => !isFlagGraduated(features, f.key));
  const graduatedLabFlags = DEV_LAB_FLAGS.filter((f) => isFlagGraduated(features, f.key));
  const activeSystemModules = DEV_SYSTEM_MODULES.filter((m) => !isFlagGraduated(features, m.key));
  const graduatedSystemModules = DEV_SYSTEM_MODULES.filter((m) => isFlagGraduated(features, m.key));

  return (
    <div className="space-y-5">
      {/* Lab Feature Flags (Toggleable & Permanently Graduatable) */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-primary" />
                Funciones nuevas activables (Modo Seguro)
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                Todas vienen desactivadas por defecto para no cambiar nada que ya se usa. Activá las que quieras probar, apagálas para volver atrás al instante, o fijálas permanentemente para quitar el interruptor.
              </CardDescription>
            </div>
            <Button
              onClick={handleSaveFlags}
              disabled={savingFlags || loadingFlags}
              size="sm"
              className="shrink-0"
            >
              {savingFlags && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Guardar cambios
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {loadingFlags ? (
            <div className="py-8 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            </div>
          ) : (
            <>
              {activeLabSwitches.length === 0 ? (
                <div className="rounded-lg border border-dashed p-5 text-center text-xs text-muted-foreground">
                  Todas las funciones de laboratorio ya fueron fijadas permanentemente.
                </div>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                  {activeLabSwitches.map((flag) => {
                    const Icon = LAB_FLAG_ICONS[flag.key];
                    const enabled = Boolean(features[flag.key]);
                    return (
                      <div
                        key={flag.key}
                        className="rounded-xl border bg-card p-4 flex flex-col justify-between gap-3 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="mt-0.5 rounded-lg bg-primary/10 p-2 text-primary shrink-0">
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <Label className="text-sm font-semibold leading-snug block">
                                {flag.title}
                              </Label>
                              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                                {flag.description}
                              </p>
                            </div>
                          </div>
                          <Switch
                            checked={enabled}
                            onCheckedChange={(v) =>
                              setFeatures((prev) => ({ ...prev, [flag.key]: v }))
                            }
                            aria-label={flag.title}
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60 text-[11px]">
                          <span className="text-muted-foreground truncate">
                            {flag.whereItApplies}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={
                                enabled
                                  ? "font-semibold text-emerald-600 dark:text-emerald-400"
                                  : "text-muted-foreground"
                              }
                            >
                              {enabled ? "Activa" : "Apagada"}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                              onClick={() => {
                                setConfirmWordInput("");
                                setGraduatingFlag(flag);
                              }}
                              title="Fijar esta función permanentemente y eliminar el switch"
                            >
                              <Lock className="w-3 h-3 mr-1" />
                              Fijar y quitar switch
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {graduatedLabFlags.length > 0 && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.05] p-3.5 space-y-2">
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Implementaciones fijadas permanentemente ({graduatedLabFlags.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {graduatedLabFlags.map((flag) => (
                      <Badge
                        key={flag.key}
                        variant="outline"
                        className="text-[11px] bg-background border-emerald-500/30 text-foreground"
                      >
                        <Lock className="w-3 h-3 mr-1 text-emerald-600" />
                        {flag.shortLabel}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Classic Module Visibility Flags */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-primary" />
              Control de módulos del sistema
            </CardTitle>
            <CardDescription className="text-xs">
              Activá o escondé secciones del panel de administración.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {loadingFlags ? (
              <div className="py-8 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-primary" />
              </div>
            ) : (
              <>
                {activeSystemModules.length === 0 ? (
                  <div className="rounded-lg border border-dashed p-5 text-center text-xs text-muted-foreground">
                    Los 3 módulos del sistema ya fueron fijados permanentemente.
                  </div>
                ) : (
                  activeSystemModules.map((mod) => {
                    const { Icon, colorClass } = SYSTEM_MODULE_ICONS[mod.key];
                    const visible = Boolean(features[mod.key]);
                    return (
                      <div key={mod.key} className="rounded-lg border p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <Icon className={`w-4 h-4 shrink-0 ${colorClass}`} />
                            <div className="min-w-0">
                              <Label className="text-sm font-semibold">{mod.title}</Label>
                              <p className="text-xs text-muted-foreground">
                                {mod.description}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <Badge variant={visible ? "default" : "secondary"} className="text-[10px]">
                              {visible ? (
                                <>
                                  <Eye className="w-3 h-3 mr-1" /> Visible
                                </>
                              ) : (
                                <>
                                  <EyeOff className="w-3 h-3 mr-1" /> Oculto
                                </>
                              )}
                            </Badge>
                            <Switch
                              checked={visible}
                              onCheckedChange={(v) =>
                                setFeatures((f) => ({ ...f, [mod.key]: v }))
                              }
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-end pt-2 border-t border-border/60">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                            onClick={() => {
                              setConfirmWordInput("");
                              setGraduatingFlag(mod);
                            }}
                            title="Fijar este módulo permanentemente y eliminar el switch"
                          >
                            <Lock className="w-3 h-3 mr-1" />
                            Fijar y quitar switch
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}

                {graduatedSystemModules.length > 0 && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.05] p-3 space-y-2">
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Módulos fijados permanentemente ({graduatedSystemModules.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {graduatedSystemModules.map((mod) => (
                        <Badge
                          key={mod.key}
                          variant="outline"
                          className="text-[11px] bg-background border-emerald-500/30 text-foreground"
                        >
                          <Lock className="w-3 h-3 mr-1 text-emerald-600" />
                          {mod.shortLabel}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {activeSystemModules.length > 0 && (
                  <Button onClick={handleSaveFlags} disabled={savingFlags} className="w-full" size="sm">
                    {savingFlags && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                    Guardar módulos
                  </Button>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* Change Programmer Password */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-primary" />
              Cambiar contraseña del panel secreto
            </CardTitle>
            <CardDescription className="text-xs">
              La clave se almacena cifrada con salt único (scrypt) en bóveda exclusiva de administrador.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleChangePassword} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="dev-cur-pass" className="text-xs">
                  Contraseña actual
                </Label>
                <Input
                  id="dev-cur-pass"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  autoComplete="current-password"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dev-new-pass" className="text-xs">
                  Nueva contraseña (mínimo 8 caracteres)
                </Label>
                <Input
                  id="dev-new-pass"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dev-confirm-pass" className="text-xs">
                  Confirmar nueva contraseña
                </Label>
                <Input
                  id="dev-confirm-pass"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </div>
              <Button type="submit" disabled={changingPass} size="sm" className="w-full">
                {changingPass ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4 mr-2" />
                )}
                Actualizar contraseña
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Permanent Graduation Confirmation Dialog */}
      <Dialog
        open={Boolean(graduatingFlag)}
        onOpenChange={(open) => {
          if (!open) {
            setGraduatingFlag(null);
            setConfirmWordInput("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Lock className="w-4 h-4 text-primary" />
              Fijar función permanentemente
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              Esta acción dejará{" "}
              <strong className="text-foreground">{graduatingFlag?.title}</strong>{" "}
              activada de forma definitiva y eliminará su interruptor del panel de programador.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmGraduate} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="graduate-confirm-word" className="text-xs">
                Escribí <strong className="font-mono text-foreground">{graduatingFlag?.confirmWord || "FIJAR"}</strong> para confirmar:
              </Label>
              <Input
                id="graduate-confirm-word"
                value={confirmWordInput}
                onChange={(e) => setConfirmWordInput(e.target.value)}
                placeholder={graduatingFlag?.confirmWord || "FIJAR"}
                autoComplete="off"
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setGraduatingFlag(null)}
                disabled={graduatingSaving}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={
                  graduatingSaving ||
                  confirmWordInput.trim().toUpperCase() !==
                    (graduatingFlag?.confirmWord || "FIJAR")
                }
              >
                {graduatingSaving && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                Fijar permanentemente
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

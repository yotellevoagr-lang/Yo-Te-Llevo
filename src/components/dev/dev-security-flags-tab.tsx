"use client";

import React, { useEffect, useState } from "react";
import {
  Eye,
  EyeOff,
  Gift,
  KeyRound,
  Loader2,
  MessageCircle,
  Receipt,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/components/auth/auth-provider";
import { getDocumentById, saveDocument } from "@/lib/firestore-services";
import { getInMemoryDevSession } from "@/lib/dev-panel-shortcut";
import type { GeneralSettings } from "@/lib/types";

export function DevSecurityFlagsTab() {
  const { toast } = useToast();
  const { firebaseUser } = useAuth();

  // Existing Feature Flags
  const [loadingFlags, setLoadingFlags] = useState(true);
  const [savingFlags, setSavingFlags] = useState(false);
  const [features, setFeatures] = useState({
    showCommunity: false,
    showBenefits: false,
    showBilling: false,
  });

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
          });
        }
      } catch {
      } finally {
        setLoadingFlags(false);
      }
    };
    load();
  }, []);

  const handleSaveFlags = async () => {
    setSavingFlags(true);
    try {
      const current =
        (await getDocumentById<GeneralSettings>("settings", "general")) || {};
      const updated = { ...current, devFeatures: features };
      await saveDocument("settings", updated, "general");
      try {
        localStorage.setItem("ytl_general_settings", JSON.stringify(updated));
      } catch {}
      window.dispatchEvent(new Event("storage"));
      toast({
        title: "Guardado",
        description: "Visibilidad de módulos actualizada.",
      });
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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Feature Flags */}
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
              <div className="flex items-center justify-between rounded-lg border p-3.5">
                <div className="flex items-center gap-3">
                  <MessageCircle className="w-4 h-4 text-blue-500 shrink-0" />
                  <div>
                    <Label className="text-sm font-semibold">Comunidad</Label>
                    <p className="text-xs text-muted-foreground">
                      Feed de publicaciones, reacciones y comentarios
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={features.showCommunity ? "default" : "secondary"} className="text-[10px]">
                    {features.showCommunity ? (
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
                    checked={features.showCommunity}
                    onCheckedChange={(v) => setFeatures((f) => ({ ...f, showCommunity: v }))}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border p-3.5">
                <div className="flex items-center gap-3">
                  <Gift className="w-4 h-4 text-amber-500 shrink-0" />
                  <div>
                    <Label className="text-sm font-semibold">Beneficios</Label>
                    <p className="text-xs text-muted-foreground">
                      Cupones y descuentos para clientes
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={features.showBenefits ? "default" : "secondary"} className="text-[10px]">
                    {features.showBenefits ? (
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
                    checked={features.showBenefits}
                    onCheckedChange={(v) => setFeatures((f) => ({ ...f, showBenefits: v }))}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border p-3.5">
                <div className="flex items-center gap-3">
                  <Receipt className="w-4 h-4 text-emerald-500 shrink-0" />
                  <div>
                    <Label className="text-sm font-semibold">Facturación ARCA</Label>
                    <p className="text-xs text-muted-foreground">
                      Módulo de facturación electrónica
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={features.showBilling ? "default" : "secondary"} className="text-[10px]">
                    {features.showBilling ? (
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
                    checked={features.showBilling}
                    onCheckedChange={(v) => setFeatures((f) => ({ ...f, showBilling: v }))}
                  />
                </div>
              </div>

              <Button onClick={handleSaveFlags} disabled={savingFlags} className="w-full" size="sm">
                {savingFlags && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Guardar módulos
              </Button>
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
  );
}

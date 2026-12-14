"use client";

import React, { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  ShieldCheck,
  ShieldAlert,
  Smartphone,
  Copy,
  Download,
  RefreshCw,
  Loader2,
  KeyRound,
  CheckCircle2,
  Trash2,
} from "lucide-react";
import type { AccountTwoFactorConfig } from "@/lib/types";
import { saveDocument } from "@/lib/firestore-services";
import { recordSecurityEvent } from "@/lib/security-audit";

interface TwoFactorManagerProps {
  collectionName: "admin" | "employees" | "passengers";
  userId: string;
  userRole: "admin" | "employee" | "client";
  accountLabel: string;
  actorName?: string;
  currentConfig?: AccountTwoFactorConfig;
  requiredByPolicy?: boolean;
  onUpdated: (nextConfig: AccountTwoFactorConfig) => void;
  compact?: boolean;
}

interface SetupPayload {
  secret: string;
  otpauthUrl: string;
  qrDataUrl: string;
  backupCodes: string[];
  backupCodeHashes: string[];
}

export function TwoFactorManager({
  collectionName,
  userId,
  userRole,
  accountLabel,
  actorName,
  currentConfig,
  requiredByPolicy = false,
  onUpdated,
  compact = false,
}: TwoFactorManagerProps) {
  const { toast } = useToast();
  const isEnabled = Boolean(currentConfig?.enabled && currentConfig?.secret);

  const [setupOpen, setSetupOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [backupModalCodes, setBackupModalCodes] = useState<string[] | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [setupData, setSetupData] = useState<SetupPayload | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [disableCode, setDisableCode] = useState("");

  const startSetup = async () => {
    setIsWorking(true);
    setVerifyCode("");
    try {
      const res = await fetch("/api/security/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "setup",
          accountLabel,
          issuer: "YO TE LLEVO",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.secret) {
        throw new Error(data.error || "No se pudo iniciar la configuración 2FA.");
      }
      setSetupData(data);
      setSetupOpen(true);
    } catch (err: any) {
      toast({
        title: "Error al iniciar 2FA",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setIsWorking(false);
    }
  };

  const confirmEnable = async () => {
    if (!setupData) return;
    setIsWorking(true);
    try {
      const res = await fetch("/api/security/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify",
          secret: setupData.secret,
          code: verifyCode.trim(),
        }),
      });
      const data = await res.json();
      if (!data.valid) {
        toast({
          title: "Código incorrecto",
          description: "Revisá el código de 6 dígitos en tu app autenticadora e intentá de nuevo.",
          variant: "destructive",
        });
        setIsWorking(false);
        return;
      }

      const nextConfig: AccountTwoFactorConfig = {
        enabled: true,
        secret: setupData.secret,
        backupCodeHashes: setupData.backupCodeHashes,
        enabledAt: new Date().toISOString(),
        lastVerifiedAt: new Date().toISOString(),
      };

      await saveDocument(collectionName, { twoFactor: nextConfig }, userId);
      await recordSecurityEvent({
        role: userRole,
        actorId: userId,
        actorName: actorName || accountLabel,
        actorEmail: accountLabel,
        action: "2fa_enabled",
        detail: "Autenticación en dos pasos (TOTP) activada correctamente.",
        severity: "info",
      });

      onUpdated(nextConfig);
      setSetupOpen(false);
      setBackupModalCodes(setupData.backupCodes);
      setSetupData(null);
      setVerifyCode("");
      toast({
        title: "2FA Activado",
        description: "Guardá tus códigos de recuperación en un lugar seguro.",
      });
    } catch (err: any) {
      toast({
        title: "No se pudo guardar 2FA",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setIsWorking(false);
    }
  };

  const confirmDisable = async () => {
    if (!currentConfig?.secret) return;
    setIsWorking(true);
    try {
      const res = await fetch("/api/security/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify",
          secret: currentConfig.secret,
          code: disableCode.trim(),
          backupCodeHashes: currentConfig.backupCodeHashes || [],
        }),
      });
      const data = await res.json();
      if (!data.valid) {
        toast({
          title: "Código inválido",
          description: "Ingresá un código de tu app autenticadora o uno de respaldo para desactivar 2FA.",
          variant: "destructive",
        });
        setIsWorking(false);
        return;
      }

      const nextConfig: AccountTwoFactorConfig = {
        enabled: false,
        secret: "",
        backupCodeHashes: [],
      };
      await saveDocument(collectionName, { twoFactor: nextConfig }, userId);
      await recordSecurityEvent({
        role: userRole,
        actorId: userId,
        actorName: actorName || accountLabel,
        actorEmail: accountLabel,
        action: "2fa_disabled",
        detail: "Autenticación en dos pasos (TOTP) desactivada por el usuario.",
        severity: "warning",
      });
      onUpdated(nextConfig);
      setDisableOpen(false);
      setDisableCode("");
      toast({
        title: "2FA Desactivado",
        description: "La verificación en dos pasos fue deshabilitada para esta cuenta.",
      });
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setIsWorking(false);
    }
  };

  const regenerateBackupCodes = async () => {
    if (!currentConfig?.secret) return;
    setIsWorking(true);
    try {
      const res = await fetch("/api/security/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "regenerate_backup_codes" }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.backupCodes)) {
        throw new Error("No se pudieron regenerar los códigos.");
      }
      const nextConfig: AccountTwoFactorConfig = {
        ...currentConfig,
        backupCodeHashes: data.backupCodeHashes,
      };
      await saveDocument(collectionName, { twoFactor: nextConfig }, userId);
      onUpdated(nextConfig);
      setBackupModalCodes(data.backupCodes);
      toast({
        title: "Códigos regenerados",
        description: "Los códigos anteriores quedaron invalidados.",
      });
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setIsWorking(false);
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: `${label} copiado al portapapeles` });
  };

  const downloadBackupCodes = (codes: string[]) => {
    const content = [
      "YO TE LLEVO - CÓDIGOS DE RECUPERACIÓN 2FA",
      `Cuenta: ${accountLabel}`,
      `Fecha: ${new Date().toLocaleString("es-AR")}`,
      "",
      "Guardá estos códigos en un lugar seguro. Cada código sirve una sola vez.",
      "----------------------------------------",
      ...codes.map((c, idx) => `${idx + 1}. ${c}`),
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `yotellevo-codigos-2fa-${userRole}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const body = (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`p-2 rounded-lg shrink-0 ${
              isEnabled ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600"
            }`}
          >
            {isEnabled ? <ShieldCheck className="w-5 h-5" /> : <Smartphone className="w-5 h-5" />}
          </div>
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-semibold text-sm">Autenticación en Dos Pasos (2FA)</p>
              <Badge
                variant={isEnabled ? "default" : "outline"}
                className={isEnabled ? "bg-emerald-600 hover:bg-emerald-700 text-xs" : "text-xs"}
              >
                {isEnabled ? "Activado" : requiredByPolicy ? "Requerido" : "Opcional · Desactivado"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Protegé tu cuenta con un código temporal de 6 dígitos usando Google Authenticator, Authy o Microsoft Authenticator.
            </p>
            {isEnabled && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                Códigos de respaldo disponibles: <strong>{currentConfig?.backupCodeHashes?.length ?? 0}</strong>
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isEnabled ? (
            <Button size="sm" onClick={startSetup} disabled={isWorking}>
              {isWorking ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="mr-2 h-4 w-4" />
              )}
              Activar 2FA
            </Button>
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={regenerateBackupCodes}
                disabled={isWorking}
              >
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Nuevos códigos
              </Button>
              {!requiredByPolicy && (
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => {
                    setDisableCode("");
                    setDisableOpen(true);
                  }}
                  disabled={isWorking}
                >
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Desactivar
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Setup Wizard Dialog */}
      <Dialog open={setupOpen} onOpenChange={setSetupOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-primary" /> Configurar Autenticación 2FA
            </DialogTitle>
            <DialogDescription>
              Escaneá este código QR con Google Authenticator, Authy o tu app autenticadora favorita.
            </DialogDescription>
          </DialogHeader>

          {setupData && (
            <div className="space-y-4 py-2">
              <div className="flex flex-col items-center gap-3 p-4 border rounded-xl bg-white">
                <img
                  src={setupData.qrDataUrl}
                  alt="Código QR para 2FA"
                  className="w-48 h-48 rounded"
                />
                <p className="text-[11px] text-slate-500 text-center">
                  Cuenta: <span className="font-medium text-slate-700">{accountLabel}</span>
                </p>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">¿No podés escanear? Ingresá esta clave manual:</Label>
                <div className="flex gap-2">
                  <Input
                    readOnly
                    value={setupData.secret}
                    className="font-mono text-xs tracking-wider"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => copyText(setupData.secret, "Clave secreta")}
                  >
                    <Copy className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="totp-verify-code" className="text-xs font-semibold">
                  Ingresá el código de 6 dígitos que muestra tu app para confirmar:
                </Label>
                <Input
                  id="totp-verify-code"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="000000"
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="text-center text-xl font-mono tracking-[0.4em] h-12"
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setSetupOpen(false)} disabled={isWorking}>
              Cancelar
            </Button>
            <Button
              onClick={confirmEnable}
              disabled={isWorking || verifyCode.length !== 6}
            >
              {isWorking && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Verificar y Activar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Disable Confirmation Dialog */}
      <Dialog open={disableOpen} onOpenChange={setDisableOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <ShieldAlert className="w-5 h-5" /> Desactivar 2FA
            </DialogTitle>
            <DialogDescription>
              Para tu seguridad, confirmá con un código actual de tu app autenticadora o un código de recuperación.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="totp-disable-code">Código de 6 dígitos o código de respaldo</Label>
            <Input
              id="totp-disable-code"
              placeholder="Ej: 123456 o ABCD-1234"
              value={disableCode}
              onChange={(e) => setDisableCode(e.target.value)}
              className="font-mono text-center tracking-widest"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDisableOpen(false)} disabled={isWorking}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDisable}
              disabled={isWorking || disableCode.trim().length < 6}
            >
              {isWorking && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirmar Desactivación
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* One-time Backup Codes Dialog */}
      <Dialog open={!!backupModalCodes} onOpenChange={(v) => { if (!v) setBackupModalCodes(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-600">
              <CheckCircle2 className="w-5 h-5" /> Códigos de Recuperación de Emergencia
            </DialogTitle>
            <DialogDescription>
              Guardá estos 8 códigos en un lugar seguro. Si perdés tu celular, podrás iniciar sesión usando cualquiera de ellos (son de un solo uso y no volverán a mostrarse).
            </DialogDescription>
          </DialogHeader>
          {backupModalCodes && (
            <div className="space-y-3 py-2">
              <div className="grid grid-cols-2 gap-2 p-3 rounded-lg bg-muted font-mono text-sm">
                {backupModalCodes.map((code) => (
                  <div
                    key={code}
                    className="px-2.5 py-1.5 rounded bg-background border text-center tracking-wider font-semibold"
                  >
                    {code}
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => copyText(backupModalCodes.join("\n"), "Códigos de recuperación")}
                >
                  <Copy className="mr-2 h-4 w-4" /> Copiar todos
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => downloadBackupCodes(backupModalCodes)}
                >
                  <Download className="mr-2 h-4 w-4" /> Descargar .TXT
                </Button>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => setBackupModalCodes(null)}>Ya los guardé</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );

  if (compact) {
    return <div className="p-4 border rounded-lg bg-muted/20">{body}</div>;
  }

  return (
    <Card className="shadow-sm border-primary/20">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-primary" /> Seguridad de Acceso (2FA)
        </CardTitle>
        <CardDescription>
          Agregá una capa extra de protección a tu cuenta con verificación en dos pasos.
        </CardDescription>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
}

"use client";

import React, { useEffect, useState } from "react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  Fingerprint,
  Mail,
  MessageSquare,
  Plus,
  Key,
} from "lucide-react";
import type { AccountTwoFactorConfig, TwoFactorMethod, TwoFactorPasskey } from "@/lib/types";
import { auth } from "@/lib/firebase";
import { saveAccountTwoFactorConfig } from "@/lib/firestore-services";
import { recordSecurityEvent } from "@/lib/security-audit";
import {
  getActiveTwoFactorMethods,
  hasActiveTwoFactor,
  isTotpActive,
} from "@/lib/two-factor-shared";
import {
  createBrowserPasskey,
  isWebAuthnBrowserSupported,
} from "@/lib/webauthn-browser";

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

interface MethodsReadiness {
  emailOtpReady: boolean;
  emailProvider: string | null;
  whatsappOtpReady: boolean;
}

const METHOD_LABELS: Record<Exclude<TwoFactorMethod, "backup">, string> = {
  passkey: "Passkey / Biometría",
  totp: "App Autenticadora (TOTP)",
  email: "Código por Correo",
  whatsapp: "Código por WhatsApp",
};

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

  const activeMethods = getActiveTwoFactorMethods(currentConfig);
  const isAnyEnabled = hasActiveTwoFactor(currentConfig);
  const totpOn = isTotpActive(currentConfig);
  const passkeys = currentConfig?.passkeys || [];
  const emailOtpOn = Boolean(currentConfig?.enabled && currentConfig?.emailOtpEnabled);
  const waOtpOn = Boolean(
    currentConfig?.enabled && currentConfig?.whatsappOtpEnabled && currentConfig?.whatsappPhone
  );

  const [readiness, setReadiness] = useState<MethodsReadiness>({
    emailOtpReady: false,
    emailProvider: null,
    whatsappOtpReady: false,
  });
  const [webAuthnSupported, setWebAuthnSupported] = useState(true);
  const [isWorking, setIsWorking] = useState(false);

  // TOTP setup & disable dialogs
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupData, setSetupData] = useState<SetupPayload | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [disableTotpOpen, setDisableTotpOpen] = useState(false);
  const [disableCode, setDisableCode] = useState("");

  // Passkey dialog
  const [passkeyOpen, setPasskeyOpen] = useState(false);
  const [passkeyLabel, setPasskeyLabel] = useState("");

  // Email OTP dialog
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [emailSentMasked, setEmailSentMasked] = useState<string | null>(null);
  const [emailCode, setEmailCode] = useState("");

  // WhatsApp OTP dialog
  const [waDialogOpen, setWaDialogOpen] = useState(false);
  const [waPhoneInput, setWaPhoneInput] = useState(currentConfig?.whatsappPhone || "");
  const [waNormalizedPhone, setWaNormalizedPhone] = useState<string | null>(null);
  const [waSentMasked, setWaSentMasked] = useState<string | null>(null);
  const [waCode, setWaCode] = useState("");

  // One-time recovery codes modal
  const [backupModalCodes, setBackupModalCodes] = useState<string[] | null>(null);
  const [disableAllOpen, setDisableAllOpen] = useState(false);

  useEffect(() => {
    setWebAuthnSupported(isWebAuthnBrowserSupported());
    fetch("/api/security/methods-status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setReadiness({
            emailOtpReady: Boolean(data.emailOtpReady),
            emailProvider: data.emailProvider || null,
            whatsappOtpReady: Boolean(data.whatsappOtpReady),
          });
        }
      })
      .catch(() => {});
  }, []);

  const getBearerHeader = async (): Promise<Record<string, string>> => {
    const currentUser = auth?.currentUser;
    if (!currentUser) {
      throw new Error("Tu sesión expiró. Volvé a iniciar sesión para modificar 2FA.");
    }
    const token = await currentUser.getIdToken();
    return { Authorization: `Bearer ${token}` };
  };

  /**
   * Ensures a user activating their first 2FA method also receives 8 offline recovery codes.
   */
  const ensureBackupCodesIfMissing = async (
    base: AccountTwoFactorConfig
  ): Promise<{ config: AccountTwoFactorConfig; freshPlainCodes?: string[] }> => {
    const alreadyHas =
      base.hasBackupCodes ||
      (typeof base.backupCodesRemaining === "number" && base.backupCodesRemaining > 0) ||
      (Array.isArray(base.backupCodeHashes) && base.backupCodeHashes.length > 0);
    if (alreadyHas) {
      return { config: base };
    }
    try {
      const headers = await getBearerHeader();
      const res = await fetch("/api/security/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ action: "regenerate_backup_codes", requireProof: false }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.backupCodes)) {
        return {
          config: {
            ...base,
            backupCodeHashes: [],
            hasBackupCodes: true,
            backupCodesRemaining: data.backupCodesRemaining ?? data.backupCodes.length,
          },
          freshPlainCodes: data.backupCodes,
        };
      }
    } catch {}
    return { config: base };
  };

  const persistTwoFactorConfig = async (
    draft: Partial<AccountTwoFactorConfig>,
    auditAction: "2fa_enabled" | "2fa_disabled",
    auditDetail: string
  ): Promise<AccountTwoFactorConfig> => {
    const savedConfig = await saveAccountTwoFactorConfig({
      collectionName,
      userId,
      twoFactor: draft,
      syncSiblingCollections: true,
    });

    await recordSecurityEvent({
      role: userRole,
      actorId: userId,
      actorName: actorName || accountLabel,
      actorEmail: accountLabel,
      action: auditAction,
      detail: auditDetail,
      severity: auditAction === "2fa_disabled" ? "warning" : "info",
    });

    onUpdated(savedConfig);
    return savedConfig;
  };

  const describeDisableOutcome = (saved: AccountTwoFactorConfig, methodLabel: string) => {
    const remaining = getActiveTwoFactorMethods(saved);
    if (remaining.length === 0) {
      return {
        title: `${methodLabel} desactivado`,
        description: "La verificación en dos pasos quedó desactivada por completo. Ya no se pedirá al iniciar sesión.",
      };
    }
    const remainingNames = remaining.map((m) => METHOD_LABELS[m]).join(", ");
    return {
      title: `${methodLabel} desactivado`,
      description: `Todavía seguís teniendo activo: ${remainingNames}. Al iniciar sesión se te pedirá ese método.`,
    };
  };

  const handleDisableAllTwoFactor = async () => {
    if (requiredByPolicy) {
      toast({
        title: "2FA requerido por política",
        description: "Tu cuenta requiere mantener al menos un método 2FA activo.",
        variant: "destructive",
      });
      return;
    }

    setIsWorking(true);
    try {
      const headers = await getBearerHeader();
      await fetch("/api/security/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ action: "clear_all" }),
      }).catch(() => {});

      await persistTwoFactorConfig(
        {
          enabled: false,
          totpEnabled: false,
          secret: "",
          passkeys: [],
          emailOtpEnabled: false,
          whatsappOtpEnabled: false,
          whatsappPhone: "",
          backupCodeHashes: [],
          hasBackupCodes: false,
          backupCodesRemaining: 0,
        },
        "2fa_disabled",
        "Todos los métodos de verificación en dos pasos (2FA) fueron desactivados por el usuario."
      );
      setDisableAllOpen(false);
      toast({
        title: "Seguridad 2FA desactivada por completo",
        description: "Todos los métodos fueron quitados. En tu próximo inicio de sesión ya no se pedirá 2FA.",
      });
    } catch (err: any) {
      toast({
        title: "No se pudo desactivar 2FA",
        description: err?.message || "Verificá tu conexión e intentá nuevamente.",
        variant: "destructive",
      });
    } finally {
      setIsWorking(false);
    }
  };

  // --- 1. TOTP (Authenticator App) ---
  const startTotpSetup = async () => {
    setIsWorking(true);
    setVerifyCode("");
    try {
      const headers = await getBearerHeader();
      const res = await fetch("/api/security/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          action: "setup",
          accountLabel,
          issuer: "YO TE LLEVO",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.secret) {
        throw new Error(data.error || "No se pudo iniciar la configuración TOTP.");
      }
      setSetupData(data);
      setSetupOpen(true);
    } catch (err: any) {
      toast({ title: "Error al iniciar TOTP", description: err.message, variant: "destructive" });
    } finally {
      setIsWorking(false);
    }
  };

  const confirmEnableTotp = async () => {
    if (!setupData) return;
    setIsWorking(true);
    try {
      const headers = await getBearerHeader();
      const res = await fetch("/api/security/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          action: "confirm_setup",
          code: verifyCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.valid) {
        toast({
          title: "Código incorrecto",
          description: data.error || "Revisá el código de 6 dígitos en tu app autenticadora e intentá de nuevo.",
          variant: "destructive",
        });
        setIsWorking(false);
        return;
      }

      const showNewBackups = Array.isArray(setupData.backupCodes) && setupData.backupCodes.length > 0;
      const remainingBackups =
        typeof data.backupCodesRemaining === "number"
          ? data.backupCodesRemaining
          : showNewBackups
          ? setupData.backupCodes.length
          : currentConfig?.backupCodesRemaining || 0;

      // Never persist plaintext TOTP secret or backup hashes in user profile doc; kept strictly in server vault
      await persistTwoFactorConfig(
        {
          ...(currentConfig || { enabled: true }),
          enabled: true,
          totpEnabled: true,
          secret: "",
          backupCodeHashes: [],
          hasBackupCodes: remainingBackups > 0,
          backupCodesRemaining: remainingBackups,
        },
        "2fa_enabled",
        "App autenticadora (TOTP) activada correctamente."
      );

      setSetupOpen(false);
      if (showNewBackups) setBackupModalCodes(setupData.backupCodes);
      setSetupData(null);
      setVerifyCode("");
      toast({
        title: "App Autenticadora activada",
        description: showNewBackups
          ? "Guardá tus 8 códigos de recuperación en un lugar seguro."
          : "Tu app autenticadora ya está vinculada.",
      });
    } catch (err: any) {
      toast({ title: "No se pudo guardar TOTP", description: err.message, variant: "destructive" });
    } finally {
      setIsWorking(false);
    }
  };

  const confirmDisableTotp = async () => {
    if (!totpOn) return;
    if (requiredByPolicy && activeMethods.length <= 1) {
      toast({
        title: "2FA requerido por política",
        description: "Activá otro método 2FA antes de desactivar este.",
        variant: "destructive",
      });
      return;
    }

    setIsWorking(true);
    try {
      const headers = await getBearerHeader();
      const res = await fetch("/api/security/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          action: "disable_totp",
          code: disableCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast({
          title: "Código inválido",
          description: data.error || "Ingresá un código de tu app autenticadora o uno de respaldo.",
          variant: "destructive",
        });
        setIsWorking(false);
        return;
      }

      const saved = await persistTwoFactorConfig(
        {
          ...currentConfig,
          totpEnabled: false,
          secret: "",
        },
        "2fa_disabled",
        "App autenticadora (TOTP) desactivada por el usuario."
      );
      setDisableTotpOpen(false);
      setDisableCode("");
      toast(describeDisableOutcome(saved, "App Autenticadora"));
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setIsWorking(false);
    }
  };

  // --- 2. Passkeys / Biometrics / USB Security Keys (WebAuthn FIDO2) ---
  const handleRegisterPasskey = async () => {
    setIsWorking(true);
    try {
      const headers = await getBearerHeader();
      const optRes = await fetch("/api/security/webauthn", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          action: "register_options",
          existingCredentialIds: passkeys.map((p) => p.id),
        }),
      });
      const optData = await optRes.json();
      if (!optRes.ok || !optData.ok) {
        throw new Error(optData.error || "No se pudo iniciar el registro de Passkey.");
      }

      const browserCred = await createBrowserPasskey(optData.options);

      const verifyRes = await fetch("/api/security/webauthn", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          action: "register_verify",
          ...browserCred,
          label: passkeyLabel.trim() || "Mi dispositivo / Llave de seguridad",
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.ok || !verifyData.passkey) {
        throw new Error(verifyData.error || "No se pudo validar la Passkey.");
      }

      const nextPasskeys: TwoFactorPasskey[] = [...passkeys, verifyData.passkey];
      const { config: withBackups, freshPlainCodes } = await ensureBackupCodesIfMissing({
        ...(currentConfig || { enabled: true }),
        enabled: true,
        passkeys: nextPasskeys,
      });

      await persistTwoFactorConfig(
        withBackups,
        "2fa_enabled",
        `Passkey / llave de seguridad "${verifyData.passkey.label}" registrada.`
      );

      setPasskeyOpen(false);
      setPasskeyLabel("");
      if (freshPlainCodes) setBackupModalCodes(freshPlainCodes);

      toast({
        title: "Passkey registrada",
        description: `Ya podés verificar tu identidad con "${verifyData.passkey.label}".`,
      });
    } catch (err: any) {
      const msg =
        err?.name === "NotAllowedError"
          ? "Operación cancelada en el dispositivo o tiempo agotado."
          : err?.message || "No se pudo registrar la llave de seguridad.";
      toast({ title: "Registro cancelado o fallido", description: msg, variant: "destructive" });
    } finally {
      setIsWorking(false);
    }
  };

  const handleRemovePasskey = async (credId: string, label: string) => {
    const remainingPasskeys = passkeys.filter((p) => p.id !== credId);
    const wouldLeaveZero =
      remainingPasskeys.length === 0 && !totpOn && !emailOtpOn && !waOtpOn;
    if (requiredByPolicy && wouldLeaveZero) {
      toast({
        title: "2FA requerido por política",
        description: "Mantené al menos un método 2FA activo antes de eliminar esta llave.",
        variant: "destructive",
      });
      return;
    }

    setIsWorking(true);
    try {
      const saved = await persistTwoFactorConfig(
        {
          ...(currentConfig || { enabled: false }),
          passkeys: remainingPasskeys,
        },
        "2fa_disabled",
        `Passkey "${label}" eliminada por el usuario.`
      );
      toast(describeDisableOutcome(saved, `Passkey "${label}"`));
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setIsWorking(false);
    }
  };

  // --- 3. Email OTP ---
  const handleSendEmailSetupOtp = async () => {
    setIsWorking(true);
    try {
      const headers = await getBearerHeader();
      const res = await fetch("/api/security/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ action: "send_email", purpose: "setup" }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "No se pudo enviar el código al correo.");
      }
      setEmailSentMasked(data.targetMasked || accountLabel);
      setEmailCode("");
      toast({
        title: "Código enviado por correo",
        description: `Revisá tu bandeja en ${data.targetMasked || accountLabel}.`,
      });
    } catch (err: any) {
      toast({ title: "No se pudo enviar el correo", description: err.message, variant: "destructive" });
    } finally {
      setIsWorking(false);
    }
  };

  const handleConfirmEmailOtp = async () => {
    setIsWorking(true);
    try {
      const headers = await getBearerHeader();
      const res = await fetch("/api/security/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ action: "verify", channel: "email", code: emailCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.valid) {
        throw new Error(data.error || "Código incorrecto.");
      }

      const { config: withBackups, freshPlainCodes } = await ensureBackupCodesIfMissing({
        ...(currentConfig || { enabled: true }),
        enabled: true,
        emailOtpEnabled: true,
      });

      await persistTwoFactorConfig(
        withBackups,
        "2fa_enabled",
        "Verificación 2FA por correo electrónico activada."
      );
      setEmailDialogOpen(false);
      setEmailSentMasked(null);
      setEmailCode("");
      if (freshPlainCodes) setBackupModalCodes(freshPlainCodes);
      toast({ title: "Código por Correo activado" });
    } catch (err: any) {
      toast({ title: "Código inválido", description: err.message, variant: "destructive" });
    } finally {
      setIsWorking(false);
    }
  };

  const handleDisableEmailOtp = async () => {
    if (requiredByPolicy && activeMethods.length <= 1) {
      toast({
        title: "2FA requerido por política",
        description: "Activá otro método antes de desactivar el código por correo.",
        variant: "destructive",
      });
      return;
    }
    setIsWorking(true);
    try {
      const saved = await persistTwoFactorConfig(
        { ...(currentConfig || { enabled: false }), emailOtpEnabled: false },
        "2fa_disabled",
        "Verificación 2FA por correo electrónico desactivada."
      );
      toast(describeDisableOutcome(saved, "Código por Correo"));
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setIsWorking(false);
    }
  };

  // --- 4. WhatsApp OTP ---
  const handleSendWaSetupOtp = async () => {
    if (!waPhoneInput.trim()) {
      toast({ title: "Ingresá tu número de WhatsApp", variant: "destructive" });
      return;
    }
    setIsWorking(true);
    try {
      const headers = await getBearerHeader();
      const res = await fetch("/api/security/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ action: "send_whatsapp", phone: waPhoneInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "No se pudo enviar el código por WhatsApp.");
      }
      setWaNormalizedPhone(data.phoneNormalized);
      setWaSentMasked(data.targetMasked);
      setWaCode("");
      toast({
        title: "Código enviado por WhatsApp",
        description: `Enviamos un código de 6 dígitos a ${data.targetMasked}.`,
      });
    } catch (err: any) {
      toast({ title: "No se pudo enviar por WhatsApp", description: err.message, variant: "destructive" });
    } finally {
      setIsWorking(false);
    }
  };

  const handleConfirmWaOtp = async () => {
    if (!waNormalizedPhone) return;
    setIsWorking(true);
    try {
      const headers = await getBearerHeader();
      const res = await fetch("/api/security/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ action: "verify", channel: "whatsapp", code: waCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.valid) {
        throw new Error(data.error || "Código incorrecto.");
      }

      const { config: withBackups, freshPlainCodes } = await ensureBackupCodesIfMissing({
        ...(currentConfig || { enabled: true }),
        enabled: true,
        whatsappOtpEnabled: true,
        whatsappPhone: waNormalizedPhone,
      });

      await persistTwoFactorConfig(
        withBackups,
        "2fa_enabled",
        "Verificación 2FA por WhatsApp oficial activada."
      );
      setWaDialogOpen(false);
      setWaSentMasked(null);
      setWaCode("");
      if (freshPlainCodes) setBackupModalCodes(freshPlainCodes);
      toast({ title: "Código por WhatsApp activado" });
    } catch (err: any) {
      toast({ title: "Código inválido", description: err.message, variant: "destructive" });
    } finally {
      setIsWorking(false);
    }
  };

  const handleDisableWaOtp = async () => {
    if (requiredByPolicy && activeMethods.length <= 1) {
      toast({
        title: "2FA requerido por política",
        description: "Activá otro método antes de desactivar WhatsApp 2FA.",
        variant: "destructive",
      });
      return;
    }
    setIsWorking(true);
    try {
      const saved = await persistTwoFactorConfig(
        {
          ...(currentConfig || { enabled: false }),
          whatsappOtpEnabled: false,
          whatsappPhone: "",
        },
        "2fa_disabled",
        "Verificación 2FA por WhatsApp desactivada."
      );
      toast(describeDisableOutcome(saved, "Código por WhatsApp"));
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setIsWorking(false);
    }
  };

  // --- 5. Recovery Codes & Preferred Method ---
  const regenerateBackupCodes = async () => {
    if (!isAnyEnabled) return;
    let verificationCode = "";
    if (totpOn && typeof window !== "undefined") {
      const prompted = window.prompt(
        "Por seguridad, ingresá un código actual de 6 dígitos de tu app autenticadora para regenerar los códigos de recuperación:"
      );
      if (!prompted) return;
      verificationCode = prompted.trim();
    }
    setIsWorking(true);
    try {
      const headers = await getBearerHeader();
      const res = await fetch("/api/security/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          action: "regenerate_backup_codes",
          code: verificationCode,
          requireProof: totpOn,
        }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.backupCodes)) {
        throw new Error(data.error || "No se pudieron regenerar los códigos.");
      }
      const savedConfig = await saveAccountTwoFactorConfig({
        collectionName,
        userId,
        twoFactor: {
          ...(currentConfig || { enabled: true }),
          backupCodeHashes: [],
          hasBackupCodes: true,
          backupCodesRemaining: data.backupCodesRemaining ?? data.backupCodes.length,
        },
        syncSiblingCollections: true,
      });
      onUpdated(savedConfig);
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

  const handlePreferredChange = async (method: Exclude<TwoFactorMethod, "backup">) => {
    if (!currentConfig) return;
    setIsWorking(true);
    try {
      const savedConfig = await saveAccountTwoFactorConfig({
        collectionName,
        userId,
        twoFactor: {
          ...currentConfig,
          preferredMethod: method,
        },
        syncSiblingCollections: true,
      });
      onUpdated(savedConfig);
      toast({
        title: "Método predeterminado actualizado",
        description: `Se mostrará primero "${METHOD_LABELS[method]}" al iniciar sesión.`,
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
    <div className="space-y-4">
      {/* Header Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b">
        <div className="flex items-start gap-3">
          <div
            className={`p-2 rounded-lg shrink-0 ${
              isAnyEnabled ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600"
            }`}
          >
            {isAnyEnabled ? <ShieldCheck className="w-5 h-5" /> : <KeyRound className="w-5 h-5" />}
          </div>
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-semibold text-sm">Autenticación en Dos Pasos (2FA)</p>
              <Badge
                variant={isAnyEnabled ? "default" : "outline"}
                className={isAnyEnabled ? "bg-emerald-600 hover:bg-emerald-700 text-xs" : "text-xs"}
              >
                {isAnyEnabled
                  ? `Activo · ${activeMethods.length} ${activeMethods.length === 1 ? "método" : "métodos"}`
                  : requiredByPolicy
                  ? "Requerido"
                  : "Opcional · Desactivado"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Todos estos métodos son 100% gratuitos. Podés combinar varios para tener siempre un respaldo.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeMethods.length > 1 && (
            <div className="flex items-center gap-2">
              <Label className="text-xs text-muted-foreground whitespace-nowrap">Predeterminado:</Label>
              <Select
                value={currentConfig?.preferredMethod || activeMethods[0]}
                onValueChange={(v) =>
                  handlePreferredChange(v as Exclude<TwoFactorMethod, "backup">)
                }
                disabled={isWorking}
              >
                <SelectTrigger className="h-8 text-xs w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {activeMethods.map((m) => (
                    <SelectItem key={m} value={m} className="text-xs">
                      {METHOD_LABELS[m]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {isAnyEnabled && !requiredByPolicy && activeMethods.length > 1 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-xs text-destructive hover:text-destructive"
              disabled={isWorking}
              onClick={() => setDisableAllOpen(true)}
            >
              Desactivar todo 2FA
            </Button>
          )}
        </div>
      </div>

      {/* Methods List */}
      <div className="space-y-2.5">
        {/* Method 1: Passkeys / Biometrics / Security Keys */}
        <div className="rounded-lg border bg-background/70 p-3.5 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-3">
              <Fingerprint className="w-5 h-5 text-primary shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-semibold">Passkeys · Biometría o Llave USB</p>
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    {passkeys.length > 0 ? `${passkeys.length} registrada(s)` : "Gratis · Máxima seguridad"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Verificá con huella digital, Face ID, Windows Hello o una llave física USB (FIDO2/WebAuthn). Sin códigos manuales.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant={passkeys.length > 0 ? "outline" : "default"}
              disabled={isWorking || !webAuthnSupported}
              onClick={() => {
                setPasskeyLabel("");
                setPasskeyOpen(true);
              }}
              className="self-start sm:self-auto shrink-0"
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" />
              {passkeys.length > 0 ? "Agregar otra" : "Registrar Passkey"}
            </Button>
          </div>

          {!webAuthnSupported && (
            <p className="text-[11px] text-amber-700 dark:text-amber-400">
              Este navegador no soporta WebAuthn/Passkeys. Usá Chrome, Edge, Safari o Firefox actualizado.
            </p>
          )}

          {passkeys.length > 0 && (
            <div className="divide-y rounded-md border bg-muted/20">
              {passkeys.map((pk) => (
                <div
                  key={pk.id}
                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate">{pk.label}</p>
                    <p className="text-[11px] text-muted-foreground tabular-nums">
                      Registrada el{" "}
                      {new Date(pk.createdAt).toLocaleDateString("es-AR", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
                    disabled={isWorking}
                    onClick={() => handleRemovePasskey(pk.id, pk.label)}
                    title="Eliminar Passkey"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Method 2: Authenticator App (TOTP) */}
        <div className="rounded-lg border bg-background/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-3">
            <Smartphone className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-semibold">App Autenticadora (TOTP)</p>
                <span
                  className={`text-[11px] font-medium ${
                    totpOn
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-muted-foreground"
                  }`}
                >
                  {totpOn ? "Activa" : "Gratis · Funciona sin internet"}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Códigos temporales de 6 dígitos cada 30 segundos en Google Authenticator, Authy o Microsoft Authenticator.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
            {!totpOn ? (
              <Button size="sm" variant="outline" onClick={startTotpSetup} disabled={isWorking}>
                {isWorking ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : null}
                Configurar QR
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="text-destructive hover:text-destructive"
                disabled={isWorking || (requiredByPolicy && activeMethods.length <= 1)}
                onClick={() => {
                  setDisableCode("");
                  setDisableTotpOpen(true);
                }}
              >
                Desactivar
              </Button>
            )}
          </div>
        </div>

        {/* Method 3: Email OTP */}
        <div className="rounded-lg border bg-background/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-3">
            <Mail className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-semibold">Código por Correo Electrónico</p>
                <span
                  className={`text-[11px] font-medium ${
                    emailOtpOn
                      ? "text-emerald-700 dark:text-emerald-400"
                      : readiness.emailOtpReady
                      ? "text-muted-foreground"
                      : "text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {emailOtpOn
                    ? "Activo"
                    : readiness.emailOtpReady
                    ? "Gratis · Listo para activar"
                    : "Requiere clave gratuita de correo en servidor"}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Recibí un código de un solo uso en <span className="font-medium text-foreground">{accountLabel}</span> cada vez que iniciás sesión.
                {!readiness.emailOtpReady && userRole === "admin" && (
                  <> Agregá <code className="text-[11px] bg-muted px-1 rounded">RESEND_API_KEY</code> o <code className="text-[11px] bg-muted px-1 rounded">BREVO_API_KEY</code> (plan gratuito) en Settings → Secrets.</>
                )}
              </p>
            </div>
          </div>
          <div className="self-start sm:self-auto shrink-0">
            {!emailOtpOn ? (
              <Button
                size="sm"
                variant="outline"
                disabled={isWorking || !readiness.emailOtpReady}
                onClick={() => {
                  setEmailSentMasked(null);
                  setEmailCode("");
                  setEmailDialogOpen(true);
                }}
              >
                Activar Email
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="text-destructive hover:text-destructive"
                disabled={isWorking || (requiredByPolicy && activeMethods.length <= 1)}
                onClick={handleDisableEmailOtp}
              >
                Desactivar
              </Button>
            )}
          </div>
        </div>

        {/* Method 4: WhatsApp Official API OTP */}
        <div className="rounded-lg border bg-background/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-3">
            <MessageSquare className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-semibold">Código por WhatsApp Oficial</p>
                <span
                  className={`text-[11px] font-medium ${
                    waOtpOn
                      ? "text-emerald-700 dark:text-emerald-400"
                      : readiness.whatsappOtpReady
                      ? "text-muted-foreground"
                      : "text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {waOtpOn
                    ? "Activo"
                    : readiness.whatsappOtpReady
                    ? "Conectado vía WhatsApp API"
                    : "Requiere credenciales de WhatsApp API"}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Enviamos un código temporal de 6 dígitos directo a tu WhatsApp usando la API oficial de la agencia.
              </p>
            </div>
          </div>
          <div className="self-start sm:self-auto shrink-0">
            {!waOtpOn ? (
              <Button
                size="sm"
                variant="outline"
                disabled={isWorking || !readiness.whatsappOtpReady}
                onClick={() => {
                  setWaSentMasked(null);
                  setWaCode("");
                  setWaDialogOpen(true);
                }}
              >
                Activar WhatsApp
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="text-destructive hover:text-destructive"
                disabled={isWorking || (requiredByPolicy && activeMethods.length <= 1)}
                onClick={handleDisableWaOtp}
              >
                Desactivar
              </Button>
            )}
          </div>
        </div>

        {/* Method 5: Emergency Recovery Codes */}
        {isAnyEnabled && (
          <div className="rounded-lg border border-dashed bg-muted/20 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-3">
              <Key className="w-5 h-5 text-muted-foreground shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-sm font-semibold">Códigos de Recuperación de Emergencia</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  Disponibles: <strong className="text-foreground">{currentConfig?.backupCodeHashes?.length ?? 0}</strong> códigos de un solo uso por si perdés tu celular o llave.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={regenerateBackupCodes}
              disabled={isWorking}
              className="self-start sm:self-auto shrink-0"
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Generar nuevos códigos
            </Button>
          </div>
        )}
      </div>

      {/* Passkey Registration Dialog */}
      <Dialog open={passkeyOpen} onOpenChange={setPasskeyOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Fingerprint className="w-5 h-5 text-primary" /> Registrar Passkey / Llave
            </DialogTitle>
            <DialogDescription>
              Asignale un nombre para identificar este dispositivo (celular, notebook o llave USB) y luego confirmá con tu huella, Face ID o PIN del equipo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="passkey-label">Nombre del dispositivo</Label>
            <Input
              id="passkey-label"
              placeholder="Ej: Mi iPhone, Notebook oficina, YubiKey"
              value={passkeyLabel}
              onChange={(e) => setPasskeyLabel(e.target.value)}
              maxLength={60}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPasskeyOpen(false)} disabled={isWorking}>
              Cancelar
            </Button>
            <Button onClick={handleRegisterPasskey} disabled={isWorking}>
              {isWorking ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Fingerprint className="mr-2 h-4 w-4" />
              )}
              Registrar ahora
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Email OTP Setup Dialog */}
      <Dialog open={emailDialogOpen} onOpenChange={setEmailDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Mail className="w-5 h-5 text-primary" /> Activar Código por Correo
            </DialogTitle>
            <DialogDescription>
              Enviaremos un código de prueba de 6 dígitos a <strong>{accountLabel}</strong> para confirmar que lo recibís correctamente.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {!emailSentMasked ? (
              <Button className="w-full" onClick={handleSendEmailSetupOtp} disabled={isWorking}>
                {isWorking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
                Enviar código a mi correo
              </Button>
            ) : (
              <>
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  Enviamos un código a <strong>{emailSentMasked}</strong>.
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="email-otp-setup-code">Código de 6 dígitos</Label>
                  <Input
                    id="email-otp-setup-code"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="000000"
                    value={emailCode}
                    onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    className="text-center text-xl font-mono tracking-[0.4em] h-12"
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full text-xs"
                  onClick={handleSendEmailSetupOtp}
                  disabled={isWorking}
                >
                  Reenviar código
                </Button>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEmailDialogOpen(false)} disabled={isWorking}>
              Cancelar
            </Button>
            {emailSentMasked && (
              <Button
                onClick={handleConfirmEmailOtp}
                disabled={isWorking || emailCode.length !== 6}
              >
                {isWorking && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Verificar y Activar
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* WhatsApp OTP Setup Dialog */}
      <Dialog open={waDialogOpen} onOpenChange={setWaDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-emerald-600" /> Activar Código por WhatsApp
            </DialogTitle>
            <DialogDescription>
              Ingresá tu número de WhatsApp para recibir un código de confirmación de 6 dígitos.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="wa-otp-phone">Número de WhatsApp</Label>
              <div className="flex gap-2">
                <Input
                  id="wa-otp-phone"
                  type="tel"
                  placeholder="Ej: 11 5555-1234"
                  value={waPhoneInput}
                  onChange={(e) => setWaPhoneInput(e.target.value)}
                  disabled={isWorking}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSendWaSetupOtp}
                  disabled={isWorking || !waPhoneInput.trim()}
                >
                  Enviar
                </Button>
              </div>
            </div>
            {waSentMasked && (
              <div className="space-y-1.5">
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  Código enviado a <strong className="font-mono">{waSentMasked}</strong>.
                </p>
                <Label htmlFor="wa-otp-code">Código de 6 dígitos</Label>
                <Input
                  id="wa-otp-code"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="000000"
                  value={waCode}
                  onChange={(e) => setWaCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="text-center text-xl font-mono tracking-[0.4em] h-12"
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWaDialogOpen(false)} disabled={isWorking}>
              Cancelar
            </Button>
            {waSentMasked && (
              <Button onClick={handleConfirmWaOtp} disabled={isWorking || waCode.length !== 6}>
                {isWorking && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Verificar y Activar
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* TOTP Setup Wizard Dialog */}
      <Dialog open={setupOpen} onOpenChange={setSetupOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-primary" /> Configurar App Autenticadora (TOTP)
            </DialogTitle>
            <DialogDescription>
              Escaneá este código QR con Google Authenticator, Authy o Microsoft Authenticator.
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
            <Button onClick={confirmEnableTotp} disabled={isWorking || verifyCode.length !== 6}>
              {isWorking && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Verificar y Activar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* TOTP Disable Confirmation Dialog */}
      <Dialog open={disableTotpOpen} onOpenChange={setDisableTotpOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <ShieldAlert className="w-5 h-5" /> Desactivar App Autenticadora
            </DialogTitle>
            <DialogDescription>
              Confirmá con un código actual de tu app autenticadora o un código de recuperación.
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
            <Button variant="outline" onClick={() => setDisableTotpOpen(false)} disabled={isWorking}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDisableTotp}
              disabled={isWorking || disableCode.trim().length < 6}
            >
              {isWorking && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirmar Desactivación
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* One-time Backup Codes Dialog */}
      <Dialog
        open={!!backupModalCodes}
        onOpenChange={(v) => {
          if (!v) setBackupModalCodes(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-600">
              <CheckCircle2 className="w-5 h-5" /> Códigos de Recuperación de Emergencia
            </DialogTitle>
            <DialogDescription>
              Guardá estos 8 códigos en un lugar seguro. Si perdés tu celular o llave, podrás iniciar sesión usando cualquiera de ellos (son de un solo uso y no volverán a mostrarse).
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

      {/* Disable All 2FA Confirmation Dialog */}
      <Dialog open={disableAllOpen} onOpenChange={setDisableAllOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <ShieldAlert className="w-5 h-5" /> Desactivar toda la seguridad 2FA
            </DialogTitle>
            <DialogDescription>
              Se desactivarán todos los métodos activos ({activeMethods.map((m) => METHOD_LABELS[m]).join(", ")}) y tus códigos de recuperación. Al volver a iniciar sesión solo se pedirá tu contraseña.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDisableAllOpen(false)} disabled={isWorking}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDisableAllTwoFactor} disabled={isWorking}>
              {isWorking && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Desactivar todo
            </Button>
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
          <KeyRound className="w-5 h-5 text-primary" /> Seguridad de Acceso (2FA Multimétodo)
        </CardTitle>
        <CardDescription>
          Protegé tu cuenta sin costo con Passkeys (huella/Face ID/llave USB), App Autenticadora, Correo, WhatsApp y códigos de recuperación.
        </CardDescription>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
}

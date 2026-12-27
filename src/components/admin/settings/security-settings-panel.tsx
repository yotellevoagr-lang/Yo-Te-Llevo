"use client";

import React, { useState, useMemo, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  KeyRound,
  UserCog,
  Users,
  Briefcase,
  Lock,
  Clock,
  LogOut,
  PlusCircle,
  Loader2,
  FileSearch,
  RefreshCw,
  Download,
  CheckCircle2,
  AlertTriangle,
  EyeOff,
} from "lucide-react";
import type {
  Employee,
  GeneralSettings,
  AccountTwoFactorConfig,
  SecurityAuditLog,
  AdminSecurityPolicy,
  EmployeeSecurityPolicy,
  ClientSecurityPolicy,
} from "@/lib/types";
import {
  normalizeSecurityPolicies,
  computeSecurityPosture,
  DAY_OF_WEEK_LABELS,
} from "@/lib/security-utils";
import { fetchRecentSecurityLogs, recordSecurityEvent } from "@/lib/security-audit";
import { TwoFactorManager } from "@/components/security/two-factor-manager";
import { hasActiveTwoFactor } from "@/lib/two-factor-shared";
import {
  downloadPrettyCsv,
  downloadPrettyExcel,
  formatIsoDateForDisplay,
  type ExportSheetConfig,
} from "@/lib/pretty-export";
import { ExportMenuButton } from "@/components/admin/export-menu-button";

interface SecuritySettingsPanelProps {
  adminUser: Employee | null;
  onAdminUserUpdated: (updater: (prev: Employee | null) => Employee | null) => void;
  generalSettings: GeneralSettings;
  setGeneralSettings: React.Dispatch<React.SetStateAction<GeneralSettings>>;
  onOpenCredentialsDialog: () => void;
  onSavePolicies: (overridePolicies?: GeneralSettings["securityPolicies"]) => Promise<void>;
  isSaving: string | null;
  activeNotifHighlight?: string | null;
}

export function SecuritySettingsPanel({
  adminUser,
  onAdminUserUpdated,
  generalSettings,
  setGeneralSettings,
  onOpenCredentialsDialog,
  onSavePolicies,
  isSaving,
  activeNotifHighlight,
}: SecuritySettingsPanelProps) {
  const { toast } = useToast();
  const policies = useMemo(
    () => normalizeSecurityPolicies(generalSettings.securityPolicies),
    [generalSettings.securityPolicies]
  );

  const adminHas2fa = hasActiveTwoFactor(adminUser?.twoFactor);
  const posture = useMemo(
    () => computeSecurityPosture(policies, adminHas2fa),
    [policies, adminHas2fa]
  );

  const [newAllowedEmail, setNewAllowedEmail] = useState("");
  const [pinDraft, setPinDraft] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [isSavingPin, setIsSavingPin] = useState(false);

  const [auditLogs, setAuditLogs] = useState<SecurityAuditLog[]>([]);
  const [auditLoaded, setAuditLoaded] = useState(false);
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);
  const [auditRoleFilter, setAuditRoleFilter] = useState<"all" | "admin" | "employee" | "client">("all");
  const [activeRoleTab, setActiveRoleTab] = useState("admin");

  const updateAdminPolicy = (patch: Partial<AdminSecurityPolicy>) => {
    setGeneralSettings((prev) => {
      const norm = normalizeSecurityPolicies(prev.securityPolicies);
      const nextAdmin = { ...norm.admin, ...patch };
      return {
        ...prev,
        securityPolicies: {
          ...prev.securityPolicies,
          // Keep legacy top-level fields synced
          sessionTimeoutMinutes: nextAdmin.sessionTimeoutMinutes,
          requireStrongPasswords: nextAdmin.requireStrongPasswords,
          auditLogEnabled: nextAdmin.auditLogEnabled,
          allowedAdminEmails: nextAdmin.allowedAdminEmails,
          admin: nextAdmin,
          employees: norm.employees,
          clients: norm.clients,
        },
      };
    });
  };

  const updateEmployeePolicy = (patch: Partial<EmployeeSecurityPolicy>) => {
    setGeneralSettings((prev) => {
      const norm = normalizeSecurityPolicies(prev.securityPolicies);
      const nextEmp = { ...norm.employees, ...patch };
      return {
        ...prev,
        securityPolicies: {
          ...prev.securityPolicies,
          allowEmployeeExports: nextEmp.allowEmployeeExports,
          admin: norm.admin,
          employees: nextEmp,
          clients: norm.clients,
        },
      };
    });
  };

  const updateClientPolicy = (patch: Partial<ClientSecurityPolicy>) => {
    setGeneralSettings((prev) => {
      const norm = normalizeSecurityPolicies(prev.securityPolicies);
      const nextClients = { ...norm.clients, ...patch };
      return {
        ...prev,
        securityPolicies: {
          ...prev.securityPolicies,
          admin: norm.admin,
          employees: norm.employees,
          clients: nextClients,
        },
      };
    });
  };

  const handleSaveActionPin = async () => {
    if (!/^\d{4,6}$/.test(pinDraft)) {
      toast({
        title: "PIN inválido",
        description: "El PIN debe tener entre 4 y 6 dígitos numéricos.",
        variant: "destructive",
      });
      return;
    }
    if (pinDraft !== pinConfirm) {
      toast({
        title: "Los PIN no coinciden",
        description: "Verificá ambos campos antes de guardar.",
        variant: "destructive",
      });
      return;
    }
    setIsSavingPin(true);
    try {
      const { auth } = await import("@/lib/firebase");
      const idToken = auth?.currentUser ? await auth.currentUser.getIdToken() : "";
      const res = await fetch("/api/security/totp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ action: "hash_pin", pin: pinDraft }),
      });
      const data = await res.json();
      if (!res.ok || (!data.pinHash && !data.pinConfigured)) {
        throw new Error(data.error || "No se pudo proteger el PIN.");
      }

      const nextPolicies: GeneralSettings["securityPolicies"] = {
        ...generalSettings.securityPolicies,
        admin: {
          ...policies.admin,
          actionPinEnabled: true,
          actionPinHash: "",
        },
        employees: policies.employees,
        clients: policies.clients,
      };
      updateAdminPolicy({ actionPinEnabled: true, actionPinHash: "" });
      await onSavePolicies(nextPolicies);
      await recordSecurityEvent({
        role: "admin",
        actorId: adminUser?.id,
        actorName: adminUser?.name || "Administrador",
        actorEmail: adminUser?.email,
        action: "pin_updated",
        detail: "PIN de seguridad para acciones críticas configurado/actualizado.",
        severity: "info",
      });
      setPinDraft("");
      setPinConfirm("");
      toast({
        title: "PIN de seguridad guardado",
        description: "El PIN quedó cifrado y activo para operaciones sensibles.",
      });
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setIsSavingPin(false);
    }
  };

  const handleDisableActionPin = async () => {
    const nextPolicies: GeneralSettings["securityPolicies"] = {
      ...generalSettings.securityPolicies,
      admin: {
        ...policies.admin,
        actionPinEnabled: false,
        actionPinHash: "",
      },
      employees: policies.employees,
      clients: policies.clients,
    };
    updateAdminPolicy({ actionPinEnabled: false, actionPinHash: "" });
    await onSavePolicies(nextPolicies);
    toast({ title: "PIN desactivado" });
  };

  const handleForceLogout = async (target: "admin" | "employees" | "clients") => {
    const nowIso = new Date().toISOString();
    const labelMap = {
      admin: "Administradores",
      employees: "Empleados",
      clients: "Clientes",
    };

    const nextPolicies: GeneralSettings["securityPolicies"] = {
      ...generalSettings.securityPolicies,
      admin: target === "admin" ? { ...policies.admin, forceLogoutAfter: nowIso } : policies.admin,
      employees:
        target === "employees"
          ? { ...policies.employees, forceLogoutAfter: nowIso }
          : policies.employees,
      clients:
        target === "clients" ? { ...policies.clients, forceLogoutAfter: nowIso } : policies.clients,
    };

    if (target === "admin") updateAdminPolicy({ forceLogoutAfter: nowIso });
    if (target === "employees") updateEmployeePolicy({ forceLogoutAfter: nowIso });
    if (target === "clients") updateClientPolicy({ forceLogoutAfter: nowIso });

    // Preserve the current admin's own session so they aren't booted right away
    if (target === "admin" && typeof window !== "undefined") {
      localStorage.setItem("ytl_session_started_at", new Date(Date.now() + 2000).toISOString());
    }

    await onSavePolicies(nextPolicies);
    await recordSecurityEvent({
      role: "admin",
      actorId: adminUser?.id,
      actorName: adminUser?.name || "Administrador",
      actorEmail: adminUser?.email,
      action: "force_logout",
      detail: `Cierre forzado de sesiones activas ejecutado para: ${labelMap[target]}.`,
      severity: "critical",
    });

    toast({
      title: `Sesiones cerradas (${labelMap[target]})`,
      description: `Todos los usuarios de ${labelMap[target].toLowerCase()} deberán volver a iniciar sesión.`,
    });
  };

  const handleAdminTwoFactorUpdated = async (nextConfig: AccountTwoFactorConfig) => {
    onAdminUserUpdated((prev) => (prev ? { ...prev, twoFactor: nextConfig } : prev));
    const nextPolicies: GeneralSettings["securityPolicies"] = {
      ...generalSettings.securityPolicies,
      admin: {
        ...policies.admin,
        twoFactorEnabled: nextConfig.enabled,
      },
      employees: policies.employees,
      clients: policies.clients,
    };
    updateAdminPolicy({ twoFactorEnabled: nextConfig.enabled });
    await onSavePolicies(nextPolicies);
  };

  const handleLoadAuditLogs = async () => {
    setIsLoadingAudit(true);
    try {
      const logs = await fetchRecentSecurityLogs(60);
      setAuditLogs(logs);
      setAuditLoaded(true);
    } finally {
      setIsLoadingAudit(false);
    }
  };

  useEffect(() => {
    if (activeNotifHighlight === "sec-admin-2fa") {
      setActiveRoleTab("admin");
    } else if (activeNotifHighlight === "sec-audit" && !auditLoaded && !isLoadingAudit) {
      handleLoadAuditLogs();
    }
  }, [activeNotifHighlight]);

  const buildAuditExportSheet = (): ExportSheetConfig => {
    const logsToExport =
      auditRoleFilter === "all"
        ? auditLogs
        : auditLogs.filter((l) => l.role === auditRoleFilter);

    const roleLabelMap: Record<string, string> = {
      admin: "Administrador",
      employee: "Empleado",
      client: "Cliente",
    };
    const severityLabelMap: Record<string, string> = {
      critical: "Crítico",
      warning: "Advertencia",
      info: "Informativo",
    };

    const criticalCount = logsToExport.filter((l) => l.severity === "critical").length;
    const warningCount = logsToExport.filter((l) => l.severity === "warning").length;
    const infoCount = logsToExport.filter((l) => l.severity === "info").length;

    const filterLabel =
      auditRoleFilter === "all"
        ? "Todos los roles"
        : `Rol filtrado: ${roleLabelMap[auditRoleFilter] || auditRoleFilter}`;

    const rows = logsToExport.map((l) => ({
      timestamp: formatIsoDateForDisplay(l.timestamp),
      role: roleLabelMap[l.role] || l.role || "—",
      actorName: l.actorName || "—",
      actorEmail: l.actorEmail || "—",
      action: l.action || "—",
      severity: severityLabelMap[l.severity] || l.severity || "Informativo",
      detail: l.detail || "—",
    }));

    return {
      name: "Auditoría Seguridad",
      title: "Bitácora de Auditoría y Accesos",
      subtitle: filterLabel,
      kpis: [
        {
          label: "Total Eventos",
          value: logsToExport.length.toLocaleString("es-AR"),
          tone: "info",
        },
        {
          label: "Críticos",
          value: criticalCount.toLocaleString("es-AR"),
          tone: criticalCount > 0 ? "danger" : "success",
        },
        {
          label: "Advertencias",
          value: warningCount.toLocaleString("es-AR"),
          tone: warningCount > 0 ? "warning" : "neutral",
        },
        {
          label: "Informativos",
          value: infoCount.toLocaleString("es-AR"),
          tone: "success",
        },
      ],
      columns: [
        { key: "timestamp", header: "Fecha y Hora", align: "center", minWidth: 18 },
        {
          key: "role",
          header: "Rol",
          align: "center",
          minWidth: 15,
          tone: (v) => (v === "Administrador" ? "info" : "neutral"),
        },
        { key: "actorName", header: "Usuario / Actor", minWidth: 20 },
        { key: "actorEmail", header: "Email", minWidth: 24, maxWidth: 32 },
        { key: "action", header: "Acción", minWidth: 22 },
        {
          key: "severity",
          header: "Severidad",
          align: "center",
          minWidth: 14,
          tone: (v) =>
            v === "Crítico" ? "danger" : v === "Advertencia" ? "warning" : "success",
        },
        { key: "detail", header: "Detalle del Evento", wrap: true, minWidth: 28, maxWidth: 50 },
      ],
      rows,
    };
  };

  const handleExportAuditExcel = () => {
    if (filteredLogs.length === 0) return;
    downloadPrettyExcel(
      `Auditoria_Seguridad_${new Date().toISOString().slice(0, 10)}`,
      [buildAuditExportSheet()]
    );
    toast({
      title: "Excel de auditoría descargado",
      description: `${filteredLogs.length} evento(s) exportados con diseño.`,
    });
  };

  const handleExportAuditCsv = () => {
    if (filteredLogs.length === 0) return;
    downloadPrettyCsv(
      `Auditoria_Seguridad_${new Date().toISOString().slice(0, 10)}`,
      buildAuditExportSheet()
    );
    toast({
      title: "CSV de auditoría exportado",
      description: `${filteredLogs.length} evento(s) descargados en formato prolijo.`,
    });
  };

  const toggleWorkDay = (dayValue: number) => {
    const current = policies.employees.workDays || [1, 2, 3, 4, 5, 6];
    const exists = current.includes(dayValue);
    const next = exists ? current.filter((d) => d !== dayValue) : [...current, dayValue];
    updateEmployeePolicy({ workDays: next });
  };

  const filteredLogs = useMemo(
    () =>
      auditRoleFilter === "all"
        ? auditLogs
        : auditLogs.filter((l) => l.role === auditRoleFilter),
    [auditLogs, auditRoleFilter]
  );

  const postureColor =
    posture.score >= 85
      ? "bg-emerald-500"
      : posture.score >= 65
      ? "bg-sky-500"
      : posture.score >= 40
      ? "bg-amber-500"
      : "bg-destructive";

  return (
    <div className="space-y-5">
      {/* Security Posture Summary Banner */}
      <div className="p-4 rounded-xl border bg-muted/25 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-primary/10 text-primary">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-base">Nivel de Protección General</h3>
                <Badge variant={posture.score >= 65 ? "default" : "secondary"}>
                  {posture.level} · {posture.score}/100
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Configurá políticas independientes para Administrador, Empleados y Clientes. Todas las funciones extra son opcionales y aplican al guardar.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge variant={adminHas2fa ? "default" : "outline"} className="text-xs">
              Admin 2FA: {adminHas2fa ? "ON" : "OFF"}
            </Badge>
            <Badge variant="outline" className="text-xs">
              Emp 2FA:{" "}
              {policies.employees.twoFactorMode === "required"
                ? "Obligatorio"
                : policies.employees.twoFactorMode === "optional"
                ? "Opcional"
                : "OFF"}
            </Badge>
            <Badge variant="outline" className="text-xs">
              Clientes 2FA: {policies.clients.twoFactorOptional ? "Opcional" : "OFF"}
            </Badge>
          </div>
        </div>
        <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${postureColor}`}
            style={{ width: `${posture.score}%` }}
          />
        </div>
        {posture.recommendations.length > 0 && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground pt-0.5">
            {posture.recommendations.map((rec, i) => (
              <span key={i} className="inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                {rec}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 3-Role Security Tabs */}
      <Tabs value={activeRoleTab} onValueChange={setActiveRoleTab} className="w-full">
        <TabsList className="grid w-full grid-cols-3 h-auto p-1">
          <TabsTrigger value="admin" className="gap-1.5 py-2 text-xs sm:text-sm">
            <UserCog className="w-4 h-4 shrink-0" />
            <span>Administrador</span>
          </TabsTrigger>
          <TabsTrigger value="employees" className="gap-1.5 py-2 text-xs sm:text-sm">
            <Briefcase className="w-4 h-4 shrink-0" />
            <span>Empleados</span>
          </TabsTrigger>
          <TabsTrigger value="clients" className="gap-1.5 py-2 text-xs sm:text-sm">
            <Users className="w-4 h-4 shrink-0" />
            <span>Clientes</span>
          </TabsTrigger>
        </TabsList>

        {/* ===================== TAB 1: ADMINISTRADOR ===================== */}
        <TabsContent value="admin" className="space-y-4 pt-4">
          {/* Credentials Card */}
          <div className="p-4 border rounded-lg bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h4 className="font-semibold text-sm">Credenciales del Administrador</h4>
              <p className="text-xs text-muted-foreground">
                Email actual: <span className="font-medium text-foreground">{adminUser?.email || "cargando..."}</span>
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={onOpenCredentialsDialog}>
              <KeyRound className="mr-2 h-4 w-4" /> Cambiar Email / Contraseña
            </Button>
          </div>

          {/* Admin Optional 2FA */}
          {adminUser && (
            <div data-notif-target="sec-admin-2fa" className="rounded-lg">
              <TwoFactorManager
                collectionName="admin"
                userId={adminUser.id}
                userRole="admin"
                accountLabel={adminUser.email || "admin@yotellevo.com"}
                actorName={adminUser.name || "Administrador"}
                currentConfig={adminUser.twoFactor}
                onUpdated={handleAdminTwoFactorUpdated}
                compact
              />
            </div>
          )}

          {/* Optional Action PIN for Sensitive Operations */}
          <div className="p-4 border rounded-lg space-y-3 bg-muted/15">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <p className="font-semibold text-sm flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-primary" /> PIN de Seguridad para Acciones Críticas (Opcional)
                  </p>
                  <Badge variant={policies.admin.actionPinEnabled ? "default" : "outline"} className="text-xs">
                    {policies.admin.actionPinEnabled ? "Activo" : "Desactivado"}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  Código numérico de 4 a 6 dígitos (cifrado en servidor) para confirmar eliminaciones, facturación en producción o cambios sensibles.
                </p>
              </div>
              {policies.admin.actionPinEnabled && (
                <Button variant="ghost" size="sm" className="text-destructive" onClick={handleDisableActionPin}>
                  Desactivar PIN
                </Button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder={policies.admin.actionPinEnabled ? "Nuevo PIN (4-6 dígitos)" : "Crear PIN (4-6 dígitos)"}
                value={pinDraft}
                onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, "").slice(0, 6))}
              />
              <Input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder="Confirmar PIN"
                value={pinConfirm}
                onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, "").slice(0, 6))}
              />
              <Button
                type="button"
                variant="outline"
                onClick={handleSaveActionPin}
                disabled={isSavingPin || pinDraft.length < 4}
              >
                {isSavingPin && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {policies.admin.actionPinEnabled ? "Actualizar PIN" : "Activar PIN"}
              </Button>
            </div>
          </div>

          {/* Admin Session, Lockout & Access Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="space-y-1.5 p-3 border rounded-lg">
              <Label className="text-xs">Cierre por inactividad (Admin)</Label>
              <Select
                value={String(policies.admin.sessionTimeoutMinutes)}
                onValueChange={(v) => updateAdminPolicy({ sessionTimeoutMinutes: Number(v) })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Desactivado</SelectItem>
                  <SelectItem value="15">15 minutos</SelectItem>
                  <SelectItem value="30">30 minutos</SelectItem>
                  <SelectItem value="60">1 hora</SelectItem>
                  <SelectItem value="120">2 horas</SelectItem>
                  <SelectItem value="240">4 horas</SelectItem>
                  <SelectItem value="480">8 horas</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 p-3 border rounded-lg">
              <Label className="text-xs">Bloqueo tras intentos fallidos</Label>
              <Select
                value={String(policies.admin.maxFailedLoginAttempts)}
                onValueChange={(v) => updateAdminPolicy({ maxFailedLoginAttempts: Number(v) })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Sin límite</SelectItem>
                  <SelectItem value="3">3 intentos</SelectItem>
                  <SelectItem value="5">5 intentos</SelectItem>
                  <SelectItem value="10">10 intentos</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 p-3 border rounded-lg">
              <Label className="text-xs">Duración del bloqueo temporal</Label>
              <Select
                value={String(policies.admin.lockoutMinutes)}
                onValueChange={(v) => updateAdminPolicy({ lockoutMinutes: Number(v) })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="5">5 minutos</SelectItem>
                  <SelectItem value="15">15 minutos</SelectItem>
                  <SelectItem value="30">30 minutos</SelectItem>
                  <SelectItem value="60">1 hora</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex items-center justify-between border rounded-lg p-3">
              <div className="pr-3">
                <p className="text-sm font-medium">Bloquear acceso con Google para Admin</p>
                <p className="text-xs text-muted-foreground">
                  Exige email, contraseña y 2FA tradicional en lugar de un clic con Google.
                </p>
              </div>
              <Switch
                checked={policies.admin.blockGoogleLoginForAdmin}
                onCheckedChange={(v) => updateAdminPolicy({ blockGoogleLoginForAdmin: v })}
              />
            </div>

            <div className="flex items-center justify-between border rounded-lg p-3">
              <div className="pr-3">
                <p className="text-sm font-medium">Reautenticación en cambios críticos</p>
                <p className="text-xs text-muted-foreground">
                  Pide confirmar identidad al editar certificados ARCA o políticas de seguridad.
                </p>
              </div>
              <Switch
                checked={policies.admin.requireReauthForCriticalChanges}
                onCheckedChange={(v) => updateAdminPolicy({ requireReauthForCriticalChanges: v })}
              />
            </div>

            <div className="flex items-center justify-between border rounded-lg p-3">
              <div className="pr-3">
                <p className="text-sm font-medium">Alertar ante nuevos inicios de sesión</p>
                <p className="text-xs text-muted-foreground">
                  Registra y alerta cada acceso al panel de administración.
                </p>
              </div>
              <Switch
                checked={policies.admin.notifyOnNewLogin}
                onCheckedChange={(v) => updateAdminPolicy({ notifyOnNewLogin: v })}
              />
            </div>

            <div className="flex items-center justify-between border rounded-lg p-3">
              <div className="pr-3">
                <p className="text-sm font-medium">Registro de auditoría interno</p>
                <p className="text-xs text-muted-foreground">
                  Guarda historial de accesos, bloqueos, 2FA y cambios de seguridad.
                </p>
              </div>
              <Switch
                checked={policies.admin.auditLogEnabled}
                onCheckedChange={(v) => updateAdminPolicy({ auditLogEnabled: v })}
              />
            </div>
          </div>

          {/* Optional Admin Access Hours */}
          <div className="p-3.5 border rounded-lg space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-primary" /> Restringir horario de ingreso Admin (Opcional)
                </p>
                <p className="text-xs text-muted-foreground">
                  Bloquea inicios de sesión de administrador fuera de la franja horaria configurada.
                </p>
              </div>
              <Switch
                checked={policies.admin.restrictAccessHours}
                onCheckedChange={(v) => updateAdminPolicy({ restrictAccessHours: v })}
              />
            </div>
            {policies.admin.restrictAccessHours && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <Label className="text-xs">Hora desde</Label>
                  <Input
                    type="time"
                    value={policies.admin.accessHoursStart}
                    onChange={(e) => updateAdminPolicy({ accessHoursStart: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Hora hasta</Label>
                  <Input
                    type="time"
                    value={policies.admin.accessHoursEnd}
                    onChange={(e) => updateAdminPolicy({ accessHoursEnd: e.target.value })}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Security Alert Emails */}
          <div className="space-y-2">
            <Label className="text-xs">Emails autorizados para notificaciones de seguridad</Label>
            <div className="flex gap-2">
              <Input
                type="email"
                placeholder="seguridad@agencia.com"
                value={newAllowedEmail}
                onChange={(e) => setNewAllowedEmail(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && newAllowedEmail.includes("@")) {
                    e.preventDefault();
                    const trimmed = newAllowedEmail.trim().toLowerCase();
                    const cur = policies.admin.allowedAdminEmails || [];
                    if (!cur.includes(trimmed)) {
                      updateAdminPolicy({ allowedAdminEmails: [...cur, trimmed] });
                    }
                    setNewAllowedEmail("");
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (!newAllowedEmail.includes("@")) return;
                  const trimmed = newAllowedEmail.trim().toLowerCase();
                  const cur = policies.admin.allowedAdminEmails || [];
                  if (!cur.includes(trimmed)) {
                    updateAdminPolicy({ allowedAdminEmails: [...cur, trimmed] });
                  }
                  setNewAllowedEmail("");
                }}
              >
                <PlusCircle className="w-4 h-4 mr-1.5" /> Agregar
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {(policies.admin.allowedAdminEmails || []).map((em) => (
                <Badge key={em} variant="secondary" className="gap-1.5 py-1">
                  {em}
                  <button
                    type="button"
                    className="hover:text-destructive"
                    onClick={() =>
                      updateAdminPolicy({
                        allowedAdminEmails: (policies.admin.allowedAdminEmails || []).filter(
                          (x) => x !== em
                        ),
                      })
                    }
                  >
                    ✕
                  </button>
                </Badge>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-destructive border-destructive/30 hover:bg-destructive/10"
              onClick={() => handleForceLogout("admin")}
            >
              <LogOut className="w-4 h-4 mr-1.5" /> Cerrar otras sesiones Admin
            </Button>
            <Button onClick={() => onSavePolicies()} disabled={!!isSaving}>
              {isSaving === "security-policies" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Guardar Políticas de Seguridad
            </Button>
          </div>
        </TabsContent>

        {/* ===================== TAB 2: EMPLEADOS ===================== */}
        <TabsContent value="employees" className="space-y-4 pt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="space-y-1.5 p-3 border rounded-lg">
              <Label className="text-xs font-semibold">2FA para Empleados</Label>
              <Select
                value={policies.employees.twoFactorMode}
                onValueChange={(v: "disabled" | "optional" | "required") =>
                  updateEmployeePolicy({ twoFactorMode: v })
                }
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="disabled">Desactivado</SelectItem>
                  <SelectItem value="optional">Opcional (desde su perfil)</SelectItem>
                  <SelectItem value="required">Obligatorio para ingresar</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Los empleados pueden vincular Google Authenticator desde Mi Perfil.
              </p>
            </div>

            <div className="space-y-1.5 p-3 border rounded-lg">
              <Label className="text-xs font-semibold">Cierre por inactividad</Label>
              <Select
                value={String(policies.employees.sessionTimeoutMinutes)}
                onValueChange={(v) => updateEmployeePolicy({ sessionTimeoutMinutes: Number(v) })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Sin límite</SelectItem>
                  <SelectItem value="15">15 minutos</SelectItem>
                  <SelectItem value="30">30 minutos</SelectItem>
                  <SelectItem value="60">1 hora</SelectItem>
                  <SelectItem value="120">2 horas</SelectItem>
                  <SelectItem value="240">4 horas</SelectItem>
                  <SelectItem value="480">8 horas (jornada)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 p-3 border rounded-lg">
              <Label className="text-xs font-semibold">Rotación de contraseña</Label>
              <Select
                value={String(policies.employees.passwordRotationDays)}
                onValueChange={(v) => updateEmployeePolicy({ passwordRotationDays: Number(v) })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">No exigir vencimiento</SelectItem>
                  <SelectItem value="30">Cada 30 días</SelectItem>
                  <SelectItem value="60">Cada 60 días</SelectItem>
                  <SelectItem value="90">Cada 90 días</SelectItem>
                  <SelectItem value="180">Cada 180 días</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 p-3 border rounded-lg">
              <Label className="text-xs">Longitud mínima contraseña</Label>
              <Select
                value={String(policies.employees.minPasswordLength)}
                onValueChange={(v) => updateEmployeePolicy({ minPasswordLength: Number(v) })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="8">8 caracteres</SelectItem>
                  <SelectItem value="10">10 caracteres</SelectItem>
                  <SelectItem value="12">12 caracteres</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 p-3 border rounded-lg">
              <Label className="text-xs">Intentos fallidos antes de bloqueo</Label>
              <Select
                value={String(policies.employees.maxFailedLoginAttempts)}
                onValueChange={(v) => updateEmployeePolicy({ maxFailedLoginAttempts: Number(v) })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Sin límite</SelectItem>
                  <SelectItem value="3">3 intentos</SelectItem>
                  <SelectItem value="5">5 intentos</SelectItem>
                  <SelectItem value="10">10 intentos</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 p-3 border rounded-lg">
              <Label className="text-xs">Tiempo de bloqueo</Label>
              <Select
                value={String(policies.employees.lockoutMinutes)}
                onValueChange={(v) => updateEmployeePolicy({ lockoutMinutes: Number(v) })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="5">5 minutos</SelectItem>
                  <SelectItem value="15">15 minutos</SelectItem>
                  <SelectItem value="30">30 minutos</SelectItem>
                  <SelectItem value="60">1 hora</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Employee Work Schedule Restriction */}
          <div className="p-4 border rounded-lg space-y-3 bg-muted/15">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-primary" /> Control de Horario Laboral
                </p>
                <p className="text-xs text-muted-foreground">
                  Impide que los empleados inicien sesión fuera de sus días y horarios habilitados.
                </p>
              </div>
              <Switch
                checked={policies.employees.restrictWorkSchedule}
                onCheckedChange={(v) => updateEmployeePolicy({ restrictWorkSchedule: v })}
              />
            </div>

            {policies.employees.restrictWorkSchedule && (
              <div className="space-y-3 pt-1">
                <div className="space-y-1.5">
                  <Label className="text-xs">Días permitidos</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {DAY_OF_WEEK_LABELS.map((day) => {
                      const active = (policies.employees.workDays || []).includes(day.value);
                      return (
                        <Button
                          key={day.value}
                          type="button"
                          size="sm"
                          variant={active ? "default" : "outline"}
                          className="h-8 px-2.5 text-xs"
                          onClick={() => toggleWorkDay(day.value)}
                          title={day.label}
                        >
                          {day.short} · {day.label.slice(0, 3)}
                        </Button>
                      );
                    })}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Ingreso desde</Label>
                    <Input
                      type="time"
                      value={policies.employees.workHoursStart}
                      onChange={(e) => updateEmployeePolicy({ workHoursStart: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Ingreso hasta</Label>
                    <Input
                      type="time"
                      value={policies.employees.workHoursEnd}
                      onChange={(e) => updateEmployeePolicy({ workHoursEnd: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Granular Employee Security Permissions */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Permisos y Protección de Datos para Empleados
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center justify-between border rounded-lg p-3">
                <div className="pr-3">
                  <p className="text-sm font-medium">Exigir contraseñas seguras</p>
                  <p className="text-xs text-muted-foreground">Mayúsculas, minúsculas, números y símbolos.</p>
                </div>
                <Switch
                  checked={policies.employees.requireStrongPasswords}
                  onCheckedChange={(v) => updateEmployeePolicy({ requireStrongPasswords: v })}
                />
              </div>

              <div className="flex items-center justify-between border rounded-lg p-3">
                <div className="pr-3">
                  <p className="text-sm font-medium">Permitir exportar Excel / CSV</p>
                  <p className="text-xs text-muted-foreground">Controla la descarga masiva de listas de pasajeros.</p>
                </div>
                <Switch
                  checked={policies.employees.allowEmployeeExports}
                  onCheckedChange={(v) => updateEmployeePolicy({ allowEmployeeExports: v })}
                />
              </div>

              <div className="flex items-center justify-between border rounded-lg p-3">
                <div className="pr-3">
                  <p className="text-sm font-medium">Permitir eliminar reservas</p>
                  <p className="text-xs text-muted-foreground">Si está desactivado, solo el Admin puede borrar reservas.</p>
                </div>
                <Switch
                  checked={policies.employees.allowDeleteReservations}
                  onCheckedChange={(v) => updateEmployeePolicy({ allowDeleteReservations: v })}
                />
              </div>

              <div className="flex items-center justify-between border rounded-lg p-3">
                <div className="pr-3">
                  <p className="text-sm font-medium">Permitir modificar precios / descuentos</p>
                  <p className="text-xs text-muted-foreground">Evita alteraciones no autorizadas de tarifas.</p>
                </div>
                <Switch
                  checked={policies.employees.allowModifyPrices}
                  onCheckedChange={(v) => updateEmployeePolicy({ allowModifyPrices: v })}
                />
              </div>

              <div className="flex items-center justify-between border rounded-lg p-3">
                <div className="pr-3">
                  <p className="text-sm font-medium">Acceso a Facturación ARCA</p>
                  <p className="text-xs text-muted-foreground">Habilita o restringe la emisión de comprobantes fiscales.</p>
                </div>
                <Switch
                  checked={policies.employees.allowAccessBilling}
                  onCheckedChange={(v) => updateEmployeePolicy({ allowAccessBilling: v })}
                />
              </div>

              <div className="flex items-center justify-between border rounded-lg p-3">
                <div className="pr-3">
                  <p className="text-sm font-medium">Ver rentabilidad y costos internos</p>
                  <p className="text-xs text-muted-foreground">Oculta márgenes de ganancia de la agencia.</p>
                </div>
                <Switch
                  checked={policies.employees.allowViewFinancialReports}
                  onCheckedChange={(v) => updateEmployeePolicy({ allowViewFinancialReports: v })}
                />
              </div>

              <div className="flex items-center justify-between border rounded-lg p-3">
                <div className="pr-3">
                  <p className="text-sm font-medium flex items-center gap-1.5">
                    <EyeOff className="w-3.5 h-3.5 text-muted-foreground" /> Ocultar contacto de clientes ajenos
                  </p>
                  <p className="text-xs text-muted-foreground">Enmascara teléfono/email de pasajeros de otros vendedores.</p>
                </div>
                <Switch
                  checked={policies.employees.maskClientContactInfo}
                  onCheckedChange={(v) => updateEmployeePolicy({ maskClientContactInfo: v })}
                />
              </div>

              <div className="flex items-center justify-between border rounded-lg p-3">
                <div className="pr-3">
                  <p className="text-sm font-medium">Auditar actividad de empleados</p>
                  <p className="text-xs text-muted-foreground">Registra accesos y acciones sensibles en la bitácora.</p>
                </div>
                <Switch
                  checked={policies.employees.auditEmployeeActions}
                  onCheckedChange={(v) => updateEmployeePolicy({ auditEmployeeActions: v })}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-destructive border-destructive/30 hover:bg-destructive/10"
              onClick={() => handleForceLogout("employees")}
            >
              <LogOut className="w-4 h-4 mr-1.5" /> Forzar cierre de sesión a Empleados
            </Button>
            <Button onClick={() => onSavePolicies()} disabled={!!isSaving}>
              {isSaving === "security-policies" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Guardar Políticas de Seguridad
            </Button>
          </div>
        </TabsContent>

        {/* ===================== TAB 3: CLIENTES ===================== */}
        <TabsContent value="clients" className="space-y-4 pt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="space-y-1.5 p-3 border rounded-lg">
              <Label className="text-xs font-semibold">Longitud mínima de contraseña</Label>
              <Select
                value={String(policies.clients.minPasswordLength)}
                onValueChange={(v) => updateClientPolicy({ minPasswordLength: Number(v) })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="6">6 caracteres</SelectItem>
                  <SelectItem value="8">8 caracteres (recomendado)</SelectItem>
                  <SelectItem value="10">10 caracteres</SelectItem>
                  <SelectItem value="12">12 caracteres</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 p-3 border rounded-lg">
              <Label className="text-xs font-semibold">Bloqueo tras intentos fallidos</Label>
              <Select
                value={String(policies.clients.maxFailedLoginAttempts)}
                onValueChange={(v) => updateClientPolicy({ maxFailedLoginAttempts: Number(v) })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Sin límite</SelectItem>
                  <SelectItem value="3">3 intentos</SelectItem>
                  <SelectItem value="5">5 intentos</SelectItem>
                  <SelectItem value="10">10 intentos</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 p-3 border rounded-lg">
              <Label className="text-xs font-semibold">Duración del bloqueo</Label>
              <Select
                value={String(policies.clients.lockoutMinutes)}
                onValueChange={(v) => updateClientPolicy({ lockoutMinutes: Number(v) })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="5">5 minutos</SelectItem>
                  <SelectItem value="15">15 minutos</SelectItem>
                  <SelectItem value="30">30 minutos</SelectItem>
                  <SelectItem value="60">1 hora</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 p-3 border rounded-lg">
              <Label className="text-xs font-semibold">Cierre por inactividad (Clientes)</Label>
              <Select
                value={String(policies.clients.sessionTimeoutMinutes)}
                onValueChange={(v) => updateClientPolicy({ sessionTimeoutMinutes: Number(v) })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Mantener sesión abierta</SelectItem>
                  <SelectItem value="30">30 minutos</SelectItem>
                  <SelectItem value="60">1 hora</SelectItem>
                  <SelectItem value="240">4 horas</SelectItem>
                  <SelectItem value="1440">24 horas</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 p-3 border rounded-lg">
              <Label className="text-xs font-semibold">Protección anti-spam (segundos)</Label>
              <Select
                value={String(policies.clients.antiSpamDelaySeconds)}
                onValueChange={(v) => updateClientPolicy({ antiSpamDelaySeconds: Number(v) })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Desactivada</SelectItem>
                  <SelectItem value="3">3 segundos entre envíos</SelectItem>
                  <SelectItem value="5">5 segundos entre envíos</SelectItem>
                  <SelectItem value="10">10 segundos entre envíos</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex items-center justify-between border rounded-lg p-3 bg-primary/5 border-primary/20">
              <div className="pr-3">
                <p className="text-sm font-medium">2FA opcional para clientes</p>
                <p className="text-xs text-muted-foreground">
                  Permite a los viajeros activar Google Authenticator desde su perfil.
                </p>
              </div>
              <Switch
                checked={policies.clients.twoFactorOptional}
                onCheckedChange={(v) => updateClientPolicy({ twoFactorOptional: v })}
              />
            </div>

            <div className="flex items-center justify-between border rounded-lg p-3">
              <div className="pr-3">
                <p className="text-sm font-medium">Permitir registro público de cuentas</p>
                <p className="text-xs text-muted-foreground">
                  Desactivalo temporalmente si querés que solo el equipo cree cuentas.
                </p>
              </div>
              <Switch
                checked={policies.clients.allowSelfRegistration}
                onCheckedChange={(v) => updateClientPolicy({ allowSelfRegistration: v })}
              />
            </div>

            <div className="flex items-center justify-between border rounded-lg p-3">
              <div className="pr-3">
                <p className="text-sm font-medium">Permitir acceso con Google</p>
                <p className="text-xs text-muted-foreground">
                  Muestra u oculta el botón "Continuar con Google" en el login.
                </p>
              </div>
              <Switch
                checked={policies.clients.allowGoogleAuth}
                onCheckedChange={(v) => updateClientPolicy({ allowGoogleAuth: v })}
              />
            </div>

            <div className="flex items-center justify-between border rounded-lg p-3">
              <div className="pr-3">
                <p className="text-sm font-medium">Exigir verificación de email</p>
                <p className="text-xs text-muted-foreground">
                  El cliente debe confirmar su correo antes de poder ingresar.
                </p>
              </div>
              <Switch
                checked={policies.clients.requireEmailVerification}
                onCheckedChange={(v) => updateClientPolicy({ requireEmailVerification: v })}
              />
            </div>

            <div className="flex items-center justify-between border rounded-lg p-3">
              <div className="pr-3">
                <p className="text-sm font-medium">Exigir contraseñas seguras</p>
                <p className="text-xs text-muted-foreground">
                  Mayúsculas, minúsculas, números y símbolos al registrarse.
                </p>
              </div>
              <Switch
                checked={policies.clients.requireStrongPasswords}
                onCheckedChange={(v) => updateClientPolicy({ requireStrongPasswords: v })}
              />
            </div>

            <div className="flex items-center justify-between border rounded-lg p-3">
              <div className="pr-3">
                <p className="text-sm font-medium">DNI único obligatorio</p>
                <p className="text-xs text-muted-foreground">
                  Evita múltiples cuentas registradas con el mismo documento.
                </p>
              </div>
              <Switch
                checked={policies.clients.requireDniUnique}
                onCheckedChange={(v) => updateClientPolicy({ requireDniUnique: v })}
              />
            </div>

            <div className="flex items-center justify-between border rounded-lg p-3">
              <div className="pr-3">
                <p className="text-sm font-medium">Permitir editar DNI desde Mi Perfil</p>
                <p className="text-xs text-muted-foreground">
                  Recomendado desactivado para evitar suplantación de identidad.
                </p>
              </div>
              <Switch
                checked={policies.clients.allowDniEditInProfile}
                onCheckedChange={(v) => updateClientPolicy({ allowDniEditInProfile: v })}
              />
            </div>

            <div className="flex items-center justify-between border rounded-lg p-3">
              <div className="pr-3">
                <p className="text-sm font-medium">Enmascarar DNI en comprobantes públicos</p>
                <p className="text-xs text-muted-foreground">
                  Muestra solo los últimos 3 dígitos (ej: •••••789) en vistas compartidas.
                </p>
              </div>
              <Switch
                checked={policies.clients.maskPiiOnPublicTickets}
                onCheckedChange={(v) => updateClientPolicy({ maskPiiOnPublicTickets: v })}
              />
            </div>

            <div className="flex items-center justify-between border rounded-lg p-3">
              <div className="pr-3">
                <p className="text-sm font-medium">Permitir autocancelación de reservas</p>
                <p className="text-xs text-muted-foreground">
                  Si está desactivado, las cancelaciones requieren contacto con la agencia.
                </p>
              </div>
              <Switch
                checked={policies.clients.allowSelfCancelBooking}
                onCheckedChange={(v) => updateClientPolicy({ allowSelfCancelBooking: v })}
              />
            </div>

            <div className="flex items-center justify-between border rounded-lg p-3">
              <div className="pr-3">
                <p className="text-sm font-medium">Notificar cambios de contraseña</p>
                <p className="text-xs text-muted-foreground">
                  Registra y alerta ante modificaciones de credenciales del cliente.
                </p>
              </div>
              <Switch
                checked={policies.clients.notifyOnPasswordChange}
                onCheckedChange={(v) => updateClientPolicy({ notifyOnPasswordChange: v })}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-destructive border-destructive/30 hover:bg-destructive/10"
              onClick={() => handleForceLogout("clients")}
            >
              <LogOut className="w-4 h-4 mr-1.5" /> Forzar cierre de sesión a Clientes
            </Button>
            <Button onClick={() => onSavePolicies()} disabled={!!isSaving}>
              {isSaving === "security-policies" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Guardar Políticas de Seguridad
            </Button>
          </div>
        </TabsContent>
      </Tabs>

      <Separator />

      {/* Audit Log Viewer */}
      <div data-notif-target="sec-audit" className="space-y-3 rounded-lg p-2 -m-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="font-semibold text-sm flex items-center gap-2">
              <FileSearch className="w-4 h-4 text-primary" /> Bitácora de Auditoría y Accesos
            </h4>
            <p className="text-xs text-muted-foreground">
              Revisá inicios de sesión, verificaciones 2FA, intentos bloqueados y cambios de políticas.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {auditLoaded && filteredLogs.length > 0 && (
              <ExportMenuButton
                onExportExcel={handleExportAuditExcel}
                onExportCsv={handleExportAuditCsv}
              />
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={handleLoadAuditLogs}
              disabled={isLoadingAudit}
            >
              {isLoadingAudit ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              )}
              {auditLoaded ? "Actualizar registro" : "Cargar eventos recientes"}
            </Button>
          </div>
        </div>

        {auditLoaded && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: "Todos" },
                  { id: "admin", label: "Admin" },
                  { id: "employee", label: "Empleados" },
                  { id: "client", label: "Clientes" },
                ] as const
              ).map((f) => (
                <Button
                  key={f.id}
                  type="button"
                  size="sm"
                  variant={auditRoleFilter === f.id ? "default" : "outline"}
                  className="h-7 text-xs"
                  onClick={() => setAuditRoleFilter(f.id)}
                >
                  {f.label}
                </Button>
              ))}
            </div>

            {filteredLogs.length === 0 ? (
              <div className="p-6 text-center border rounded-lg text-xs text-muted-foreground">
                No hay eventos de seguridad registrados todavía para este filtro.
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto border rounded-lg divide-y">
                {filteredLogs.map((log) => (
                  <div
                    key={log.id || `${log.timestamp}-${log.action}`}
                    className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      {log.severity === "critical" ? (
                        <ShieldAlert className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
                      ) : log.severity === "warning" ? (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className="font-medium truncate">
                          {log.detail}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {log.actorName || log.actorEmail || "Usuario"} ·{" "}
                          <span className="uppercase">{log.role}</span> ·{" "}
                          {new Date(log.timestamp).toLocaleString("es-AR")}
                        </p>
                      </div>
                    </div>
                    <Badge
                      variant={
                        log.severity === "critical"
                          ? "destructive"
                          : log.severity === "warning"
                          ? "secondary"
                          : "outline"
                      }
                      className="text-[10px] self-start sm:self-center shrink-0"
                    >
                      {log.action}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

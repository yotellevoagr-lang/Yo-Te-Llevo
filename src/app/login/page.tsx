"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  LogInIcon,
  UserPlus,
  Eye,
  EyeOff,
  Loader2,
  ArrowLeft,
  Shield,
  ShieldCheck,
  MailCheck,
  Smartphone,
  AlertTriangle,
  Lock,
  Fingerprint,
  Mail,
  MessageSquare,
  Key,
  User,
  AtSign,
  CreditCard,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { ValiAuthBuddy, type ValiAuthStatusPulse } from "@/components/client/vali-auth-buddy";
import { ValiMascotSvg } from "@/components/client/vali-mascot-svg";
import type { ValiAuthField } from "@/lib/vali-bot-utils";
import { computeRegisterFormProgress } from "@/lib/vali-physics-utils";
import type { Passenger, Employee, TwoFactorMethod, GeneralSettings } from "@/lib/types";
import {
  getActiveTwoFactorMethods,
  getDefaultTwoFactorMethod,
  shouldRequireTwoFactorAtLogin,
} from "@/lib/two-factor-shared";
import { authenticateBrowserPasskey } from "@/lib/webauthn-browser";
import {
  handleLogin,
  registerPassenger,
  isUsernameUnique,
  resendVerificationEmail,
  isDniUnique,
  signInWithGoogle,
  completeGoogleRegistration,
  saveDocument,
  getDocumentById,
  saveAccountTwoFactorConfig,
} from "@/lib/firestore-services";
import {
  evaluatePasswordStrength,
  evaluateBruteForceState,
  recordFailedAttempt,
  isWithinAllowedSchedule,
  normalizeSecurityPolicies,
  type BruteForceRecord,
  type NormalizedSecurityPolicies,
} from "@/lib/security-utils";
import { recordSecurityEvent } from "@/lib/security-audit";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
  DialogClose,
} from "@/components/ui/dialog";
import { useAuth } from "@/components/auth/auth-provider";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { signOut, sendPasswordResetEmail, User as FirebaseAuthUser } from "firebase/auth";
import { auth } from "@/lib/firebase";

type UserRole = "admin" | "client" | "employee";

interface PendingTwoFactorChallenge {
  user: Passenger | Employee;
  firebaseUser: FirebaseAuthUser;
  availableRoles: UserRole[];
  primaryRole: UserRole;
  collectionName: "admin" | "employees" | "passengers";
}

function getBruteForceKey(identifier: string): string {
  return `ytl_bf_${identifier.trim().toLowerCase()}`;
}

function readBruteForceRecord(identifier: string): BruteForceRecord | null {
  try {
    const raw = localStorage.getItem(getBruteForceKey(identifier));
    return raw ? (JSON.parse(raw) as BruteForceRecord) : null;
  } catch {
    return null;
  }
}

function writeBruteForceRecord(identifier: string, rec: BruteForceRecord | null) {
  try {
    if (!rec) localStorage.removeItem(getBruteForceKey(identifier));
    else localStorage.setItem(getBruteForceKey(identifier), JSON.stringify(rec));
  } catch {}
}

function UnifiedLoginForm({
  prefillIdentifier,
  policies,
  onRequireTwoFactor,
  onValiFieldChange,
  onValiPasswordReveal,
  onValiStatus,
  forgotPasswordSlot,
}: {
  prefillIdentifier?: string;
  policies: NormalizedSecurityPolicies;
  onRequireTwoFactor: (challenge: PendingTwoFactorChallenge) => void;
  onValiFieldChange?: (field: ValiAuthField, length?: number) => void;
  onValiPasswordReveal?: (revealed: boolean) => void;
  onValiStatus?: (status: "error" | "success") => void;
  forgotPasswordSlot?: React.ReactNode;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { login: authLogin } = useAuth();
  const [identifier, setIdentifier] = useState(prefillIdentifier || "");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [lockoutMessage, setLockoutMessage] = useState<string | null>(null);
  const passwordRef = React.useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (prefillIdentifier) {
      setIdentifier(prefillIdentifier);
      passwordRef.current?.focus();
    }
  }, [prefillIdentifier]);

  const handleResend = async () => {
    setIsResending(true);
    try {
      await resendVerificationEmail(identifier, password);
      toast({
        title: "Correo Reenviado",
        description: "Revisa tu bandeja de entrada para el nuevo enlace de verificación.",
      });
    } catch (error: any) {
      toast({ title: "Error al reenviar", description: error.message, variant: "destructive" });
    } finally {
      setIsResending(false);
    }
  };

  const onLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLockoutMessage(null);

    const effectiveMaxAttempts = Math.min(
      policies.admin.maxFailedLoginAttempts || 99,
      policies.employees.maxFailedLoginAttempts || 99,
      policies.clients.maxFailedLoginAttempts || 99
    );
    const maxAttempts = effectiveMaxAttempts === 99 ? 0 : effectiveMaxAttempts;
    const lockoutMinutes = Math.max(
      policies.admin.lockoutMinutes,
      policies.employees.lockoutMinutes,
      policies.clients.lockoutMinutes
    );

    const bfCheck = evaluateBruteForceState(
      readBruteForceRecord(identifier),
      Date.now(),
      maxAttempts,
      lockoutMinutes
    );

    if (bfCheck.locked) {
      const mins = Math.ceil(bfCheck.remainingLockoutSeconds / 60);
      const msg = `Demasiados intentos fallidos. Esperá ${mins} minuto${mins === 1 ? "" : "s"} antes de volver a intentar.`;
      setLockoutMessage(msg);
      toast({ title: "Acceso bloqueado temporalmente", description: msg, variant: "destructive" });
      return;
    }

    setIsLoading(true);
    try {
      const { user, firebaseUser, availableRoles, primaryRole, profilesToSelect } =
        await handleLogin(identifier, password);

      // Suspended account check
      if ((user as any).suspended) {
        await signOut(auth);
        const reason =
          (user as any).suspendedReason || "Tu cuenta se encuentra suspendida. Contactá a la agencia.";
        await recordSecurityEvent({
          role: primaryRole as UserRole,
          actorId: user.id,
          actorName: (user as any).name || (user as any).fullName || identifier,
          actorEmail: (user as any).email,
          action: "login_blocked",
          detail: `Intento de ingreso en cuenta suspendida: ${reason}`,
          severity: "warning",
        });
        toast({ title: "Cuenta suspendida", description: reason, variant: "destructive" });
        setIsLoading(false);
        return;
      }

      // Role schedule enforcement
      if (primaryRole === "employee") {
        const sched = isWithinAllowedSchedule(new Date(), {
          enabled: policies.employees.restrictWorkSchedule,
          allowedDays: policies.employees.workDays,
          startTime: policies.employees.workHoursStart,
          endTime: policies.employees.workHoursEnd,
        });
        if (!sched.allowed) {
          await signOut(auth);
          await recordSecurityEvent({
            role: "employee",
            actorId: user.id,
            actorName: (user as any).name || identifier,
            actorEmail: (user as any).email,
            action: "login_blocked",
            detail: `Ingreso fuera de horario laboral: ${sched.reason}`,
            severity: "warning",
          });
          toast({
            title: "Fuera de horario habilitado",
            description: sched.reason,
            variant: "destructive",
          });
          setIsLoading(false);
          return;
        }
      }

      if (primaryRole === "admin") {
        const sched = isWithinAllowedSchedule(new Date(), {
          enabled: policies.admin.restrictAccessHours,
          startTime: policies.admin.accessHoursStart,
          endTime: policies.admin.accessHoursEnd,
        });
        if (!sched.allowed) {
          await signOut(auth);
          await recordSecurityEvent({
            role: "admin",
            actorId: user.id,
            actorName: (user as any).name || identifier,
            actorEmail: (user as any).email,
            action: "login_blocked",
            detail: `Ingreso admin fuera de franja horaria permitida: ${sched.reason}`,
            severity: "critical",
          });
          toast({
            title: "Fuera de horario habilitado",
            description: sched.reason,
            variant: "destructive",
          });
          setIsLoading(false);
          return;
        }
      }

      // Reset brute-force counter on valid password
      writeBruteForceRecord(identifier, null);

      if (profilesToSelect && profilesToSelect.length > 1) {
        sessionStorage.setItem("ytl_profiles_to_select", JSON.stringify(profilesToSelect));
        router.push("/login/select-role");
        return;
      }

      // Fetch authoritative security policies before enforcing 2FA / role rules
      const latestGeneralSettings = await getDocumentById<GeneralSettings>("settings", "general", {
        forceRefresh: true,
      }).catch(() => null);
      const effectivePolicies = latestGeneralSettings?.securityPolicies
        ? normalizeSecurityPolicies(latestGeneralSettings.securityPolicies)
        : policies;

      // Check 2FA requirement for Admin, Employee, or Client
      const userTwoFactor = (user as Employee | Passenger).twoFactor;
      const collectionName: "admin" | "employees" | "passengers" =
        primaryRole === "admin"
          ? "admin"
          : primaryRole === "employee"
          ? "employees"
          : "passengers";

      if (
        shouldRequireTwoFactorAtLogin({
          role: primaryRole as UserRole,
          twoFactor: userTwoFactor,
          policies: effectivePolicies,
        })
      ) {
        onRequireTwoFactor({
          user,
          firebaseUser,
          availableRoles: availableRoles as UserRole[],
          primaryRole: primaryRole as UserRole,
          collectionName,
        });
        setIsLoading(false);
        return;
      }

      authLogin(user, firebaseUser, availableRoles);
      saveDocument(collectionName, { lastLoginAt: new Date().toISOString() }, user.id).catch(
        () => {}
      );

      if (effectivePolicies.admin.auditLogEnabled) {
        recordSecurityEvent({
          role: primaryRole as UserRole,
          actorId: user.id,
          actorName: (user as any).name || (user as any).fullName || identifier,
          actorEmail: (user as any).email,
          action: "login_success",
          detail: `Inicio de sesión exitoso (${primaryRole}).`,
          severity: "info",
        });
      }

      // If employee 2FA is mandatory by Admin policy and not yet configured, guide them to setup
      if (primaryRole === "employee" && effectivePolicies.employees.twoFactorMode === "required") {
        toast({
          title: "Configuración 2FA requerida",
          description:
            "El administrador exige autenticación en dos pasos. Activá tu 2FA ahora desde Mi Perfil.",
        });
        router.push("/employee/dashboard/settings?setup2fa=1");
        return;
      }

      onValiStatus?.("success");
      toast({ title: "¡Bienvenido/a!", description: "Has iniciado sesión correctamente." });

      switch (primaryRole) {
        case "admin":
          router.push("/admin/dashboard");
          break;
        case "employee":
          router.push("/employee/dashboard");
          break;
        case "client":
        default:
          router.push("/");
          break;
      }
    } catch (error: any) {
      onValiStatus?.("error");
      if (error.code === "auth/email-not-verified") {
        toast({
          title: "Verifica tu correo",
          description:
            "Por favor, revisa tu bandeja de entrada y verifica tu dirección de correo electrónico antes de iniciar sesión.",
          variant: "destructive",
          duration: 9000,
          action: (
            <Button variant="secondary" onClick={handleResend} disabled={isResending}>
              {isResending ? <Loader2 className="animate-spin" /> : "Reenviar correo"}
            </Button>
          ),
        });
      } else {
        if (maxAttempts > 0) {
          const nextRec = recordFailedAttempt(
            readBruteForceRecord(identifier),
            Date.now(),
            maxAttempts,
            lockoutMinutes
          );
          writeBruteForceRecord(identifier, nextRec);
          const remaining = Math.max(0, maxAttempts - nextRec.failedAttempts);
          if (remaining === 0) {
            setLockoutMessage(
              `Cuenta bloqueada temporalmente por ${lockoutMinutes} minutos por seguridad.`
            );
          }
          if (policies.admin.auditLogEnabled) {
            recordSecurityEvent({
              role: "client",
              actorName: identifier,
              action: remaining === 0 ? "login_blocked" : "login_failed",
              detail:
                remaining === 0
                  ? `Bloqueo temporal activado tras ${maxAttempts} intentos fallidos para "${identifier}".`
                  : `Intento de inicio de sesión fallido para "${identifier}".`,
              severity: remaining === 0 ? "warning" : "info",
            });
          }
        }
        toast({
          title: "Error al iniciar sesión",
          description: error.message,
          variant: "destructive",
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <form onSubmit={onLogin} className="space-y-5">
      {lockoutMessage && (
        <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/30 text-xs text-destructive flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{lockoutMessage}</span>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="identifier" className="text-sm font-medium text-foreground">
          Email, DNI o usuario
        </Label>
        <div className="relative">
          <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            id="identifier"
            value={identifier}
            onFocus={() => onValiFieldChange?.("identifier", identifier.length)}
            onBlur={() => onValiFieldChange?.("idle", 0)}
            onChange={(e) => {
              setIdentifier(e.target.value);
              onValiFieldChange?.("identifier", e.target.value.length);
            }}
            placeholder="tu@email.com, DNI o usuario"
            required
            className="h-12 pl-10 rounded-xl bg-card border-border/80 focus-visible:ring-primary/25 focus-visible:border-primary"
          />
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="password" className="text-sm font-medium text-foreground">
            Contraseña
          </Label>
          {forgotPasswordSlot}
        </div>
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            ref={passwordRef}
            id="password"
            type={showPassword ? "text" : "password"}
            value={password}
            onFocus={() => onValiFieldChange?.("password", password.length)}
            onBlur={() => {
              if (!showPassword) onValiFieldChange?.("idle", 0);
            }}
            onChange={(e) => {
              setPassword(e.target.value);
              onValiFieldChange?.("password", e.target.value.length);
            }}
            placeholder="Ingresá tu contraseña"
            required
            className="h-12 pl-10 pr-12 rounded-xl bg-card border-border/80 focus-visible:ring-primary/25 focus-visible:border-primary"
          />
          <button
            type="button"
            onClick={() => {
              const next = !showPassword;
              setShowPassword(next);
              onValiPasswordReveal?.(next);
            }}
            className="absolute inset-y-0 right-1 flex items-center justify-center w-10 text-muted-foreground hover:text-foreground transition-colors rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
          >
            {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
          </button>
        </div>
      </div>

      <Button
        type="submit"
        className="w-full h-12 rounded-xl text-sm font-semibold shadow-sm"
        disabled={isLoading}
      >
        {isLoading ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : (
          <>
            <LogInIcon className="mr-2 h-4 w-4" /> Ingresar a mi cuenta
          </>
        )}
      </Button>
    </form>
  );
}

function PassengerRegisterForm({
  onExistingUser,
  setActiveTab,
  setRegistrationSuccess,
  policies,
  onValiFieldChange,
  onValiPasswordReveal,
  onValiStatus,
}: {
  onExistingUser: (email: string) => void;
  setActiveTab: (tab: string) => void;
  setRegistrationSuccess: (success: boolean) => void;
  policies: NormalizedSecurityPolicies;
  onValiFieldChange?: (field: ValiAuthField, length?: number) => void;
  onValiPasswordReveal?: (revealed: boolean) => void;
  onValiStatus?: (status: "error" | "success") => void;
}) {
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({
    username: "",
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    dni: "",
  });
  const [usernameError, setUsernameError] = useState("");
  const [dniError, setDniError] = useState("");
  const [usernameSuggestions, setUsernameSuggestions] = useState<string[]>([]);

  const passwordEval = evaluatePasswordStrength(formData.password, {
    minLength: policies.clients.minPasswordLength,
    requireStrong: policies.clients.requireStrongPasswords,
  });
  const passwordError = formData.password && !passwordEval.valid ? passwordEval.errors[0] : "";

  if (!policies.clients.allowSelfRegistration) {
    return (
      <div className="p-5 rounded-lg border bg-muted/40 text-center space-y-2 my-2">
        <Lock className="w-8 h-8 mx-auto text-muted-foreground" />
        <p className="font-semibold text-sm">Registro público pausado</p>
        <p className="text-xs text-muted-foreground">
          Por el momento el registro de nuevas cuentas está deshabilitado por el administrador. Contactá a la agencia para obtener acceso.
        </p>
      </div>
    );
  }

  const handleFormChange = (field: keyof typeof formData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (field === "username") {
      setUsernameError("");
      setUsernameSuggestions([]);
    }
    if (field === "dni") {
      setDniError("");
    }
  };

  const onRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordEval.valid) {
      toast({
        title: "Contraseña insegura",
        description: passwordEval.errors[0],
        variant: "destructive",
      });
      return;
    }

    setIsLoading(true);
    setUsernameError("");
    setDniError("");

    const uniqueUsername = await isUsernameUnique(formData.username);
    if (!uniqueUsername) {
      setUsernameError("Este nombre de usuario ya está en uso.");
      const suggestions = await Promise.all([
        isUsernameUnique(formData.username + "123"),
        isUsernameUnique(formData.username + new Date().getFullYear().toString().slice(-2)),
      ]).then((results) =>
        [
          results[0] ? formData.username + "123" : null,
          results[1] ? formData.username + new Date().getFullYear().toString().slice(-2) : null,
        ].filter(Boolean) as string[]
      );
      setUsernameSuggestions(suggestions);
      setIsLoading(false);
      return;
    }

    if (policies.clients.requireDniUnique) {
      const isDniAvailable = await isDniUnique(formData.dni);
      if (!isDniAvailable) {
        setDniError(
          "Este DNI ya está registrado con una cuenta de correo electrónico. Por favor, inicia sesión."
        );
        setIsLoading(false);
        return;
      }
    }

    try {
      await registerPassenger(formData);
      onValiStatus?.("success");
      setRegistrationSuccess(true);
    } catch (error: any) {
      onValiStatus?.("error");
      if (
        error.message.includes("Este correo electrónico ya está registrado") ||
        error.code === "auth/email-already-in-use"
      ) {
        toast({
          title: "Este correo ya está registrado",
          description: "Intenta iniciar sesión o usa otro correo.",
          variant: "destructive",
          action: (
            <Button
              variant="ghost"
              onClick={() => {
                onExistingUser(formData.email);
                setActiveTab("login");
              }}
            >
              ¿Quieres iniciar sesión?
            </Button>
          ),
        });
      } else {
        toast({ title: "Error de registro", description: error.message, variant: "destructive" });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const strengthColors = [
    "bg-destructive",
    "bg-orange-500",
    "bg-amber-500",
    "bg-sky-500",
    "bg-emerald-500",
  ];

  const progress = computeRegisterFormProgress({
    username: formData.username,
    firstName: formData.firstName,
    lastName: formData.lastName,
    dni: formData.dni,
    email: formData.email,
    passwordValid: passwordEval.valid,
  });

  return (
    <form onSubmit={onRegister} className="space-y-4">
      {/* Real computed registration progress hairline */}
      <div className="space-y-1.5 pb-1">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Progreso del registro</span>
          <span className="font-semibold text-foreground tabular-nums">
            {progress.completed} de {progress.total} campos listos
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${progress.percent}%` }}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="register-username" className="text-sm font-medium text-foreground">
          Nombre de usuario
        </Label>
        <div className="relative">
          <AtSign className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            id="register-username"
            placeholder="Elegí un usuario único"
            required
            className={cn(
              "h-12 pl-10 rounded-xl bg-card border-border/80 focus-visible:ring-primary/25 focus-visible:border-primary",
              usernameError && "border-destructive focus-visible:ring-destructive"
            )}
            value={formData.username}
            onFocus={() => onValiFieldChange?.("username", formData.username.length)}
            onBlur={() => onValiFieldChange?.("idle", 0)}
            onChange={(e) => {
              handleFormChange("username", e.target.value);
              onValiFieldChange?.("username", e.target.value.length);
            }}
          />
        </div>
        {usernameError && (
          <div className="text-xs text-destructive space-y-1.5 pt-0.5">
            <p>{usernameError}</p>
            {usernameSuggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-muted-foreground">Disponibles:</span>
                {usernameSuggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      handleFormChange("username", s);
                      onValiFieldChange?.("username", s.length);
                    }}
                    className="px-2 py-0.5 rounded-md border border-border bg-muted/60 text-foreground hover:border-primary transition-colors font-medium"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="space-y-1.5">
          <Label htmlFor="register-firstName" className="text-sm font-medium text-foreground">
            Nombre
          </Label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              id="register-firstName"
              placeholder="Ej: Juan"
              required
              className="h-12 pl-10 rounded-xl bg-card border-border/80 focus-visible:ring-primary/25 focus-visible:border-primary"
              value={formData.firstName}
              onFocus={() => onValiFieldChange?.("name", formData.firstName.length)}
              onBlur={() => onValiFieldChange?.("idle", 0)}
              onChange={(e) => {
                handleFormChange("firstName", e.target.value);
                onValiFieldChange?.("name", e.target.value.length);
              }}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="register-lastName" className="text-sm font-medium text-foreground">
            Apellido
          </Label>
          <Input
            id="register-lastName"
            placeholder="Ej: Pérez"
            required
            className="h-12 rounded-xl bg-card border-border/80 focus-visible:ring-primary/25 focus-visible:border-primary"
            value={formData.lastName}
            onFocus={() => onValiFieldChange?.("name", formData.lastName.length)}
            onBlur={() => onValiFieldChange?.("idle", 0)}
            onChange={(e) => {
              handleFormChange("lastName", e.target.value);
              onValiFieldChange?.("name", e.target.value.length);
            }}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="register-dni" className="text-sm font-medium text-foreground">
          DNI
        </Label>
        <div className="relative">
          <CreditCard className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            id="register-dni"
            inputMode="numeric"
            placeholder="Tu número de documento"
            required
            className={cn(
              "h-12 pl-10 rounded-xl bg-card border-border/80 focus-visible:ring-primary/25 focus-visible:border-primary tabular-nums",
              dniError && "border-destructive focus-visible:ring-destructive"
            )}
            value={formData.dni}
            onFocus={() => onValiFieldChange?.("dni", formData.dni.length)}
            onBlur={() => onValiFieldChange?.("idle", 0)}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "");
              handleFormChange("dni", digits);
              onValiFieldChange?.("dni", digits.length);
            }}
          />
        </div>
        {dniError && <p className="text-xs text-destructive">{dniError}</p>}
        <p className="text-xs text-muted-foreground flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5 shrink-0" />
          <span>Usamos tu DNI únicamente para emitir tus reservas y seguros de viaje.</span>
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="register-email" className="text-sm font-medium text-foreground">
          Correo electrónico
        </Label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            id="register-email"
            type="email"
            placeholder="tu@email.com"
            required
            className="h-12 pl-10 rounded-xl bg-card border-border/80 focus-visible:ring-primary/25 focus-visible:border-primary"
            value={formData.email}
            onFocus={() => onValiFieldChange?.("email", formData.email.length)}
            onBlur={() => onValiFieldChange?.("idle", 0)}
            onChange={(e) => {
              handleFormChange("email", e.target.value);
              onValiFieldChange?.("email", e.target.value.length);
            }}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="register-password" className="text-sm font-medium text-foreground">
          Contraseña
        </Label>
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            id="register-password"
            type={showPassword ? "text" : "password"}
            placeholder={`Mínimo ${policies.clients.minPasswordLength} caracteres`}
            required
            className={cn(
              "h-12 pl-10 pr-12 rounded-xl bg-card border-border/80 focus-visible:ring-primary/25 focus-visible:border-primary",
              passwordError && "border-destructive focus-visible:ring-destructive"
            )}
            value={formData.password}
            onFocus={() => onValiFieldChange?.("password", formData.password.length)}
            onBlur={() => {
              if (!showPassword) onValiFieldChange?.("idle", 0);
            }}
            onChange={(e) => {
              handleFormChange("password", e.target.value);
              onValiFieldChange?.("password", e.target.value.length);
            }}
          />
          <button
            type="button"
            onClick={() => {
              const next = !showPassword;
              setShowPassword(next);
              onValiPasswordReveal?.(next);
            }}
            className="absolute inset-y-0 right-1 flex items-center justify-center w-10 text-muted-foreground hover:text-foreground transition-colors rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
          >
            {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
          </button>
        </div>

        {formData.password && (
          <div className="space-y-1 pt-1">
            <div className="flex gap-1.5 h-1.5">
              {[0, 1, 2, 3].map((step) => (
                <div
                  key={step}
                  className={cn(
                    "flex-1 rounded-full transition-colors duration-200",
                    step < passwordEval.score ? strengthColors[passwordEval.score] : "bg-muted"
                  )}
                />
              ))}
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                Seguridad:{" "}
                <strong className="font-semibold text-foreground">{passwordEval.label}</strong>
              </span>
              {passwordError && <span className="text-destructive">{passwordError}</span>}
            </div>
          </div>
        )}
      </div>

      <Button
        type="submit"
        className="w-full h-12 rounded-xl text-sm font-semibold shadow-sm mt-1"
        disabled={isLoading || !!usernameError || !!passwordError || !!dniError}
      >
        {isLoading ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : (
          <>
            <UserPlus className="mr-2 h-4 w-4" /> Crear mi cuenta
          </>
        )}
      </Button>
    </form>
  );
}

const GOOGLE_ICON = (
  <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
    <path
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      fill="#4285F4"
    />
    <path
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      fill="#34A853"
    />
    <path
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
      fill="#FBBC05"
    />
    <path
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      fill="#EA4335"
    />
  </svg>
);

function GoogleProfileDialog({
  open,
  firebaseUser,
  onComplete,
  onCancel,
}: {
  open: boolean;
  firebaseUser: FirebaseAuthUser | null;
  onComplete: () => void;
  onCancel: () => void;
}) {
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(false);
  const displayName = firebaseUser?.displayName || "";
  const nameParts = displayName.trim().split(/\s+/);
  const suggestedFirst = nameParts[0] || "";
  const suggestedLast = nameParts.slice(1).join(" ") || "";
  const suggestedUsername =
    displayName.toLowerCase().replace(/\s+/g, ".").replace(/[^a-z0-9.]/g, "") || "";

  const [formData, setFormData] = useState({
    username: suggestedUsername,
    firstName: suggestedFirst,
    lastName: suggestedLast,
    dni: "",
    phone: "",
  });
  const [errors, setErrors] = useState({ username: "", dni: "" });

  const handleChange = (field: keyof typeof formData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (field === "username" || field === "dni") setErrors((prev) => ({ ...prev, [field]: "" }));
  };

  const handleSubmit = async () => {
    if (!formData.username || !formData.firstName || !formData.lastName || !formData.dni) {
      toast({ title: "Completá todos los campos requeridos.", variant: "destructive" });
      return;
    }
    if (!firebaseUser) return;
    setIsLoading(true);
    try {
      await completeGoogleRegistration(firebaseUser, formData);
      onComplete();
    } catch (error: any) {
      if (error.message?.includes("usuario")) {
        setErrors((prev) => ({ ...prev, username: error.message }));
      } else if (error.message?.includes("DNI")) {
        setErrors((prev) => ({ ...prev, dni: error.message }));
      } else {
        toast({ title: "Error", description: error.message, variant: "destructive" });
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v && !isLoading) onCancel();
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {GOOGLE_ICON} Completar Perfil
          </DialogTitle>
          <DialogDescription>
            Necesitamos algunos datos adicionales para crear tu cuenta.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="space-y-1">
            <Label>Nombre de usuario *</Label>
            <Input
              value={formData.username}
              onChange={(e) =>
                handleChange("username", e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, ""))
              }
              placeholder="tu.nombre"
              className={cn(errors.username && "border-destructive")}
              disabled={isLoading}
            />
            {errors.username && <p className="text-xs text-destructive">{errors.username}</p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Nombre *</Label>
              <Input
                value={formData.firstName}
                onChange={(e) => handleChange("firstName", e.target.value)}
                disabled={isLoading}
              />
            </div>
            <div className="space-y-1">
              <Label>Apellido *</Label>
              <Input
                value={formData.lastName}
                onChange={(e) => handleChange("lastName", e.target.value)}
                disabled={isLoading}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label>DNI *</Label>
            <Input
              value={formData.dni}
              onChange={(e) => handleChange("dni", e.target.value.replace(/\D/g, ""))}
              placeholder="Número de documento"
              className={cn(errors.dni && "border-destructive")}
              disabled={isLoading}
            />
            {errors.dni && <p className="text-xs text-destructive">{errors.dni}</p>}
          </div>
          <div className="space-y-1">
            <Label>
              Teléfono <span className="text-muted-foreground text-xs">(opcional)</span>
            </Label>
            <Input
              value={formData.phone}
              onChange={(e) => handleChange("phone", e.target.value)}
              placeholder="+54 9 ..."
              disabled={isLoading}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={isLoading}>
            Cancelar
          </Button>
          <Button onClick={handleSubmit} disabled={isLoading}>
            {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Crear Cuenta
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ForgotPasswordDialog() {
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handlePasswordReset = async () => {
    if (!email) {
      toast({
        title: "Falta el email",
        description: "Por favor, ingresa tu correo electrónico.",
        variant: "destructive",
      });
      return;
    }
    setIsLoading(true);
    try {
      const apiRes = await fetch("/api/auth/password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      }).catch(() => null);

      if (apiRes) {
        if (apiRes.status === 429) {
          const rlData = await apiRes.json().catch(() => null);
          toast({
            title: "Esperá un momento",
            description: rlData?.error || "Ya enviamos un enlace recientemente. Intentá en unos minutos.",
            variant: "destructive",
          });
          return;
        }
        const apiData = await apiRes.json().catch(() => null);
        if (apiRes.ok && apiData?.ok) {
          toast({
            title: "Correo Enviado",
            description: "Revisa tu bandeja de entrada para restablecer tu contraseña.",
          });
          return;
        }
      }

      await sendPasswordResetEmail(auth, email, {
        url: `${window.location.origin}/auth/action`,
        handleCodeInApp: true,
      });
      toast({
        title: "Correo Enviado",
        description: "Revisa tu bandeja de entrada para restablecer tu contraseña.",
      });
    } catch {
      toast({
        title: "Error",
        description: "No se pudo enviar el correo. Verifica que el email sea correcto.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Recuperar Contraseña</DialogTitle>
        <DialogDescription>
          Ingresa tu correo electrónico y te enviaremos un enlace para que puedas restablecer tu contraseña.
        </DialogDescription>
      </DialogHeader>
      <div className="py-4 space-y-2">
        <Label htmlFor="reset-email">Email</Label>
        <Input
          id="reset-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="tu@email.com"
        />
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="outline">Cancelar</Button>
        </DialogClose>
        <Button onClick={handlePasswordReset} disabled={isLoading}>
          {isLoading ? <Loader2 className="animate-spin" /> : "Enviar Correo"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function AuthPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const { login: authLogin, securityPolicies } = useAuth();

  const defaultTab = searchParams.get("verified")
    ? "login"
    : searchParams.get("mode") || "login";
  const reason = searchParams.get("reason");

  const [activeTab, setActiveTab] = useState(defaultTab);
  const [prefillIdentifier, setPrefillIdentifier] = useState(searchParams.get("email") || "");
  const [registrationSuccess, setRegistrationSuccess] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleProfileOpen, setGoogleProfileOpen] = useState(false);
  const [pendingGoogleUser, setPendingGoogleUser] = useState<FirebaseAuthUser | null>(null);

  // Vali funny interactive & password-privacy state
  const [valiField, setValiField] = useState<ValiAuthField>("idle");
  const [valiInputLength, setValiInputLength] = useState(0);
  const [valiShowPassword, setValiShowPassword] = useState(false);
  const [valiJustHidPassword, setValiJustHidPassword] = useState(false);
  const [valiPrivacyCycle, setValiPrivacyCycle] = useState(0);
  const [valiStatusPulse, setValiStatusPulse] = useState<ValiAuthStatusPulse | null>(null);
  const relievedTimerRef = React.useRef<number | null>(null);

  const handleValiStatus = React.useCallback((type: "error" | "success") => {
    setValiStatusPulse((prev) => ({ type, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const handleValiFieldChange = React.useCallback((field: ValiAuthField, length = 0) => {
    setValiField(field);
    setValiInputLength(length);
  }, []);

  const handleValiPasswordReveal = React.useCallback((revealed: boolean) => {
    if (relievedTimerRef.current) {
      window.clearTimeout(relievedTimerRef.current);
      relievedTimerRef.current = null;
    }
    if (revealed) {
      setValiShowPassword(true);
      setValiJustHidPassword(false);
      setValiPrivacyCycle((c) => c + 1);
    } else {
      setValiShowPassword(false);
      setValiJustHidPassword(true);
      relievedTimerRef.current = window.setTimeout(() => {
        setValiJustHidPassword(false);
      }, 3400);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (relievedTimerRef.current) window.clearTimeout(relievedTimerRef.current);
    };
  }, []);

  // 2FA challenge state
  const [pending2FA, setPending2FA] = useState<PendingTwoFactorChallenge | null>(null);
  const [active2FAMethod, setActive2FAMethod] = useState<TwoFactorMethod>("totp");
  const [totpInput, setTotpInput] = useState("");
  const [isVerifying2FA, setIsVerifying2FA] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpSentTarget, setOtpSentTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!pending2FA) return;
    const tf = pending2FA.user.twoFactor;
    const preferred = getDefaultTwoFactorMethod(tf);
    setActive2FAMethod(preferred || "backup");
    setTotpInput("");
    setOtpSentTarget(null);
  }, [pending2FA]);

  const handleExistingUser = (email: string) => {
    setPrefillIdentifier(email);
  };

  const completeTwoFactorLogin = async (
    methodLabel: string,
    updatedTwoFactor?: Employee["twoFactor"]
  ) => {
    if (!pending2FA) return;

    if (updatedTwoFactor) {
      saveAccountTwoFactorConfig({
        collectionName: pending2FA.collectionName,
        userId: pending2FA.user.id,
        twoFactor: { ...updatedTwoFactor, lastVerifiedAt: new Date().toISOString() },
        syncSiblingCollections: true,
      }).catch(() => {});
    }

    saveDocument(
      pending2FA.collectionName,
      { lastLoginAt: new Date().toISOString() },
      pending2FA.user.id
    ).catch(() => {});

    await recordSecurityEvent({
      role: pending2FA.primaryRole,
      actorId: pending2FA.user.id,
      actorName: (pending2FA.user as any).name || (pending2FA.user as any).fullName,
      actorEmail: (pending2FA.user as any).email,
      action: "2fa_verified",
      detail: `Verificación 2FA completada (${methodLabel}).`,
      severity: "info",
    });

    authLogin(pending2FA.user, pending2FA.firebaseUser, pending2FA.availableRoles);
    toast({
      title: "Identidad verificada",
      description: `¡Bienvenido/a! Acceso protegido con ${methodLabel}.`,
    });

    const role = pending2FA.primaryRole;
    setPending2FA(null);
    setTotpInput("");
    setOtpSentTarget(null);
    if (role === "admin") router.push("/admin/dashboard");
    else if (role === "employee") router.push("/employee/dashboard");
    else router.push("/");
  };

  const recordFailed2FA = async (detail: string) => {
    if (!pending2FA) return;
    await recordSecurityEvent({
      role: pending2FA.primaryRole,
      actorId: pending2FA.user.id,
      actorName: (pending2FA.user as any).name || (pending2FA.user as any).fullName,
      actorEmail: (pending2FA.user as any).email,
      action: "2fa_failed",
      detail,
      severity: "warning",
    });
  };

  const handleVerifyPasskey = async () => {
    if (!pending2FA) return;
    setIsVerifying2FA(true);
    try {
      const idToken = await pending2FA.firebaseUser.getIdToken();
      const optRes = await fetch("/api/security/webauthn", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: "auth_options",
          collectionName: pending2FA.collectionName,
        }),
      });
      const optData = await optRes.json();
      if (!optRes.ok || !optData.ok) {
        throw new Error(optData.error || "No se pudo iniciar la verificación con Passkey.");
      }

      const assertion = await authenticateBrowserPasskey(optData.options);

      const verRes = await fetch("/api/security/webauthn", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: "auth_verify",
          collectionName: pending2FA.collectionName,
          ...assertion,
        }),
      });
      const verData = await verRes.json();
      if (!verRes.ok || !verData.valid) {
        await recordFailed2FA("Verificación con Passkey rechazada.");
        throw new Error(verData.error || "La verificación con llave de seguridad falló.");
      }

      await completeTwoFactorLogin(`Passkey (${verData.label || "biometría"})`);
    } catch (err: any) {
      const msg =
        err?.name === "NotAllowedError"
          ? "Verificación biométrica cancelada. Podés reintentar o elegir otro método."
          : err?.message || "No se pudo verificar con tu Passkey.";
      toast({ title: "No se verificó la Passkey", description: msg, variant: "destructive" });
    } finally {
      setIsVerifying2FA(false);
    }
  };

  const handleSendLoginOtp = async (channel: "email" | "whatsapp") => {
    if (!pending2FA) return;
    const tf = pending2FA.user.twoFactor;
    setOtpSending(true);
    try {
      const idToken = await pending2FA.firebaseUser.getIdToken();
      const res = await fetch("/api/security/otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(
          channel === "email"
            ? { action: "send_email", purpose: "login" }
            : { action: "send_whatsapp", phone: tf?.whatsappPhone || "" }
        ),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "No pudimos enviar el código.");
      }
      setOtpSentTarget(data.targetMasked || (channel === "email" ? "tu correo" : "tu WhatsApp"));
      toast({
        title: channel === "email" ? "Código enviado al correo" : "Código enviado por WhatsApp",
        description: `Enviamos un código de 6 dígitos a ${data.targetMasked}.`,
      });
    } catch (err: any) {
      toast({ title: "Error al enviar código", description: err.message, variant: "destructive" });
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyTwoFactor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pending2FA) return;
    const tf = pending2FA.user.twoFactor;
    if (!tf) return;

    setIsVerifying2FA(true);
    try {
      if (active2FAMethod === "email" || active2FAMethod === "whatsapp") {
        const idToken = await pending2FA.firebaseUser.getIdToken();
        const res = await fetch("/api/security/otp", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            action: "verify",
            channel: active2FAMethod,
            code: totpInput.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.valid) {
          await recordFailed2FA(`Código 2FA (${active2FAMethod}) inválido durante inicio de sesión.`);
          toast({
            title: "Código inválido",
            description: data.error || "Verificá el código recibido e intentá nuevamente.",
            variant: "destructive",
          });
          setIsVerifying2FA(false);
          return;
        }
        await completeTwoFactorLogin(
          active2FAMethod === "email" ? "código por correo" : "código por WhatsApp"
        );
        return;
      }

      // TOTP or Backup Recovery Code (verified strictly against server-side 2FA vault)
      const idToken = await pending2FA.firebaseUser.getIdToken();
      const res = await fetch("/api/security/totp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: "verify",
          purpose: "login",
          code: totpInput.trim(),
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.valid) {
        await recordFailed2FA("Código 2FA inválido durante inicio de sesión.");
        toast({
          title: "Código inválido",
          description:
            data.error ||
            (active2FAMethod === "backup"
              ? "Ese código de recuperación no es válido o ya fue utilizado."
              : "Revisá tu app autenticadora o probá con otro método."),
          variant: "destructive",
        });
        setIsVerifying2FA(false);
        return;
      }

      if (data.method === "backup") {
        const remaining = typeof data.backupCodesRemaining === "number" ? data.backupCodesRemaining : 0;
        await completeTwoFactorLogin("código de recuperación", {
          ...tf,
          secret: "",
          backupCodeHashes: [],
          hasBackupCodes: remaining > 0,
          backupCodesRemaining: remaining,
        });
      } else {
        await completeTwoFactorLogin("app autenticadora");
      }
    } catch {
      toast({
        title: "Error de verificación",
        description: "No se pudo verificar el código. Intentá de nuevo.",
        variant: "destructive",
      });
    } finally {
      setIsVerifying2FA(false);
    }
  };

  const handleCancelTwoFactor = async () => {
    setPending2FA(null);
    setTotpInput("");
    setOtpSentTarget(null);
    await signOut(auth).catch(() => {});
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    try {
      const { isNewUser, firebaseUser, firestoreProfile, availableRoles } = await signInWithGoogle();
      if (isNewUser || !firestoreProfile) {
        if (!securityPolicies.clients.allowSelfRegistration) {
          await signOut(auth);
          toast({
            title: "Registro deshabilitado",
            description: "El registro público de cuentas está pausado actualmente.",
            variant: "destructive",
          });
          setGoogleLoading(false);
          return;
        }
        setPendingGoogleUser(firebaseUser);
        setGoogleProfileOpen(true);
      } else {
        const primaryRole: UserRole = availableRoles.includes("admin")
          ? "admin"
          : availableRoles.includes("employee")
          ? "employee"
          : "client";

        const latestGeneralSettings = await getDocumentById<GeneralSettings>("settings", "general", {
          forceRefresh: true,
        }).catch(() => null);
        const effectivePolicies = latestGeneralSettings?.securityPolicies
          ? normalizeSecurityPolicies(latestGeneralSettings.securityPolicies)
          : securityPolicies;

        if (primaryRole === "admin" && effectivePolicies.admin.blockGoogleLoginForAdmin) {
          await signOut(auth);
          toast({
            title: "Acceso Google bloqueado para Admin",
            description:
              "Por política de seguridad, el administrador debe ingresar con email y contraseña.",
            variant: "destructive",
          });
          setGoogleLoading(false);
          return;
        }

        const tf = (firestoreProfile as Employee | Passenger).twoFactor;
        if (
          shouldRequireTwoFactorAtLogin({
            role: primaryRole,
            twoFactor: tf,
            policies: effectivePolicies,
          })
        ) {
          const collectionName =
            primaryRole === "admin"
              ? "admin"
              : primaryRole === "employee"
              ? "employees"
              : "passengers";
          setPending2FA({
            user: firestoreProfile,
            firebaseUser,
            availableRoles: availableRoles as UserRole[],
            primaryRole,
            collectionName,
          });
          setGoogleLoading(false);
          return;
        }

        authLogin(firestoreProfile, firebaseUser, availableRoles as any[]);
        toast({ title: "¡Bienvenido/a!", description: "Iniciaste sesión con Google." });
        if (availableRoles.includes("admin")) router.push("/admin/dashboard");
        else if (availableRoles.includes("employee")) router.push("/employee/dashboard");
        else router.push("/");
      }
    } catch (error: any) {
      if (
        error.code !== "auth/popup-closed-by-user" &&
        error.code !== "auth/cancelled-popup-request"
      ) {
        toast({
          title: "Error con Google",
          description: "No se pudo iniciar sesión con Google. Intentá de nuevo.",
          variant: "destructive",
        });
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGoogleProfileComplete = () => {
    setGoogleProfileOpen(false);
    setPendingGoogleUser(null);
    toast({ title: "¡Cuenta creada!", description: "¡Bienvenido/a a YO TE LLEVO!" });
    router.push("/");
  };

  const handleGoogleProfileCancel = async () => {
    setGoogleProfileOpen(false);
    await signOut(auth);
    setPendingGoogleUser(null);
  };

  // 2FA Verification Step Screen (Multi-method: Passkey, TOTP, Email, WhatsApp, Recovery)
  if (pending2FA) {
    const tf = pending2FA.user.twoFactor;
    const primaryMethods = getActiveTwoFactorMethods(tf);
    const hasBackupCodes = Boolean(
      tf?.hasBackupCodes ||
        (typeof tf?.backupCodesRemaining === "number" && tf.backupCodesRemaining > 0) ||
        (tf?.backupCodeHashes && tf.backupCodeHashes.length > 0)
    );
    const availableOptions: TwoFactorMethod[] = [
      ...primaryMethods,
      ...(hasBackupCodes ? (["backup"] as const) : []),
    ];

    const methodMeta: Record<
      TwoFactorMethod,
      { short: string; title: string; desc: string; icon: React.ElementType }
    > = {
      passkey: {
        short: "Passkey",
        title: "Verificá con tu dispositivo",
        desc: "Confirmá tu identidad con huella digital, Face ID, Windows Hello o llave USB.",
        icon: Fingerprint,
      },
      totp: {
        short: "App",
        title: "Código de tu App Autenticadora",
        desc: "Ingresá el código de 6 dígitos de Google Authenticator, Authy o Microsoft Authenticator.",
        icon: Smartphone,
      },
      email: {
        short: "Correo",
        title: "Código por Correo Electrónico",
        desc: "Te enviamos un código de 6 dígitos de un solo uso a tu correo registrado.",
        icon: Mail,
      },
      whatsapp: {
        short: "WhatsApp",
        title: "Código por WhatsApp Oficial",
        desc: "Te enviamos un código temporal de 6 dígitos a tu número de WhatsApp verificado.",
        icon: MessageSquare,
      },
      backup: {
        short: "Respaldo",
        title: "Código de Recuperación",
        desc: "Ingresá uno de tus códigos de emergencia de un solo uso (formato ABCD-1234).",
        icon: Key,
      },
    };

    const currentMeta = methodMeta[active2FAMethod] || methodMeta.totp;
    const ActiveIcon = currentMeta.icon;

    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-muted/40 p-4">
        <div className="w-full max-w-md">
          <Card className="shadow-2xl">
            <CardHeader className="text-center space-y-2 pb-4">
              <div className="mx-auto w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                <ActiveIcon className="w-6 h-6" />
              </div>
              <CardTitle className="text-xl">{currentMeta.title}</CardTitle>
              <CardDescription>{currentMeta.desc}</CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {availableOptions.length > 1 && (
                <div className="flex flex-wrap justify-center gap-1.5 pb-1">
                  {availableOptions.map((m) => {
                    const meta = methodMeta[m];
                    const Icon = meta.icon;
                    const active = active2FAMethod === m;
                    return (
                      <Button
                        key={m}
                        type="button"
                        size="sm"
                        variant={active ? "default" : "outline"}
                        className="h-8 text-xs px-2.5"
                        disabled={isVerifying2FA || otpSending}
                        onClick={() => {
                          setActive2FAMethod(m);
                          setTotpInput("");
                          setOtpSentTarget(null);
                        }}
                      >
                        <Icon className="w-3.5 h-3.5 mr-1" />
                        {meta.short}
                      </Button>
                    );
                  })}
                </div>
              )}

              {active2FAMethod === "passkey" ? (
                <div className="space-y-3 pt-1">
                  <Button
                    type="button"
                    className="w-full h-12 text-base"
                    onClick={handleVerifyPasskey}
                    disabled={isVerifying2FA}
                  >
                    {isVerifying2FA ? (
                      <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                    ) : (
                      <Fingerprint className="mr-2 h-5 w-5" />
                    )}
                    Verificar con Huella / Face ID / Llave
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full"
                    onClick={handleCancelTwoFactor}
                    disabled={isVerifying2FA}
                  >
                    Cancelar y volver
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleVerifyTwoFactor} className="space-y-4">
                  {(active2FAMethod === "email" || active2FAMethod === "whatsapp") && (
                    <div className="space-y-2">
                      <Button
                        type="button"
                        variant={otpSentTarget ? "outline" : "secondary"}
                        className="w-full"
                        onClick={() => handleSendLoginOtp(active2FAMethod)}
                        disabled={otpSending || isVerifying2FA}
                      >
                        {otpSending ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : active2FAMethod === "email" ? (
                          <Mail className="mr-2 h-4 w-4" />
                        ) : (
                          <MessageSquare className="mr-2 h-4 w-4" />
                        )}
                        {otpSentTarget
                          ? "Reenviar código"
                          : active2FAMethod === "email"
                          ? "Enviar código a mi correo"
                          : "Enviar código por WhatsApp"}
                      </Button>
                      {otpSentTarget && (
                        <p className="text-xs text-center text-emerald-700 dark:text-emerald-400">
                          Código enviado a <strong className="font-mono">{otpSentTarget}</strong>.
                        </p>
                      )}
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="login-2fa-code">
                      {active2FAMethod === "backup"
                        ? "Código de recuperación"
                        : "Código de 6 dígitos"}
                    </Label>
                    <Input
                      id="login-2fa-code"
                      autoFocus
                      placeholder={active2FAMethod === "backup" ? "ABCD-1234" : "000000"}
                      value={totpInput}
                      onChange={(e) => setTotpInput(e.target.value)}
                      className="h-12 text-center text-lg font-mono tracking-[0.25em]"
                      required
                    />
                  </div>
                  <Button
                    type="submit"
                    className="w-full h-11"
                    disabled={isVerifying2FA || totpInput.trim().length < 6}
                  >
                    {isVerifying2FA ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <ShieldCheck className="mr-2 h-4 w-4" />
                    )}
                    Verificar e Ingresar
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full"
                    onClick={handleCancelTwoFactor}
                    disabled={isVerifying2FA}
                  >
                    Cancelar y volver
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (registrationSuccess) {
    return (
      <div className="min-h-screen grid lg:grid-cols-2 bg-background">
        <aside className="hidden lg:flex relative overflow-hidden flex-col justify-between p-12 text-white bg-slate-950">
          <img
            src="/api/assets/travel/about-travelers.jpg"
            alt="Viajeros disfrutando su próxima aventura con YO TE LLEVO"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-br from-slate-950/90 via-slate-950/75 to-slate-900/70" />
          <div className="relative z-10">
            <Logo inverted />
          </div>
          <div className="relative z-10 flex flex-col items-center text-center gap-4 my-auto">
            <div className="h-36 w-36 rounded-full border-2 border-emerald-300 bg-gradient-to-b from-emerald-100 via-teal-50 to-sky-100 flex items-end justify-center pb-1.5 shadow-2xl">
              <ValiMascotSvg size={130} mood="celebrating" hop />
            </div>
            <h2 className="text-3xl font-headline font-bold text-balance max-w-sm">
              ¡Tu valija ya tiene etiqueta!
            </h2>
            <p className="text-sm text-white/80 max-w-sm leading-relaxed">
              Apenas confirmes tu correo, vas a poder reservar salidas, seguir tus pagos y acceder a tus vouchers.
            </p>
          </div>
          <div className="relative z-10 text-xs text-white/60">
            YO TE LLEVO · Salidas grupales acompañadas
          </div>
        </aside>

        <div className="flex flex-col items-center justify-center p-6 sm:p-10">
          <div className="w-full max-w-md space-y-6 text-center">
            <div className="flex justify-start">
              <Button variant="ghost" onClick={() => router.push("/")} className="px-2">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Volver al inicio
              </Button>
            </div>
            <div className="mx-auto w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
              <MailCheck className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h1 className="text-3xl font-headline font-bold tracking-tight">¡Último paso!</h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Te enviamos un correo electrónico de confirmación. Tocá el enlace en tu bandeja de entrada para activar tu cuenta y empezar a viajar.
              </p>
            </div>
            <p className="text-xs text-muted-foreground border-t border-border/70 pt-4">
              Si no lo ves en unos minutos, revisá tu carpeta de correo no deseado o promociones.
            </p>
            <Button
              className="w-full h-12 rounded-xl text-sm font-semibold"
              onClick={() => {
                setActiveTab("login");
                setRegistrationSuccess(false);
              }}
            >
              Volver a iniciar sesión
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const isRegisterTab = activeTab === "register";

  const handleSwitchTab = (nextTab: string) => {
    setActiveTab(nextTab);
    setValiShowPassword(false);
    setValiJustHidPassword(false);
    setValiField("idle");
    setValiInputLength(0);
  };

  return (
    <>
      <GoogleProfileDialog
        open={googleProfileOpen}
        firebaseUser={pendingGoogleUser}
        onComplete={handleGoogleProfileComplete}
        onCancel={handleGoogleProfileCancel}
      />
      <Dialog>
        <div className="min-h-screen bg-background grid lg:grid-cols-[1.05fr_1fr]">
          {/* LEFT EDITORIAL SCENIC COLUMN — STICKY SIDE VALI THAT GLIDES & SPINS WITH PAGE SCROLL */}
          <aside
            data-vali-sticky-sidebar="true"
            className="hidden lg:flex lg:sticky lg:top-0 lg:h-screen relative overflow-hidden flex-col justify-between p-10 xl:p-12 text-white bg-slate-950 border-r border-border/40"
          >
            {/* Cross-fading local travel photography */}
            <img
              src="/api/assets/travel/hero-horizon.jpg"
              alt="Paisaje patagónico al atardecer"
              referrerPolicy="no-referrer"
              className={cn(
                "absolute inset-0 h-full w-full object-cover transition-opacity duration-700",
                isRegisterTab ? "opacity-0" : "opacity-60"
              )}
            />
            <img
              src="/api/assets/travel/about-travelers.jpg"
              alt="Grupo de viajeros descubriendo nuevos destinos"
              referrerPolicy="no-referrer"
              className={cn(
                "absolute inset-0 h-full w-full object-cover transition-opacity duration-700",
                isRegisterTab ? "opacity-60" : "opacity-0"
              )}
            />
            <div className="absolute inset-0 bg-gradient-to-br from-slate-950/90 via-slate-950/75 to-slate-900/65" />

            {/* Top bar: Brand + Return */}
            <div className="relative z-10 flex items-center justify-between gap-4">
              <Logo inverted />
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-white/80 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Volver al inicio</span>
              </Link>
            </div>

            {/* Center: Editorial copy + Scroll-tracking Sticky Vali Stage */}
            <div className="relative z-10 flex flex-col items-center text-center gap-6 my-auto py-4">
              <div className="space-y-2 max-w-md">
                <h2 className="text-3xl xl:text-4xl font-headline font-bold tracking-tight text-balance text-white">
                  {isRegisterTab
                    ? "Creá tu pasaporte de viajero"
                    : "Tu próximo viaje te está esperando"}
                </h2>
                <p className="text-sm text-white/75 leading-relaxed">
                  {isRegisterTab
                    ? "Armá tu cuenta en menos de un minuto para reservar lugares, elegir butacas y seguir tus viajes."
                    : "Ingresá para ver tus reservas activas, próximos recorridos y beneficios exclusivos."}
                </p>
              </div>

              <ValiAuthBuddy
                variant="sidebar"
                tab={isRegisterTab ? "register" : "login"}
                activeField={valiField}
                showPassword={valiShowPassword}
                justHidPassword={valiJustHidPassword}
                inputLength={valiInputLength}
                privacyCycle={valiPrivacyCycle}
                statusPulse={valiStatusPulse}
              />
            </div>

            {/* Bottom: Clean numbered highlights (no pills, no decorative dots) */}
            <div className="relative z-10 grid grid-cols-3 gap-4 border-t border-white/15 pt-5 text-left">
              <div>
                <p className="text-xs font-semibold text-white/60 tabular-nums">01.</p>
                <p className="text-xs font-medium text-white/90 mt-0.5 leading-snug">
                  Reservas y cuotas online
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-white/60 tabular-nums">02.</p>
                <p className="text-xs font-medium text-white/90 mt-0.5 leading-snug">
                  Salidas grupales acompañadas
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-white/60 tabular-nums">03.</p>
                <p className="text-xs font-medium text-white/90 mt-0.5 leading-snug">
                  Tus vouchers siempre a mano
                </p>
              </div>
            </div>
          </aside>

          {/* RIGHT AUTH WORKSPACE COLUMN */}
          <div className="flex flex-col min-h-screen bg-background">
            {/* Mobile top navigation (< lg) */}
            <header className="lg:hidden flex items-center justify-between gap-4 px-5 pt-4 pb-2">
              <Logo />
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Inicio</span>
              </Link>
            </header>

            {/* Mobile compact sticky Vali dock (< lg) — stays visible while scrolling to password! */}
            <div
              data-vali-sticky-mobile="true"
              className="lg:hidden sticky top-2 z-30 px-4 pt-1.5 pb-1"
            >
              <ValiAuthBuddy
                variant="compact"
                tab={isRegisterTab ? "register" : "login"}
                activeField={valiField}
                showPassword={valiShowPassword}
                justHidPassword={valiJustHidPassword}
                inputLength={valiInputLength}
                privacyCycle={valiPrivacyCycle}
                statusPulse={valiStatusPulse}
              />
            </div>

            {/* Form Workspace */}
            <main className="flex-1 flex flex-col justify-center w-full max-w-md mx-auto px-5 py-6 sm:px-8 lg:px-10 lg:py-12">
              <div className="space-y-6">
                <div className="space-y-1.5">
                  <h1 className="text-2xl sm:text-3xl font-headline font-bold tracking-tight text-foreground">
                    {isRegisterTab ? "Crear cuenta" : "Bienvenido de vuelta"}
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    {isRegisterTab
                      ? "Completá tus datos para empezar a viajar con YO TE LLEVO."
                      : "Ingresá con tu cuenta para gestionar tus reservas y destinos."}
                  </p>
                </div>

                {reason === "inactivity" && (
                  <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                    Tu sesión se cerró automáticamente por inactividad para proteger tu cuenta.
                  </div>
                )}
                {reason === "force_logout" && (
                  <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                    Se solicitó un cierre de sesiones por seguridad. Volvé a iniciar sesión.
                  </div>
                )}

                <Tabs
                  value={activeTab}
                  onValueChange={handleSwitchTab}
                  className="w-full space-y-5"
                >
                  <TabsList className="grid w-full grid-cols-2 h-11 p-1 rounded-xl bg-muted/80">
                    <TabsTrigger
                      value="login"
                      className="rounded-lg text-sm font-medium whitespace-nowrap"
                    >
                      Iniciar Sesión
                    </TabsTrigger>
                    <TabsTrigger
                      value="register"
                      className="rounded-lg text-sm font-medium whitespace-nowrap"
                    >
                      Registro
                    </TabsTrigger>
                  </TabsList>

                  {securityPolicies.clients.allowGoogleAuth && (
                    <div className="space-y-4">
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full h-12 rounded-xl gap-2.5 font-medium bg-card hover:bg-muted/60 border-border/80 text-foreground hover:text-foreground"
                        onClick={handleGoogleSignIn}
                        disabled={googleLoading}
                      >
                        {googleLoading ? (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        ) : (
                          GOOGLE_ICON
                        )}
                        <span>Continuar con Google</span>
                      </Button>
                      <div className="relative flex items-center gap-3">
                        <div className="flex-1 border-t border-border" />
                        <span className="text-xs text-muted-foreground whitespace-nowrap">
                          o continuá con tus datos
                        </span>
                        <div className="flex-1 border-t border-border" />
                      </div>
                    </div>
                  )}

                  <TabsContent value="login" className="mt-0 space-y-4">
                    <UnifiedLoginForm
                      prefillIdentifier={prefillIdentifier}
                      policies={securityPolicies}
                      onValiFieldChange={handleValiFieldChange}
                      onValiPasswordReveal={handleValiPasswordReveal}
                      onValiStatus={handleValiStatus}
                      onRequireTwoFactor={(challenge) => {
                        setTotpInput("");
                        setPending2FA(challenge);
                      }}
                      forgotPasswordSlot={
                        <DialogTrigger asChild>
                          <button
                            type="button"
                            className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
                          >
                            ¿Olvidaste tu contraseña?
                          </button>
                        </DialogTrigger>
                      }
                    />
                  </TabsContent>

                  <TabsContent value="register" className="mt-0">
                    <PassengerRegisterForm
                      onExistingUser={handleExistingUser}
                      setActiveTab={handleSwitchTab}
                      setRegistrationSuccess={setRegistrationSuccess}
                      policies={securityPolicies}
                      onValiFieldChange={handleValiFieldChange}
                      onValiPasswordReveal={handleValiPasswordReveal}
                      onValiStatus={handleValiStatus}
                    />
                  </TabsContent>
                </Tabs>

                {/* Direct switch prompt + legal footer */}
                <div className="space-y-4 pt-2 border-t border-border/70 text-center">
                  <p className="text-sm text-muted-foreground">
                    {isRegisterTab ? "¿Ya tenés cuenta?" : "¿Todavía no tenés cuenta?"}{" "}
                    <button
                      type="button"
                      onClick={() => handleSwitchTab(isRegisterTab ? "login" : "register")}
                      className="font-semibold text-primary hover:underline"
                    >
                      {isRegisterTab ? "Iniciá sesión" : "Registrate ahora"}
                    </button>
                  </p>

                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Al continuar, aceptás nuestros{" "}
                    <Link href="/terms" className="text-foreground/80 hover:text-primary underline underline-offset-2">
                      Términos
                    </Link>
                    ,{" "}
                    <Link href="/privacy" className="text-foreground/80 hover:text-primary underline underline-offset-2">
                      Privacidad
                    </Link>{" "}
                    y{" "}
                    <Link href="/cookies" className="text-foreground/80 hover:text-primary underline underline-offset-2">
                      Cookies
                    </Link>
                    .
                  </p>
                </div>
              </div>
            </main>
          </div>
        </div>
        <ForgotPasswordDialog />
      </Dialog>
    </>
  );
}

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-screen">
          <Loader2 className="w-12 h-12 animate-spin text-primary" />
        </div>
      }
    >
      <AuthPageContent />
    </Suspense>
  );
}

"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, KeyRound, Loader2, Lock, ShieldCheck } from "lucide-react";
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
import { useAuth } from "@/components/auth/auth-provider";
import {
  isSecretDevShortcut,
  setInMemoryDevSession,
} from "@/lib/dev-panel-shortcut";

type AuthMode = "checking" | "setup" | "verify";

/**
 * Hidden programmer entry mounted strictly inside Admin Settings (/admin/dashboard/settings).
 * - Renders NOTHING in the DOM until the user presses Ctrl + Alt + Shift + B simultaneously.
 * - Adapts its subtle tonal hue dynamically to the active theme via CSS color-mix().
 * - Resets automatically on page reload or unmount (leaving Settings).
 * - First click prompts creating a password (hashed server-side with scrypt);
 *   subsequent clicks verify that password server-side and grant an in-memory session token.
 */
export function SecretDevTrigger() {
  const router = useRouter();
  const { firebaseUser } = useAuth();

  // Ephemeral React state ONLY — never saved in localStorage/sessionStorage
  const [revealed, setRevealed] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [mode, setMode] = useState<AuthMode>("checking");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Listen ONLY while mounted on the Admin Settings route
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isSecretDevShortcut(event)) {
        event.preventDefault();
        event.stopPropagation();
        setRevealed(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
    };
  }, []);

  const resetForm = useCallback(() => {
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setErrorMsg(null);
    setSubmitting(false);
  }, []);

  const openSecretAuthDialog = useCallback(async () => {
    if (!revealed) return;
    resetForm();
    setMode("checking");
    setDialogOpen(true);

    try {
      const idToken = firebaseUser ? await firebaseUser.getIdToken() : null;
      if (!idToken) {
        setErrorMsg("Necesitás una sesión activa de administrador con conexión para validar el acceso.");
        setMode("verify");
        return;
      }

      const res = await fetch("/api/dev-panel/auth", {
        method: "GET",
        headers: { Authorization: `Bearer ${idToken}` },
        cache: "no-store",
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErrorMsg(data.error || "No se pudo verificar el estado de acceso.");
        setMode("verify");
        return;
      }

      const data = await res.json();
      setMode(data.configured ? "verify" : "setup");
    } catch {
      setErrorMsg("No se pudo conectar con el servidor de verificación.");
      setMode("verify");
    }
  }, [revealed, firebaseUser, resetForm]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || mode === "checking") return;
    setErrorMsg(null);

    if (mode === "setup") {
      if (password.length < 8) {
        setErrorMsg("La contraseña debe tener al menos 8 caracteres.");
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg("Las contraseñas no coinciden.");
        return;
      }
    } else if (!password) {
      setErrorMsg("Ingresá tu contraseña.");
      return;
    }

    setSubmitting(true);
    try {
      const idToken = firebaseUser ? await firebaseUser.getIdToken() : null;
      if (!idToken) {
        setErrorMsg("Sesión de administrador no disponible.");
        setSubmitting(false);
        return;
      }

      const res = await fetch("/api/dev-panel/auth", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(
          mode === "setup"
            ? { action: "setup", password, confirmPassword }
            : { action: "verify", password }
        ),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (data.needsSetup) {
          setMode("setup");
          setErrorMsg("Todavía no hay una contraseña creada. Definí una nueva clave.");
        } else {
          setErrorMsg(data.error || "No se pudo validar la contraseña.");
        }
        setSubmitting(false);
        return;
      }

      if (typeof data.sessionToken === "string" && data.sessionToken) {
        setInMemoryDevSession(data.sessionToken, Number(data.expiresAt) || Date.now() + 3600_000);
        setDialogOpen(false);
        setRevealed(false);
        resetForm();
        router.push("/dev/panel");
        return;
      }

      setErrorMsg("Respuesta inesperada del servidor.");
    } catch {
      setErrorMsg("Error de red al validar acceso.");
    } finally {
      setSubmitting(false);
    }
  };

  // Strict requirement: button does not exist in DOM until Ctrl + Alt + Shift + B is pressed
  if (!revealed) {
    return null;
  }

  return (
    <>
      <div className="flex justify-end pt-3 pr-0.5 select-none">
        <button
          type="button"
          onClick={openSecretAuthDialog}
          tabIndex={-1}
          aria-label="Acción reservada"
          className="ytl-chameleon-trigger w-7 h-7 rounded-md flex items-center justify-center cursor-default focus:outline-none"
        >
          <span className="ytl-chameleon-trigger-dot w-1.5 h-1.5 rounded-full" />
        </button>
      </div>

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) {
            resetForm();
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              {mode === "setup" ? (
                <KeyRound className="w-4 h-4 text-primary" />
              ) : (
                <Lock className="w-4 h-4 text-primary" />
              )}
              {mode === "setup"
                ? "Crear clave de programador"
                : "Acceso de programador"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {mode === "checking"
                ? "Verificando estado de credenciales..."
                : mode === "setup"
                ? "Primera vez: definí tu contraseña personal (mínimo 8 caracteres). Se guarda cifrada y la vas a usar en los próximos ingresos."
                : "Ingresá tu contraseña de programador para abrir la consola de diagnóstico."}
            </DialogDescription>
          </DialogHeader>

          {mode === "checking" ? (
            <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
              <span>Consultando bóveda de acceso...</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3 py-1">
              <div className="space-y-1.5">
                <Label htmlFor="dev-vault-pass" className="text-xs">
                  {mode === "setup" ? "Nueva contraseña" : "Contraseña"}
                </Label>
                <div className="relative">
                  <Input
                    id="dev-vault-pass"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder={
                      mode === "setup" ? "Mínimo 8 caracteres" : "Tu clave secreta"
                    }
                    autoComplete={mode === "setup" ? "new-password" : "current-password"}
                    autoFocus
                    className={errorMsg ? "pr-9 border-destructive" : "pr-9"}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute inset-y-0 right-0 px-2.5 text-muted-foreground hover:text-foreground"
                    aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {mode === "setup" && (
                <div className="space-y-1.5">
                  <Label htmlFor="dev-vault-pass-confirm" className="text-xs">
                    Confirmar contraseña
                  </Label>
                  <Input
                    id="dev-vault-pass-confirm"
                    type={showPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="Repetí la contraseña"
                    autoComplete="new-password"
                    className={errorMsg ? "border-destructive" : ""}
                  />
                </div>
              )}

              {errorMsg && (
                <p className="text-xs text-destructive font-medium leading-snug">
                  {errorMsg}
                </p>
              )}

              <DialogFooter className="pt-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setDialogOpen(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" size="sm" disabled={submitting}>
                  {submitting ? (
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 mr-1.5" />
                  )}
                  {mode === "setup" ? "Guardar y entrar" : "Ingresar"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

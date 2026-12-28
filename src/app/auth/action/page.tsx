"use client";

import { useEffect, useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  applyActionCode,
  checkActionCode,
  verifyPasswordResetCode,
  confirmPasswordReset,
  sendPasswordResetEmail,
} from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { validatePassword } from '@/lib/firestore-services';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Loader2,
  CheckCircle2,
  AlertTriangle,
  MailCheck,
  KeyRound,
  ShieldCheck,
  Eye,
  EyeOff,
  ArrowRight,
  Compass,
  Ticket,
  Sparkles,
  Phone,
  Mail,
  Lock,
  RefreshCw,
  Check,
  HelpCircle,
} from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import type { GeneralSettings } from '@/lib/types';

type ActionMode = 'verifyEmail' | 'resetPassword' | 'recoverEmail' | 'unknown';
type ActionStatus =
  | 'loading'
  | 'ready_for_input'
  | 'submitting'
  | 'success'
  | 'already_verified'
  | 'error';

function PasswordRequirement({ met, label }: { met: boolean; label: string }) {
  return (
    <div
      className={cn(
        'flex items-center gap-2 text-xs transition-colors',
        met ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-muted-foreground'
      )}
    >
      <span
        className={cn(
          'w-4 h-4 rounded-full flex items-center justify-center shrink-0 border transition-colors',
          met
            ? 'bg-emerald-600 border-emerald-600 text-white'
            : 'border-border bg-muted/40 text-transparent'
        )}
      >
        <Check className="w-2.5 h-2.5" />
      </span>
      <span>{label}</span>
    </div>
  );
}

function ActionCenterContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const rawMode = searchParams.get('mode');
  const actionCode = searchParams.get('oobCode');
  const continueUrl = searchParams.get('continueUrl');

  const mode: ActionMode =
    rawMode === 'verifyEmail' || rawMode === 'resetPassword' || rawMode === 'recoverEmail'
      ? rawMode
      : 'unknown';

  const [status, setStatus] = useState<ActionStatus>('loading');
  const [email, setEmail] = useState<string | null>(searchParams.get('email'));
  const [errorDetail, setErrorDetail] = useState<string>('');
  const [countdown, setCountdown] = useState<number | null>(null);
  const [autoRedirectPaused, setAutoRedirectPaused] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [formError, setFormError] = useState('');

  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoverySent, setRecoverySent] = useState(false);
  const [isSendingRecovery, setIsSendingRecovery] = useState(false);

  const [settings, setSettings] = useState<GeneralSettings | null>(null);

  useEffect(() => {
    try {
      const cached = localStorage.getItem('ytl_general_settings');
      if (cached) setSettings(JSON.parse(cached));
    } catch {}
  }, []);

  useEffect(() => {
    if (!actionCode || mode === 'unknown') {
      setStatus('error');
      setErrorDetail(
        'El enlace está incompleto o no contiene un código de seguridad válido. Asegurate de abrir el botón o enlace completo desde tu correo electrónico.'
      );
      return;
    }

    let isMounted = true;

    const processAction = async () => {
      try {
        if (mode === 'verifyEmail') {
          const info = await checkActionCode(auth, actionCode);
          if (!isMounted) return;
          const userEmail = info.data.email || null;
          setEmail(userEmail);
          if (userEmail) setRecoveryEmail(userEmail);
          await applyActionCode(auth, actionCode);
          if (!isMounted) return;
          setStatus('success');
          setCountdown(8);
        } else if (mode === 'resetPassword') {
          const accountEmail = await verifyPasswordResetCode(auth, actionCode);
          if (!isMounted) return;
          setEmail(accountEmail || null);
          if (accountEmail) setRecoveryEmail(accountEmail);
          setStatus('ready_for_input');
        } else if (mode === 'recoverEmail') {
          const info = await checkActionCode(auth, actionCode);
          if (!isMounted) return;
          const restoredEmail = info.data.email || null;
          setEmail(restoredEmail);
          if (restoredEmail) setRecoveryEmail(restoredEmail);
          await applyActionCode(auth, actionCode);
          if (!isMounted) return;
          setStatus('success');
        }
      } catch (error: any) {
        if (!isMounted) return;
        if (mode === 'verifyEmail' && error?.code === 'auth/invalid-action-code') {
          try {
            const info = await checkActionCode(auth, actionCode);
            if (!isMounted) return;
            setEmail(info.data.email || null);
            setStatus('already_verified');
            return;
          } catch {}
        }
        setStatus('error');
        if (error?.code === 'auth/expired-action-code') {
          setErrorDetail(
            'Por tu seguridad, este enlace temporal ha expirado. Podés solicitar uno nuevo en segundos o iniciar sesión con tu cuenta.'
          );
        } else {
          setErrorDetail(
            'Este enlace de seguridad ya fue utilizado anteriormente o ha expirado. Si ya confirmaste tu correo, podés iniciar sesión directamente.'
          );
        }
      }
    };

    processAction();

    return () => {
      isMounted = false;
    };
  }, [actionCode, mode]);

  const targetRedirectUrl = (() => {
    if (
      continueUrl &&
      continueUrl.startsWith('/') &&
      !continueUrl.startsWith('//') &&
      !continueUrl.startsWith('/\\') &&
      !continueUrl.includes('\\')
    ) {
      return continueUrl;
    }
    if (mode === 'verifyEmail') {
      return `/login${email ? `?email=${encodeURIComponent(email)}&verified=true` : '?verified=true'}`;
    }
    return `/login${email ? `?email=${encodeURIComponent(email)}` : ''}`;
  })();

  useEffect(() => {
    if (countdown === null || autoRedirectPaused || status !== 'success') return;
    if (countdown <= 0) {
      router.push(targetRedirectUrl);
      return;
    }
    const timer = setTimeout(() => {
      setCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [countdown, autoRedirectPaused, status, router, targetRedirectUrl]);

  const hasMinLength = newPassword.length >= 8;
  const hasUppercase = /[A-Z]/.test(newPassword);
  const hasLowercase = /[a-z]/.test(newPassword);
  const hasNumber = /[0-9]/.test(newPassword);
  const hasSpecial = /[^A-Za-z0-9]/.test(newPassword);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const isPasswordValid =
    hasMinLength && hasUppercase && hasLowercase && hasNumber && hasSpecial && passwordsMatch;

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const validationErr = validatePassword(newPassword);
    if (validationErr) {
      setFormError(validationErr);
      return;
    }
    if (newPassword !== confirmPassword) {
      setFormError('Las contraseñas ingresadas no coinciden.');
      return;
    }
    if (!actionCode) return;

    setStatus('submitting');
    try {
      await confirmPasswordReset(auth, actionCode, newPassword);
      setStatus('success');
      setCountdown(8);
    } catch (error: any) {
      setStatus('ready_for_input');
      if (error?.code === 'auth/expired-action-code' || error?.code === 'auth/invalid-action-code') {
        setStatus('error');
        setErrorDetail(
          'El tiempo para usar este código expiró mientras completabas el formulario. Solicitá un nuevo enlace a continuación.'
        );
      } else {
        setFormError('No se pudo actualizar la contraseña. Verificá los datos e intentá nuevamente.');
      }
    }
  };

  const handleSendNewResetEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryEmail.trim()) return;
    setIsSendingRecovery(true);
    try {
      const apiRes = await fetch('/api/auth/password-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: recoveryEmail.trim() }),
      }).catch(() => null);

      if (apiRes && apiRes.ok) {
        const apiData = await apiRes.json().catch(() => null);
        if (apiData?.ok) {
          setRecoverySent(true);
          return;
        }
      }

      await sendPasswordResetEmail(auth, recoveryEmail.trim(), {
        url: `${window.location.origin}/auth/action`,
        handleCodeInApp: true,
      });
      setRecoverySent(true);
    } catch {
      setRecoverySent(true);
    } finally {
      setIsSendingRecovery(false);
    }
  };

  const whatsappRaw = settings?.mainWhatsappNumber || settings?.contact?.phone || '';
  const whatsappLink = whatsappRaw
    ? `https://wa.me/${whatsappRaw.replace(/\D/g, '')}?text=${encodeURIComponent(
        'Hola YO TE LLEVO, necesito ayuda con la verificación o acceso a mi cuenta.'
      )}`
    : null;

  const stepIndex =
    status === 'loading'
      ? 2
      : status === 'ready_for_input' || status === 'submitting'
      ? 2
      : status === 'success' || status === 'already_verified'
      ? 3
      : 2;

  return (
    <div className="min-h-screen bg-background flex flex-col justify-between">
      <header className="border-b border-border/70 bg-card/80 backdrop-blur-md">
        <div className="container max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Logo />
          <div className="flex items-center gap-4 text-xs sm:text-sm text-muted-foreground">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-foreground/80 font-medium">
              <ShieldCheck className="w-4 h-4 text-primary" />
              Centro de Seguridad de Pasajeros
            </span>
            <span className="hidden sm:inline text-border">·</span>
            <Link
              href="/"
              className="text-foreground hover:text-primary font-medium transition-colors whitespace-nowrap"
            >
              Ir al Inicio
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 container max-w-6xl mx-auto px-4 sm:px-6 py-8 md:py-14 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 flex flex-col">
            <div className="bg-card border border-border rounded-2xl shadow-sm p-6 sm:p-10 flex-1 flex flex-col justify-between space-y-8">
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    {mode === 'resetPassword'
                      ? 'Restablecimiento de Contraseña'
                      : mode === 'recoverEmail'
                      ? 'Recuperación de Correo Electrónico'
                      : 'Verificación Oficial de Cuenta'}
                  </span>
                  <span className="font-mono tabular-nums">Paso {stepIndex} de 3</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="h-1.5 rounded-full bg-primary" />
                  <div
                    className={cn(
                      'h-1.5 rounded-full transition-colors',
                      stepIndex >= 2 ? 'bg-primary' : 'bg-muted'
                    )}
                  />
                  <div
                    className={cn(
                      'h-1.5 rounded-full transition-colors',
                      stepIndex >= 3 ? 'bg-emerald-600' : 'bg-muted'
                    )}
                  />
                </div>
              </div>

              <div className="my-auto py-2">
                {status === 'loading' && (
                  <div className="space-y-6 py-6 text-center sm:text-left">
                    <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center mx-auto sm:mx-0">
                      <Loader2 className="w-8 h-8 text-primary animate-spin" />
                    </div>
                    <div className="space-y-2">
                      <h1 className="text-2xl sm:text-3xl font-headline text-foreground">
                        {mode === 'resetPassword'
                          ? 'Validando tu solicitud de seguridad...'
                          : 'Confirmando tu correo electrónico...'}
                      </h1>
                      <p className="text-muted-foreground text-sm sm:text-base leading-relaxed max-w-xl">
                        Estamos verificando la firma digital de tu enlace con nuestro servidor de
                        pasajeros. Esto toma solo un instante.
                      </p>
                    </div>
                  </div>
                )}

                {(status === 'ready_for_input' || status === 'submitting') &&
                  mode === 'resetPassword' && (
                    <form onSubmit={handlePasswordSubmit} className="space-y-6">
                      <div className="space-y-2">
                        <div className="w-12 h-12 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center mb-3">
                          <KeyRound className="w-6 h-6 text-primary" />
                        </div>
                        <h1 className="text-2xl sm:text-3xl font-headline text-foreground">
                          Creá tu nueva contraseña
                        </h1>
                        <p className="text-sm text-muted-foreground leading-relaxed">
                          Elegí una clave segura para proteger tus reservas, vouchers y pases de
                          abordo en <strong className="text-foreground">YO TE LLEVO</strong>.
                        </p>
                        {email && (
                          <div className="pt-1 flex items-center gap-2 text-xs text-muted-foreground">
                            <span>Cuenta verificada:</span>
                            <span className="font-mono text-foreground font-medium">{email}</span>
                          </div>
                        )}
                      </div>

                      <div className="space-y-4">
                        <div className="space-y-2">
                          <Label htmlFor="new-password">Nueva contraseña</Label>
                          <div className="relative">
                            <Input
                              id="new-password"
                              type={showPassword ? 'text' : 'password'}
                              value={newPassword}
                              onChange={(e) => {
                                setNewPassword(e.target.value);
                                setFormError('');
                              }}
                              placeholder="Ingresá tu nueva contraseña"
                              className="h-11 pr-10"
                              required
                              disabled={status === 'submitting'}
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              className="absolute inset-y-0 right-0 flex items-center pr-3 text-muted-foreground hover:text-foreground"
                              aria-label={
                                showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'
                              }
                            >
                              {showPassword ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <Label htmlFor="confirm-password">Confirmar nueva contraseña</Label>
                          <div className="relative">
                            <Input
                              id="confirm-password"
                              type={showConfirmPassword ? 'text' : 'password'}
                              value={confirmPassword}
                              onChange={(e) => {
                                setConfirmPassword(e.target.value);
                                setFormError('');
                              }}
                              placeholder="Repetí la contraseña"
                              className="h-11 pr-10"
                              required
                              disabled={status === 'submitting'}
                            />
                            <button
                              type="button"
                              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                              className="absolute inset-y-0 right-0 flex items-center pr-3 text-muted-foreground hover:text-foreground"
                              aria-label={
                                showConfirmPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'
                              }
                            >
                              {showConfirmPassword ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="p-4 rounded-xl bg-muted/40 border border-border/70 space-y-2.5">
                          <p className="text-xs font-semibold text-foreground">
                            Requisitos de seguridad de tu clave:
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <PasswordRequirement met={hasMinLength} label="Mínimo 8 caracteres" />
                            <PasswordRequirement
                              met={hasUppercase}
                              label="Al menos una mayúscula (A-Z)"
                            />
                            <PasswordRequirement
                              met={hasLowercase}
                              label="Al menos una minúscula (a-z)"
                            />
                            <PasswordRequirement
                              met={hasNumber}
                              label="Al menos un número (0-9)"
                            />
                            <PasswordRequirement
                              met={hasSpecial}
                              label="Un símbolo especial (!@#$...)"
                            />
                            <PasswordRequirement
                              met={passwordsMatch}
                              label="Ambas contraseñas coinciden"
                            />
                          </div>
                        </div>

                        {formError && (
                          <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            <span>{formError}</span>
                          </div>
                        )}
                      </div>

                      <Button
                        type="submit"
                        size="lg"
                        className="w-full h-12 font-semibold"
                        disabled={status === 'submitting' || !isPasswordValid}
                      >
                        {status === 'submitting' ? (
                          <>
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            Guardando nueva contraseña...
                          </>
                        ) : (
                          <>
                            <Lock className="w-4 h-4 mr-2" />
                            Guardar Contraseña y Continuar
                          </>
                        )}
                      </Button>
                    </form>
                  )}

                {(status === 'success' || status === 'already_verified') && (
                  <div className="space-y-6">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                      {mode === 'resetPassword' ? (
                        <ShieldCheck className="w-7 h-7 text-emerald-600" />
                      ) : (
                        <CheckCircle2 className="w-7 h-7 text-emerald-600" />
                      )}
                    </div>

                    <div className="space-y-2">
                      <h1 className="text-2xl sm:text-3xl font-headline text-foreground">
                        {mode === 'resetPassword'
                          ? '¡Tu contraseña ha sido actualizada!'
                          : status === 'already_verified'
                          ? '¡Tu correo ya se encuentra verificado!'
                          : '¡Correo confirmado con éxito!'}
                      </h1>
                      <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                        {mode === 'resetPassword'
                          ? 'Tu nueva clave ya está activa. Ahora podés ingresar a tu cuenta para gestionar tus reservas, elegir tus asientos y descargar tus pases de abordo.'
                          : 'Tu cuenta oficial de pasajero en YO TE LLEVO está activa y verificada. Ya tenés acceso completo para reservar destinos, acumular beneficios y gestionar tus próximos viajes.'}
                      </p>
                    </div>

                    <div className="p-4 rounded-xl bg-muted/30 border border-border/80 space-y-2 text-xs sm:text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Estado de cuenta</span>
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          Verificada y Activa
                        </span>
                      </div>
                      {email && (
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/60">
                          <span className="text-muted-foreground">Correo asociado</span>
                          <span className="font-mono text-foreground font-medium truncate max-w-[240px]">
                            {email}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/60">
                        <span className="text-muted-foreground">Fecha de validación</span>
                        <span className="font-mono tabular-nums text-foreground">
                          {new Date().toLocaleDateString('es-AR', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-3 pt-2">
                      <div className="flex flex-col sm:flex-row gap-3">
                        <Button asChild size="lg" className="flex-1 h-12 font-semibold">
                          <Link href={targetRedirectUrl}>
                            <span>Iniciar Sesión en mi Cuenta</span>
                            <ArrowRight className="w-4 h-4 ml-2" />
                          </Link>
                        </Button>
                        <Button asChild variant="outline" size="lg" className="h-12">
                          <Link href="/tours">Ver Catálogo de Viajes</Link>
                        </Button>
                      </div>

                      {status === 'success' && countdown !== null && !autoRedirectPaused && (
                        <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
                          <span>
                            Redirigiendo automáticamente al inicio de sesión en{' '}
                            <strong className="font-mono tabular-nums text-foreground">
                              {countdown}s
                            </strong>
                            ...
                          </span>
                          <button
                            type="button"
                            onClick={() => setAutoRedirectPaused(true)}
                            className="text-primary hover:underline font-medium"
                          >
                            Quedarme en esta página
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {status === 'error' && (
                  <div className="space-y-6">
                    <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
                      <AlertTriangle className="w-7 h-7 text-amber-600" />
                    </div>

                    <div className="space-y-2">
                      <h1 className="text-2xl sm:text-3xl font-headline text-foreground">
                        Enlace expirado o ya utilizado
                      </h1>
                      <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                        {errorDetail}
                      </p>
                    </div>

                    <div className="p-4 rounded-xl bg-muted/40 border border-border/80 space-y-2 text-xs text-muted-foreground">
                      <p className="font-semibold text-foreground flex items-center gap-1.5">
                        <HelpCircle className="w-4 h-4 text-primary" />
                        ¿Por qué ocurre esto?
                      </p>
                      <ul className="space-y-1.5 pl-5 list-disc">
                        <li>
                          Por seguridad, cada enlace enviado por correo funciona{' '}
                          <strong className="text-foreground">una única vez</strong>.
                        </li>
                        <li>
                          Si ya hiciste clic antes en tu celular o computadora, tu correo{' '}
                          <strong className="text-foreground">ya puede estar verificado</strong>.
                        </li>
                        <li>
                          Si estabas restableciendo tu contraseña, podés enviarte un enlace nuevo
                          aquí mismo:
                        </li>
                      </ul>
                    </div>

                    {!recoverySent ? (
                      <form
                        onSubmit={handleSendNewResetEmail}
                        className="p-4 rounded-xl border border-border bg-background space-y-3"
                      >
                        <Label htmlFor="recovery-email" className="text-xs font-semibold">
                          ¿Necesitás un nuevo enlace para restablecer tu contraseña?
                        </Label>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <Input
                            id="recovery-email"
                            type="email"
                            value={recoveryEmail}
                            onChange={(e) => setRecoveryEmail(e.target.value)}
                            placeholder="Ingresá tu correo electrónico"
                            className="h-10 flex-1"
                            required
                          />
                          <Button
                            type="submit"
                            variant="secondary"
                            className="h-10 whitespace-nowrap"
                            disabled={isSendingRecovery}
                          >
                            {isSendingRecovery ? (
                              <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                            ) : (
                              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                            )}
                            Enviar nuevo enlace
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs sm:text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-2.5">
                        <MailCheck className="w-5 h-5 shrink-0 text-emerald-600" />
                        <span>
                          ¡Listo! Si el correo <strong>{recoveryEmail}</strong> está registrado,
                          recibirás un nuevo enlace en tu bandeja de entrada en unos segundos.
                        </span>
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row gap-3 pt-1">
                      <Button asChild size="lg" className="flex-1 h-11 font-semibold">
                        <Link href="/login">Ir a Iniciar Sesión</Link>
                      </Button>
                      <Button asChild variant="outline" size="lg" className="h-11">
                        <Link href="/verify-email">Ingresar Código de 6 Dígitos</Link>
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-border/60 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>Conexión cifrada de extremo a extremo</span>
                <div className="flex items-center gap-3">
                  <Link href="/privacy" className="hover:text-primary transition-colors">
                    Privacidad
                  </Link>
                  <span>·</span>
                  <Link href="/terms" className="hover:text-primary transition-colors">
                    Términos
                  </Link>
                  <span>·</span>
                  <Link href="/cookies" className="hover:text-primary transition-colors">
                    Cookies
                  </Link>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col gap-6">
            <div className="bg-card border border-border rounded-2xl p-6 sm:p-8 flex-1 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <p className="text-xs font-semibold text-primary tracking-wide">
                  Tu experiencia como pasajero
                </p>
                <h2 className="text-xl sm:text-2xl font-headline text-foreground">
                  Todo lo que podés gestionar desde tu cuenta YO TE LLEVO
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Al mantener tu correo verificado y tus credenciales al día, accedés a nuestras
                  herramientas exclusivas antes, durante y después de cada viaje:
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-muted/30 border border-border/60">
                  <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                    <Compass className="w-5 h-5" />
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-foreground">
                      Reservas y Preferencia de Ubicación
                    </h3>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Elegí tus salidas de Miniturismo, Nacionales o Internacionales con preferencia
                      de Butaca Cama, Panorámica o zona Cafetera.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-muted/30 border border-border/60">
                  <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                    <Ticket className="w-5 h-5" />
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-foreground">
                      Pases de Abordo Digitales (Modo Offline)
                    </h3>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Consultá tus tickets, horarios de embarque, butacas asignadas y coordinador
                      incluso sin conexión a internet desde nuestra Web/App.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-muted/30 border border-border/60">
                  <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-foreground">
                      Club de Beneficios y Cupones
                    </h3>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Recibí descuentos automáticos por pasajero frecuente y promociones especiales
                      en tu perfil.
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-border/70 space-y-3">
                <p className="text-xs font-semibold text-foreground">
                  ¿Necesitás asistencia personalizada de nuestro equipo?
                </p>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {whatsappLink && (
                    <a
                      href={whatsappLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-primary hover:underline font-medium"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Atención por WhatsApp</span>
                    </a>
                  )}
                  {settings?.contact?.email && (
                    <a
                      href={`mailto:${settings.contact.email}`}
                      className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5 text-primary" />
                      <span>{settings.contact.email}</span>
                    </a>
                  )}
                  <Link
                    href="/contact"
                    className="inline-flex items-center gap-1 hover:text-primary transition-colors"
                  >
                    <span>Centro de Contacto →</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function AuthActionPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-background">
          <Loader2 className="animate-spin w-8 h-8 text-primary" />
        </div>
      }
    >
      <ActionCenterContent />
    </Suspense>
  );
}

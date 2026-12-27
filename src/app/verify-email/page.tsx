"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { onAuthStateChanged, type User as FirebaseAuthUser } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Loader2, CheckCircle, AlertTriangle, Mail, ShieldCheck, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useToast } from "@/hooks/use-toast";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const [fbUser, setFbUser] = useState<FirebaseAuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [code, setCode] = useState((searchParams.get("code") || "").replace(/\D/g, "").slice(0, 6));
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [sendingCode, setSendingCode] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      setAuthReady(true);
      if (u?.emailVerified) {
        setStatus("success");
      }
    });
    return () => unsub();
  }, []);

  const handleRequestCode = async () => {
    if (!fbUser) {
      toast({
        title: "Sesión requerida",
        description: "Iniciá sesión primero para solicitar un código de verificación.",
        variant: "destructive",
      });
      return;
    }
    setSendingCode(true);
    setErrorMsg("");
    try {
      const idToken = await fbUser.getIdToken();
      const res = await fetch("/api/verify-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ action: "send" }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        toast({
          title: "Código enviado",
          description: "Revisá tu correo electrónico (y carpeta de spam).",
        });
      } else {
        setErrorMsg(data.error || "No se pudo enviar el código. Usá el enlace enviado a tu correo.");
      }
    } catch {
      setErrorMsg("Error de conexión al solicitar un nuevo código.");
    } finally {
      setSendingCode(false);
    }
  };

  const handleVerify = async () => {
    if (!fbUser) {
      setStatus("error");
      setErrorMsg("Por seguridad, debés iniciar sesión antes de ingresar tu código.");
      return;
    }
    if (code.length < 6) {
      toast({
        title: "Código incompleto",
        description: "Ingresá los 6 dígitos del código.",
        variant: "destructive",
      });
      return;
    }
    setStatus("loading");
    setErrorMsg("");
    try {
      const idToken = await fbUser.getIdToken();
      const res = await fetch("/api/verify-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ action: "verify", code: code.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        await fbUser.reload().catch(() => {});
        setStatus("success");
      } else {
        setStatus("error");
        setErrorMsg(data.error || "Código inválido o expirado.");
      }
    } catch {
      setStatus("error");
      setErrorMsg("Error de conexión. Intentá de nuevo.");
    }
  };

  if (!authReady) {
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="animate-spin w-8 h-8 text-primary" />
      </div>
    );
  }

  if (status === "success") {
    return (
      <div className="flex flex-col items-center gap-6 text-center py-4">
        <div className="w-24 h-24 rounded-full bg-green-100 flex items-center justify-center ring-8 ring-green-50">
          <CheckCircle className="w-14 h-14 text-green-600" />
        </div>
        <div className="space-y-1">
          <h2 className="text-2xl font-bold">¡Email Verificado!</h2>
          <p className="text-muted-foreground text-sm">Tu cuenta está lista. Ya podés iniciar sesión.</p>
        </div>
        <Button asChild className="w-full h-11">
          <Link href="/login">Ir a Iniciar Sesión</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="text-center space-y-3">
        <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto ring-8 ring-primary/5">
          <Mail className="w-8 h-8 text-primary" />
        </div>
        <div className="space-y-1">
          <h2 className="text-xl font-bold">Verificar tu Email</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {fbUser
              ? `Ingresá el código de 6 dígitos enviado a ${fbUser.email || "tu correo"}.`
              : "Iniciá sesión en tu cuenta o abrí el enlace de verificación que llegó a tu correo."}
          </p>
        </div>
      </div>

      {!fbUser ? (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground text-center">
            Por seguridad, la verificación por código requiere que estés autenticado como titular de la cuenta.
          </p>
          <Button asChild className="w-full h-11">
            <Link href="/login">Ir a Iniciar Sesión</Link>
          </Button>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <Label className="text-sm font-medium">Código de verificación</Label>
            <Input
              value={code}
              onChange={(e) => {
                setStatus("idle");
                setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
              }}
              placeholder="123456"
              maxLength={6}
              className="text-center text-3xl tracking-[0.6em] h-16 font-mono border-2 focus-visible:ring-2"
              onKeyDown={(e) => e.key === "Enter" && handleVerify()}
              disabled={status === "loading"}
            />
            {errorMsg && (
              <p className="text-sm text-destructive flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {errorMsg}
              </p>
            )}
          </div>

          <Button
            onClick={handleVerify}
            disabled={status === "loading" || code.length < 6}
            className="w-full h-11"
          >
            {status === "loading" ? (
              <Loader2 className="animate-spin mr-2 h-4 w-4" />
            ) : (
              <ShieldCheck className="mr-2 h-4 w-4" />
            )}
            {status === "loading" ? "Verificando..." : "Verificar Código"}
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={handleRequestCode}
            disabled={sendingCode || status === "loading"}
            className="w-full"
          >
            {sendingCode ? (
              <Loader2 className="animate-spin mr-2 h-4 w-4" />
            ) : (
              <RefreshCw className="mr-2 h-4 w-4" />
            )}
            Enviar nuevo código
          </Button>
        </>
      )}

      <div className="text-center space-y-1">
        <p className="text-xs text-muted-foreground">
          ¿No recibiste el código? Revisá tu carpeta de spam o verificá con el enlace del correo.
        </p>
        <Button variant="link" size="sm" asChild className="text-xs h-auto">
          <Link href="/login">Volver al inicio de sesión</Link>
        </Button>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="flex flex-col min-h-screen bg-gradient-to-br from-primary/5 via-background to-primary/10">
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-sm space-y-6">
          <div className="flex justify-center">
            <Logo />
          </div>
          <Card className="shadow-2xl border-0 bg-card/95 backdrop-blur-sm">
            <CardContent className="pt-6 pb-4">
              <Suspense
                fallback={
                  <div className="flex justify-center py-8">
                    <Loader2 className="animate-spin w-8 h-8 text-primary" />
                  </div>
                }
              >
                <VerifyEmailContent />
              </Suspense>
            </CardContent>
            <CardFooter className="justify-center pb-6 pt-0">
              <p className="text-xs text-muted-foreground/60">YO TE LLEVO • Agencia de Viajes</p>
            </CardFooter>
          </Card>
        </div>
      </div>
    </div>
  );
}

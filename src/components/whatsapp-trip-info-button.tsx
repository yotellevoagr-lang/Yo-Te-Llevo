"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  MessageSquare,
  Send,
  Smartphone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";

interface WhatsAppTripInfoButtonProps {
  tourId: string;
  destination: string;
  defaultPhone?: string;
  agencyWhatsapp?: string;
  className?: string;
}

export function WhatsAppTripInfoButton({
  tourId,
  destination,
  defaultPhone = "",
  agencyWhatsapp = "",
  className,
}: WhatsAppTripInfoButtonProps) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState(defaultPhone);
  const [sending, setSending] = useState(false);
  const [deliveredTo, setDeliveredTo] = useState<string | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (defaultPhone && !phone) {
      setPhone(defaultPhone);
    }
  }, [defaultPhone, phone]);

  const resetDialogState = () => {
    setDeliveredTo(null);
    setFallbackUrl(null);
    setPreviewText(null);
    setErrorMsg(null);
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      resetDialogState();
    }
  };

  const buildDirectFallback = () => {
    const digits = agencyWhatsapp.replace(/\D/g, "");
    if (!digits) return null;
    const msg = `¡Hola! Quisiera recibir información sobre el viaje a ${destination}.`;
    return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim()) {
      setErrorMsg("Ingresá tu número de WhatsApp con código de área.");
      return;
    }

    setSending(true);
    setErrorMsg(null);
    setDeliveredTo(null);
    setFallbackUrl(null);
    setPreviewText(null);

    try {
      const res = await fetch("/api/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "trip_info_request",
          tourId,
          phone: phone.trim(),
        }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setDeliveredTo(data.phoneMasked || phone.trim());
        toast({
          title: "Información enviada a tu WhatsApp",
          description: `Te enviamos la ficha completa de ${destination}.`,
        });
      } else if (data.code === "NOT_CONFIGURED") {
        setFallbackUrl(data.fallbackUrl || buildDirectFallback());
        setPreviewText(data.previewText || null);
      } else {
        setErrorMsg(data.error || "No pudimos enviar el mensaje en este momento.");
        if (data.fallbackUrl) setFallbackUrl(data.fallbackUrl);
      }
    } catch {
      setErrorMsg("No pudimos conectar con el servidor. Intentá nuevamente.");
      const direct = buildDirectFallback();
      if (direct) setFallbackUrl(direct);
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className={
            className ||
            "w-full h-11 rounded-xl border-emerald-600/35 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 dark:text-emerald-400 dark:hover:bg-emerald-950/40 font-semibold"
          }
        >
          <Smartphone className="w-4 h-4 mr-2" />
          Recibir info en mi WhatsApp
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-headline">
            <MessageSquare className="w-5 h-5 text-emerald-600" />
            Recibir ficha por WhatsApp
          </DialogTitle>
          <DialogDescription>
            Te enviamos al instante las fechas, tarifa, horarios y detalles de{" "}
            <strong className="text-foreground">{destination}</strong> directo a tu WhatsApp.
          </DialogDescription>
        </DialogHeader>

        {deliveredTo ? (
          <div className="space-y-4 py-2">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-foreground">¡Información enviada!</p>
                <p className="text-muted-foreground text-xs mt-1">
                  Despachamos la ficha oficial a{" "}
                  <span className="font-mono font-medium text-foreground">{deliveredTo}</span>. También podés responder ese mensaje para consultar otros destinos.
                </p>
              </div>
            </div>
            <Button className="w-full rounded-xl" onClick={() => handleOpenChange(false)}>
              Listo
            </Button>
          </div>
        ) : fallbackUrl && !errorMsg ? (
          <div className="space-y-4 py-1">
            {previewText && (
              <div className="rounded-xl border bg-muted/40 p-3.5 text-xs whitespace-pre-wrap leading-relaxed max-h-52 overflow-y-auto text-foreground">
                {previewText}
              </div>
            )}
            <p className="text-xs text-muted-foreground leading-relaxed">
              Podés abrir nuestro WhatsApp oficial con esta consulta precargada y te respondemos al instante:
            </p>
            <div className="flex flex-col gap-2">
              <Button asChild className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white">
                <a href={fallbackUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="w-4 h-4 mr-2" />
                  Abrir en WhatsApp ahora
                </a>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetDialogState}
              >
                Intentar con otro número
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 pt-1">
            <div className="space-y-1.5">
              <Label htmlFor="wa-client-phone">Tu número de WhatsApp</Label>
              <Input
                id="wa-client-phone"
                type="tel"
                placeholder="Ej: 11 5555-1234 o +54 9 11 5555-1234"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="rounded-xl tabular-nums"
                disabled={sending}
                autoFocus
              />
              <p className="text-[11px] text-muted-foreground">
                Usamos tu número únicamente para enviarte la ficha oficial de este viaje.
              </p>
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive space-y-2">
                <p>{errorMsg}</p>
                {fallbackUrl && (
                  <a
                    href={fallbackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold underline"
                  >
                    Consultar por WhatsApp directo
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}

            <Button
              type="submit"
              disabled={sending || !phone.trim()}
              className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              {sending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Enviando ficha…
                </>
              ) : (
                <>
                  <Send className="w-4 h-4 mr-2" />
                  Enviarme la información ahora
                </>
              )}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

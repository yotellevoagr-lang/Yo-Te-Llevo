"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  RefreshCw,
  Send,
  Smartphone,
  ShieldCheck,
  Sparkles,
  MessageSquare,
  SlidersHorizontal,
  ArrowUpRight,
  ArrowDownLeft,
  Terminal,
  Loader2,
  AlertCircle,
  Clock,
  Plane,
  Code2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { auth } from "@/lib/firebase";
import { getAllFromCollection, getDocumentById, saveDocument } from "@/lib/firestore-services";
import { isTourUpcomingArgentina } from "@/lib/chat-utils";
import type { GeneralSettings, Tour, WhatsAppApiConfig } from "@/lib/types";
import type { WhatsAppBotReply } from "@/lib/whatsapp-bot-utils";

interface ActivityEntry {
  id: string;
  timestamp: string;
  direction: "inbound" | "outbound" | "simulator";
  phoneMasked: string;
  summary: string;
  intent: string;
  status: "delivered" | "skipped" | "failed" | "simulated" | "not_configured";
  error?: string;
}

interface StatusResponse {
  hasApiToken?: boolean;
  hasPhoneNumberId?: boolean;
  hasVerifyToken?: boolean;
  hasAppSecret?: boolean;
  hasBusinessAccountId?: boolean;
  hasGeminiKey?: boolean;
  graphApiVersion?: string;
  webhookPath?: string;
  ready: boolean;
  publicToursCount?: number;
  botEnabled?: boolean;
  autoReplyEnabled?: boolean;
  recentActivity?: ActivityEntry[];
}

interface SimMessage {
  id: string;
  sender: "client" | "bot";
  text: string;
  reply?: WhatsAppBotReply;
  metaPayload?: Record<string, unknown>;
  time: string;
}

const DEFAULT_CONFIG: WhatsAppApiConfig = {
  enabled: true,
  autoReplyEnabled: true,
  useAiFallback: true,
  includeBookingLinks: true,
  includePrices: true,
  welcomeMessage:
    "¡Hola! Bienvenido/a al canal oficial de *YO TE LLEVO*. Te ayudo al instante con información de viajes, fechas, precios y reservas.",
  awayMessage:
    "Si necesitás atención personalizada, un asesor revisará tu mensaje dentro de nuestro horario comercial.",
  businessHoursNote: "Atención automática 24 hs · Asesores de Lunes a Viernes de 9 a 18 hs",
  displayPhoneNumber: "",
};

function parseTourDate(raw: any): Date {
  if (!raw) return new Date(0);
  if (typeof raw?.toDate === "function") return raw.toDate();
  if (raw instanceof Date) return raw;
  if (typeof raw === "object" && typeof raw.seconds === "number") {
    return new Date(raw.seconds * 1000);
  }
  return new Date(raw);
}

function formatWaBold(text: string) {
  const parts = text.split(/(\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(1, -1)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export default function AdminWhatsAppApiPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [config, setConfig] = useState<WhatsAppApiConfig>(DEFAULT_CONFIG);
  const [savingConfig, setSavingConfig] = useState(false);
  const [publicTours, setPublicTours] = useState<Tour[]>([]);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [origin, setOrigin] = useState("");

  // Simulator state
  const [simInput, setSimInput] = useState("");
  const [simLoading, setSimLoading] = useState(false);
  const [simMessages, setSimMessages] = useState<SimMessage[]>([]);
  const [selectedPayload, setSelectedPayload] = useState<Record<string, unknown> | null>(null);

  // Outbound quick send state
  const [outboundPhone, setOutboundPhone] = useState("");
  const [selectedTourId, setSelectedTourId] = useState("");
  const [customIntro, setCustomIntro] = useState("");
  const [directMessage, setDirectMessage] = useState("");
  const [sendingMode, setSendingMode] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const getBearerHeader = useCallback(async (): Promise<Record<string, string>> => {
    const currentUser = auth?.currentUser;
    if (!currentUser) return {};
    try {
      const token = await currentUser.getIdToken();
      return { Authorization: `Bearer ${token}` };
    } catch {
      return {};
    }
  }, []);

  const loadAll = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const headers = await getBearerHeader();
        const [statusRes, settingsDoc, allTours] = await Promise.all([
          fetch("/api/whatsapp/status", { headers, cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
          getDocumentById<GeneralSettings>("settings", "general", { forceRefresh: isRefresh }),
          getAllFromCollection<Tour>("tours", { forceRefresh: isRefresh }),
        ]);

        if (statusRes) setStatus(statusRes);

        if (settingsDoc) {
          const wa = settingsDoc.whatsappApiConfig || {};
          setConfig({
            ...DEFAULT_CONFIG,
            ...wa,
            displayPhoneNumber:
              wa.displayPhoneNumber || settingsDoc.mainWhatsappNumber || "",
          });
        }

        const upcoming = allTours
          .filter((t) => t.isPublic === true && isTourUpcomingArgentina(parseTourDate(t.date)))
          .sort((a, b) => parseTourDate(a.date).getTime() - parseTourDate(b.date).getTime());
        setPublicTours(upcoming);
        if (upcoming.length > 0 && !selectedTourId) {
          setSelectedTourId(upcoming[0].id);
        }
      } catch (err) {
        console.error("[WhatsApp Admin Load]:", err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [getBearerHeader, selectedTourId]
  );

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  const webhookUrl = useMemo(() => {
    const base = origin || "https://tu-dominio.com";
    return `${base}/api/whatsapp`;
  }, [origin]);

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      toast({
        title: "URL del Webhook copiada",
        description: "Pegala en Meta for Developers > WhatsApp > Configuración.",
      });
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      toast({
        title: "No se pudo copiar automáticamente",
        description: webhookUrl,
        variant: "destructive",
      });
    }
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      await saveDocument("settings", { whatsappApiConfig: config }, "general");
      // Keep localStorage general settings cache fresh if present
      try {
        const raw = localStorage.getItem("ytl_general_settings");
        if (raw) {
          const parsed = JSON.parse(raw);
          localStorage.setItem(
            "ytl_general_settings",
            JSON.stringify({ ...parsed, whatsappApiConfig: config })
          );
        }
      } catch {}

      toast({
        title: "Configuración guardada",
        description: "El comportamiento del bot de WhatsApp API se actualizó correctamente.",
      });
      await loadAll(true);
    } catch {
      toast({
        title: "Error al guardar",
        description: "No pudimos guardar la configuración en este momento.",
        variant: "destructive",
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const runSimulator = async (payload: { messageText?: string; interactiveId?: string; displayLabel?: string }) => {
    const label = payload.displayLabel || payload.messageText || payload.interactiveId || "";
    if (!label.trim()) return;

    const nowTime = new Date().toLocaleTimeString("es-AR", {
      hour: "2-digit",
      minute: "2-digit",
    });

    setSimMessages((prev) => [
      ...prev,
      {
        id: `c-${Date.now()}`,
        sender: "client",
        text: label,
        time: nowTime,
      },
    ]);
    setSimInput("");
    setSimLoading(true);

    try {
      const headers = await getBearerHeader();
      const res = await fetch("/api/whatsapp/simulate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          messageText: payload.messageText,
          interactiveId: payload.interactiveId,
          configOverride: config,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast({
          title: "Error en el simulador",
          description: data.error || "No se pudo simular la respuesta.",
          variant: "destructive",
        });
        return;
      }

      setSimMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: "bot",
          text: data.reply.text,
          reply: data.reply,
          metaPayload: data.metaPayload,
          time: new Date().toLocaleTimeString("es-AR", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
      ]);
      setSelectedPayload(data.metaPayload);
    } catch {
      toast({
        title: "Error de conexión",
        description: "No se pudo consultar el simulador de WhatsApp.",
        variant: "destructive",
      });
    } finally {
      setSimLoading(false);
    }
  };

  const handleOutboundSend = async (
    mode: "staff_trip_card" | "staff_message" | "test_connection"
  ) => {
    if (!outboundPhone.trim()) {
      toast({
        title: "Falta el número destino",
        description: "Ingresá un teléfono con código de área (ej: 11 5555-1234).",
        variant: "destructive",
      });
      return;
    }

    if (mode === "staff_trip_card" && !selectedTourId) {
      toast({
        title: "Seleccioná un viaje",
        description: "Elegí un viaje público próximo del listado.",
        variant: "destructive",
      });
      return;
    }

    if (mode === "staff_message" && !directMessage.trim()) {
      toast({
        title: "Escribí un mensaje",
        description: "El texto del mensaje no puede estar vacío.",
        variant: "destructive",
      });
      return;
    }

    setSendingMode(mode);
    try {
      const headers = await getBearerHeader();
      const res = await fetch("/api/whatsapp/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          mode,
          phone: outboundPhone,
          tourId: mode === "staff_trip_card" ? selectedTourId : undefined,
          customMessage: mode === "staff_trip_card" ? customIntro : undefined,
          message: mode === "staff_message" ? directMessage : undefined,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        toast({
          title:
            data.code === "NOT_CONFIGURED"
              ? "Faltan credenciales de Meta API"
              : "No se pudo enviar el mensaje",
          description: data.error || "Revisá la configuración del servidor.",
          variant: "destructive",
        });
      } else {
        toast({
          title: "Mensaje enviado por WhatsApp API",
          description: `Entregado a ${data.phoneMasked}${data.messageId ? ` · ID ${data.messageId.slice(0, 14)}…` : ""}`,
        });
        if (mode === "staff_message") setDirectMessage("");
        if (mode === "staff_trip_card") setCustomIntro("");
      }
      await loadAll(true);
    } catch {
      toast({
        title: "Error de red",
        description: "No se pudo contactar con el servidor de envíos.",
        variant: "destructive",
      });
    } finally {
      setSendingMode(null);
    }
  };

  const envChecks = [
    {
      name: "WHATSAPP_API_TOKEN",
      ok: Boolean(status?.hasApiToken),
      required: true,
      desc: "Token permanente de acceso de la app en Meta Business",
    },
    {
      name: "WHATSAPP_PHONE_NUMBER_ID",
      ok: Boolean(status?.hasPhoneNumberId),
      required: true,
      desc: "ID numérico del teléfono remitente en Meta Cloud API",
    },
    {
      name: "WHATSAPP_VERIFY_TOKEN",
      ok: Boolean(status?.hasVerifyToken),
      required: true,
      desc: "Token propio que ingresás al verificar el Webhook en Meta",
    },
    {
      name: "WHATSAPP_APP_SECRET",
      ok: Boolean(status?.hasAppSecret),
      required: false,
      desc: "Recomendado: valida la firma criptográfica X-Hub-Signature-256",
    },
    {
      name: "GEMINI_API_KEY",
      ok: Boolean(status?.hasGeminiKey),
      required: false,
      desc: "Opcional: habilita respuestas inteligentes para preguntas libres",
    },
  ];

  const statusTextMap: Record<ActivityEntry["status"], { label: string; cls: string }> = {
    delivered: { label: "Entregado", cls: "text-emerald-700 dark:text-emerald-400" },
    simulated: { label: "Simulado", cls: "text-sky-700 dark:text-sky-400" },
    skipped: { label: "Pausado", cls: "text-amber-700 dark:text-amber-400" },
    not_configured: { label: "Sin credenciales", cls: "text-amber-700 dark:text-amber-400" },
    failed: { label: "Error", cls: "text-rose-700 dark:text-rose-400" },
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <Smartphone className="h-6 w-6 text-emerald-600" />
            WhatsApp Business Cloud API
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Canal oficial conectado a Meta Graph {status?.graphApiVersion || "v21.0"} para responder consultas de viajes en tiempo real y enviar fichas directas a clientes.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => loadAll(true)}
          disabled={refreshing || loading}
          className="self-start sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? "animate-spin" : ""}`} />
          Actualizar estado
        </Button>
      </div>

      {/* KPI Strip — hairline bordered, tabular numerals, zero pills */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-muted-foreground font-medium">
            <span>Estado Cloud API</span>
            {status?.ready ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 text-amber-600" />
            )}
          </div>
          <p className="mt-2 text-lg font-semibold">
            {loading
              ? "Verificando…"
              : status?.ready
              ? "Listo para operar"
              : "Faltan secretos"}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {status?.ready
              ? "Token, Phone ID y Verify activos"
              : "Configuralos en Settings > Secrets"}
          </p>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-muted-foreground font-medium">
            <span>Viajes en catálogo API</span>
            <Plane className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {loading ? "—" : status?.publicToursCount ?? publicTours.length}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Solo salidas públicas y vigentes
          </p>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-muted-foreground font-medium">
            <span>Respuesta automática</span>
            <MessageSquare className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-2 text-lg font-semibold">
            {config.enabled && config.autoReplyEnabled ? "Activa 24/7" : "Pausada"}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Menús interactivos y listas de destinos
          </p>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-muted-foreground font-medium">
            <span>Consultas con IA</span>
            <Sparkles className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-2 text-lg font-semibold">
            {config.useAiFallback && status?.hasGeminiKey
              ? "Habilitada"
              : config.useAiFallback
              ? "Sin clave IA"
              : "Desactivada"}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Respaldo inteligente para textos libres
          </p>
        </div>
      </div>

      {/* Main Workspace Tabs */}
      <Tabs defaultValue="status" className="space-y-5">
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 h-auto p-1">
          <TabsTrigger value="status" className="py-2 text-xs sm:text-sm">
            <ShieldCheck className="h-4 w-4 mr-1.5" />
            Estado y Webhook
          </TabsTrigger>
          <TabsTrigger value="simulator" className="py-2 text-xs sm:text-sm">
            <Terminal className="h-4 w-4 mr-1.5" />
            Simulador en vivo
          </TabsTrigger>
          <TabsTrigger value="send" className="py-2 text-xs sm:text-sm">
            <Send className="h-4 w-4 mr-1.5" />
            Envío rápido
          </TabsTrigger>
          <TabsTrigger value="config" className="py-2 text-xs sm:text-sm">
            <SlidersHorizontal className="h-4 w-4 mr-1.5" />
            Configuración Bot
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: STATUS, WEBHOOK & ACTIVITY */}
        <TabsContent value="status" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Webhook URL & Meta Instructions */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Conexión Webhook de Meta</CardTitle>
                <CardDescription>
                  Vinculá tu número oficial de WhatsApp Business desde Meta for Developers.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                    URL de devolución de llamada (Callback URL)
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      readOnly
                      value={webhookUrl}
                      className="font-mono text-xs bg-muted/40"
                    />
                    <Button variant="outline" size="sm" onClick={handleCopyWebhook}>
                      {copiedWebhook ? (
                        <Check className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>

                <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside pt-1">
                  <li>
                    Agregá las variables de entorno en <strong className="text-foreground">Settings → Secrets</strong> (las credenciales nunca se guardan en el navegador).
                  </li>
                  <li>
                    En <strong className="text-foreground">Meta for Developers → WhatsApp → Configuración</strong>, pegá la URL de arriba en <em>Webhook</em>.
                  </li>
                  <li>
                    Ingresá en <em>Token de verificación</em> exactamente el mismo valor que cargaste en <code className="text-xs bg-muted px-1 py-0.5 rounded">WHATSAPP_VERIFY_TOKEN</code>.
                  </li>
                  <li>
                    Hacé clic en <strong className="text-foreground">Verificar y guardar</strong> y suscribite al campo <code className="text-xs bg-muted px-1 py-0.5 rounded">messages</code>.
                  </li>
                </ol>
              </CardContent>
            </Card>

            {/* Server Secrets Readiness */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Variables del Servidor</CardTitle>
                <CardDescription>
                  Estado verificado en tiempo real sin exponer valores sensibles.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="divide-y">
                  {envChecks.map((item) => (
                    <div
                      key={item.name}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <code className="text-xs font-mono font-semibold text-foreground">
                            {item.name}
                          </code>
                          {!item.required && (
                            <span className="text-[11px] text-muted-foreground">Opcional</span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">{item.desc}</p>
                      </div>
                      <div className="shrink-0 flex items-center gap-1.5 text-xs font-medium pt-0.5">
                        {item.ok ? (
                          <>
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            <span className="text-emerald-700 dark:text-emerald-400">Activa</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="h-4 w-4 text-muted-foreground" />
                            <span className="text-muted-foreground">Pendiente</span>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Activity Log */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <div>
                <CardTitle className="text-base">Actividad reciente de WhatsApp API</CardTitle>
                <CardDescription>
                  Últimos eventos procesados en esta instancia del servidor (teléfonos enmascarados por privacidad).
                </CardDescription>
              </div>
              <span className="text-xs text-muted-foreground tabular-nums">
                {status?.recentActivity?.length || 0} eventos
              </span>
            </CardHeader>
            <CardContent>
              {!status?.recentActivity || status.recentActivity.length === 0 ? (
                <div className="text-center py-8 text-sm text-muted-foreground border rounded-md border-dashed">
                  Todavía no hay mensajes registrados. Probá el <strong>Simulador en vivo</strong> o enviá un mensaje de prueba para ver eventos acá.
                </div>
              ) : (
                <div className="overflow-x-auto border rounded-md">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-24">Hora</TableHead>
                        <TableHead className="w-28">Dirección</TableHead>
                        <TableHead className="w-36">Teléfono</TableHead>
                        <TableHead>Resumen</TableHead>
                        <TableHead className="w-32">Estado</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {status.recentActivity.map((entry) => {
                        const st = statusTextMap[entry.status] || statusTextMap.delivered;
                        return (
                          <TableRow key={entry.id}>
                            <TableCell className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                              <Clock className="h-3 w-3 inline mr-1" />
                              {new Date(entry.timestamp).toLocaleTimeString("es-AR", {
                                hour: "2-digit",
                                minute: "2-digit",
                                second: "2-digit",
                              })}
                            </TableCell>
                            <TableCell className="text-xs font-medium whitespace-nowrap">
                              {entry.direction === "inbound" && (
                                <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400">
                                  <ArrowDownLeft className="h-3.5 w-3.5" /> Entrante
                                </span>
                              )}
                              {entry.direction === "outbound" && (
                                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                  <ArrowUpRight className="h-3.5 w-3.5" /> Saliente
                                </span>
                              )}
                              {entry.direction === "simulator" && (
                                <span className="inline-flex items-center gap-1 text-muted-foreground">
                                  <Terminal className="h-3.5 w-3.5" /> Simulador
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="font-mono text-xs whitespace-nowrap">
                              {entry.phoneMasked}
                            </TableCell>
                            <TableCell className="text-xs max-w-md">
                              <p className="truncate">{entry.summary}</p>
                              {entry.error && (
                                <p className="text-[11px] text-rose-600 dark:text-rose-400 truncate mt-0.5">
                                  {entry.error}
                                </p>
                              )}
                            </TableCell>
                            <TableCell className={`text-xs font-medium whitespace-nowrap ${st.cls}`}>
                              {st.label}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: LIVE INTERACTIVE BOT SIMULATOR */}
        <TabsContent value="simulator" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="lg:col-span-7 flex flex-col">
              <CardHeader className="pb-3 border-b">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">Simulador real de WhatsApp</CardTitle>
                    <CardDescription>
                      Ejecuta el motor exacto del webhook contra los {publicTours.length} viajes públicos vigentes.
                    </CardDescription>
                  </div>
                  {simMessages.length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSimMessages([]);
                        setSelectedPayload(null);
                      }}
                    >
                      Limpiar
                    </Button>
                  )}
                </div>
              </CardHeader>

              <CardContent className="flex-1 flex flex-col p-4 gap-4">
                {/* Quick test prompts */}
                <div className="flex flex-wrap gap-2">
                  {["Hola", "Ver próximos viajes", "Miniturismo", "Cómo reservo", "Puntos de embarque"].map(
                    (preset) => (
                      <Button
                        key={preset}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        disabled={simLoading}
                        onClick={() => runSimulator({ messageText: preset })}
                      >
                        {preset}
                      </Button>
                    )
                  )}
                </div>

                {/* Chat viewport */}
                <div className="flex-1 min-h-[340px] max-h-[460px] overflow-y-auto rounded-lg border bg-muted/25 p-4 space-y-3">
                  {simMessages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center text-sm text-muted-foreground py-16">
                      <MessageSquare className="h-8 w-8 mb-2 opacity-40" />
                      <p className="font-medium text-foreground">Probá el bot antes o después de conectar Meta</p>
                      <p className="text-xs mt-1 max-w-sm">
                        Escribí un mensaje como lo haría un cliente o tocá uno de los accesos rápidos de arriba. También podés pulsar los botones y listas que responda el bot.
                      </p>
                    </div>
                  ) : (
                    simMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          msg.sender === "client" ? "items-end" : "items-start"
                        }`}
                      >
                        <div
                          className={`max-w-[88%] rounded-lg px-3.5 py-2.5 text-sm whitespace-pre-wrap leading-relaxed border ${
                            msg.sender === "client"
                              ? "bg-emerald-600 text-white border-emerald-700"
                              : "bg-card text-card-foreground border-border"
                          }`}
                        >
                          <div>{formatWaBold(msg.text)}</div>
                          <div
                            className={`text-[10px] mt-1 text-right tabular-nums ${
                              msg.sender === "client" ? "text-emerald-100" : "text-muted-foreground"
                            }`}
                          >
                            {msg.time}
                            {msg.reply?.intent ? ` · ${msg.reply.intent}` : ""}
                          </div>
                        </div>

                        {/* Interactive Reply Buttons */}
                        {msg.sender === "bot" &&
                          msg.reply?.buttons &&
                          msg.reply.buttons.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-1.5 max-w-[88%]">
                              {msg.reply.buttons.map((btn) => (
                                <Button
                                  key={btn.id}
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  disabled={simLoading}
                                  className="h-7 text-xs border border-emerald-600/30 text-emerald-800 dark:text-emerald-300"
                                  onClick={() =>
                                    runSimulator({
                                      interactiveId: btn.id,
                                      displayLabel: btn.title,
                                    })
                                  }
                                >
                                  {btn.title}
                                </Button>
                              ))}
                            </div>
                          )}

                        {/* Interactive List Rows */}
                        {msg.sender === "bot" &&
                          msg.reply?.listRows &&
                          msg.reply.listRows.length > 0 && (
                            <div className="mt-1.5 w-full max-w-[88%] rounded-md border bg-card divide-y">
                              <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground bg-muted/40">
                                {msg.reply.listSectionTitle || "Lista interactiva"}
                              </div>
                              {msg.reply.listRows.slice(0, 6).map((row) => (
                                <button
                                  key={row.id}
                                  type="button"
                                  disabled={simLoading}
                                  onClick={() =>
                                    runSimulator({
                                      interactiveId: row.id,
                                      displayLabel: row.title,
                                    })
                                  }
                                  className="w-full text-left px-3 py-2 hover:bg-muted/60 transition-colors flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-medium truncate">{row.title}</p>
                                    {row.description && (
                                      <p className="text-[11px] text-muted-foreground truncate">
                                        {row.description}
                                      </p>
                                    )}
                                  </div>
                                  <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                </button>
                              ))}
                            </div>
                          )}
                      </div>
                    ))
                  )}
                  {simLoading && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Generando respuesta…
                    </div>
                  )}
                </div>

                {/* Simulator Input */}
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    runSimulator({ messageText: simInput });
                  }}
                >
                  <Input
                    placeholder="Simulá un mensaje de cliente (ej: Quiero viajar a Bariloche)"
                    value={simInput}
                    onChange={(e) => setSimInput(e.target.value)}
                    disabled={simLoading}
                  />
                  <Button type="submit" disabled={simLoading || !simInput.trim()}>
                    <Send className="h-4 w-4 mr-1.5" />
                    Probar
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Meta Cloud API Payload Inspector */}
            <Card className="lg:col-span-5">
              <CardHeader className="pb-3 border-b">
                <CardTitle className="text-base flex items-center gap-2">
                  <Code2 className="h-4 w-4 text-muted-foreground" />
                  Payload Meta Cloud API v21.0
                </CardTitle>
                <CardDescription>
                  JSON exacto que el servidor envía a <code className="text-xs">graph.facebook.com</code>.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4">
                {selectedPayload ? (
                  <pre className="text-[11px] leading-relaxed font-mono bg-muted/40 border rounded-md p-3 overflow-auto max-h-[460px]">
                    {JSON.stringify(selectedPayload, null, 2)}
                  </pre>
                ) : (
                  <div className="text-xs text-muted-foreground py-12 text-center border border-dashed rounded-md">
                    Enviá un mensaje en el simulador para inspeccionar el payload oficial interactivo (botones, listas o texto).
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 3: QUICK OUTBOUND SEND */}
        <TabsContent value="send" className="space-y-6">
          {!status?.ready && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-foreground">
                  Envío real en espera de credenciales de Meta Cloud API
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Cargá <code className="font-mono">WHATSAPP_API_TOKEN</code>, <code className="font-mono">WHATSAPP_PHONE_NUMBER_ID</code> y <code className="font-mono">WHATSAPP_VERIFY_TOKEN</code> en Settings → Secrets para despachar mensajes reales.
                </p>
              </div>
            </div>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Destinatario</CardTitle>
              <CardDescription>
                Ingresá el número de WhatsApp del cliente o tu propio celular para pruebas (se normaliza automáticamente a formato internacional).
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1">
                <Input
                  placeholder="Ej: 11 5555-1234 o +54 9 11 5555-1234"
                  value={outboundPhone}
                  onChange={(e) => setOutboundPhone(e.target.value)}
                />
              </div>
              <Button
                variant="outline"
                disabled={sendingMode !== null}
                onClick={() => handleOutboundSend("test_connection")}
              >
                {sendingMode === "test_connection" ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 mr-2 text-emerald-600" />
                )}
                Enviar prueba de conexión
              </Button>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Send Official Trip Card */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Enviar ficha oficial de viaje</CardTitle>
                <CardDescription>
                  Despacha fecha, tarifa, duración, horarios, enlace directo de reserva y botones interactivos.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Viaje público próximo</Label>
                  <Select value={selectedTourId} onValueChange={setSelectedTourId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccioná un viaje..." />
                    </SelectTrigger>
                    <SelectContent>
                      {publicTours.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.destination} —{" "}
                          {parseTourDate(t.date).toLocaleDateString("es-AR", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Saludo o nota previa (opcional)</Label>
                  <Input
                    placeholder="Ej: ¡Hola María! Te paso los detalles del viaje que nos consultaste:"
                    value={customIntro}
                    onChange={(e) => setCustomIntro(e.target.value)}
                    maxLength={300}
                  />
                </div>

                <Button
                  className="w-full"
                  disabled={sendingMode !== null || publicTours.length === 0}
                  onClick={() => handleOutboundSend("staff_trip_card")}
                >
                  {sendingMode === "staff_trip_card" ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4 mr-2" />
                  )}
                  Enviar ficha de viaje por API
                </Button>
              </CardContent>
            </Card>

            {/* Send Custom Message */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Enviar mensaje directo</CardTitle>
                <CardDescription>
                  Útil para responder a clientes dentro de la ventana de atención de 24 horas de WhatsApp.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Mensaje</Label>
                  <Textarea
                    rows={4}
                    placeholder="Escribí el mensaje para el cliente..."
                    value={directMessage}
                    onChange={(e) => setDirectMessage(e.target.value)}
                    maxLength={1500}
                  />
                </div>
                <Button
                  variant="secondary"
                  className="w-full"
                  disabled={sendingMode !== null}
                  onClick={() => handleOutboundSend("staff_message")}
                >
                  {sendingMode === "staff_message" ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4 mr-2" />
                  )}
                  Enviar mensaje de texto
                </Button>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 4: BOT OPERATIONAL CONFIG */}
        <TabsContent value="config" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Comportamiento del asistente de WhatsApp</CardTitle>
              <CardDescription>
                Controlá qué responde el canal oficial, los textos institucionales y la visibilidad de tarifas y enlaces.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex items-center justify-between rounded-lg border p-3.5">
                  <div className="pr-3">
                    <p className="text-sm font-medium">Integración habilitada</p>
                    <p className="text-xs text-muted-foreground">
                      Activa el envío desde la web y el webhook oficial.
                    </p>
                  </div>
                  <Switch
                    checked={config.enabled !== false}
                    onCheckedChange={(v) => setConfig((prev) => ({ ...prev, enabled: v }))}
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border p-3.5">
                  <div className="pr-3">
                    <p className="text-sm font-medium">Respuesta automática 24/7</p>
                    <p className="text-xs text-muted-foreground">
                      Responde al instante mensajes entrantes de clientes.
                    </p>
                  </div>
                  <Switch
                    checked={config.autoReplyEnabled !== false}
                    onCheckedChange={(v) =>
                      setConfig((prev) => ({ ...prev, autoReplyEnabled: v }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border p-3.5">
                  <div className="pr-3">
                    <p className="text-sm font-medium">Respaldo inteligente con IA</p>
                    <p className="text-xs text-muted-foreground">
                      Contesta preguntas abiertas usando solo viajes públicos.
                    </p>
                  </div>
                  <Switch
                    checked={config.useAiFallback !== false}
                    onCheckedChange={(v) =>
                      setConfig((prev) => ({ ...prev, useAiFallback: v }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border p-3.5">
                  <div className="pr-3">
                    <p className="text-sm font-medium">Mostrar precios en fichas</p>
                    <p className="text-xs text-muted-foreground">
                      Incluye la tarifa vigente por persona en las respuestas.
                    </p>
                  </div>
                  <Switch
                    checked={config.includePrices !== false}
                    onCheckedChange={(v) =>
                      setConfig((prev) => ({ ...prev, includePrices: v }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border p-3.5 md:col-span-2">
                  <div className="pr-3">
                    <p className="text-sm font-medium">Incluir enlaces directos de reserva</p>
                    <p className="text-xs text-muted-foreground">
                      Agrega el link directo al formulario de reserva de cada viaje en tu web.
                    </p>
                  </div>
                  <Switch
                    checked={config.includeBookingLinks !== false}
                    onCheckedChange={(v) =>
                      setConfig((prev) => ({ ...prev, includeBookingLinks: v }))
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t">
                <div className="space-y-1.5">
                  <Label>Número de WhatsApp de la agencia (respaldo)</Label>
                  <Input
                    placeholder="Ej: 5491155551234"
                    value={config.displayPhoneNumber || ""}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, displayPhoneNumber: e.target.value }))
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    Se usa como respaldo directo si el cliente prefiere abrir WhatsApp manualmente.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label>Nota de horarios de atención</Label>
                  <Input
                    placeholder="Ej: Atención automática 24 hs · Asesores Lun a Vie 9-18 hs"
                    value={config.businessHoursNote || ""}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, businessHoursNote: e.target.value }))
                    }
                  />
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <Label>Mensaje de bienvenida</Label>
                  <Textarea
                    rows={3}
                    value={config.welcomeMessage || ""}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, welcomeMessage: e.target.value }))
                    }
                  />
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <Label>Nota al derivar a un asesor humano</Label>
                  <Textarea
                    rows={2}
                    value={config.awayMessage || ""}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, awayMessage: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button onClick={handleSaveConfig} disabled={savingConfig}>
                  {savingConfig && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Guardar configuración
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

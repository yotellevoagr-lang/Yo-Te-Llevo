"use client";

import { useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import {
  MessageSquare,
  Clock,
  LayoutGrid,
  Save,
  RotateCcw,
  Loader2,
  Sparkles,
  Check,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { getDocumentById, saveDocument } from "@/lib/firestore-services";
import type {
  AdminModuleVisibilityConfig,
  GeneralSettings,
  WhatsAppTemplatesConfig,
} from "@/lib/types";
import {
  ALL_MODULES_VISIBILITY,
  DEFAULT_WHATSAPP_TEMPLATES,
  SIMPLE_MODE_MODULE_VISIBILITY,
  WHATSAPP_TEMPLATE_META,
  WHATSAPP_TEMPLATE_VARIABLES,
  renderWhatsAppTemplate,
  resolveModuleVisibility,
  resolveReservationHoldConfig,
  resolveWhatsAppTemplates,
  type WhatsAppTemplateKey,
} from "@/lib/agency-operations-utils";
import { cn } from "@/lib/utils";

interface AgencyOperationsPanelProps {
  generalSettings: GeneralSettings | null;
  onSettingsUpdated?: (updated: GeneralSettings) => void;
}

const SAMPLE_PREVIEW_VARS = {
  nombre: "María Gómez",
  destino: "Bariloche Clásico",
  fecha: "15/07/2026",
  hora: "21:30 hs",
  asiento: "12",
  embarque: "Terminal Retiro",
  saldo: "$85.000",
  total: "$250.000",
};

const HOLD_HOUR_PRESETS = [12, 24, 48, 72];

const MODULE_TOGGLE_ITEMS: Array<{
  key: keyof Omit<AdminModuleVisibilityConfig, "simplifiedNav">;
  label: string;
  group: "Finanzas" | "Marketing" | "Mensajería" | "Operación";
  description: string;
}> = [
  {
    key: "weather",
    label: "Clima",
    group: "Operación",
    description: "Pronóstico del tiempo para tus destinos en el menú lateral y dentro de cada viaje.",
  },
  {
    key: "receipts",
    label: "Recibos",
    group: "Finanzas",
    description: "Comprobantes y recibos de pago dentro de Finanzas.",
  },
  {
    key: "billing",
    label: "Facturación ARCA",
    group: "Finanzas",
    description: "Emisión de facturas electrónicas ARCA / AFIP.",
  },
  {
    key: "analytics",
    label: "Analítica",
    group: "Finanzas",
    description: "Métricas de tráfico y conversiones del sitio.",
  },
  {
    key: "sellers",
    label: "Vendedores y comisiones",
    group: "Finanzas",
    description: "Liquidación de comisiones por vendedor.",
  },
  {
    key: "flyers",
    label: "Flyers y promos",
    group: "Marketing",
    description: "Material gráfico y banners promocionales.",
  },
  {
    key: "community",
    label: "Comunidad",
    group: "Marketing",
    description: "Publicaciones y novedades para viajeros.",
  },
  {
    key: "benefits",
    label: "Beneficios y cupones",
    group: "Marketing",
    description: "Códigos promocionales y canjes de clientes.",
  },
  {
    key: "raffles",
    label: "Sorteos",
    group: "Marketing",
    description: "Rifas, premios y tómbola para pasajeros.",
  },
  {
    key: "votes",
    label: "Votos por Zona",
    group: "Marketing",
    description: "Encuestas de próximos destinos y embarques.",
  },
  {
    key: "whatsapp",
    label: "WhatsApp API",
    group: "Mensajería",
    description: "Integración y bandeja de WhatsApp Cloud.",
  },
  {
    key: "chatbot",
    label: "Chatbot",
    group: "Mensajería",
    description: "Flujos automáticos de respuestas en la web.",
  },
];

export function AgencyOperationsPanel({
  generalSettings,
  onSettingsUpdated,
}: AgencyOperationsPanelProps) {
  const { toast } = useToast();

  const [templates, setTemplates] = useState<Required<WhatsAppTemplatesConfig>>(
    () => resolveWhatsAppTemplates(generalSettings?.whatsappTemplates)
  );
  const [activeTemplateKey, setActiveTemplateKey] =
    useState<WhatsAppTemplateKey>("bookingConfirmation");

  const initialHold = useMemo(
    () => resolveReservationHoldConfig(generalSettings),
    [generalSettings]
  );
  const [holdEnabled, setHoldEnabled] = useState<boolean>(initialHold.enabled);
  const [holdHours, setHoldHours] = useState<number>(initialHold.holdHours);

  const [moduleVis, setModuleVis] = useState<Required<AdminModuleVisibilityConfig>>(
    () => resolveModuleVisibility(generalSettings)
  );

  const [isSaving, setIsSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);

  useEffect(() => {
    if (!generalSettings) return;
    setTemplates(resolveWhatsAppTemplates(generalSettings.whatsappTemplates));
    const h = resolveReservationHoldConfig(generalSettings);
    setHoldEnabled(h.enabled);
    setHoldHours(h.holdHours);
    setModuleVis(resolveModuleVisibility(generalSettings));
  }, [generalSettings]);

  const insertVariable = (token: string) => {
    setTemplates((prev) => ({
      ...prev,
      [activeTemplateKey]: `${prev[activeTemplateKey]}${
        prev[activeTemplateKey].endsWith(" ") ? "" : " "
      }${token}`,
    }));
  };

  const handleSaveAll = async () => {
    setIsSaving(true);
    try {
      const latest = (await getDocumentById<GeneralSettings>("settings", "general")) || generalSettings || {};
      const safeHoldHours = Math.max(1, Math.min(720, Math.round(Number(holdHours) || 48)));

      const updated: GeneralSettings = {
        ...latest,
        whatsappTemplates: templates,
        moduleVisibility: moduleVis,
        bookingDefaults: {
          ...(latest.bookingDefaults || {}),
          pendingHoldAlertEnabled: holdEnabled,
          reservationHoldHours: safeHoldHours,
        },
        devFeatures: {
          ...(latest.devFeatures || {}),
          showBilling: moduleVis.billing,
          showCommunity: moduleVis.community,
          showBenefits: moduleVis.benefits,
        },
      };

      await saveDocument("settings", updated, "general");
      try {
        localStorage.setItem("ytl_general_settings", JSON.stringify(updated));
        window.dispatchEvent(new Event("storage"));
      } catch {
        // Ignore storage quota errors
      }
      onSettingsUpdated?.(updated);
      setSavedFlag(true);
      setTimeout(() => setSavedFlag(false), 2000);
      toast({
        title: "Configuración operativa guardada",
        description: "Las plantillas de WhatsApp, alertas y módulos visibles ya están activos.",
      });
    } catch {
      toast({
        title: "No se pudo guardar",
        description: "Verifica tu conexión e intenta nuevamente.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const activeTemplateMeta =
    WHATSAPP_TEMPLATE_META.find((m) => m.key === activeTemplateKey) || WHATSAPP_TEMPLATE_META[0];
  const previewMessage = renderWhatsAppTemplate(
    templates[activeTemplateKey],
    SAMPLE_PREVIEW_VARS
  );

  const enabledModulesCount = MODULE_TOGGLE_ITEMS.filter((item) => moduleVis[item.key]).length;

  return (
    <div className="space-y-5">
      <Tabs defaultValue="modules" className="w-full">
        <TabsList className="grid w-full grid-cols-3 h-auto p-1">
          <TabsTrigger value="modules" className="text-xs py-2 gap-1.5">
            <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Módulos y Menú</span>
          </TabsTrigger>
          <TabsTrigger value="whatsapp" className="text-xs py-2 gap-1.5">
            <MessageSquare className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Plantillas WhatsApp</span>
          </TabsTrigger>
          <TabsTrigger value="alerts" className="text-xs py-2 gap-1.5">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Reservas sin seña</span>
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Visible Modules */}
        <TabsContent value="modules" className="space-y-4 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-muted-foreground tabular-nums">
              {enabledModulesCount} de {MODULE_TOGGLE_ITEMS.length} módulos opcionales activos
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1.5"
                onClick={() =>
                  setModuleVis((prev) => ({
                    ...SIMPLE_MODE_MODULE_VISIBILITY,
                    simplifiedNav: prev.simplifiedNav,
                  }))
                }
              >
                <Sparkles className="h-3.5 w-3.5" />
                Modo Simple (Esencial)
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 text-xs"
                onClick={() =>
                  setModuleVis((prev) => ({
                    ...ALL_MODULES_VISIBILITY,
                    simplifiedNav: prev.simplifiedNav,
                  }))
                }
              >
                Activar todo
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {MODULE_TOGGLE_ITEMS.map((item) => (
              <div
                key={item.key}
                className="flex items-start justify-between gap-3 p-3 rounded-lg border border-border bg-background"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold flex items-center gap-1.5">
                    <span>{item.label}</span>
                    <span className="text-[10px] font-normal text-muted-foreground">
                      · {item.group}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                    {item.description}
                  </p>
                </div>
                <Switch
                  checked={moduleVis[item.key]}
                  onCheckedChange={(v) =>
                    setModuleVis((prev) => ({ ...prev, [item.key]: v }))
                  }
                  aria-label={`Mostrar ${item.label}`}
                />
              </div>
            ))}
          </div>
        </TabsContent>

        {/* Tab 2: Editable WhatsApp Templates */}
        <TabsContent value="whatsapp" className="space-y-4 pt-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {WHATSAPP_TEMPLATE_META.map((meta) => (
              <button
                key={meta.key}
                type="button"
                onClick={() => setActiveTemplateKey(meta.key)}
                className={cn(
                  "text-left px-3 py-2 rounded-md border text-xs transition-colors",
                  activeTemplateKey === meta.key
                    ? "border-primary bg-primary/10 text-foreground font-semibold"
                    : "border-border bg-background hover:bg-muted/50 text-muted-foreground"
                )}
              >
                <div className="truncate">{meta.label}</div>
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <Label className="text-xs font-semibold">{activeTemplateMeta.label}</Label>
                <p className="text-[11px] text-muted-foreground">
                  {activeTemplateMeta.description}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs gap-1 text-muted-foreground"
                onClick={() =>
                  setTemplates((prev) => ({
                    ...prev,
                    [activeTemplateKey]: DEFAULT_WHATSAPP_TEMPLATES[activeTemplateKey],
                  }))
                }
              >
                <RotateCcw className="h-3 w-3" />
                Restaurar
              </Button>
            </div>

            <Textarea
              rows={4}
              value={templates[activeTemplateKey]}
              onChange={(e) =>
                setTemplates((prev) => ({
                  ...prev,
                  [activeTemplateKey]: e.target.value,
                }))
              }
              className="text-sm font-normal bg-background"
            />

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground mr-1">Insertar dato:</span>
              {WHATSAPP_TEMPLATE_VARIABLES.map((v) => (
                <button
                  key={v.token}
                  type="button"
                  onClick={() => insertVariable(v.token)}
                  className="px-2 py-1 rounded border border-border bg-muted/40 hover:bg-muted text-[11px] font-mono transition-colors"
                  title={`Insertar ${v.label}`}
                >
                  {v.token}
                </button>
              ))}
            </div>
          </div>

          {/* Live WhatsApp Message Preview */}
          <div className="rounded-lg border border-border bg-muted/25 p-3.5 space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Vista previa con datos de ejemplo
            </div>
            <p className="text-xs leading-relaxed whitespace-pre-wrap text-foreground">
              {previewMessage}
            </p>
          </div>
        </TabsContent>

        {/* Tab 3: Pending Reservation Hold Alert */}
        <TabsContent value="alerts" className="space-y-4 pt-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg border border-border bg-muted/20">
            <div className="space-y-0.5">
              <div className="text-sm font-medium">Alertar reservas pendientes sin seña</div>
              <p className="text-xs text-muted-foreground">
                Resalta en Reservas y en el Centro del Viaje las reservas en estado Pendiente que superen el plazo configurado sin completar su seña.
              </p>
            </div>
            <Switch
              checked={holdEnabled}
              onCheckedChange={setHoldEnabled}
              aria-label="Activar alertas de reservas sin seña"
            />
          </div>

          {holdEnabled && (
            <div className="space-y-3 p-3.5 rounded-lg border border-border bg-background">
              <Label className="text-xs font-semibold">Plazo máximo antes de marcar alerta (horas)</Label>
              <div className="flex flex-wrap items-center gap-2">
                {HOLD_HOUR_PRESETS.map((h) => (
                  <Button
                    key={h}
                    type="button"
                    size="sm"
                    variant={holdHours === h ? "default" : "outline"}
                    className="h-8 text-xs tabular-nums"
                    onClick={() => setHoldHours(h)}
                  >
                    {h} horas
                  </Button>
                ))}
                <div className="flex items-center gap-1.5 ml-1">
                  <Input
                    type="number"
                    min={1}
                    max={720}
                    value={holdHours}
                    onChange={(e) => setHoldHours(Math.max(1, Number(e.target.value) || 1))}
                    className="h-8 w-20 text-xs tabular-nums"
                  />
                  <span className="text-xs text-muted-foreground">hs</span>
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Si una reserva sigue en estado <strong>Pendiente</strong> sin pago total pasadas{" "}
                <strong className="tabular-nums">{holdHours} horas</strong>, aparecerá marcada para recordarle el pago o liberar la butaca.
              </p>
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Save Action Footer */}
      <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
        <Button onClick={handleSaveAll} disabled={isSaving} size="sm" className="h-9 px-4 text-xs">
          {isSaving ? (
            <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
          ) : savedFlag ? (
            <Check className="h-3.5 w-3.5 mr-1.5" />
          ) : (
            <Save className="h-3.5 w-3.5 mr-1.5" />
          )}
          {savedFlag ? "Guardado" : "Guardar configuración operativa"}
        </Button>
      </div>
    </div>
  );
}

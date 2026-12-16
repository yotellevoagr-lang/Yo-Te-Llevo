"use client";

import { useState, useMemo, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Download,
  Loader2,
  Palette,
  Save,
  Check,
  Image as ImageIcon,
  FileText,
} from "lucide-react";
import type { ArcaInvoiceDesign, ArcaSettings } from "@/lib/types";
import {
  DEFAULT_INVOICE_DESIGN,
  INVOICE_BRAND_PALETTES,
  INVOICE_TEMPLATE_OPTIONS,
  buildSampleArcaInvoice,
  resolveInvoiceDesignSpec,
} from "@/lib/arca-invoice-design";
import {
  IVA_CONDITIONS,
  VOUCHER_META,
  arcaDateToDisplay,
  buildArcaQrUrl,
  formatCuit,
  formatCurrencyAr,
  formatVoucherNumber,
} from "@/lib/arca-utils";
import { downloadOfficialArcaPdf, generateArcaQrDataUrl } from "@/lib/arca-pdf";
import { uploadFileToStorage } from "@/lib/storage-service";
import { cn, getDisplayUrl } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

interface InvoiceDesignStudioProps {
  settings: ArcaSettings;
  siteLogoUrl?: string | null;
  saving?: boolean;
  onChangeDesign: (nextDesign: ArcaInvoiceDesign) => void;
  onChangeFooterNote: (footerNote: string) => void;
  onSaveSettings: () => Promise<void> | void;
}

const PREVIEW_VOUCHER_TYPES = [
  { code: 1, label: "Factura A" },
  { code: 6, label: "Factura B" },
  { code: 11, label: "Factura C" },
  { code: 3, label: "Nota Crédito A" },
  { code: 8, label: "Nota Crédito B" },
  { code: 13, label: "Nota Crédito C" },
  { code: 2, label: "Nota Débito A" },
  { code: 7, label: "Nota Débito B" },
  { code: 12, label: "Nota Débito C" },
];

export function InvoiceDesignStudio({
  settings,
  siteLogoUrl,
  saving = false,
  onChangeDesign,
  onChangeFooterNote,
  onSaveSettings,
}: InvoiceDesignStudioProps) {
  const { toast } = useToast();
  const [previewVoucherType, setPreviewVoucherType] = useState<number>(
    settings.defaultVoucherType || 11
  );
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [downloadingSample, setDownloadingSample] = useState(false);
  const [sampleQrUrl, setSampleQrUrl] = useState<string>("");

  const currentDesign: ArcaInvoiceDesign = useMemo(
    () => ({
      ...DEFAULT_INVOICE_DESIGN,
      ...(settings.invoiceDesign || {}),
    }),
    [settings.invoiceDesign]
  );

  const spec = useMemo(
    () =>
      resolveInvoiceDesignSpec(previewVoucherType, currentDesign, {
        siteLogoUrl,
        legacySettingsLogoUrl: settings.logoUrl,
      }),
    [previewVoucherType, currentDesign, siteLogoUrl, settings.logoUrl]
  );

  const sampleInvoice = useMemo(
    () => buildSampleArcaInvoice(previewVoucherType, settings),
    [previewVoucherType, settings]
  );

  const meta = VOUCHER_META[previewVoucherType] || VOUCHER_META[11];

  useEffect(() => {
    const qrPayloadUrl = buildArcaQrUrl(sampleInvoice, settings.cuit || "30712345679");
    generateArcaQrDataUrl(qrPayloadUrl)
      .then(setSampleQrUrl)
      .catch(() => setSampleQrUrl(""));
  }, [sampleInvoice, settings.cuit]);

  const updateDesign = (patch: Partial<ArcaInvoiceDesign>) => {
    onChangeDesign({
      ...currentDesign,
      ...patch,
    });
  };

  const handleUploadInvoiceLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const uploadedUrl = await uploadFileToStorage(file, "settings");
      updateDesign({
        logoUrl: uploadedUrl,
        useSiteLogo: false,
        showLogo: true,
      });
      toast({
        title: "Logo de factura cargado",
        description: "Presioná 'Guardar Diseño' para aplicarlo a todas tus facturas.",
      });
    } catch {
      toast({
        title: "Error al subir logo",
        description: "No se pudo subir el archivo seleccionado.",
        variant: "destructive",
      });
    } finally {
      setUploadingLogo(false);
      e.target.value = "";
    }
  };

  const handleDownloadSamplePdf = async () => {
    setDownloadingSample(true);
    try {
      await downloadOfficialArcaPdf(sampleInvoice, settings, {
        includeDuplicate: false,
        siteLogoUrl,
      });
      toast({
        title: `PDF de muestra descargado (${meta.name})`,
        description: "Verificá cómo se ve el logo, los colores y el QR en formato A4 real.",
      });
    } catch (error) {
      console.error("Error generating sample ARCA PDF:", error);
      toast({
        title: "Error al generar PDF",
        description: "No se pudo generar el comprobante de muestra.",
        variant: "destructive",
      });
    } finally {
      setDownloadingSample(false);
    }
  };

  const brandDisplayName = (
    settings.nombreFantasia ||
    settings.razonSocial ||
    "YO TE LLEVO"
  ).toUpperCase();

  const activeLogoDisplay = spec.logoUrl ? getDisplayUrl(spec.logoUrl) : "";
  const emitterIva =
    IVA_CONDITIONS[Number(settings.ivaCondition || 6)] || "Responsable Monotributo";
  const emitterAddr =
    [settings.domicilio, settings.ciudad, settings.provincia].filter(Boolean).join(", ") ||
    "Av. Principal 1234, Buenos Aires";

  const isDarkCopyStrip = spec.template === "ejecutivo" || spec.template === "turismo";
  const softTintCss = `rgb(${spec.softTintRgb[0]}, ${spec.softTintRgb[1]}, ${spec.softTintRgb[2]})`;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left Controls (5 cols) */}
      <Card className="xl:col-span-5 border-border/80">
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Palette className="w-5 h-5 text-primary" />
            Estudio de Diseño de Facturas
          </CardTitle>
          <CardDescription>
            Personalizá la identidad visual corporativa de tus comprobantes ARCA con el logo de tu empresa. Cada tipo de factura mantiene validez fiscal oficial con CAE y QR.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          {/* 1. Template selection */}
          <div className="space-y-2.5">
            <Label className="text-xs font-semibold text-muted-foreground">
              1. Plantilla corporativa
            </Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {INVOICE_TEMPLATE_OPTIONS.map((tpl) => {
                const selected = currentDesign.template === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => updateDesign({ template: tpl.id })}
                    className={cn(
                      "text-left p-3 rounded-xl border transition-colors space-y-1",
                      selected
                        ? "border-primary bg-primary/5"
                        : "border-border/80 bg-card hover:bg-muted/40"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground">{tpl.name}</span>
                      {selected && <Check className="h-4 w-4 text-primary shrink-0" />}
                    </div>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      {tpl.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Logo management */}
          <div className="space-y-3 pt-4 border-t border-border/60">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-muted-foreground">
                2. Logo de la empresa en las facturas
              </Label>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-muted-foreground">Mostrar logo</span>
                <Switch
                  checked={currentDesign.showLogo !== false}
                  onCheckedChange={(v) => updateDesign({ showLogo: v })}
                />
              </div>
            </div>

            <div className="flex items-center gap-3 p-3 rounded-xl border border-border/80 bg-muted/20">
              <div className="h-14 w-14 rounded-lg bg-white border border-border/70 flex items-center justify-center overflow-hidden shrink-0 p-1">
                {activeLogoDisplay ? (
                  <img
                    src={activeLogoDisplay}
                    alt="Logo de factura"
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <ImageIcon className="h-6 w-6 text-muted-foreground/50" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-semibold text-foreground truncate">
                  {activeLogoDisplay
                    ? currentDesign.useSiteLogo !== false && siteLogoUrl
                      ? "Usando el logo principal del sitio"
                      : "Usando logo personalizado de facturación"
                    : "Sin logo cargado todavía"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {siteLogoUrl
                    ? "Se sincroniza automáticamente con Configuración → Branding."
                    : "Subí un logo aquí o en Configuración → Branding."}
                </p>
              </div>
            </div>

            {siteLogoUrl && (
              <div className="flex items-center justify-between text-xs px-1">
                <span>Usar automáticamente el logo principal del sitio</span>
                <Switch
                  checked={currentDesign.useSiteLogo !== false}
                  onCheckedChange={(v) => updateDesign({ useSiteLogo: v })}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="arcaInvoiceLogoUpload" className="text-xs">
                Subir un logo exclusivo para facturas (opcional)
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id="arcaInvoiceLogoUpload"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={uploadingLogo}
                  onChange={handleUploadInvoiceLogo}
                  className="h-9 text-xs file:mr-2.5 file:py-1 file:px-2.5 file:rounded file:border-0 file:bg-primary/10 file:text-primary file:font-semibold"
                />
                {uploadingLogo && <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />}
              </div>
            </div>
          </div>

          {/* 3. Colors & Per-Voucher Identity */}
          <div className="space-y-3 pt-4 border-t border-border/60">
            <Label className="text-xs font-semibold text-muted-foreground">
              3. Paleta corporativa e identidad por comprobante
            </Label>

            <div className="flex flex-wrap gap-2">
              {INVOICE_BRAND_PALETTES.map((pal) => (
                <button
                  key={pal.label}
                  type="button"
                  onClick={() =>
                    updateDesign({
                      primaryColor: pal.primaryColor,
                      secondaryColor: pal.secondaryColor,
                    })
                  }
                  aria-label={`Paleta ${pal.label}`}
                  title={pal.label}
                  className={cn(
                    "w-8 h-8 rounded-full border-2 transition-transform",
                    (currentDesign.primaryColor || "").toLowerCase() ===
                      pal.primaryColor.toLowerCase()
                      ? "border-foreground scale-110"
                      : "border-border/70"
                  )}
                  style={{
                    background: `linear-gradient(135deg, ${pal.primaryColor} 55%, ${pal.secondaryColor} 55%)`,
                  }}
                />
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-border/70 bg-background text-xs">
                <span className="text-muted-foreground">Color principal</span>
                <input
                  type="color"
                  value={currentDesign.primaryColor || "#E95289"}
                  onChange={(e) => updateDesign({ primaryColor: e.target.value })}
                  className="w-6 h-5 cursor-pointer bg-transparent border-0 p-0"
                />
              </label>
              <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-border/70 bg-background text-xs">
                <span className="text-muted-foreground">Color oscuro</span>
                <input
                  type="color"
                  value={currentDesign.secondaryColor || "#0F172A"}
                  onChange={(e) => updateDesign({ secondaryColor: e.target.value })}
                  className="w-6 h-5 cursor-pointer bg-transparent border-0 p-0"
                />
              </label>
            </div>

            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-medium text-foreground">
                    Identidad visual única por tipo de comprobante
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Factura A (Azul), B (Esmeralda), C (Marca), NC (Ámbar) y ND (Índigo).
                  </p>
                </div>
                <Switch
                  checked={currentDesign.showVoucherColorIdentity !== false}
                  onCheckedChange={(v) => updateDesign({ showVoucherColorIdentity: v })}
                />
              </div>

              <div className="flex items-center justify-between gap-3 text-xs">
                <span>Banda destacada en Importe Total</span>
                <Switch
                  checked={currentDesign.showSummaryBanner !== false}
                  onCheckedChange={(v) => updateDesign({ showSummaryBanner: v })}
                />
              </div>
            </div>
          </div>

          {/* 4. Tagline & Footer */}
          <div className="space-y-3 pt-4 border-t border-border/60">
            <Label className="text-xs font-semibold text-muted-foreground">
              4. Textos institucionales del comprobante
            </Label>
            <div className="space-y-1.5">
              <Label htmlFor="invoiceTagline" className="text-xs">
                Bajada / Slogan debajo del nombre de empresa
              </Label>
              <Input
                id="invoiceTagline"
                value={currentDesign.tagline ?? ""}
                onChange={(e) => updateDesign({ tagline: e.target.value })}
                placeholder="Ej: Viajes grupales · Turismo Nacional e Internacional"
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invoiceFooterNoteDesign" className="text-xs">
                Leyenda al pie en todas las facturas (opcional)
              </Label>
              <Textarea
                id="invoiceFooterNoteDesign"
                value={settings.footerNote || ""}
                onChange={(e) => onChangeFooterNote(e.target.value)}
                placeholder="Ej: Gracias por elegir Yo Te Llevo. Consultas: ventas@yotellevo.com.ar"
                rows={2}
                className="text-xs"
              />
            </div>
          </div>

          {/* Save & Sample Actions */}
          <div className="flex flex-wrap gap-2 pt-2 border-t border-border/60">
            <Button
              type="button"
              onClick={onSaveSettings}
              disabled={saving || uploadingLogo}
              className="flex-1"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Save className="h-4 w-4 mr-2" />
              )}
              Guardar Diseño
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleDownloadSamplePdf}
              disabled={downloadingSample}
            >
              {downloadingSample ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Download className="h-4 w-4 mr-2" />
              )}
              PDF de muestra
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Right Live A4 Preview Sheet (7 cols) */}
      <div className="xl:col-span-7 space-y-4">
        <Card className="border-border/80">
          <CardContent className="p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <FileText className="h-4 w-4 text-primary" />
                <span>Vista previa en vivo por tipo de factura</span>
              </div>
              <span className="text-xs text-muted-foreground tabular-nums">
                {meta.name} · Cód. {String(meta.code).padStart(2, "0")}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {PREVIEW_VOUCHER_TYPES.map((vt) => {
                const active = previewVoucherType === vt.code;
                return (
                  <button
                    key={vt.code}
                    type="button"
                    onClick={() => setPreviewVoucherType(vt.code)}
                    className={cn(
                      "px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap",
                      active
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background text-muted-foreground border-border/70 hover:text-foreground hover:bg-muted/50"
                    )}
                  >
                    {vt.label}
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Simulated A4 Paper Preview */}
        <div className="rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-lg overflow-hidden">
          {/* Top Accent Bar */}
          {(spec.template === "turismo" || spec.template === "moderno") && (
            <div className="h-2 w-full flex">
              {spec.showCornerAccent && spec.template === "turismo" && (
                <div className="w-[36%] h-full" style={{ backgroundColor: spec.secondaryHex }} />
              )}
              <div className="flex-1 h-full" style={{ backgroundColor: spec.voucherAccentHex }} />
            </div>
          )}

          <div
            className={cn(
              "p-5 sm:p-7 space-y-4",
              spec.template === "clasico" && "m-3 border-2 border-slate-800"
            )}
          >
            {/* Copy Header Strip */}
            <div
              className="w-full py-1.5 px-3 text-center text-[11px] font-bold tracking-wider uppercase rounded"
              style={
                isDarkCopyStrip
                  ? { backgroundColor: spec.secondaryHex, color: "#FFFFFF" }
                  : {
                      backgroundColor: softTintCss,
                      color: spec.voucherAccentHex,
                      border: `1px solid ${spec.voucherAccentHex}`,
                    }
              }
            >
              ORIGINAL · {spec.documentKindLabel} ({spec.voucherBadgeSubtitle})
            </div>

            {/* Emitter & Voucher Box */}
            <div
              className="relative grid grid-cols-1 md:grid-cols-2 border border-slate-300 rounded-sm overflow-hidden"
              style={
                spec.template === "turismo"
                  ? { backgroundColor: "#FAFBFD" }
                  : undefined
              }
            >
              {/* Left Column: Logo + Emitter */}
              <div className="p-4 space-y-3 border-b md:border-b-0 md:border-r border-slate-300">
                <div className="flex items-start gap-3 pr-8">
                  {activeLogoDisplay && (
                    <div className="h-14 w-14 rounded-lg bg-white border border-slate-200 p-1 flex items-center justify-center shrink-0 shadow-xs">
                      <img
                        src={activeLogoDisplay}
                        alt={brandDisplayName}
                        referrerPolicy="no-referrer"
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p
                      className="text-sm sm:text-base font-extrabold leading-tight truncate"
                      style={{ color: spec.secondaryHex }}
                    >
                      {brandDisplayName}
                    </p>
                    {spec.tagline && (
                      <p
                        className="text-[11px] font-medium mt-0.5 leading-snug"
                        style={{ color: spec.voucherAccentHex }}
                      >
                        {spec.tagline}
                      </p>
                    )}
                  </div>
                </div>

                <div className="text-[11px] space-y-1 text-slate-700 pt-1">
                  <p>
                    <strong className="text-slate-900">Razón Social:</strong>{" "}
                    {settings.razonSocial || "YO TE LLEVO S.A.S."}
                  </p>
                  <p>
                    <strong className="text-slate-900">Domicilio:</strong> {emitterAddr}
                  </p>
                  <p>
                    <strong className="text-slate-900">Condición IVA:</strong> {emitterIva}
                  </p>
                </div>
              </div>

              {/* Floating Center Letter Seal */}
              <div className="hidden md:flex flex-col items-center justify-center absolute left-1/2 -translate-x-1/2 top-2 w-14 h-14 rounded-md text-white shadow-sm z-10"
                style={{ backgroundColor: spec.voucherAccentHex }}
              >
                <span className="text-2xl font-extrabold leading-none">{meta.letter}</span>
                <span className="text-[9px] font-bold mt-0.5">
                  COD. {String(meta.code).padStart(2, "0")}
                </span>
              </div>

              {/* Right Column: Voucher Info */}
              <div
                className="p-4 md:pl-10 space-y-1.5 text-[11px] text-slate-700"
                style={
                  spec.template === "ejecutivo" ? { backgroundColor: softTintCss } : undefined
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <p
                    className="text-sm sm:text-base font-extrabold uppercase tracking-tight"
                    style={{ color: spec.voucherAccentHex }}
                  >
                    {meta.name}
                  </p>
                  <span
                    className="md:hidden px-2 py-0.5 rounded text-white text-xs font-extrabold"
                    style={{ backgroundColor: spec.voucherAccentHex }}
                  >
                    {meta.letter}
                  </span>
                </div>
                <p className="font-mono font-bold text-slate-800 tabular-nums">
                  N° {formatVoucherNumber(sampleInvoice.puntoVenta, sampleInvoice.invoiceNumber)}
                </p>
                <div className="pt-1 space-y-0.5 tabular-nums">
                  <p>
                    <strong className="text-slate-900">Fecha de Emisión:</strong>{" "}
                    {arcaDateToDisplay(sampleInvoice.date)}
                  </p>
                  <p>
                    <strong className="text-slate-900">CUIT:</strong>{" "}
                    {formatCuit(settings.cuit || "30712345679")}
                  </p>
                  <p>
                    <strong className="text-slate-900">Ingresos Brutos:</strong>{" "}
                    {settings.ingresosBrutos || formatCuit(settings.cuit || "30712345679")}
                  </p>
                  <p>
                    <strong className="text-slate-900">Inicio de Actividades:</strong>{" "}
                    {settings.inicioActividades || "01/03/2021"}
                  </p>
                </div>
              </div>
            </div>

            {/* Service Period Strip */}
            <div
              className="grid grid-cols-1 sm:grid-cols-3 gap-1 px-3 py-1.5 text-[11px] font-semibold border border-slate-300 tabular-nums"
              style={{ backgroundColor: softTintCss, color: spec.secondaryHex }}
            >
              <span>Desde: {arcaDateToDisplay(sampleInvoice.serviceFrom)}</span>
              <span>Hasta: {arcaDateToDisplay(sampleInvoice.serviceTo)}</span>
              <span className="sm:text-right">
                Vto. pago: {arcaDateToDisplay(sampleInvoice.paymentDueDate)}
              </span>
            </div>

            {/* Receiver Box */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 p-3 border border-slate-300 text-[11px] text-slate-700">
              <p>
                <strong className="text-slate-900">{sampleInvoice.clientDocTypeName}:</strong>{" "}
                <span className="tabular-nums">{sampleInvoice.clientDocNumber}</span>
              </p>
              <p>
                <strong className="text-slate-900">Receptor:</strong> {sampleInvoice.clientName}
              </p>
              <p>
                <strong className="text-slate-900">Condición IVA:</strong>{" "}
                {sampleInvoice.clientIvaConditionName}
              </p>
              <p>
                <strong className="text-slate-900">Condición venta:</strong>{" "}
                {sampleInvoice.saleCondition}
              </p>
              {sampleInvoice.associatedVoucher && (
                <p className="sm:col-span-2 pt-0.5">
                  <strong style={{ color: spec.voucherAccentHex }}>Comprobante Asociado:</strong>{" "}
                  {VOUCHER_META[sampleInvoice.associatedVoucher.tipo]?.name} N°{" "}
                  {formatVoucherNumber(
                    sampleInvoice.associatedVoucher.ptoVta,
                    sampleInvoice.associatedVoucher.nro
                  )}
                </p>
              )}
            </div>

            {/* Items Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-sm">
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr
                    style={{
                      backgroundColor:
                        spec.template === "clasico"
                          ? "#F1F5F9"
                          : spec.template === "moderno"
                          ? spec.voucherAccentHex
                          : spec.secondaryHex,
                      color: spec.template === "clasico" ? "#0F172A" : "#FFFFFF",
                    }}
                  >
                    <th className="text-left px-2.5 py-2 font-semibold">Descripción</th>
                    <th className="text-right px-2 py-2 font-semibold">Cant.</th>
                    <th className="text-right px-2 py-2 font-semibold">P. Unit.</th>
                    {meta.discriminatesIva && (
                      <th className="text-right px-2 py-2 font-semibold">IVA</th>
                    )}
                    <th className="text-right px-2.5 py-2 font-semibold">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sampleInvoice.items.map((item, idx) => (
                    <tr key={item.id} className={idx % 2 === 1 ? "bg-slate-50" : "bg-white"}>
                      <td className="px-2.5 py-2 text-slate-800">{item.description}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{item.quantity}</td>
                      <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">
                        {formatCurrencyAr(
                          meta.discriminatesIva || meta.noIva
                            ? item.unitPrice
                            : item.unitPrice * (1 + item.ivaRate / 100)
                        )}
                      </td>
                      {meta.discriminatesIva && (
                        <td className="px-2 py-2 text-right tabular-nums">{item.ivaRate}%</td>
                      )}
                      <td className="px-2.5 py-2 text-right font-semibold tabular-nums whitespace-nowrap">
                        {formatCurrencyAr(item.total ?? item.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals Summary Box */}
            <div className="grid grid-cols-1 sm:grid-cols-12 border border-slate-300 overflow-hidden">
              <div className="sm:col-span-7 p-3 space-y-1 text-[11px] bg-slate-50/70">
                <p className="font-bold" style={{ color: spec.secondaryHex }}>
                  {brandDisplayName}
                </p>
                <p className="text-slate-600">
                  {settings.footerNote ||
                    spec.tagline ||
                    "Comprobante electrónico autorizado por ARCA."}
                </p>
                {!meta.discriminatesIva && !meta.noIva && sampleInvoice.ivaAmount > 0 && (
                  <p className="text-[10px] text-slate-500 pt-1 tabular-nums">
                    IVA Contenido (Ley 27.743): {formatCurrencyAr(sampleInvoice.ivaAmount)}
                  </p>
                )}
              </div>

              <div className="sm:col-span-5 flex flex-col justify-between border-t sm:border-t-0 sm:border-l border-slate-300">
                <div className="p-3 space-y-1 text-[11px] tabular-nums">
                  {meta.discriminatesIva ? (
                    <>
                      <div className="flex justify-between">
                        <span className="text-slate-600">Neto Gravado:</span>
                        <span>{formatCurrencyAr(sampleInvoice.netoGravado ?? 0)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600">IVA 21%:</span>
                        <span>{formatCurrencyAr(sampleInvoice.ivaAmount)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between">
                      <span className="text-slate-600">Subtotal:</span>
                      <span>{formatCurrencyAr(sampleInvoice.total)}</span>
                    </div>
                  )}
                </div>

                <div
                  className="px-3 py-2 flex items-center justify-between text-xs font-extrabold tabular-nums"
                  style={
                    spec.showSummaryBanner
                      ? { backgroundColor: spec.voucherAccentHex, color: "#FFFFFF" }
                      : { color: spec.voucherAccentHex, borderTop: "1px solid #CBD5E1" }
                  }
                >
                  <span>TOTAL</span>
                  <span>{formatCurrencyAr(sampleInvoice.total)}</span>
                </div>
              </div>
            </div>

            {/* Bottom ARCA QR + CAE Footer */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200">
              <div className="flex items-center gap-3">
                {sampleQrUrl ? (
                  <img
                    src={sampleQrUrl}
                    alt="QR ARCA muestra"
                    className="h-16 w-16 border border-slate-300 p-0.5 bg-white shrink-0"
                  />
                ) : (
                  <div className="h-16 w-16 border border-slate-300 bg-slate-100 shrink-0" />
                )}
                <div className="text-[10px] text-slate-600 space-y-0.5 max-w-[240px]">
                  <p className="text-xs font-extrabold" style={{ color: spec.secondaryHex }}>
                    ARCA
                  </p>
                  <p className="font-semibold text-slate-700">Comprobante Autorizado</p>
                  <p>Verificable mediante código QR oficial RG 4892.</p>
                </div>
              </div>

              <div className="text-[11px] sm:text-right space-y-0.5 tabular-nums">
                <p className="font-bold text-slate-900">
                  CAE N°: <span className="font-mono">{sampleInvoice.cae}</span>
                </p>
                <p className="text-slate-700">
                  Vto. CAE: {arcaDateToDisplay(sampleInvoice.caeExpiration)}
                </p>
                <p className="text-[10px] text-slate-500">Pág. 1/1 · ORIGINAL</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

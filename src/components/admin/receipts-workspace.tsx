"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toPng } from "html-to-image";
import jsPDF from "jspdf";
import {
  Download,
  Eraser,
  FileImage,
  FileText,
  Loader2,
  Maximize,
  Pencil,
  Printer,
  Receipt as ReceiptIcon,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SearchableSelect } from "@/components/searchable-select";
import { useToast } from "@/hooks/use-toast";
import { cn, generateDisplayID, getDisplayUrl } from "@/lib/utils";
import { getAllFromCollection_client, getDocumentById, saveDocument } from "@/lib/firestore-services";
import type {
  BoardingPoint,
  GeneralSettings,
  Passenger,
  Reservation,
  Seller,
  Tour,
} from "@/lib/types";
import {
  EMPTY_RECEIPT_TEMPLATE,
  buildResolvedReceiptData,
  getPageDimensions,
  isFieldResizable,
  resolveFieldText,
  type ReceiptTemplate,
  type ReceiptTemplates,
} from "@/lib/receipt-utils";
import { computeReservationFinancialSummary, formatMoney, parseFirestoreDate } from "@/lib/reservation-utils";
import { ReceiptTemplateDesigner } from "./receipt-template-designer";

export interface ReceiptsInitialData {
  reservations: Reservation[];
  tours: Tour[];
  passengers: Passenger[];
  boardingPoints: BoardingPoint[];
  sellers: Seller[];
  generalSettings: GeneralSettings | null;
  templates: ReceiptTemplates;
}

export interface ReceiptsWorkspaceProps {
  /** Optional preloaded data (useful for previews/testing; omits Firestore fetch if provided) */
  initialData?: ReceiptsInitialData;
  defaultTourId?: string;
  defaultReservationId?: string;
  onSaveTemplateOverride?: (tab: "template1" | "template2", updated: ReceiptTemplate) => Promise<void>;
}

export function ReceiptsWorkspace({
  initialData,
  defaultTourId = "",
  defaultReservationId = "",
  onSaveTemplateOverride,
}: ReceiptsWorkspaceProps) {
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(!initialData);
  const [reservations, setReservations] = useState<Reservation[]>(initialData?.reservations || []);
  const [tours, setTours] = useState<Tour[]>(initialData?.tours || []);
  const [passengers, setPassengers] = useState<Passenger[]>(initialData?.passengers || []);
  const [boardingPoints, setBoardingPoints] = useState<BoardingPoint[]>(
    initialData?.boardingPoints || []
  );
  const [sellers, setSellers] = useState<Seller[]>(initialData?.sellers || []);
  const [generalSettings, setGeneralSettings] = useState<GeneralSettings | null>(
    initialData?.generalSettings || null
  );
  const [templates, setTemplates] = useState<ReceiptTemplates>(
    initialData?.templates || {
      template1: { ...EMPTY_RECEIPT_TEMPLATE },
      template2: { ...EMPTY_RECEIPT_TEMPLATE },
    }
  );

  const [receiptMode, setReceiptMode] = useState<"reservation" | "manual">("reservation");
  const [includePastTours, setIncludePastTours] = useState<boolean>(false);
  const [selectedTourId, setSelectedTourId] = useState<string>(defaultTourId);
  const [selectedReservationId, setSelectedReservationId] = useState<string>(defaultReservationId);
  const [editableTexts, setEditableTexts] = useState<Record<string, string>>({});
  const [previewZoom, setPreviewZoom] = useState<number>(0.78);
  const [isExporting, setIsExporting] = useState<"pdf" | "png" | "print" | null>(null);
  const [isDesignerOpen, setIsDesignerOpen] = useState(false);

  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const previewContainerRef = useRef<HTMLDivElement>(null);

  const fetchData = useCallback(async () => {
    if (initialData) return;
    setIsLoading(true);
    try {
      const [
        resData,
        toursData,
        passData,
        bpData,
        sellersData,
        settingsDoc,
        templatesDoc,
        legacyTemplateDoc,
      ] = await Promise.all([
        getAllFromCollection_client<Reservation>("reservations"),
        getAllFromCollection_client<Tour>("tours"),
        getAllFromCollection_client<Passenger>("passengers"),
        getAllFromCollection_client<BoardingPoint>("boarding_points"),
        getAllFromCollection_client<Seller>("sellers"),
        getDocumentById<GeneralSettings>("settings", "general"),
        getDocumentById<ReceiptTemplates>("settings", "receiptTemplates"),
        getDocumentById<ReceiptTemplate>("settings", "receiptTemplate"),
      ]);

      setReservations(resData);
      setTours(
        toursData.map((t) => ({
          ...t,
          date: parseFirestoreDate(t.date) || new Date(),
        }))
      );
      setPassengers(passData);
      setBoardingPoints(bpData);
      setSellers(sellersData);
      setGeneralSettings(settingsDoc || null);

      const t1 = templatesDoc?.template1 || legacyTemplateDoc || { ...EMPTY_RECEIPT_TEMPLATE };
      const t2 = templatesDoc?.template2 || { ...EMPTY_RECEIPT_TEMPLATE };
      setTemplates({
        template1: { ...EMPTY_RECEIPT_TEMPLATE, ...t1, fields: t1.fields || [] },
        template2: { ...EMPTY_RECEIPT_TEMPLATE, ...t2, fields: t2.fields || [] },
      });
    } catch (error) {
      console.error("Error loading receipts data:", error);
      toast({
        title: "Error al cargar recibos",
        description: "No se pudieron obtener las plantillas ni las reservas.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  }, [initialData, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const activeTemplateKey = receiptMode === "reservation" ? "template1" : "template2";
  const activeTemplate = templates[activeTemplateKey];

  const availableTours = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    return tours
      .filter((t) => {
        if (includePastTours) return true;
        const d = parseFirestoreDate(t.date);
        return !d || d >= startOfToday;
      })
      .sort((a, b) => {
        const da = parseFirestoreDate(a.date)?.getTime() || 0;
        const db = parseFirestoreDate(b.date)?.getTime() || 0;
        return da - db;
      });
  }, [tours, includePastTours]);

  const tourOptions = useMemo(() => {
    return availableTours.map((tour) => {
      const d = parseFirestoreDate(tour.date);
      const dateText = d ? d.toLocaleDateString("es-AR") : "";
      return {
        value: tour.id,
        label: dateText ? `${tour.destination} · ${dateText}` : tour.destination,
      };
    });
  }, [availableTours]);

  const reservationOptions = useMemo(() => {
    if (!selectedTourId) return [];
    const tour = tours.find((t) => t.id === selectedTourId);
    return reservations
      .filter((r) => r.tripId === selectedTourId)
      .map((r) => {
        const mainPax = passengers.find((p) => p.id === r.passengerIds?.[0]);
        const displayId = generateDisplayID("Re", r, tour, mainPax);
        const dniPart = mainPax?.dni ? ` · DNI ${mainPax.dni}` : "";
        return {
          value: r.id,
          label: `${mainPax?.fullName || r.passenger}${dniPart} (${r.paxCount} pax · ${displayId})`,
        };
      });
  }, [passengers, reservations, selectedTourId, tours]);

  const selectedTour = useMemo(
    () => tours.find((t) => t.id === selectedTourId) || null,
    [selectedTourId, tours]
  );

  const selectedReservation = useMemo(
    () => reservations.find((r) => r.id === selectedReservationId) || null,
    [reservations, selectedReservationId]
  );

  const resolvedData = useMemo(() => {
    if (!selectedReservation || !selectedTour) return null;
    return buildResolvedReceiptData({
      reservation: selectedReservation,
      tour: selectedTour,
      passengers,
      boardingPoints,
      sellers,
      generalSettings,
    });
  }, [boardingPoints, generalSettings, passengers, selectedReservation, selectedTour, sellers]);

  const financialSummary = useMemo(() => {
    if (!selectedReservation || !selectedTour) return null;
    const orderedPax = (selectedReservation.passengerIds || [])
      .map((id) => passengers.find((p) => p.id === id))
      .filter((p): p is Passenger => Boolean(p));
    return computeReservationFinancialSummary(selectedReservation, orderedPax, selectedTour);
  }, [passengers, selectedReservation, selectedTour]);

  const pagesToRender = useMemo(() => {
    const hasPage2Content =
      Boolean(activeTemplate.page2Image) ||
      activeTemplate.fields.some((f) => (f.page || 0) === 1);
    return hasPage2Content ? [0, 1] : [0];
  }, [activeTemplate]);

  const editableFields = useMemo(
    () => activeTemplate.fields.filter((f) => f.type === "editableText"),
    [activeTemplate.fields]
  );

  const handleSaveTemplate = async (
    tab: "template1" | "template2",
    updated: ReceiptTemplate
  ) => {
    const nextAll: ReceiptTemplates = {
      ...templates,
      [tab]: updated,
    };
    if (onSaveTemplateOverride) {
      await onSaveTemplateOverride(tab, updated);
    } else {
      await saveDocument("settings", nextAll, "receiptTemplates");
      if (tab === "template1") {
        await saveDocument("settings", updated, "receiptTemplate");
      }
    }
    setTemplates(nextAll);
    toast({
      title: "Plantilla guardada",
      description: `Se actualizaron los cambios de ${
        tab === "template1" ? "Plantilla 1 (Reservas)" : "Plantilla 2 (Recibo Manual)"
      }.`,
    });
  };

  const fitPreviewToWidth = useCallback(() => {
    const container = previewContainerRef.current;
    if (!container) return;
    const dims = getPageDimensions(activeTemplate, 0);
    const availW = Math.max(260, container.clientWidth - 40);
    const ratio = Math.min(availW / dims.width, 1);
    setPreviewZoom(Math.max(0.32, Number(ratio.toFixed(2))));
  }, [activeTemplate]);

  useEffect(() => {
    fitPreviewToWidth();
  }, [fitPreviewToWidth, receiptMode, selectedReservationId]);

  const capturePageImages = async (): Promise<
    Array<{ dataUrl: string; width: number; height: number }>
  > => {
    const results: Array<{ dataUrl: string; width: number; height: number }> = [];
    for (const pageIdx of pagesToRender) {
      const node = pageRefs.current[pageIdx];
      if (!node) continue;
      const dims = getPageDimensions(activeTemplate, pageIdx);
      const dataUrl = await toPng(node, {
        cacheBust: true,
        pixelRatio: 2,
        width: dims.width,
        height: dims.height,
        canvasWidth: dims.width * 2,
        canvasHeight: dims.height * 2,
        backgroundColor: "#ffffff",
        style: {
          transform: "none",
          transformOrigin: "top left",
          margin: "0",
          boxShadow: "none",
          border: "none",
        },
      });
      results.push({ dataUrl, width: dims.width, height: dims.height });
    }
    return results;
  };

  const handleDownloadPdf = async () => {
    setIsExporting("pdf");
    // Let exporting state hide dashed borders before capture
    await new Promise((r) => setTimeout(r, 80));
    try {
      const images = await capturePageImages();
      if (images.length === 0) return;

      const pxToMm = (px: number) => Number(((px / 96) * 25.4).toFixed(2));
      const first = images[0];
      const firstW = pxToMm(first.width);
      const firstH = pxToMm(first.height);
      const orientation = firstW > firstH ? "l" : "p";

      const pdf = new jsPDF({
        orientation,
        unit: "mm",
        format: [firstW, firstH],
        compress: true,
      });

      images.forEach((img, idx) => {
        const wMm = pxToMm(img.width);
        const hMm = pxToMm(img.height);
        if (idx > 0) {
          pdf.addPage([wMm, hMm], wMm > hMm ? "l" : "p");
        }
        const pageW = pdf.internal.pageSize.getWidth();
        const pageH = pdf.internal.pageSize.getHeight();
        pdf.addImage(img.dataUrl, "PNG", 0, 0, pageW, pageH, undefined, "FAST");
      });

      const baseName =
        receiptMode === "reservation" && resolvedData
          ? `Recibo_${resolvedData.receiptNumber}_${resolvedData.passengerName.replace(/\s+/g, "_")}`
          : `Recibo_Manual_${new Date().toISOString().slice(0, 10)}`;
      pdf.save(`${baseName}.pdf`);
      toast({ title: "PDF descargado", description: "El recibo se exportó en alta resolución." });
    } catch (error) {
      console.error("PDF export error:", error);
      toast({
        title: "Error al generar PDF",
        description: "Intentá nuevamente en unos segundos.",
        variant: "destructive",
      });
    } finally {
      setIsExporting(null);
    }
  };

  const handleDownloadPng = async () => {
    setIsExporting("png");
    await new Promise((r) => setTimeout(r, 80));
    try {
      const images = await capturePageImages();
      images.forEach((img, idx) => {
        const a = document.createElement("a");
        a.href = img.dataUrl;
        const suffix = images.length > 1 ? `_hoja${idx + 1}` : "";
        a.download =
          receiptMode === "reservation" && resolvedData
            ? `Recibo_${resolvedData.receiptNumber}${suffix}.png`
            : `Recibo_Manual${suffix}.png`;
        a.click();
      });
      toast({ title: "Imagen descargada", description: "Comprobante guardado en formato PNG." });
    } catch (error) {
      console.error("PNG export error:", error);
      toast({
        title: "Error al exportar imagen",
        description: "No se pudo capturar el comprobante.",
        variant: "destructive",
      });
    } finally {
      setIsExporting(null);
    }
  };

  const handlePrint = async () => {
    setIsExporting("print");
    await new Promise((r) => setTimeout(r, 80));
    try {
      const images = await capturePageImages();
      if (images.length === 0) return;

      // Iframe-safe printing (never uses blocked window.open)
      const iframe = document.createElement("iframe");
      iframe.style.position = "fixed";
      iframe.style.right = "0";
      iframe.style.bottom = "0";
      iframe.style.width = "0";
      iframe.style.height = "0";
      iframe.style.border = "0";
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (!doc) {
        document.body.removeChild(iframe);
        return;
      }

      const imgsHtml = images
        .map(
          (img) =>
            `<div class="page"><img src="${img.dataUrl}" style="max-width:100%;height:auto;display:block;margin:0 auto;" /></div>`
        )
        .join("");

      doc.open();
      doc.write(`<!doctype html><html><head><title>Imprimir Recibo</title><style>
        @page { margin: 8mm; }
        body { margin: 0; padding: 0; background: #fff; }
        .page { page-break-after: always; }
        .page:last-child { page-break-after: auto; }
      </style></head><body>${imgsHtml}</body></html>`);
      doc.close();

      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1200);
      }, 250);
    } catch (error) {
      console.error("Print error:", error);
      toast({
        title: "No se pudo imprimir",
        description: "Podés descargar el PDF e imprimirlo directamente.",
        variant: "destructive",
      });
    } finally {
      setIsExporting(null);
    }
  };

  const canRenderPreview =
    receiptMode === "manual" || (receiptMode === "reservation" && Boolean(selectedReservation));

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
        <Loader2 className="w-7 h-7 animate-spin text-primary" />
        <p className="text-sm">Cargando plantillas y reservas...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <ReceiptTemplateDesigner
        open={isDesignerOpen}
        onOpenChange={setIsDesignerOpen}
        templates={templates}
        initialTab={activeTemplateKey}
        livePreviewData={resolvedData}
        onSaveTemplate={handleSaveTemplate}
      />

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-foreground">
            Generación de Recibos
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Emití comprobantes automáticos desde tus reservas o completá recibos manuales con tus plantillas personalizadas.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="h-9 gap-2 rounded-xl self-start sm:self-auto"
          onClick={() => setIsDesignerOpen(true)}
        >
          <Pencil className="w-4 h-4" />
          Diseñar Plantillas
        </Button>
      </div>

      {/* Mode & Selector Bar */}
      <div className="relative z-20 rounded-2xl border border-border/80 bg-card p-4 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-border/70 bg-muted/40 p-1 self-start">
            <button
              type="button"
              onClick={() => setReceiptMode("reservation")}
              className={cn(
                "px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5",
                receiptMode === "reservation"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <ReceiptIcon className="w-3.5 h-3.5" />
              Con Reserva (Plantilla 1)
            </button>
            <button
              type="button"
              onClick={() => setReceiptMode("manual")}
              className={cn(
                "px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5",
                receiptMode === "manual"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <FileText className="w-3.5 h-3.5" />
              Recibo Manual (Plantilla 2)
            </button>
          </div>

          {receiptMode === "reservation" && (
            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
              <Switch checked={includePastTours} onCheckedChange={setIncludePastTours} />
              <span>Incluir viajes pasados</span>
            </label>
          )}
        </div>

        {receiptMode === "reservation" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 border-t border-border/60">
            <div className="space-y-1.5 min-w-0">
              <Label className="text-xs font-medium text-muted-foreground">
                1. Seleccioná el viaje
              </Label>
              <SearchableSelect
                options={tourOptions}
                value={selectedTourId}
                onChange={(v) => {
                  setSelectedTourId(v);
                  setSelectedReservationId("");
                }}
                placeholder={
                  tourOptions.length > 0
                    ? "Buscá o elegí un viaje..."
                    : "No hay viajes activos (activá viajes pasados)"
                }
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label className="text-xs font-medium text-muted-foreground">
                2. Buscá la reserva por pasajero o DNI
              </Label>
              <SearchableSelect
                options={reservationOptions}
                value={selectedReservationId}
                onChange={setSelectedReservationId}
                placeholder={
                  selectedTourId
                    ? reservationOptions.length > 0
                      ? "Elegí una reserva..."
                      : "Este viaje no tiene reservas"
                    : "Primero elegí un viaje"
                }
                disabled={!selectedTourId}
              />
            </div>
          </div>
        )}
      </div>

      {/* Reservation Financial KPI Strip (when a reservation is selected) */}
      {receiptMode === "reservation" && resolvedData && financialSummary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-border/70 bg-card px-4 py-3">
            <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              N° de Recibo
            </p>
            <p className="text-base font-bold font-mono tabular-nums mt-0.5 truncate">
              {resolvedData.receiptNumber}
            </p>
            <p className="text-xs text-muted-foreground truncate mt-0.5">
              {resolvedData.passengerName} · {resolvedData.paxCount} pax
            </p>
          </div>
          <div className="rounded-xl border border-border/70 bg-card px-4 py-3">
            <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              Monto Pagado
            </p>
            <p className="text-base font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {formatMoney(financialSummary.paidAmount, financialSummary.currency)}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Estado: {financialSummary.paymentStatus}
            </p>
          </div>
          <div className="rounded-xl border border-border/70 bg-card px-4 py-3">
            <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              Saldo Pendiente
            </p>
            <p className="text-base font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
              {formatMoney(financialSummary.balance, financialSummary.currency)}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Total: {formatMoney(financialSummary.calculatedPrice, financialSummary.currency)}
            </p>
          </div>
          <div className="rounded-xl border border-border/70 bg-card px-4 py-3">
            <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              Embarque y Lugares
            </p>
            <p className="text-sm font-semibold mt-0.5 truncate">{resolvedData.boardingPoint}</p>
            <p className="text-xs font-mono text-primary truncate mt-0.5">
              {resolvedData.assignedSeats}
            </p>
          </div>
        </div>
      )}

      {/* Main Preview + Quick-Fill Sidebar */}
      {!canRenderPreview ? (
        <div className="rounded-2xl border border-dashed border-border/80 bg-card/50 py-14 px-6 text-center space-y-3">
          <div className="w-11 h-11 rounded-xl bg-muted/70 flex items-center justify-center mx-auto text-muted-foreground">
            <ReceiptIcon className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-base font-semibold text-foreground">
              Elegí un viaje y una reserva para emitir el recibo
            </h3>
            <p className="text-sm text-muted-foreground">
              También podés cambiar a <strong>Recibo Manual</strong> arriba para completar un comprobante libre, o personalizar tus diseños con <strong>Diseñar Plantillas</strong>.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Document Preview Stage */}
          <div className="xl:col-span-8 2xl:col-span-9 rounded-2xl border border-border/80 bg-card overflow-hidden shadow-xs">
            {/* Action Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-border/70 bg-muted/25">
              <div className="flex items-center gap-1.5">
                <div className="inline-flex items-center rounded-lg border border-border/70 bg-background px-1 py-0.5 gap-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() =>
                      setPreviewZoom((z) => Math.max(0.32, Number((z - 0.1).toFixed(2))))
                    }
                    aria-label="Alejar vista previa"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </Button>
                  <span className="text-[11px] font-mono tabular-nums w-10 text-center text-muted-foreground">
                    {Math.round(previewZoom * 100)}%
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() =>
                      setPreviewZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))
                    }
                    aria-label="Acercar vista previa"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={fitPreviewToWidth}
                    title="Ajustar al ancho"
                    aria-label="Ajustar vista previa"
                  >
                    <Maximize className="w-3.5 h-3.5" />
                  </Button>
                </div>
                <span className="text-xs text-muted-foreground hidden sm:inline">
                  {pagesToRender.length} {pagesToRender.length === 1 ? "hoja" : "hojas"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1.5 rounded-lg"
                  onClick={handlePrint}
                  disabled={isExporting !== null}
                >
                  {isExporting === "print" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Printer className="w-3.5 h-3.5" />
                  )}
                  Imprimir
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1.5 rounded-lg"
                  onClick={handleDownloadPng}
                  disabled={isExporting !== null}
                >
                  {isExporting === "png" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileImage className="w-3.5 h-3.5" />
                  )}
                  PNG
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="h-8 text-xs gap-1.5 rounded-lg"
                  onClick={handleDownloadPdf}
                  disabled={isExporting !== null}
                >
                  {isExporting === "pdf" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  Descargar PDF
                </Button>
              </div>
            </div>

            {/* Paper Stage */}
            <div
              ref={previewContainerRef}
              className="bg-muted/40 p-5 overflow-x-auto flex flex-col items-center gap-6 min-h-[420px]"
            >
              {activeTemplate.fields.length === 0 && !activeTemplate.page1Image ? (
                <div className="my-auto py-12 text-center space-y-3 max-w-sm">
                  <p className="text-sm font-semibold text-foreground">
                    Esta plantilla todavía está vacía
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Abrí el Estudio de Plantillas para aplicar un diseño listo para usar en un clic o subir tu propio fondo.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    className="rounded-lg gap-1.5"
                    onClick={() => setIsDesignerOpen(true)}
                  >
                    <Pencil className="w-3.5 h-3.5" /> Abrir Estudio de Plantillas
                  </Button>
                </div>
              ) : (
                pagesToRender.map((pageIdx) => {
                  const dims = getPageDimensions(activeTemplate, pageIdx);
                  const bg = pageIdx === 0 ? activeTemplate.page1Image : activeTemplate.page2Image;
                  const fieldsOnPage = activeTemplate.fields.filter(
                    (f) => (f.page || 0) === pageIdx
                  );

                  return (
                    <div
                      key={pageIdx}
                      style={{
                        width: dims.width * previewZoom,
                        height: dims.height * previewZoom,
                      }}
                      className="relative shrink-0"
                    >
                      <div
                        style={{
                          width: dims.width,
                          height: dims.height,
                          transform: `scale(${previewZoom})`,
                          transformOrigin: "top left",
                        }}
                        className="shadow-lg border border-border/70"
                      >
                        <div
                          ref={(el) => {
                            pageRefs.current[pageIdx] = el;
                          }}
                          style={{
                            width: dims.width,
                            height: dims.height,
                            backgroundImage: bg ? `url(${getDisplayUrl(bg)})` : undefined,
                            backgroundSize: "100% 100%",
                          }}
                          className="relative bg-white overflow-hidden"
                        >
                        {fieldsOnPage.map((field) => {
                          const resizable = isFieldResizable(field.type);
                          const text = resolveFieldText(
                            field,
                            receiptMode === "reservation" ? resolvedData : null,
                            editableTexts,
                            "live"
                          );

                          if (field.type === "editableText") {
                            if (isExporting) {
                              return (
                                <div
                                  key={field.id}
                                  style={{
                                    position: "absolute",
                                    left: field.x,
                                    top: field.y,
                                    width: field.width || 280,
                                    minHeight: field.height || 44,
                                    fontFamily: field.font,
                                    fontSize: `${field.size || 16}px`,
                                    color: field.color,
                                    fontWeight: field.isBold ? 700 : 400,
                                    fontStyle: field.isItalic ? "italic" : "normal",
                                    textDecoration: field.isUnderline ? "underline" : "none",
                                    textAlign: field.align || "left",
                                    lineHeight: 1.35,
                                    whiteSpace: "pre-wrap",
                                    wordBreak: "break-word",
                                  }}
                                >
                                  {text}
                                </div>
                              );
                            }

                            return (
                              <textarea
                                key={field.id}
                                value={editableTexts[field.id] || ""}
                                onChange={(e) =>
                                  setEditableTexts((prev) => ({
                                    ...prev,
                                    [field.id]: e.target.value,
                                  }))
                                }
                                placeholder={field.label}
                                style={{
                                  position: "absolute",
                                  left: field.x,
                                  top: field.y,
                                  width: field.width || 280,
                                  height: field.height || 44,
                                  fontFamily: field.font,
                                  fontSize: `${field.size || 16}px`,
                                  color: field.color,
                                  fontWeight: field.isBold ? 700 : 400,
                                  fontStyle: field.isItalic ? "italic" : "normal",
                                  textDecoration: field.isUnderline ? "underline" : "none",
                                  textAlign: field.align || "left",
                                  lineHeight: 1.35,
                                }}
                                className="bg-transparent resize-none outline-none border border-dashed border-slate-300 focus:border-pink-500 rounded-[3px] px-1 py-0.5 placeholder:text-slate-300"
                              />
                            );
                          }

                          return (
                            <div
                              key={field.id}
                              style={{
                                position: "absolute",
                                left: field.x,
                                top: field.y,
                                width: field.width ? `${field.width}px` : "auto",
                                minHeight: field.height ? `${field.height}px` : undefined,
                                fontFamily: field.font,
                                fontSize: `${field.size || 16}px`,
                                color: field.color,
                                fontWeight: field.isBold ? 700 : 400,
                                fontStyle: field.isItalic ? "italic" : "normal",
                                textDecoration: field.isUnderline ? "underline" : "none",
                                textAlign: field.align || "left",
                                letterSpacing: field.letterSpacing
                                  ? `${field.letterSpacing}px`
                                  : undefined,
                                opacity: field.opacity ?? 1,
                                lineHeight: 1.35,
                                whiteSpace: resizable ? "pre-wrap" : "nowrap",
                                wordBreak: resizable ? "break-word" : "normal",
                              }}
                            >
                              {text}
                            </div>
                          );
                        })}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Quick-Fill Sidebar for Editable Fields */}
          <div className="xl:col-span-4 2xl:col-span-3 rounded-2xl border border-border/80 bg-card overflow-hidden shadow-xs">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border/70">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">Campos editables</h3>
              </div>
              {editableFields.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-muted-foreground gap-1"
                  onClick={() => setEditableTexts({})}
                >
                  <Eraser className="w-3.5 h-3.5" /> Limpiar
                </Button>
              )}
            </div>

            <ScrollArea className="max-h-[540px]">
              <div className="p-4 space-y-3.5">
                {editableFields.length === 0 ? (
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Esta plantilla no tiene campos de texto libre. Podés agregar campos de tipo{" "}
                    <strong>Texto Editable</strong> desde <strong>Diseñar Plantillas</strong> para escribir notas antes de exportar.
                  </p>
                ) : (
                  editableFields.map((field) => (
                    <div key={field.id} className="space-y-1.5">
                      <Label
                        htmlFor={`quick-edit-${field.id}`}
                        className="text-xs font-medium text-foreground"
                      >
                        {field.label}
                      </Label>
                      <Textarea
                        id={`quick-edit-${field.id}`}
                        rows={field.height && field.height > 70 ? 3 : 2}
                        value={editableTexts[field.id] || ""}
                        onChange={(e) =>
                          setEditableTexts((prev) => ({
                            ...prev,
                            [field.id]: e.target.value,
                          }))
                        }
                        placeholder={`Escribí ${field.label.toLowerCase()}...`}
                        className="text-xs rounded-xl resize-none"
                      />
                    </div>
                  ))
                )}
              </div>
            </ScrollArea>
          </div>
        </div>
      )}
    </div>
  );
}

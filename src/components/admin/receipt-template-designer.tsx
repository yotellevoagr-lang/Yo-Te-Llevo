"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlignCenter,
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignHorizontalJustifyStart,
  AlignLeft,
  AlignRight,
  Bold,
  Copy,
  Eye,
  Grid3X3,
  ImagePlus,
  Italic,
  Layers,
  Loader2,
  Lock,
  Magnet,
  Maximize,
  Plus,
  Redo2,
  Save,
  Sparkles,
  Tag,
  Trash2,
  Underline,
  Undo2,
  Unlock,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { useToast } from "@/hooks/use-toast";
import { cn, getDisplayUrl } from "@/lib/utils";
import { uploadFileToStorage } from "@/lib/storage-service";
import {
  COMPACT_RECEIPT_DIMENSIONS,
  DEFAULT_CANVAS_DIMENSIONS,
  FIELD_CATALOG_TEMPLATE1,
  FIELD_CATALOG_TEMPLATE2,
  RECEIPT_FONTS,
  buildStarterTemplatePreset,
  clampFieldPosition,
  createTemplateField,
  duplicateTemplateField,
  getPageDimensions,
  isFieldResizable,
  resolveFieldText,
  snapValue,
  type FieldCatalogItem,
  type FieldType,
  type ReceiptTemplate,
  type ReceiptTemplates,
  type ResolvedReceiptData,
  type StarterPresetId,
  type TemplateField,
} from "@/lib/receipt-utils";
import { parseFirestoreDate } from "@/lib/reservation-utils";

const QUICK_COLORS = [
  "#111827",
  "#4b5563",
  "#be185d",
  "#9333ea",
  "#047857",
  "#b45309",
  "#1d4ed8",
  "#ffffff",
];

const CATEGORY_LABELS: Record<FieldCatalogItem["category"], string> = {
  recibo: "Recibo y Fecha",
  pasajero: "Pasajero",
  viaje: "Viaje y Ubicación",
  pago: "Montos y Pago",
  personalizado: "Textos y Campos Libres",
};

const MAX_HISTORY = 40;

export interface ReceiptTemplateDesignerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templates: ReceiptTemplates;
  initialTab?: "template1" | "template2";
  livePreviewData?: ResolvedReceiptData | null;
  onSaveTemplate: (tab: "template1" | "template2", updated: ReceiptTemplate) => Promise<void>;
}

export function ReceiptTemplateDesigner({
  open,
  onOpenChange,
  templates,
  initialTab = "template1",
  livePreviewData = null,
  onSaveTemplate,
}: ReceiptTemplateDesignerProps) {
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<"template1" | "template2">(initialTab);
  const [drafts, setDrafts] = useState<ReceiptTemplates>(templates);
  const [history, setHistory] = useState<Record<"template1" | "template2", ReceiptTemplate[]>>({
    template1: [templates.template1],
    template2: [templates.template2],
  });
  const [historyIndex, setHistoryIndex] = useState<Record<"template1" | "template2", number>>({
    template1: 0,
    template2: 0,
  });

  const [activePage, setActivePage] = useState<number>(0);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(0.72);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [snapToGrid, setSnapToGrid] = useState<boolean>(true);
  const [gridSize, setGridSize] = useState<number>(8);
  const [previewMode, setPreviewMode] = useState<"sample" | "placeholder">("sample");
  const [leftTab, setLeftTab] = useState<"fields" | "layers">("fields");
  const [mobilePanel, setMobilePanel] = useState<"canvas" | "fields" | "inspector">("canvas");
  const [fieldSearch, setFieldSearch] = useState("");
  const [isUploading, setIsUploading] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const canvasViewportRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    mode: "move" | "resize";
    fieldId: string;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    originW: number;
    originH: number;
    pageWidth: number;
    pageHeight: number;
  } | null>(null);

  // Sync incoming templates when modal opens
  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setDrafts(templates);
      setHistory({
        template1: [templates.template1],
        template2: [templates.template2],
      });
      setHistoryIndex({ template1: 0, template2: 0 });
      setActivePage(0);
      setSelectedFieldId(null);
      setHasUnsavedChanges(false);
      setZoom(templates[initialTab]?.zoom || 0.72);
    }
  }, [open, initialTab, templates]);

  const currentTemplate = drafts[activeTab];
  const pageDims = useMemo(
    () => getPageDimensions(currentTemplate, activePage),
    [currentTemplate, activePage]
  );

  const pageFields = useMemo(
    () => currentTemplate.fields.filter((f) => (f.page || 0) === activePage),
    [currentTemplate.fields, activePage]
  );

  const selectedField = useMemo(
    () => currentTemplate.fields.find((f) => f.id === selectedFieldId) || null,
    [currentTemplate.fields, selectedFieldId]
  );

  const catalog = useMemo(
    () => (activeTab === "template1" ? FIELD_CATALOG_TEMPLATE1 : FIELD_CATALOG_TEMPLATE2),
    [activeTab]
  );

  const filteredCatalogByCategory = useMemo(() => {
    const q = fieldSearch.trim().toLowerCase();
    const list = q
      ? catalog.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            item.sampleValue.toLowerCase().includes(q)
        )
      : catalog;
    const grouped: Partial<Record<FieldCatalogItem["category"], FieldCatalogItem[]>> = {};
    list.forEach((item) => {
      if (!grouped[item.category]) grouped[item.category] = [];
      grouped[item.category]!.push(item);
    });
    return grouped;
  }, [catalog, fieldSearch]);

  const commitTemplate = useCallback(
    (updater: (prev: ReceiptTemplate) => ReceiptTemplate, pushHistory = true) => {
      setDrafts((prevDrafts) => {
        const nextTemplate = updater(prevDrafts[activeTab]);
        if (pushHistory) {
          setHistory((prevHist) => {
            const idx = historyIndex[activeTab];
            const sliced = prevHist[activeTab].slice(0, idx + 1);
            const appended = [...sliced, nextTemplate].slice(-MAX_HISTORY);
            setHistoryIndex((prevIdx) => ({
              ...prevIdx,
              [activeTab]: appended.length - 1,
            }));
            return { ...prevHist, [activeTab]: appended };
          });
        }
        return { ...prevDrafts, [activeTab]: nextTemplate };
      });
      setHasUnsavedChanges(true);
    },
    [activeTab, historyIndex]
  );

  const canUndo = historyIndex[activeTab] > 0;
  const canRedo = historyIndex[activeTab] < history[activeTab].length - 1;

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    const nextIdx = historyIndex[activeTab] - 1;
    const restored = history[activeTab][nextIdx];
    setHistoryIndex((prev) => ({ ...prev, [activeTab]: nextIdx }));
    setDrafts((prev) => ({ ...prev, [activeTab]: restored }));
    setHasUnsavedChanges(true);
  }, [activeTab, canUndo, history, historyIndex]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    const nextIdx = historyIndex[activeTab] + 1;
    const restored = history[activeTab][nextIdx];
    setHistoryIndex((prev) => ({ ...prev, [activeTab]: nextIdx }));
    setDrafts((prev) => ({ ...prev, [activeTab]: restored }));
    setHasUnsavedChanges(true);
  }, [activeTab, canRedo, history, historyIndex]);

  const handleAddField = useCallback(
    (type: FieldType) => {
      const created = createTemplateField(type, currentTemplate.fields, activeTab, activePage);
      const clamped = clampFieldPosition(created.x, created.y, pageDims.width, pageDims.height);
      const finalField: TemplateField = {
        ...created,
        x: snapValue(clamped.x, gridSize, snapToGrid),
        y: snapValue(clamped.y, gridSize, snapToGrid),
      };
      commitTemplate((prev) => ({
        ...prev,
        fields: [...prev.fields, finalField],
      }));
      setSelectedFieldId(finalField.id);
      setMobilePanel("canvas");
    },
    [activePage, activeTab, commitTemplate, currentTemplate.fields, gridSize, pageDims.height, pageDims.width, snapToGrid]
  );

  const handleUpdateField = useCallback(
    (fieldId: string, patch: Partial<TemplateField>, pushHistory = true) => {
      commitTemplate(
        (prev) => ({
          ...prev,
          fields: prev.fields.map((f) => (f.id === fieldId ? { ...f, ...patch } : f)),
        }),
        pushHistory
      );
    },
    [commitTemplate]
  );

  const handleDeleteField = useCallback(
    (fieldId: string) => {
      commitTemplate((prev) => ({
        ...prev,
        fields: prev.fields.filter((f) => f.id !== fieldId),
      }));
      if (selectedFieldId === fieldId) setSelectedFieldId(null);
    },
    [commitTemplate, selectedFieldId]
  );

  const handleDuplicateField = useCallback(
    (field: TemplateField) => {
      const copy = duplicateTemplateField(field);
      const clamped = clampFieldPosition(copy.x, copy.y, pageDims.width, pageDims.height);
      const placed = { ...copy, x: clamped.x, y: clamped.y };
      commitTemplate((prev) => ({
        ...prev,
        fields: [...prev.fields, placed],
      }));
      setSelectedFieldId(placed.id);
    },
    [commitTemplate, pageDims.height, pageDims.width]
  );

  const handleApplyPreset = (presetId: StarterPresetId) => {
    const preset = buildStarterTemplatePreset(presetId);
    commitTemplate((prev) => ({
      ...prev,
      defaultPageDimensions: preset.defaultPageDimensions,
      fields: preset.fields,
    }));
    setActivePage(0);
    setSelectedFieldId(preset.fields[0]?.id || null);
    toast({
      title: "Diseño base aplicado",
      description: "Podés ajustar posiciones, textos o subir una imagen de fondo si lo deseás.",
    });
  };

  const handleFitToViewport = useCallback(() => {
    const el = canvasViewportRef.current;
    if (!el) return;
    const availW = Math.max(300, el.clientWidth - 64);
    const availH = Math.max(300, el.clientHeight - 64);
    const ratio = Math.min(availW / pageDims.width, availH / pageDims.height, 1.15);
    setZoom(Math.max(0.35, Number(ratio.toFixed(2))));
  }, [pageDims.height, pageDims.width]);

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    pageIndex: 0 | 1
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(pageIndex);
    try {
      const dims = await new Promise<{ width: number; height: number }>((resolve, reject) => {
        const img = new window.Image();
        const objUrl = URL.createObjectURL(file);
        img.onload = () => {
          resolve({ width: img.naturalWidth, height: img.naturalHeight });
          URL.revokeObjectURL(objUrl);
        };
        img.onerror = (err) => {
          URL.revokeObjectURL(objUrl);
          reject(err);
        };
        img.src = objUrl;
      });

      const uploadedUrl = await uploadFileToStorage(file, `receipts/${activeTab}-page${pageIndex + 1}`);
      commitTemplate((prev) =>
        pageIndex === 0
          ? { ...prev, page1Image: uploadedUrl, page1ImageDimensions: dims }
          : { ...prev, page2Image: uploadedUrl, page2ImageDimensions: dims }
      );
      setActivePage(pageIndex);
      toast({
        title: `Fondo de Hoja ${pageIndex + 1} cargado`,
        description: `Dimensiones detectadas: ${dims.width} × ${dims.height} px.`,
      });
    } catch {
      toast({
        title: "No se pudo subir la imagen",
        description: "Verificá tu conexión e intentá nuevamente.",
        variant: "destructive",
      });
    } finally {
      setIsUploading(null);
      e.target.value = "";
    }
  };

  const handleRemoveBackground = (pageIndex: 0 | 1) => {
    commitTemplate((prev) =>
      pageIndex === 0
        ? { ...prev, page1Image: null, page1ImageDimensions: null }
        : { ...prev, page2Image: null, page2ImageDimensions: null }
    );
  };

  const handlePageSizeChange = (preset: "compact" | "a4") => {
    const dims = preset === "a4" ? { ...DEFAULT_CANVAS_DIMENSIONS } : { ...COMPACT_RECEIPT_DIMENSIONS };
    commitTemplate((prev) => ({
      ...prev,
      defaultPageDimensions: dims,
    }));
  };

  const handleAlignOnPage = (mode: "left" | "center-x" | "right" | "top" | "center-y") => {
    if (!selectedField || selectedField.locked) return;
    const estW = selectedField.width || 160;
    const estH = selectedField.height || (Number(selectedField.size) || 16) * 1.4;
    let nextX = selectedField.x;
    let nextY = selectedField.y;
    if (mode === "left") nextX = 32;
    if (mode === "center-x") nextX = Math.round((pageDims.width - estW) / 2);
    if (mode === "right") nextX = Math.max(0, pageDims.width - estW - 32);
    if (mode === "top") nextY = 32;
    if (mode === "center-y") nextY = Math.round((pageDims.height - estH) / 2);
    handleUpdateField(selectedField.id, { x: nextX, y: nextY });
  };

  // Pointer drag & resize handling
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st) return;
      const dx = (e.clientX - st.startClientX) / zoom;
      const dy = (e.clientY - st.startClientY) / zoom;

      if (st.mode === "move") {
        const rawX = st.originX + dx;
        const rawY = st.originY + dy;
        const snappedX = snapValue(rawX, gridSize, snapToGrid);
        const snappedY = snapValue(rawY, gridSize, snapToGrid);
        const clamped = clampFieldPosition(snappedX, snappedY, st.pageWidth, st.pageHeight);
        setDrafts((prev) => ({
          ...prev,
          [activeTab]: {
            ...prev[activeTab],
            fields: prev[activeTab].fields.map((f) =>
              f.id === st.fieldId ? { ...f, x: clamped.x, y: clamped.y } : f
            ),
          },
        }));
      } else {
        const rawW = Math.max(72, st.originW + dx);
        const rawH = Math.max(28, st.originH + dy);
        const nextW = Math.min(st.pageWidth - st.originX, snapValue(rawW, gridSize, snapToGrid));
        const nextH = Math.min(st.pageHeight - st.originY, snapValue(rawH, gridSize, snapToGrid));
        setDrafts((prev) => ({
          ...prev,
          [activeTab]: {
            ...prev[activeTab],
            fields: prev[activeTab].fields.map((f) =>
              f.id === st.fieldId ? { ...f, width: nextW, height: nextH } : f
            ),
          },
        }));
      }
    };

    const onPointerUp = () => {
      if (!dragStateRef.current) return;
      dragStateRef.current = null;
      // Push resulting snapshot into history
      setDrafts((curr) => {
        const snapshot = curr[activeTab];
        setHistory((prevHist) => {
          const idx = historyIndex[activeTab];
          const sliced = prevHist[activeTab].slice(0, idx + 1);
          const appended = [...sliced, snapshot].slice(-MAX_HISTORY);
          setHistoryIndex((prevIdx) => ({ ...prevIdx, [activeTab]: appended.length - 1 }));
          return { ...prevHist, [activeTab]: appended };
        });
        return curr;
      });
      setHasUnsavedChanges(true);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [activeTab, gridSize, historyIndex, snapToGrid, zoom]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        if (isEditingInput) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d" && selectedField) {
        if (isEditingInput) return;
        e.preventDefault();
        handleDuplicateField(selectedField);
        return;
      }

      if (isEditingInput || !selectedField) return;

      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedField.locked) return;
        e.preventDefault();
        handleDeleteField(selectedField.id);
        return;
      }

      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) &&
        !selectedField.locked
      ) {
        e.preventDefault();
        const step = e.shiftKey ? gridSize : 1;
        let nextX = selectedField.x;
        let nextY = selectedField.y;
        if (e.key === "ArrowLeft") nextX -= step;
        if (e.key === "ArrowRight") nextX += step;
        if (e.key === "ArrowUp") nextY -= step;
        if (e.key === "ArrowDown") nextY += step;
        const clamped = clampFieldPosition(nextX, nextY, pageDims.width, pageDims.height);
        handleUpdateField(selectedField.id, { x: clamped.x, y: clamped.y });
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    gridSize,
    handleDeleteField,
    handleDuplicateField,
    handleRedo,
    handleUndo,
    handleUpdateField,
    open,
    pageDims.height,
    pageDims.width,
    selectedField,
  ]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const toSave: ReceiptTemplate = {
        ...currentTemplate,
        zoom,
      };
      await onSaveTemplate(activeTab, toSave);
      setHasUnsavedChanges(false);
    } finally {
      setIsSaving(false);
    }
  };

  const bgImage = activePage === 0 ? currentTemplate.page1Image : currentTemplate.page2Image;
  const parsedCustomDate = selectedField?.customDate
    ? parseFirestoreDate(selectedField.customDate) || undefined
    : undefined;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[96vw] w-[1400px] h-[92vh] p-0 gap-0 flex flex-col overflow-hidden rounded-2xl">
        {/* Top Studio Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-border/80 bg-card shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <DialogHeader className="space-y-0 text-left">
              <DialogTitle className="text-base font-bold tracking-tight flex items-center gap-2">
                Estudio de Plantillas
              </DialogTitle>
              <DialogDescription className="sr-only">
                Editor visual de plantillas para recibos de reserva y recibos manuales.
              </DialogDescription>
            </DialogHeader>

            {/* Template Switcher */}
            <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("template1");
                  setActivePage(0);
                  setSelectedFieldId(null);
                }}
                className={cn(
                  "px-2.5 py-1 text-xs font-medium rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                  activeTab === "template1"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Plantilla 1 · Reservas
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("template2");
                  setActivePage(0);
                  setSelectedFieldId(null);
                }}
                className={cn(
                  "px-2.5 py-1 text-xs font-medium rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                  activeTab === "template2"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Plantilla 2 · Manual
              </button>
            </div>

            {/* Page Switcher */}
            <div className="hidden md:inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5">
              {[0, 1].map((pg) => (
                <button
                  key={pg}
                  type="button"
                  onClick={() => {
                    setActivePage(pg);
                    setSelectedFieldId(null);
                  }}
                  className={cn(
                    "px-2.5 py-1 text-xs font-medium rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                    activePage === pg
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Hoja {pg + 1}
                </button>
              ))}
            </div>
          </div>

          {/* Center / Right Controls */}
          <div className="flex flex-wrap items-center gap-1.5 pr-7">
            <div className="inline-flex items-center rounded-lg border border-border/70 bg-muted/30 p-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={handleUndo}
                disabled={!canUndo}
                title="Deshacer (Ctrl+Z)"
                aria-label="Deshacer"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={handleRedo}
                disabled={!canRedo}
                title="Rehacer (Ctrl+Shift+Z)"
                aria-label="Rehacer"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </Button>
            </div>

            <div className="hidden sm:inline-flex items-center rounded-lg border border-border/70 bg-muted/30 p-0.5">
              <Button
                type="button"
                variant={showGrid ? "secondary" : "ghost"}
                size="icon"
                className="h-7 w-7"
                onClick={() => setShowGrid((v) => !v)}
                title="Mostrar u ocultar cuadrícula"
                aria-label="Cuadrícula"
              >
                <Grid3X3 className="w-3.5 h-3.5" />
              </Button>
              <Button
                type="button"
                variant={snapToGrid ? "secondary" : "ghost"}
                size="icon"
                className="h-7 w-7"
                onClick={() => setSnapToGrid((v) => !v)}
                title="Ajustar a cuadrícula (8px)"
                aria-label="Imán a cuadrícula"
              >
                <Magnet className="w-3.5 h-3.5" />
              </Button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5 rounded-lg"
              onClick={() =>
                setPreviewMode((m) => (m === "sample" ? "placeholder" : "sample"))
              }
            >
              {previewMode === "sample" ? (
                <>
                  <Eye className="w-3.5 h-3.5" /> Datos reales
                </>
              ) : (
                <>
                  <Tag className="w-3.5 h-3.5" /> Etiquetas
                </>
              )}
            </Button>

            <div className="hidden md:inline-flex items-center rounded-lg border border-border/70 bg-muted/30 px-1 py-0.5 gap-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.1).toFixed(2))))}
                aria-label="Alejar lienzo"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </Button>
              <span className="text-[11px] font-mono tabular-nums w-10 text-center text-muted-foreground">
                {Math.round(zoom * 100)}%
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))}
                aria-label="Acercar lienzo"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={handleFitToViewport}
                title="Ajustar a la pantalla"
                aria-label="Ajustar zoom"
              >
                <Maximize className="w-3.5 h-3.5" />
              </Button>
            </div>

            <Button
              type="button"
              size="sm"
              className="h-8 text-xs gap-1.5 rounded-lg"
              onClick={handleSave}
              disabled={isSaving}
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {hasUnsavedChanges ? "Guardar cambios" : "Guardar"}
            </Button>
          </div>
        </div>

        {/* Mobile Panel Switcher */}
        <div className="flex lg:hidden border-b border-border/70 bg-muted/30 px-3 py-1.5 gap-1.5 shrink-0">
          {(["fields", "canvas", "inspector"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setMobilePanel(tab)}
              className={cn(
                "flex-1 py-1.5 text-xs font-medium rounded-lg transition-colors",
                mobilePanel === tab
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground"
              )}
            >
              {tab === "fields" ? "Campos" : tab === "canvas" ? "Lienzo" : "Inspector"}
            </button>
          ))}
        </div>

        {/* 3-Panel Studio Workspace */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* LEFT PANEL: Fields, Background, Presets, Layers */}
          <aside
            className={cn(
              "w-full lg:w-[290px] xl:w-[310px] border-r border-border/80 bg-card flex flex-col min-h-0 shrink-0",
              mobilePanel === "fields" ? "flex" : "hidden lg:flex"
            )}
          >
            <div className="grid grid-cols-2 border-b border-border/70 p-1.5 gap-1 bg-muted/25 shrink-0">
              <button
                type="button"
                onClick={() => setLeftTab("fields")}
                className={cn(
                  "py-1.5 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5",
                  leftTab === "fields"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Plus className="w-3.5 h-3.5" /> Campos y Fondo
              </button>
              <button
                type="button"
                onClick={() => setLeftTab("layers")}
                className={cn(
                  "py-1.5 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5",
                  leftTab === "layers"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Layers className="w-3.5 h-3.5" /> Capas ({pageFields.length})
              </button>
            </div>

            <ScrollArea className="flex-1 min-h-0">
              {leftTab === "fields" ? (
                <div className="p-3 space-y-4">
                  {/* Starter Presets */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <Sparkles className="w-3 h-3 text-primary" /> Diseños listos para usar
                    </p>
                    <div className="grid grid-cols-1 gap-1.5">
                      {activeTab === "template1" ? (
                        <>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 justify-start text-xs rounded-lg"
                            onClick={() => handleApplyPreset("compact-voucher")}
                          >
                            Comprobante Compacto (Media A4)
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 justify-start text-xs rounded-lg"
                            onClick={() => handleApplyPreset("classic-reservation")}
                          >
                            Recibo Oficial Completo (A4)
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 justify-start text-xs rounded-lg"
                          onClick={() => handleApplyPreset("manual-receipt")}
                        >
                          Recibo Manual Clásico
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Background & Page Size */}
                  <div className="space-y-2 pt-3 border-t border-border/60">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Hoja {activePage + 1} · Fondo
                      </p>
                      <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                        {pageDims.width}×{pageDims.height}px
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <label className="flex-1">
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => handleImageUpload(e, activePage as 0 | 1)}
                          disabled={isUploading !== null}
                        />
                        <span className="inline-flex w-full items-center justify-center gap-1.5 h-8 px-3 rounded-lg border border-dashed border-border hover:border-primary/60 hover:bg-muted/40 text-xs font-medium cursor-pointer transition-colors">
                          {isUploading === activePage ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : bgImage ? (
                            <Upload className="w-3.5 h-3.5" />
                          ) : (
                            <ImagePlus className="w-3.5 h-3.5" />
                          )}
                          {bgImage ? "Cambiar fondo" : "Subir imagen de fondo"}
                        </span>
                      </label>
                      {bgImage && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive shrink-0"
                          onClick={() => handleRemoveBackground(activePage as 0 | 1)}
                          title="Quitar imagen de fondo"
                          aria-label="Quitar fondo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>

                    {!bgImage && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handlePageSizeChange("compact")}
                          className={cn(
                            "py-1.5 px-2 text-[11px] font-medium rounded-lg border transition-colors",
                            pageDims.height < 800
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border/70 text-muted-foreground hover:text-foreground"
                          )}
                        >
                          Media A4 (794×560)
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePageSizeChange("a4")}
                          className={cn(
                            "py-1.5 px-2 text-[11px] font-medium rounded-lg border transition-colors",
                            pageDims.height >= 800
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border/70 text-muted-foreground hover:text-foreground"
                          )}
                        >
                          Hoja A4 (794×1123)
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Field Catalog */}
                  <div className="space-y-2.5 pt-3 border-t border-border/60">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Insertar campo en Hoja {activePage + 1}
                    </p>
                    <Input
                      value={fieldSearch}
                      onChange={(e) => setFieldSearch(e.target.value)}
                      placeholder="Buscar campo..."
                      className="h-8 text-xs rounded-lg"
                    />
                    <div className="space-y-3">
                      {(Object.keys(CATEGORY_LABELS) as FieldCatalogItem["category"][]).map(
                        (cat) => {
                          const items = filteredCatalogByCategory[cat];
                          if (!items || items.length === 0) return null;
                          return (
                            <div key={cat} className="space-y-1">
                              <p className="text-[11px] font-medium text-muted-foreground px-1">
                                {CATEGORY_LABELS[cat]}
                              </p>
                              <div className="grid grid-cols-1 gap-1">
                                {items.map((item) => (
                                  <button
                                    key={item.type}
                                    type="button"
                                    onClick={() => handleAddField(item.type)}
                                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-border/60 hover:border-primary/50 hover:bg-muted/50 text-left transition-colors group"
                                  >
                                    <span className="text-xs font-medium text-foreground truncate">
                                      {item.label}
                                    </span>
                                    <Plus className="w-3.5 h-3.5 text-muted-foreground group-hover:text-primary shrink-0" />
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        }
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3 space-y-1.5">
                  {pageFields.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-8">
                      No hay campos en la Hoja {activePage + 1}. Insertá uno desde la pestaña Campos o aplicá un diseño listo.
                    </p>
                  ) : (
                    pageFields.map((field) => {
                      const isSel = field.id === selectedFieldId;
                      return (
                        <div
                          key={field.id}
                          onClick={() => setSelectedFieldId(field.id)}
                          className={cn(
                            "flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition-colors",
                            isSel
                              ? "border-primary bg-primary/10"
                              : "border-border/60 hover:bg-muted/40"
                          )}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-foreground truncate">
                              {field.label}
                            </p>
                            <p className="text-[11px] font-mono tabular-nums text-muted-foreground">
                              X:{Math.round(field.x)} · Y:{Math.round(field.y)} · {field.size || 16}px
                            </p>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateField(field.id, { locked: !field.locked });
                              }}
                              aria-label={field.locked ? "Desbloquear capa" : "Bloquear capa"}
                            >
                              {field.locked ? (
                                <Lock className="w-3.5 h-3.5 text-amber-600" />
                              ) : (
                                <Unlock className="w-3.5 h-3.5 text-muted-foreground" />
                              )}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteField(field.id);
                              }}
                              aria-label={`Eliminar ${field.label}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </ScrollArea>
          </aside>

          {/* CENTER CANVAS */}
          <div
            ref={canvasViewportRef}
            onClick={() => setSelectedFieldId(null)}
            className={cn(
              "flex-1 min-w-0 min-h-0 overflow-auto bg-muted/40 p-6 flex items-start justify-center",
              mobilePanel === "canvas" ? "flex" : "hidden lg:flex"
            )}
          >
            <div
              style={{
                width: pageDims.width * zoom,
                height: pageDims.height * zoom,
              }}
              className="relative shrink-0"
            >
              <div
                style={{
                  width: pageDims.width,
                  height: pageDims.height,
                  transform: `scale(${zoom})`,
                  transformOrigin: "top left",
                  backgroundImage: bgImage
                    ? `url(${getDisplayUrl(bgImage)})`
                    : showGrid
                    ? "radial-gradient(circle, rgba(148,163,184,0.38) 1px, transparent 1px)"
                    : undefined,
                  backgroundSize: bgImage ? "100% 100%" : showGrid ? `${gridSize * 2}px ${gridSize * 2}px` : undefined,
                }}
                className="relative bg-white shadow-xl border border-border/80 rounded-sm overflow-hidden select-none"
              >
                {/* Optional subtle grid overlay on top of background image */}
                {bgImage && showGrid && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      backgroundImage:
                        "linear-gradient(to right, rgba(148,163,184,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.18) 1px, transparent 1px)",
                      backgroundSize: `${gridSize * 4}px ${gridSize * 4}px`,
                    }}
                  />
                )}

                {pageFields.length === 0 && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-8 pointer-events-none">
                    <p className="text-base font-semibold text-slate-500">
                      Hoja {activePage + 1} vacía
                    </p>
                    <p className="text-sm text-slate-400 mt-1 max-w-sm">
                      Elegí un diseño listo en el panel izquierdo o agregá campos individuales para armar tu recibo.
                    </p>
                  </div>
                )}

                {pageFields.map((field) => {
                  const isSel = field.id === selectedFieldId;
                  const resizable = isFieldResizable(field.type);
                  const displayText = resolveFieldText(
                    field,
                    livePreviewData,
                    {},
                    previewMode === "sample"
                      ? livePreviewData
                        ? "live"
                        : "preview-sample"
                      : "preview-placeholder"
                  );

                  return (
                    <div
                      key={field.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedFieldId(field.id);
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setSelectedFieldId(field.id);
                        if (field.locked) return;
                        dragStateRef.current = {
                          mode: "move",
                          fieldId: field.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          originX: field.x,
                          originY: field.y,
                          originW: field.width || 240,
                          originH: field.height || 40,
                          pageWidth: pageDims.width,
                          pageHeight: pageDims.height,
                        };
                      }}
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
                        letterSpacing: field.letterSpacing ? `${field.letterSpacing}px` : undefined,
                        opacity: field.opacity ?? 1,
                        backgroundColor: field.backgroundColor || "transparent",
                        lineHeight: 1.35,
                        whiteSpace: resizable ? "pre-wrap" : "nowrap",
                        wordBreak: resizable ? "break-word" : "normal",
                      }}
                      className={cn(
                        "px-1 py-0.5 rounded-[3px] transition-shadow",
                        field.locked ? "cursor-not-allowed" : "cursor-move",
                        isSel
                          ? "ring-2 ring-pink-600 bg-pink-500/[0.06] z-20"
                          : "hover:ring-1 hover:ring-pink-400/70 z-10",
                        field.type === "editableText" &&
                          !isSel &&
                          "outline outline-1 outline-dashed outline-slate-400/70"
                      )}
                    >
                      {isSel && (
                        <span className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-pink-600 text-white text-[10px] font-sans font-semibold leading-none whitespace-nowrap pointer-events-none shadow-xs">
                          {field.label}
                          {field.locked ? " · Bloqueado" : ""}
                        </span>
                      )}

                      {displayText || `[${field.label}]`}

                      {/* Resize handle for multiline/resizable boxes */}
                      {isSel && resizable && !field.locked && (
                        <div
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            dragStateRef.current = {
                              mode: "resize",
                              fieldId: field.id,
                              startClientX: e.clientX,
                              startClientY: e.clientY,
                              originX: field.x,
                              originY: field.y,
                              originW: field.width || 240,
                              originH: field.height || 44,
                              pageWidth: pageDims.width,
                              pageHeight: pageDims.height,
                            };
                          }}
                          title="Arrastrá para redimensionar"
                          className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-pink-600 border-2 border-white shadow cursor-nwse-resize"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* RIGHT PANEL: Property Inspector */}
          <aside
            className={cn(
              "w-full lg:w-[290px] xl:w-[310px] border-l border-border/80 bg-card flex flex-col min-h-0 shrink-0",
              mobilePanel === "inspector" ? "flex" : "hidden lg:flex"
            )}
          >
            <div className="px-3.5 py-2.5 border-b border-border/70 flex items-center justify-between shrink-0">
              <span className="text-xs font-semibold text-foreground">Inspector de Campo</span>
              {selectedField && (
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => handleDuplicateField(selectedField)}
                    title="Duplicar (Ctrl+D)"
                    aria-label="Duplicar campo"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() =>
                      handleUpdateField(selectedField.id, { locked: !selectedField.locked })
                    }
                    title={selectedField.locked ? "Desbloquear" : "Bloquear posición"}
                    aria-label="Bloquear campo"
                  >
                    {selectedField.locked ? (
                      <Lock className="w-3.5 h-3.5 text-amber-600" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5" />
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-destructive"
                    onClick={() => handleDeleteField(selectedField.id)}
                    title="Eliminar campo"
                    aria-label="Eliminar campo"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              )}
            </div>

            <ScrollArea className="flex-1 min-h-0">
              {!selectedField ? (
                <div className="p-5 text-center space-y-2 text-muted-foreground">
                  <p className="text-xs font-medium text-foreground">Ningún campo seleccionado</p>
                  <p className="text-xs leading-relaxed">
                    Hacé clic sobre cualquier campo en el lienzo para editar su tipografía, color, alineación o coordenadas.
                  </p>
                  <div className="pt-4 text-[11px] text-left space-y-1 border-t border-border/60">
                    <p className="font-semibold text-foreground">Atajos de teclado</p>
                    <p>Flechas: mover 1px (Shift + Flechas: 8px)</p>
                    <p>Ctrl+Z / Ctrl+Shift+Z: deshacer / rehacer</p>
                    <p>Ctrl+D: duplicar · Supr: eliminar</p>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 space-y-4">
                  {/* Label & Custom Content */}
                  <div className="space-y-2">
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Nombre del campo</Label>
                      <Input
                        value={selectedField.label}
                        onChange={(e) =>
                          handleUpdateField(selectedField.id, { label: e.target.value })
                        }
                        className="h-8 text-xs rounded-lg"
                      />
                    </div>

                    {selectedField.type === "customText" && (
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Texto fijo</Label>
                        <Input
                          value={selectedField.customText || ""}
                          onChange={(e) =>
                            handleUpdateField(selectedField.id, { customText: e.target.value })
                          }
                          className="h-8 text-xs rounded-lg"
                        />
                      </div>
                    )}

                    {selectedField.type === "customDate" && (
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Fecha fija</Label>
                        <DatePicker
                          date={parsedCustomDate}
                          setDate={(d) =>
                            handleUpdateField(selectedField.id, {
                              customDate: d ? d.toISOString() : undefined,
                            })
                          }
                          className="h-8 w-full text-xs"
                        />
                      </div>
                    )}
                  </div>

                  {/* Position & Dimensions */}
                  <div className="space-y-2 pt-3 border-t border-border/60">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Posición y tamaño
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">X (px)</Label>
                        <Input
                          type="number"
                          value={Math.round(selectedField.x)}
                          disabled={selectedField.locked}
                          onChange={(e) =>
                            handleUpdateField(selectedField.id, {
                              x: Number(e.target.value) || 0,
                            })
                          }
                          className="h-8 text-xs font-mono tabular-nums rounded-lg"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Y (px)</Label>
                        <Input
                          type="number"
                          value={Math.round(selectedField.y)}
                          disabled={selectedField.locked}
                          onChange={(e) =>
                            handleUpdateField(selectedField.id, {
                              y: Number(e.target.value) || 0,
                            })
                          }
                          className="h-8 text-xs font-mono tabular-nums rounded-lg"
                        />
                      </div>
                    </div>

                    {isFieldResizable(selectedField.type) && (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Ancho (px)</Label>
                          <Input
                            type="number"
                            value={Math.round(selectedField.width || 280)}
                            disabled={selectedField.locked}
                            onChange={(e) =>
                              handleUpdateField(selectedField.id, {
                                width: Math.max(60, Number(e.target.value) || 280),
                              })
                            }
                            className="h-8 text-xs font-mono tabular-nums rounded-lg"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Alto (px)</Label>
                          <Input
                            type="number"
                            value={Math.round(selectedField.height || 44)}
                            disabled={selectedField.locked}
                            onChange={(e) =>
                              handleUpdateField(selectedField.id, {
                                height: Math.max(24, Number(e.target.value) || 44),
                              })
                            }
                            className="h-8 text-xs font-mono tabular-nums rounded-lg"
                          />
                        </div>
                      </div>
                    )}

                    {/* Quick Page Alignment */}
                    <div className="flex items-center gap-1 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-7 flex-1"
                        disabled={selectedField.locked}
                        onClick={() => handleAlignOnPage("left")}
                        title="Alinear a la izquierda de la hoja"
                      >
                        <AlignHorizontalJustifyStart className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-7 flex-1"
                        disabled={selectedField.locked}
                        onClick={() => handleAlignOnPage("center-x")}
                        title="Centrar horizontalmente en la hoja"
                      >
                        <AlignHorizontalJustifyCenter className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-7 flex-1"
                        disabled={selectedField.locked}
                        onClick={() => handleAlignOnPage("right")}
                        title="Alinear a la derecha de la hoja"
                      >
                        <AlignHorizontalJustifyEnd className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>

                  {/* Typography */}
                  <div className="space-y-2.5 pt-3 border-t border-border/60">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Tipografía y estilo
                    </p>
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Fuente</Label>
                      <Select
                        value={selectedField.font}
                        onValueChange={(v) => handleUpdateField(selectedField.id, { font: v })}
                      >
                        <SelectTrigger className="h-8 text-xs rounded-lg">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {RECEIPT_FONTS.map((f) => (
                            <SelectItem key={f.value} value={f.value}>
                              {f.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Tamaño (px)</Label>
                        <Input
                          type="number"
                          min={8}
                          max={72}
                          value={selectedField.size}
                          onChange={(e) =>
                            handleUpdateField(selectedField.id, {
                              size: e.target.value === "" ? "" : Number(e.target.value),
                            })
                          }
                          className="h-8 text-xs font-mono tabular-nums rounded-lg"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Hoja</Label>
                        <Select
                          value={String(selectedField.page || 0)}
                          onValueChange={(v) => {
                            const nextPg = Number(v);
                            handleUpdateField(selectedField.id, { page: nextPg });
                            setActivePage(nextPg);
                          }}
                        >
                          <SelectTrigger className="h-8 text-xs rounded-lg">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="0">Hoja 1</SelectItem>
                            <SelectItem value="1">Hoja 2</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Format & Text Align */}
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="inline-flex rounded-lg border border-border/70 p-0.5 bg-muted/30">
                        <Button
                          type="button"
                          variant={selectedField.isBold ? "secondary" : "ghost"}
                          size="icon"
                          className="h-7 w-7"
                          onClick={() =>
                            handleUpdateField(selectedField.id, { isBold: !selectedField.isBold })
                          }
                          aria-label="Negrita"
                        >
                          <Bold className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant={selectedField.isItalic ? "secondary" : "ghost"}
                          size="icon"
                          className="h-7 w-7"
                          onClick={() =>
                            handleUpdateField(selectedField.id, {
                              isItalic: !selectedField.isItalic,
                            })
                          }
                          aria-label="Cursiva"
                        >
                          <Italic className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant={selectedField.isUnderline ? "secondary" : "ghost"}
                          size="icon"
                          className="h-7 w-7"
                          onClick={() =>
                            handleUpdateField(selectedField.id, {
                              isUnderline: !selectedField.isUnderline,
                            })
                          }
                          aria-label="Subrayado"
                        >
                          <Underline className="w-3.5 h-3.5" />
                        </Button>
                      </div>

                      <div className="inline-flex rounded-lg border border-border/70 p-0.5 bg-muted/30">
                        {(["left", "center", "right"] as const).map((al) => {
                          const Icon =
                            al === "left"
                              ? AlignLeft
                              : al === "center"
                              ? AlignCenter
                              : AlignRight;
                          return (
                            <Button
                              key={al}
                              type="button"
                              variant={(selectedField.align || "left") === al ? "secondary" : "ghost"}
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => handleUpdateField(selectedField.id, { align: al })}
                              aria-label={`Alinear texto ${al}`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                            </Button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Color Picker + Quick Swatches */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-[11px] text-muted-foreground">Color de texto</Label>
                        <span className="text-[11px] font-mono text-muted-foreground">
                          {selectedField.color}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {QUICK_COLORS.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => handleUpdateField(selectedField.id, { color: hex })}
                            style={{ backgroundColor: hex }}
                            className={cn(
                              "w-6 h-6 rounded-md border transition-transform hover:scale-110",
                              selectedField.color.toLowerCase() === hex.toLowerCase()
                                ? "ring-2 ring-primary ring-offset-1"
                                : "border-border"
                            )}
                            aria-label={`Color ${hex}`}
                          />
                        ))}
                        <input
                          type="color"
                          value={selectedField.color}
                          onChange={(e) =>
                            handleUpdateField(selectedField.id, { color: e.target.value })
                          }
                          className="w-7 h-6 rounded cursor-pointer border border-border bg-transparent"
                          aria-label="Color personalizado"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Grid step option */}
                  <div className="pt-3 border-t border-border/60 flex items-center justify-between">
                    <Label className="text-[11px] text-muted-foreground">Paso de cuadrícula</Label>
                    <Select value={String(gridSize)} onValueChange={(v) => setGridSize(Number(v))}>
                      <SelectTrigger className="h-7 w-24 text-xs rounded-lg">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="4">4 px</SelectItem>
                        <SelectItem value="8">8 px</SelectItem>
                        <SelectItem value="16">16 px</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
            </ScrollArea>
          </aside>
        </div>
      </DialogContent>
    </Dialog>
  );
}

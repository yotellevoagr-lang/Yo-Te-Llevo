"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IsoDatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import type { Tour, Flyer } from "@/lib/types";
import {
  Loader2,
  UploadCloud,
  Film,
  Image as ImageIcon,
  X,
  Pin,
  Eye,
  Sparkles,
  CalendarClock,
  AlertTriangle,
} from "lucide-react";
import { getDisplayUrl, cn } from "@/lib/utils";
import {
  uploadFileToStorage,
  deleteFileFromStorage,
  isStorageUrl,
} from "@/lib/storage-service";
import {
  PROMO_LABEL_PRESETS,
  formatShortDate,
  isTourUpcoming,
} from "@/lib/flyers-utils";

interface QueuedFile {
  id: string;
  file: File;
  previewUrl: string;
  type: "image" | "video";
  name: string;
}

interface FlyerFormProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onSave: (flyerData: Omit<Flyer, "id"> & { id?: string }) => Promise<void> | void;
  onBatchSave?: (flyers: Array<Omit<Flyer, "id">>) => Promise<void> | void;
  flyer: Flyer | null;
  tours: Tour[];
  defaultTourId?: string | null;
  createdByLabel?: string;
}

interface FormState {
  name: string;
  description: string;
  promoLabel: string;
  tourId: string | null;
  isGeneralPromotion: boolean;
  isActive: boolean;
  isPinned: boolean;
  validUntil: string;
  ctaLabel: string;
}

const defaultFormState: FormState = {
  name: "",
  description: "",
  promoLabel: "",
  tourId: null,
  isGeneralPromotion: false,
  isActive: true,
  isPinned: false,
  validUntil: "",
  ctaLabel: "",
};

function cleanFileTitle(filename: string): string {
  return filename
    .replace(/\.[^/.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function FlyerForm({
  isOpen,
  onOpenChange,
  onSave,
  onBatchSave,
  flyer,
  tours,
  defaultTourId = null,
  createdByLabel,
}: FlyerFormProps) {
  const [formData, setFormData] = useState<FormState>(defaultFormState);
  const [queuedFiles, setQueuedFiles] = useState<QueuedFile[]>([]);
  const [existingPreviewUrl, setExistingPreviewUrl] = useState<string | null>(null);
  const [existingMediaType, setExistingMediaType] = useState<"image" | "video">("image");
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { toast } = useToast();

  // Revoke object URLs when dialog closes or queue clears
  const clearQueue = (items: QueuedFile[]) => {
    items.forEach((item) => {
      if (item.previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(item.previewUrl);
      }
    });
  };

  useEffect(() => {
    if (isOpen) {
      if (flyer) {
        setFormData({
          name: flyer.name || "",
          description: flyer.description || "",
          promoLabel: flyer.promoLabel || "",
          tourId: flyer.tourId || null,
          isGeneralPromotion: Boolean(flyer.isGeneralPromotion),
          isActive: flyer.isActive !== false,
          isPinned: Boolean(flyer.isPinned),
          validUntil: flyer.validUntil || "",
          ctaLabel: flyer.ctaLabel || "",
        });
        setExistingPreviewUrl(flyer.url || null);
        setExistingMediaType(flyer.type || "image");
      } else {
        setFormData({
          ...defaultFormState,
          tourId: defaultTourId || null,
        });
        setExistingPreviewUrl(null);
        setExistingMediaType("image");
      }
      setQueuedFiles((prev) => {
        clearQueue(prev);
        return [];
      });
      setIsDragging(false);
      setIsUploading(false);
      setUploadProgressText("");
    }
  }, [flyer, isOpen, defaultTourId]);

  const handleFieldChange = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const ingestFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).filter(
      (f) => f.type.startsWith("image/") || f.type.startsWith("video/")
    );
    if (incoming.length === 0) {
      toast({
        title: "Formato no compatible",
        description: "Seleccioná imágenes (JPG, PNG, WEBP) o videos (MP4, WEBM).",
        variant: "destructive",
      });
      return;
    }

    // In edit mode, only allow replacing with 1 file
    const filesToUse = flyer ? [incoming[0]] : incoming;

    const newItems: QueuedFile[] = filesToUse.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      type: file.type.startsWith("video/") ? "video" : "image",
      name: cleanFileTitle(file.name),
    }));

    if (flyer) {
      setQueuedFiles((prev) => {
        clearQueue(prev);
        return newItems;
      });
    } else {
      setQueuedFiles((prev) => {
        const next = [...prev, ...newItems];
        // Auto-fill single flyer name if empty and only 1 file selected
        if (next.length === 1 && !formData.name.trim()) {
          setFormData((f) => ({ ...f, name: next[0].name }));
        }
        return next;
      });
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      ingestFiles(e.target.files);
    }
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      ingestFiles(e.dataTransfer.files);
    }
  };

  const handleRemoveQueuedFile = (id: string) => {
    setQueuedFiles((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target && target.previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleRenameQueuedFile = (id: string, name: string) => {
    setQueuedFiles((prev) =>
      prev.map((item) => (item.id === id ? { ...item, name } : item))
    );
  };

  const isBatchMode = !flyer && queuedFiles.length > 1;
  const activeSinglePreview = queuedFiles[0]?.previewUrl || existingPreviewUrl;
  const activeSingleType = queuedFiles[0]?.type || existingMediaType;

  const selectedTour = formData.tourId
    ? tours.find((t) => t.id === formData.tourId) || null
    : null;

  // Sort tours: upcoming public first, then upcoming private, then past (if currently assigned)
  const selectableTours = [...tours]
    .filter((t) => isTourUpcoming(t) || t.id === formData.tourId)
    .sort((a, b) => {
      const aUp = isTourUpcoming(a) ? 0 : 1;
      const bUp = isTourUpcoming(b) ? 0 : 1;
      if (aUp !== bUp) return aUp - bUp;
      const aPub = a.isPublic ? 0 : 1;
      const bPub = b.isPublic ? 0 : 1;
      if (aPub !== bPub) return aPub - bPub;
      const aTime = a.date ? new Date(a.date).getTime() : 0;
      const bTime = b.date ? new Date(b.date).getTime() : 0;
      return aTime - bTime;
    });

  const handleSubmit = async () => {
    if (!flyer && queuedFiles.length === 0) {
      toast({
        title: "Falta el archivo",
        description: "Subí al menos una imagen o video para el flyer.",
        variant: "destructive",
      });
      return;
    }

    setIsUploading(true);
    const uploadedUrls: string[] = [];
    const nowIso = new Date().toISOString();

    try {
      // Multi-file batch create
      if (isBatchMode) {
        const createdPayload: Array<Omit<Flyer, "id">> = [];
        for (let i = 0; i < queuedFiles.length; i += 1) {
          const item = queuedFiles[i];
          setUploadProgressText(`Subiendo ${i + 1} de ${queuedFiles.length}...`);
          const url = await uploadFileToStorage(item.file, "flyers");
          uploadedUrls.push(url);
          createdPayload.push({
            name: (item.name || formData.name || "").trim(),
            url,
            type: item.type,
            tourId: formData.tourId || null,
            isGeneralPromotion: formData.isGeneralPromotion,
            description: formData.description.trim() || undefined,
            promoLabel: formData.promoLabel.trim() || undefined,
            isActive: formData.isActive,
            isPinned: formData.isPinned,
            validUntil: formData.validUntil || null,
            ctaLabel: formData.ctaLabel.trim() || undefined,
            createdAt: nowIso,
            updatedAt: nowIso,
            createdBy: createdByLabel || undefined,
          });
        }

        if (onBatchSave) {
          await onBatchSave(createdPayload);
        } else {
          for (const entry of createdPayload) {
            await onSave(entry);
          }
        }
        clearQueue(queuedFiles);
        setQueuedFiles([]);
        return;
      }

      // Single create or edit
      let mediaUrl = flyer?.url || "";
      let mediaType: "image" | "video" = flyer?.type || "image";
      const previousUrl = flyer?.url;
      const replacement = queuedFiles[0];

      if (replacement) {
        setUploadProgressText("Subiendo archivo...");
        const url = await uploadFileToStorage(replacement.file, "flyers");
        uploadedUrls.push(url);
        mediaUrl = url;
        mediaType = replacement.type;
      }

      const finalData: Omit<Flyer, "id"> & { id?: string } = {
        id: flyer?.id,
        name: (formData.name || replacement?.name || "").trim(),
        url: mediaUrl,
        type: mediaType,
        tourId: formData.tourId || null,
        isGeneralPromotion: formData.isGeneralPromotion,
        description: formData.description.trim() || "",
        promoLabel: formData.promoLabel.trim() || "",
        isActive: formData.isActive,
        isPinned: formData.isPinned,
        validUntil: formData.validUntil || null,
        ctaLabel: formData.ctaLabel.trim() || "",
        createdAt: flyer?.createdAt || nowIso,
        updatedAt: nowIso,
        createdBy: flyer?.createdBy || createdByLabel || undefined,
      };

      await onSave(finalData);

      if (replacement && previousUrl && isStorageUrl(previousUrl)) {
        const deleted = await deleteFileFromStorage(previousUrl);
        if (!deleted) {
          console.warn("No se pudo eliminar el archivo anterior del Storage");
        }
      }

      clearQueue(queuedFiles);
      setQueuedFiles([]);
    } catch (error) {
      console.error("Error saving/uploading flyer:", error);
      for (const orphanUrl of uploadedUrls) {
        await deleteFileFromStorage(orphanUrl).catch(() => {});
      }
      toast({
        title: "Error al subir archivo",
        description: "No se pudo completar la carga. Verificá tu conexión e intentá nuevamente.",
        variant: "destructive",
      });
    } finally {
      setIsUploading(false);
      setUploadProgressText("");
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!isUploading) onOpenChange(open);
      }}
    >
      <DialogContent className="sm:max-w-3xl flex flex-col max-h-[92vh] p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 border-b bg-card">
          <DialogTitle className="text-xl font-headline">
            {flyer
              ? "Editar Flyer"
              : isBatchMode
                ? `Subir ${queuedFiles.length} Flyers en Lote`
                : "Subir Nuevo Flyer"}
          </DialogTitle>
          <DialogDescription>
            {flyer
              ? "Actualizá el diseño, el viaje asociado, la vigencia o el estado de publicación."
              : "Arrastrá una o varias placas/videos (formato vertical 9:16, cuadrado o horizontal) y configurá cómo se mostrarán a los clientes."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            {/* Left column: Media dropzone & preview */}
            <div className="md:col-span-5 space-y-3">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                Material visual {!flyer && "(uno o varios)"}
              </Label>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={cn(
                  "relative border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-colors",
                  isDragging
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-primary/50 hover:bg-muted/40"
                )}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple={!flyer}
                  onChange={handleFileInputChange}
                  className="hidden"
                />
                <div className="flex flex-col items-center gap-2 py-2">
                  <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                    <UploadCloud className="w-5 h-5" />
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-foreground">
                      {flyer
                        ? "Reemplazar imagen o video"
                        : queuedFiles.length > 0
                          ? "Agregar más archivos"
                          : "Arrastrá archivos o hacé clic"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      JPG, PNG, WEBP o MP4 · Ideal 1080×1920
                    </p>
                  </div>
                </div>
              </div>

              {/* Single Preview */}
              {!isBatchMode && activeSinglePreview && (
                <div className="relative rounded-xl overflow-hidden border bg-muted/40 flex items-center justify-center min-h-[240px] max-h-[360px]">
                  {activeSingleType === "video" ? (
                    <video
                      src={
                        activeSinglePreview.startsWith("blob:")
                          ? activeSinglePreview
                          : getDisplayUrl(activeSinglePreview)
                      }
                      controls
                      className="max-h-[360px] w-full object-contain bg-black"
                    />
                  ) : (
                    <Image
                      src={
                        activeSinglePreview.startsWith("blob:")
                          ? activeSinglePreview
                          : getDisplayUrl(activeSinglePreview)
                      }
                      alt="Vista previa del flyer"
                      width={360}
                      height={640}
                      unoptimized={activeSinglePreview.startsWith("blob:")}
                      className="max-h-[360px] w-auto object-contain"
                    />
                  )}
                  {queuedFiles[0] && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveQueuedFile(queuedFiles[0].id);
                      }}
                      className="absolute top-2 right-2 bg-black/70 hover:bg-black text-white rounded-full p-1.5 transition-colors"
                      title="Quitar archivo seleccionado"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* Batch Queue Preview */}
              {isBatchMode && (
                <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{queuedFiles.length} archivos listos para subir</span>
                    <button
                      type="button"
                      onClick={() => {
                        clearQueue(queuedFiles);
                        setQueuedFiles([]);
                      }}
                      className="text-destructive hover:underline"
                    >
                      Limpiar todo
                    </button>
                  </div>
                  {queuedFiles.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-2.5 p-2 rounded-lg border bg-card"
                    >
                      <div className="relative w-11 h-14 rounded overflow-hidden bg-muted shrink-0 flex items-center justify-center">
                        {item.type === "video" ? (
                          <Film className="w-5 h-5 text-muted-foreground" />
                        ) : (
                          <Image
                            src={item.previewUrl}
                            alt={item.name}
                            fill
                            unoptimized
                            className="object-cover"
                          />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <Input
                          value={item.name}
                          onChange={(e) =>
                            handleRenameQueuedFile(item.id, e.target.value)
                          }
                          placeholder="Título del flyer"
                          className="h-8 text-xs"
                        />
                        <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                          {item.type === "video" ? (
                            <Film className="w-3 h-3" />
                          ) : (
                            <ImageIcon className="w-3 h-3" />
                          )}
                          <span>
                            {(item.file.size / (1024 * 1024)).toFixed(2)} MB
                          </span>
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => handleRemoveQueuedFile(item.id)}
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Right column: Metadata & publishing rules */}
            <div className="md:col-span-7 space-y-4">
              {!isBatchMode && (
                <div className="space-y-1.5">
                  <Label htmlFor="flyer-name">Título del flyer</Label>
                  <Input
                    id="flyer-name"
                    placeholder="Ej: Escapada a Bariloche — Vacaciones de Invierno"
                    value={formData.name}
                    onChange={(e) => handleFieldChange("name", e.target.value)}
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="flyer-tour">Viaje asociado</Label>
                <Select
                  value={formData.tourId || "none"}
                  onValueChange={(val) =>
                    handleFieldChange("tourId", val === "none" ? null : val)
                  }
                >
                  <SelectTrigger id="flyer-tour">
                    <SelectValue placeholder="Seleccionar viaje..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">
                      Sin viaje específico (solo placa / promo general)
                    </SelectItem>
                    {selectableTours.map((t) => {
                      const shortDate = formatShortDate(t.date);
                      const upcoming = isTourUpcoming(t);
                      const suffix = !upcoming
                        ? " (Finalizado)"
                        : !t.isPublic
                          ? " (Privado)"
                          : "";
                      return (
                        <SelectItem key={t.id} value={t.id}>
                          {t.destination}
                          {shortDate ? ` · ${shortDate}` : ""}
                          {suffix}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
                {selectedTour && !selectedTour.isPublic && (
                  <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1.5 pt-0.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Este viaje está oculto al público. El flyer se guardará pero no aparecerá a clientes hasta publicar el viaje.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="flyer-promo-label">
                  Destacado corto (Opcional)
                </Label>
                <Input
                  id="flyer-promo-label"
                  placeholder="Ej: Últimos cupos, 2x1, Cuotas sin interés..."
                  value={formData.promoLabel}
                  onChange={(e) => handleFieldChange("promoLabel", e.target.value)}
                  maxLength={40}
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {PROMO_LABEL_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        handleFieldChange(
                          "promoLabel",
                          formData.promoLabel === preset ? "" : preset
                        )
                      }
                      className={cn(
                        "text-[11px] px-2 py-0.5 rounded-md border transition-colors",
                        formData.promoLabel === preset
                          ? "bg-primary text-primary-foreground border-primary font-medium"
                          : "bg-muted/40 text-muted-foreground border-border hover:text-foreground hover:bg-muted"
                      )}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="flyer-description">
                  Descripción / Copy para clientes y WhatsApp (Opcional)
                </Label>
                <Textarea
                  id="flyer-description"
                  rows={2}
                  placeholder="Ej: Incluye traslado ida y vuelta, 4 noches con desayuno y coordinador permanente."
                  value={formData.description}
                  onChange={(e) => handleFieldChange("description", e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="flyer-valid-until" className="flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 text-muted-foreground" />
                    Válido hasta (Opcional)
                  </Label>
                  <IsoDatePicker
                    id="flyer-valid-until"
                    value={formData.validUntil}
                    onChange={(iso) => handleFieldChange("validUntil", iso)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="flyer-cta">Texto del botón (Opcional)</Label>
                  <Input
                    id="flyer-cta"
                    placeholder="Reservar este viaje"
                    value={formData.ctaLabel}
                    onChange={(e) => handleFieldChange("ctaLabel", e.target.value)}
                    maxLength={32}
                  />
                </div>
              </div>

              <div className="rounded-xl border bg-muted/25 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Eye className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                    <div>
                      <Label htmlFor="flyer-active" className="text-sm font-medium cursor-pointer">
                        Visible para clientes
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Desactivalo para guardarlo como borrador u ocultarlo sin borrarlo.
                      </p>
                    </div>
                  </div>
                  <Switch
                    id="flyer-active"
                    checked={formData.isActive}
                    onCheckedChange={(checked) => handleFieldChange("isActive", checked)}
                  />
                </div>

                <div className="border-t pt-3 flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Pin className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                    <div>
                      <Label htmlFor="flyer-pinned" className="text-sm font-medium cursor-pointer">
                        Fijar primero en la galería
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Aparecerá al inicio de los flyers tanto en el panel como en la web.
                      </p>
                    </div>
                  </div>
                  <Switch
                    id="flyer-pinned"
                    checked={formData.isPinned}
                    onCheckedChange={(checked) => handleFieldChange("isPinned", checked)}
                  />
                </div>

                <div className="border-t pt-3 flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Sparkles className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                    <div>
                      <Label htmlFor="flyer-promo" className="text-sm font-medium cursor-pointer">
                        Marcar como promoción especial
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Destacalo en la sección de promociones y ofertas.
                      </p>
                    </div>
                  </div>
                  <Switch
                    id="flyer-promo"
                    checked={formData.isGeneralPromotion}
                    onCheckedChange={(checked) =>
                      handleFieldChange("isGeneralPromotion", checked)
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="px-6 py-4 border-t bg-card flex flex-row items-center justify-between sm:justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isUploading}
          >
            Cancelar
          </Button>
          <Button type="button" onClick={handleSubmit} disabled={isUploading}>
            {isUploading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {isUploading
              ? uploadProgressText || "Subiendo..."
              : flyer
                ? "Guardar cambios"
                : isBatchMode
                  ? `Publicar ${queuedFiles.length} flyers`
                  : "Publicar flyer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

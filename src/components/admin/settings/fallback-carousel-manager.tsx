"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ChevronUp,
  ChevronDown,
  Trash2,
  Upload,
  Save,
  Loader2,
  Images,
  Link2,
  Plus,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { FallbackCarouselImage, GeneralSettings } from "@/lib/types";
import { moveCarouselSlide, normalizeFallbackCarouselImages } from "@/lib/carousel-utils";
import { uploadFileToStorage, deleteFileFromStorage, isStorageUrl } from "@/lib/storage-service";
import { getDocumentById, saveDocument } from "@/lib/firestore-services";
import { getDisplayUrl, cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

interface FallbackCarouselManagerProps {
  initialImages?: FallbackCarouselImage[];
  onSaved?: (images: FallbackCarouselImage[]) => void;
}

export function FallbackCarouselManager({
  initialImages,
  onSaved,
}: FallbackCarouselManagerProps) {
  const { toast } = useToast();
  const [slides, setSlides] = useState<FallbackCarouselImage[]>(() =>
    normalizeFallbackCarouselImages(initialImages)
  );
  const [removedStorageUrls, setRemovedStorageUrls] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [previewIdx, setPreviewIdx] = useState(0);

  useEffect(() => {
    setSlides(normalizeFallbackCarouselImages(initialImages));
  }, [initialImages]);

  useEffect(() => {
    if (previewIdx >= slides.length && slides.length > 0) {
      setPreviewIdx(0);
    }
  }, [slides.length, previewIdx]);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploading(true);
    try {
      const added: FallbackCarouselImage[] = [];
      for (const file of Array.from(files)) {
        const uploadedUrl = await uploadFileToStorage(file, "settings");
        const cleanName = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
        added.push({
          id: `slide-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          url: uploadedUrl,
          title: cleanName ? cleanName.charAt(0).toUpperCase() + cleanName.slice(1) : "",
          subtitle: "",
          linkUrl: "",
        });
      }
      setSlides((prev) => [...prev, ...added]);
      toast({
        title: `${added.length} imagen${added.length === 1 ? "" : "es"} subida${added.length === 1 ? "" : "s"}`,
        description: "Presioná 'Guardar Ruleta de Imágenes' para publicar los cambios en la portada.",
      });
    } catch (error) {
      console.error("Error uploading carousel fallback image:", error);
      toast({
        title: "Error al subir imágenes",
        description: "No se pudieron cargar las imágenes seleccionadas.",
        variant: "destructive",
      });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleAddByUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith("/")) {
      toast({
        title: "URL inválida",
        description: "Ingresá una URL válida que empiece con https://",
        variant: "destructive",
      });
      return;
    }
    setSlides((prev) => [
      ...prev,
      {
        id: `slide-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        url: trimmed,
        title: "",
        subtitle: "",
        linkUrl: "",
      },
    ]);
    setUrlInput("");
  };

  const handleUpdateSlide = (
    id: string,
    field: keyof Pick<FallbackCarouselImage, "title" | "subtitle" | "linkUrl">,
    value: string
  ) => {
    setSlides((prev) => prev.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
  };

  const handleMove = (id: string, direction: "up" | "down") => {
    setSlides((prev) => moveCarouselSlide(prev, id, direction));
  };

  const handleRemove = (slide: FallbackCarouselImage) => {
    setSlides((prev) => prev.filter((s) => s.id !== slide.id));
    if (isStorageUrl(slide.url)) {
      setRemovedStorageUrls((prev) => [...prev, slide.url]);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const normalized = normalizeFallbackCarouselImages(slides);
      const currentSettings = (await getDocumentById<GeneralSettings>("settings", "general")) || {};
      await saveDocument(
        "settings",
        {
          ...currentSettings,
          fallbackCarouselImages: normalized,
        },
        "general"
      );

      for (const oldUrl of removedStorageUrls) {
        if (!normalized.some((s) => s.url === oldUrl)) {
          await deleteFileFromStorage(oldUrl).catch(() => false);
        }
      }
      setRemovedStorageUrls([]);
      onSaved?.(normalized);
      window.dispatchEvent(new Event("storage"));
      toast({
        title: "Ruleta de imágenes guardada",
        description:
          normalized.length > 0
            ? `Se mostrarán ${normalized.length} imagen${normalized.length === 1 ? "" : "es"} cuando no haya viajes activos.`
            : "Se limpiaron las imágenes de respaldo.",
      });
    } catch (error) {
      console.error("Error saving fallback carousel images:", error);
      toast({
        title: "Error al guardar",
        description: "No se pudieron guardar las imágenes de la ruleta.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const activePreviewSlide = slides[previewIdx] || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/25 p-4">
        <div className="space-y-1">
          <p className="text-sm font-semibold text-foreground">
            ¿Cuándo se muestran estas imágenes?
          </p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Cuando haya viajes públicos próximos con foto, la portada muestra las fotos de esos viajes. Si en algún momento no hay viajes disponibles, la ruleta rotará automáticamente estas imágenes para que la web siempre se vea completa y atractiva.
          </p>
        </div>
        <div className="shrink-0 text-right">
          <span className="text-xs font-semibold text-primary tabular-nums">
            {slides.length} {slides.length === 1 ? "imagen cargada" : "imágenes cargadas"}
          </span>
        </div>
      </div>

      {/* Live Preview Strip */}
      {activePreviewSlide && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-semibold text-muted-foreground">
              Vista previa de la ruleta en portada ({previewIdx + 1} / {slides.length})
            </Label>
            {slides.length > 1 && (
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-7 w-7"
                  aria-label="Imagen anterior"
                  onClick={() =>
                    setPreviewIdx((prev) => (prev === 0 ? slides.length - 1 : prev - 1))
                  }
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-7 w-7"
                  aria-label="Imagen siguiente"
                  onClick={() =>
                    setPreviewIdx((prev) => (prev === slides.length - 1 ? 0 : prev + 1))
                  }
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
          <div className="relative h-48 sm:h-56 w-full rounded-xl overflow-hidden border border-border/80 bg-slate-950">
            <img
              src={getDisplayUrl(activePreviewSlide.url)}
              alt={activePreviewSlide.title || "Vista previa de portada"}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover brightness-[0.65]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
            <div className="absolute bottom-4 inset-x-4 flex items-end justify-between gap-3 text-white">
              <div className="min-w-0">
                <p className="font-semibold text-sm sm:text-base truncate">
                  {activePreviewSlide.title || "Portada de respaldo"}
                </p>
                {activePreviewSlide.subtitle && (
                  <p className="text-xs text-white/80 truncate">{activePreviewSlide.subtitle}</p>
                )}
              </div>
              {slides.length > 1 && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {slides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-label={`Ir a diapositiva ${idx + 1}`}
                      onClick={() => setPreviewIdx(idx)}
                      className={cn(
                        "h-1.5 rounded-full transition-all",
                        idx === previewIdx ? "w-5 bg-primary" : "w-1.5 bg-white/50"
                      )}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Upload & URL Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="carouselFallbackUpload">Subir una o varias imágenes</Label>
          <div className="flex items-center gap-2">
            <Input
              id="carouselFallbackUpload"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={uploading}
              onChange={handleFilesSelected}
              className="file:text-primary-foreground file:font-semibold file:mr-3 file:px-3 file:py-1.5 file:rounded-md file:border-0 file:bg-primary hover:file:bg-primary/90"
            />
            {uploading && <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Recomendado: formato panorámico 16:9 (ej. 1920x1080 px) en JPG, PNG o WebP.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="carouselFallbackUrl">O agregar por enlace de imagen</Label>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Link2 className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                id="carouselFallbackUrl"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddByUrl();
                  }
                }}
                placeholder="https://.../foto-destino.jpg"
                className="pl-9"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={handleAddByUrl}
              disabled={!urlInput.trim()}
            >
              <Plus className="h-4 w-4 mr-1" />
              Agregar
            </Button>
          </div>
        </div>
      </div>

      {/* Slides List */}
      {slides.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center space-y-2 bg-muted/15">
          <Images className="h-9 w-9 mx-auto text-muted-foreground/50" />
          <p className="text-sm font-medium text-foreground">
            Todavía no agregaste imágenes de respaldo para la ruleta
          </p>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Subí fotos de tus destinos favoritos o paisajes para que los clientes siempre vean una portada atractiva aunque no haya salidas publicadas.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {slides.map((slide, index) => (
            <div
              key={slide.id}
              className="flex flex-col sm:flex-row gap-4 p-3.5 rounded-xl border border-border/80 bg-card"
            >
              <div className="relative w-full sm:w-44 h-28 rounded-lg overflow-hidden bg-muted shrink-0 border border-border/60">
                <img
                  src={getDisplayUrl(slide.url)}
                  alt={slide.title || `Imagen ${index + 1}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-semibold tabular-nums">
                  #{index + 1}
                </span>
              </div>

              <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-xs">Título en portada (opcional)</Label>
                  <Input
                    value={slide.title || ""}
                    onChange={(e) => handleUpdateSlide(slide.id, "title", e.target.value)}
                    placeholder="Ej: Próximas salidas grupales"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Subtítulo (opcional)</Label>
                  <Input
                    value={slide.subtitle || ""}
                    onChange={(e) => handleUpdateSlide(slide.id, "subtitle", e.target.value)}
                    placeholder="Ej: Consultá por WhatsApp nuevas fechas"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Enlace al hacer clic (opcional)</Label>
                  <Input
                    value={slide.linkUrl || ""}
                    onChange={(e) => handleUpdateSlide(slide.id, "linkUrl", e.target.value)}
                    placeholder="Ej: /tours o /contact (dejalo vacío si solo es decorativa)"
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <div className="flex sm:flex-col items-center justify-end sm:justify-center gap-1 shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => handleMove(slide.id, "up")}
                  disabled={index === 0}
                  aria-label={`Subir imagen ${index + 1}`}
                >
                  <ChevronUp className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => handleMove(slide.id, "down")}
                  disabled={index === slides.length - 1}
                  aria-label={`Bajar imagen ${index + 1}`}
                >
                  <ChevronDown className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-destructive hover:text-destructive"
                  onClick={() => handleRemove(slide)}
                  aria-label={`Eliminar imagen ${index + 1}`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/60">
        <p className="text-xs text-muted-foreground flex items-center gap-1.5">
          <Upload className="h-3.5 w-3.5" />
          Los cambios se reflejan al instante en la portada principal.
        </p>
        <Button type="button" onClick={handleSave} disabled={saving || uploading}>
          {saving ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <Save className="h-4 w-4 mr-2" />
          )}
          Guardar Ruleta de Imágenes
        </Button>
      </div>
    </div>
  );
}

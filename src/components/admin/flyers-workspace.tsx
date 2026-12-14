"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import Image from "next/image";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  PlusCircle,
  MoreHorizontal,
  Edit,
  Trash2,
  Maximize,
  Search,
  Eye,
  EyeOff,
  Pin,
  PinOff,
  Download,
  Copy,
  Check,
  ExternalLink,
  Share2,
  Film,
  Image as ImageIcon,
  LayoutGrid,
  Layers,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  CalendarClock,
  Sparkles,
} from "lucide-react";
import type { Tour, Flyer } from "@/lib/types";
import { useToast } from "@/hooks/use-toast";
import {
  getAllFromCollection_client,
  deleteDocument,
  saveDocument,
} from "@/lib/firestore-services";
import { FlyerForm } from "@/components/admin/flyer-form";
import { getDisplayUrl, cn } from "@/lib/utils";
import { deleteFileFromStorage, isStorageUrl } from "@/lib/storage-service";
import { useAuth } from "@/components/auth/auth-provider";
import {
  CATEGORY_LABELS,
  type StaffFlyerFilter,
  buildSafeFileName,
  buildStaffShareText,
  buildWhatsAppUrl,
  computeStaffFlyerStats,
  downloadMediaAsset,
  filterStaffFlyers,
  formatShortDate,
  formatTourPrice,
  getDaysUntilExpiration,
  getFlyerStatus,
  getFlyerStatusMeta,
  isFlyerActive,
  openExternalSafely,
  toSafeDate,
} from "@/lib/flyers-utils";

interface FlyersWorkspaceProps {
  role: "admin" | "employee";
}

const FILTER_TABS: Array<{ key: StaffFlyerFilter; label: string }> = [
  { key: "all", label: "Todos" },
  { key: "live", label: "En vivo" },
  { key: "hidden", label: "Ocultos" },
  { key: "attention", label: "Atención" },
  { key: "promo", label: "Promos" },
  { key: "linked", label: "Con viaje" },
  { key: "video", label: "Videos" },
];

export function FlyersWorkspace({ role }: FlyersWorkspaceProps) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [flyers, setFlyers] = useState<Flyer[]>([]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<StaffFlyerFilter>("all");
  const [tourFilter, setTourFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"grid" | "grouped">("grid");

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [selectedFlyer, setSelectedFlyer] = useState<Flyer | null>(null);
  const [defaultTourForForm, setDefaultTourForForm] = useState<string | null>(null);

  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [flyerPendingDelete, setFlyerPendingDelete] = useState<Flyer | null>(null);
  const [busyFlyerId, setBusyFlyerId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [flyersData, toursData] = await Promise.all([
        getAllFromCollection_client<Flyer>("flyers"),
        getAllFromCollection_client<Tour>("tours"),
      ]);
      const processedTours = toursData.map((t) => ({
        ...t,
        date: toSafeDate(t.date) || new Date(0),
      }));
      setFlyers(flyersData);
      setTours(processedTours);
    } catch (error) {
      console.error("Error cargando flyers:", error);
      toast({
        title: "Error al cargar",
        description: "No se pudieron obtener los flyers. Intentá nuevamente.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const tourMap = useMemo(() => {
    const map: Record<string, Tour> = {};
    for (const t of tours) {
      map[t.id] = t;
    }
    return map;
  }, [tours]);

  const stats = useMemo(
    () => computeStaffFlyerStats(flyers, tourMap),
    [flyers, tourMap]
  );

  const toursWithFlyers = useMemo(() => {
    const ids = new Set(flyers.map((f) => f.tourId).filter(Boolean) as string[]);
    return tours
      .filter((t) => ids.has(t.id))
      .sort((a, b) => (a.destination || "").localeCompare(b.destination || "", "es"));
  }, [flyers, tours]);

  const filteredFlyers = useMemo(
    () =>
      filterStaffFlyers({
        flyers,
        tourMap,
        filter: activeFilter,
        tourIdFilter: tourFilter,
        query: searchQuery,
      }),
    [flyers, tourMap, activeFilter, tourFilter, searchQuery]
  );

  const groupedFlyers = useMemo(() => {
    const groups: Array<{
      key: string;
      title: string;
      subtitle?: string;
      tour?: Tour;
      items: Flyer[];
    }> = [];
    const byTour = new Map<string, Flyer[]>();
    const generalPromos: Flyer[] = [];
    const unassigned: Flyer[] = [];

    for (const f of filteredFlyers) {
      if (f.tourId && tourMap[f.tourId]) {
        const list = byTour.get(f.tourId) || [];
        list.push(f);
        byTour.set(f.tourId, list);
      } else if (f.isGeneralPromotion) {
        generalPromos.push(f);
      } else {
        unassigned.push(f);
      }
    }

    if (generalPromos.length > 0) {
      groups.push({
        key: "general-promos",
        title: "Promociones Generales",
        subtitle: "Placas y campañas no atadas a una salida específica",
        items: generalPromos,
      });
    }

    for (const [tourId, items] of byTour.entries()) {
      const tour = tourMap[tourId];
      const dateStr = formatShortDate(tour.date);
      const priceStr = formatTourPrice(tour);
      groups.push({
        key: tourId,
        title: tour.destination,
        subtitle: [
          tour.category ? CATEGORY_LABELS[tour.category] : null,
          dateStr ? `Salida ${dateStr}` : null,
          priceStr,
          !tour.isPublic ? "Viaje privado" : null,
        ]
          .filter(Boolean)
          .join(" · "),
        tour,
        items,
      });
    }

    if (unassigned.length > 0) {
      groups.push({
        key: "unassigned",
        title: "Sin viaje asignado",
        subtitle: "Flyers sueltos o vinculados a viajes eliminados",
        items: unassigned,
      });
    }

    return groups;
  }, [filteredFlyers, tourMap]);

  const viewingFlyer =
    viewerIndex !== null && filteredFlyers[viewerIndex]
      ? filteredFlyers[viewerIndex]
      : null;

  useEffect(() => {
    if (viewerIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        setViewerIndex((prev) =>
          prev === null ? null : (prev + 1) % filteredFlyers.length
        );
      } else if (e.key === "ArrowLeft") {
        setViewerIndex((prev) =>
          prev === null
            ? null
            : (prev - 1 + filteredFlyers.length) % filteredFlyers.length
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewerIndex, filteredFlyers.length]);

  const getPublicShareUrl = (flyer: Flyer): string => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}/flyers?flyer=${encodeURIComponent(flyer.id)}`;
  };

  const handleCreate = (presetTourId?: string | null) => {
    setSelectedFlyer(null);
    setDefaultTourForForm(presetTourId || null);
    setIsFormOpen(true);
  };

  const handleEdit = (flyer: Flyer) => {
    setSelectedFlyer(flyer);
    setDefaultTourForForm(null);
    setIsFormOpen(true);
  };

  const handleFlyerSave = async (
    flyerData: Omit<Flyer, "id"> & { id?: string }
  ) => {
    try {
      await saveDocument("flyers", flyerData, flyerData.id || undefined);
      window.dispatchEvent(new Event("storage"));
      toast({
        title: flyerData.id ? "Flyer actualizado" : "Flyer publicado",
        description: "Los cambios ya están guardados.",
      });
      await fetchData();
      setIsFormOpen(false);
    } catch (error) {
      console.error("Error saving flyer:", error);
      toast({
        title: "Error al guardar",
        description: "No se pudo guardar el flyer.",
        variant: "destructive",
      });
      throw error;
    }
  };

  const handleBatchSave = async (items: Array<Omit<Flyer, "id">>) => {
    try {
      for (const entry of items) {
        await saveDocument("flyers", entry);
      }
      window.dispatchEvent(new Event("storage"));
      toast({
        title: `${items.length} flyers publicados`,
        description: "Todos los archivos se cargaron correctamente.",
      });
      await fetchData();
      setIsFormOpen(false);
    } catch (error) {
      console.error("Error batch saving flyers:", error);
      toast({
        title: "Error al guardar el lote",
        description: "Algunos flyers podrían no haberse guardado.",
        variant: "destructive",
      });
      throw error;
    }
  };

  const handleQuickPatch = async (
    flyer: Flyer,
    patch: Partial<Flyer>,
    successTitle: string
  ) => {
    setBusyFlyerId(flyer.id);
    try {
      const updated: Flyer = {
        ...flyer,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      const { id, ...rest } = updated;
      await saveDocument("flyers", rest, id);
      setFlyers((prev) => prev.map((f) => (f.id === id ? updated : f)));
      window.dispatchEvent(new Event("storage"));
      toast({ title: successTitle });
    } catch (error) {
      console.error("Error updating flyer:", error);
      toast({
        title: "No se pudo actualizar",
        variant: "destructive",
      });
    } finally {
      setBusyFlyerId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!flyerPendingDelete) return;
    const target = flyerPendingDelete;
    setFlyerPendingDelete(null);
    setBusyFlyerId(target.id);
    try {
      if (target.url && isStorageUrl(target.url)) {
        await deleteFileFromStorage(target.url);
      }
      await deleteDocument("flyers", target.id);
      setFlyers((prev) => prev.filter((f) => f.id !== target.id));
      setViewerIndex(null);
      window.dispatchEvent(new Event("storage"));
      toast({
        title: "Flyer eliminado",
        description: "El archivo y el registro fueron borrados.",
      });
    } catch (error) {
      console.error("Error deleting flyer:", error);
      toast({
        title: "Error al eliminar",
        description: "No se pudo eliminar el flyer.",
        variant: "destructive",
      });
    } finally {
      setBusyFlyerId(null);
    }
  };

  const handleCopyLink = async (flyer: Flyer) => {
    const shareUrl = getPublicShareUrl(flyer);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedId(flyer.id);
      toast({
        title: "Enlace copiado",
        description: "Listo para enviar a clientes o pegar en redes.",
      });
      setTimeout(() => setCopiedId((prev) => (prev === flyer.id ? null : prev)), 2000);
    } catch {
      toast({
        title: "No se pudo copiar",
        description: shareUrl,
      });
    }
  };

  const handleShareWhatsApp = (flyer: Flyer) => {
    const tour = flyer.tourId ? tourMap[flyer.tourId] : undefined;
    const text = buildStaffShareText(flyer, tour, getPublicShareUrl(flyer));
    // Empty phone lets the staff member choose any client/group in WhatsApp
    openExternalSafely(buildWhatsAppUrl("", text));
  };

  const handleCopyWhatsAppCopy = async (flyer: Flyer) => {
    const tour = flyer.tourId ? tourMap[flyer.tourId] : undefined;
    const text = buildStaffShareText(flyer, tour, getPublicShareUrl(flyer));
    try {
      await navigator.clipboard.writeText(text);
      toast({
        title: "Texto promocional copiado",
        description: "Pegalo directamente en WhatsApp, Instagram o Facebook.",
      });
    } catch {
      toast({ title: "No se pudo copiar el texto", variant: "destructive" });
    }
  };

  const handleDownload = async (flyer: Flyer) => {
    const tour = flyer.tourId ? tourMap[flyer.tourId] : undefined;
    toast({ title: "Descargando archivo..." });
    await downloadMediaAsset(
      getDisplayUrl(flyer.url),
      buildSafeFileName(flyer, tour)
    );
  };

  const openViewerForFlyer = (flyer: Flyer) => {
    const idx = filteredFlyers.findIndex((f) => f.id === flyer.id);
    setViewerIndex(idx >= 0 ? idx : 0);
  };

  const renderFlyerCard = (flyer: Flyer) => {
    const tour = flyer.tourId ? tourMap[flyer.tourId] : undefined;
    const status = getFlyerStatus(flyer, tour);
    const statusMeta = getFlyerStatusMeta(status);
    const active = isFlyerActive(flyer);
    const isBusy = busyFlyerId === flyer.id;
    const daysLeft = getDaysUntilExpiration(flyer.validUntil);
    const shortDate = tour ? formatShortDate(tour.date) : null;
    const priceText = formatTourPrice(tour);

    const statusColor =
      statusMeta.tone === "positive"
        ? "bg-emerald-600/90 text-white"
        : statusMeta.tone === "warning"
          ? "bg-amber-600/90 text-white"
          : statusMeta.tone === "danger"
            ? "bg-rose-600/90 text-white"
            : "bg-zinc-800/85 text-zinc-100";

    return (
      <Card
        key={flyer.id}
        className={cn(
          "overflow-hidden group flex flex-col border transition-all duration-200 hover:shadow-md",
          !active && "opacity-75",
          flyer.isPinned && "ring-1 ring-primary/40 border-primary/40"
        )}
      >
        <div
          className="relative w-full aspect-[3/4] bg-muted/50 cursor-pointer overflow-hidden"
          onClick={() => openViewerForFlyer(flyer)}
        >
          {flyer.type === "video" ? (
            <video
              src={getDisplayUrl(flyer.url)}
              muted
              playsInline
              preload="metadata"
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <Image
              src={getDisplayUrl(flyer.url)}
              alt={flyer.name || tour?.destination || "Flyer"}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
              className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          )}

          {/* Subtle top scrim for legible overlays */}
          <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/55 to-transparent pointer-events-none" />

          <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
            <span
              className={cn(
                "text-[11px] font-semibold px-2 py-0.5 rounded-md backdrop-blur-sm tracking-tight",
                statusColor
              )}
            >
              {statusMeta.shortLabel}
            </span>

            <div className="flex items-center gap-1">
              {flyer.isPinned && (
                <span
                  title="Fijado arriba"
                  className="bg-primary text-primary-foreground p-1 rounded-md shadow-sm"
                >
                  <Pin className="w-3 h-3" />
                </span>
              )}
              {flyer.type === "video" && (
                <span
                  title="Video"
                  className="bg-black/70 text-white p-1 rounded-md backdrop-blur-sm"
                >
                  <Film className="w-3 h-3" />
                </span>
              )}
            </div>
          </div>

          {flyer.promoLabel && (
            <div className="absolute bottom-2.5 left-2.5 right-2.5 pointer-events-none">
              <span className="inline-block bg-black/75 backdrop-blur-sm text-white text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded">
                {flyer.promoLabel}
              </span>
            </div>
          )}

          {/* Hover preview button */}
          <div className="absolute inset-0 bg-black/25 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="shadow-md"
              onClick={(e) => {
                e.stopPropagation();
                openViewerForFlyer(flyer);
              }}
            >
              <Maximize className="mr-1.5 h-3.5 w-3.5" />
              Vista previa
            </Button>
          </div>
        </div>

        <div className="p-3.5 flex flex-col flex-1 gap-2">
          <div className="min-w-0">
            <h3
              className="font-semibold text-sm text-foreground truncate"
              title={flyer.name || tour?.destination || "Flyer sin título"}
            >
              {flyer.name || tour?.destination || "Flyer sin título"}
            </h3>
            <p className="text-xs text-muted-foreground truncate mt-0.5 tabular-nums">
              {tour
                ? [
                    tour.destination,
                    shortDate ? `Sal. ${shortDate}` : null,
                    priceText,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : flyer.isGeneralPromotion
                  ? "Promoción general"
                  : "Sin viaje asignado"}
            </p>
            {flyer.validUntil && (
              <p
                className={cn(
                  "text-[11px] mt-1 flex items-center gap-1 tabular-nums",
                  daysLeft !== null && daysLeft < 0
                    ? "text-rose-600 dark:text-rose-400 font-medium"
                    : daysLeft !== null && daysLeft <= 3
                      ? "text-amber-600 dark:text-amber-400 font-medium"
                      : "text-muted-foreground"
                )}
              >
                <CalendarClock className="w-3 h-3 shrink-0" />
                {daysLeft !== null && daysLeft < 0
                  ? `Venció el ${formatShortDate(flyer.validUntil)}`
                  : daysLeft === 0
                    ? "Vence hoy"
                    : `Válido hasta ${formatShortDate(flyer.validUntil)}`}
              </p>
            )}
          </div>

          {/* Quick commercial & management action bar */}
          <div className="pt-2 mt-auto border-t flex items-center justify-between gap-1">
            <div className="flex items-center gap-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10"
                title="Compartir por WhatsApp con texto promocional"
                onClick={() => handleShareWhatsApp(flyer)}
              >
                <Share2 className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                title="Descargar para Estados / Instagram"
                onClick={() => handleDownload(flyer)}
              >
                <Download className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                title="Copiar enlace directo del flyer"
                onClick={() => handleCopyLink(flyer)}
              >
                {copiedId === flyer.id ? (
                  <Check className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={isBusy}
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                title={active ? "Ocultar de clientes" : "Mostrar a clientes"}
                onClick={() =>
                  handleQuickPatch(
                    flyer,
                    { isActive: !active },
                    active ? "Flyer ocultado" : "Flyer visible nuevamente"
                  )
                }
              >
                {active ? (
                  <Eye className="h-4 w-4" />
                ) : (
                  <EyeOff className="h-4 w-4 text-muted-foreground" />
                )}
              </Button>
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  disabled={isBusy}
                >
                  <span className="sr-only">Más acciones</span>
                  {isBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <MoreHorizontal className="h-4 w-4" />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onClick={() => handleEdit(flyer)}>
                  <Edit className="mr-2 h-4 w-4" />
                  Editar detalles
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    handleQuickPatch(
                      flyer,
                      { isPinned: !flyer.isPinned },
                      flyer.isPinned
                        ? "Flyer desfijado"
                        : "Flyer fijado al inicio"
                    )
                  }
                >
                  {flyer.isPinned ? (
                    <>
                      <PinOff className="mr-2 h-4 w-4" />
                      Desfijar del inicio
                    </>
                  ) : (
                    <>
                      <Pin className="mr-2 h-4 w-4" />
                      Fijar primero
                    </>
                  )}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleCopyWhatsAppCopy(flyer)}>
                  <Sparkles className="mr-2 h-4 w-4" />
                  Copiar texto de venta
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => setFlyerPendingDelete(flyer)}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Eliminar flyer
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-6">
      {/* Lightbox Viewer */}
      <Dialog
        open={viewerIndex !== null && Boolean(viewingFlyer)}
        onOpenChange={(open) => {
          if (!open) setViewerIndex(null);
        }}
      >
        <DialogContent className="max-w-5xl max-h-[92vh] p-0 overflow-hidden">
          {viewingFlyer && (() => {
            const tour = viewingFlyer.tourId
              ? tourMap[viewingFlyer.tourId]
              : undefined;
            const statusMeta = getFlyerStatusMeta(
              getFlyerStatus(viewingFlyer, tour)
            );
            return (
              <div className="grid grid-cols-1 md:grid-cols-12 max-h-[92vh]">
                <div className="md:col-span-7 bg-zinc-950 relative flex items-center justify-center min-h-[320px] max-h-[65vh] md:max-h-[85vh] p-4">
                  {filteredFlyers.length > 1 && (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        className="absolute left-3 top-1/2 -translate-y-1/2 z-10 rounded-full h-9 w-9 bg-black/60 hover:bg-black/80 text-white border-0"
                        onClick={() =>
                          setViewerIndex((prev) =>
                            prev === null
                              ? 0
                              : (prev - 1 + filteredFlyers.length) %
                                filteredFlyers.length
                          )
                        }
                      >
                        <ChevronLeft className="h-5 w-5" />
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        className="absolute right-3 top-1/2 -translate-y-1/2 z-10 rounded-full h-9 w-9 bg-black/60 hover:bg-black/80 text-white border-0"
                        onClick={() =>
                          setViewerIndex((prev) =>
                            prev === null
                              ? 0
                              : (prev + 1) % filteredFlyers.length
                          )
                        }
                      >
                        <ChevronRight className="h-5 w-5" />
                      </Button>
                    </>
                  )}
                  {viewingFlyer.type === "video" ? (
                    <video
                      key={viewingFlyer.id}
                      src={getDisplayUrl(viewingFlyer.url)}
                      controls
                      autoPlay
                      className="max-w-full max-h-[60vh] md:max-h-[78vh] rounded-lg"
                    />
                  ) : (
                    <Image
                      src={getDisplayUrl(viewingFlyer.url)}
                      alt={viewingFlyer.name || "Vista previa del flyer"}
                      width={900}
                      height={1200}
                      className="max-w-full max-h-[60vh] md:max-h-[78vh] w-auto object-contain rounded-lg"
                    />
                  )}
                </div>

                <div className="md:col-span-5 p-6 flex flex-col justify-between overflow-y-auto bg-card">
                  <div className="space-y-4">
                    <DialogHeader>
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        {statusMeta.label}
                        {viewingFlyer.promoLabel
                          ? ` · ${viewingFlyer.promoLabel}`
                          : ""}
                      </p>
                      <DialogTitle className="text-xl font-headline">
                        {viewingFlyer.name ||
                          tour?.destination ||
                          "Flyer sin título"}
                      </DialogTitle>
                    </DialogHeader>

                    {viewingFlyer.description && (
                      <p className="text-sm text-muted-foreground leading-relaxed">
                        {viewingFlyer.description}
                      </p>
                    )}

                    {tour && (
                      <div className="rounded-lg border bg-muted/30 p-3.5 space-y-1 text-sm">
                        <p className="font-semibold text-foreground">
                          {tour.destination}
                        </p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {[
                            formatShortDate(tour.date)
                              ? `Salida ${formatShortDate(tour.date)}`
                              : null,
                            tour.nights
                              ? `${tour.nights} ${tour.nights === 1 ? "noche" : "noches"}`
                              : null,
                            formatTourPrice(tour),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Estado del viaje:{" "}
                          <span className="font-medium text-foreground">
                            {tour.isPublic ? "Público" : "Privado / Oculto"}
                          </span>
                        </p>
                      </div>
                    )}

                    {viewingFlyer.validUntil && (
                      <p className="text-xs text-muted-foreground">
                        Vigencia hasta:{" "}
                        <span className="font-medium text-foreground">
                          {formatShortDate(viewingFlyer.validUntil)}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="space-y-2.5 pt-6 border-t mt-6">
                    <Button
                      type="button"
                      className="w-full"
                      onClick={() => handleShareWhatsApp(viewingFlyer)}
                    >
                      <Share2 className="mr-2 h-4 w-4" />
                      Enviar por WhatsApp a clientes
                    </Button>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleDownload(viewingFlyer)}
                      >
                        <Download className="mr-2 h-4 w-4" />
                        Descargar
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleCopyWhatsAppCopy(viewingFlyer)}
                      >
                        <Copy className="mr-2 h-4 w-4" />
                        Copiar copy
                      </Button>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      className="w-full"
                      onClick={() => {
                        const target = viewingFlyer;
                        setViewerIndex(null);
                        handleEdit(target);
                      }}
                    >
                      <Edit className="mr-2 h-4 w-4" />
                      Editar flyer
                    </Button>
                  </div>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog
        open={Boolean(flyerPendingDelete)}
        onOpenChange={(open) => {
          if (!open) setFlyerPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este flyer?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará permanentemente{" "}
              <span className="font-semibold text-foreground">
                {flyerPendingDelete?.name || "este flyer"}
              </span>{" "}
              y su archivo de imagen o video. Si solo querés dejar de mostrarlo
              temporalmente, podés ocultarlo sin borrarlo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Eliminar definitivamente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Upload / Edit Modal */}
      <FlyerForm
        isOpen={isFormOpen}
        onOpenChange={setIsFormOpen}
        onSave={handleFlyerSave}
        onBatchSave={handleBatchSave}
        flyer={selectedFlyer}
        tours={tours}
        defaultTourId={defaultTourForForm}
        createdByLabel={user?.email || role}
      />

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight font-headline">
            Gestión de Flyers y Promociones
          </h2>
          <p className="text-sm text-muted-foreground">
            {role === "admin"
              ? "Subí placas o videos por lote, controlá vigencias y administrá qué ven los clientes."
              : "Subí flyers, descargá material para redes y compartí promociones listas por WhatsApp."}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" asChild>
            <Link href="/flyers" target="_blank" rel="noopener noreferrer">
              <ExternalLink className="mr-2 h-4 w-4" />
              Ver como cliente
            </Link>
          </Button>
          <Button onClick={() => handleCreate()}>
            <PlusCircle className="mr-2 h-4 w-4" />
            Subir Flyers
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setActiveFilter("live")}
          className={cn(
            "text-left rounded-xl border bg-card p-4 transition-colors hover:border-primary/40",
            activeFilter === "live" && "border-primary ring-1 ring-primary/30"
          )}
        >
          <p className="text-xs font-medium text-muted-foreground">
            Visibles para clientes
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
            {stats.live}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
            de {stats.total} {stats.total === 1 ? "flyer cargado" : "flyers cargados"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter("hidden")}
          className={cn(
            "text-left rounded-xl border bg-card p-4 transition-colors hover:border-primary/40",
            activeFilter === "hidden" && "border-primary ring-1 ring-primary/30"
          )}
        >
          <p className="text-xs font-medium text-muted-foreground">
            Ocultos / Borradores
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1 text-foreground">
            {stats.hidden}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Pausados manualmente
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter("attention")}
          className={cn(
            "text-left rounded-xl border bg-card p-4 transition-colors hover:border-primary/40",
            activeFilter === "attention" && "border-primary ring-1 ring-primary/30"
          )}
        >
          <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
            {stats.attention > 0 && (
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            )}
            Requieren atención
          </p>
          <p
            className={cn(
              "text-2xl font-bold tabular-nums mt-1",
              stats.attention > 0
                ? "text-amber-600 dark:text-amber-400"
                : "text-foreground"
            )}
          >
            {stats.attention}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Vencidos o viaje oculto/pasado
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter("promo")}
          className={cn(
            "text-left rounded-xl border bg-card p-4 transition-colors hover:border-primary/40",
            activeFilter === "promo" && "border-primary ring-1 ring-primary/30"
          )}
        >
          <p className="text-xs font-medium text-muted-foreground">
            Biblioteca multimedia
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1 text-foreground">
            {stats.promos}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
            Promos · {stats.videos} videos · {stats.pinned} fijados
          </p>
        </button>
      </div>

      {/* Filters & Controls */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-col lg:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por título, destino, etiqueta o descripción..."
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <Select value={tourFilter} onValueChange={setTourFilter}>
                <SelectTrigger className="w-full sm:w-[220px]">
                  <SelectValue placeholder="Filtrar por viaje" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los viajes</SelectItem>
                  <SelectItem value="none">Sin viaje asignado</SelectItem>
                  {toursWithFlyers.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.destination}
                      {formatShortDate(t.date)
                        ? ` (${formatShortDate(t.date)})`
                        : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="inline-flex rounded-lg border bg-muted/40 p-0.5 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant={viewMode === "grid" ? "secondary" : "ghost"}
                  className="h-8 px-2.5 text-xs"
                  onClick={() => setViewMode("grid")}
                >
                  <LayoutGrid className="w-3.5 h-3.5 mr-1.5" />
                  Cuadrícula
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={viewMode === "grouped" ? "secondary" : "ghost"}
                  className="h-8 px-2.5 text-xs"
                  onClick={() => setViewMode("grouped")}
                >
                  <Layers className="w-3.5 h-3.5 mr-1.5" />
                  Por viaje
                </Button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {FILTER_TABS.map((tab) => {
              const isSelected = activeFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveFilter(tab.key)}
                  className={cn(
                    "px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors",
                    isSelected
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/50 text-muted-foreground hover:text-foreground hover:bg-muted"
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
            {(activeFilter !== "all" || tourFilter !== "all" || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setActiveFilter("all");
                  setTourFilter("all");
                  setSearchQuery("");
                }}
                className="ml-auto text-xs text-primary hover:underline whitespace-nowrap px-2"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Main Content */}
      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : filteredFlyers.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-14 text-center flex flex-col items-center gap-3">
            <ImageIcon className="w-10 h-10 text-muted-foreground/50" />
            <div className="space-y-1">
              <p className="font-semibold text-foreground">
                {flyers.length === 0
                  ? "Todavía no hay flyers cargados"
                  : "Ningún flyer coincide con los filtros"}
              </p>
              <p className="text-sm text-muted-foreground max-w-md">
                {flyers.length === 0
                  ? "Subí tu primer flyer o arrastrá varios diseños juntos para armar la galería comercial."
                  : "Probá cambiando el filtro o limpiando la búsqueda."}
              </p>
            </div>
            {flyers.length === 0 ? (
              <Button onClick={() => handleCreate()} className="mt-2">
                <PlusCircle className="mr-2 h-4 w-4" />
                Subir primer flyer
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setActiveFilter("all");
                  setTourFilter("all");
                  setSearchQuery("");
                }}
              >
                Ver todos los flyers
              </Button>
            )}
          </CardContent>
        </Card>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filteredFlyers.map((flyer) => renderFlyerCard(flyer))}
        </div>
      ) : (
        <div className="space-y-8">
          {groupedFlyers.map((group) => (
            <section key={group.key} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b">
                <div>
                  <h3 className="text-lg font-bold font-headline text-foreground">
                    {group.title}
                  </h3>
                  {group.subtitle && (
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {group.subtitle}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {group.items.length}{" "}
                    {group.items.length === 1 ? "flyer" : "flyers"}
                  </span>
                  {group.tour && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      onClick={() => handleCreate(group.tour!.id)}
                    >
                      <PlusCircle className="w-3.5 h-3.5 mr-1.5" />
                      Agregar a este viaje
                    </Button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {group.items.map((flyer) => renderFlyerCard(flyer))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

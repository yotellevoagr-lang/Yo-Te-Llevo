"use client";

import { useEffect, useState } from "react";
import { CloudUpload, Check, Loader2, AlertTriangle, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  CATALOG_SYNC_EVENT,
  getLastCatalogPublishAt,
  publishPublicCatalogNow,
  type CatalogSyncPhase,
  type CatalogSyncStatusDetail,
} from "@/lib/public-catalog-sync";
import { cn } from "@/lib/utils";

function formatPublishTime(iso: string | null): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString("es-AR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function PublishCatalogButton() {
  const { toast } = useToast();
  const [phase, setPhase] = useState<CatalogSyncPhase>("idle");
  const [lastPublishedAt, setLastPublishedAt] = useState<string | null>(null);

  useEffect(() => {
    setLastPublishedAt(getLastCatalogPublishAt());

    const handleStatus = (evt: Event) => {
      const detail = (evt as CustomEvent<CatalogSyncStatusDetail>).detail;
      if (!detail) return;
      setPhase(detail.phase);
      if (detail.publishedAt) {
        setLastPublishedAt(detail.publishedAt);
      }
      if (detail.phase === "published") {
        // Return to resting idle state shortly after confirming publish
        window.setTimeout(() => {
          setPhase((prev) => (prev === "published" ? "idle" : prev));
        }, 4500);
      }
    };

    window.addEventListener(CATALOG_SYNC_EVENT, handleStatus);
    return () => window.removeEventListener(CATALOG_SYNC_EVENT, handleStatus);
  }, []);

  const handleManualPublish = async () => {
    const result = await publishPublicCatalogNow("manual");

    if (result.ok) {
      const counts = result.counts;
      const sizeKb = result.sizeBytes ? `${Math.max(1, Math.round(result.sizeBytes / 1024))} KB` : "";
      const summary = counts
        ? `${counts.tours} viajes, ${counts.flyers} flyers, ${counts.communityPosts} publicaciones y ${counts.raffles} sorteos${sizeKb ? ` (${sizeKb})` : ""}.`
        : "Catálogo público actualizado en Cloudflare R2.";

      toast({
        title: "Cambios publicados en la web",
        description: summary,
      });
      return;
    }

    if (result.r2Configured === false) {
      toast({
        variant: "destructive",
        title: "Cloudflare R2 no configurado",
        description:
          result.error ||
          "Cargá las variables R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY y R2_BUCKET_NAME en el servidor.",
      });
      return;
    }

    toast({
      variant: "destructive",
      title: "No se pudo publicar en la web",
      description: result.error || "Revisá la conexión o intentá nuevamente en unos segundos.",
    });
  };

  const isBusy = phase === "syncing";
  const isQueued = phase === "queued";
  const isPublished = phase === "published";
  const isError = phase === "error" || phase === "unconfigured";
  const formattedTime = formatPublishTime(lastPublishedAt);

  const tooltip = isBusy
    ? "Publicando catálogo público en Cloudflare R2..."
    : isQueued
      ? "Cambios pendientes de publicación automática en la web..."
      : isPublished
        ? `Catálogo público actualizado (${formattedTime || "recién"})`
        : isError
          ? "Error o configuración pendiente de Cloudflare R2. Hacé clic para reintentar."
          : formattedTime
            ? `Publicar cambios en la web (última publicación: ${formattedTime})`
            : "Publicar cambios en la web pública (Cloudflare R2)";

  return (
    <Button
      type="button"
      variant={isError ? "destructive" : isPublished ? "secondary" : "outline"}
      size="sm"
      onClick={handleManualPublish}
      disabled={isBusy}
      title={tooltip}
      aria-label="Publicar cambios en la web"
      className={cn(
        "h-8 sm:h-9 gap-1.5 px-2.5 sm:px-3 text-xs font-medium transition-colors",
        isPublished &&
          "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300",
        isQueued &&
          "border-amber-500/40 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
      )}
    >
      {isBusy ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
      ) : isPublished ? (
        <Check className="h-3.5 w-3.5 shrink-0" />
      ) : isQueued ? (
        <Clock className="h-3.5 w-3.5 shrink-0" />
      ) : isError ? (
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <CloudUpload className="h-3.5 w-3.5 shrink-0" />
      )}
      <span className="hidden md:inline whitespace-nowrap">
        {isBusy
          ? "Publicando..."
          : isPublished
            ? "Publicado en la web"
            : isQueued
              ? "Sincronizando..."
              : "Publicar cambios en la web"}
      </span>
      <span className="hidden sm:inline md:hidden whitespace-nowrap">
        {isBusy ? "Publicando..." : isPublished ? "Publicado" : "Publicar web"}
      </span>
    </Button>
  );
}

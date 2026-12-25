"use client";

import React, { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

const CHUNK_RELOAD_KEY = "ytl_coord_checkin_chunk_reload_ts";

function isChunkError(error: Error | null | undefined): boolean {
  const text = `${error?.name || ""} ${error?.message || ""}`.toLowerCase();
  return (
    text.includes("chunkloaderror") ||
    text.includes("failed to load chunk") ||
    text.includes("loading chunk") ||
    text.includes("importing a module script failed")
  );
}

export default function CoordinatorCheckinError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const chunkErr = isChunkError(error);

  useEffect(() => {
    if (!chunkErr) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    try {
      const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || "0");
      if (Date.now() - last < 15_000) return;
      sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  }, [chunkErr]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6 text-center">
      <div className="max-w-sm w-full rounded-2xl border border-border bg-card p-6 space-y-3 shadow-sm">
        <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
        <h1 className="text-base font-bold text-foreground">
          {chunkErr ? "Actualizando check-in..." : "Error al abrir el check-in"}
        </h1>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {chunkErr
            ? "Recargando la última versión de la planilla de embarque."
            : "Ocurrió un problema inesperado al cargar la lista. Podés reintentar o recargar."}
        </p>
        <div className="flex items-center justify-center gap-2 pt-2">
          {!chunkErr && (
            <Button variant="outline" size="sm" onClick={() => reset()}>
              Reintentar
            </Button>
          )}
          <Button size="sm" onClick={() => window.location.reload()}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Recargar
          </Button>
        </div>
      </div>
    </div>
  );
}

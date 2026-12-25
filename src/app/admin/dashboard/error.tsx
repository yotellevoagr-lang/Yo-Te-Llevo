"use client";

import React, { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const CHUNK_RELOAD_KEY = "ytl_admin_boundary_chunk_reload_ts";

function isChunkError(error: Error | null | undefined): boolean {
  const text = `${error?.name || ""} ${error?.message || ""}`.toLowerCase();
  return (
    text.includes("chunkloaderror") ||
    text.includes("failed to load chunk") ||
    text.includes("loading chunk") ||
    text.includes("importing a module script failed")
  );
}

export default function AdminDashboardError({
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
    <div className="flex min-h-[50vh] items-center justify-center p-4">
      <Card className="w-full max-w-md border-border/80">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base">
                {chunkErr ? "Actualizando vista del panel..." : "Ocurrió un error en esta sección"}
              </CardTitle>
              <CardDescription className="text-xs">
                {chunkErr
                  ? "Se detectó una actualización reciente de la app y estamos recargando los módulos."
                  : "Podés reintentar o recargar la página para continuar trabajando."}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex items-center justify-end gap-2 pt-2">
          {!chunkErr && (
            <Button variant="outline" size="sm" onClick={() => reset()}>
              Reintentar
            </Button>
          )}
          <Button size="sm" onClick={() => window.location.reload()}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            Recargar página
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

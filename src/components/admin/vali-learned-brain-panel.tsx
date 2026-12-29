"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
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
import { auth } from "@/lib/firebase";
import { useToast } from "@/hooks/use-toast";
import type { ValiLearnedBrainSnapshot, ValiLearnedStats } from "@/lib/vali-learned-memory";
import {
  Brain,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Trash2,
  Lock,
  Sparkles,
  MessageSquare,
  Link2,
} from "lucide-react";

function formatBytesMb(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ValiLearnedBrainPanel() {
  const { toast } = useToast();
  const [brain, setBrain] = useState<ValiLearnedBrainSnapshot | null>(null);
  const [stats, setStats] = useState<ValiLearnedStats | null>(null);
  const [r2Configured, setR2Configured] = useState<boolean>(true);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [togglingPause, setTogglingPause] = useState(false);
  const [search, setSearch] = useState("");
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = await auth.currentUser?.getIdToken().catch(() => null);
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  };

  const fetchBrain = useCallback(async (fresh = false) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/vali/learned${fresh ? "?fresh=1" : ""}`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setBrain(data.brain);
        setStats(data.stats);
        setR2Configured(Boolean(data.r2Configured));
      }
    } catch {
      toast({
        title: "No se pudo leer la memoria aprendida",
        description: "Revisá tu conexión e intentá nuevamente.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchBrain(true);
  }, [fetchBrain]);

  const handleTogglePause = async () => {
    if (!stats || togglingPause) return;
    setTogglingPause(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/vali/learned", {
        method: "PATCH",
        headers,
        body: JSON.stringify({ paused: !stats.paused }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setBrain(data.brain);
        setStats(data.stats);
        toast({
          title: data.stats.paused ? "Aprendizaje pausado" : "Aprendizaje reanudado",
          description: data.stats.paused
            ? "Vali seguirá respondiendo con lo que ya sabe, sin guardar nada nuevo."
            : "Vali volverá a guardar automáticamente nuevas respuestas filtradas en R2.",
        });
      } else {
        toast({
          title: "No se pudo actualizar",
          description: data?.error || "Verificá que Cloudflare R2 esté configurado.",
          variant: "destructive",
        });
      }
    } finally {
      setTogglingPause(false);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    setBusyId(id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/vali/learned", {
        method: "DELETE",
        headers,
        body: JSON.stringify({ id }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setBrain(data.brain);
        setStats(data.stats);
        toast({ title: "Aprendizaje eliminado" });
      } else {
        toast({
          title: "Error al eliminar",
          description: data?.error || "Intentá de nuevo.",
          variant: "destructive",
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleClearAll = async () => {
    setConfirmClearOpen(false);
    setBusyId("__all__");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/vali/learned", {
        method: "DELETE",
        headers,
        body: JSON.stringify({ clearAll: true }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setBrain(data.brain);
        setStats(data.stats);
        toast({ title: "Memoria aprendida vaciada" });
      } else {
        toast({
          title: "Error al vaciar",
          description: data?.error || "Intentá de nuevo.",
          variant: "destructive",
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const q = search.trim().toLowerCase();
  const filteredSynonyms = useMemo(() => {
    const list = brain?.synonyms || [];
    if (!q) return [...list].reverse();
    return [...list]
      .reverse()
      .filter(
        (s) =>
          s.phrase.toLowerCase().includes(q) || s.intentId.toLowerCase().includes(q)
      );
  }, [brain?.synonyms, q]);

  const filteredQa = useMemo(() => {
    const list = brain?.qaEntries || [];
    if (!q) return [...list].reverse();
    return [...list]
      .reverse()
      .filter(
        (entry) =>
          entry.question.toLowerCase().includes(q) ||
          entry.answer.toLowerCase().includes(q)
      );
  }, [brain?.qaEntries, q]);

  return (
    <Card className="border-border/80 rounded-2xl overflow-hidden">
      <CardHeader className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <CardTitle className="text-lg flex flex-wrap items-center gap-2">
                Cerebro Aprendido de Vali
                {stats?.locked ? (
                  <Badge variant="destructive" className="gap-1">
                    <Lock className="w-3 h-3" />
                    Tope 3 MB alcanzado (Modo Bot + IA)
                  </Badge>
                ) : stats?.paused ? (
                  <Badge variant="secondary" className="gap-1">
                    <Pause className="w-3 h-3" />
                    Aprendizaje pausado
                  </Badge>
                ) : (
                  <Badge className="gap-1 bg-emerald-600 hover:bg-emerald-600 text-white">
                    <Sparkles className="w-3 h-3" />
                    Aprendiendo automáticamente
                  </Badge>
                )}
              </CardTitle>
              <CardDescription className="mt-1">
                Se guarda en Cloudflare R2 (<strong>0 lecturas en Firestore</strong>) con filtro anti-datos privados y anti-manipulación. Al llegar a 3.00 MB se bloquea solo.
              </CardDescription>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleTogglePause}
              disabled={togglingPause || !r2Configured}
              className="gap-1.5 rounded-xl"
            >
              {togglingPause ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : stats?.paused ? (
                <Play className="w-3.5 h-3.5" />
              ) : (
                <Pause className="w-3.5 h-3.5" />
              )}
              {stats?.paused ? "Reanudar" : "Pausar"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => fetchBrain(true)}
              disabled={loading}
              aria-label="Actualizar memoria aprendida"
              className="rounded-xl h-9 w-9"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => setConfirmClearOpen(true)}
              disabled={
                busyId === "__all__" ||
                !stats ||
                (stats.synonymsCount === 0 && stats.qaCount === 0)
              }
              className="gap-1.5 rounded-xl"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Vaciar
            </Button>
          </div>
        </div>

        {/* 3 MB Storage Meter */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-xs font-medium">
            <span className="text-muted-foreground">
              Uso de memoria en R2 ({stats?.synonymsCount ?? 0} sinónimos · {stats?.qaCount ?? 0} respuestas nuevas)
            </span>
            <span className="tabular-nums font-bold text-foreground">
              {stats ? formatBytesMb(stats.sizeBytes) : "0 B"} / 3.00 MB ({stats?.percentUsed ?? 0}%)
            </span>
          </div>
          <Progress value={stats?.percentUsed ?? 0} className="h-2.5" />
          {!r2Configured && (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              Cloudflare R2 no está configurado en el servidor todavía.
            </p>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="relative">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar frase, intención o respuesta aprendida..."
            className="pl-9 rounded-xl"
          />
        </div>

        {loading && !brain ? (
          <div className="flex items-center justify-center py-10 text-muted-foreground text-sm gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Cargando memoria aprendida...
          </div>
        ) : filteredSynonyms.length === 0 && filteredQa.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            Todavía no hay aprendizajes guardados que coincidan con tu búsqueda. Cuando Gemini responda consultas nuevas de clientes, aparecerán acá para que las revises o borres cuando quieras.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Synonyms */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-primary" />
                Sinónimos asociados al bot ({filteredSynonyms.length})
              </h3>
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {filteredSynonyms.map((syn) => (
                  <div
                    key={syn.id}
                    className="rounded-xl border border-border/70 bg-background p-3 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground break-words">
                        “{syn.phrase}”
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Intención: <code className="text-primary font-semibold">{syn.intentId}</code>
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteEntry(syn.id)}
                      disabled={busyId === syn.id}
                      aria-label="Eliminar sinónimo"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive shrink-0"
                    >
                      {busyId === syn.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            {/* Learned Q&A */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-primary" />
                Respuestas nuevas aprendidas ({filteredQa.length})
              </h3>
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {filteredQa.map((qa) => (
                  <div
                    key={qa.id}
                    className="rounded-xl border border-border/70 bg-background p-3 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-foreground break-words">
                        {qa.question}
                      </p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDeleteEntry(qa.id)}
                        disabled={busyId === qa.id}
                        aria-label="Eliminar respuesta aprendida"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive shrink-0"
                      >
                        {busyId === qa.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground whitespace-pre-line leading-relaxed break-words">
                      {qa.answer}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </CardContent>

      <AlertDialog open={confirmClearOpen} onOpenChange={setConfirmClearOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Vaciar toda la memoria aprendida?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminarán todos los sinónimos y respuestas nuevas aprendidas de Cloudflare R2. El cerebro base de Vali y tus flujos del chatbot no se modifican.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleClearAll} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Sí, vaciar todo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

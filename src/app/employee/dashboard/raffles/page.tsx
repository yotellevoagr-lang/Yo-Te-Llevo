"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { Trophy, Share2, Check, Loader2, EyeOff, Ticket, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/auth/auth-provider";
import { useFeatureVisibility } from "@/hooks/use-feature-visibility";
import { useToast } from "@/hooks/use-toast";
import { getAllRaffles } from "@/lib/raffle-services";
import {
  buildRaffleWhatsAppShareText,
  formatTicketNumber,
  RAFFLE_METHOD_LABELS,
  RAFFLE_STATUS_LABELS,
} from "@/lib/raffle-utils";
import type { Raffle } from "@/lib/types";
import { RafflePrizeVisual } from "@/components/raffles/raffle-prize-visual";

export default function EmployeeRafflesPage() {
  const { userRole } = useAuth();
  const { visibility, loaded } = useFeatureVisibility();
  const { toast } = useToast();
  const [raffles, setRaffles] = useState<Raffle[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const isRafflesAllowed = visibility.rafflesEmployees || userRole === "admin";

  useEffect(() => {
    if (!loaded) return;
    if (!isRafflesAllowed) {
      setLoading(false);
      return;
    }
    getAllRaffles()
      .then((list) => setRaffles(list.filter((r) => r.status !== "draft")))
      .catch(() => setRaffles([]))
      .finally(() => setLoading(false));
  }, [loaded, isRafflesAllowed]);

  const handleShare = (raffle: Raffle) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const text = buildRaffleWhatsAppShareText(raffle, origin);
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(raffle.id);
    setTimeout(() => setCopiedId(null), 1800);
    toast({
      title: "Invitación copiada",
      description: "Lista para enviar por WhatsApp a tus pasajeros.",
    });
  };

  if (!loaded) {
    return (
      <div className="flex items-center justify-center py-16 text-sm text-muted-foreground gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Verificando permisos...
      </div>
    );
  }

  if (!isRafflesAllowed) {
    return (
      <div className="rounded-xl border border-border bg-card p-10 text-center space-y-2">
        <EyeOff className="h-9 w-9 text-muted-foreground mx-auto" />
        <h2 className="text-lg font-semibold text-foreground">Sección oculta por administración</h2>
        <p className="text-sm text-muted-foreground">
          El administrador desactivó la vista de Sorteos para empleados.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Sorteos vigentes</h1>
        <p className="text-sm text-muted-foreground">
          Consultá los sorteos activos, códigos promocionales y resultados para informar a los pasajeros.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm text-muted-foreground gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          Cargando sorteos...
        </div>
      ) : raffles.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-12 text-center space-y-2">
          <Trophy className="h-9 w-9 text-muted-foreground/50 mx-auto" />
          <p className="text-sm font-medium text-foreground">No hay sorteos publicados</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {raffles.map((raffle) => (
            <article
              key={raffle.id}
              className="rounded-xl border border-border bg-card overflow-hidden flex flex-col"
            >
              <div className="p-4 pb-0">
                <RafflePrizeVisual
                  imageUrl={raffle.prizeImageUrl}
                  prizeName={raffle.prizeName}
                  category={raffle.prizeCategory}
                  accentColor={raffle.accentColor}
                  valueLabel={raffle.prizeValueLabel}
                  compact
                />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {RAFFLE_STATUS_LABELS[raffle.status]}
                    </span>
                    <span className="tabular-nums">
                      Cierra {format(raffle.endsAt, "dd/MM/yyyy", { locale: es })}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-foreground">{raffle.title}</h2>
                  <p className="text-xs text-muted-foreground">
                    Modalidades:{" "}
                    {raffle.allowedMethods
                      .map((m) =>
                        m === "points"
                          ? `Puntos (${raffle.pointsPerTicket} pts)`
                          : RAFFLE_METHOD_LABELS[m]
                      )
                      .join(" · ")}
                  </p>
                  {raffle.secretCodes.length > 0 && (
                    <p className="text-xs text-foreground">
                      Códigos:{" "}
                      <span className="font-mono font-semibold">
                        {raffle.secretCodes.map((c) => `${c.code} (+${c.ticketsGranted})`).join(", ")}
                      </span>
                    </p>
                  )}
                  <div className="flex items-center gap-4 text-xs text-muted-foreground tabular-nums pt-1">
                    <span className="inline-flex items-center gap-1">
                      <Ticket className="h-3.5 w-3.5" />
                      {raffle.totalTicketsIssued} números
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {raffle.uniqueParticipantsCount} participantes
                    </span>
                  </div>
                  {raffle.winners && raffle.winners.length > 0 && (
                    <div className="pt-2 border-t border-border text-xs">
                      <strong className="text-emerald-600 dark:text-emerald-400">Ganador: </strong>
                      {raffle.winners[0].passengerName} ({formatTicketNumber(raffle.winners[0].ticketNumber)})
                    </div>
                  )}
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => handleShare(raffle)}
                >
                  {copiedId === raffle.id ? (
                    <>
                      <Check className="h-4 w-4 mr-2" />
                      Copiado para WhatsApp
                    </>
                  ) : (
                    <>
                      <Share2 className="h-4 w-4 mr-2" />
                      Copiar invitación para WhatsApp
                    </>
                  )}
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

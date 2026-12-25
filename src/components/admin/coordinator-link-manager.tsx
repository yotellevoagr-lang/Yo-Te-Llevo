"use client";

import React, { useCallback, useEffect, useState } from "react";
import { collection, doc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/components/auth/auth-provider";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  MessageCircle,
  RefreshCw,
  ShieldOff,
  UserCheck,
} from "lucide-react";
import {
  buildCoordinatorPassengersSnapshot,
  buildDefaultCoordinatorExpiry,
  computeRoundStats,
  createInitialCoordinatorRounds,
  generateCoordinatorToken,
  isCoordinatorLinkValid,
} from "@/lib/coordinator-checkin-utils";
import { formatDateAr, toSafeDate } from "@/lib/ticket-checkin-utils";
import type {
  BoardingPoint,
  CoordinatorCheckinLink,
  Passenger,
  Pension,
  Reservation,
  RoomType,
  Tour,
} from "@/lib/types";

interface CoordinatorLinkManagerProps {
  tour: Tour;
  reservations: Reservation[];
  passengers: Passenger[];
  boardingPoints: BoardingPoint[];
  pensions: Pension[];
  roomTypes: RoomType[];
}

export function CoordinatorLinkManager({
  tour,
  reservations,
  passengers,
  boardingPoints,
  pensions,
  roomTypes,
}: CoordinatorLinkManagerProps) {
  const { firebaseUser } = useAuth();
  const { toast } = useToast();

  const [links, setLinks] = useState<CoordinatorCheckinLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [coordinatorName, setCoordinatorName] = useState(tour.coordinator || "");
  const [coordinatorPhone, setCoordinatorPhone] = useState(tour.coordinatorPhone || "");
  const [expiryDate, setExpiryDate] = useState<Date | undefined>(() =>
    buildDefaultCoordinatorExpiry(tour)
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setCoordinatorName(tour.coordinator || "");
    setCoordinatorPhone(tour.coordinatorPhone || "");
    setExpiryDate(buildDefaultCoordinatorExpiry(tour));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour.id]);

  const loadLinks = useCallback(async () => {
    if (!db || !tour.id) return;
    setLoading(true);
    try {
      const q = query(collection(db, "coordinator_links"), where("tripId", "==", tour.id));
      const snap = await getDocs(q);
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as CoordinatorCheckinLink))
        .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
      setLinks(list);
    } catch (err) {
      console.warn("No se pudieron cargar los links de coordinador:", err);
    } finally {
      setLoading(false);
    }
  }, [tour.id]);

  useEffect(() => {
    loadLinks();
  }, [loadLinks]);

  const buildShareUrl = (token: string) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}/coordinator/checkin/${token}`;
  };

  const handleCreateLink = async () => {
    if (!db) return;
    const cleanName = coordinatorName.trim() || "Coordinador de Viaje";
    const exp = expiryDate ? new Date(expiryDate) : buildDefaultCoordinatorExpiry(tour);
    exp.setHours(23, 59, 59, 999);

    setCreating(true);
    try {
      const token = generateCoordinatorToken(32);
      const nowIso = new Date().toISOString();
      const snapshot = buildCoordinatorPassengersSnapshot({
        tour,
        reservations,
        passengers,
        boardingPoints,
        pensions,
        roomTypes,
      });

      const payload: CoordinatorCheckinLink = {
        id: token,
        tripId: tour.id,
        tripDestination: tour.destination,
        tripDateIso: (toSafeDate(tour.date) || new Date()).toISOString(),
        coordinatorName: cleanName,
        coordinatorPhone: coordinatorPhone.trim(),
        active: true,
        expiresAt: exp.toISOString(),
        createdAt: nowIso,
        createdByUid: firebaseUser?.uid || "admin",
        updatedAt: nowIso,
        passengersSnapshot: snapshot,
        rounds: createInitialCoordinatorRounds(nowIso),
      };

      await setDoc(doc(db, "coordinator_links", token), payload);
      setLinks((prev) => [payload, ...prev]);

      const url = buildShareUrl(token);
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(url).catch(() => {});
        setCopiedId(token);
        setTimeout(() => setCopiedId(null), 2500);
      }

      toast({
        title: "Link temporal creado y copiado",
        description: `Solo da acceso al check-in de ${tour.destination} hasta el ${formatDateAr(exp)}.`,
      });
    } catch (err: any) {
      toast({
        title: "Error al crear el link",
        description: err?.message || "Verificá tu conexión e intentá nuevamente.",
        variant: "destructive",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async (token: string) => {
    const url = buildShareUrl(token);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(token);
      setTimeout(() => setCopiedId(null), 2000);
      toast({ title: "Enlace copiado al portapapeles" });
    } catch {
      toast({ title: "No se pudo copiar", variant: "destructive" });
    }
  };

  const handleSendWhatsapp = (link: CoordinatorCheckinLink) => {
    const url = buildShareUrl(link.id);
    const phoneDigits = (link.coordinatorPhone || "").replace(/\D/g, "");
    const message = [
      `Hola ${link.coordinatorName}! Te paso el enlace temporal de *Check-in y Control de Embarque* para el viaje:`,
      ``,
      `*Destino:* ${link.tripDestination}`,
      `*Fecha:* ${formatDateAr(link.tripDateIso)}`,
      `*Válido hasta:* ${formatDateAr(link.expiresAt)}`,
      ``,
      `Ingresá directo sin cuenta ni contraseña desde tu celular:`,
      url,
      ``,
      `Podés controlar la *Ida*, la *Vuelta* y crear verificaciones en cada parada con escáner QR o toque rápido.`,
    ].join("\n");
    const target = phoneDigits
      ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.location.assign(target);
  };

  const handleSyncPassengers = async (link: CoordinatorCheckinLink) => {
    if (!db) return;
    setBusyId(link.id);
    try {
      const snapshot = buildCoordinatorPassengersSnapshot({
        tour,
        reservations,
        passengers,
        boardingPoints,
        pensions,
        roomTypes,
      });
      const nowIso = new Date().toISOString();
      await updateDoc(doc(db, "coordinator_links", link.id), {
        passengersSnapshot: snapshot,
        updatedAt: nowIso,
      });
      setLinks((prev) =>
        prev.map((l) =>
          l.id === link.id ? { ...l, passengersSnapshot: snapshot, updatedAt: nowIso } : l
        )
      );
      toast({
        title: "Lista actualizada",
        description: `El link ahora tiene los ${snapshot.length} pasajeros actuales del viaje.`,
      });
    } catch {
      toast({ title: "Error al actualizar pasajeros", variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (link: CoordinatorCheckinLink) => {
    if (!db) return;
    setBusyId(link.id);
    try {
      const nowIso = new Date().toISOString();
      await updateDoc(doc(db, "coordinator_links", link.id), {
        active: false,
        updatedAt: nowIso,
      });
      setLinks((prev) =>
        prev.map((l) => (l.id === link.id ? { ...l, active: false, updatedAt: nowIso } : l))
      );
      toast({
        title: "Enlace revocado",
        description: "El coordinador ya no puede acceder a este link.",
      });
    } catch {
      toast({ title: "No se pudo revocar el enlace", variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="rounded-xl border border-primary/30 bg-primary/[0.03] p-4 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold flex items-center gap-2 text-foreground">
            <Link2 className="w-4 h-4 text-primary" />
            Link temporal para Coordinador (sin cuenta · solo este viaje)
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Generá un enlace con vencimiento para que el coordinador controle Ida, Vuelta y paradas con escáner QR sin ver precios ni otros viajes.
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={loadLinks}
          disabled={loading}
          className="h-8 text-xs self-start sm:self-center"
        >
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
          Actualizar
        </Button>
      </div>

      {/* Create Form */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
        <div className="space-y-1">
          <Label className="text-xs">Nombre del coordinador</Label>
          <Input
            value={coordinatorName}
            onChange={(e) => setCoordinatorName(e.target.value)}
            placeholder="Ej: Laura Méndez"
            className="h-9 text-sm bg-background"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">WhatsApp (opcional)</Label>
          <Input
            value={coordinatorPhone}
            onChange={(e) => setCoordinatorPhone(e.target.value)}
            placeholder="Ej: 549341..."
            className="h-9 text-sm bg-background tabular-nums"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Válido hasta</Label>
          <DatePicker date={expiryDate} setDate={setExpiryDate} placeholder="Fecha límite" />
        </div>
        <Button
          type="button"
          onClick={handleCreateLink}
          disabled={creating}
          className="h-9 text-xs font-semibold"
        >
          {creating ? (
            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
          ) : (
            <UserCheck className="w-3.5 h-3.5 mr-1.5" />
          )}
          Generar Link Temporal
        </Button>
      </div>

      {/* Existing Links for this Trip */}
      {loading ? (
        <div className="py-3 flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          Cargando enlaces de este viaje...
        </div>
      ) : links.length > 0 ? (
        <div className="space-y-2 pt-2 border-t border-border/60">
          {links.map((link) => {
            const validity = isCoordinatorLinkValid(link);
            const busy = busyId === link.id;
            return (
              <div
                key={link.id}
                className="rounded-lg border border-border/70 bg-background p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-foreground">
                      {link.coordinatorName}
                    </span>
                    <span
                      className={
                        validity.valid
                          ? "text-[11px] font-semibold text-emerald-600 dark:text-emerald-400"
                          : "text-[11px] font-semibold text-destructive"
                      }
                    >
                      ·{" "}
                      {validity.valid
                        ? `Activo hasta ${formatDateAr(link.expiresAt)}`
                        : validity.reason === "revoked"
                        ? "Revocado"
                        : "Vencido"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                    {(link.rounds || []).map((r) => {
                      const st = computeRoundStats(link.passengersSnapshot || [], r);
                      return (
                        <span key={r.id}>
                          <strong className="text-foreground">{r.label}:</strong> {st.boarded}/
                          {st.total} presentes
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {validity.valid && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs gap-1.5"
                        onClick={() => handleCopy(link.id)}
                      >
                        {copiedId === link.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedId === link.id ? "Copiado" : "Copiar link"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs gap-1.5 text-emerald-700 dark:text-emerald-400"
                        onClick={() => handleSendWhatsapp(link)}
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 text-xs gap-1"
                        disabled={busy}
                        onClick={() => handleSyncPassengers(link)}
                        title="Actualizar lista de pasajeros del link con nuevas reservas"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
                        Sincronizar lista
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 text-xs gap-1"
                        asChild
                      >
                        <a href={buildShareUrl(link.id)} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="w-3.5 h-3.5" />
                          Abrir
                        </a>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 text-xs gap-1 text-destructive hover:text-destructive"
                        disabled={busy}
                        onClick={() => handleRevoke(link)}
                      >
                        <ShieldOff className="w-3.5 h-3.5" />
                        Revocar
                      </Button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

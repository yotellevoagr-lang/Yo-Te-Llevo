"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  Bell,
  Plane,
  CreditCard,
  Megaphone,
  ShieldAlert,
  Ticket,
  Users,
  CheckCheck,
  RefreshCw,
  X,
  ArrowUpRight,
  Loader2,
  Send,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/components/auth/auth-provider";
import { dispatchNotificationHighlightEvent } from "@/hooks/use-notification-highlight";
import { getAllFromCollection_client, getCachedCollectionSync } from "@/lib/firestore-services";
import {
  getCachedPublicCatalogSync,
  getPublicCatalog,
  hydrateCatalogTours,
  isPublicCatalogConfigured,
} from "@/lib/public-catalog-client";
import { fetchRecentSecurityLogs } from "@/lib/security-audit";
import type { Tour, Reservation, Passenger, Employee } from "@/lib/types";
import {
  buildStaffNotifications,
  formatRelativeTimeEs,
  type AppNotification,
  type NotificationCategory,
  type NotificationPriority,
  type ManualNotificationDoc,
} from "@/lib/notifications-utils";
import {
  fetchManualNotifications,
  publishManualNotification,
  deleteManualNotification,
  loadNotificationState,
  saveNotificationState,
  type NotificationLocalState,
} from "@/lib/notifications-service";
import { cn } from "@/lib/utils";

type StaffFilter = "all" | "urgent" | "booking" | "payment" | "trip" | "security";

const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  trip: "Salidas",
  booking: "Reservas",
  payment: "Cobranzas",
  security: "Seguridad",
  account: "Pasajeros",
  announcement: "Comunicado",
};

function StaffCategoryIcon({
  category,
  priority,
}: {
  category: NotificationCategory;
  priority: NotificationPriority;
}) {
  const tone =
    priority === "urgent"
      ? "bg-red-500/12 text-red-600 dark:text-red-400"
      : priority === "important"
      ? "bg-amber-500/12 text-amber-600 dark:text-amber-400"
      : "bg-slate-500/10 text-slate-600 dark:text-slate-300";

  const Icon =
    category === "trip"
      ? Plane
      : category === "payment"
      ? CreditCard
      : category === "booking"
      ? Ticket
      : category === "security"
      ? ShieldAlert
      : category === "account"
      ? Users
      : Megaphone;

  return (
    <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5", tone)}>
      <Icon className="w-4 h-4" />
    </div>
  );
}

interface StaffNotificationBellProps {
  role: "admin" | "employee";
}

export function StaffNotificationBell({ role }: StaffNotificationBellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();
  const { user, securityPolicies } = useAuth();
  const isAdmin = role === "admin";

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<StaffFilter>("all");
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  // Admin quick announcement composer
  const [composerOpen, setComposerOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [draft, setDraft] = useState<{
    target: ManualNotificationDoc["target"];
    priority: NotificationPriority;
    title: string;
    description: string;
    href: string;
  }>({
    target: "clients",
    priority: "important",
    title: "",
    description: "",
    href: "",
  });

  const scope = useMemo(() => `staff_${role}_${user?.id || "anon"}`, [role, user?.id]);
  const [localState, setLocalState] = useState<NotificationLocalState>({
    readIds: [],
    dismissedIds: [],
  });

  useEffect(() => {
    setLocalState(loadNotificationState(scope));
  }, [scope]);

  const userRef = React.useRef(user);
  const policiesRef = React.useRef(securityPolicies);
  const lastLiveFetchRef = React.useRef<number>(0);
  userRef.current = user;
  policiesRef.current = securityPolicies;
  const userId = user?.id ?? "";

  const loadNotifications = useCallback(async (forceLive = false) => {
    const LIVE_COOLDOWN_MS = 10 * 60_000;
    const isCooldownActive = lastLiveFetchRef.current > 0 && Date.now() - lastLiveFetchRef.current < LIVE_COOLDOWN_MS;
    if (!forceLive && isCooldownActive) {
      return;
    }

    setLoading(true);
    try {
      const r2Catalog = isPublicCatalogConfigured()
        ? await getPublicCatalog().catch(() => getCachedPublicCatalogSync())
        : null;
      const r2Tours = r2Catalog ? hydrateCatalogTours(r2Catalog.tours) : null;
      const cachedTours = getCachedCollectionSync<Tour>("tours");
      const cachedRes = getCachedCollectionSync<Reservation>("reservations");
      const cachedPax = getCachedCollectionSync<Passenger>("passengers");

      const [tours, reservations, passengers, securityLogs, manual] = await Promise.all([
        r2Tours && !forceLive
          ? Promise.resolve(r2Tours)
          : !forceLive && cachedTours
            ? Promise.resolve(cachedTours)
            : getAllFromCollection_client<Tour>("tours").catch(() => r2Tours || cachedTours || ([] as Tour[])),
        !forceLive && cachedRes
          ? Promise.resolve(cachedRes)
          : getAllFromCollection_client<Reservation>("reservations").catch(() => cachedRes || ([] as Reservation[])),
        !forceLive && cachedPax
          ? Promise.resolve(cachedPax)
          : getAllFromCollection_client<Passenger>("passengers").catch(() => cachedPax || ([] as Passenger[])),
        isAdmin ? fetchRecentSecurityLogs(25) : Promise.resolve([]),
        fetchManualNotifications(25),
      ]);

      lastLiveFetchRef.current = Date.now();
      const built = buildStaffNotifications({
        role,
        user: userRef.current,
        tours,
        reservations,
        passengers,
        securityLogs,
        securityPolicies: policiesRef.current,
        manualNotifications: manual,
      });
      setNotifications(built);
    } finally {
      setLoading(false);
    }
  }, [role, isAdmin, userId]);

  useEffect(() => {
    if (!userId) return;
    // On mount: build initial alerts ONLY from local cache + R2 catalog (0 Firestore reads)
    const r2Catalog = getCachedPublicCatalogSync();
    const cachedTours = r2Catalog ? hydrateCatalogTours(r2Catalog.tours) : (getCachedCollectionSync<Tour>("tours") || []);
    const cachedRes = getCachedCollectionSync<Reservation>("reservations") || [];
    const cachedPax = getCachedCollectionSync<Passenger>("passengers") || [];
    const cachedManual = r2Catalog?.notifications || [];
    if (cachedTours.length > 0 || cachedRes.length > 0 || cachedManual.length > 0) {
      setNotifications(
        buildStaffNotifications({
          role,
          user: userRef.current,
          tours: cachedTours,
          reservations: cachedRes,
          passengers: cachedPax,
          securityLogs: [],
          securityPolicies: policiesRef.current,
          manualNotifications: cachedManual,
        })
      );
    }
  }, [role, userId]);

  const visibleNotifications = useMemo(
    () => notifications.filter((n) => !localState.dismissedIds.includes(n.id)),
    [notifications, localState.dismissedIds]
  );

  const unreadCount = useMemo(
    () => visibleNotifications.filter((n) => !localState.readIds.includes(n.id)).length,
    [visibleNotifications, localState.readIds]
  );

  const urgentCount = useMemo(
    () =>
      visibleNotifications.filter(
        (n) => n.priority === "urgent" && !localState.readIds.includes(n.id)
      ).length,
    [visibleNotifications, localState.readIds]
  );

  const filteredNotifications = useMemo(() => {
    if (filter === "all") return visibleNotifications;
    if (filter === "urgent") {
      return visibleNotifications.filter((n) => n.priority === "urgent");
    }
    return visibleNotifications.filter((n) => n.category === filter);
  }, [visibleNotifications, filter]);

  const updateLocalState = (updater: (prev: NotificationLocalState) => NotificationLocalState) => {
    setLocalState((prev) => {
      const next = updater(prev);
      saveNotificationState(scope, next);
      return next;
    });
  };

  const markAsRead = (id: string) => {
    updateLocalState((prev) =>
      prev.readIds.includes(id) ? prev : { ...prev, readIds: [...prev.readIds, id] }
    );
  };

  const markAllAsRead = () => {
    const allIds = visibleNotifications.map((n) => n.id);
    updateLocalState((prev) => ({
      ...prev,
      readIds: Array.from(new Set([...prev.readIds, ...allIds])),
    }));
  };

  const dismissNotification = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    updateLocalState((prev) => ({
      readIds: Array.from(new Set([...prev.readIds, id])),
      dismissedIds: Array.from(new Set([...prev.dismissedIds, id])),
    }));
  };

  const handleDeleteManual = async (e: React.MouseEvent, item: AppNotification) => {
    e.stopPropagation();
    if (!isAdmin || item.source !== "manual") return;
    const rawId = item.id.replace(/^manual_/, "");
    await deleteManualNotification(rawId);
    setNotifications((prev) => prev.filter((n) => n.id !== item.id));
    toast({ title: "Aviso eliminado" });
  };

  const handleItemClick = (item: AppNotification) => {
    markAsRead(item.id);
    setOpen(false);
    if (item.href) {
      try {
        const parsed = new URL(item.href, window.location.origin);
        const highlight = parsed.searchParams.get("notifHighlight");
        const tripId = parsed.searchParams.get("tripId");
        const resId = parsed.searchParams.get("resId");
        if (parsed.pathname === pathname && highlight) {
          dispatchNotificationHighlightEvent({ highlight, tripId, resId });
          return;
        }
      } catch {}
      router.push(item.href);
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim() || !draft.description.trim()) {
      toast({
        title: "Completá título y mensaje",
        variant: "destructive",
      });
      return;
    }

    setIsSending(true);
    try {
      await publishManualNotification({
        target: draft.target,
        category: "announcement",
        priority: draft.priority,
        title: draft.title,
        description: draft.description,
        href: draft.href || undefined,
        actionLabel: draft.href ? "Ver más" : undefined,
        createdBy: (user as Employee)?.name || "Administrador",
      });
      toast({
        title: "Aviso publicado",
        description: "Ya está visible en la campanita de los destinatarios seleccionados.",
      });
      setDraft({
        target: "clients",
        priority: "important",
        title: "",
        description: "",
        href: "",
      });
      setComposerOpen(false);
      await loadNotifications();
    } catch {
      toast({
        title: "No se pudo publicar el aviso",
        variant: "destructive",
      });
    } finally {
      setIsSending(false);
    }
  };

  const filters: { id: StaffFilter; label: string }[] = isAdmin
    ? [
        { id: "all", label: "Todas" },
        { id: "urgent", label: "Urgentes" },
        { id: "booking", label: "Reservas" },
        { id: "payment", label: "Pagos" },
        { id: "trip", label: "Salidas" },
        { id: "security", label: "Seguridad" },
      ]
    : [
        { id: "all", label: "Todas" },
        { id: "urgent", label: "Urgentes" },
        { id: "booking", label: "Reservas" },
        { id: "payment", label: "Pagos" },
        { id: "trip", label: "Salidas" },
      ];

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) loadNotifications();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-9 w-9 rounded-xl text-foreground/80 hover:text-foreground hover:bg-muted/70 transition-colors"
          aria-label={
            unreadCount > 0
              ? `Centro de notificaciones (${unreadCount} pendientes)`
              : "Centro de notificaciones"
          }
        >
          <Bell className="w-[18px] h-[18px]" />
          {unreadCount > 0 && (
            <span
              className={cn(
                "absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-semibold leading-none flex items-center justify-center tabular-nums shadow-sm",
                urgentCount > 0
                  ? "bg-red-600 text-white"
                  : "bg-primary text-primary-foreground"
              )}
            >
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[380px] sm:w-[440px] max-w-[calc(100vw-24px)] max-h-[min(580px,84vh)] flex flex-col p-0 rounded-xl border border-border/80 shadow-lg bg-popover text-popover-foreground overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-border/60 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold leading-tight">
              {isAdmin ? "Centro Operativo · Admin" : "Alertas de Gestión · Equipo"}
            </h3>
            <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
              {unreadCount > 0
                ? `${unreadCount} pendiente${unreadCount === 1 ? "" : "s"}${
                    urgentCount > 0 ? ` · ${urgentCount} urgente${urgentCount === 1 ? "" : "s"}` : ""
                  }`
                : "Sin alertas operativas pendientes"}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {isAdmin && (
              <Button
                variant={composerOpen ? "secondary" : "outline"}
                size="sm"
                className="h-7 px-2 text-xs whitespace-nowrap"
                onClick={() => setComposerOpen((v) => !v)}
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Aviso
              </Button>
            )}
            {unreadCount > 0 && (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                onClick={markAllAsRead}
                title="Marcar todas como leídas"
              >
                <CheckCheck className="w-4 h-4" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
              onClick={() => loadNotifications(true)}
              disabled={loading}
              aria-label="Actualizar alertas"
            >
              <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
            </Button>
          </div>
        </div>

        {/* Admin Quick Announcement Composer */}
        {isAdmin && composerOpen && (
          <form
            onSubmit={handlePublishAnnouncement}
            className="p-3.5 border-b border-border/60 bg-muted/30 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Enviar notificación / comunicado</span>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Destinatarios</Label>
                <Select
                  value={draft.target}
                  onValueChange={(v: ManualNotificationDoc["target"]) =>
                    setDraft((p) => ({ ...p, target: v }))
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="clients">Clientes</SelectItem>
                    <SelectItem value="employees">Empleados</SelectItem>
                    <SelectItem value="all_staff">Admin y Empleados</SelectItem>
                    <SelectItem value="all">Todos (Clientes + Equipo)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Prioridad</Label>
                <Select
                  value={draft.priority}
                  onValueChange={(v: NotificationPriority) =>
                    setDraft((p) => ({ ...p, priority: v }))
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="info">Informativo</SelectItem>
                    <SelectItem value="important">Importante</SelectItem>
                    <SelectItem value="urgent">Urgente</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Input
              className="h-8 text-xs"
              placeholder="Título breve (ej: Cambio de horario de salida a Bariloche)"
              value={draft.title}
              onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
              required
            />
            <Textarea
              rows={2}
              className="text-xs min-h-[56px] resize-none"
              placeholder="Detalle del aviso para clientes o el equipo..."
              value={draft.description}
              onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
              required
            />
            <div className="flex items-center gap-2">
              <Input
                className="h-8 text-xs flex-1"
                placeholder="Ruta opcional (ej: /tours o /admin/dashboard/trips)"
                value={draft.href}
                onChange={(e) => setDraft((p) => ({ ...p, href: e.target.value }))}
              />
              <Button type="submit" size="sm" className="h-8 text-xs shrink-0" disabled={isSending}>
                {isSending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                ) : (
                  <Send className="w-3.5 h-3.5 mr-1" />
                )}
                Publicar
              </Button>
            </div>
          </form>
        )}

        {/* Filter Segmented Bar */}
        <div className="px-3 py-2 border-b border-border/60 bg-muted/25 overflow-x-auto">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-muted/70 min-w-max">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={cn(
                  "px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap",
                  filter === f.id
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Operational Notification Feed */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain max-h-[min(390px,52vh)] ytl-notif-scroll">
          {loading && notifications.length === 0 ? (
            <div className="p-8 flex flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
              <span>Analizando salidas, reservas y cobros...</span>
            </div>
          ) : filteredNotifications.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <Bell className="w-8 h-8 mx-auto text-muted-foreground/35" />
              <p className="text-sm font-medium">Todo bajo control</p>
              <p className="text-xs text-muted-foreground">
                No hay alertas pendientes en esta categoría.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {filteredNotifications.map((item) => {
                const isUnread = !localState.readIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleItemClick(item)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleItemClick(item);
                      }
                    }}
                    className={cn(
                      "group px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer text-left",
                      isUnread
                        ? item.priority === "urgent"
                          ? "bg-red-500/[0.04] hover:bg-red-500/[0.08]"
                          : "bg-primary/[0.04] hover:bg-primary/[0.08]"
                        : "hover:bg-muted/40"
                    )}
                  >
                    <StaffCategoryIcon category={item.category} priority={item.priority} />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={cn(
                            "text-sm leading-snug line-clamp-1",
                            isUnread ? "font-semibold text-foreground" : "font-medium text-foreground/85"
                          )}
                        >
                          {item.title}
                        </p>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {isAdmin && item.source === "manual" && (
                            <button
                              type="button"
                              onClick={(e) => handleDeleteManual(e, item)}
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 rounded text-muted-foreground hover:text-destructive transition-opacity"
                              aria-label="Eliminar aviso publicado"
                              title="Eliminar aviso para todos"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => dismissNotification(e, item.id)}
                            className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 rounded text-muted-foreground hover:text-foreground transition-opacity"
                            aria-label="Descartar alerta"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                        {item.description}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-muted-foreground">
                        <div className="flex items-center gap-1.5 tabular-nums truncate">
                          <span>{CATEGORY_LABELS[item.category]}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatRelativeTimeEs(item.timestamp)}</span>
                          {item.priority === "urgent" && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-red-600 dark:text-red-400">
                                Urgente
                              </span>
                            </>
                          )}
                          {item.priority === "important" && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-amber-600 dark:text-amber-400">
                                Prioritaria
                              </span>
                            </>
                          )}
                        </div>
                        {item.actionLabel && (
                          <span className="inline-flex items-center gap-0.5 text-primary font-medium shrink-0">
                            {item.actionLabel}
                            <ArrowUpRight className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-border/60 bg-muted/20 flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              router.push(isAdmin ? "/admin/dashboard/reservations" : "/employee/dashboard/reservations");
            }}
            className="font-medium text-primary hover:underline"
          >
            Ir a Reservas
          </button>
          {localState.dismissedIds.length > 0 && (
            <button
              type="button"
              onClick={() => updateLocalState((prev) => ({ ...prev, dismissedIds: [] }))}
              className="text-muted-foreground hover:text-foreground"
            >
              Restaurar ({localState.dismissedIds.length})
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

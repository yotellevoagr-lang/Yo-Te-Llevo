"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  Bell,
  Plane,
  CreditCard,
  Megaphone,
  ShieldCheck,
  Ticket,
  UserCheck,
  CheckCheck,
  RefreshCw,
  X,
  ArrowUpRight,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/components/auth/auth-provider";
import { dispatchNotificationHighlightEvent } from "@/hooks/use-notification-highlight";
import { getAllFromCollection_client, getDocumentById, getReservationsForPassenger } from "@/lib/firestore-services";
import {
  getPublicCatalog,
  hydrateCatalogTours,
  isPublicCatalogConfigured,
} from "@/lib/public-catalog-client";
import type { Tour, Reservation, GeneralSettings } from "@/lib/types";
import {
  buildClientNotifications,
  formatRelativeTimeEs,
  type AppNotification,
  type NotificationCategory,
} from "@/lib/notifications-utils";
import {
  fetchManualNotifications,
  loadNotificationState,
  saveNotificationState,
  type NotificationLocalState,
} from "@/lib/notifications-service";
import { cn } from "@/lib/utils";

type ClientFilter = "all" | "trip" | "payment" | "announcement";

const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  trip: "Viaje",
  booking: "Reserva",
  payment: "Pagos",
  security: "Seguridad",
  account: "Mi Cuenta",
  announcement: "Aviso",
};

function CategoryIcon({ category, priority }: { category: NotificationCategory; priority: AppNotification["priority"] }) {
  const tone =
    priority === "urgent"
      ? "bg-red-500/12 text-red-600 dark:text-red-400"
      : priority === "important"
      ? "bg-amber-500/12 text-amber-600 dark:text-amber-400"
      : "bg-primary/10 text-primary";

  const Icon =
    category === "trip"
      ? Plane
      : category === "payment"
      ? CreditCard
      : category === "booking"
      ? Ticket
      : category === "security"
      ? ShieldCheck
      : category === "account"
      ? UserCheck
      : Megaphone;

  return (
    <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5", tone)}>
      <Icon className="w-4 h-4" />
    </div>
  );
}

export function ClientNotificationBell({ inverted = false }: { inverted?: boolean } = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, userRole, securityPolicies } = useAuth();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<ClientFilter>("all");
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const scope = useMemo(() => `client_${user?.id || "guest"}`, [user?.id]);
  const [localState, setLocalState] = useState<NotificationLocalState>({
    readIds: [],
    dismissedIds: [],
  });

  useEffect(() => {
    setLocalState(loadNotificationState(scope));
  }, [scope]);

  const userRef = React.useRef(user);
  const policiesRef = React.useRef(securityPolicies);
  userRef.current = user;
  policiesRef.current = securityPolicies;
  const userId = user?.id ?? "";
  const isClientSession = Boolean(userId && userRole === "client");

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      if (isPublicCatalogConfigured()) {
        const [catalog, reservations] = await Promise.all([
          getPublicCatalog(),
          isClientSession
            ? getReservationsForPassenger(userId).catch(() => [] as Reservation[])
            : Promise.resolve([] as Reservation[]),
        ]);
        const built = buildClientNotifications({
          user: userRef.current,
          tours: hydrateCatalogTours(catalog?.tours),
          reservations,
          generalSettings: catalog?.settings?.general ?? null,
          securityPolicies: policiesRef.current,
          manualNotifications: catalog?.notifications || [],
        });
        setNotifications(built);
        return;
      }

      const [tours, reservations, generalSettings, manual] = await Promise.all([
        getAllFromCollection_client<Tour>("tours").catch(() => [] as Tour[]),
        isClientSession
          ? getReservationsForPassenger(userId).catch(() => [] as Reservation[])
          : Promise.resolve([] as Reservation[]),
        getDocumentById<GeneralSettings>("settings", "general").catch(() => null),
        fetchManualNotifications(20),
      ]);

      const built = buildClientNotifications({
        user: userRef.current,
        tours,
        reservations,
        generalSettings,
        securityPolicies: policiesRef.current,
        manualNotifications: manual,
      });
      setNotifications(built);
    } finally {
      setLoading(false);
    }
  }, [userId, isClientSession]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const visibleNotifications = useMemo(
    () => notifications.filter((n) => !localState.dismissedIds.includes(n.id)),
    [notifications, localState.dismissedIds]
  );

  const unreadCount = useMemo(
    () => visibleNotifications.filter((n) => !localState.readIds.includes(n.id)).length,
    [visibleNotifications, localState.readIds]
  );

  const filteredNotifications = useMemo(() => {
    if (filter === "all") return visibleNotifications;
    if (filter === "trip") {
      return visibleNotifications.filter((n) => n.category === "trip" || n.category === "booking");
    }
    if (filter === "payment") {
      return visibleNotifications.filter((n) => n.category === "payment");
    }
    return visibleNotifications.filter(
      (n) =>
        n.category === "announcement" || n.category === "security" || n.category === "account"
    );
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

  const filters: { id: ClientFilter; label: string }[] = [
    { id: "all", label: "Todas" },
    { id: "trip", label: "Viajes" },
    { id: "payment", label: "Pagos" },
    { id: "announcement", label: "Avisos" },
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
          className={cn(
            "relative h-9 w-9 rounded-xl transition-colors",
            inverted
              ? "text-white/95 hover:text-white hover:bg-white/15"
              : "text-foreground/80 hover:text-foreground hover:bg-muted/70"
          )}
          aria-label={
            unreadCount > 0
              ? `Notificaciones (${unreadCount} sin leer)`
              : "Notificaciones"
          }
        >
          <Bell className="w-[18px] h-[18px]" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-semibold leading-none flex items-center justify-center tabular-nums shadow-sm ring-1 ring-white/40">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[360px] sm:w-[400px] max-w-[calc(100vw-24px)] max-h-[min(560px,82vh)] flex flex-col p-0 rounded-xl border border-border/80 shadow-lg bg-popover text-popover-foreground overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-border/60 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold leading-tight">Notificaciones</h3>
            <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
              {unreadCount > 0
                ? `${unreadCount} sin leer · Tus viajes y novedades`
                : "Estás al día con tus viajes y avisos"}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {unreadCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                onClick={markAllAsRead}
                title="Marcar todas como leídas"
              >
                <CheckCheck className="w-3.5 h-3.5 mr-1" />
                Leídas
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
              onClick={loadNotifications}
              disabled={loading}
              aria-label="Actualizar notificaciones"
            >
              <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
            </Button>
          </div>
        </div>

        {/* Interactive Filter Segmented Bar */}
        <div className="px-3 py-2 border-b border-border/60 bg-muted/25">
          <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-muted/70">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={cn(
                  "px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap",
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

        {/* Notification Feed */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain max-h-[min(380px,54vh)] ytl-notif-scroll">
          {loading && notifications.length === 0 ? (
            <div className="p-8 flex flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
              <span>Buscando novedades de tus viajes...</span>
            </div>
          ) : filteredNotifications.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <Bell className="w-8 h-8 mx-auto text-muted-foreground/35" />
              <p className="text-sm font-medium">Sin notificaciones aquí</p>
              <p className="text-xs text-muted-foreground">
                Cuando tengas novedades de tus reservas, salidas próximas o avisos de la agencia, aparecerán acá.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 h-8 text-xs"
                onClick={() => {
                  setOpen(false);
                  router.push("/tours");
                }}
              >
                Explorar próximos viajes
              </Button>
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
                        ? "bg-primary/[0.04] hover:bg-primary/[0.08]"
                        : "hover:bg-muted/40"
                    )}
                  >
                    <CategoryIcon category={item.category} priority={item.priority} />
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
                        <button
                          type="button"
                          onClick={(e) => dismissNotification(e, item.id)}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 rounded text-muted-foreground hover:text-foreground transition-opacity shrink-0"
                          aria-label="Descartar notificación"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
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
          {user ? (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                router.push("/profile/my-trips");
              }}
              className="font-medium text-primary hover:underline"
            >
              Ver todos mis viajes
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                router.push("/login");
              }}
              className="font-medium text-primary hover:underline"
            >
              Iniciá sesión para alertas de tus reservas
            </button>
          )}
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

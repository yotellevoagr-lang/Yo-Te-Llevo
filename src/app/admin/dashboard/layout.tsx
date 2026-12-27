"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Settings,
  Ticket,
  Users,
  Image as ImageIcon,
  Plane,
  LogOut,
  Globe,
  LayoutDashboard,
  TicketCheck,
  PercentSquare,
  BarChart3,
  Briefcase,
  Calendar,
  Receipt,
  ThumbsUp,
  MessageCircle,
  Gift,
  Trophy,
  ReceiptText,
  Activity,
  CloudSun,
  Smartphone,
  Search,
  Star,
  ChevronDown,
  ChevronRight,
  X,
  type LucideIcon,
} from "lucide-react";
import type { GeneralSettings } from "@/lib/types";
import { getDocumentById } from "@/lib/firestore-services";
import {
  ADMIN_NAV_GROUPS,
  buildAdminSectionShortcuts,
  buildShortcutHref,
  normalizeSearchText,
  resolvePinnedItems,
  searchNavAndShortcuts,
  toggleCollapsedGroup,
  togglePinnedHref,
  type AdminNavGroupId,
  type SearchableSectionShortcut,
} from "@/lib/admin-nav-utils";
import { resolveFeatureFlags } from "@/lib/dev-feature-flags";
import { dispatchNotificationHighlightEvent } from "@/hooks/use-notification-highlight";
import {
  SidebarAutoHideBridge,
  SidebarShortcutSearchList,
  type SidebarControllerHandle,
} from "@/components/admin/sidebar-nav-controls";
import { HubSectionTabs } from "@/components/admin/hub-section-tabs";
import {
  getVisibleHubTabs,
  resolveModuleVisibility,
} from "@/lib/agency-operations-utils";
import { PublishCatalogButton } from "@/components/admin/publish-catalog-button";

import {
  SidebarProvider,
  Sidebar,
  SidebarTrigger,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarFooter,
  SidebarInset,
} from "@/components/ui/sidebar";
import { Logo } from "@/components/logo";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/components/auth/auth-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { LanguageToggle } from "@/app/language-toggle";
import { useTranslation } from "react-i18next";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { ThemeToggle } from "@/app/theme-toggle";
import { StaffNotificationBell } from "@/components/notifications/staff-notification-bell";
import { ValiLiveChatInbox } from "@/components/notifications/vali-live-chat-inbox";
import { OfflineStatusBar } from "@/components/admin/offline-status-bar";
import {
  OfflineDashboardViewport,
  useOfflineDashboardNavigation,
} from "@/components/admin/offline-section-shell";
import { cn } from "@/lib/utils";

const PINNED_STORAGE_KEY = "ytl_admin_pinned_nav";
const COLLAPSED_STORAGE_KEY = "ytl_admin_collapsed_nav";
const DEFAULT_PINS = ["/admin/dashboard/reservations", "/admin/dashboard/trips"];

interface AdminNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  group: AdminNavGroupId;
  keywords: string[];
  devKey?: "showCommunity" | "showBenefits" | "showBilling";
  matchHrefs?: string[];
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { userRole, loading } = useAuth();
  const { t } = useTranslation();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const sidebarControllerRef = useRef<SidebarControllerHandle | null>(null);
  const {
    effectivePathname,
    offlinePath,
    mountedChildrenRoute,
    handleDashboardClickCapture,
    navigateOfflineSection,
  } = useOfflineDashboardNavigation("admin", pathname);

  const [generalSettings, setGeneralSettings] = useState<GeneralSettings | null>(null);
  const devFeatures = generalSettings?.devFeatures;
  const [navSearch, setNavSearch] = useState("");
  const [pinnedHrefs, setPinnedHrefs] = useState<string[]>(DEFAULT_PINS);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const loadFromCache = () => {
      try {
        const cached = localStorage.getItem("ytl_general_settings");
        if (cached) {
          const settings = JSON.parse(cached) as GeneralSettings;
          if (settings) setGeneralSettings(settings);
        }
      } catch {
        // Ignore parse errors
      }
    };

    const loadFromFirestore = async () => {
      loadFromCache();
      try {
        const settings = await getDocumentById<GeneralSettings>("settings", "general");
        if (settings) {
          setGeneralSettings(settings);
          localStorage.setItem("ytl_general_settings", JSON.stringify(settings));
        }
      } catch {
        // Ignore network errors
      }
    };

    loadFromFirestore();
    window.addEventListener("storage", loadFromCache);
    return () => window.removeEventListener("storage", loadFromCache);
  }, []);

  // Load persisted sidebar preferences (pinned + collapsed groups)
  useEffect(() => {
    try {
      const savedPins = localStorage.getItem(PINNED_STORAGE_KEY);
      if (savedPins) {
        const parsed = JSON.parse(savedPins);
        if (Array.isArray(parsed)) setPinnedHrefs(parsed);
      }
      const savedCollapsed = localStorage.getItem(COLLAPSED_STORAGE_KEY);
      if (savedCollapsed) {
        const parsed = JSON.parse(savedCollapsed);
        if (parsed && typeof parsed === "object") setCollapsedGroups(parsed);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Ctrl+K / Cmd+K shortcut is handled inside SidebarAutoHideBridge so it opens the sidebar first

  const baseNavItems: AdminNavItem[] = useMemo(
    () => [
      // Operación diaria
      {
        href: "/admin/dashboard",
        label: t("admin_nav.dashboard"),
        icon: LayoutDashboard,
        group: "operacion",
        keywords: ["inicio", "resumen", "panel", "home", "metricas"],
      },
      {
        href: "/admin/dashboard/trips",
        label: t("admin_nav.trips"),
        icon: Plane,
        group: "operacion",
        keywords: ["tours", "salidas", "paquetes", "destinos", "micros"],
      },
      {
        href: "/admin/dashboard/reservations",
        label: t("admin_nav.reservations"),
        icon: Ticket,
        group: "operacion",
        keywords: ["reservas", "ventas", "asientos", "butacas", "pagos"],
      },
      {
        href: "/admin/dashboard/passengers",
        label: t("admin_nav.passengers"),
        icon: Users,
        group: "operacion",
        keywords: ["clientes", "dni", "familias", "viajeros"],
      },
      {
        href: "/admin/dashboard/calendar",
        label: t("admin_nav.calendar"),
        icon: Calendar,
        group: "operacion",
        keywords: ["fechas", "agenda", "salidas", "mes"],
      },
      {
        href: "/admin/dashboard/weather",
        label: t("admin_nav.weather") || "Clima",
        icon: CloudSun,
        group: "operacion",
        keywords: ["pronostico", "tiempo", "lluvia", "temperatura"],
      },

      // Finanzas y Ventas
      {
        href: "/admin/dashboard/billing",
        label: "Facturación ARCA",
        icon: ReceiptText,
        group: "finanzas",
        keywords: ["afip", "facturas", "comprobantes", "cae", "iva", "impuestos"],
        devKey: "showBilling",
      },
      {
        href: "/admin/dashboard/receipts",
        label: t("admin_nav.receipts"),
        icon: Receipt,
        group: "finanzas",
        keywords: ["recibos", "comprobantes", "cobros", "pagos"],
      },
      {
        href: "/admin/dashboard/tickets",
        label: t("admin_nav.tickets"),
        icon: TicketCheck,
        group: "finanzas",
        keywords: ["pases", "qr", "boarding", "embarque", "vouchers"],
      },
      {
        href: "/admin/dashboard/reports",
        label: t("admin_nav.reports"),
        icon: BarChart3,
        group: "finanzas",
        keywords: ["reportes", "exportar", "csv", "excel", "balances", "ganancias"],
      },
      {
        href: "/admin/dashboard/sellers",
        label: t("admin_nav.sellers"),
        icon: PercentSquare,
        group: "finanzas",
        keywords: ["vendedores", "comisiones", "agentes"],
      },

      // Clientes y Marketing
      {
        href: "/admin/dashboard/community",
        label: "Comunidad",
        icon: MessageCircle,
        group: "clientes",
        keywords: ["publicaciones", "posts", "novedades", "comentarios", "reacciones"],
        devKey: "showCommunity",
      },
      {
        href: "/admin/dashboard/benefits",
        label: "Beneficios",
        icon: Gift,
        group: "clientes",
        keywords: ["cupones", "descuentos", "promociones", "codigos", "canjes"],
        devKey: "showBenefits",
      },
      {
        href: "/admin/dashboard/raffles",
        label: "Sorteos",
        icon: Trophy,
        group: "clientes",
        keywords: ["sorteos", "rifas", "premios", "puntos", "ganadores", "tombola", "ruleta"],
      },
      {
        href: "/admin/dashboard/flyers",
        label: t("admin_nav.flyers"),
        icon: ImageIcon,
        group: "clientes",
        keywords: ["folletos", "imagenes", "promos", "redes", "banners"],
      },
      {
        href: "/admin/dashboard/votes",
        label: "Votos por Zona",
        icon: ThumbsUp,
        group: "clientes",
        keywords: ["encuestas", "zonas", "embarque", "sugerencias"],
      },
      {
        href: "/admin/dashboard/whatsapp",
        label: "WhatsApp API",
        icon: Smartphone,
        group: "clientes",
        keywords: ["mensajes", "bot", "notificaciones", "chat"],
      },

      // Equipo y Sistema
      {
        href: "/admin/dashboard/employees",
        label: t("admin_nav.employees"),
        icon: Briefcase,
        group: "sistema",
        keywords: ["equipo", "staff", "usuarios", "coordinadores"],
      },
      {
        href: "/admin/dashboard/analytics",
        label: "Analítica",
        icon: Activity,
        group: "sistema",
        keywords: ["visitas", "trafico", "estadisticas", "conversiones"],
      },
      {
        href: "/admin/dashboard/settings",
        label: t("admin_nav.settings"),
        icon: Settings,
        group: "sistema",
        keywords: ["configuracion", "ajustes", "seguridad", "2fa", "marca", "colores"],
      },
    ],
    [t]
  );

  const moduleVisibility = useMemo(
    () => resolveModuleVisibility(generalSettings),
    [generalSettings]
  );

  // Full list of currently enabled pages (used for deep search and classic sidebar mode)
  const activeFullNavItems = useMemo(() => {
    const extraChatbotItem: AdminNavItem = {
      href: "/admin/dashboard/chatbot",
      label: "Chatbot",
      icon: MessageCircle,
      group: "clientes",
      keywords: ["bot", "respuestas", "flujos", "automatico", "asistente"],
    };

    const allWithChatbot = [...baseNavItems, extraChatbotItem];

    return allWithChatbot.filter((item) => {
      if (item.href === "/admin/dashboard/weather") return moduleVisibility.weather;
      if (item.href === "/admin/dashboard/receipts") return moduleVisibility.receipts;
      if (item.href === "/admin/dashboard/billing") return moduleVisibility.billing;
      if (item.href === "/admin/dashboard/analytics") return moduleVisibility.analytics;
      if (item.href === "/admin/dashboard/sellers") return moduleVisibility.sellers;
      if (item.href === "/admin/dashboard/flyers") return moduleVisibility.flyers;
      if (item.href === "/admin/dashboard/community") return moduleVisibility.community;
      if (item.href === "/admin/dashboard/benefits") return moduleVisibility.benefits;
      if (item.href === "/admin/dashboard/raffles") return moduleVisibility.raffles;
      if (item.href === "/admin/dashboard/votes") return moduleVisibility.votes;
      if (item.href === "/admin/dashboard/whatsapp") return moduleVisibility.whatsapp;
      if (item.href === "/admin/dashboard/chatbot") return moduleVisibility.chatbot;
      return true;
    });
  }, [baseNavItems, moduleVisibility]);

  // Streamlined sidebar items when Simplified Hub Navigation is enabled (~9-10 clean items)
  const visibleNavItems: AdminNavItem[] = useMemo(() => {
    if (!moduleVisibility.simplifiedNav) {
      return activeFullNavItems;
    }

    const financeTabs = getVisibleHubTabs("finanzas", moduleVisibility);
    const marketingTabs = getVisibleHubTabs("marketing", moduleVisibility);
    const messagingTabs = getVisibleHubTabs("mensajeria", moduleVisibility);

    const items: AdminNavItem[] = [
      // Operación diaria
      {
        href: "/admin/dashboard",
        label: t("admin_nav.dashboard"),
        icon: LayoutDashboard,
        group: "operacion",
        keywords: ["inicio", "resumen", "panel", "home", "metricas"],
      },
      {
        href: "/admin/dashboard/trips",
        label: t("admin_nav.trips"),
        icon: Plane,
        group: "operacion",
        keywords: ["tours", "salidas", "paquetes", "destinos", "micros", "clima", "centro"],
      },
      {
        href: "/admin/dashboard/reservations",
        label: t("admin_nav.reservations"),
        icon: Ticket,
        group: "operacion",
        keywords: ["reservas", "ventas", "asientos", "butacas", "pagos", "cuotas"],
      },
      {
        href: "/admin/dashboard/passengers",
        label: t("admin_nav.passengers"),
        icon: Users,
        group: "operacion",
        keywords: ["clientes", "dni", "familias", "viajeros", "jubilados"],
      },
      {
        href: "/admin/dashboard/tickets",
        label: t("admin_nav.tickets"),
        icon: TicketCheck,
        group: "operacion",
        keywords: ["pases", "qr", "boarding", "embarque", "check-in", "vouchers"],
      },
      {
        href: "/admin/dashboard/calendar",
        label: t("admin_nav.calendar"),
        icon: Calendar,
        group: "operacion",
        keywords: ["fechas", "agenda", "salidas", "mes"],
      },
      ...(moduleVisibility.weather
        ? [
            {
              href: "/admin/dashboard/weather",
              label: t("admin_nav.weather") || "Clima",
              icon: CloudSun,
              group: "operacion" as AdminNavGroupId,
              keywords: ["pronostico", "tiempo", "lluvia", "temperatura"],
            },
          ]
        : []),

      // Finanzas (Unified Hub)
      ...(financeTabs.length > 0
        ? [
            {
              href: financeTabs[0].href,
              label: "Finanzas y Reportes",
              icon: BarChart3,
              group: "finanzas" as AdminNavGroupId,
              keywords: [
                "finanzas",
                "reportes",
                "recibos",
                "facturacion",
                "arca",
                "afip",
                "analitica",
                "vendedores",
                "comisiones",
                "balances",
                "ganancias",
              ],
              matchHrefs: financeTabs.map((tab) => tab.href),
            },
          ]
        : []),

      // Marketing & Mensajería (Unified Hubs)
      ...(marketingTabs.length > 0
        ? [
            {
              href: marketingTabs[0].href,
              label: "Marketing y Clientes",
              icon: ImageIcon,
              group: "clientes" as AdminNavGroupId,
              keywords: [
                "marketing",
                "flyers",
                "comunidad",
                "beneficios",
                "cupones",
                "sorteos",
                "votos",
                "promos",
              ],
              matchHrefs: marketingTabs.map((tab) => tab.href),
            },
          ]
        : []),
      ...(messagingTabs.length > 0
        ? [
            {
              href: messagingTabs[0].href,
              label: "Mensajería",
              icon: Smartphone,
              group: "clientes" as AdminNavGroupId,
              keywords: ["mensajeria", "whatsapp", "chatbot", "bot", "chat", "mensajes"],
              matchHrefs: messagingTabs.map((tab) => tab.href),
            },
          ]
        : []),

      // Equipo y Sistema
      {
        href: "/admin/dashboard/employees",
        label: t("admin_nav.employees"),
        icon: Briefcase,
        group: "sistema",
        keywords: ["equipo", "staff", "usuarios", "coordinadores", "permisos"],
      },
      {
        href: "/admin/dashboard/settings",
        label: t("admin_nav.settings"),
        icon: Settings,
        group: "sistema",
        keywords: ["configuracion", "ajustes", "seguridad", "2fa", "marca", "plantillas", "modulos"],
      },
    ];

    return items;
  }, [activeFullNavItems, moduleVisibility, t]);

  const resolvedDevFlags = useMemo(
    () => resolveFeatureFlags(devFeatures),
    [devFeatures]
  );

  const isBillingVisible = moduleVisibility.billing;

  const adminShortcuts = useMemo(
    () =>
      buildAdminSectionShortcuts({
        realtimeSeatSelection: resolvedDevFlags.realtimeSeatSelection,
        onlinePaymentGateway: resolvedDevFlags.onlinePaymentGateway,
        coordinatorCheckinLink: resolvedDevFlags.coordinatorCheckinLink,
        proTripManifest: resolvedDevFlags.proTripManifest,
        passenger360Drawer: resolvedDevFlags.passenger360Drawer,
        showBilling: isBillingVisible,
      }),
    [resolvedDevFlags, isBillingVisible]
  );

  // Deep search runs against ALL active sections (including sub-pages inside hubs)
  const searchResults = useMemo(
    () => searchNavAndShortcuts(activeFullNavItems, adminShortcuts, navSearch),
    [activeFullNavItems, adminShortcuts, navSearch]
  );

  const filteredItems = searchResults.sections;
  const filteredShortcuts = searchResults.shortcuts;

  const pinnedItems = useMemo(
    () => resolvePinnedItems(visibleNavItems, pinnedHrefs),
    [visibleNavItems, pinnedHrefs]
  );

  const isSearching = navSearch.trim().length > 0;
  const totalSearchHits = filteredItems.length + filteredShortcuts.length;

  const handleSelectShortcut = (shortcut: SearchableSectionShortcut) => {
    setNavSearch("");
    sidebarControllerRef.current?.closeSidebar();
    if (effectivePathname === shortcut.sectionHref && shortcut.highlightTarget) {
      dispatchNotificationHighlightEvent({
        highlight: shortcut.highlightTarget,
        tripId: null,
        resId: null,
      });
      return;
    }
    navigateOfflineSection(buildShortcutHref(shortcut));
  };

  const handleTogglePin = (e: React.MouseEvent, href: string) => {
    e.preventDefault();
    e.stopPropagation();
    const next = togglePinnedHref(pinnedHrefs, href, 6);
    setPinnedHrefs(next);
    try {
      localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleGroup = (groupId: AdminNavGroupId) => {
    const next = toggleCollapsedGroup(collapsedGroups, groupId);
    setCollapsedGroups(next);
    try {
      localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  useEffect(() => {
    if (!loading && userRole !== "admin") {
      router.replace("/login");
    }
  }, [loading, userRole, router]);

  if (loading || userRole !== "admin") {
    return (
      <div className="flex items-center justify-center min-h-screen">
        {t("loading")}...
      </div>
    );
  }

  const handleLogout = async () => {
    await signOut(auth);
    localStorage.removeItem("ytl_auth_role");
    localStorage.removeItem("ytl_available_roles");
    window.dispatchEvent(new Event("storage"));
    router.replace("/");
  };

  const renderNavRow = (item: AdminNavItem, keyPrefix: string) => {
    const isActive =
      effectivePathname === item.href ||
      Boolean(item.matchHrefs?.some((h) => effectivePathname === h || effectivePathname.startsWith(`${h}/`)));
    const isPinned = pinnedHrefs.includes(item.href);

    return (
      <SidebarMenuItem key={`${keyPrefix}-${item.href}`} className="group/navrow relative">
        <SidebarMenuButton
          asChild
          isActive={isActive}
          tooltip={item.label}
          className="h-8 pr-8 text-[13px]"
        >
          <Link
            href={item.href}
            onClick={() => {
              setNavSearch("");
              sidebarControllerRef.current?.closeSidebar();
            }}
          >
            <item.icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </Link>
        </SidebarMenuButton>
        <button
          type="button"
          onClick={(e) => handleTogglePin(e, item.href)}
          title={isPinned ? "Quitar de fijados" : "Fijar arriba"}
          aria-label={isPinned ? `Quitar ${item.label} de fijados` : `Fijar ${item.label}`}
          className={cn(
            "absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded-md transition-opacity",
            isPinned
              ? "opacity-90 hover:opacity-100 text-amber-500"
              : "opacity-0 group-hover/navrow:opacity-70 hover:!opacity-100 text-muted-foreground hover:text-foreground"
          )}
        >
          <Star className={cn("h-3.5 w-3.5", isPinned && "fill-current")} />
        </button>
      </SidebarMenuItem>
    );
  };

  return (
    <ThemeProvider
      storageKey="ytl-theme-admin"
      attribute="class"
      defaultTheme="light"
      enableSystem={false}
    >
      <SidebarProvider defaultOpen={pathname === "/admin/dashboard"}>
        <SidebarAutoHideBridge
          effectivePathname={effectivePathname}
          controllerRef={sidebarControllerRef}
          searchInputRef={searchInputRef}
        />
        <div
          className="flex min-h-screen w-full"
          onClickCapture={handleDashboardClickCapture}
        >
          <Sidebar>
            <SidebarContent className="bg-card flex flex-col">
              <SidebarHeader className="pb-2 space-y-2.5">
                <Logo />
                {/* Quick Search Input with Ctrl+K */}
                <div className="relative px-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    ref={searchInputRef}
                    value={navSearch}
                    onChange={(e) => setNavSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && totalSearchHits > 0) {
                        e.preventDefault();
                        const q = normalizeSearchText(navSearch);
                        const topSection = filteredItems[0];
                        const topShortcut = filteredShortcuts[0];
                        const preferShortcut =
                          Boolean(topShortcut) &&
                          (!topSection ||
                            (normalizeSearchText(topShortcut.title).includes(q) &&
                              !normalizeSearchText(topSection.label).includes(q)));

                        if (preferShortcut && topShortcut) {
                          handleSelectShortcut(topShortcut);
                        } else if (topSection) {
                          setNavSearch("");
                          sidebarControllerRef.current?.closeSidebar();
                          navigateOfflineSection(topSection.href);
                        }
                      } else if (e.key === "Escape") {
                        setNavSearch("");
                        searchInputRef.current?.blur();
                      }
                    }}
                    placeholder="Buscar sección o función..."
                    className="h-8 pl-8 pr-12 text-xs bg-muted/40 border-border/70 focus-visible:ring-1"
                  />
                  {navSearch ? (
                    <button
                      type="button"
                      onClick={() => setNavSearch("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      aria-label="Limpiar búsqueda"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground bg-background border border-border/70 rounded">
                      Ctrl K
                    </kbd>
                  )}
                </div>
              </SidebarHeader>

              <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-3">
                {/* Quick View Site link */}
                {!isSearching && (
                  <SidebarMenu>
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        asChild
                        tooltip={t("admin_nav.view_site")}
                        className="h-8 text-[13px] text-muted-foreground hover:text-foreground"
                      >
                        <Link
                          href="/"
                          target="_blank"
                          onClick={() => sidebarControllerRef.current?.closeSidebar()}
                        >
                          <Globe className="h-4 w-4 shrink-0" />
                          <span>{t("admin_nav.view_site")}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  </SidebarMenu>
                )}

                {/* Search Results Mode */}
                {isSearching ? (
                  <div className="space-y-2">
                    {totalSearchHits === 0 ? (
                      <p className="px-2 py-4 text-xs text-muted-foreground text-center">
                        No se encontró ninguna sección ni función para &ldquo;{navSearch}&rdquo;
                      </p>
                    ) : (
                      <>
                        {filteredItems.length > 0 && (
                          <div className="space-y-1">
                            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Secciones ({filteredItems.length})
                            </p>
                            <SidebarMenu>
                              {filteredItems.map((item) => renderNavRow(item, "search"))}
                            </SidebarMenu>
                          </div>
                        )}
                        <SidebarShortcutSearchList
                          shortcuts={filteredShortcuts}
                          onSelectShortcut={handleSelectShortcut}
                        />
                      </>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Pinned Favorites Section */}
                    {pinnedItems.length > 0 && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between px-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                            <Star className="h-3 w-3 text-amber-500 fill-amber-500" />
                            Fijados
                          </span>
                        </div>
                        <SidebarMenu>
                          {pinnedItems.map((item) => renderNavRow(item, "pin"))}
                        </SidebarMenu>
                      </div>
                    )}

                    {/* Collapsible Category Groups */}
                    {ADMIN_NAV_GROUPS.map((group) => {
                      const groupItems = visibleNavItems.filter(
                        (item) => item.group === group.id
                      );
                      if (groupItems.length === 0) return null;

                      const hasActiveChild = groupItems.some(
                        (item) => effectivePathname === item.href
                      );
                      const isCollapsed = Boolean(collapsedGroups[group.id]);

                      return (
                        <div key={group.id} className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() => handleToggleGroup(group.id)}
                            aria-expanded={!isCollapsed}
                            className={cn(
                              "w-full flex items-center justify-between px-2 py-1 text-[11px] font-semibold uppercase tracking-wider transition-colors rounded-md",
                              isCollapsed && hasActiveChild
                                ? "text-primary bg-primary/10 hover:bg-primary/15"
                                : "text-muted-foreground hover:text-foreground"
                            )}
                          >
                            <span className="truncate">{group.label}</span>
                            {isCollapsed ? (
                              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                            )}
                          </button>
                          {!isCollapsed && (
                            <SidebarMenu>
                              {groupItems.map((item) => renderNavRow(item, group.id))}
                            </SidebarMenu>
                          )}
                        </div>
                      );
                    })}
                  </>
                )}
              </div>

              <SidebarFooter className="mt-auto border-t border-border/60 pt-2">
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      onClick={handleLogout}
                      tooltip={t("admin_nav.logout")}
                      className="h-8 text-[13px]"
                    >
                      <LogOut className="h-4 w-4 shrink-0" />
                      <span>{t("admin_nav.logout")}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarFooter>
            </SidebarContent>
          </Sidebar>

          <div className="flex-1 min-w-0">
            <SidebarInset>
              <div className="sticky top-0 z-30 bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85">
                <header className="flex items-center justify-between h-14 sm:h-16 px-4 sm:px-6 border-b ytl-wco-panel-header">
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                    <SidebarTrigger
                      className="h-9 w-9 shrink-0 border border-border/80 bg-background hover:bg-muted"
                      title="Mostrar / ocultar menú lateral (Ctrl+B)"
                      aria-label="Mostrar u ocultar menú lateral"
                    />
                    <h1 className="text-base sm:text-xl font-semibold truncate">{t("admin_panel")}</h1>
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    <PublishCatalogButton />
                    <OfflineStatusBar role="admin" />
                    <ValiLiveChatInbox role="admin" />
                    <StaffNotificationBell role="admin" />
                    <LanguageToggle />
                    <ThemeToggle />
                  </div>
                </header>
                <HubSectionTabs
                  pathname={effectivePathname}
                  visibility={moduleVisibility}
                  onNavigate={navigateOfflineSection}
                />
              </div>
              <div className="flex-1 p-4 sm:p-6 min-w-0">
                <OfflineDashboardViewport
                  scope="admin"
                  offlinePath={offlinePath}
                  mountedChildrenRoute={mountedChildrenRoute}
                  nextPathname={pathname}
                  onReturnHome={() => navigateOfflineSection("/admin/dashboard")}
                >
                  {children}
                </OfflineDashboardViewport>
              </div>
            </SidebarInset>
          </div>
        </div>
      </SidebarProvider>
    </ThemeProvider>
  );
}

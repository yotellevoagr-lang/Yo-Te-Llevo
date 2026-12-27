"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Settings,
  Ticket,
  Users,
  Image as ImageIcon,
  LogOut,
  TicketCheck,
  Plane,
  LayoutDashboard,
  Receipt,
  MessageCircle,
  Gift,
  Trophy,
  Search,
  X,
  type LucideIcon,
} from "lucide-react";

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
import { useFeatureVisibility } from "@/hooks/use-feature-visibility";
import { getDocumentById } from "@/lib/firestore-services";
import type { Employee, GeneralSettings } from "@/lib/types";
import {
  getEmployeeAccessLevel,
  getEmployeeAccessLevelLabel,
  resolveEffectiveEmployeePermissions,
} from "@/lib/employee-permissions";
import { resolveFeatureFlags } from "@/lib/dev-feature-flags";
import {
  buildEmployeeSectionShortcuts,
  buildShortcutHref,
  normalizeSearchText,
  searchNavAndShortcuts,
  type SearchableSectionShortcut,
} from "@/lib/admin-nav-utils";
import { dispatchNotificationHighlightEvent } from "@/hooks/use-notification-highlight";
import {
  SidebarAutoHideBridge,
  SidebarShortcutSearchList,
  type SidebarControllerHandle,
} from "@/components/admin/sidebar-nav-controls";
import { resolveModuleVisibility } from "@/lib/agency-operations-utils";

interface EmployeeNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  keywords: string[];
}

export default function EmployeeDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, userRole, loading } = useAuth();
  const { visibility, ready: visReady } = useFeatureVisibility();
  const { t } = useTranslation();

  const searchInputRef = useRef<HTMLInputElement>(null);
  const sidebarControllerRef = useRef<SidebarControllerHandle | null>(null);
  const [navSearch, setNavSearch] = useState("");
  const [generalSettings, setGeneralSettings] = useState<GeneralSettings | null>(null);

  useEffect(() => {
    const readCached = () => {
      try {
        const raw = localStorage.getItem("ytl_general_settings");
        if (raw) setGeneralSettings(JSON.parse(raw));
      } catch {
        // Ignore parse errors
      }
    };
    readCached();
    getDocumentById<GeneralSettings>("settings", "general", { forceRefresh: true })
      .then((doc) => {
        if (doc) setGeneralSettings(doc);
      })
      .catch(() => {});
    window.addEventListener("storage", readCached);
    return () => window.removeEventListener("storage", readCached);
  }, []);

  const employeeTier = getEmployeeAccessLevel(user as Employee | null);
  const effectivePerms = useMemo(
    () =>
      resolveEffectiveEmployeePermissions(
        userRole,
        user as Employee | null,
        generalSettings
      ),
    [userRole, user, generalSettings]
  );
  const resolvedDevFlags = useMemo(
    () => resolveFeatureFlags(generalSettings?.devFeatures),
    [generalSettings]
  );

  const {
    effectivePathname,
    offlinePath,
    mountedChildrenRoute,
    handleDashboardClickCapture,
    navigateOfflineSection,
  } = useOfflineDashboardNavigation("employee", pathname);

  const moduleVisibility = useMemo(
    () => resolveModuleVisibility(generalSettings),
    [generalSettings]
  );

  const navItems: EmployeeNavItem[] = useMemo(
    () => [
      {
        href: "/employee/dashboard",
        label: t("admin_nav.dashboard"),
        icon: LayoutDashboard,
        keywords: ["inicio", "resumen", "panel", "home"],
      },
      {
        href: "/employee/dashboard/trips",
        label: t("admin_nav.trips"),
        icon: Plane,
        keywords: ["tours", "salidas", "destinos", "paquetes", "micros", "viajes", "clima"],
      },
      {
        href: "/employee/dashboard/reservations",
        label: t("admin_nav.reservations"),
        icon: Ticket,
        keywords: ["reservas", "ventas", "asientos", "butacas", "pagos", "cuotas"],
      },
      {
        href: "/employee/dashboard/passengers",
        label: t("admin_nav.passengers"),
        icon: Users,
        keywords: ["clientes", "dni", "familias", "viajeros", "jubilados"],
      },
      ...(moduleVisibility.flyers
        ? [
            {
              href: "/employee/dashboard/flyers",
              label: t("admin_nav.flyers", { defaultValue: "Flyers" }),
              icon: ImageIcon,
              keywords: ["folletos", "imagenes", "promos", "redes", "banners"],
            },
          ]
        : []),
      ...(visReady && visibility.communityEmployees && moduleVisibility.community
        ? [
            {
              href: "/employee/dashboard/community",
              label: "Comunidad",
              icon: MessageCircle,
              keywords: ["publicaciones", "posts", "novedades", "comentarios", "encuestas"],
            },
          ]
        : []),
      ...(visReady && visibility.benefitsEmployees && moduleVisibility.benefits
        ? [
            {
              href: "/employee/dashboard/benefits",
              label: "Beneficios",
              icon: Gift,
              keywords: ["cupones", "descuentos", "promociones", "codigos", "canjes"],
            },
          ]
        : []),
      ...(visReady && visibility.rafflesEmployees && moduleVisibility.raffles
        ? [
            {
              href: "/employee/dashboard/raffles",
              label: "Sorteos",
              icon: Trophy,
              keywords: ["sorteos", "rifas", "premios", "puntos", "ganadores"],
            },
          ]
        : []),
      {
        href: "/employee/dashboard/tickets",
        label: t("admin_nav.tickets"),
        icon: TicketCheck,
        keywords: ["pases", "qr", "embarque", "vouchers"],
      },
      ...(moduleVisibility.receipts
        ? [
            {
              href: "/employee/dashboard/receipts",
              label: t("admin_nav.receipts"),
              icon: Receipt,
              keywords: ["recibos", "comprobantes", "cobros", "pagos"],
            },
          ]
        : []),
      {
        href: "/employee/dashboard/settings",
        label: t("employee_nav.settings"),
        icon: Settings,
        keywords: ["configuracion", "perfil", "contraseña", "clave", "2fa", "seguridad", "cuenta"],
      },
    ],
    [
      t,
      visReady,
      visibility.communityEmployees,
      visibility.benefitsEmployees,
      visibility.rafflesEmployees,
      moduleVisibility,
    ]
  );

  const employeeShortcuts = useMemo(
    () =>
      buildEmployeeSectionShortcuts({
        perms: effectivePerms,
        devFlags: resolvedDevFlags,
      }),
    [effectivePerms, resolvedDevFlags]
  );

  const searchResults = useMemo(
    () => searchNavAndShortcuts(navItems, employeeShortcuts, navSearch),
    [navItems, employeeShortcuts, navSearch]
  );

  const filteredItems = searchResults.sections;
  const filteredShortcuts = searchResults.shortcuts;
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

  useEffect(() => {
    if (!loading && userRole !== "employee" && userRole !== "admin") {
      router.replace("/login");
    }
  }, [loading, userRole, router]);

  if (loading || (userRole !== "employee" && userRole !== "admin")) {
    return <div className="flex items-center justify-center min-h-screen">Cargando...</div>;
  }

  const handleLogout = async () => {
    await signOut(auth);
    localStorage.removeItem("ytl_auth_role");
    localStorage.removeItem("ytl_available_roles");
    window.dispatchEvent(new Event("storage"));
    router.push("/");
  };

  const renderNavRow = (item: EmployeeNavItem, keyPrefix: string) => (
    <SidebarMenuItem key={`${keyPrefix}-${item.href}`}>
      <SidebarMenuButton
        asChild
        isActive={effectivePathname === item.href}
        tooltip={item.label}
        className="h-8 text-[13px]"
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
    </SidebarMenuItem>
  );

  return (
    <ThemeProvider
      storageKey="ytl-theme-employee"
      attribute="class"
      defaultTheme="light"
      enableSystem={false}
    >
      <SidebarProvider defaultOpen={pathname === "/employee/dashboard"}>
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
              <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-2">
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
                  <SidebarMenu>
                    {navItems.map((item) => renderNavRow(item, "nav"))}
                  </SidebarMenu>
                )}
              </div>
              <SidebarFooter className="mt-auto border-t border-border/60 pt-2">
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      onClick={handleLogout}
                      tooltip={t("employee_nav.logout")}
                      className="h-8 text-[13px]"
                    >
                      <LogOut className="h-4 w-4 shrink-0" />
                      <span>{t("employee_nav.logout")}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarFooter>
            </SidebarContent>
          </Sidebar>
          <SidebarInset>
            <div className="sticky top-0 z-30 bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85">
              <header className="flex items-center justify-between h-14 sm:h-16 px-4 sm:px-6 border-b ytl-wco-panel-header">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <SidebarTrigger
                    className="h-9 w-9 shrink-0 border border-border/80 bg-background hover:bg-muted"
                    title="Mostrar / ocultar menú lateral (Ctrl+B)"
                    aria-label="Mostrar u ocultar menú lateral"
                  />
                  <h1 className="text-base sm:text-xl font-semibold truncate">{t("employee_panel")}</h1>
                  {userRole === "employee" && (
                    <span className="hidden sm:inline-flex items-center rounded px-2 py-0.5 text-[11px] font-semibold border bg-muted text-muted-foreground shrink-0">
                      {getEmployeeAccessLevelLabel(employeeTier)}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <OfflineStatusBar role="employee" />
                  <ValiLiveChatInbox role="employee" />
                  <StaffNotificationBell role="employee" />
                  <LanguageToggle />
                  <ThemeToggle />
                </div>
              </header>
            </div>
            <div className="flex-1 p-4 sm:p-6 min-w-0">
              <OfflineDashboardViewport
                scope="employee"
                offlinePath={offlinePath}
                mountedChildrenRoute={mountedChildrenRoute}
                nextPathname={pathname}
                onReturnHome={() => navigateOfflineSection("/employee/dashboard")}
              >
                {children}
              </OfflineDashboardViewport>
            </div>
          </SidebarInset>
        </div>
      </SidebarProvider>
    </ThemeProvider>
  );
}

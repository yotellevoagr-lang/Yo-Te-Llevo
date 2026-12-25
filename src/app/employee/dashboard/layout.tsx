"use client";

import { useEffect, useMemo } from "react";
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
import { useAuth } from "@/components/auth/auth-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { LanguageToggle } from "@/app/language-toggle";
import { useTranslation } from "react-i18next";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { ThemeToggle } from "@/app/theme-toggle";
import { StaffNotificationBell } from "@/components/notifications/staff-notification-bell";
import { OfflineStatusBar } from "@/components/admin/offline-status-bar";
import {
  OfflineDashboardViewport,
  useOfflineDashboardNavigation,
} from "@/components/admin/offline-section-shell";
import { useFeatureVisibility } from "@/hooks/use-feature-visibility";
import type { Employee } from "@/lib/types";
import {
  getEmployeeAccessLevel,
  getEmployeeAccessLevelLabel,
} from "@/lib/employee-permissions";

export default function EmployeeDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, userRole, loading } = useAuth();
  const { visibility } = useFeatureVisibility();
  const { t } = useTranslation();

  const employeeTier = getEmployeeAccessLevel(user as Employee | null);

  const {
    effectivePathname,
    offlinePath,
    mountedChildrenRoute,
    handleDashboardClickCapture,
    navigateOfflineSection,
  } = useOfflineDashboardNavigation("employee", pathname);

  const navItems = useMemo(
    () => [
      { href: "/employee/dashboard", label: t("admin_nav.dashboard"), icon: LayoutDashboard },
      { href: "/employee/dashboard/trips", label: t("admin_nav.trips"), icon: Plane },
      { href: "/employee/dashboard/reservations", label: t("admin_nav.reservations"), icon: Ticket },
      { href: "/employee/dashboard/passengers", label: t("admin_nav.passengers"), icon: Users },
      {
        href: "/employee/dashboard/flyers",
        label: t("admin_nav.flyers", { defaultValue: "Flyers" }),
        icon: ImageIcon,
      },
      ...(visibility.communityEmployees
        ? [{ href: "/employee/dashboard/community", label: "Comunidad", icon: MessageCircle }]
        : []),
      ...(visibility.benefitsEmployees
        ? [{ href: "/employee/dashboard/benefits", label: "Beneficios", icon: Gift }]
        : []),
      ...(visibility.rafflesEmployees
        ? [{ href: "/employee/dashboard/raffles", label: "Sorteos", icon: Trophy }]
        : []),
      { href: "/employee/dashboard/tickets", label: t("admin_nav.tickets"), icon: TicketCheck },
      { href: "/employee/dashboard/receipts", label: t("admin_nav.receipts"), icon: Receipt },
      { href: "/employee/dashboard/settings", label: t("employee_nav.settings"), icon: Settings },
    ],
    [
      t,
      visibility.communityEmployees,
      visibility.benefitsEmployees,
      visibility.rafflesEmployees,
    ]
  );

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

  return (
    <ThemeProvider
      storageKey="ytl-theme-employee"
      attribute="class"
      defaultTheme="light"
      enableSystem={false}
    >
      <SidebarProvider>
        <div
          className="flex min-h-screen w-full"
          onClickCapture={handleDashboardClickCapture}
        >
          <Sidebar>
            <SidebarContent className="bg-card flex flex-col">
              <SidebarHeader>
                <Logo />
              </SidebarHeader>
              <div className="flex-1 overflow-y-auto">
                <SidebarMenu>
                  {navItems.map((item) => (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        asChild
                        isActive={effectivePathname === item.href}
                        tooltip={item.label}
                      >
                        <Link href={item.href}>
                          <item.icon />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </div>
              <SidebarFooter className="mt-auto">
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton onClick={handleLogout} tooltip={t("employee_nav.logout")}>
                      <LogOut />
                      <span>{t("employee_nav.logout")}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarFooter>
            </SidebarContent>
          </Sidebar>
          <SidebarInset>
            <header className="flex items-center justify-between h-16 px-6 border-b bg-card ytl-wco-panel-header">
              <div className="flex items-center gap-3">
                <SidebarTrigger className="md:hidden" />
                <h1 className="text-xl font-semibold">{t("employee_panel")}</h1>
                {userRole === "employee" && (
                  <span className="hidden sm:inline-flex items-center rounded px-2 py-0.5 text-[11px] font-semibold border bg-muted text-muted-foreground">
                    {getEmployeeAccessLevelLabel(employeeTier)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <OfflineStatusBar role="employee" />
                <StaffNotificationBell role="employee" />
                <LanguageToggle />
                <ThemeToggle />
              </div>
            </header>
            <main className="flex-1 p-6 overflow-auto">
              <OfflineDashboardViewport
                scope="employee"
                offlinePath={offlinePath}
                mountedChildrenRoute={mountedChildrenRoute}
                nextPathname={pathname}
                onReturnHome={() => navigateOfflineSection("/employee/dashboard")}
              >
                {children}
              </OfflineDashboardViewport>
            </main>
          </SidebarInset>
        </div>
      </SidebarProvider>
    </ThemeProvider>
  );
}

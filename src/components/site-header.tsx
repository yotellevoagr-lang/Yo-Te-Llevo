"use client"

import Link from "next/link"
import React from "react"
import { Logo } from "./logo"
import { Button } from "@/components/ui/button"
import { Sheet, SheetTrigger, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { MenuIcon, LogInIcon, UserPlus, LogOut, Settings, LayoutDashboard, Shuffle, Plane, UserCog, Compass, MapPin, Globe, Gift, MessageCircle, Trophy, Power } from "lucide-react"
import { useAuth } from "./auth/auth-provider"
import { useRouter, usePathname } from "next/navigation"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar"
import { ThemeToggle } from "@/app/theme-toggle"
import { LanguageToggle } from "@/app/language-toggle"
import { useTranslation } from "react-i18next"
import { signOut } from "firebase/auth"
import { auth } from "@/lib/firebase"
import { cn } from "@/lib/utils"
import { ClientNotificationBell } from "@/components/notifications/client-notification-bell"
import { useFeatureVisibility } from "@/hooks/use-feature-visibility"
import { usePWAInstall } from "@/hooks/use-pwa-install"

export function SiteHeader() {
  const { user, userRole, availableRoles } = useAuth();
  const { visibility, ready: visReady } = useFeatureVisibility();
  const { mounted: pwaMounted, showDownloadSection, isStandalone, isDesktop } = usePWAInstall();
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useTranslation();
  const [isSheetOpen, setIsSheetOpen] = React.useState(false);
  const [isScrolled, setIsScrolled] = React.useState(false);
  const [overDarkSurface, setOverDarkSurface] = React.useState(false);

  const lastScrolledRef = React.useRef(false);
  const lastOverDarkRef = React.useRef(false);

  React.useEffect(() => {
    let rafId = 0;

    const evaluateHeaderSurface = () => {
      rafId = 0;
      const nextScrolled = window.scrollY > 18;
      if (nextScrolled !== lastScrolledRef.current) {
        lastScrolledRef.current = nextScrolled;
        setIsScrolled(nextScrolled);
      }
      const darkSections = document.querySelectorAll<HTMLElement>('[data-header-surface="dark"]');
      let overlapsDark = false;
      darkSections.forEach((section) => {
        const rect = section.getBoundingClientRect();
        // Header sits at top 0..68px; switch to dark smoked glass whenever a dark photographic surface sits behind it
        if (rect.top <= 54 && rect.bottom >= 22) {
          overlapsDark = true;
        }
      });
      if (overlapsDark !== lastOverDarkRef.current) {
        lastOverDarkRef.current = overlapsDark;
        setOverDarkSurface(overlapsDark);
      }
    };

    const scheduleEvaluate = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(evaluateHeaderSurface);
    };

    scheduleEvaluate();
    window.addEventListener("scroll", scheduleEvaluate, { passive: true });
    window.addEventListener("resize", scheduleEvaluate, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", scheduleEvaluate);
      window.removeEventListener("resize", scheduleEvaluate);
    };
  }, [pathname]);

  const isActiveLink = (href: string) => {
    if (!pathname) return false;
    if (href === "/") return pathname === "/";
    if (href === "/tours") return pathname.startsWith("/tours") || pathname.startsWith("/booking");
    return pathname.startsWith(href);
  };

  const handleLogout = async () => {
    await signOut(auth);
    localStorage.removeItem('ytl_auth_role');
    localStorage.removeItem('ytl_available_roles');
    window.dispatchEvent(new Event("storage"));
    router.push('/');
    setIsSheetOpen(false);
  }

  const handleNavigation = (path: string) => {
    router.push(path);
    setIsSheetOpen(false);
  }

  const navLinks = [
    { href: "/", label: t('nav.home') },
    { href: "/tours", label: t('nav.trips') },
    { href: "/flyers", label: t('nav.flyers') },
    ...(visReady && visibility.communityClients ? [{ href: "/community", label: "Comunidad" }] : []),
    ...(visReady && visibility.rafflesClients ? [{ href: "/raffles", label: "Sorteos" }] : []),
    ...(!pwaMounted || showDownloadSection ? [{ href: "/download", label: t('nav.download', { defaultValue: 'Descargar App' }) }] : []),
    { href: "/contact", label: t('nav.contact') },
  ]

  const categoryQuickLinks = [
    { href: "/tours?category=miniturismo", label: t('nav.miniturismo'), icon: Compass },
    { href: "/tours?category=nacional", label: t('nav.nacional'), icon: MapPin },
    { href: "/tours?category=internacional", label: t('nav.internacional'), icon: Globe },
  ]
  
  return (
    <header
      data-header-tone={overDarkSurface ? "dark-glass" : "light-glass"}
      className={cn(
        "sticky top-0 z-50 w-full border-b transition-all duration-300 ytl-wco-site-header",
        overDarkSurface
          ? "border-white/15 bg-slate-950/60 backdrop-blur-xl text-white shadow-sm"
          : isScrolled
            ? "border-border/80 bg-background/90 backdrop-blur-xl text-foreground shadow-sm"
            : "border-border/60 bg-background/85 backdrop-blur-xl text-foreground"
      )}
    >
      <div className="container flex items-center justify-between gap-3 md:gap-4 h-14 md:h-[68px] max-w-screen-2xl">
        <div className="flex items-center gap-6 min-w-0">
          <Logo inverted={overDarkSurface} />

          <nav className="hidden md:flex items-center gap-5 text-sm font-medium">
            {navLinks.map(({ href, label }) => {
              const active = isActiveLink(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    "group/nav relative py-2 transition-colors whitespace-nowrap shrink-0",
                    overDarkSurface
                      ? active
                        ? "text-white font-semibold"
                        : "text-white/85 hover:text-white"
                      : active
                        ? "text-primary font-semibold"
                        : "text-foreground/75 hover:text-foreground"
                  )}
                  prefetch={false}
                >
                  {label}
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute bottom-0 left-0 right-0 h-[2.5px] rounded-full origin-left transition-transform duration-300 ease-out",
                      overDarkSurface ? "bg-rose-400" : "bg-primary",
                      active ? "scale-x-100" : "scale-x-0 group-hover/nav:scale-x-100"
                    )}
                  />
                </Link>
              );
            })}

            <div
              className={cn(
                "hidden 2xl:flex items-center gap-4 pl-4 border-l text-xs",
                overDarkSurface
                  ? "border-white/20 text-white/80"
                  : "border-border/70 text-muted-foreground"
              )}
            >
              {categoryQuickLinks.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  prefetch={false}
                  className={cn(
                    "inline-flex items-center gap-1.5 transition-colors font-medium whitespace-nowrap shrink-0",
                    overDarkSurface ? "hover:text-white" : "hover:text-primary"
                  )}
                >
                  <Icon className={cn("w-3.5 h-3.5", overDarkSurface ? "text-rose-300" : "text-primary/80")} />
                  <span>{label}</span>
                </Link>
              ))}
            </div>
          </nav>
        </div>

        <div className="flex items-center justify-end gap-1.5 sm:gap-2">
          {/* Client Notifications Bell (visible on mobile & desktop) */}
          <ClientNotificationBell inverted={overDarkSurface} />

          {/* Mobile Menu */}
          <Sheet open={isSheetOpen} onOpenChange={setIsSheetOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={cn(
                  "md:hidden rounded-xl",
                  overDarkSurface && "text-white hover:text-white hover:bg-white/15"
                )}
                aria-label={t('nav.toggle_menu')}
              >
                <MenuIcon className="w-6 h-6" />
                <span className="sr-only">{t('nav.toggle_menu')}</span>
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[310px] sm:w-[360px] flex flex-col p-0">
              <SheetHeader className="p-5 border-b border-border/60">
                 <SheetTitle className="sr-only">{t('nav.main_menu')}</SheetTitle>
                 <Logo />
              </SheetHeader>
              <div className="flex-1 flex flex-col justify-between overflow-y-auto">
                <nav className="p-5 space-y-1.5">
                  {navLinks.map(({ href, label }) => {
                    const active = isActiveLink(href);
                    return (
                      <button
                        key={href}
                        onClick={() => handleNavigation(href)}
                        className={cn(
                          "w-full text-left block transition-colors px-3.5 py-2.5 rounded-xl text-base",
                          active
                            ? "bg-primary/10 text-primary font-semibold"
                            : "text-foreground/80 hover:text-primary hover:bg-muted/50 font-medium"
                        )}
                      >
                        {label}
                      </button>
                    );
                  })}

                  <div className="pt-3 pb-1">
                    <p className="px-3.5 pb-1.5 text-xs font-semibold text-muted-foreground">
                      {t('nav.explore_by_category')}
                    </p>
                    <div className="grid grid-cols-1 gap-1">
                      {categoryQuickLinks.map(({ href, label, icon: Icon }) => (
                        <button
                          key={href}
                          onClick={() => handleNavigation(href)}
                          className="w-full text-left flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-foreground/75 hover:text-primary hover:bg-muted/50 transition-colors"
                        >
                          <Icon className="w-4 h-4 text-primary" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  
                  {user && (
                    <>
                        <div className="w-full border-t border-border/60 my-3"></div>
                        <p className="text-xs font-semibold text-muted-foreground px-3.5 pb-1">{t('my_account')}</p>
                        {userRole === 'admin' && <button onClick={() => handleNavigation('/admin/dashboard')} className="w-full text-left flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-foreground hover:text-primary hover:bg-muted/50"><LayoutDashboard className="w-4 h-4 text-primary" />{t('admin_panel')}</button>}
                        {userRole === 'employee' && <button onClick={() => handleNavigation('/employee/dashboard')} className="w-full text-left flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-foreground hover:text-primary hover:bg-muted/50"><LayoutDashboard className="w-4 h-4 text-primary" />{t('employee_panel')}</button>}
                        <button onClick={() => handleNavigation('/profile')} className="w-full text-left flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-foreground hover:text-primary hover:bg-muted/50"><UserCog className="w-4 h-4 text-primary" />{t('my_profile')}</button>
                        <button onClick={() => handleNavigation('/profile/my-trips')} className="w-full text-left flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-foreground hover:text-primary hover:bg-muted/50"><Plane className="w-4 h-4 text-primary" />{t('my_trips')}</button>
                        {visReady && visibility.benefitsClients && (
                          <button onClick={() => handleNavigation('/profile/benefits')} className="w-full text-left flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-foreground hover:text-primary hover:bg-muted/50"><Gift className="w-4 h-4 text-primary" />Mis Beneficios</button>
                        )}
                        {visReady && visibility.communityClients && (
                          <button onClick={() => handleNavigation('/community')} className="w-full text-left flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-foreground hover:text-primary hover:bg-muted/50"><MessageCircle className="w-4 h-4 text-primary" />Comunidad</button>
                        )}
                        {visReady && visibility.rafflesClients && (
                          <button onClick={() => handleNavigation('/raffles')} className="w-full text-left flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-foreground hover:text-primary hover:bg-muted/50"><Trophy className="w-4 h-4 text-primary" />Sorteos</button>
                        )}
                        {availableRoles.length > 1 && (
                             <button onClick={() => handleNavigation('/login/select-role')} className="w-full text-left flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-foreground hover:text-primary hover:bg-muted/50"><Shuffle className="w-4 h-4 text-primary" />{t('nav.switch_panel')}</button>
                        )}
                    </>
                  )}
                   
                  <div className="w-full border-t border-border/60 my-3"></div>
                  <button onClick={() => handleNavigation('/settings')} className="w-full text-left flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-foreground hover:text-primary hover:bg-muted/50"><Settings className="w-4 h-4 text-primary" />{t('nav.settings')}</button>
                </nav>
                <div className="p-4 mt-auto space-y-4 border-t border-border/60 bg-muted/20">
                    <div className="flex justify-between items-center px-2">
                        <span className="text-xs font-medium text-muted-foreground">{t('nav.appearance_language')}</span>
                        <div className="flex gap-1">
                            <LanguageToggle />
                            <ThemeToggle />
                        </div>
                    </div>
                    {user ? (
                         <Button onClick={handleLogout} className="w-full rounded-xl" variant="outline">
                            <LogOut className="w-4 h-4 mr-2" />
                            {t('auth.logout')}
                         </Button>
                    ) : (
                        <div className="grid grid-cols-2 gap-2">
                            <Button asChild className="w-full rounded-xl" variant="outline">
                            <Link href="/login" onClick={() => setIsSheetOpen(false)}>
                                <LogInIcon className="w-4 h-4 mr-2" />
                                {t('auth.login')}
                            </Link>
                            </Button>
                            <Button asChild className="w-full rounded-xl">
                            <Link href="/login?mode=register" onClick={() => setIsSheetOpen(false)}>
                                <UserPlus className="w-4 h-4 mr-2" />
                                {t('auth.register')}
                            </Link>
                            </Button>
                        </div>
                    )}
                </div>
              </div>
            </SheetContent>
          </Sheet>
           
          {/* Desktop Menu */}
          <div className="hidden md:flex items-center gap-2">
            <LanguageToggle inverted={overDarkSurface} />
            <ThemeToggle inverted={overDarkSurface} />
            {pwaMounted && isStandalone && isDesktop && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => window.close()}
                title="Cerrar app"
                aria-label="Cerrar app"
                className={cn(
                  "rounded-xl transition-colors",
                  overDarkSurface
                    ? "text-white/85 hover:text-rose-200 hover:bg-rose-500/25"
                    : "text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                )}
              >
                <Power className="w-4 h-4" />
              </Button>
            )}
            {user ? (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          className={cn(
                            "relative h-9 w-9 rounded-full ring-2 transition-all ml-1",
                            overDarkSurface
                              ? "ring-white/40 hover:ring-white/75 hover:bg-white/15"
                              : "ring-primary/20 hover:ring-primary/50"
                          )}
                        >
                            <Avatar className="h-9 w-9">
                                <AvatarImage src={''} alt={(user as any).name || 'Usuario'} />
                                <AvatarFallback
                                  className={cn(
                                    "font-semibold",
                                    overDarkSurface
                                      ? "bg-primary text-primary-foreground"
                                      : "bg-primary/10 text-primary"
                                  )}
                                >
                                  {(user as any).name?.charAt(0) || 'U'}
                                </AvatarFallback>
                            </Avatar>
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-52 rounded-xl">
                        <DropdownMenuLabel>{t('my_account')}</DropdownMenuLabel>
                        <DropdownMenuSeparator/>
                        {userRole === 'admin' && <DropdownMenuItem asChild><Link href="/admin/dashboard"><LayoutDashboard className="mr-2 h-4 w-4"/>{t('admin_panel')}</Link></DropdownMenuItem>}
                        {userRole === 'employee' && <DropdownMenuItem asChild><Link href="/employee/dashboard"><LayoutDashboard className="mr-2 h-4 w-4"/>{t('employee_panel')}</Link></DropdownMenuItem>}
                        <DropdownMenuItem asChild>
                            <Link href="/profile"><UserCog className="mr-2 h-4 w-4"/>{t('my_profile')}</Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild>
                            <Link href="/settings"><Settings className="mr-2 h-4 w-4"/>{t('nav.settings')}</Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild>
                           <Link href="/profile/my-trips"><Plane className="mr-2 h-4 w-4"/>{t('my_trips')}</Link>
                        </DropdownMenuItem>
                        {visReady && visibility.benefitsClients && (
                          <DropdownMenuItem asChild>
                            <Link href="/profile/benefits"><Gift className="mr-2 h-4 w-4"/>Mis Beneficios</Link>
                          </DropdownMenuItem>
                        )}
                        {visReady && visibility.communityClients && (
                          <DropdownMenuItem asChild>
                            <Link href="/community"><MessageCircle className="mr-2 h-4 w-4"/>Comunidad</Link>
                          </DropdownMenuItem>
                        )}
                        {visReady && visibility.rafflesClients && (
                          <DropdownMenuItem asChild>
                            <Link href="/raffles"><Trophy className="mr-2 h-4 w-4"/>Sorteos</Link>
                          </DropdownMenuItem>
                        )}
                        {availableRoles.length > 1 && (
                            <DropdownMenuItem asChild>
                                <Link href="/login/select-role"><Shuffle className="mr-2 h-4 w-4"/>{t('nav.switch_panel')}</Link>
                            </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator/>
                        <DropdownMenuItem onClick={handleLogout} className="text-destructive">
                            <LogOut className="mr-2 h-4 w-4"/>
                            {t('auth.logout')}
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            ) : (
                <div className="flex items-center gap-2 ml-1">
                    <Button
                      asChild
                      variant="ghost"
                      size="sm"
                      className={cn(
                        "rounded-xl font-medium",
                        overDarkSurface && "text-white/95 hover:text-white hover:bg-white/15"
                      )}
                    >
                        <Link href="/login">
                        <LogInIcon className="w-4 h-4 mr-1.5" />
                        {t('auth.login')}
                        </Link>
                    </Button>
                    <Button asChild size="sm" className="rounded-xl font-semibold shadow-sm ytl-btn-shine">
                        <Link href="/login?mode=register">
                        <UserPlus className="w-4 h-4 mr-1.5" />
                        {t('auth.register')}
                        </Link>
                    </Button>
                </div>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}

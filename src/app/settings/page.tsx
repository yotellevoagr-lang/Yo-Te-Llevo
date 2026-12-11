"use client"

import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Bell, Palette, Languages, Loader2, MapPin, Sun, Moon } from "lucide-react";
import { ThemeToggle } from "@/app/theme-toggle";
import { LanguageToggle } from "@/app/language-toggle";
import { ThemeVariantGallery, useActiveThemeVariant } from "@/components/theme-variant-gallery";
import { useAuth } from "@/components/auth/auth-provider";
import { getToken } from "firebase/messaging";
import { messaging } from "@/lib/firebase";
import { saveDocument } from "@/lib/firestore-services";
import { LANGUAGE_STORAGE_KEY } from "@/components/i18n-provider";

export default function SettingsPage() {
    const { user } = useAuth();
    const { t, i18n } = useTranslation();
    const { activeVariant, applyVariant } = useActiveThemeVariant();
    const [notificationStatus, setNotificationStatus] = useState<NotificationPermission>("default");
    const [locationStatus, setLocationStatus] = useState<PermissionState>("prompt");
    const [isClient, setIsClient] = useState(false);

    const isEnglish = Boolean(i18n.language && i18n.language.startsWith("en"));

    useEffect(() => {
        setIsClient(true);
        if ("Notification" in window) {
            setNotificationStatus(Notification.permission);
        }
        if ("permissions" in navigator) {
            navigator.permissions.query({ name: 'geolocation' }).then(permissionStatus => {
                setLocationStatus(permissionStatus.state);
                permissionStatus.onchange = () => {
                    setLocationStatus(permissionStatus.state);
                };
            }).catch(() => {});
        }
    }, []);

    const handleNotificationToggle = async (checked: boolean) => {
        if (checked) {
            if (!messaging) return;
            try {
                const permission = await Notification.requestPermission();
                setNotificationStatus(permission);
                if (permission === 'granted') {
                    const currentToken = await getToken(messaging, { vapidKey: 'BMD30s-1GFp0f1nCqcFg4J9b139Nff2XgnJj34Sg0gEwIza_I9lQ4lMhA13h1UirYyagESpI52xH1WzmsC5Tey0' });
                    if (currentToken && user) {
                         await saveDocument('fcmTokens', { 
                            token: currentToken, 
                            createdAt: new Date(),
                            userId: user.id
                        }, currentToken);
                    }
                }
            } catch (error) {
                console.error('Error requesting notification permission:', error);
            }
        }
    };
    
    const handleLocationToggle = (checked: boolean) => {
        if (checked) {
            if ("geolocation" in navigator) {
                navigator.geolocation.getCurrentPosition(
                    () => { /* Success, state will update via onchange */ },
                    () => { /* Error, state will update via onchange */ }
                );
            }
        }
    };

    const handleLanguageSelect = (lng: "es" | "en") => {
        i18n.changeLanguage(lng);
        try {
            localStorage.setItem(LANGUAGE_STORAGE_KEY, lng);
        } catch {}
        if (typeof document !== "undefined") {
            document.documentElement.lang = lng;
        }
    };
    
    if (!isClient) {
        return <div className="flex items-center justify-center min-h-screen"><Loader2 className="w-8 h-8 animate-spin"/></div>
    }

    return (
        <div className="flex flex-col min-h-screen bg-muted/20">
            <SiteHeader />
            <main className="flex-1 py-10 md:py-16">
                <div className="container max-w-3xl">
                    <Card className="rounded-2xl border-border/80 shadow-sm">
                        <CardHeader className="pb-6 border-b border-border/60">
                            <CardTitle className="text-3xl font-headline">{t("settings_page.title")}</CardTitle>
                            <CardDescription>
                                {t("settings_page.subtitle")}
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6 pt-6">
                            {/* Appearance & Multi-Variant Themes */}
                            <div className="space-y-5 p-5 border border-border/80 rounded-2xl bg-background/50">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="space-y-1">
                                        <h3 className="font-semibold text-lg flex items-center gap-2">
                                            <Palette className="w-5 h-5 text-primary"/>
                                            {t("settings_page.appearance_title")}
                                        </h3>
                                        <p className="text-xs sm:text-sm text-muted-foreground">
                                            {t("settings_page.appearance_desc")}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={activeVariant === "light-classic" ? "default" : "outline"}
                                            onClick={() => applyVariant("light-classic")}
                                            className="rounded-xl gap-1.5"
                                        >
                                            <Sun className="w-4 h-4" />
                                            {t("theme.light")}
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={activeVariant === "dark-classic" ? "default" : "outline"}
                                            onClick={() => applyVariant("dark-classic")}
                                            className="rounded-xl gap-1.5"
                                        >
                                            <Moon className="w-4 h-4" />
                                            {t("theme.dark")}
                                        </Button>
                                        <ThemeToggle />
                                    </div>
                                </div>

                                <div className="pt-2 border-t border-border/60">
                                    <ThemeVariantGallery columns={3} />
                                </div>
                            </div>

                            {/* Language Selector */}
                            <div className="space-y-4 p-5 border border-border/80 rounded-2xl bg-background/50">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                    <div className="space-y-1">
                                        <h3 className="font-semibold text-lg flex items-center gap-2">
                                            <Languages className="w-5 h-5 text-primary"/>
                                            {t("settings_page.language_title")}
                                        </h3>
                                        <p className="text-xs sm:text-sm text-muted-foreground">
                                            {t("language.description")}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={!isEnglish ? "default" : "outline"}
                                            onClick={() => handleLanguageSelect("es")}
                                            className="rounded-xl"
                                        >
                                            Español
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={isEnglish ? "default" : "outline"}
                                            onClick={() => handleLanguageSelect("en")}
                                            className="rounded-xl"
                                        >
                                            English
                                        </Button>
                                        <LanguageToggle />
                                    </div>
                                </div>
                            </div>

                            {/* Notifications */}
                            <div className="space-y-4 p-5 border border-border/80 rounded-2xl bg-background/50">
                                <h3 className="font-semibold text-lg flex items-center gap-2">
                                    <Bell className="w-5 h-5 text-primary"/>
                                    {t("settings_page.notifications_title")}
                                </h3>
                                <div className="flex items-center justify-between gap-4">
                                    <Label htmlFor="notifications-switch" className="flex-1">
                                        {t("settings_page.notifications_label")}
                                    </Label>
                                    <Switch
                                        id="notifications-switch"
                                        checked={notificationStatus === 'granted'}
                                        onCheckedChange={handleNotificationToggle}
                                        disabled={notificationStatus === 'denied'}
                                    />
                                </div>
                                {notificationStatus === 'denied' && (
                                    <p className="text-xs text-destructive">
                                        {t("settings_page.notifications_blocked")}
                                    </p>
                                )}
                            </div>
                            
                            {/* Location */}
                            <div className="space-y-4 p-5 border border-border/80 rounded-2xl bg-background/50">
                                <h3 className="font-semibold text-lg flex items-center gap-2">
                                    <MapPin className="w-5 h-5 text-primary"/>
                                    {t("settings_page.location_title")}
                                </h3>
                                <div className="flex items-center justify-between gap-4">
                                    <Label htmlFor="location-switch" className="flex-1">
                                        {t("settings_page.location_label")}
                                    </Label>
                                    <Switch
                                        id="location-switch"
                                        checked={locationStatus === 'granted'}
                                        onCheckedChange={handleLocationToggle}
                                        disabled={locationStatus === 'denied'}
                                    />
                                </div>
                                {locationStatus === 'denied' && (
                                    <p className="text-xs text-destructive">
                                        {t("settings_page.location_blocked")}
                                    </p>
                                )}
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </main>
            <SiteFooter />
        </div>
    );
}

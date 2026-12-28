
"use client"

import { useState, useEffect, useMemo, useCallback } from "react"
import dynamic from "next/dynamic"
import { useNotificationHighlight, type NotificationTargetParams } from "@/hooks/use-notification-highlight"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { useToast } from "@/hooks/use-toast"
import { Settings as SettingsIcon, Bus, Trash2, Edit, PlusCircle, Ship, Plane, Save, Contact, Utensils, BedDouble, Folder, ShieldCheck, KeyRound, Mail, Eye, EyeOff, Image as ImageIcon, Globe, AppWindow, Loader2, Tag, Pin, AlignLeft, ChevronUp, ChevronDown, Type, Smile, Heading2, Shield, Copy, FileDown, AlertTriangle, Search, Sparkles, Megaphone, Sliders, PhoneCall, ExternalLink, MapPin, Check, ChevronsUpDown, Lock, Layers, Power, HardDriveDownload } from "lucide-react"
import type { CustomLayoutConfig, LayoutCategory, GeneralSettings, ContactSettings, Pension, RoomType, Employee, DomainSettings, BoardingPoint, Tour, GeoSettings, AboutUsBlock } from "@/lib/types"
import { VehicleMiniPreview } from "@/components/admin/vehicle-mini-preview"
import { analyzeVehicleLayout, cloneLayout, VEHICLE_SECTION_MAP } from "@/lib/vehicle-layout-utils"
import { updatePassword, updateEmail, reauthenticateWithCredential, EmailAuthProvider } from "firebase/auth"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
  DialogClose
} from "@/components/ui/dialog"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { useAuth } from "@/components/auth/auth-provider"
import { getAllFromCollection_client, getDocumentById, deleteDocument, saveDocument } from "@/lib/firestore-services"
import { getDisplayUrl } from "@/lib/utils"
import { Skeleton } from "@/components/ui/skeleton"
import { Separator } from "@/components/ui/separator"
import { Textarea } from "@/components/ui/textarea"
import { uploadFileToStorage, deleteFileFromStorage, isStorageUrl } from "@/lib/storage-service"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { normalizeDomainInput, computeCoverageAreaKm2 } from "@/lib/arca-utils"
import {
    BRAND_COLOR_PRESETS,
    SUGGESTED_TRAVEL_TAGS,
    ARGENTINA_PROVINCES,
    PENSION_PRESETS,
    ROOM_TYPE_PRESETS,
    buildQuickTransportTemplate,
    countLayoutCapacity,
} from "@/components/admin/settings/settings-extras"
import { recordSecurityEvent } from "@/lib/security-audit"

const LayoutEditor = dynamic(
    () => import("@/components/admin/layout-editor").then((m) => m.LayoutEditor),
    { ssr: false }
);
const VehicleLayoutEditor = dynamic(
    () => import("@/components/admin/vehicle-layout-editor").then((m) => m.VehicleLayoutEditor),
    { ssr: false }
);
const GeoSettingsCard = dynamic(
    () => import("@/components/admin/settings/geo-settings-card").then((m) => m.GeoSettingsCard),
    { ssr: false }
);
const RichTextEditor = dynamic(
    () => import("@/components/rich-text-editor").then((m) => m.RichTextEditor),
    { ssr: false }
);
const SecuritySettingsPanel = dynamic(
    () => import("@/components/admin/settings/security-settings-panel").then((m) => m.SecuritySettingsPanel),
    { ssr: false }
);
const FallbackCarouselManager = dynamic(
    () => import("@/components/admin/settings/fallback-carousel-manager").then((m) => m.FallbackCarouselManager),
    { ssr: false }
);
const OfflineDevicesPanel = dynamic(
    () => import("@/components/admin/settings/offline-devices-panel").then((m) => m.OfflineDevicesPanel),
    { ssr: false }
);
const AgencyOperationsPanel = dynamic(
    () => import("@/components/admin/settings/agency-operations-panel").then((m) => m.AgencyOperationsPanel),
    { ssr: false }
);
import { SecretDevTrigger } from "@/components/admin/settings/secret-dev-trigger"

const fileToDataUrl = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = error => reject(error);
        reader.readAsDataURL(file);
    });
};

function ChangeCredentialsDialog({ adminUser, onUpdate, isOpen, onOpenChange }: { adminUser: Employee | null, onUpdate: (user: Employee) => void, isOpen: boolean, onOpenChange: (open: boolean) => void }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [newEmail, setNewEmail] = useState(adminUser?.email || "");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();
  const { firebaseUser } = useAuth();
  
  useEffect(() => {
    if(isOpen) {
        setNewEmail(adminUser?.email || "");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
    }
  }, [isOpen, adminUser]);

  const handleSaveChanges = async () => {
    if (!firebaseUser || !firebaseUser.email) {
      toast({ title: "Error", description: "Usuario no autenticado correctamente.", variant: "destructive" });
      return;
    }
    
    setIsLoading(true);
    try {
        const credential = EmailAuthProvider.credential(firebaseUser.email, currentPassword);
        await reauthenticateWithCredential(firebaseUser, credential);

        if (newEmail && newEmail !== firebaseUser.email) {
            await updateEmail(firebaseUser, newEmail);
            await saveDocument('admin', { email: newEmail }, firebaseUser.uid);
            toast({ title: "Email actualizado", description: "Tu email de acceso ha sido cambiado." });
        }

        if (newPassword) {
            if (newPassword.length < 6) {
                toast({ title: "Error", description: "La nueva contraseña debe tener al menos 6 caracteres.", variant: "destructive" });
                setIsLoading(false);
                return;
            }
            if (newPassword !== confirmPassword) {
                toast({ title: "Error", description: "Las nuevas contraseñas no coinciden.", variant: "destructive" });
                setIsLoading(false);
                return;
            }
            await updatePassword(firebaseUser, newPassword);
            toast({ title: "Contraseña actualizada", description: "Tu contraseña ha sido cambiada exitosamente." });
        }
        
        const updatedAdminData = await getDocumentById<Employee>('admin', firebaseUser.uid);
        if (updatedAdminData) onUpdate(updatedAdminData);
        
        onOpenChange(false);

    } catch (error) {
        console.error(error);
        toast({ title: "Error de autenticación", description: "La contraseña actual es incorrecta o hubo otro problema.", variant: "destructive" });
    } finally {
        setIsLoading(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Cambiar Credenciales de Administrador</DialogTitle>
        <DialogDescription>
          Ingresa tu contraseña actual para poder cambiar tu email y/o contraseña.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4 py-4">
        <div className="space-y-2">
            <Label htmlFor="new-email">Correo Electrónico</Label>
            <Input id="new-email" type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="current-password">Contraseña Actual</Label>
          <div className="relative">
            <Input id="current-password" type={showPassword ? "text" : "password"} value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} />
            <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute inset-y-0 right-0 flex items-center pr-3 text-muted-foreground hover:text-foreground">
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="new-password">Nueva Contraseña (dejar en blanco para no cambiar)</Label>
          <Input id="new-password" type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm-password">Confirmar Nueva Contraseña</Label>
          <Input id="confirm-password" type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
        <Button onClick={handleSaveChanges} disabled={isLoading}>
            {isLoading && <Loader2 className="animate-spin mr-2" />}
            Guardar Cambios
        </Button>
      </DialogFooter>
    </DialogContent>
    </Dialog>
  )
}


export default function SettingsPage() {
    const { toast } = useToast();
    const { user, firebaseUser } = useAuth();
    const router = useRouter();

    const [isClient, setIsClient] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState<string | null>(null);
    
    const [logoFile, setLogoFile] = useState<File | null>(null);
    const [logoPreview, setLogoPreview] = useState<string | null>(null)
    const [pwaIconFile, setPwaIconFile] = useState<File | null>(null);
    const [pwaIconPreview, setPwaIconPreview] = useState<string | null>(null);
    const [pwaScreenshots, setPwaScreenshots] = useState<File[]>([]);
    const [existingPwaScreenshotUrls, setExistingPwaScreenshotUrls] = useState<string[]>([]);
    const [newPwaScreenshotPreviews, setNewPwaScreenshotPreviews] = useState<string[]>([]);


    const [layoutConfig, setLayoutConfig] = useState<Record<LayoutCategory, Record<string, CustomLayoutConfig>>>({ vehicles: {}, airplanes: {}, cruises: {} });
    const [generalSettings, setGeneralSettings] = useState<GeneralSettings>({ mainWhatsappNumber: "", calendarDownloadFolder: "Calendarios YO-TE-LLEVO", reportDownloadFolder: "Reportes Gen. YO-TE-LLEVO", availableTags: [] });
    const [contactSettings, setContactSettings] = useState<ContactSettings>({});
    const [domainSettings, setDomainSettings] = useState<DomainSettings>({ domains: [] });
    const [geoSettings, setGeoSettings] = useState<GeoSettings>({ latitude: -34.6037, longitude: -58.3816, radiusKm: 100 });
    const [newDomain, setNewDomain] = useState("");
    const [aboutUsMediaFile, setAboutUsMediaFile] = useState<File | null>(null);
    const [aboutUsMediaPreview, setAboutUsMediaPreview] = useState<{url: string, type: 'image' | 'video'} | null>(null);
    const [boardingPoints, setBoardingPoints] = useState<BoardingPoint[]>([]);
    const [initialBoardingPoints, setInitialBoardingPoints] = useState<BoardingPoint[]>([]);
    const [pensions, setPensions] = useState<Pension[]>([]);
    const [roomTypes, setRoomTypes] = useState<RoomType[]>([]);
    const [isEditorOpen, setIsEditorOpen] = useState(false);
    const [isCredentialsDialogOpen, setIsCredentialsDialogOpen] = useState(false);
    const [editingLayout, setEditingLayout] = useState<{ category: LayoutCategory, key: string | null } | null>(null);
    const [adminUser, setAdminUser] = useState<Employee | null>(null);
    const [travelTags, setTravelTags] = useState<string[]>([]);
    const [allTours, setAllTours] = useState<Tour[]>([]);
    const [pendingDeleteVehicle, setPendingDeleteVehicle] = useState<{ key: string; name: string } | null>(null);
    const [sectionFilter, setSectionFilter] = useState("");
    const [openAccordions, setOpenAccordions] = useState<string[]>([]);
    const [boardingSearch, setBoardingSearch] = useState("");
    const [vehicleSearch, setVehicleSearch] = useState("");

    const handleNotifTarget = useCallback((params: NotificationTargetParams) => {
        if (params.highlight === "sec-admin-2fa" || params.highlight === "sec-audit") {
            setSectionFilter("");
            setOpenAccordions((prev) => (prev.includes("security") ? prev : [...prev, "security"]));
            return;
        }
        if (params.highlight?.startsWith("settings:")) {
            const sectionKey = params.highlight.slice("settings:".length);
            if (sectionKey) {
                setSectionFilter("");
                setOpenAccordions((prev) => (prev.includes(sectionKey) ? prev : [...prev, sectionKey]));
            }
        }
    }, []);

    const notifTarget = useNotificationHighlight({
        ready: !isLoading,
        onTarget: handleNotifTarget,
    });

    const ALL_SECTION_VALUES = [
        "branding",
        "trips-carousel",
        "main-settings",
        "agency-ops",
        "contact",
        "security",
        "offline-devices",
        "geo",
        "tags",
        "domains",
        "boarding-points",
        "pensions",
        "room-types",
        "layout-vehicles",
        "layout-airplanes",
        "layout-cruises",
    ];

    const matchesSection = (keywords: string) => {
        if (!sectionFilter.trim()) return true;
        return keywords.toLowerCase().includes(sectionFilter.trim().toLowerCase());
    };

    const getNextLetterId = (lastId: string): string => {
        if (!lastId) return 'A';
        const len = lastId.length;
        let i = len - 1;
        const newId = lastId.split('');
        while (i >= 0) {
            if (newId[i] === 'Z') {
            newId[i] = 'A';
            i--;
            } else {
            newId[i] = String.fromCharCode(newId[i].charCodeAt(0) + 1);
            return newId.join('');
            }
        }
        return 'A' + newId.join('');
    }

    const fetchData = async () => {
        setIsLoading(true);
        try {
            if (user?.id) {
                const adminData = await getDocumentById<Employee>('admin', user.id, { forceRefresh: true });
                setAdminUser(adminData);
            }

            const [
                generalSettingsData,
                boardingPointsData,
                pensionsData,
                roomTypesData,
                layoutConfigData,
                domainSettingsData,
                geoSettingsData,
                toursData
            ] = await Promise.all([
                getDocumentById<GeneralSettings>('settings', 'general'),
                getAllFromCollection_client<BoardingPoint>('boarding_points'),
                getAllFromCollection_client<Pension>('pensions'),
                getAllFromCollection_client<RoomType>('room_types'),
                getDocumentById<any>('settings', 'layouts'),
                getDocumentById<DomainSettings>('settings', 'domains'),
                getDocumentById<GeoSettings>('settings', 'geo'),
                getAllFromCollection_client<Tour>('tours').catch(() => [] as Tour[])
            ]);

            setAllTours(toursData || []);

            if (generalSettingsData) {
                setGeneralSettings(generalSettingsData);
                if (generalSettingsData.contact) setContactSettings(generalSettingsData.contact);
                setLogoPreview(generalSettingsData.logoUrl || null);
                setAboutUsMediaPreview(generalSettingsData.aboutUsMedia || null);
                setTravelTags(generalSettingsData.availableTags || []);
            }
            
            setPwaIconPreview('/icons/icon-512x512.png?' + Date.now());
            
            try {
                const screenshotsResponse = await fetch('/api/pwa/screenshots');
                const screenshotsData = await screenshotsResponse.json();
                const screenshotUrls = screenshotsData.screenshots?.map((s: { src: string }) => s.src) || [];
                setExistingPwaScreenshotUrls(screenshotUrls);
            } catch (e) {
                console.warn('No se pudieron cargar las capturas existentes');
            }
            if (domainSettingsData) setDomainSettings(domainSettingsData);
            if (geoSettingsData) setGeoSettings(geoSettingsData);
            setBoardingPoints(boardingPointsData);
            setInitialBoardingPoints(boardingPointsData);
            setPensions(pensionsData);
            setRoomTypes(roomTypesData);
            if (layoutConfigData) setLayoutConfig(layoutConfigData);
        } catch (error) {
            console.error("Failed to fetch settings:", error);
            toast({ title: "Error", description: "No se pudieron cargar las configuraciones.", variant: "destructive"});
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        setIsClient(true);
        fetchData();
    }, [user, toast]);

    const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setLogoFile(file);
            const reader = new FileReader();
            reader.onloadend = () => setLogoPreview(reader.result as string);
            reader.readAsDataURL(file);
        }
    };

    const handlePwaIconFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setPwaIconFile(file);
            const reader = new FileReader();
            reader.onloadend = () => setPwaIconPreview(reader.result as string);
            reader.readAsDataURL(file);
        }
    };

    const handlePwaScreenshotsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (files) {
            const fileList = Array.from(files);
            setPwaScreenshots(fileList);
            setExistingPwaScreenshotUrls([]);
            setNewPwaScreenshotPreviews([]);
            
            fileList.forEach(file => {
                const reader = new FileReader();
                reader.onloadend = () => {
                    setNewPwaScreenshotPreviews(prev => [...prev, reader.result as string]);
                };
                reader.readAsDataURL(file);
            });
        }
    };
    
    const [removedStorageUrls, setRemovedStorageUrls] = useState<string[]>([]);
    
    const allPwaScreenshotPreviews = [...existingPwaScreenshotUrls, ...newPwaScreenshotPreviews];
    
    const removePwaScreenshot = (index: number) => {
        const existingCount = existingPwaScreenshotUrls.length;
        
        if (index < existingCount) {
            setExistingPwaScreenshotUrls(prev => prev.filter((_, i) => i !== index));
        } else {
            const newIndex = index - existingCount;
            setNewPwaScreenshotPreviews(prev => prev.filter((_, i) => i !== newIndex));
            setPwaScreenshots(prev => prev.filter((_, i) => i !== newIndex));
        }
    };

    const handleAboutUsMediaChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setAboutUsMediaFile(file);
            const fileType = file.type.startsWith('video/') ? 'video' : 'image';
            const reader = new FileReader();
            reader.onloadend = () => {
                setAboutUsMediaPreview({ url: reader.result as string, type: fileType });
            };
            reader.readAsDataURL(file);
        }
    };

    const handleGeneralSettingsChange = (field: keyof GeneralSettings, value: any) => {
        setGeneralSettings(prev => ({ ...prev, [field]: value }));
    }

    const handleAboutUsTextChange = (field: keyof NonNullable<GeneralSettings['aboutUsText']>, value: string) => {
        setGeneralSettings(prev => ({
            ...prev,
            aboutUsText: { ...prev.aboutUsText, [field]: value }
        }));
    }

    const addAboutUsBlock = (type: 'paragraph' | 'feature' | 'subtitle') => {
        const newBlock: AboutUsBlock = {
            id: Date.now().toString(),
            type,
            text: '',
            icon: type === 'feature' ? '✈' : undefined,
        };
        setGeneralSettings(prev => ({
            ...prev,
            aboutUsText: {
                ...prev.aboutUsText,
                blocks: [...(prev.aboutUsText?.blocks || []), newBlock],
            }
        }));
    };

    const updateAboutUsBlock = (id: string, field: keyof AboutUsBlock, value: string) => {
        setGeneralSettings(prev => ({
            ...prev,
            aboutUsText: {
                ...prev.aboutUsText,
                blocks: (prev.aboutUsText?.blocks || []).map(b =>
                    b.id === id ? { ...b, [field]: value } : b
                ),
            }
        }));
    };

    const removeAboutUsBlock = (id: string) => {
        setGeneralSettings(prev => ({
            ...prev,
            aboutUsText: {
                ...prev.aboutUsText,
                blocks: (prev.aboutUsText?.blocks || []).filter(b => b.id !== id),
            }
        }));
    };

    const moveAboutUsBlock = (id: string, direction: 'up' | 'down') => {
        setGeneralSettings(prev => {
            const blocks = [...(prev.aboutUsText?.blocks || [])];
            const index = blocks.findIndex(b => b.id === id);
            if (index === -1) return prev;
            const newIndex = direction === 'up' ? index - 1 : index + 1;
            if (newIndex < 0 || newIndex >= blocks.length) return prev;
            [blocks[index], blocks[newIndex]] = [blocks[newIndex], blocks[index]];
            return { ...prev, aboutUsText: { ...prev.aboutUsText, blocks } };
        });
    };

    const handleSaveAboutUsText = async () => {
        setIsSaving('about-us-text');
        try {
            const currentSettings = await getDocumentById<GeneralSettings>('settings', 'general') || {};
            await saveDocument('settings', { ...currentSettings, aboutUsText: generalSettings.aboutUsText }, 'general');
            window.dispatchEvent(new Event('storage'));
            toast({ title: "Texto guardado", description: "El texto de 'Sobre Nosotros' ha sido actualizado." });
        } catch (error) {
            toast({ title: "Error", description: "No se pudo guardar el texto.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    };

    const handleSaveThemeColors = async () => {
        setIsSaving('theme-colors');
        try {
            const currentSettings = await getDocumentById<GeneralSettings>('settings', 'general') || {};
            await saveDocument('settings', { ...currentSettings, themeColors: generalSettings.themeColors || {} }, 'general');
            localStorage.setItem('ytl_general_settings', JSON.stringify({ ...currentSettings, themeColors: generalSettings.themeColors || {} }));
            window.dispatchEvent(new Event('storage'));
            toast({ title: "Colores guardados", description: "El esquema de colores ha sido actualizado." });
        } catch {
            toast({ title: "Error", description: "No se pudo guardar los colores.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    };

    const handleSaveAboutUsStyle = async () => {
        setIsSaving('about-us-style');
        try {
            const currentSettings = await getDocumentById<GeneralSettings>('settings', 'general') || {};
            await saveDocument('settings', { ...currentSettings, aboutUsStyle: generalSettings.aboutUsStyle || {} }, 'general');
            window.dispatchEvent(new Event('storage'));
            toast({ title: "Estilo guardado", description: "El fondo de 'Sobre Nosotros' ha sido actualizado." });
        } catch {
            toast({ title: "Error", description: "No se pudo guardar el estilo.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    };

    const handleContactSettingsChange = (field: keyof ContactSettings, value: string) => {
        setContactSettings(prev => ({ ...prev, [field]: value }));
    }
    
    const handleSaveLogo = async () => {
        if (!logoFile) {
            toast({ title: "Sin cambios", description: "No se ha seleccionado un nuevo archivo de logo." });
            return;
        }
        setIsSaving('logo');
        let uploadedLogoUrl: string | null = null;
        try {
            const currentSettings = await getDocumentById<GeneralSettings>('settings', 'general');
            const previousLogoUrl = currentSettings?.logoUrl;
            
            uploadedLogoUrl = await uploadFileToStorage(logoFile, 'settings', 'logo');
            await saveDocument('settings', { logoUrl: uploadedLogoUrl }, 'general');
            
            if (previousLogoUrl && isStorageUrl(previousLogoUrl)) {
                const deleted = await deleteFileFromStorage(previousLogoUrl);
                if (!deleted) {
                    console.warn('No se pudo eliminar el logo anterior del Storage');
                }
            }
            setLogoPreview(uploadedLogoUrl);
            window.dispatchEvent(new Event('storage'));
            toast({ title: "Logo guardado", description: "El logo del sitio ha sido actualizado." });
            setLogoFile(null);
        } catch (error) {
            console.error("Error saving logo:", error);
            if (uploadedLogoUrl) {
                await deleteFileFromStorage(uploadedLogoUrl);
            }
            toast({ title: "Error", description: "No se pudo guardar el logo.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    };

    const handleSavePwaIcon = async () => {
        if (!pwaIconFile) {
            toast({ title: "Sin cambios", description: "No se ha seleccionado un nuevo archivo de ícono." });
            return;
        }
        setIsSaving('pwa-icon');
        try {
            const formData = new FormData();
            formData.append('icon', pwaIconFile);
            const idToken = firebaseUser ? await firebaseUser.getIdToken() : '';

            const response = await fetch('/api/pwa/icons', {
                method: 'POST',
                headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
                body: formData,
            });
            
            const result = await response.json();
            
            if (!response.ok) {
                throw new Error(result.error || 'Error al procesar el ícono');
            }
            
            setPwaIconPreview('/icons/icon-512x512.png?' + Date.now());
            toast({ title: "Íconos Generados", description: `Se generaron ${result.files?.length || 0} archivos de ícono en diferentes tamaños.` });
            setPwaIconFile(null);
        } catch (error) {
            console.error("Error saving PWA icon:", error);
            toast({ title: "Error", description: error instanceof Error ? error.message : "No se pudo guardar el ícono.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    };

    const handleSavePwaScreenshots = async () => {
        if (pwaScreenshots.length === 0 && allPwaScreenshotPreviews.length > 0) {
            toast({ title: "Sin cambios", description: "Selecciona nuevas capturas para reemplazar las existentes." });
            return;
        }

        setIsSaving('pwa-screenshots');
        try {
            const formData = new FormData();
            for (const screenshot of pwaScreenshots) {
                formData.append('screenshots', screenshot);
            }
            const idToken = firebaseUser ? await firebaseUser.getIdToken() : '';

            const response = await fetch('/api/pwa/screenshots', {
                method: 'POST',
                headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
                body: formData,
            });
            
            const result = await response.json();
            
            if (!response.ok) {
                throw new Error(result.error || 'Error al procesar las capturas');
            }
            
            const newUrls = result.screenshots?.map((s: { src: string }) => s.src) || [];
            setExistingPwaScreenshotUrls(newUrls);
            setNewPwaScreenshotPreviews([]);
            setPwaScreenshots([]);
            toast({ title: "Capturas guardadas", description: `Se guardaron ${result.screenshots?.length || 0} capturas de pantalla y se actualizó el manifest.` });
        } catch (error) {
            console.error("Error saving PWA screenshots:", error);
            toast({ title: "Error", description: error instanceof Error ? error.message : "No se pudieron guardar las capturas.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    };

    const handleSaveAboutUsMedia = async () => {
        if (!aboutUsMediaFile) {
             toast({ title: "Sin cambios", description: "No se ha seleccionado un nuevo archivo." });
            return;
        }
        setIsSaving('about-us');
        let uploadedMediaUrl: string | null = null;
        try {
            const currentSettings = await getDocumentById<GeneralSettings>('settings', 'general');
            const previousAboutUsUrl = currentSettings?.aboutUsMedia?.url;
            
            uploadedMediaUrl = await uploadFileToStorage(aboutUsMediaFile, 'settings', 'about-us');
            const mediaType = aboutUsMediaFile.type.startsWith('video') ? 'video' : 'image';
            const newAboutUsMedia = { url: uploadedMediaUrl, type: mediaType };

            await saveDocument('settings', { aboutUsMedia: newAboutUsMedia }, 'general');
            
            if (previousAboutUsUrl && isStorageUrl(previousAboutUsUrl)) {
                const deleted = await deleteFileFromStorage(previousAboutUsUrl);
                if (!deleted) {
                    console.warn('No se pudo eliminar el multimedia anterior del Storage');
                }
            }
            setAboutUsMediaPreview({ url: uploadedMediaUrl, type: mediaType as 'image' | 'video' });
            window.dispatchEvent(new Event('storage'));
            
            toast({ title: "Multimedia guardada", description: "La sección 'Sobre Nosotros' ha sido actualizada." });
            setAboutUsMediaFile(null);
        } catch (error) {
            console.error("Error saving about us media:", error);
            if (uploadedMediaUrl) {
                await deleteFileFromStorage(uploadedMediaUrl);
            }
            toast({ title: "Error", description: "No se pudo subir el archivo. Verifica tu conexión.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    };

    const handleSaveMainSettings = async () => {
        setIsSaving('main');
        try {
            const currentSettings = await getDocumentById<GeneralSettings>('settings', 'general') || {};
            const newSettings = { ...currentSettings, ...generalSettings };
            // Aseguramos que whatsappApiNumber se guarde si existe en el estado local
            if ((generalSettings as any).whatsappApiNumber !== undefined) {
                newSettings.whatsappApiNumber = (generalSettings as any).whatsappApiNumber;
            }
            await saveDocument('settings', newSettings, 'general');
            window.dispatchEvent(new Event('storage'));
            toast({ title: "Ajustes guardados", description: "Los ajustes generales han sido actualizados." });
        } catch (error) {
            toast({ title: "Error", description: "No se pudieron guardar los ajustes generales.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    };

    const handleToggleCustomPaymentParams = async (enabled: boolean) => {
        const updatedBookingDefaults = {
            ...(generalSettings.bookingDefaults || {}),
            customPaymentParamsEnabled: enabled,
        };
        const updatedGeneral = {
            ...generalSettings,
            bookingDefaults: updatedBookingDefaults,
        };
        setGeneralSettings(updatedGeneral);
        setIsSaving('payment-params-toggle');
        try {
            const currentSettings = await getDocumentById<GeneralSettings>('settings', 'general') || {};
            const newSettings: GeneralSettings = {
                ...currentSettings,
                ...updatedGeneral,
                bookingDefaults: {
                    ...(currentSettings.bookingDefaults || {}),
                    ...updatedBookingDefaults,
                },
            };
            await saveDocument('settings', newSettings, 'general');
            window.dispatchEvent(new Event('storage'));
            toast({
                title: enabled ? "Parámetros activados" : "Parámetros desactivados",
                description: enabled
                    ? "Los parámetros personalizados de reservas y pagos volvieron a estar visibles y activos."
                    : "Se ocultaron los parámetros personalizados; la página usará los valores normales de siempre.",
            });
        } catch (error) {
            toast({
                title: "Error",
                description: "No se pudo actualizar el estado de los parámetros.",
                variant: "destructive",
            });
        } finally {
            setIsSaving(null);
        }
    };

    const handleSaveContact = async () => {
        setIsSaving('contact');
        try {
            const currentSettings = await getDocumentById<GeneralSettings>('settings', 'general') || {};
            const newSettings = { ...currentSettings, contact: contactSettings };
            // Aseguramos que whatsappApiNumber se guarde si existe en el estado local
            if ((generalSettings as any).whatsappApiNumber !== undefined) {
                newSettings.whatsappApiNumber = (generalSettings as any).whatsappApiNumber;
            }
            await saveDocument('settings', newSettings, 'general');
            window.dispatchEvent(new Event('storage'));
            toast({ title: "Contacto guardado", description: "Los datos de contacto han sido actualizados." });
        } catch (error) {
            toast({ title: "Error", description: "No se pudieron guardar los datos de contacto.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    };
    
    const handleSaveGeo = async () => {
        setIsSaving('geo');
        try {
            await saveDocument('settings', geoSettings, 'geo');
            window.dispatchEvent(new Event('storage'));
            toast({ title: "Zona guardada", description: "La zona de servicio ha sido actualizada." });
        } catch (error) {
            toast({ title: "Error", description: "No se pudo guardar la zona geográfica.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    }
    
    const handleAddDomain = async () => {
        const normalized = normalizeDomainInput(newDomain);
        if (!normalized.valid) {
            toast({ title: "Dominio inválido", description: normalized.reason, variant: "destructive" });
            return;
        }
        if ((domainSettings.domains || []).includes(normalized.domain)) {
            toast({ title: "Dominio duplicado", description: "Ese dominio ya está registrado." });
            return;
        }
        setIsSaving('domains');
        try {
            const updatedDomains = [...(domainSettings.domains || []), normalized.domain];
            const nextSettings: DomainSettings = {
                ...domainSettings,
                domains: updatedDomains,
                primaryDomain: domainSettings.primaryDomain || normalized.domain,
            };
            await saveDocument('settings', nextSettings, 'domains');
            setDomainSettings(nextSettings);
            setNewDomain("");
            window.dispatchEvent(new Event('storage'));
            toast({ title: "Dominio agregado", description: normalized.domain });
        } catch (error) {
            toast({ title: "Error", description: "No se pudo agregar el dominio.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    }

    const handleSaveDomainOptions = async (next: DomainSettings) => {
        setIsSaving('domains');
        try {
            await saveDocument('settings', next, 'domains');
            setDomainSettings(next);
            window.dispatchEvent(new Event('storage'));
            toast({ title: "Configuración de dominios guardada" });
        } catch {
            toast({ title: "Error", description: "No se pudieron guardar las opciones de dominio.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    }

    const handleRemoveDomain = async (domainToRemove: string) => {
        setIsSaving('domains');
        try {
            const updatedDomains = (domainSettings.domains || []).filter(d => d !== domainToRemove);
            const nextSettings: DomainSettings = {
                ...domainSettings,
                domains: updatedDomains,
                primaryDomain: domainSettings.primaryDomain === domainToRemove ? (updatedDomains[0] || '') : domainSettings.primaryDomain,
            };
            await saveDocument('settings', nextSettings, 'domains');
            setDomainSettings(nextSettings);
            window.dispatchEvent(new Event('storage'));
            toast({ title: "Dominio eliminado", variant: "destructive" });
        } catch (error) {
            toast({ title: "Error", description: "No se pudo eliminar el dominio.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    }

    const handleSaveBrandingExtras = async () => {
        setIsSaving('branding-extras');
        try {
            const currentSettings = await getDocumentById<GeneralSettings>('settings', 'general') || {};
            const merged: GeneralSettings = {
                ...currentSettings,
                companySlogan: generalSettings.companySlogan,
                announcementBanner: generalSettings.announcementBanner,
                seo: generalSettings.seo,
            };
            await saveDocument('settings', merged, 'general');
            window.dispatchEvent(new Event('storage'));
            toast({ title: "Identidad y SEO guardados", description: "El slogan, banner y metadatos SEO fueron actualizados." });
        } catch {
            toast({ title: "Error", description: "No se pudo guardar la identidad y SEO.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    };

    const handleSaveSecurityPolicies = async (overridePolicies?: GeneralSettings["securityPolicies"]) => {
        setIsSaving('security-policies');
        try {
            const policiesToSave = overridePolicies ?? generalSettings.securityPolicies ?? {};
            const currentSettings = await getDocumentById<GeneralSettings>('settings', 'general') || {};
            const updatedSettings = { ...currentSettings, securityPolicies: policiesToSave };
            await saveDocument('settings', updatedSettings, 'general');
            try {
                localStorage.setItem("ytl_general_settings", JSON.stringify(updatedSettings));
            } catch {}
            await recordSecurityEvent({
                role: 'admin',
                actorId: adminUser?.id,
                actorName: adminUser?.name || 'Administrador',
                actorEmail: adminUser?.email,
                action: 'policy_updated',
                detail: 'Políticas de seguridad (Admin / Empleados / Clientes) actualizadas.',
                severity: 'info',
            });
            window.dispatchEvent(new Event('storage'));
            toast({ title: "Políticas de seguridad guardadas", description: "Los cambios de seguridad ya están vigentes." });
        } catch {
            toast({ title: "Error", description: "No se pudieron guardar las políticas de seguridad.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    };

    const handleCreateQuickTransport = async (category: LayoutCategory, presetId: string) => {
        const { key, config } = buildQuickTransportTemplate(category, presetId);
        let finalKey = key;
        let idx = 2;
        while (layoutConfig[category]?.[finalKey]) {
            finalKey = `${key}_${idx++}`;
        }
        const updated = {
            ...layoutConfig,
            [category]: {
                ...(layoutConfig[category] || {}),
                [finalKey]: config,
            },
        };
        await saveDocument('settings', updated, 'layouts');
        setLayoutConfig(updated);
        window.dispatchEvent(new Event('storage'));
        toast({ title: "Plantilla creada", description: `Se agregó "${config.name}".` });
    };

    const handleDuplicateTransportLayout = async (category: LayoutCategory, sourceKey: string) => {
        const source = layoutConfig[category]?.[sourceKey];
        if (!source) return;
        const candidateName = `${source.name} (Copia)`;
        const newKey = `${sourceKey}_copia_${Date.now().toString().slice(-4)}`;
        const cloned: CustomLayoutConfig = {
            name: candidateName,
            capacity: source.capacity,
            layout: cloneLayout(source.layout),
        };
        const updated = {
            ...layoutConfig,
            [category]: {
                ...(layoutConfig[category] || {}),
                [newKey]: cloned,
            },
        };
        await saveDocument('settings', updated, 'layouts');
        setLayoutConfig(updated);
        window.dispatchEvent(new Event('storage'));
        toast({ title: "Modelo duplicado", description: `Se creó "${candidateName}".` });
    };

    const handleEditLayout = (category: LayoutCategory, key: string) => {
        setEditingLayout({ category, key });
        setIsEditorOpen(true);
    };

    const handleAddNewLayout = (category: LayoutCategory) => {
        setEditingLayout({ category, key: null });
        setIsEditorOpen(true);
    };

    const activeTripsByVehicleKey = useMemo(() => {
        const map: Record<string, { id: string; destination: string }[]> = {};
        for (const tour of allTours) {
            const units = tour.transportUnits || [];
            for (const unit of units) {
                if (unit.category === 'vehicles' && unit.type) {
                    if (!map[unit.type]) map[unit.type] = [];
                    if (!map[unit.type].some(t => t.id === tour.id)) {
                        map[unit.type].push({ id: tour.id, destination: tour.destination || 'Viaje' });
                    }
                }
            }
        }
        return map;
    }, [allTours]);

    const handleDuplicateVehicleLayout = async (sourceKey: string) => {
        const source = layoutConfig.vehicles?.[sourceKey];
        if (!source) return;
        const baseName = `${source.name} (Copia)`;
        let candidateName = baseName;
        let suffix = 2;
        const existingKeys = new Set(Object.keys(layoutConfig.vehicles || {}));
        let newKey = candidateName.toLowerCase().replace(/\s+/g, '_');
        while (existingKeys.has(newKey)) {
            candidateName = `${source.name} (Copia ${suffix++})`;
            newKey = candidateName.toLowerCase().replace(/\s+/g, '_');
        }

        const clonedConfig: CustomLayoutConfig = {
            name: candidateName,
            capacity: source.capacity,
            layout: cloneLayout(source.layout),
        };

        const updatedConfig = {
            ...layoutConfig,
            vehicles: {
                ...(layoutConfig.vehicles || {}),
                [newKey]: clonedConfig,
            },
        };
        await saveDocument('settings', updatedConfig, 'layouts');
        setLayoutConfig(updatedConfig);
        window.dispatchEvent(new Event('storage'));
        toast({ title: "Vehículo duplicado", description: `Se creó "${candidateName}".` });
    };

    const handleDeleteLayout = async (category: LayoutCategory, keyToDelete: string) => {
      const newConfig = {...layoutConfig};
      if (newConfig[category]) {
        delete newConfig[category][keyToDelete];
        await saveDocument('settings', newConfig, 'layouts');
        setLayoutConfig(newConfig);
      }
      window.dispatchEvent(new Event('storage'));
      toast({ title: "Elemento Eliminado", description: "El tipo fue eliminado." });
    };

    const handleSaveLayout = async (originalKey: string | null, newConfigData: CustomLayoutConfig) => {
        if (!editingLayout?.category) return;
        const { category } = editingLayout;
        const newKey = newConfigData.name.toLowerCase().replace(/\s+/g, '_');
        
        const currentFullConfig = {...layoutConfig};
        if (!currentFullConfig[category]) currentFullConfig[category] = {};
        
        if (originalKey && originalKey !== newKey) {
            delete currentFullConfig[category][originalKey];
        }
        currentFullConfig[category][newKey] = newConfigData;
        
        await saveDocument('settings', currentFullConfig, 'layouts');
        setLayoutConfig(currentFullConfig);
        window.dispatchEvent(new Event('storage'));

        setIsEditorOpen(false);
        setEditingLayout(null);
        toast({ title: "¡Guardado!", description: `El layout "${newConfigData.name}" se ha guardado.` });
    };

    const handleAddBoardingPoint = () => {
        setBoardingPoints(prev => {
            const sorted = [...prev].sort((a, b) => a.id.length - b.id.length || a.id.localeCompare(b.id));
            const lastId = sorted.length > 0 ? sorted[sorted.length - 1].id : '';
            const newId = getNextLetterId(lastId);
            return [...prev, { id: newId, name: '', active: true, defaultTimeOffsetMinutes: 15 }];
        });
    };
    
    const handleBoardingPointChange = (idToUpdate: string, field: keyof BoardingPoint, value: any) => {
        setBoardingPoints(prev => {
            const isDuplicate = field === 'id' && prev.some(p => p.id === String(value).toUpperCase() && p.id !== idToUpdate);
            if (isDuplicate) {
                toast({ title: "ID Duplicado", description: "Este ID ya está en uso. Por favor, elige otro.", variant: "destructive" });
                return prev;
            }
            return prev.map(p =>
                p.id === idToUpdate
                    ? { ...p, [field]: field === 'id' ? String(value).toUpperCase() : value }
                    : p
            );
        });
    };

    const handleRemoveBoardingPoint = (id: string) => {
        setBoardingPoints(prev => prev.filter(p => p.id !== id));
    };
    
    const handleSaveBoardingPoints = async () => {
        setIsSaving('boarding');
        try {
            const currentPointsMap = new Map(boardingPoints.map(p => [p.id, p]));
            
            for (const initialPoint of initialBoardingPoints) {
                if (!currentPointsMap.has(initialPoint.id)) {
                    await deleteDocument('boarding_points', initialPoint.id);
                }
            }

            for (const point of boardingPoints) {
                if (point.name.trim()) {
                    const { id, ...rest } = point;
                    await saveDocument('boarding_points', rest, id);
                } else {
                    await deleteDocument('boarding_points', point.id);
                }
            }

            await fetchData();
            toast({ title: "Puntos de embarque guardados." });
        } catch (error) {
             toast({ title: "Error", description: "No se pudieron guardar los puntos de embarque.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    }

    const handleAddPension = async (preset?: Omit<Pension, 'id'>) => {
        await saveDocument('pensions', preset || { name: '', description: '', includedMeals: {}, surchargePerDay: 0 });
        await fetchData();
    }
    const handlePensionChange = (id: string, field: keyof Pension, value: any) => setPensions(prev => prev.map(p => p.id === id ? { ...p, [field]: value } : p));
    const handleRemovePension = async (id: string) => {
        await deleteDocument('pensions', id);
        await fetchData();
    }
    
    const handleSavePensions = async () => {
        setIsSaving('pensions');
        try {
            for(const pension of pensions) {
                if (pension.name.trim()) {
                    await saveDocument('pensions', pension, pension.id);
                } else {
                    await deleteDocument('pensions', pension.id);
                }
            }
            await fetchData();
            window.dispatchEvent(new Event('storage'));
            toast({ title: "Tipos de pensión guardados." });
        } catch (error) {
            toast({ title: "Error", description: "No se pudieron guardar los tipos de pensión.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    }

    const handleAddRoomType = async (preset?: Omit<RoomType, 'id'>) => {
        await saveDocument('room_types', preset || { name: '', capacity: 2, category: 'standard', surchargePercent: 0 });
        await fetchData();
    }
    const handleRoomTypeChange = (id: string, field: keyof RoomType, value: any) => setRoomTypes(prev => prev.map(rt => rt.id === id ? { ...rt, [field]: value } : rt));
    const handleRemoveRoomType = async (id: string) => {
        await deleteDocument('room_types', id);
        await fetchData();
    }
    
    const handleSaveRoomTypes = async () => {
        setIsSaving('rooms');
        try {
            for(const rt of roomTypes) {
                if (rt.name.trim()) {
                    await saveDocument('room_types', rt, rt.id);
                } else {
                    await deleteDocument('room_types', rt.id);
                }
            }
            await fetchData();
            window.dispatchEvent(new Event('storage'));
            toast({ title: "Tipos de habitación guardados." });
        } catch (error) {
            toast({ title: "Error", description: "No se pudieron guardar los tipos de habitación.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    }

    const sortedBoardingPoints = useMemo(() => {
        return [...boardingPoints].sort((a, b) => {
            if (a.id.length !== b.id.length) {
                return a.id.length - b.id.length;
            }
            return a.id.localeCompare(b.id);
        });
    }, [boardingPoints]);

    const layoutCategoryDetails = {
        vehicles: { icon: Bus, title: "Tipos de Vehículo" },
        airplanes: { icon: Plane, title: "Tipos de Avión" },
        cruises: { icon: Ship, title: "Tipos de Crucero" },
    }
    
    const handleAdminUserUpdate = (updatedUser: Employee) => setAdminUser(updatedUser);

    const handleTagChange = (index: number, value: string) => {
        const newTags = [...travelTags];
        newTags[index] = value;
        setTravelTags(newTags);
    }
    const handleAddTag = () => setTravelTags([...travelTags, ""]);
    
    const handleRemoveTag = async (index: number) => {
        const tagToRemove = travelTags[index];
        const newTags = travelTags.filter((_, i) => i !== index);
        setTravelTags(newTags);

        toast({
            title: `Etiqueta '${tagToRemove}' marcada para eliminar`,
            description: "Guarda los cambios para que la eliminación sea permanente y se actualice en todos los viajes.",
            variant: "default",
        });
    }

    const handleSaveTags = async () => {
        setIsSaving('tags');
        try {
            const originalTags = generalSettings.availableTags || [];
            const newUniqueTags = [...new Set(travelTags.map(t => t.trim()).filter(Boolean))];
            
            const deletedTags = originalTags.filter(t => !newUniqueTags.includes(t));

            if (deletedTags.length > 0) {
                const allTours = await getAllFromCollection_client<Tour>('tours');

                for (const tour of allTours) {
                    const tourHasDeletedTag = tour.tags?.some(tag => deletedTags.includes(tag));
                    if (tourHasDeletedTag) {
                        const updatedTourTags = (tour.tags || []).filter(tag => !deletedTags.includes(tag));
                        await saveDocument('tours', { ...tour, tags: updatedTourTags }, tour.id);
                    }
                }
                toast({ title: "Viajes actualizados", description: `Se eliminó la etiqueta de ${deletedTags.length} viaje(s).`});
            }

            const currentSettings = generalSettings || {};
            await saveDocument('settings', { ...currentSettings, availableTags: newUniqueTags }, 'general');
            
            setGeneralSettings(prev => ({...prev!, availableTags: newUniqueTags}));
            setTravelTags(newUniqueTags);
            
            window.dispatchEvent(new Event('storage'));
            toast({ title: "Etiquetas guardadas", description: "La lista de etiquetas ha sido actualizada." });
        } catch (error) {
            console.error("Error saving tags:", error);
            toast({ title: "Error", description: "No se pudieron guardar las etiquetas.", variant: "destructive" });
        } finally {
            setIsSaving(null);
        }
    }


    if (isLoading) {
        return <div className="flex justify-center items-center h-64"><Loader2 className="w-8 h-8 animate-spin" /></div>
    }

  return (
    <>
     {editingLayout?.category === 'vehicles' ? (
       <VehicleLayoutEditor
         isOpen={isEditorOpen}
         onOpenChange={setIsEditorOpen}
         onSave={handleSaveLayout}
         layoutKey={editingLayout.key}
         layoutConfig={editingLayout.key ? layoutConfig.vehicles?.[editingLayout.key] : undefined}
         activeTripsUsingLayout={editingLayout.key ? (activeTripsByVehicleKey[editingLayout.key] || []) : []}
       />
     ) : (
       <LayoutEditor
         isOpen={isEditorOpen}
         onOpenChange={setIsEditorOpen}
         onSave={handleSaveLayout}
         layoutKey={editingLayout?.key}
         category={editingLayout?.category}
         layoutConfig={editingLayout?.key && editingLayout?.category ? layoutConfig[editingLayout.category]?.[editingLayout.key] : undefined}
       />
     )}
    <div className="space-y-6">
        <Card>
            <CardHeader className="pb-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <CardTitle className="flex items-center gap-2"><SettingsIcon className="w-6 h-6 text-primary"/> Configuración del Sitio</CardTitle>
                        <CardDescription className="mt-1">Administra identidad visual, reglas operativas de reservas, contacto, seguridad, cobertura, catálogo y flota.</CardDescription>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
                        <div className="relative w-full sm:w-56">
                            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                            <Input
                                value={sectionFilter}
                                onChange={(e) => setSectionFilter(e.target.value)}
                                placeholder="Filtrar secciones..."
                                className="pl-9 h-9"
                            />
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-9 shrink-0 whitespace-nowrap"
                            onClick={() =>
                                setOpenAccordions((prev) =>
                                    prev.length === ALL_SECTION_VALUES.length ? [] : [...ALL_SECTION_VALUES]
                                )
                            }
                        >
                            <ChevronsUpDown className="w-4 h-4 mr-1.5" />
                            {openAccordions.length === ALL_SECTION_VALUES.length ? "Plegar todo" : "Expandir todo"}
                        </Button>
                    </div>
                </div>
            </CardHeader>
        </Card>

        <Accordion type="multiple" value={openAccordions} onValueChange={setOpenAccordions} className="w-full space-y-4">
            {matchesSection("branding apariencia logo pwa sobre nosotros colores banner seo slogan") && (
            <AccordionItem value="branding" data-notif-target="settings:branding" className="border-b-0">
                <Card>
                    <AccordionTrigger className="w-full px-6 text-left hover:no-underline">
                        <div className="flex items-center justify-between w-full pr-4 gap-2">
                            <span className="text-lg sm:text-xl font-semibold flex items-center gap-2.5">
                                <Sparkles className="w-5 h-5 text-primary shrink-0" /> Branding y Apariencia
                            </span>
                            <Badge variant="outline" className="hidden sm:inline-flex font-normal text-xs">
                                {generalSettings.announcementBanner?.enabled ? "Banner activo" : "Logo · Colores · SEO"}
                            </Badge>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="p-6 pt-2 space-y-6">
                        <div className="space-y-4">
                           <h3 className="font-semibold text-lg flex items-center gap-2"><ImageIcon className="w-5 h-5"/> Logo del Sitio Web</h3>
                            <Input id="logoFile" type="file" accept="image/png, image/jpeg, image/webp, image/gif" onChange={handleLogoFileChange} className="file:text-primary-foreground file:font-bold file:mr-4 file:px-4 file:py-2 file:rounded-full file:border-0 file:bg-primary hover:file:bg-primary/90"/>
                            {logoPreview && <div className="space-y-2"><Label>Vista previa del logo</Label><div className="flex items-center gap-4 p-4 border rounded-md bg-muted"><Image src={getDisplayUrl(logoPreview)} alt="Vista previa del Logo" width={64} height={64} className="rounded-full"/></div></div>}
                             <Button onClick={handleSaveLogo} disabled={isSaving === 'logo' || !logoFile}>{isSaving === 'logo' && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}Guardar Logo</Button>
                        </div>
                        <Separator/>
                        <div className="space-y-4">
                             <h3 className="font-semibold text-lg flex items-center gap-2"><AppWindow className="w-5 h-5"/> Ícono y Capturas de la App (PWA)</h3>
                            <p className="text-sm text-muted-foreground">Sube el ícono (512x512px) y capturas de pantalla (verticales) para la app instalable.</p>
                             <div className="space-y-2">
                                <Label htmlFor="pwaIconFile">Ícono de la App</Label>
                                <Input id="pwaIconFile" type="file" accept="image/png" onChange={handlePwaIconFileChange} className="file:text-primary-foreground file:font-bold file:mr-4 file:px-4 file:py-2 file:rounded-full file:border-0 file:bg-primary hover:file:bg-primary/90"/>
                                {pwaIconPreview && <div className="space-y-2"><Label>Vista previa del ícono</Label><div className="flex items-center gap-4 p-4 border rounded-md bg-muted"><Image src={getDisplayUrl(pwaIconPreview)} alt="Vista previa del ícono PWA" width={64} height={64} className="rounded-lg"/></div></div>}
                                <Button onClick={handleSavePwaIcon} disabled={isSaving === 'pwa-icon' || !pwaIconFile} className="mt-2">{isSaving === 'pwa-icon' && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}Guardar Ícono</Button>
                            </div>
                            <div className="space-y-2 pt-4">
                                <Label htmlFor="pwaScreenshots">Capturas de Pantalla de la App</Label>
                                <Input id="pwaScreenshots" type="file" accept="image/png, image/jpeg" multiple onChange={handlePwaScreenshotsChange} className="file:text-primary-foreground file:font-bold file:mr-4 file:px-4 file:py-2 file:rounded-full file:border-0 file:bg-primary hover:file:bg-primary/90"/>
                                {allPwaScreenshotPreviews.length > 0 && <div className="space-y-2"><Label>Vistas previas</Label><div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 p-4 border rounded-md bg-muted">{allPwaScreenshotPreviews.map((preview, index) => (<div key={index} className="relative group aspect-[9/16]"><Image src={getDisplayUrl(preview)} alt={`Captura ${index + 1}`} fill style={{objectFit: "cover"}} className="rounded-md"/><Button variant="destructive" size="icon" className="absolute top-1 right-1 h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => removePwaScreenshot(index)}><Trash2 className="w-4 h-4"/></Button></div>))}</div></div>}
                                <Button onClick={handleSavePwaScreenshots} disabled={isSaving === 'pwa-screenshots'} className="mt-2">{isSaving === 'pwa-screenshots' && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}Guardar Capturas</Button>
                            </div>
                        </div>
                        <Separator/>
                         <div className="space-y-4">
                            <h3 className="font-semibold text-lg flex items-center gap-2"><ImageIcon className="w-5 h-5"/> Imagen/Video 'Sobre Nosotros'</h3>
                            <p className="text-sm text-muted-foreground">Este contenido aparecerá en la sección "Sobre Nosotros" de la página de inicio.</p>
                            <Input id="aboutUsMedia" type="file" accept="image/*,video/*" onChange={handleAboutUsMediaChange} className="file:text-primary-foreground file:font-bold file:mr-4 file:px-4 file:py-2 file:rounded-full file:border-0 file:bg-primary hover:file:bg-primary/90"/>
                            {aboutUsMediaPreview && <div className="space-y-2"><Label>Vista previa</Label><div className="flex items-center justify-center p-4 border rounded-md bg-muted">{aboutUsMediaPreview.type === 'video' ? <video src={getDisplayUrl(aboutUsMediaPreview.url)} controls className="max-h-60 rounded-md" /> : <Image src={getDisplayUrl(aboutUsMediaPreview.url)} alt="Vista previa" width={300} height={200} className="rounded-md object-contain max-h-60"/>}</div></div>}
                            <Button onClick={handleSaveAboutUsMedia} disabled={isSaving === 'about-us' || !aboutUsMediaFile}>{isSaving === 'about-us' && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}Guardar Multimedia</Button>
                        </div>
                        <Separator/>
                        <div className="space-y-4">
                            <h3 className="font-semibold text-lg flex items-center gap-2"><AlignLeft className="w-5 h-5"/> Texto 'Sobre Nosotros'</h3>
                            <p className="text-sm text-muted-foreground">Editá el badge, título y el contenido libre (párrafos e íconos con texto). Podés agregar y reordenar bloques en cualquier orden.</p>
                            <div className="grid grid-cols-1 gap-4">
                                <div className="space-y-2">
                                    <Label>Etiqueta (Badge) — soporta negrita, subrayado y color</Label>
                                    <RichTextEditor
                                        value={generalSettings.aboutUsText?.badge || ''}
                                        onChange={val => handleAboutUsTextChange('badge', val)}
                                        placeholder="SOBRE NOSOTROS"
                                        minRows={1}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label>Título Principal — soporta negrita, subrayado y color</Label>
                                    <RichTextEditor
                                        value={generalSettings.aboutUsText?.title || ''}
                                        onChange={val => handleAboutUsTextChange('title', val)}
                                        placeholder="Viajes grupales, experiencias únicas"
                                        minRows={1}
                                    />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <Label className="text-sm font-semibold">Bloques de contenido</Label>
                                <p className="text-xs text-muted-foreground">Podés mezclar párrafos e ítems con ícono en el orden que quieras.</p>
                                {(generalSettings.aboutUsText?.blocks || []).length === 0 && (
                                    <div className="text-sm text-muted-foreground italic border rounded-md p-4 text-center">
                                        No hay bloques. Agregá uno abajo.
                                    </div>
                                )}
                                <div className="space-y-2">
                                    {(generalSettings.aboutUsText?.blocks || []).map((block, index, arr) => (
                                        <div key={block.id} className="border rounded-lg p-3 bg-muted/30 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                                                    block.type === 'paragraph' ? 'bg-blue-100 text-blue-700' :
                                                    block.type === 'subtitle' ? 'bg-purple-100 text-purple-700' :
                                                    'bg-amber-100 text-amber-700'
                                                }`}>
                                                    {block.type === 'paragraph' ? '¶ Párrafo' : block.type === 'subtitle' ? 'H Subtítulo' : '✦ Ícono + Texto'}
                                                </span>
                                                <div className="flex items-center gap-1">
                                                    <div className="flex items-center gap-1 mr-1" title="Color del bloque">
                                                        <label className="text-xs text-muted-foreground">Color:</label>
                                                        <input
                                                            type="color"
                                                            value={block.color || '#000000'}
                                                            onChange={e => updateAboutUsBlock(block.id, 'color', e.target.value)}
                                                            className="w-6 h-6 rounded cursor-pointer border border-input p-0.5 bg-transparent"
                                                            title="Color del bloque completo"
                                                        />
                                                        {block.color && (
                                                            <Button variant="ghost" size="sm" className="h-5 px-1 text-xs" onClick={() => updateAboutUsBlock(block.id, 'color', '')}>✕</Button>
                                                        )}
                                                    </div>
                                                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => moveAboutUsBlock(block.id, 'up')} disabled={index === 0}><ChevronUp className="w-4 h-4"/></Button>
                                                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => moveAboutUsBlock(block.id, 'down')} disabled={index === arr.length - 1}><ChevronDown className="w-4 h-4"/></Button>
                                                    <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => removeAboutUsBlock(block.id)}><Trash2 className="w-4 h-4"/></Button>
                                                </div>
                                            </div>
                                            {block.type === 'feature' && (
                                                <div className="flex items-start gap-2">
                                                    <div className="space-y-1 w-24 shrink-0">
                                                        <Label className="text-xs">Ícono (emoji)</Label>
                                                        <Input
                                                            className="text-center text-lg h-9"
                                                            value={block.icon || ''}
                                                            onChange={e => updateAboutUsBlock(block.id, 'icon', e.target.value)}
                                                            placeholder="✈"
                                                            maxLength={4}
                                                        />
                                                    </div>
                                                    <div className="flex-1 space-y-1">
                                                        <Label className="text-xs">Texto (opcional, soporta negrita/color)</Label>
                                                        <RichTextEditor
                                                            value={block.text}
                                                            onChange={val => updateAboutUsBlock(block.id, 'text', val)}
                                                            placeholder="Coordinación Permanente"
                                                            minRows={1}
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                            {(block.type === 'paragraph' || block.type === 'subtitle') && (
                                                <div className="space-y-1">
                                                    <Label className="text-xs">
                                                        {block.type === 'subtitle' ? 'Texto del subtítulo (soporta negrita/color)' : 'Texto del párrafo (soporta negrita/color)'}
                                                    </Label>
                                                    <RichTextEditor
                                                        value={block.text}
                                                        onChange={val => updateAboutUsBlock(block.id, 'text', val)}
                                                        placeholder={block.type === 'subtitle' ? 'Ej: Nuestra Misión' : 'Escribí el contenido del párrafo...'}
                                                        minRows={block.type === 'subtitle' ? 1 : 2}
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                                <div className="flex flex-wrap gap-2 pt-1">
                                    <Button variant="outline" size="sm" onClick={() => addAboutUsBlock('paragraph')}>
                                        <Type className="w-4 h-4 mr-2"/> Agregar párrafo
                                    </Button>
                                    <Button variant="outline" size="sm" onClick={() => addAboutUsBlock('subtitle')}>
                                        <Heading2 className="w-4 h-4 mr-2"/> Agregar subtítulo
                                    </Button>
                                    <Button variant="outline" size="sm" onClick={() => addAboutUsBlock('feature')}>
                                        <Smile className="w-4 h-4 mr-2"/> Agregar ícono + texto
                                    </Button>
                                </div>
                            </div>

                            <Button onClick={handleSaveAboutUsText} disabled={!!isSaving}>
                                {isSaving === 'about-us-text' && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                                Guardar Texto
                            </Button>
                        </div>
                        <Separator/>
                        <div className="space-y-4">
                            <h3 className="font-semibold text-lg flex items-center gap-2">🎨 Fondo de 'Sobre Nosotros'</h3>
                            <p className="text-sm text-muted-foreground">Personaliza el fondo de la sección "Sobre Nosotros" en la página de inicio.</p>
                            <div className="space-y-3">
                                <div className="space-y-2">
                                    <Label>Tipo de fondo</Label>
                                    <div className="flex flex-wrap gap-2">
                                        {(['none', 'color', 'gradient'] as const).map(type => (
                                            <Button
                                                key={type}
                                                variant={generalSettings.aboutUsStyle?.bgType === type || (!generalSettings.aboutUsStyle?.bgType && type === 'none') ? 'default' : 'outline'}
                                                size="sm"
                                                onClick={() => setGeneralSettings(prev => ({ ...prev, aboutUsStyle: { ...prev.aboutUsStyle, bgType: type } }))}
                                            >
                                                {type === 'none' ? 'Sin fondo' : type === 'color' ? 'Color sólido' : 'Gradiente'}
                                            </Button>
                                        ))}
                                    </div>
                                </div>
                                {(generalSettings.aboutUsStyle?.bgType === 'color' || generalSettings.aboutUsStyle?.bgType === 'gradient') && (
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                        <div className="space-y-1">
                                            <Label>{generalSettings.aboutUsStyle?.bgType === 'gradient' ? 'Color 1 (inicio)' : 'Color de fondo'}</Label>
                                            <div className="flex items-center gap-2">
                                                {generalSettings.aboutUsStyle?.bgColor && generalSettings.aboutUsStyle.bgColor !== 'transparent' ? (
                                                    <input
                                                        type="color"
                                                        value={generalSettings.aboutUsStyle?.bgColor || '#ffffff'}
                                                        onChange={e => setGeneralSettings(prev => ({ ...prev, aboutUsStyle: { ...prev.aboutUsStyle, bgColor: e.target.value } }))}
                                                        className="w-10 h-10 rounded cursor-pointer border border-input p-0.5 bg-transparent"
                                                    />
                                                ) : (
                                                    <div className="w-10 h-10 rounded border border-input flex items-center justify-center text-xs text-muted-foreground" style={{background:'repeating-linear-gradient(45deg,#ccc,#ccc 3px,#fff 3px,#fff 8px)'}}>∅</div>
                                                )}
                                                <div className="flex-1 flex flex-col gap-1">
                                                    <Input
                                                        value={generalSettings.aboutUsStyle?.bgColor || ''}
                                                        onChange={e => setGeneralSettings(prev => ({ ...prev, aboutUsStyle: { ...prev.aboutUsStyle, bgColor: e.target.value } }))}
                                                        placeholder="Sin color (transparente)"
                                                        className="font-mono text-sm"
                                                    />
                                                    {generalSettings.aboutUsStyle?.bgColor && generalSettings.aboutUsStyle.bgColor !== 'transparent' ? (
                                                        <Button variant="ghost" size="sm" className="h-5 px-1 text-xs self-start" onClick={() => setGeneralSettings(prev => ({ ...prev, aboutUsStyle: { ...prev.aboutUsStyle, bgColor: '' } }))}>✕ Sin color</Button>
                                                    ) : (
                                                        <Button variant="ghost" size="sm" className="h-5 px-1 text-xs self-start" onClick={() => setGeneralSettings(prev => ({ ...prev, aboutUsStyle: { ...prev.aboutUsStyle, bgColor: '#ffffff' } }))}>+ Agregar color</Button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        {generalSettings.aboutUsStyle?.bgType === 'gradient' && (
                                            <div className="space-y-1">
                                                <Label>Color 2 (medio, opcional)</Label>
                                                <div className="flex items-center gap-2">
                                                    <input
                                                        type="color"
                                                        value={generalSettings.aboutUsStyle?.bgColorMid || '#cccccc'}
                                                        onChange={e => setGeneralSettings(prev => ({ ...prev, aboutUsStyle: { ...prev.aboutUsStyle, bgColorMid: e.target.value } }))}
                                                        className="w-10 h-10 rounded cursor-pointer border border-input p-0.5 bg-transparent"
                                                    />
                                                    <div className="flex-1 flex flex-col gap-1">
                                                        <Input
                                                            value={generalSettings.aboutUsStyle?.bgColorMid || ''}
                                                            onChange={e => setGeneralSettings(prev => ({ ...prev, aboutUsStyle: { ...prev.aboutUsStyle, bgColorMid: e.target.value } }))}
                                                            placeholder="#cccccc"
                                                            className="font-mono text-sm"
                                                        />
                                                        {generalSettings.aboutUsStyle?.bgColorMid && (
                                                            <Button variant="ghost" size="sm" className="h-5 px-1 text-xs self-start" onClick={() => setGeneralSettings(prev => ({ ...prev, aboutUsStyle: { ...prev.aboutUsStyle, bgColorMid: '' } }))}>✕ Quitar</Button>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                        {generalSettings.aboutUsStyle?.bgType === 'gradient' && (
                                            <div className="space-y-1">
                                                <Label>Color 3 (final)</Label>
                                                <div className="flex items-center gap-2">
                                                    {generalSettings.aboutUsStyle?.bgColorTo && generalSettings.aboutUsStyle.bgColorTo !== 'transparent' ? (
                                                        <input
                                                            type="color"
                                                            value={generalSettings.aboutUsStyle?.bgColorTo || '#f0f0f0'}
                                                            onChange={e => setGeneralSettings(prev => ({ ...prev, aboutUsStyle: { ...prev.aboutUsStyle, bgColorTo: e.target.value } }))}
                                                            className="w-10 h-10 rounded cursor-pointer border border-input p-0.5 bg-transparent"
                                                        />
                                                    ) : (
                                                        <div className="w-10 h-10 rounded border border-input flex items-center justify-center text-xs text-muted-foreground" style={{background:'repeating-linear-gradient(45deg,#ccc,#ccc 3px,#fff 3px,#fff 8px)'}}>∅</div>
                                                    )}
                                                    <div className="flex-1 flex flex-col gap-1">
                                                        <Input
                                                            value={generalSettings.aboutUsStyle?.bgColorTo || ''}
                                                            onChange={e => setGeneralSettings(prev => ({ ...prev, aboutUsStyle: { ...prev.aboutUsStyle, bgColorTo: e.target.value } }))}
                                                            placeholder="Sin color (transparente)"
                                                            className="font-mono text-sm"
                                                        />
                                                        {generalSettings.aboutUsStyle?.bgColorTo && generalSettings.aboutUsStyle.bgColorTo !== 'transparent' ? (
                                                            <Button variant="ghost" size="sm" className="h-5 px-1 text-xs self-start" onClick={() => setGeneralSettings(prev => ({ ...prev, aboutUsStyle: { ...prev.aboutUsStyle, bgColorTo: '' } }))}>✕ Sin color</Button>
                                                        ) : (
                                                            <Button variant="ghost" size="sm" className="h-5 px-1 text-xs self-start" onClick={() => setGeneralSettings(prev => ({ ...prev, aboutUsStyle: { ...prev.aboutUsStyle, bgColorTo: '#f0f0f0' } }))}>+ Agregar color</Button>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                                {generalSettings.aboutUsStyle?.bgType === 'gradient' && (
                                    <div className="space-y-2">
                                        <Label>Dirección del gradiente</Label>
                                        <div className="flex flex-wrap gap-2">
                                            {[
                                                { value: 'to right', label: '→ Derecha' },
                                                { value: 'to left', label: '← Izquierda' },
                                                { value: 'to bottom', label: '↓ Abajo' },
                                                { value: 'to top', label: '↑ Arriba' },
                                                { value: 'to bottom right', label: '↘ Abajo-Der' },
                                                { value: 'to bottom left', label: '↙ Abajo-Izq' },
                                                { value: 'to top right', label: '↗ Arriba-Der' },
                                                { value: 'to top left', label: '↖ Arriba-Izq' },
                                            ].map(opt => (
                                                <Button
                                                    key={opt.value}
                                                    variant={generalSettings.aboutUsStyle?.bgDirection === opt.value ? 'default' : 'outline'}
                                                    size="sm"
                                                    onClick={() => setGeneralSettings(prev => ({ ...prev, aboutUsStyle: { ...prev.aboutUsStyle, bgDirection: opt.value } }))}
                                                >
                                                    {opt.label}
                                                </Button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                            <Button onClick={handleSaveAboutUsStyle} disabled={!!isSaving}>
                                {isSaving === 'about-us-style' && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                                Guardar Estilo de Fondo
                            </Button>
                        </div>
                        <Separator/>
                        <div className="space-y-4">
                            <h3 className="font-semibold text-lg flex items-center gap-2">🎨 Esquema de Colores</h3>
                            <p className="text-sm text-muted-foreground">
                                Personaliza el color principal del sitio web. Este color afecta botones, íconos, enlaces y más. Los cambios se aplican al instante en toda la app.
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label>Color principal (modo claro)</Label>
                                    <div className="flex items-center gap-3">
                                        <input
                                            type="color"
                                            value={generalSettings.themeColors?.primaryHex || '#e05580'}
                                            onChange={e => setGeneralSettings(prev => ({ ...prev, themeColors: { ...prev.themeColors, primaryHex: e.target.value } }))}
                                            className="w-12 h-12 rounded-lg cursor-pointer border border-input p-0.5 bg-transparent"
                                        />
                                        <div>
                                            <p className="text-xs text-muted-foreground mb-1">Vista previa:</p>
                                            <div className="flex gap-2">
                                                <div className="w-8 h-8 rounded-full shadow" style={{ backgroundColor: generalSettings.themeColors?.primaryHex || '#e05580' }}/>
                                                <div className="w-8 h-8 rounded" style={{ backgroundColor: generalSettings.themeColors?.primaryHex || '#e05580', opacity: 0.3 }}/>
                                            </div>
                                        </div>
                                    </div>
                                    <Input
                                        value={generalSettings.themeColors?.primaryHex || ''}
                                        onChange={e => setGeneralSettings(prev => ({ ...prev, themeColors: { ...prev.themeColors, primaryHex: e.target.value } }))}
                                        placeholder="#e05580"
                                        className="font-mono text-sm"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label>Color principal (modo oscuro, opcional)</Label>
                                    <div className="flex items-center gap-3">
                                        <input
                                            type="color"
                                            value={generalSettings.themeColors?.darkPrimaryHex || generalSettings.themeColors?.primaryHex || '#e05580'}
                                            onChange={e => setGeneralSettings(prev => ({ ...prev, themeColors: { ...prev.themeColors, darkPrimaryHex: e.target.value } }))}
                                            className="w-12 h-12 rounded-lg cursor-pointer border border-input p-0.5 bg-transparent"
                                        />
                                        <div>
                                            <p className="text-xs text-muted-foreground mb-1">Vista previa:</p>
                                            <div className="flex gap-2">
                                                <div className="w-8 h-8 rounded-full shadow border border-border" style={{ backgroundColor: generalSettings.themeColors?.darkPrimaryHex || generalSettings.themeColors?.primaryHex || '#e05580' }}/>
                                                <div className="w-8 h-8 rounded" style={{ backgroundColor: generalSettings.themeColors?.darkPrimaryHex || generalSettings.themeColors?.primaryHex || '#e05580', opacity: 0.3 }}/>
                                            </div>
                                        </div>
                                    </div>
                                    <Input
                                        value={generalSettings.themeColors?.darkPrimaryHex || ''}
                                        onChange={e => setGeneralSettings(prev => ({ ...prev, themeColors: { ...prev.themeColors, darkPrimaryHex: e.target.value } }))}
                                        placeholder="Igual al modo claro si está vacío"
                                        className="font-mono text-sm"
                                    />
                                </div>
                            </div>
                            <div className="space-y-2 pt-2">
                                <Label className="text-xs text-muted-foreground">Paletas rápidas de marca (1 clic)</Label>
                                <div className="flex flex-wrap gap-2">
                                    {BRAND_COLOR_PRESETS.map((preset) => (
                                        <Button
                                            key={preset.name}
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className="h-8 text-xs gap-2"
                                            onClick={() =>
                                                setGeneralSettings((prev) => ({
                                                    ...prev,
                                                    themeColors: {
                                                        primaryHex: preset.primaryHex,
                                                        darkPrimaryHex: preset.darkPrimaryHex,
                                                    },
                                                }))
                                            }
                                        >
                                            <span
                                                className="w-3.5 h-3.5 rounded-full border"
                                                style={{ backgroundColor: preset.primaryHex }}
                                            />
                                            {preset.name}
                                        </Button>
                                    ))}
                                </div>
                            </div>
                            <Button onClick={handleSaveThemeColors} disabled={!!isSaving}>
                                {isSaving === 'theme-colors' && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                                Guardar Colores
                            </Button>
                        </div>
                        <Separator />
                        <div className="space-y-4">
                            <h3 className="font-semibold text-lg flex items-center gap-2">
                                <Megaphone className="w-5 h-5 text-primary" /> Slogan, Banner de Anuncios y SEO
                            </h3>
                            <p className="text-sm text-muted-foreground">
                                Configurá un aviso promocional superior para todos los visitantes y los metadatos para buscadores y redes sociales.
                            </p>
                            <div className="space-y-3">
                                <div className="space-y-1.5">
                                    <Label>Slogan o bajada institucional</Label>
                                    <Input
                                        value={generalSettings.companySlogan || ""}
                                        onChange={(e) => handleGeneralSettingsChange("companySlogan", e.target.value)}
                                        placeholder="Ej: Viajes grupales seguros por toda Argentina"
                                    />
                                </div>
                                <div className="rounded-lg border p-4 space-y-3 bg-muted/20">
                                    <div className="flex items-center justify-between gap-2">
                                        <div>
                                            <p className="font-medium text-sm">Banner superior de anuncios</p>
                                            <p className="text-xs text-muted-foreground">Ideal para cuotas sin interés, preventas o avisos de último momento.</p>
                                        </div>
                                        <Switch
                                            checked={Boolean(generalSettings.announcementBanner?.enabled)}
                                            onCheckedChange={(v) =>
                                                setGeneralSettings((prev) => ({
                                                    ...prev,
                                                    announcementBanner: { ...prev.announcementBanner, enabled: v },
                                                }))
                                            }
                                        />
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div className="space-y-1">
                                            <Label className="text-xs">Texto del anuncio</Label>
                                            <Input
                                                value={generalSettings.announcementBanner?.text || ""}
                                                onChange={(e) =>
                                                    setGeneralSettings((prev) => ({
                                                        ...prev,
                                                        announcementBanner: { ...prev.announcementBanner, text: e.target.value },
                                                    }))
                                                }
                                                placeholder="¡Hasta 6 cuotas sin interés reservando esta semana!"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-xs">Enlace opcional</Label>
                                            <Input
                                                value={generalSettings.announcementBanner?.linkUrl || ""}
                                                onChange={(e) =>
                                                    setGeneralSettings((prev) => ({
                                                        ...prev,
                                                        announcementBanner: { ...prev.announcementBanner, linkUrl: e.target.value },
                                                    }))
                                                }
                                                placeholder="https://... o /tours"
                                            />
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <Label className="text-xs">Fondo:</Label>
                                            <input
                                                type="color"
                                                value={generalSettings.announcementBanner?.bgColor || "#e05580"}
                                                onChange={(e) =>
                                                    setGeneralSettings((prev) => ({
                                                        ...prev,
                                                        announcementBanner: { ...prev.announcementBanner, bgColor: e.target.value },
                                                    }))
                                                }
                                                className="w-8 h-8 rounded cursor-pointer border"
                                            />
                                            <Label className="text-xs ml-2">Texto:</Label>
                                            <input
                                                type="color"
                                                value={generalSettings.announcementBanner?.textColor || "#ffffff"}
                                                onChange={(e) =>
                                                    setGeneralSettings((prev) => ({
                                                        ...prev,
                                                        announcementBanner: { ...prev.announcementBanner, textColor: e.target.value },
                                                    }))
                                                }
                                                className="w-8 h-8 rounded cursor-pointer border"
                                            />
                                        </div>
                                    </div>
                                    {generalSettings.announcementBanner?.text && (
                                        <div
                                            className="rounded-md px-3 py-2 text-xs font-medium text-center"
                                            style={{
                                                backgroundColor: generalSettings.announcementBanner?.bgColor || "#e05580",
                                                color: generalSettings.announcementBanner?.textColor || "#ffffff",
                                            }}
                                        >
                                            Vista previa: {generalSettings.announcementBanner.text}
                                        </div>
                                    )}
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label>Título SEO (Google / WhatsApp)</Label>
                                        <Input
                                            value={generalSettings.seo?.metaTitle || ""}
                                            onChange={(e) =>
                                                setGeneralSettings((prev) => ({
                                                    ...prev,
                                                    seo: { ...prev.seo, metaTitle: e.target.value },
                                                }))
                                            }
                                            placeholder="Yo Te Llevo — Agencia de Viajes y Turismo"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Descripción SEO</Label>
                                        <Input
                                            value={generalSettings.seo?.metaDescription || ""}
                                            onChange={(e) =>
                                                setGeneralSettings((prev) => ({
                                                    ...prev,
                                                    seo: { ...prev.seo, metaDescription: e.target.value },
                                                }))
                                            }
                                            placeholder="Excursiones, escapadas y viajes grupales con salida garantizada."
                                        />
                                    </div>
                                </div>
                            </div>
                            <Button onClick={handleSaveBrandingExtras} disabled={!!isSaving}>
                                {isSaving === "branding-extras" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Guardar Identidad y SEO
                            </Button>
                        </div>
                    </AccordionContent>
                </Card>
            </AccordionItem>
            )}

            {matchesSection("ruleta imagenes carrusel viajes portada respaldo fotos sin viajes slideshow") && (
            <AccordionItem value="trips-carousel" data-notif-target="settings:trips-carousel" className="border-b-0">
                <Card>
                    <AccordionTrigger className="w-full px-6 text-left hover:no-underline">
                        <div className="flex items-center justify-between w-full pr-4 gap-2">
                            <span className="text-lg sm:text-xl font-semibold flex items-center gap-2.5">
                                <ImageIcon className="w-5 h-5 text-primary shrink-0" /> Ruleta de Imágenes de Viajes (Respaldo)
                            </span>
                            <span className="hidden sm:inline text-xs font-normal text-muted-foreground tabular-nums">
                                {(generalSettings.fallbackCarouselImages?.length || 0) > 0
                                    ? `${generalSettings.fallbackCarouselImages?.length} imagen${generalSettings.fallbackCarouselImages?.length === 1 ? "" : "es"} configurada${generalSettings.fallbackCarouselImages?.length === 1 ? "" : "s"}`
                                    : "Sin imágenes de respaldo"}
                            </span>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="p-6 pt-2">
                        <FallbackCarouselManager
                            initialImages={generalSettings.fallbackCarouselImages}
                            onSaved={(updatedSlides) =>
                                setGeneralSettings((prev) => ({
                                    ...prev,
                                    fallbackCarouselImages: updatedSlides,
                                }))
                            }
                        />
                    </AccordionContent>
                </Card>
            </AccordionItem>
            )}
            
            {matchesSection("ajustes generales whatsapp carpetas reservas cuotas sena mantenimiento politicas cancelacion") && (
            <AccordionItem value="main-settings" data-notif-target="settings:main-settings" className="border-b-0">
                <Card>
                    <AccordionTrigger className="w-full px-6 text-left hover:no-underline">
                        <div className="flex items-center justify-between w-full pr-4 gap-2">
                            <span className="text-lg sm:text-xl font-semibold flex items-center gap-2.5">
                                <Sliders className="w-5 h-5 text-primary shrink-0" /> Ajustes Generales y Reglas de Reserva
                            </span>
                            <Badge variant="outline" className="hidden sm:inline-flex font-normal text-xs">
                                {generalSettings.bookingDefaults?.customPaymentParamsEnabled === false
                                    ? "Estándar de la página"
                                    : `${generalSettings.bookingDefaults?.defaultCurrency || "ARS"} · Máx. ${generalSettings.bookingDefaults?.maxInstallments || 6} cuotas`}
                            </Badge>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="p-6 pt-2">
                        <div className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="main-whatsapp">Número de WhatsApp Principal (Ventas)</Label>
                                    <Input id="main-whatsapp" type="tel" placeholder="Ej: 5491122334455" value={generalSettings.mainWhatsappNumber || ''} onChange={(e) => handleGeneralSettingsChange('mainWhatsappNumber', e.target.value)} />
                                    <p className="text-xs text-muted-foreground">Este número se usará si un vendedor no tiene uno asignado.</p>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="whatsapp-api-number">Número WhatsApp API (Automatizaciones)</Label>
                                    <Input 
                                        id="whatsapp-api-number" 
                                        placeholder="Ej: 5491122334455" 
                                        value={generalSettings.whatsappApiNumber || ""} 
                                        onChange={e => handleGeneralSettingsChange('whatsappApiNumber', e.target.value)} 
                                    />
                                    <p className="text-xs text-muted-foreground">Número vinculado para respuestas automáticas y notificaciones.</p>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="calendar-folder" className="flex items-center gap-2"><Folder className="w-4 h-4"/> Nombre Carpeta Calendarios</Label>
                                    <Input id="calendar-folder" value={generalSettings.calendarDownloadFolder || ''} onChange={(e) => handleGeneralSettingsChange('calendarDownloadFolder', e.target.value)} />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="report-folder" className="flex items-center gap-2"><Folder className="w-4 h-4"/> Nombre Carpeta Reportes</Label>
                                    <Input id="report-folder" value={generalSettings.reportDownloadFolder || ''} onChange={(e) => handleGeneralSettingsChange('reportDownloadFolder', e.target.value)} />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="android-twa-url">URL Descarga App Android (TWA .apk)</Label>
                                    <Input
                                        id="android-twa-url"
                                        placeholder="/downloads/yo-te-llevo.apk"
                                        value={generalSettings.androidTwaDownloadUrl || ''}
                                        onChange={(e) => handleGeneralSettingsChange('androidTwaDownloadUrl', e.target.value)}
                                    />
                                    <p className="text-xs text-muted-foreground">Link directo al archivo .apk (ej: GitHub Releases o /downloads/yo-te-llevo.apk).</p>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="windows-desktop-url">URL Descarga App Windows PC (.exe)</Label>
                                    <Input
                                        id="windows-desktop-url"
                                        placeholder="/downloads/yo-te-llevo-setup.exe"
                                        value={generalSettings.windowsDesktopDownloadUrl || ''}
                                        onChange={(e) => handleGeneralSettingsChange('windowsDesktopDownloadUrl', e.target.value)}
                                    />
                                    <p className="text-xs text-muted-foreground">Link directo al instalador .exe (ej: GitHub Releases o /downloads/yo-te-llevo-setup.exe).</p>
                                </div>
                            </div>

                            <Separator />

                            <div className="space-y-3">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div>
                                        <h4 className="font-semibold text-sm">Parámetros predeterminados de Reservas y Pagos</h4>
                                        {generalSettings.bookingDefaults?.customPaymentParamsEnabled === false && (
                                            <p className="text-xs text-muted-foreground mt-0.5">
                                                Desactivado: la página usa su comportamiento y valores normales de siempre.
                                            </p>
                                        )}
                                    </div>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant={generalSettings.bookingDefaults?.customPaymentParamsEnabled === false ? "default" : "outline"}
                                        disabled={isSaving === 'payment-params-toggle'}
                                        onClick={() =>
                                            handleToggleCustomPaymentParams(
                                                generalSettings.bookingDefaults?.customPaymentParamsEnabled === false
                                            )
                                        }
                                        className="self-start sm:self-auto"
                                    >
                                        {isSaving === 'payment-params-toggle' ? (
                                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                            <Power className="mr-1.5 h-3.5 w-3.5" />
                                        )}
                                        {generalSettings.bookingDefaults?.customPaymentParamsEnabled === false
                                            ? "Activar"
                                            : "Desactivar"}
                                    </Button>
                                </div>
                                {generalSettings.bookingDefaults?.customPaymentParamsEnabled !== false && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                                    <div className="space-y-1.5">
                                        <Label className="text-xs">Moneda por defecto</Label>
                                        <Select
                                            value={generalSettings.bookingDefaults?.defaultCurrency || "ARS"}
                                            onValueChange={(v) =>
                                                setGeneralSettings((prev) => ({
                                                    ...prev,
                                                    bookingDefaults: { ...prev.bookingDefaults, defaultCurrency: v as "ARS" | "USD" },
                                                }))
                                            }
                                        >
                                            <SelectTrigger><SelectValue /></SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="ARS">ARS (Pesos)</SelectItem>
                                                <SelectItem value="USD">USD (Dólares)</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label className="text-xs">Seña mínima (%)</Label>
                                        <Input
                                            type="number"
                                            min={0}
                                            max={100}
                                            value={generalSettings.bookingDefaults?.defaultDepositPercent ?? 30}
                                            onChange={(e) =>
                                                setGeneralSettings((prev) => ({
                                                    ...prev,
                                                    bookingDefaults: { ...prev.bookingDefaults, defaultDepositPercent: parseInt(e.target.value, 10) || 0 },
                                                }))
                                            }
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label className="text-xs">Máximo de cuotas</Label>
                                        <Input
                                            type="number"
                                            min={1}
                                            max={24}
                                            value={generalSettings.bookingDefaults?.maxInstallments ?? 6}
                                            onChange={(e) =>
                                                setGeneralSettings((prev) => ({
                                                    ...prev,
                                                    bookingDefaults: { ...prev.bookingDefaults, maxInstallments: parseInt(e.target.value, 10) || 1 },
                                                }))
                                            }
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label className="text-xs">Retención sin seña (hs)</Label>
                                        <Input
                                            type="number"
                                            min={1}
                                            max={168}
                                            value={generalSettings.bookingDefaults?.reservationHoldHours ?? 48}
                                            onChange={(e) =>
                                                setGeneralSettings((prev) => ({
                                                    ...prev,
                                                    bookingDefaults: { ...prev.bookingDefaults, reservationHoldHours: parseInt(e.target.value, 10) || 24 },
                                                }))
                                            }
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label className="text-xs">Edad mín. sin adulto</Label>
                                        <Input
                                            type="number"
                                            min={14}
                                            max={25}
                                            value={generalSettings.bookingDefaults?.minAgeWithoutAdult ?? 18}
                                            onChange={(e) =>
                                                setGeneralSettings((prev) => ({
                                                    ...prev,
                                                    bookingDefaults: { ...prev.bookingDefaults, minAgeWithoutAdult: parseInt(e.target.value, 10) || 18 },
                                                }))
                                            }
                                        />
                                    </div>
                                </div>
                                )}
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                                    <div className="flex items-center justify-between border rounded-lg p-3">
                                        <div>
                                            <p className="text-sm font-medium">Compra directa web</p>
                                            <p className="text-xs text-muted-foreground">Habilita reservas desde la web pública.</p>
                                        </div>
                                        <Switch
                                            checked={generalSettings.bookingDefaults?.allowDirectBooking !== false}
                                            onCheckedChange={(v) =>
                                                setGeneralSettings((prev) => ({
                                                    ...prev,
                                                    bookingDefaults: { ...prev.bookingDefaults, allowDirectBooking: v },
                                                }))
                                            }
                                        />
                                    </div>
                                    <div className="flex items-center justify-between border rounded-lg p-3">
                                        <div>
                                            <p className="text-sm font-medium">DNI obligatorio</p>
                                            <p className="text-xs text-muted-foreground">Exige DNI válido para cada pasajero.</p>
                                        </div>
                                        <Switch
                                            checked={generalSettings.bookingDefaults?.requireDniForBooking !== false}
                                            onCheckedChange={(v) =>
                                                setGeneralSettings((prev) => ({
                                                    ...prev,
                                                    bookingDefaults: { ...prev.bookingDefaults, requireDniForBooking: v },
                                                }))
                                            }
                                        />
                                    </div>
                                    <div className="flex items-center justify-between border rounded-lg p-3">
                                        <div>
                                            <p className="text-sm font-medium">Modo mantenimiento</p>
                                            <p className="text-xs text-muted-foreground">Muestra aviso temporal al público.</p>
                                        </div>
                                        <Switch
                                            checked={Boolean(generalSettings.bookingDefaults?.maintenanceMode)}
                                            onCheckedChange={(v) =>
                                                setGeneralSettings((prev) => ({
                                                    ...prev,
                                                    bookingDefaults: { ...prev.bookingDefaults, maintenanceMode: v },
                                                }))
                                            }
                                        />
                                    </div>
                                </div>
                                {generalSettings.bookingDefaults?.maintenanceMode && (
                                    <Input
                                        value={generalSettings.bookingDefaults?.maintenanceMessage || ""}
                                        onChange={(e) =>
                                            setGeneralSettings((prev) => ({
                                                ...prev,
                                                bookingDefaults: { ...prev.bookingDefaults, maintenanceMessage: e.target.value },
                                            }))
                                        }
                                        placeholder="Mensaje de mantenimiento (Ej: Estamos actualizando las salidas de temporada...)"
                                    />
                                )}
                            </div>

                            <Separator />

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <Label>Plantilla de mensaje WhatsApp (Confirmación)</Label>
                                    <Textarea
                                        rows={3}
                                        value={generalSettings.bookingDefaults?.whatsappWelcomeTemplate || ""}
                                        onChange={(e) =>
                                            setGeneralSettings((prev) => ({
                                                ...prev,
                                                bookingDefaults: { ...prev.bookingDefaults, whatsappWelcomeTemplate: e.target.value },
                                            }))
                                        }
                                        placeholder="¡Hola {nombre}! Tu reserva para {destino} está registrada. Saldo pendiente: {saldo}."
                                    />
                                    <p className="text-xs text-muted-foreground">Variables disponibles: <code>{"{nombre}"}</code>, <code>{"{destino}"}</code>, <code>{"{saldo}"}</code>.</p>
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Política de cancelación por defecto (para nuevos viajes)</Label>
                                    <Textarea
                                        rows={3}
                                        value={generalSettings.cancellationPolicy || ""}
                                        onChange={(e) => handleGeneralSettingsChange("cancellationPolicy", e.target.value)}
                                        placeholder="Ej: Cancelaciones con más de 15 días de anticipación tienen reintegro del 80%..."
                                    />
                                </div>
                                <div className="space-y-1.5 md:col-span-2">
                                    <Label>Observaciones generales predeterminadas (vouchers y reservas)</Label>
                                    <Textarea
                                        rows={2}
                                        value={generalSettings.observations || ""}
                                        onChange={(e) => handleGeneralSettingsChange("observations", e.target.value)}
                                        placeholder="Ej: Presentarse 20 minutos antes del horario de salida con DNI físico vigente."
                                    />
                                </div>
                            </div>

                            <Button onClick={handleSaveMainSettings} disabled={!!isSaving}>
                                {isSaving === 'main' && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                                Guardar Ajustes Generales
                            </Button>
                        </div>
                    </AccordionContent>
                </Card>
            </AccordionItem>
            )}
            
            {matchesSection("contacto telefono direccion email instagram facebook tiktok youtube emergencias legajo evyt redes") && (
            <AccordionItem value="contact" data-notif-target="settings:contact" className="border-b-0">
                <Card>
                    <AccordionTrigger className="w-full px-6 text-left hover:no-underline">
                        <div className="flex items-center justify-between w-full pr-4 gap-2">
                            <span className="text-lg sm:text-xl font-semibold flex items-center gap-2.5">
                                <PhoneCall className="w-5 h-5 text-primary shrink-0" /> Datos de Contacto y Redes
                            </span>
                            <Badge variant="outline" className="hidden sm:inline-flex font-normal text-xs">
                                {contactSettings.legajoEvyt ? `EVyT ${contactSettings.legajoEvyt}` : contactSettings.phone || "Sin teléfono"}
                            </Badge>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="p-6 pt-2">
                        <p className="text-sm text-muted-foreground mb-4">Información institucional, emergencias en viaje y redes sociales mostradas en la web y comprobantes.</p>
                        <div className="space-y-4">
                             <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-1.5"><Label htmlFor="contact-address">Dirección Comercial</Label><Input id="contact-address" value={contactSettings.address || ''} onChange={(e) => handleContactSettingsChange('address', e.target.value)} placeholder="Calle Falsa 123, Ciudad"/></div>
                                <div className="space-y-1.5"><Label htmlFor="contact-addressLink">Enlace de Google Maps</Label><Input id="contact-addressLink" value={contactSettings.addressLink || ''} onChange={(e) => handleContactSettingsChange('addressLink', e.target.value)} placeholder="https://maps.google.com/..."/></div>
                                <div className="space-y-1.5"><Label htmlFor="contact-phone">Teléfono de Atención</Label><Input id="contact-phone" value={contactSettings.phone || ''} onChange={(e) => handleContactSettingsChange('phone', e.target.value)} placeholder="011-4567-8901"/></div>
                                <div className="space-y-1.5"><Label htmlFor="contact-emergency">Teléfono de Emergencias 24hs (en viaje)</Label><Input id="contact-emergency" value={contactSettings.emergencyPhone || ''} onChange={(e) => handleContactSettingsChange('emergencyPhone', e.target.value)} placeholder="+54 9 11 5555-0000"/></div>
                                <div className="space-y-1.5"><Label htmlFor="contact-email">Email Principal</Label><Input id="contact-email" type="email" value={contactSettings.email || ''} onChange={(e) => handleContactSettingsChange('email', e.target.value)} placeholder="contacto@empresa.com"/></div>
                                <div className="space-y-1.5"><Label htmlFor="contact-support-email">Email de Soporte / Postventa</Label><Input id="contact-support-email" type="email" value={contactSettings.supportEmail || ''} onChange={(e) => handleContactSettingsChange('supportEmail', e.target.value)} placeholder="soporte@empresa.com"/></div>
                                <div className="space-y-1.5"><Label htmlFor="contact-hours">Horario de Atención</Label><Input id="contact-hours" value={contactSettings.hours || ''} onChange={(e) => handleContactSettingsChange('hours', e.target.value)} placeholder="Lunes a Viernes de 9 a 18hs · Sábados 9 a 13hs"/></div>
                                <div className="space-y-1.5"><Label htmlFor="contact-evyt">Legajo EVyT / Registro Turismo</Label><Input id="contact-evyt" value={contactSettings.legajoEvyt || ''} onChange={(e) => handleContactSettingsChange('legajoEvyt', e.target.value)} placeholder="Ej: Legajo N° 18420"/></div>
                                <div className="space-y-1.5"><Label htmlFor="contact-website">Sitio Web Oficial</Label><Input id="contact-website" value={contactSettings.website || ''} onChange={(e) => handleContactSettingsChange('website', e.target.value)} placeholder="https://yotellevo.com.ar"/></div>
                                <div className="space-y-1.5"><Label htmlFor="contact-instagram">Instagram</Label><Input id="contact-instagram" value={contactSettings.instagram || ''} onChange={(e) => handleContactSettingsChange('instagram', e.target.value)} placeholder="https://instagram.com/usuario"/></div>
                                <div className="space-y-1.5"><Label htmlFor="contact-facebook">Facebook</Label><Input id="contact-facebook" value={contactSettings.facebook || ''} onChange={(e) => handleContactSettingsChange('facebook', e.target.value)} placeholder="https://facebook.com/usuario"/></div>
                                <div className="space-y-1.5"><Label htmlFor="contact-tiktok">TikTok</Label><Input id="contact-tiktok" value={contactSettings.tiktok || ''} onChange={(e) => handleContactSettingsChange('tiktok', e.target.value)} placeholder="https://tiktok.com/@usuario"/></div>
                                <div className="space-y-1.5"><Label htmlFor="contact-youtube">YouTube</Label><Input id="contact-youtube" value={contactSettings.youtube || ''} onChange={(e) => handleContactSettingsChange('youtube', e.target.value)} placeholder="https://youtube.com/@canal"/></div>
                                <div className="space-y-1.5"><Label htmlFor="contact-wa-channel">Canal / Comunidad de WhatsApp</Label><Input id="contact-wa-channel" value={contactSettings.whatsappChannel || ''} onChange={(e) => handleContactSettingsChange('whatsappChannel', e.target.value)} placeholder="https://whatsapp.com/channel/..."/></div>
                            </div>
                            <Button onClick={handleSaveContact} disabled={!!isSaving}>{isSaving === 'contact' && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}Guardar Contacto</Button>
                        </div>
                    </AccordionContent>
                </Card>
            </AccordionItem>
            )}
            
            {matchesSection("seguridad cuenta credenciales password contrasena sesion auditoria permisos 2fa empleados clientes pin bloqueo") && (
            <AccordionItem value="security" data-notif-target="settings:security" className="border-b-0">
                 <Card>
                    <AccordionTrigger className="w-full px-6 text-left hover:no-underline">
                        <div className="flex items-center justify-between w-full pr-4 gap-2">
                            <span className="text-lg sm:text-xl font-semibold flex items-center gap-2.5">
                                <Lock className="w-5 h-5 text-primary shrink-0" /> Seguridad de la Cuenta y Accesos
                            </span>
                            <div className="hidden sm:flex items-center gap-1.5">
                                {adminUser?.twoFactor?.enabled && (
                                    <Badge className="bg-emerald-600 hover:bg-emerald-700 text-xs">
                                        2FA Activo
                                    </Badge>
                                )}
                                <Badge variant="outline" className="font-normal text-xs">
                                    Admin · Empleados · Clientes
                                </Badge>
                            </div>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="p-6 pt-2">
                        <SecuritySettingsPanel
                            adminUser={adminUser}
                            onAdminUserUpdated={setAdminUser}
                            generalSettings={generalSettings}
                            setGeneralSettings={setGeneralSettings}
                            onOpenCredentialsDialog={() => setIsCredentialsDialogOpen(true)}
                            onSavePolicies={handleSaveSecurityPolicies}
                            isSaving={isSaving}
                            activeNotifHighlight={notifTarget.highlight}
                        />
                    </AccordionContent>
                 </Card>
            </AccordionItem>
            )}

            {matchesSection("modulos menu simple simplificar whatsapp plantillas mensajes recordatorio senas reservas pendientes alerta") && (
            <AccordionItem value="agency-ops" data-notif-target="settings:agency-ops" className="border-b-0">
                 <Card>
                    <AccordionTrigger className="w-full px-6 text-left hover:no-underline">
                        <div className="flex items-center justify-between w-full pr-4 gap-2">
                            <span className="text-lg sm:text-xl font-semibold flex items-center gap-2.5">
                                <Sliders className="w-5 h-5 text-primary shrink-0" /> Módulos, Plantillas WhatsApp y Alertas
                            </span>
                            <span className="hidden sm:inline text-xs text-muted-foreground font-normal">
                                Menú simple · Mensajes · Reservas sin seña
                            </span>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="p-6 pt-2">
                        <AgencyOperationsPanel
                            generalSettings={generalSettings}
                            onSettingsUpdated={(updated) => setGeneralSettings(updated)}
                        />
                    </AccordionContent>
                 </Card>
            </AccordionItem>
            )}

            {matchesSection("offline descargas dispositivos pc empresa empleados sincronizacion local respaldo sin internet") && (
            <AccordionItem value="offline-devices" data-notif-target="settings:offline-devices" className="border-b-0">
                 <Card>
                    <AccordionTrigger className="w-full px-6 text-left hover:no-underline">
                        <div className="flex items-center justify-between w-full pr-4 gap-2">
                            <span className="text-lg sm:text-xl font-semibold flex items-center gap-2.5">
                                <HardDriveDownload className="w-5 h-5 text-primary shrink-0" /> Modo Offline y PCs de Empresa
                            </span>
                            <div className="hidden sm:flex items-center gap-1.5">
                                {(generalSettings.offlineConfig?.authorizedDevices?.filter(d => d.allowedForEmployees && !d.revoked).length || 0) > 0 && (
                                    <Badge className="bg-emerald-600 hover:bg-emerald-700 text-xs">
                                        {generalSettings.offlineConfig?.authorizedDevices?.filter(d => d.allowedForEmployees && !d.revoked).length} PC autorizada
                                    </Badge>
                                )}
                                <Badge variant="outline" className="font-normal text-xs">
                                    Admin + PCs de Empresa
                                </Badge>
                            </div>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="p-6 pt-2">
                        <OfflineDevicesPanel />
                    </AccordionContent>
                 </Card>
            </AccordionItem>
            )}
            
            {matchesSection("zona geografica mapa cobertura radio provincias ubicacion") && (
            <AccordionItem value="geo" data-notif-target="settings:geo" className="border-b-0">
                 <Card>
                    <AccordionTrigger className="w-full px-6 text-left hover:no-underline">
                        <div className="flex items-center justify-between w-full pr-4 gap-2">
                            <span className="text-lg sm:text-xl font-semibold flex items-center gap-2.5">
                                <MapPin className="w-5 h-5 text-primary shrink-0" /> Zona Geográfica y Cobertura
                            </span>
                            <Badge variant="outline" className="hidden sm:inline-flex font-normal text-xs tabular-nums">
                                Radio {geoSettings.radiusKm} km · {computeCoverageAreaKm2(geoSettings.radiusKm).toLocaleString("es-AR")} km²
                            </Badge>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="p-6 pt-2 space-y-5">
                         <p className="text-sm text-muted-foreground">Define el centro, radio, provincias cubiertas y comportamiento cuando un pasajero intenta reservar desde fuera de tu zona.</p>
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                             <div className="space-y-1.5">
                                 <Label>Nombre de la zona operativa</Label>
                                 <Input
                                     value={geoSettings.zoneName || ""}
                                     onChange={(e) => setGeoSettings((prev) => ({ ...prev, zoneName: e.target.value }))}
                                     placeholder="Ej: AMBA y Corredor Zona Oeste"
                                 />
                             </div>
                             <div className="space-y-1.5">
                                 <Label>Accesos rápidos de radio</Label>
                                 <div className="flex flex-wrap gap-1.5">
                                     {[25, 50, 100, 250, 500].map((r) => (
                                         <Button
                                             key={r}
                                             type="button"
                                             size="sm"
                                             variant={geoSettings.radiusKm === r ? "default" : "outline"}
                                             onClick={() => setGeoSettings((prev) => ({ ...prev, radiusKm: r }))}
                                         >
                                             {r} km
                                         </Button>
                                     ))}
                                 </div>
                             </div>
                         </div>

                         {isClient ? (
                            <GeoSettingsCard settings={geoSettings} onSettingsChange={setGeoSettings}/>
                         ) : (
                            <div className="h-96 flex items-center justify-center bg-muted rounded-lg"><Loader2 className="w-8 h-8 animate-spin"/></div>
                         )}

                         <div className="space-y-2">
                             <Label className="text-xs">Provincias habilitadas para salidas / consultas</Label>
                             <div className="flex flex-wrap gap-1.5">
                                 {ARGENTINA_PROVINCES.map((prov) => {
                                     const selected = (geoSettings.coveredProvinces || []).includes(prov);
                                     return (
                                         <Button
                                             key={prov}
                                             type="button"
                                             size="sm"
                                             variant={selected ? "default" : "outline"}
                                             className="h-7 text-xs px-2.5"
                                             onClick={() =>
                                                 setGeoSettings((prev) => {
                                                     const cur = prev.coveredProvinces || [];
                                                     return {
                                                         ...prev,
                                                         coveredProvinces: selected ? cur.filter((p) => p !== prov) : [...cur, prov],
                                                     };
                                                 })
                                             }
                                         >
                                             {selected && <Check className="w-3 h-3 mr-1" />}
                                             {prov}
                                         </Button>
                                     );
                                 })}
                             </div>
                         </div>

                         <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                             <div className="flex items-center justify-between border rounded-lg p-3">
                                 <div>
                                     <p className="text-sm font-medium">Permitir consulta fuera de zona</p>
                                     <p className="text-xs text-muted-foreground">Deriva a WhatsApp en lugar de bloquear.</p>
                                 </div>
                                 <Switch
                                     checked={geoSettings.allowOutsideInquiry !== false}
                                     onCheckedChange={(v) => setGeoSettings((prev) => ({ ...prev, allowOutsideInquiry: v }))}
                                 />
                             </div>
                             <div className="flex items-center justify-between border rounded-lg p-3">
                                 <div>
                                     <p className="text-sm font-medium">Registrar solicitudes fuera de radio</p>
                                     <p className="text-xs text-muted-foreground">Guarda zonas con demanda para futuras salidas.</p>
                                 </div>
                                 <Switch
                                     checked={geoSettings.notifyOutOfRange !== false}
                                     onCheckedChange={(v) => setGeoSettings((prev) => ({ ...prev, notifyOutOfRange: v }))}
                                 />
                             </div>
                         </div>

                         <div className="space-y-1.5">
                             <Label>Mensaje personalizado para usuarios fuera de cobertura</Label>
                             <Input
                                 value={geoSettings.restrictedMessage || ""}
                                 onChange={(e) => setGeoSettings((prev) => ({ ...prev, restrictedMessage: e.target.value }))}
                                 placeholder="Aún no tenemos punto de ascenso en tu zona, pero escribinos por WhatsApp para coordinar."
                             />
                         </div>

                         <Button onClick={handleSaveGeo} disabled={isSaving === 'geo'}>
                             {isSaving === 'geo' && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                             Guardar Zona Geográfica
                         </Button>
                    </AccordionContent>
                 </Card>
            </AccordionItem>
            )}

            {matchesSection("etiquetas viajes tags categorias chips filtros") && (
            <AccordionItem value="tags" data-notif-target="settings:tags" className="border-b-0">
                <Card>
                    <AccordionTrigger className="w-full px-6 text-left hover:no-underline">
                        <div className="flex items-center justify-between w-full pr-4 gap-2">
                            <span className="text-lg sm:text-xl font-semibold flex items-center gap-2.5">
                                <Tag className="w-5 h-5 text-primary shrink-0" /> Etiquetas de Viajes
                            </span>
                            <Badge variant="outline" className="hidden sm:inline-flex font-normal text-xs">
                                {travelTags.filter(Boolean).length} etiqueta(s)
                            </Badge>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="p-6 pt-2 space-y-4">
                        <CardDescription>Gestioná las etiquetas temáticas, asignales color para destacarlas y agregá sugerencias con un clic.</CardDescription>
                        <div className="space-y-1.5">
                            <Label className="text-xs text-muted-foreground">Sugerencias rápidas de turismo</Label>
                            <div className="flex flex-wrap gap-1.5">
                                {SUGGESTED_TRAVEL_TAGS.filter((s) => !travelTags.includes(s)).map((sug) => (
                                    <Button
                                        key={sug}
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-7 text-xs"
                                        onClick={() => setTravelTags((prev) => [...prev, sug])}
                                    >
                                        + {sug}
                                    </Button>
                                ))}
                            </div>
                        </div>
                        <div className="space-y-2">
                            {travelTags.map((tag, index) => {
                                const usageCount = allTours.filter((t) => t.tags?.includes(tag)).length;
                                const meta = generalSettings.tagMetadata?.[tag] || {};
                                return (
                                    <div key={index} className="flex flex-wrap sm:flex-nowrap items-center gap-2 border rounded-lg p-2 bg-muted/20">
                                        <input
                                            type="color"
                                            value={meta.color || "#e05580"}
                                            onChange={(e) =>
                                                setGeneralSettings((prev) => ({
                                                    ...prev,
                                                    tagMetadata: {
                                                        ...(prev.tagMetadata || {}),
                                                        [tag]: { ...meta, color: e.target.value },
                                                    },
                                                }))
                                            }
                                            className="w-8 h-8 rounded border cursor-pointer shrink-0"
                                            title="Color de la etiqueta"
                                        />
                                        <Input
                                            value={tag}
                                            onChange={(e) => handleTagChange(index, e.target.value)}
                                            placeholder="Nombre de la etiqueta..."
                                            className="flex-1"
                                        />
                                        <Badge variant="secondary" className="text-xs shrink-0">
                                            {usageCount} viaje(s)
                                        </Badge>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={meta.featured ? "default" : "outline"}
                                            className="h-8 text-xs shrink-0"
                                            onClick={() =>
                                                setGeneralSettings((prev) => ({
                                                    ...prev,
                                                    tagMetadata: {
                                                        ...(prev.tagMetadata || {}),
                                                        [tag]: { ...meta, featured: !meta.featured },
                                                    },
                                                }))
                                            }
                                        >
                                            {meta.featured ? "Destacada" : "Normal"}
                                        </Button>
                                        <Button variant="ghost" size="icon" onClick={() => handleRemoveTag(index)}>
                                            <Trash2 className="w-4 h-4 text-destructive"/>
                                        </Button>
                                    </div>
                                );
                            })}
                        </div>
                        <div className="flex justify-between items-center pt-2 flex-wrap gap-2">
                            <Button variant="outline" onClick={handleAddTag}><PlusCircle className="mr-2 h-4 w-4"/> Añadir Etiqueta</Button>
                            <Button onClick={handleSaveTags} disabled={isSaving === 'tags'}>{isSaving === 'tags' && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}Guardar Etiquetas</Button>
                        </div>
                    </AccordionContent>
                </Card>
            </AccordionItem>
            )}

            {matchesSection("dominios personalizados dns https ssl web url") && (
            <AccordionItem value="domains" data-notif-target="settings:domains" className="border-b-0">
                <Card>
                    <AccordionTrigger className="w-full px-6 text-left hover:no-underline">
                        <div className="flex items-center justify-between w-full pr-4 gap-2">
                            <span className="text-lg sm:text-xl font-semibold flex items-center gap-2.5">
                                <Globe className="w-5 h-5 text-primary shrink-0" /> Dominios Personalizados y DNS
                            </span>
                            <Badge variant="outline" className="hidden sm:inline-flex font-normal text-xs">
                                {(domainSettings.domains || []).length} dominio(s)
                            </Badge>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="p-6 pt-2 space-y-4">
                        <CardDescription>Configurá los dominios conectados a tu sitio público, definí cuál es el principal y consultá los registros DNS necesarios.</CardDescription>
                         <div className="flex gap-2">
                            <Input placeholder="viajes.com.ar (limpia https:// automáticamente)" value={newDomain} onChange={(e) => setNewDomain(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleAddDomain()}/>
                            <Button onClick={handleAddDomain} disabled={isSaving === 'domains'}>{isSaving === 'domains' ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <PlusCircle className="mr-2 h-4 w-4"/>}Agregar</Button>
                        </div>
                        <div className="space-y-2">
                            {(domainSettings.domains || []).map(domain => {
                                const isPrimary = domainSettings.primaryDomain === domain;
                                return (
                                    <div key={domain} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 border rounded-lg bg-muted/40">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <p className="font-mono text-sm font-medium">{domain}</p>
                                            {isPrimary && <Badge variant="default" className="text-xs">Principal</Badge>}
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            {!isPrimary && (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-8 text-xs"
                                                    onClick={() => handleSaveDomainOptions({ ...domainSettings, primaryDomain: domain })}
                                                >
                                                    Marcar principal
                                                </Button>
                                            )}
                                            <a
                                                href={`https://${domain}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center justify-center h-8 w-8 rounded-md border hover:bg-muted"
                                                title="Abrir dominio"
                                            >
                                                <ExternalLink className="w-3.5 h-3.5" />
                                            </a>
                                            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleRemoveDomain(domain)} disabled={isSaving === 'domains'}>
                                                <Trash2 className="w-4 h-4 text-destructive"/>
                                            </Button>
                                        </div>
                                    </div>
                                );
                            })}
                             {(domainSettings.domains || []).length === 0 && <p className="text-sm text-muted-foreground text-center p-4 border rounded-lg border-dashed">No hay dominios personalizados configurados.</p>}
                        </div>

                        <div className="flex items-center justify-between border rounded-lg p-3">
                            <div>
                                <p className="text-sm font-medium">Forzar redirección HTTPS (SSL)</p>
                                <p className="text-xs text-muted-foreground">Asegura que todos los enlaces compartidos usen conexión cifrada.</p>
                            </div>
                            <Switch
                                checked={domainSettings.forceHttps !== false}
                                onCheckedChange={(v) => handleSaveDomainOptions({ ...domainSettings, forceHttps: v })}
                            />
                        </div>

                        <div className="rounded-lg border bg-muted/20 p-3.5 text-xs space-y-1.5">
                            <p className="font-semibold">Referencia de registros DNS en tu registrador (NIC.ar / Cloudflare / GoDaddy):</p>
                            <p className="text-muted-foreground">• Registro <code>A</code> en raíz (<code>@</code>) apuntando a la IP provista por Firebase Hosting / App Hosting.</p>
                            <p className="text-muted-foreground">• Registro <code>CNAME</code> para <code>www</code> apuntando a tu dominio principal.</p>
                        </div>
                    </AccordionContent>
                </Card>
            </AccordionItem>
            )}
            
            {matchesSection("puntos embarque paradas ascenso salida terminal horarios") && (
            <AccordionItem value="boarding-points" data-notif-target="settings:boarding-points" className="border-b-0">
                <Card>
                    <AccordionTrigger className="w-full px-6 text-left hover:no-underline">
                        <div className="flex items-center justify-between w-full pr-4 gap-2">
                            <span className="text-lg sm:text-xl font-semibold flex items-center gap-2.5">
                                <Pin className="w-5 h-5 text-primary shrink-0" /> Puntos de Embarque
                            </span>
                            <Badge variant="outline" className="hidden sm:inline-flex font-normal text-xs">
                                {boardingPoints.length} parada(s)
                            </Badge>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="p-6 pt-2 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <CardDescription>Gestioná paradas con dirección exacta, ciudad, referencia visual, enlace de Maps y anticipación sugerida.</CardDescription>
                            <Input
                                value={boardingSearch}
                                onChange={(e) => setBoardingSearch(e.target.value)}
                                placeholder="Buscar parada..."
                                className="sm:w-56 h-8 text-sm"
                            />
                        </div>
                        <div className="space-y-3">
                            {sortedBoardingPoints
                                .filter((p) =>
                                    !boardingSearch.trim() ||
                                    `${p.id} ${p.name} ${p.city || ""} ${p.address || ""}`
                                        .toLowerCase()
                                        .includes(boardingSearch.trim().toLowerCase())
                                )
                                .map((point) => (
                                <div key={point.id} className="border rounded-lg p-3.5 space-y-2.5 bg-muted/20">
                                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                                         <Input
                                            value={point.id}
                                            onChange={(e) => handleBoardingPointChange(point.id, 'id', e.target.value)}
                                            className="w-20 font-mono uppercase"
                                            placeholder="ID"
                                        />
                                        <Input 
                                            value={point.name} 
                                            onChange={(e) => handleBoardingPointChange(point.id, 'name', e.target.value)} 
                                            placeholder="Nombre de la parada (Ej: Terminal Retiro)"
                                            className="flex-1"
                                        />
                                        <div className="flex items-center gap-1.5 px-2">
                                            <Switch
                                                checked={point.active !== false}
                                                onCheckedChange={(v) => handleBoardingPointChange(point.id, 'active', v)}
                                            />
                                            <span className="text-xs text-muted-foreground">{point.active !== false ? "Activa" : "Pausada"}</span>
                                        </div>
                                        <Button variant="ghost" size="icon" onClick={() => handleRemoveBoardingPoint(point.id)}><Trash2 className="w-4 h-4 text-destructive"/></Button>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                        <Input
                                            value={point.city || ""}
                                            onChange={(e) => handleBoardingPointChange(point.id, 'city', e.target.value)}
                                            placeholder="Ciudad / Localidad"
                                            className="h-8 text-xs"
                                        />
                                        <Input
                                            value={point.address || ""}
                                            onChange={(e) => handleBoardingPointChange(point.id, 'address', e.target.value)}
                                            placeholder="Dirección exacta"
                                            className="h-8 text-xs"
                                        />
                                        <Input
                                            value={point.reference || ""}
                                            onChange={(e) => handleBoardingPointChange(point.id, 'reference', e.target.value)}
                                            placeholder="Referencia (Ej: YPF / Dársena 12)"
                                            className="h-8 text-xs"
                                        />
                                        <Input
                                            type="number"
                                            min={0}
                                            value={point.defaultTimeOffsetMinutes ?? ""}
                                            onChange={(e) => handleBoardingPointChange(point.id, 'defaultTimeOffsetMinutes', parseInt(e.target.value, 10) || 0)}
                                            placeholder="Anticipación (min)"
                                            className="h-8 text-xs"
                                        />
                                    </div>
                                    <Input
                                        value={point.mapsUrl || ""}
                                        onChange={(e) => handleBoardingPointChange(point.id, 'mapsUrl', e.target.value)}
                                        placeholder="Enlace de Google Maps de la parada (opcional)"
                                        className="h-8 text-xs"
                                    />
                                </div>
                            ))}
                        </div>
                        <div className="flex justify-between items-center pt-2 flex-wrap gap-2">
                            <Button variant="outline" onClick={handleAddBoardingPoint}><PlusCircle className="mr-2 h-4 w-4"/> Añadir Parada</Button>
                            <Button onClick={handleSaveBoardingPoints} disabled={isSaving === 'boarding'}>
                                {isSaving === 'boarding' && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}Guardar Paradas
                            </Button>
                        </div>
                    </AccordionContent>
                </Card>
            </AccordionItem>
            )}

            {matchesSection("pensiones comidas desayuno almuerzo cena all inclusive media pension") && (
            <AccordionItem value="pensions" data-notif-target="settings:pensions" className="border-b-0">
                <Card>
                    <AccordionTrigger className="w-full px-6 text-left hover:no-underline">
                        <div className="flex items-center justify-between w-full pr-4 gap-2">
                            <span className="text-lg sm:text-xl font-semibold flex items-center gap-2.5">
                                <Utensils className="w-5 h-5 text-primary shrink-0" /> Tipos de Pensión
                            </span>
                            <Badge variant="outline" className="hidden sm:inline-flex font-normal text-xs">
                                {pensions.length} régimen(es)
                            </Badge>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="p-6 pt-2 space-y-4">
                        <CardDescription>Definí los regímenes gastronómicos, qué comidas incluye cada uno y un recargo diario sugerido.</CardDescription>
                        <div className="flex flex-wrap gap-1.5">
                            {PENSION_PRESETS.map((preset) => (
                                <Button
                                    key={preset.code}
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-xs"
                                    onClick={() => handleAddPension(preset)}
                                >
                                    + {preset.name} ({preset.code})
                                </Button>
                            ))}
                        </div>
                        <div className="space-y-3">
                            {pensions.map((pension) => {
                                const meals = pension.includedMeals || {};
                                return (
                                    <div key={pension.id} className="border rounded-lg p-3.5 space-y-2.5 bg-muted/20">
                                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                                            <Input
                                                value={pension.code || ""}
                                                onChange={(e) => handlePensionChange(pension.id, 'code', e.target.value.toUpperCase())}
                                                placeholder="Cód."
                                                className="sm:col-span-2 font-mono uppercase"
                                                maxLength={5}
                                            />
                                            <Input
                                                value={pension.name}
                                                onChange={(e) => handlePensionChange(pension.id, 'name', e.target.value)}
                                                placeholder="Nombre (Ej: Media Pensión)"
                                                className="sm:col-span-4"
                                            />
                                            <Input
                                                value={pension.description}
                                                onChange={(e) => handlePensionChange(pension.id, 'description', e.target.value)}
                                                placeholder="Descripción (Ej: Desayuno y cena)"
                                                className="sm:col-span-4"
                                            />
                                            <Input
                                                type="number"
                                                min={0}
                                                value={pension.surchargePerDay ?? ""}
                                                onChange={(e) => handlePensionChange(pension.id, 'surchargePerDay', parseFloat(e.target.value) || 0)}
                                                placeholder="+$ / día"
                                                className="sm:col-span-1"
                                            />
                                            <div className="sm:col-span-1 flex justify-end">
                                                <Button variant="ghost" size="icon" onClick={() => handleRemovePension(pension.id)}>
                                                    <Trash2 className="w-4 h-4 text-destructive"/>
                                                </Button>
                                            </div>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2 pt-1">
                                            {(
                                                [
                                                    { key: "breakfast", label: "Desayuno" },
                                                    { key: "lunch", label: "Almuerzo" },
                                                    { key: "dinner", label: "Cena" },
                                                    { key: "snacks", label: "Merienda" },
                                                    { key: "drinks", label: "Bebidas" },
                                                ] as const
                                            ).map((m) => {
                                                const active = Boolean(meals[m.key]);
                                                return (
                                                    <Button
                                                        key={m.key}
                                                        type="button"
                                                        size="sm"
                                                        variant={active ? "default" : "outline"}
                                                        className="h-7 text-xs px-2.5"
                                                        onClick={() =>
                                                            handlePensionChange(pension.id, "includedMeals", {
                                                                ...meals,
                                                                [m.key]: !active,
                                                            })
                                                        }
                                                    >
                                                        {active && <Check className="w-3 h-3 mr-1" />}
                                                        {m.label}
                                                    </Button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                        <div className="flex justify-between items-center pt-2 flex-wrap gap-2">
                            <Button variant="outline" onClick={() => handleAddPension()}><PlusCircle className="mr-2 h-4 w-4"/> Añadir Pensión Personalizada</Button>
                            <Button onClick={handleSavePensions} disabled={!!isSaving}>{isSaving === 'pensions' && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}Guardar Pensiones</Button>
                        </div>
                    </AccordionContent>
                </Card>
            </AccordionItem>
            )}

            {matchesSection("habitaciones hotel camas doble triple suite single capacidad") && (
            <AccordionItem value="room-types" data-notif-target="settings:room-types" className="border-b-0">
                <Card>
                    <AccordionTrigger className="w-full px-6 text-left hover:no-underline">
                        <div className="flex items-center justify-between w-full pr-4 gap-2">
                            <span className="text-lg sm:text-xl font-semibold flex items-center gap-2.5">
                                <BedDouble className="w-5 h-5 text-primary shrink-0" /> Tipos de Habitación
                            </span>
                            <Badge variant="outline" className="hidden sm:inline-flex font-normal text-xs">
                                {roomTypes.length} tipo(s)
                            </Badge>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="p-6 pt-2 space-y-4">
                        <CardDescription>Configurá los formatos de habitación con capacidad, distribución de camas, categoría y recargo sugerido (ej: Single).</CardDescription>
                        <div className="flex flex-wrap gap-1.5">
                            {ROOM_TYPE_PRESETS.map((preset) => (
                                <Button
                                    key={preset.name}
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-xs"
                                    onClick={() => handleAddRoomType(preset)}
                                >
                                    + {preset.name} ({preset.capacity} pax)
                                </Button>
                            ))}
                        </div>
                        <div className="space-y-3">
                            {roomTypes.map((rt) => (
                                <div key={rt.id} className="border rounded-lg p-3.5 space-y-2.5 bg-muted/20">
                                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                                        <Input
                                            value={rt.name}
                                            onChange={(e) => handleRoomTypeChange(rt.id, 'name', e.target.value)}
                                            placeholder="Nombre (Ej: Doble Matrimonial)"
                                            className="sm:col-span-4"
                                        />
                                        <Input
                                            type="number"
                                            min={1}
                                            max={12}
                                            value={rt.capacity ?? ""}
                                            onChange={(e) => handleRoomTypeChange(rt.id, 'capacity', parseInt(e.target.value, 10) || 1)}
                                            placeholder="Cap. pax"
                                            className="sm:col-span-2"
                                        />
                                        <Select
                                            value={rt.category || "standard"}
                                            onValueChange={(v) => handleRoomTypeChange(rt.id, 'category', v)}
                                        >
                                            <SelectTrigger className="sm:col-span-3">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="standard">Estándar</SelectItem>
                                                <SelectItem value="superior">Superior</SelectItem>
                                                <SelectItem value="suite">Suite</SelectItem>
                                                <SelectItem value="family">Familiar</SelectItem>
                                                <SelectItem value="shared">Compartida</SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <Input
                                            type="number"
                                            min={0}
                                            max={100}
                                            value={rt.surchargePercent ?? ""}
                                            onChange={(e) => handleRoomTypeChange(rt.id, 'surchargePercent', parseFloat(e.target.value) || 0)}
                                            placeholder="+% recargo"
                                            className="sm:col-span-2"
                                        />
                                        <div className="sm:col-span-1 flex justify-end">
                                            <Button variant="ghost" size="icon" onClick={() => handleRemoveRoomType(rt.id)}>
                                                <Trash2 className="w-4 h-4 text-destructive"/>
                                            </Button>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        <Input
                                            value={rt.bedsDescription || ""}
                                            onChange={(e) => handleRoomTypeChange(rt.id, 'bedsDescription', e.target.value)}
                                            placeholder="Distribución de camas (Ej: 1 Queen + 1 individual)"
                                            className="h-8 text-xs"
                                        />
                                        <Input
                                            value={rt.notes || ""}
                                            onChange={(e) => handleRoomTypeChange(rt.id, 'notes', e.target.value)}
                                            placeholder="Notas operativas (Ej: Sujeta a disponibilidad en temporada alta)"
                                            className="h-8 text-xs"
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div className="flex justify-between items-center pt-2 flex-wrap gap-2">
                            <Button variant="outline" onClick={() => handleAddRoomType()}><PlusCircle className="mr-2 h-4 w-4"/> Añadir Habitación</Button>
                            <Button onClick={handleSaveRoomTypes} disabled={!!isSaving}>{isSaving === 'rooms' && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}Guardar Habitaciones</Button>
                        </div>
                    </AccordionContent>
                </Card>
            </AccordionItem>
            )}

            {(Object.keys(layoutCategoryDetails) as LayoutCategory[]).map(category => {
                const details = layoutCategoryDetails[category];
                const Icon = details.icon;
                const isVehicles = category === 'vehicles';
                const entries = Object.entries(layoutConfig[category] || {});
                const totalFleetCap = entries.reduce((acc, [, cfg]) => acc + (Number(cfg.capacity) || 0), 0);
                if (!matchesSection(`${details.title} flota transporte asientos cabinas planos ${category}`)) {
                    return null;
                }
                return (
                     <AccordionItem key={category} value={`layout-${category}`} data-notif-target={`settings:layout-${category}`} className="border-b-0">
                         <Card>
                             <AccordionTrigger className="w-full px-6 text-left hover:no-underline">
                                <div className="flex items-center justify-between w-full pr-4 gap-2">
                                    <span className="text-lg sm:text-xl font-semibold flex items-center gap-2.5">
                                        <Icon className="w-5 h-5 text-primary shrink-0"/> {details.title}
                                    </span>
                                    <Badge variant="outline" className="hidden sm:inline-flex font-normal text-xs tabular-nums">
                                        {entries.length} modelo(s) · {totalFleetCap} plazas
                                    </Badge>
                                </div>
                             </AccordionTrigger>
                             <AccordionContent className="p-4 sm:p-6 pt-2 space-y-4">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <CardDescription>
                                        {isVehicles
                                            ? "Diseñá planos de vehículos con secciones diferenciadas (Cama, Semicama, Panorámica, Cafetera), duplicá formatos o exportá la vista superior en PDF."
                                            : "Creá modelos desde plantillas rápidas, duplicá configuraciones o editá el plano completo de plazas/cabinas."}
                                    </CardDescription>
                                    {isVehicles && entries.length > 2 && (
                                        <Input
                                            value={vehicleSearch}
                                            onChange={(e) => setVehicleSearch(e.target.value)}
                                            placeholder="Buscar vehículo..."
                                            className="sm:w-52 h-8 text-sm"
                                        />
                                    )}
                                </div>

                                {/* Quick templates row for all 3 transport categories */}
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-xs text-muted-foreground mr-1">Plantillas rápidas:</span>
                                    {category === "vehicles" && (
                                        <>
                                            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => handleCreateQuickTransport("vehicles", "bus_mix_60")}>
                                                + Bus Mix 60 plazas
                                            </Button>
                                            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => handleCreateQuickTransport("vehicles", "bus_cama_44")}>
                                                + Bus Cama 45 plazas
                                            </Button>
                                            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => handleCreateQuickTransport("vehicles", "minibus_19")}>
                                                + Minibús 18 plazas
                                            </Button>
                                        </>
                                    )}
                                    {category === "airplanes" && (
                                        <>
                                            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => handleCreateQuickTransport("airplanes", "boeing_737")}>
                                                + Boeing 737 / A320 (180)
                                            </Button>
                                            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => handleCreateQuickTransport("airplanes", "embraer_190")}>
                                                + Embraer 190 (96)
                                            </Button>
                                        </>
                                    )}
                                    {category === "cruises" && (
                                        <>
                                            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => handleCreateQuickTransport("cruises", "clasico_2")}>
                                                + Crucero 2 Cubiertas (80)
                                            </Button>
                                            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => handleCreateQuickTransport("cruises", "boutique_fluvial")}>
                                                + Barco Boutique Fluvial (32)
                                            </Button>
                                        </>
                                    )}
                                </div>

                                {isVehicles ? (
                                    <div className="grid grid-cols-1 2xl:grid-cols-2 gap-3">
                                        {Object.entries(layoutConfig.vehicles || {})
                                            .filter(([, cfg]) =>
                                                !vehicleSearch.trim() ||
                                                cfg.name.toLowerCase().includes(vehicleSearch.trim().toLowerCase())
                                            )
                                            .map(([key, config]) => {
                                            const stats = analyzeVehicleLayout(config.layout);
                                            const tripsUsing = activeTripsByVehicleKey[key] || [];
                                            return (
                                                <div
                                                    key={key}
                                                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 border rounded-xl bg-card hover:border-primary/40 transition-colors"
                                                >
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <VehicleMiniPreview layout={config.layout} />
                                                        <div className="min-w-0 space-y-1">
                                                            <div className="font-semibold text-sm sm:text-base truncate">
                                                                {config.name}
                                                            </div>
                                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                                                                <span className="font-medium text-foreground">{stats.totalSeats} plazas</span>
                                                                <span aria-hidden="true">·</span>
                                                                <span>{stats.floorCount} {stats.floorCount === 1 ? "piso" : "pisos"}</span>
                                                                {stats.usedSections.length > 0 && (
                                                                    <>
                                                                        <span aria-hidden="true">·</span>
                                                                        <span className="truncate">
                                                                            {stats.usedSections.map(s => VEHICLE_SECTION_MAP[s].shortLabel).join(", ")}
                                                                        </span>
                                                                    </>
                                                                )}
                                                            </div>
                                                            {tripsUsing.length > 0 && (
                                                                <div className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1">
                                                                    <AlertTriangle className="w-3 h-3 shrink-0" />
                                                                    <span>En uso en {tripsUsing.length} viaje(s)</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center justify-end gap-1.5 shrink-0 pt-1 sm:pt-0 border-t sm:border-t-0 border-border/50">
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            className="h-10 px-3"
                                                            onClick={() => handleEditLayout('vehicles', key)}
                                                        >
                                                            <Edit className="w-4 h-4 sm:mr-1.5" />
                                                            <span className="hidden sm:inline">Editar</span>
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="icon"
                                                            className="h-10 w-10"
                                                            title="Exportar vista superior en PDF"
                                                            aria-label={`Exportar PDF de ${config.name}`}
                                                            onClick={async () => {
                                                                const { downloadVehicleLayoutPdf } = await import("@/lib/vehicle-pdf-export");
                                                                downloadVehicleLayoutPdf(config);
                                                                toast({
                                                                    title: "PDF exportado",
                                                                    description: `Se descargó el plano superior de "${config.name}".`,
                                                                });
                                                            }}
                                                        >
                                                            <FileDown className="w-4 h-4" />
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="icon"
                                                            className="h-10 w-10"
                                                            title="Duplicar vehículo"
                                                            aria-label={`Duplicar ${config.name}`}
                                                            onClick={() => handleDuplicateVehicleLayout(key)}
                                                        >
                                                            <Copy className="w-4 h-4" />
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="destructive"
                                                            size="icon"
                                                            className="h-10 w-10"
                                                            title="Eliminar vehículo"
                                                            aria-label={`Eliminar ${config.name}`}
                                                            onClick={() => setPendingDeleteVehicle({ key, name: config.name })}
                                                        >
                                                            <Trash2 className="w-4 h-4" />
                                                        </Button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                        {Object.keys(layoutConfig.vehicles || {}).length === 0 && (
                                            <p className="text-sm text-muted-foreground p-6 text-center col-span-full border rounded-xl border-dashed">
                                                No hay tipos de vehículos definidos. Creá uno nuevo o usá una plantilla lista.
                                            </p>
                                        )}
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                        {entries.map(([key, config]) => {
                                            const info = countLayoutCapacity(config);
                                            return (
                                                <div key={key} className="flex items-center justify-between p-3.5 border rounded-xl hover:border-primary/40 bg-card gap-3">
                                                    <div className="min-w-0">
                                                        <p className="font-semibold text-sm sm:text-base truncate">{config.name}</p>
                                                        <p className="text-xs text-muted-foreground flex items-center gap-2 mt-0.5 tabular-nums">
                                                            <Layers className="w-3.5 h-3.5 shrink-0" />
                                                            <span>{info.floors} {category === "cruises" ? "cubierta(s)" : "sección(es)"}</span>
                                                            <span>·</span>
                                                            <span>{config.capacity || info.seats} plazas{info.cabins > 0 ? ` (${info.cabins} cabinas)` : ""}</span>
                                                        </p>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 shrink-0">
                                                        <Button variant="outline" size="icon" title="Editar plano" onClick={() => handleEditLayout(category, key)}><Edit className="w-4 h-4" /><span className="sr-only">Editar</span></Button>
                                                        <Button variant="outline" size="icon" title="Duplicar modelo" onClick={() => handleDuplicateTransportLayout(category, key)}><Copy className="w-4 h-4" /><span className="sr-only">Duplicar</span></Button>
                                                        <Button variant="destructive" size="icon" title="Eliminar" onClick={() => handleDeleteLayout(category, key)}><Trash2 className="w-4 h-4" /><span className="sr-only">Eliminar</span></Button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                        {entries.length === 0 && (<p className="text-sm text-muted-foreground p-6 text-center col-span-full border rounded-xl border-dashed">No hay modelos definidos. Usá una plantilla rápida o creá uno personalizado.</p>)}
                                    </div>
                                )}
                                <div className="pt-2">
                                    <Button variant="outline" className="h-10" onClick={() => handleAddNewLayout(category)}>
                                        <PlusCircle className="mr-2 h-4 w-4" />
                                        {isVehicles ? "Nuevo Vehículo / Editor" : "Añadir Modelo Personalizado"}
                                    </Button>
                                </div>
                            </AccordionContent>
                        </Card>
                    </AccordionItem>
                );
            })}
        </Accordion>

        <SecretDevTrigger />

      <ChangeCredentialsDialog adminUser={adminUser} onUpdate={handleAdminUserUpdate} isOpen={isCredentialsDialogOpen} onOpenChange={setIsCredentialsDialogOpen}/>

      <Dialog open={!!pendingDeleteVehicle} onOpenChange={(open) => { if (!open) setPendingDeleteVehicle(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-destructive" />
              Eliminar vehículo
            </DialogTitle>
            <DialogDescription>
              ¿Seguro que querés eliminar &ldquo;{pendingDeleteVehicle?.name}&rdquo;? Esta acción no se puede deshacer.
            </DialogDescription>
          </DialogHeader>
          {pendingDeleteVehicle && (activeTripsByVehicleKey[pendingDeleteVehicle.key]?.length || 0) > 0 && (
            <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <p className="font-semibold">
                Atención: este vehículo está asignado a {activeTripsByVehicleKey[pendingDeleteVehicle.key].length} viaje(s) activo(s):
              </p>
              <p>
                {activeTripsByVehicleKey[pendingDeleteVehicle.key].map(t => t.destination).join(", ")}
              </p>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPendingDeleteVehicle(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                if (pendingDeleteVehicle) {
                  await handleDeleteLayout('vehicles', pendingDeleteVehicle.key);
                  setPendingDeleteVehicle(null);
                }
              }}
            >
              Eliminar definitivamente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
    </>
  )
}

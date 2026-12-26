"use client"

import { useState, useEffect, useMemo, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import Image from "next/image"
import { SiteHeader } from "@/components/site-header"
import { SiteFooter } from "@/components/site-footer"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { useToast } from "@/hooks/use-toast"
import { getTourById, savePassenger, saveReservation, getAllFromCollection_client, getDocumentById, getCachedDocSync, saveDocument, getReservationsByTripId, getPassengersForUser, getPassengersByDnis } from "@/lib/firestore-services"
import {
  getCachedPublicCatalogSync,
  getPublicCatalog,
  hydrateCatalogTours,
  isPublicCatalogConfigured,
} from "@/lib/public-catalog-client"
import type { Tour, TourCategory, Reservation, Passenger, Seller, CustomLayoutConfig, LayoutCategory, CreatorContext, GalleryItem, LocationVote, AssignedSeat } from "@/lib/types"
import { DatePicker } from "@/components/ui/date-picker"
import { ArrowLeft, CalendarIcon, ClockIcon, MapPin, PlusIcon, TicketIcon, UsersIcon, ArrowRight, ShieldCheck, Trash2, Loader2, Video, ChevronsUpDown, ThumbsUp, MessageSquare, Users, UserPlus, Compass, Globe, CheckCircle2, CreditCard } from "lucide-react"
import Link from "next/link"
import { Checkbox } from "@/components/ui/checkbox"
import { getDisplayUrl, cn } from "@/lib/utils"
import { useAuth } from "@/components/auth/auth-provider"
import { useGeoAccess } from "@/hooks/use-geo-access"
import { PassengerForm } from "@/components/admin/passenger-form"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import argentinaGeoData from '@/lib/argentina-geo.json'
import { ScrollArea } from "@/components/ui/scroll-area"
import { useNotificationHighlight } from "@/hooks/use-notification-highlight"
import { WhatsAppTripInfoButton } from "@/components/whatsapp-trip-info-button"
import { useDevFeatureFlags } from "@/lib/dev-feature-flags"
import { ClientSeatPicker } from "@/components/booking/client-seat-picker"

const CATEGORY_META: Record<TourCategory, { label: string; sub: string; icon: typeof Compass }> = {
    miniturismo: { label: 'Miniturismo', sub: 'Escapadas y traslados del día', icon: Compass },
    nacional: { label: 'Nacional', sub: 'Salidas por toda Argentina', icon: MapPin },
    internacional: { label: 'Internacional', sub: 'Destinos del mundo', icon: Globe },
};

type ActiveMedia = {
    url: string;
    type: 'image' | 'video';
}

interface GeoVerificationCardProps {
    status: 'prompting' | 'denied' | 'checking' | 'loading';
    onAllow: () => void;
    onManualSubmit: (province: string, city: string) => void;
    onResetLocation?: () => void;
    manualLocation: { province: string; city: string } | null;
    mainWhatsappNumber?: string;
    tourId?: string;
    tourDestination?: string;
}

function GeoVerificationCard({ status, onAllow, onManualSubmit, onResetLocation, manualLocation, mainWhatsappNumber, tourId, tourDestination }: GeoVerificationCardProps) {
    const [province, setProvince] = useState(manualLocation?.province || "");
    const [city, setCity] = useState(manualLocation?.city || "");
    const [localities, setLocalities] = useState<string[]>([]);
    const [voteState, setVoteState] = useState<'idle' | 'voted' | 'voting'>('idle');
    const [voterName, setVoterName] = useState("");
    const [voterWhatsapp, setVoterWhatsapp] = useState("");
    const [neighborhood, setNeighborhood] = useState("");
    const [estimatedPassengers, setEstimatedPassengers] = useState<number>(1);
    const [showExtraDetails, setShowExtraDetails] = useState(false);

    useEffect(() => {
        if (manualLocation?.province) {
            setProvince(manualLocation.province);
        }
        if (manualLocation?.city) {
            setCity(manualLocation.city);
        }
    }, [manualLocation]);

    useEffect(() => {
        if (province) {
            const provinceData = argentinaGeoData.localidades as Record<string, string[]>;
            const nextLocalities = provinceData[province] || [];
            setLocalities(nextLocalities);
            if (city && !nextLocalities.includes(city)) {
                 setCity("");
            }
        } else {
            setLocalities([]);
            setCity("");
        }
    }, [province, city]);

    const handleManualSubmit = () => {
        if (province && city) {
            onManualSubmit(province, city);
        }
    };
    
    const handleVote = async () => {
        if (!province || !city) {
            return;
        }
        setVoteState('voting');
        try {
            const vote: Omit<LocationVote, 'id'> = {
                province,
                city,
                source: 'booking_geo',
                estimatedPassengers: Math.max(1, Math.min(20, estimatedPassengers || 1)),
                createdAt: new Date()
            };
            if (tourId) vote.tourId = tourId;
            if (tourDestination) vote.desiredDestination = tourDestination;
            if (voterName.trim()) vote.voterName = voterName.trim();
            if (voterWhatsapp.trim()) vote.voterWhatsapp = voterWhatsapp.trim();
            if (neighborhood.trim()) vote.neighborhood = neighborhood.trim();

            await saveDocument('location_votes', vote);
            setVoteState('voted');
        } catch (error) {
            console.error("Error saving vote:", error);
            setVoteState('idle');
        }
    }
    
    const whatsappLink = mainWhatsappNumber 
    ? `https://wa.me/${mainWhatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent(`Hola! Me gustaría saber si hay alternativas para viajar${tourDestination ? ` a ${tourDestination}` : ''} desde ${city || 'mi zona'}${province ? `, ${province}` : ''}.`)}`
    : null;

    const isLoading = status === 'checking' || voteState === 'voting';

    if (status === 'denied') {
        return (
            <Card className="border-destructive/50 bg-destructive/5 rounded-2xl animate-fade-in-up">
                 <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-destructive font-headline">
                        <MapPin className="w-5 h-5"/>
                        Fuera de la Zona de Servicio
                    </CardTitle>
                    <CardDescription className="text-destructive/90">
                        Lo sentimos, actualmente las reservas online sólo están disponibles para nuestra área de cobertura principal.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    {voteState === 'idle' ? (
                        <div className="space-y-4">
                            <div className="text-center space-y-1">
                                <p className="font-semibold text-sm text-foreground">
                                    ¿Te gustaría que lleguemos a {city ? `${city}, ${province}` : 'tu zona'}?
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    Tu voto nos ayuda a priorizar nuevos puntos de embarque.
                                </p>
                            </div>

                            {(!province || !city) && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                                    <div className="space-y-1">
                                        <Label htmlFor="denied-province" className="text-xs">Provincia</Label>
                                        <Select value={province} onValueChange={setProvince} disabled={isLoading}>
                                            <SelectTrigger id="denied-province" className="rounded-xl bg-background">
                                                <SelectValue placeholder="Elegí tu provincia" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <ScrollArea className="h-64">
                                                    {argentinaGeoData.provincias.map(p => (
                                                        <SelectItem key={p.nombre} value={p.nombre}>{p.nombre}</SelectItem>
                                                    ))}
                                                </ScrollArea>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="denied-city" className="text-xs">Localidad</Label>
                                        <Select value={city} onValueChange={setCity} disabled={!province || isLoading}>
                                            <SelectTrigger id="denied-city" className="rounded-xl bg-background">
                                                <SelectValue placeholder="Elegí tu localidad" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <ScrollArea className="h-64">
                                                    {localities.map(l => (
                                                        <SelectItem key={l} value={l}>{l}</SelectItem>
                                                    ))}
                                                </ScrollArea>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>
                            )}

                            <div className="text-center">
                                <button
                                    type="button"
                                    onClick={() => setShowExtraDetails((prev) => !prev)}
                                    className="text-xs font-medium text-primary hover:underline"
                                >
                                    {showExtraDetails
                                        ? "Ocultar datos opcionales"
                                        : "+ Dejar mi WhatsApp o esquina sugerida para que me avisen (opcional)"}
                                </button>
                            </div>

                            {showExtraDetails && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left rounded-xl border border-border/70 bg-background/80 p-3.5">
                                    <div className="space-y-1">
                                        <Label htmlFor="geo-voter-name" className="text-xs">Tu nombre</Label>
                                        <Input
                                            id="geo-voter-name"
                                            value={voterName}
                                            onChange={(e) => setVoterName(e.target.value)}
                                            placeholder="Nombre y apellido"
                                            className="rounded-lg h-9 text-sm"
                                            disabled={isLoading}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="geo-voter-wa" className="text-xs">WhatsApp (para avisarte)</Label>
                                        <Input
                                            id="geo-voter-wa"
                                            type="tel"
                                            value={voterWhatsapp}
                                            onChange={(e) => setVoterWhatsapp(e.target.value)}
                                            placeholder="Ej: 341 555 1234"
                                            className="rounded-lg h-9 text-sm"
                                            disabled={isLoading}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="geo-voter-neighborhood" className="text-xs">Barrio o esquina sugerida</Label>
                                        <Input
                                            id="geo-voter-neighborhood"
                                            value={neighborhood}
                                            onChange={(e) => setNeighborhood(e.target.value)}
                                            placeholder="Ej: Terminal / Plaza"
                                            className="rounded-lg h-9 text-sm"
                                            disabled={isLoading}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="geo-voter-pax" className="text-xs">¿Cuántos viajarían?</Label>
                                        <Input
                                            id="geo-voter-pax"
                                            type="number"
                                            min={1}
                                            max={20}
                                            value={estimatedPassengers}
                                            onChange={(e) => {
                                                const v = parseInt(e.target.value, 10);
                                                setEstimatedPassengers(Number.isFinite(v) ? Math.max(1, Math.min(20, v)) : 1);
                                            }}
                                            className="rounded-lg h-9 text-sm tabular-nums"
                                            disabled={isLoading}
                                        />
                                    </div>
                                </div>
                            )}

                            <Button variant="secondary" className="w-full rounded-xl font-semibold" onClick={handleVote} disabled={isLoading || !province || !city}>
                                {isLoading ? <Loader2 className="animate-spin w-4 h-4 mr-2"/> : <ThumbsUp className="w-4 h-4 mr-2"/>}
                                ¡Sí, quiero que lleguen a mi zona!
                            </Button>
                        </div>
                    ) : (
                        <div className="space-y-3 text-center animate-fade-in-up">
                            <p className="font-semibold text-primary">¡Gracias por tu voto para {city}!</p>
                            <p className="text-sm text-muted-foreground">
                                {voterWhatsapp.trim()
                                    ? "Guardamos tu WhatsApp para avisarte ni bien habilitemos salidas desde tu ciudad."
                                    : "Si querés, podés comunicarte con nosotros para ver si podemos coordinar una alternativa para tu viaje."}
                            </p>
                            {whatsappLink && (
                                <Button asChild className="w-full rounded-xl">
                                    <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
                                        <MessageSquare className="w-4 h-4 mr-2"/>
                                        Contactar por WhatsApp
                                    </a>
                                </Button>
                            )}
                            <p className="text-xs text-muted-foreground pt-1">
                                <Link href="/vote-zone" className="text-primary font-medium hover:underline">
                                    Compartir votación de zona con amigos →
                                </Link>
                            </p>
                        </div>
                    )}
                    {onResetLocation && (
                        <Button variant="outline" size="sm" className="w-full rounded-xl mt-2" onClick={onResetLocation}>
                            Cambiar ubicación seleccionada
                        </Button>
                    )}
                </CardContent>
            </Card>
        );
    }

    return (
        <Card className="border-primary/40 bg-primary/5 rounded-2xl animate-fade-in-up">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-primary font-headline">
                    <MapPin className="w-5 h-5"/>
                    Verificación de Zona de Servicio
                </CardTitle>
                <CardDescription className="text-foreground/80">
                    Para continuar con tu reserva online necesitamos confirmar tu localidad de salida.
                    Actualmente operamos en San Lorenzo, Santa Fe y alrededores.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <Button onClick={onAllow} size="lg" className="w-full rounded-xl font-semibold" disabled={isLoading}>
                   {isLoading && <Loader2 className="w-4 h-4 mr-2 animate-spin"/>}
                    Usar mi ubicación actual
                </Button>
                
                <div className="relative flex items-center">
                    <div className="flex-grow border-t border-border"></div>
                    <span className="flex-shrink mx-4 text-xs text-muted-foreground uppercase font-semibold">o elegí manualmente</span>
                    <div className="flex-grow border-t border-border"></div>
                </div>

                <div className="space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="province">Provincia</Label>
                             <Select value={province} onValueChange={setProvince} disabled={isLoading}>
                                <SelectTrigger id="province" className="rounded-xl bg-background">
                                    <SelectValue placeholder="Seleccioná una provincia" />
                                </SelectTrigger>
                                <SelectContent>
                                    <ScrollArea className="h-72">
                                        {argentinaGeoData.provincias.map(p => (
                                            <SelectItem key={p.nombre} value={p.nombre}>{p.nombre}</SelectItem>
                                        ))}
                                    </ScrollArea>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="city">Localidad</Label>
                            <Select value={city} onValueChange={setCity} disabled={!province || isLoading}>
                                <SelectTrigger id="city" className="rounded-xl bg-background">
                                    <SelectValue placeholder="Seleccioná una localidad" />
                                </SelectTrigger>
                                <SelectContent>
                                    <ScrollArea className="h-72">
                                        {localities.map(l => (
                                            <SelectItem key={l} value={l}>{l}</SelectItem>
                                        ))}
                                    </ScrollArea>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                    <Button onClick={handleManualSubmit} variant="secondary" className="w-full rounded-xl font-semibold" disabled={!province || !city || isLoading}>
                        {isLoading && <Loader2 className="w-4 h-4 mr-2 animate-spin"/>}
                        Comprobar Ubicación Manual
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
}

type BookingPassenger = Omit<Passenger, 'id' | 'fullName' | 'dob'> & {
    id: string;
    isNew: boolean;
    fullName: string;
    dob?: Date | null;
    isCompanion?: boolean;
};

const isProfileComplete = (p: Partial<Passenger> | Partial<BookingPassenger>): boolean => {
    return !!(p.fullName && p.dni && p.dob);
};

const calculateAge = (dob: any) => {
    if (!dob) return Infinity;
    const birthDate = dob.toDate ? dob.toDate() : new Date(dob);
    if (isNaN(birthDate.getTime())) return Infinity;
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
        age--;
    }
    return age;
}

const formatTimeWithUnit = (timeString?: string): string | null => {
    if (!timeString || !timeString.trim()) {
        return null;
    }

    let processedString = timeString.trim();
    const hasNumber = /\d/.test(processedString);

    if (!hasNumber) {
        return processedString;
    }

    processedString = processedString.replace(/\b(horas|hora|hrs)\b/gi, 'hs');

    if (!/\d\s*hs/i.test(processedString) && !/\b(hs)\b/i.test(processedString)) {
        const match = processedString.match(/(\d+)(?=\D*$)/);
        if (match) {
            const lastNumberIndex = processedString.lastIndexOf(match[1]);
            const position = lastNumberIndex + match[1].length;
            processedString = processedString.slice(0, position) + ' hs' + processedString.slice(position);
        }
    }
    
    return processedString;
};

const CollapsibleDescription = ({ text }: { text: string }) => {
    const [isExpanded, setIsExpanded] = useState(false);

    const calendarPattern = /[🗓📅📆🗒📋]\s*[Ss]alida/;
    const match = text.match(calendarPattern);
    const splitIndex = match ? match.index! : -1;
    const hasSplitPoint = splitIndex !== -1;

    const summaryText = hasSplitPoint ? text.substring(0, splitIndex) : text;
    const fullText = text;

    if (!text) {
        return null;
    }
    
    const displayText = isExpanded || !hasSplitPoint ? fullText : summaryText;

    return (
        <div
            className="prose prose-sm max-w-none text-foreground/85 whitespace-pre-wrap cursor-pointer relative group p-5 border border-border/70 rounded-2xl bg-muted/25 leading-relaxed"
            onClick={() => setIsExpanded(!isExpanded)}
        >
            <p>{displayText}</p>
            {hasSplitPoint && (
                <div className="mt-3 pt-2 border-t border-border/50 flex items-center justify-end gap-1 text-xs font-semibold text-primary">
                    <span>{isExpanded ? "Mostrar menos detalles" : "Ver itinerario y detalles completos"}</span>
                    <ChevronsUpDown className={cn("w-3.5 h-3.5 transition-transform", isExpanded && "rotate-180")} />
                </div>
            )}
        </div>
    );
};

export default function BookingPage() {
  const { id } = useParams()
  const router = useRouter();
  const { toast } = useToast()
  const { user: loggedInUser, userRole, loading: authLoading } = useAuth();
  const { status: geoStatus, checkBrowserPermission, checkManualLocation, resetLocation, manualLocation, mainWhatsappNumber } = useGeoAccess();

  const [tour, setTour] = useState<Tour | null>(null)
  const [allPassengers, setAllPassengers] = useState<Passenger[]>([])
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [sellers, setSellers] = useState<Seller[]>([])
  const [layoutConfig, setLayoutConfig] = useState<Record<LayoutCategory, Record<string, CustomLayoutConfig>> | null>(null);
  
  const [bookingPassengers, setBookingPassengers] = useState<BookingPassenger[]>([])
  const [insuredGuestIds, setInsuredGuestIds] = useState<string[]>([]);
  
  const [loggedInSellerId, setLoggedInSellerId] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingMember, setEditingMember] = useState<BookingPassenger | null>(null);
  const [initialPassengerAdded, setInitialPassengerAdded] = useState(false);
  
  const [activeMedia, setActiveMedia] = useState<ActiveMedia | null>(null);

  const { totalCapacity, availableSeats } = useMemo(() => {
    if (!tour || !layoutConfig) return { totalCapacity: 0, availableSeats: 0 };
    
    const capacity = (tour.transportUnits || []).reduce((acc, unit) => {
        const config = layoutConfig[unit.category]?.[unit.type];
        return acc + (config?.capacity || 0);
    }, 0);
    
    const occupiedSeats = reservations
      .filter(r => r.tripId === tour.id)
      .reduce((sum, r) => sum + r.paxCount, 0);

    return { totalCapacity: capacity, availableSeats: capacity - occupiedSeats };
  }, [tour, reservations, layoutConfig]);

  const [showPassengerTypeDialog, setShowPassengerTypeDialog] = useState(false);
  const { flags: devFlags } = useDevFeatureFlags();
  const [selectedSeats, setSelectedSeats] = useState<AssignedSeat[]>([]);
  const [isStartingOnlinePay, setIsStartingOnlinePay] = useState(false);

  // Trim selected seats automatically if user removes passengers
  useEffect(() => {
    setSelectedSeats((prev) =>
      prev.length > bookingPassengers.length ? prev.slice(0, bookingPassengers.length) : prev
    );
  }, [bookingPassengers.length]);

  const handleAddGuestPassenger = useCallback((type: 'familiar' | 'acompanante') => {
    setShowPassengerTypeDialog(false);
    const newGuestId = `P-GUEST-${Date.now()}`;
    setBookingPassengers(prev => [...prev, {
        id: newGuestId, isNew: true, fullName: "", dni: "",
        dob: null, phone: "", family: "", nationality: "Argentina", tierId: 'adult',
        isCompanion: type === 'acompanante'
    }]);
  }, []);

  const addPassenger = useCallback(() => {
    if (availableSeats <= 0) {
        toast({ title: "No hay más lugares", description: "No hay asientos disponibles para este viaje.", variant: "destructive" });
        return;
    }
    if (bookingPassengers.length >= availableSeats) {
        toast({ title: "No hay más lugares", description: "Has alcanzado el número máximo de asientos disponibles para este viaje.", variant: "destructive" });
        return;
    }
    if (loggedInUser) {
        setShowPassengerTypeDialog(true);
    } else {
        handleAddGuestPassenger('acompanante');
    }
  }, [bookingPassengers.length, availableSeats, toast, loggedInUser, handleAddGuestPassenger]);
  
  useEffect(() => {
    const sellerIdFromStorage = localStorage.getItem("ytl_employee_id");
    if (sellerIdFromStorage) setLoggedInSellerId(sellerIdFromStorage);
    
    if (id) {
      let isMounted = true;

      const applyTourData = (raw: Tour | null) => {
        if (!raw) return;
        const date = (raw.date as any)?.toDate ? (raw.date as any).toDate() : new Date(raw.date);
        const tourData = { ...raw, date };
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        if (new Date(tourData.date) >= startOfToday) {
          setTour(tourData);
          setActiveMedia(prev => {
            if (prev) return prev;
            if (tourData.backgroundImage) {
              return { url: tourData.backgroundImage, type: 'image' };
            }
            if (tourData.gallery && tourData.gallery.length > 0) {
              return { url: tourData.gallery[0].url, type: tourData.gallery[0].type };
            }
            return null;
          });
        }
      };

      const useR2Catalog = isPublicCatalogConfigured();
      if (useR2Catalog) {
        const cachedCatalog = getCachedPublicCatalogSync();
        if (cachedCatalog) {
          if (cachedCatalog.settings?.layouts) setLayoutConfig(cachedCatalog.settings.layouts);
          const foundTour = hydrateCatalogTours(cachedCatalog.tours).find((t) => t.id === id);
          if (foundTour) {
            applyTourData(foundTour);
            setIsLoading(false);
          }
        }
      } else {
        const cachedTour = getCachedDocSync<Tour>('tours', id as string);
        const cachedLayouts = getCachedDocSync<any>('settings', 'layouts');
        if (cachedLayouts) setLayoutConfig(cachedLayouts);
        if (cachedTour) {
          applyTourData(cachedTour);
          setIsLoading(false);
        }
      }
      
      const fetchData = async () => {
          try {
              let tourDataRaw: Tour | null = null;
              let layoutsData: any = null;

              if (useR2Catalog) {
                  const catalog = await getPublicCatalog();
                  if (catalog) {
                      tourDataRaw = hydrateCatalogTours(catalog.tours).find((t) => t.id === id) || null;
                      layoutsData = catalog.settings?.layouts ?? null;
                  }
              } else {
                  const [fetchedTour, fetchedLayouts] = await Promise.all([
                      getTourById(id as string),
                      getDocumentById<any>('settings', 'layouts'),
                  ]);
                  tourDataRaw = fetchedTour;
                  layoutsData = fetchedLayouts;
              }
              
              if (!isMounted) return;
              
              setLayoutConfig(layoutsData);
              applyTourData(tourDataRaw);
              setIsLoading(false);

              // Targeted queries: only fetch private reservations/family when relevant; sellers only for logged-in staff
              const [passengersData, reservationsData, sellersData] = await Promise.all([
                  loggedInUser?.id
                    ? getPassengersForUser(loggedInUser.id).catch(() => [] as Passenger[])
                    : Promise.resolve([] as Passenger[]),
                  tourDataRaw?.allowClientSeatSelection || sellerIdFromStorage
                    ? getReservationsByTripId(id as string).catch(() => [] as Reservation[])
                    : Promise.resolve([] as Reservation[]),
                  sellerIdFromStorage
                    ? getAllFromCollection_client<Seller>('sellers').catch(() => [] as Seller[])
                    : Promise.resolve([] as Seller[]),
              ]);
              if (!isMounted) return;
              setAllPassengers(passengersData);
              setReservations(reservationsData);
              setSellers(sellersData);
          } catch (error) {
              console.error("Error loading booking data:", error);
              if (isMounted) {
                  setIsLoading(false);
              }
          }
      };
      
      fetchData();
      
      return () => {
          isMounted = false;
      };
    } else {
      setIsLoading(false);
    }
  }, [id]);

  // Load only the logged-in user and their family members once auth finishes hydrating
  useEffect(() => {
    if (!loggedInUser?.id) return;
    let active = true;
    getPassengersForUser(loggedInUser.id)
      .then((list) => {
        if (active && list.length > 0) setAllPassengers(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [loggedInUser?.id]);

  useEffect(() => {
      if (isLoading || initialPassengerAdded) return;

      if (loggedInUser) {
          const passengerToBook = allPassengers.find(p => p.id === loggedInUser.id);
          if (passengerToBook) {
              const dobFromDb = passengerToBook.dob as any;
              let dobDate: Date | null = null;
              if (dobFromDb) {
                  dobDate = dobFromDb.toDate ? dobFromDb.toDate() : new Date(dobFromDb);
              }
              setBookingPassengers([{
                  id: passengerToBook.id,
                  isNew: false,
                  fullName: passengerToBook.fullName,
                  dni: passengerToBook.dni,
                  phone: passengerToBook.phone,
                  dob: dobDate,
                  family: passengerToBook.family,
                  nationality: passengerToBook.nationality || "Argentina", 
                  tierId: passengerToBook.tierId || 'adult'
              }]);
              setInitialPassengerAdded(true);
          }
      } else if (!authLoading) {
          const newGuestId = `P-GUEST-${Date.now()}`;
          setBookingPassengers([{
              id: newGuestId, isNew: true, fullName: "", dni: "",
              dob: null, phone: "", family: "", nationality: "Argentina", tierId: 'adult'
          }]);
          setInitialPassengerAdded(true);
      }
  }, [isLoading, loggedInUser, allPassengers, authLoading, initialPassengerAdded]);
  
  const existingReservationForUser = useMemo(() => {
    if (!loggedInUser || !tour || reservations.length === 0) return null;
    return reservations.find(r => r.tripId === tour.id && r.passengerIds.includes(loggedInUser.id));
  }, [loggedInUser, tour, reservations]);

  const familyMembers = useMemo(() => {
    if (!loggedInUser) return [];
    return allPassengers.filter(p => p.familyOwner === loggedInUser.id);
  }, [loggedInUser, allPassengers]);

  
  const addFamilyMemberToBooking = (passenger: Passenger) => {
    if (bookingPassengers.some(bp => bp.id === passenger.id)) {
        return;
    }
    
    if(availableSeats <= 0 || bookingPassengers.length >= availableSeats) {
        toast({ title: "No hay más lugares", variant: "destructive" });
        return;
    }
    
    const dobFromDb = passenger.dob as any;
    let dobDate: Date | null = null;
    if (dobFromDb) {
        dobDate = dobFromDb.toDate ? dobFromDb.toDate() : new Date(dobFromDb);
    }
    
    setBookingPassengers(prev => [...prev, {
        id: passenger.id,
        isNew: false,
        fullName: passenger.fullName,
        dni: passenger.dni,
        phone: passenger.phone,
        dob: dobDate,
        family: passenger.family,
        nationality: passenger.nationality || 'Argentina',
        tierId: passenger.tierId || 'adult',
        isCompanion: false
    }])
  }

  const removePassenger = (passengerId: string) => {
    if (loggedInUser && passengerId === loggedInUser.id) return; 
    setBookingPassengers(prev => prev.filter(p => p.id !== passengerId));
    setInsuredGuestIds(prev => prev.filter(id => id !== passengerId));
  }

  const handlePassengerChange = (passengerId: string, field: keyof BookingPassenger, value: any) => {
    setBookingPassengers(prev => prev.map(p => 
        p.id === passengerId ? { ...p, [field]: value } : p
    ));
  }
  const handleGuestInsurance = (passengerId: string, checked: boolean) => {
    setInsuredGuestIds(prev => checked ? [...prev, passengerId] : prev.filter(id => id !== passengerId));
  }

  const childTier = tour?.pricingTiers?.find(t => t.name.toLowerCase().includes('niño') || t.name.toLowerCase().includes('menor'));

  const totalPrice = useMemo(() => {
    if (!tour) return 0;
    const basePrice = bookingPassengers.reduce((total, p) => {
        const age = calculateAge(p.dob);
        let tierPrice = tour.price;
        if (childTier && age < 12) { tierPrice = childTier.price; }
        return total + tierPrice;
    }, 0);
    const insuranceCost = (tour.insurance?.active ? insuredGuestIds.length * tour.insurance.cost : 0);
    return basePrice + insuranceCost;
  }, [tour, bookingPassengers, childTier, insuredGuestIds]);

  const handleConfirmReservation = async () => {
    if (!tour || isSubmitting) return;

    for (const passenger of bookingPassengers) {
      if (!isProfileComplete(passenger)) {
        toast({
          title: "Datos incompletos",
          description: `Por favor, completá nombre, DNI y fecha de nacimiento para todos los pasajeros. Falta información para "${passenger.fullName || 'un pasajero'}".`,
          variant: "destructive"
        });
        return;
      }
    }
    
    setIsSubmitting(true);
    
    if (bookingPassengers.length === 0) {
        toast({ title: "No hay pasajeros", description: "Debés añadir al menos un pasajero.", variant: "destructive" });
        setIsSubmitting(false);
        return;
    }
    
    const reservationsForThisTour = await getReservationsByTripId(tour.id, { forceRefresh: true });

    const occupiedSeats = reservationsForThisTour.reduce((sum, r) => sum + r.paxCount, 0);
    const stillAvailable = totalCapacity - occupiedSeats;

    if (bookingPassengers.length > stillAvailable) {
        toast({ title: "¡Cupos Agotados!", description: "Lo sentimos, los lugares se agotaron mientras completabas tus datos.", variant: "destructive", duration: 7000 });
        setIsLoading(true);
        const tourData = await getTourById(id as string);
        if (tourData) setTour(tourData);
        setIsLoading(false);
        setIsSubmitting(false);
        return;
    }

    const passengerIdsInTour = new Set(reservationsForThisTour.flatMap(r => r.passengerIds));
    const bookingDnis = bookingPassengers.map(bp => bp.dni).filter((d): d is string => Boolean(d));
    const matchedPassengersByDni = await getPassengersByDnis(bookingDnis);
    const matchedByDniMap = new Map<string, Passenger>();
    for (const p of [...allPassengers, ...matchedPassengersByDni]) {
        if (p.dni) matchedByDniMap.set(String(p.dni).trim(), p);
    }

    for (const bp of bookingPassengers) {
        const cleanDni = bp.dni ? String(bp.dni).trim() : '';
        const existingMatch = cleanDni ? matchedByDniMap.get(cleanDni) : undefined;
        const alreadyInTour =
            (!bp.isNew && passengerIdsInTour.has(bp.id)) ||
            (existingMatch ? passengerIdsInTour.has(existingMatch.id) : false);
        if (alreadyInTour) {
            toast({
                title: "Pasajero ya registrado",
                description: `El pasajero ${bp.fullName} con DNI ${bp.dni} ya tiene una reserva para este viaje.`,
                variant: "destructive",
                duration: 7000
            });
            setIsSubmitting(false);
            return;
        }
    }

    if (!bookingPassengers[0]?.dni) {
      toast({ title: "Faltan datos", description: "El pasajero principal debe tener un DNI.", variant: "destructive" });
      setIsSubmitting(false);
      return;
    }
    
    const passengerIdsToSave: string[] = [];
    const savedPassengerSnapshots = new Map<string, Passenger>();
    const mainPassengerData = bookingPassengers[0];
    const familyName = mainPassengerData.family || (mainPassengerData.fullName ? `Familia ${mainPassengerData.fullName.split(' ').pop()}` : '');

    for (const bp of bookingPassengers) {
        let passengerIdToSave: string;

        if (bp.isNew) {
            const cleanDni = bp.dni ? String(bp.dni).trim() : '';
            const existingPassenger = cleanDni ? matchedByDniMap.get(cleanDni) : undefined;
            if (existingPassenger) {
                passengerIdToSave = existingPassenger.id;
                savedPassengerSnapshots.set(existingPassenger.id, existingPassenger);
            } else {
                 const newPassenger: Omit<Passenger, 'id'> = {
                    fullName: bp.fullName.trim(),
                    dni: bp.dni,
                    phone: bp.phone,
                    dob: bp.dob,
                    family: bp.isCompanion ? '' : familyName,
                    ...((!bp.isCompanion && loggedInUser) ? { familyOwner: loggedInUser.id } : {}),
                    nationality: bp.nationality,
                    tierId: bp.tierId,
                 };
                 passengerIdToSave = await savePassenger(newPassenger);
                 savedPassengerSnapshots.set(passengerIdToSave, { id: passengerIdToSave, ...newPassenger } as Passenger);
            }
        } else {
            const existingLocal = allPassengers.find(p => p.id === bp.id);
            const passengerToUpdate: Partial<Passenger> = { id: bp.id };
            let needsUpdate = false;
            if (bp.phone && !existingLocal?.phone) {
                 passengerToUpdate.phone = bp.phone;
                 needsUpdate = true;
            }
            if (bp.dob && !existingLocal?.dob) {
                 passengerToUpdate.dob = bp.dob;
                 needsUpdate = true;
            }
            if (needsUpdate) {
                await savePassenger(passengerToUpdate, bp.id);
            }
            passengerIdToSave = bp.id;
            savedPassengerSnapshots.set(bp.id, {
                ...(existingLocal || {}),
                id: bp.id,
                fullName: bp.fullName,
                dni: bp.dni,
                phone: bp.phone || existingLocal?.phone,
                dob: bp.dob || existingLocal?.dob,
            } as Passenger);
        }
        passengerIdsToSave.push(passengerIdToSave);
    }

    const updatedLocalPassengers = Array.from(
        new Map<string, Passenger>([
            ...allPassengers.map((p): [string, Passenger] => [p.id, p]),
            ...Array.from(savedPassengerSnapshots.entries()),
        ]).values()
    );
    setAllPassengers(updatedLocalPassengers);

    const finalMainPassenger =
        savedPassengerSnapshots.get(passengerIdsToSave[0]) ||
        (await getDocumentById<Passenger>('passengers', passengerIdsToSave[0], { forceRefresh: true }));
    
    if (!finalMainPassenger) {
        toast({ title: "Error", description: "No se pudo encontrar al pasajero principal.", variant: "destructive" });
        setIsSubmitting(false);
        return;
    }
    
    const creator: CreatorContext = {
      by: loggedInUser?.id || finalMainPassenger.id,
      role: userRole || 'client',
    };

    const canSelectSeats = Boolean(devFlags.realtimeSeatSelection && tour?.allowClientSeatSelection);
    let finalAssignedSeats: AssignedSeat[] = [];
    if (canSelectSeats && selectedSeats.length > 0) {
      // Fresh conflict check against latest reservations for this trip
      const latestTripRes = await getReservationsByTripId(tour!.id).catch(() => reservations);
      const taken = new Set<string>();
      for (const r of latestTripRes) {
        for (const s of r.assignedSeats || []) {
          taken.add(`${s.unit || 1}:${String(s.seatId)}`);
        }
      }
      const conflict = selectedSeats.find((s) => taken.has(`${s.unit}:${String(s.seatId)}`));
      if (conflict) {
        setReservations(latestTripRes);
        setSelectedSeats((prev) => prev.filter((s) => !taken.has(`${s.unit}:${String(s.seatId)}`)));
        toast({
          title: "Butaca recién ocupada",
          description: `La butaca ${conflict.seatId} acaba de ser reservada por otro viajero. Por favor elegí otra.`,
          variant: "destructive",
        });
        setIsSubmitting(false);
        return;
      }
      finalAssignedSeats = selectedSeats;
    }

    const newReservation: Omit<Reservation, 'id'> = {
        tripId: tour!.id,
        passenger: finalMainPassenger.fullName!,
        passengerIds: passengerIdsToSave,
        insuredPassengerIds: insuredGuestIds,
        paxCount: passengerIdsToSave.length,
        assignedSeats: finalAssignedSeats,
        assignedCabins: [],
        status: "Pendiente",
        paymentStatus: "Pendiente",
        sellerId: loggedInSellerId || 'unassigned',
        finalPrice: totalPrice,
        createdBy: creator
    };

    const reservationId = await saveReservation(newReservation);
    
    toast({ title: "¡Solicitud Enviada!", description: `Tu reserva para ${tour?.destination} ha sido recibida.`, duration: 3000 });

    const confirmationData = { reservation: {id: reservationId, ...newReservation}, tour: tour, seller: sellers.find(s => s.id === (loggedInSellerId || 'unassigned')), mainPassenger: finalMainPassenger };
    sessionStorage.setItem('ytl_last_reservation', JSON.stringify(confirmationData));
    
    router.push('/booking/confirmation');
  }

  const handleConfirmOnlinePayment = async () => {
    if (!tour || !devFlags.onlinePaymentGateway || !tour.enableOnlinePayment) return;
    if (bookingPassengers.length === 0 || !bookingPassengers.every(isProfileComplete)) {
      toast({ title: "Faltan datos", description: "Completá los datos de todos los pasajeros antes de continuar.", variant: "destructive" });
      return;
    }
    setIsStartingOnlinePay(true);
    setIsSubmitting(true);
    try {
      // Reuse the exact same validation & seat conflict check before creating the reservation
      const latestTripRes = await getReservationsByTripId(tour.id).catch(() => reservations);
      let finalAssignedSeats: AssignedSeat[] = [];
      if (devFlags.realtimeSeatSelection && tour.allowClientSeatSelection && selectedSeats.length > 0) {
        const taken = new Set<string>();
        for (const r of latestTripRes) {
          for (const s of r.assignedSeats || []) {
            taken.add(`${s.unit || 1}:${String(s.seatId)}`);
          }
        }
        const conflict = selectedSeats.find((s) => taken.has(`${s.unit}:${String(s.seatId)}`));
        if (conflict) {
          setReservations(latestTripRes);
          setSelectedSeats((prev) => prev.filter((s) => !taken.has(`${s.unit}:${String(s.seatId)}`)));
          toast({
            title: "Butaca recién ocupada",
            description: `La butaca ${conflict.seatId} ya no está disponible. Elegí otra para continuar.`,
            variant: "destructive",
          });
          return;
        }
        finalAssignedSeats = selectedSeats;
      }

      const dnisToLookup = bookingPassengers.map((bp) => (bp.dni ? String(bp.dni).trim() : "")).filter(Boolean);
      const matchedByDni = await getPassengersByDnis(dnisToLookup);
      const matchedByDniMap = new Map(matchedByDni.map((p) => [String(p.dni).trim(), p]));

      const passengerIdsToSave: string[] = [];
      const savedSnapshots = new Map<string, Passenger>();
      const mainPassengerData = bookingPassengers[0];
      const familyName = mainPassengerData.family || (mainPassengerData.fullName ? `Familia ${mainPassengerData.fullName.split(' ').pop()}` : '');

      for (const bp of bookingPassengers) {
        let pid: string;
        if (bp.isNew) {
          const cleanDni = bp.dni ? String(bp.dni).trim() : '';
          const existing = cleanDni ? matchedByDniMap.get(cleanDni) : undefined;
          if (existing) {
            pid = existing.id;
            savedSnapshots.set(existing.id, existing);
          } else {
            const newP: Omit<Passenger, 'id'> = {
              fullName: bp.fullName.trim(),
              dni: bp.dni,
              phone: bp.phone,
              dob: bp.dob,
              family: bp.isCompanion ? '' : familyName,
              ...((!bp.isCompanion && loggedInUser) ? { familyOwner: loggedInUser.id } : {}),
              nationality: bp.nationality,
              tierId: bp.tierId,
            };
            pid = await savePassenger(newP);
            savedSnapshots.set(pid, { id: pid, ...newP } as Passenger);
          }
        } else {
          pid = bp.id;
          savedSnapshots.set(bp.id, bp as Passenger);
        }
        passengerIdsToSave.push(pid);
      }

      const finalMainPassenger = savedSnapshots.get(passengerIdsToSave[0]);
      if (!finalMainPassenger) throw new Error("No se encontró al pasajero principal.");

      const depositPercent = Math.max(10, Math.min(100, tour.onlineDepositPercent ?? 100));
      const amountToPay = Math.round((totalPrice * depositPercent) / 100);

      const newReservation: Omit<Reservation, 'id'> = {
        tripId: tour.id,
        passenger: finalMainPassenger.fullName!,
        passengerIds: passengerIdsToSave,
        insuredPassengerIds: insuredGuestIds,
        paxCount: passengerIdsToSave.length,
        assignedSeats: finalAssignedSeats,
        assignedCabins: [],
        status: "Pendiente",
        paymentStatus: "Pendiente",
        sellerId: loggedInSellerId || 'unassigned',
        finalPrice: totalPrice,
        onlinePayment: {
          status: 'pending',
          amount: amountToPay,
          depositPercent,
          createdAt: new Date().toISOString(),
        },
        createdBy: {
          by: loggedInUser?.id || finalMainPassenger.id,
          role: userRole || 'client',
        },
      };

      const reservationId = await saveReservation(newReservation);

      const res = await fetch('/api/payments/create-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reservationId,
          tripId: tour.id,
          destination: tour.destination,
          amount: amountToPay,
          currency: tour.currency || 'ARS',
          paxCount: passengerIdsToSave.length,
          payerName: finalMainPassenger.fullName,
          payerEmail: (finalMainPassenger as Passenger).email || '',
          customPaymentLink: tour.onlinePaymentLink || '',
        }),
      });
      const data = await res.json().catch(() => ({}));

      const confirmationData = {
        reservation: { id: reservationId, ...newReservation },
        tour,
        seller: sellers.find((s) => s.id === (loggedInSellerId || 'unassigned')),
        mainPassenger: finalMainPassenger,
      };
      sessionStorage.setItem('ytl_last_reservation', JSON.stringify(confirmationData));

      if (res.ok && data.checkoutUrl) {
        await saveReservation(
          {
            onlinePayment: {
              ...newReservation.onlinePayment,
              provider: data.provider,
              checkoutUrl: data.checkoutUrl,
              externalRef: data.preferenceId || reservationId,
            },
          },
          reservationId
        ).catch(() => {});
        window.location.assign(data.checkoutUrl);
        return;
      }

      toast({
        title: "Reserva guardada — continuá por WhatsApp",
        description: data.error || "No se pudo abrir la pasarela ahora; tu reserva ya quedó registrada.",
      });
      router.push('/booking/confirmation');
    } catch (err: any) {
      toast({
        title: "No se pudo iniciar el pago online",
        description: err?.message || "Probá nuevamente o solicitá tu reserva por WhatsApp.",
        variant: "destructive",
      });
    } finally {
      setIsStartingOnlinePay(false);
      setIsSubmitting(false);
    }
  };

  const handleUpdateBookingPassenger = async (updatedData: Passenger) => {
    setBookingPassengers(prev =>
        prev.map(p => (p.id === updatedData.id ? { ...p, ...updatedData } : p))
    );
    setEditingMember(null);
    toast({ title: "Datos del pasajero actualizados." });
  }

  const currencySymbol = tour?.currency === 'USD' ? 'U$S' : '$';
  const isSoldOut = availableSeats <= 0;
  
  const isBookingDisabled = isSoldOut || isSubmitting || geoStatus !== 'allowed';
  const totalPassengers = bookingPassengers.length;
  const allPassengersDataComplete = bookingPassengers.every(isProfileComplete);
  
  const formattedPresentationTime = formatTimeWithUnit(tour?.presentationTime);
  const formattedDepartureTime = formatTimeWithUnit(tour?.departureTime);

  const allMedia = useMemo(() => {
    if (!tour) return [];
    const media: (GalleryItem & { isNew?: boolean })[] = [];
    if (tour.backgroundImage) {
      media.push({ id: 'bg-image', url: tour.backgroundImage, type: 'image' });
    }
    if (tour.gallery) {
      tour.gallery.forEach(item => {
        if (item.url !== tour.backgroundImage) {
          media.push(item);
        }
      });
    }
    return media.filter((v, i, a) => a.findIndex(t => t.url === v.url) === i);
  }, [tour]);

  const displayedMedia = activeMedia || (allMedia.length > 0 ? { url: allMedia[0].url, type: allMedia[0].type } : null);
  const categoryInfo = tour?.category ? CATEGORY_META[tour.category] : null;
  const CategoryIcon = categoryInfo?.icon || Compass;

  useNotificationHighlight({ ready: !isLoading && Boolean(tour) });

  if (isLoading) {
    return <div className="flex items-center justify-center min-h-screen"><Loader2 className="w-10 h-10 animate-spin text-primary"/></div>;
  }
  
  if (!tour) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen text-center p-4">
          <h1 className="text-2xl font-headline font-bold">Viaje no encontrado</h1>
          <p className="text-muted-foreground mt-1">Este viaje ya no está disponible o el enlace es incorrecto.</p>
          <Button asChild className="mt-5 rounded-xl"><Link href="/tours">Ver otros viajes</Link></Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-background pb-24 lg:pb-0">
      {editingMember && (
          <PassengerForm
              isOpen={!!editingMember}
              onOpenChange={() => setEditingMember(null)}
              onSave={handleUpdateBookingPassenger}
              passenger={editingMember}
              hideBoardingPoint={true}
              hideFamilyInput={true}
          />
      )}
      <Dialog open={showPassengerTypeDialog} onOpenChange={setShowPassengerTypeDialog}>
          <DialogContent className="max-w-xs rounded-2xl">
              <DialogHeader>
                  <DialogTitle className="font-headline">Añadir Pasajero</DialogTitle>
                  <DialogDescription>¿Qué relación tiene con vos?</DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3 py-2">
                  <button
                      className="flex flex-col items-center gap-2 py-5 px-3 rounded-xl border border-border hover:border-primary hover:bg-primary/5 transition-colors text-center"
                      onClick={() => handleAddGuestPassenger('familiar')}
                  >
                      <Users className="w-7 h-7 text-primary"/>
                      <span className="font-semibold text-sm">Familiar</span>
                      <span className="text-xs text-muted-foreground">Se agrega a tu grupo familiar</span>
                  </button>
                  <button
                      className="flex flex-col items-center gap-2 py-5 px-3 rounded-xl border border-border hover:border-primary/40 hover:bg-muted/50 transition-colors text-center"
                      onClick={() => handleAddGuestPassenger('acompanante')}
                  >
                      <UserPlus className="w-7 h-7 text-muted-foreground"/>
                      <span className="font-semibold text-sm">Acompañante</span>
                      <span className="text-xs text-muted-foreground">Solo para este viaje</span>
                  </button>
              </div>
          </DialogContent>
      </Dialog>

      <SiteHeader />

      <main className="flex-1 py-8 md:py-12">
        <div className="container">
          {/* Top Breadcrumb & Category Separation Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 pb-4 border-b border-border/60">
            <div className="flex items-center gap-2 text-sm">
              <Button variant="ghost" size="sm" onClick={() => router.back()} className="rounded-xl -ml-2 text-muted-foreground hover:text-foreground">
                <ArrowLeft className="mr-1.5 h-4 w-4" />
                Volver
              </Button>
              <span className="text-border">/</span>
              <Link href="/tours" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors font-medium">
                Viajes
              </Link>
              {categoryInfo && tour.category && (
                <>
                  <span className="text-border">/</span>
                  <Link
                    href={`/tours?category=${tour.category}`}
                    prefetch={false}
                    className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
                  >
                    <CategoryIcon className="w-3.5 h-3.5" />
                    {categoryInfo.label}
                  </Link>
                </>
              )}
            </div>

            {/* Category Switcher Links in Booking View */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <span className="text-xs text-muted-foreground mr-1 hidden md:inline">Categorías:</span>
              {(['miniturismo', 'nacional', 'internacional'] as const).map((catKey) => {
                const meta = CATEGORY_META[catKey];
                const Icon = meta.icon;
                const isCurrentCat = tour.category === catKey;
                return (
                  <Link
                    key={catKey}
                    href={`/tours?category=${catKey}`}
                    prefetch={false}
                    className={cn(
                      "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap border",
                      isCurrentCat
                        ? "bg-primary/10 text-primary border-primary/30"
                        : "bg-card text-muted-foreground border-border/70 hover:text-foreground hover:border-border"
                    )}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {meta.label}
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
            {/* Left Column: Media Gallery, Trip Info, and Passenger Forms */}
            <div className="lg:col-span-8 space-y-8">
                <Card data-notif-target="booking-card" className="overflow-hidden rounded-2xl border-border/80 shadow-sm">
                    <CardContent className="p-0">
                        {/* Primary Interactive Media Viewer */}
                        {displayedMedia && (
                          <div className="relative w-full aspect-[16/10] bg-muted overflow-hidden">
                            {displayedMedia.type === 'image' ? (
                              <Image
                                src={getDisplayUrl(displayedMedia.url)}
                                alt={tour.destination}
                                fill
                                sizes="(max-width: 1024px) 100vw, 66vw"
                                loading="eager"
                                className="object-cover"
                              />
                            ) : (
                              <video
                                src={getDisplayUrl(displayedMedia.url)}
                                className="w-full h-full object-cover"
                                controls
                                autoPlay
                                muted
                                loop
                                playsInline
                              />
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/30 pointer-events-none" />
                            <div className="absolute top-4 left-4 right-4 flex items-center justify-between text-xs font-semibold uppercase tracking-widest text-white/95 drop-shadow">
                              <span>
                                {categoryInfo ? `Reserva · ${categoryInfo.label}` : 'Reserva de Viaje'}
                              </span>
                              {tour.days && tour.nights ? (
                                <span>{tour.days} Días / {tour.nights} Noches</span>
                              ) : null}
                            </div>
                          </div>
                        )}

                        {/* Interactive Thumbnail Strip */}
                        {allMedia.length > 1 && (
                          <div className="flex items-center gap-2.5 p-3.5 bg-muted/30 border-b border-border/60 overflow-x-auto no-scrollbar">
                            {allMedia.map((item, idx) => {
                              const isSelected = displayedMedia?.url === item.url;
                              return (
                                <button
                                  key={item.id || idx}
                                  type="button"
                                  onClick={() => setActiveMedia({ url: item.url, type: item.type })}
                                  className={cn(
                                    "relative h-16 w-24 rounded-xl overflow-hidden shrink-0 border-2 transition-all",
                                    isSelected
                                      ? "border-primary ring-2 ring-primary/20 scale-[1.02]"
                                      : "border-transparent opacity-70 hover:opacity-100"
                                  )}
                                >
                                  {item.type === 'image' ? (
                                    <Image
                                      src={getDisplayUrl(item.url)}
                                      alt={`${tour.destination} miniatura ${idx + 1}`}
                                      fill
                                      className="object-cover"
                                    />
                                  ) : (
                                    <div className="w-full h-full bg-black/80 flex items-center justify-center text-white">
                                      <Video className="w-5 h-5" />
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        
                        {/* Trip Details Header */}
                        <div className="p-6 sm:p-8 bg-card space-y-6">
                            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                              <div>
                                {categoryInfo && (
                                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary mb-1.5">
                                    {categoryInfo.label} — {categoryInfo.sub}
                                  </p>
                                )}
                                <h1 className="text-3xl sm:text-4xl font-bold font-headline tracking-tight text-foreground">
                                  {tour.destination}
                                </h1>
                              </div>
                              <div className="sm:text-right">
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                  Valor por persona
                                </p>
                                <p className="text-2xl sm:text-3xl font-extrabold font-headline text-primary tabular-nums">
                                  {currencySymbol}{Number(tour.price).toLocaleString('es-AR')}
                                </p>
                              </div>
                            </div>

                            {/* Key Highlights 4-Grid */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                                <div className="p-3.5 rounded-xl border border-border/70 bg-background/60 flex items-start gap-3">
                                    <CalendarIcon className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                                    <div>
                                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Fecha de salida</p>
                                        <p className="text-sm font-semibold text-foreground mt-0.5 capitalize">
                                            {new Date(tour.date).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                                        </p>
                                    </div>
                                </div>

                                {(tour.departurePoint || tour.origin) && (
                                    <div className="p-3.5 rounded-xl border border-border/70 bg-background/60 flex items-start gap-3">
                                        <MapPin className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                                        <div>
                                            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Punto de salida</p>
                                            <p className="text-sm font-semibold text-foreground mt-0.5 line-clamp-2">
                                                {tour.departurePoint || tour.origin}
                                            </p>
                                        </div>
                                    </div>
                                )}

                                {(formattedPresentationTime || formattedDepartureTime) && (
                                    <div className="p-3.5 rounded-xl border border-border/70 bg-background/60 flex items-start gap-3">
                                        <ClockIcon className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                                        <div>
                                            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Horarios</p>
                                            <p className="text-sm font-semibold text-foreground mt-0.5">
                                                {formattedDepartureTime ? `Salida ${formattedDepartureTime}` : `Pres. ${formattedPresentationTime}`}
                                            </p>
                                        </div>
                                    </div>
                                )}

                                <div className="p-3.5 rounded-xl border border-border/70 bg-background/60 flex items-start gap-3">
                                    <TicketIcon className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                                    <div>
                                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Disponibilidad</p>
                                        <p className={cn("text-sm font-bold mt-0.5 tabular-nums", availableSeats > 5 ? "text-emerald-600" : "text-amber-600")}>
                                            {isSoldOut ? 'Cupos agotados' : `${availableSeats} lugares libres`}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {tour.description && <CollapsibleDescription text={tour.description} />}
                        </div>
                    </CardContent>
                </Card>

                {/* Passenger Form Section */}
                <div id="passengers-form-section">
                  {existingReservationForUser ? (
                      <Card className="bg-primary/5 border-primary/40 rounded-2xl">
                          <CardHeader className="text-center">
                              <CardTitle className="font-headline">Ya tenés una reserva activa para este viaje</CardTitle>
                              <CardDescription>
                                  Detectamos que ya tenés una reserva registrada para esta salida. Si querés modificarla, sumar más personas o tenés alguna consulta, comunicate con nosotros.
                              </CardDescription>
                          </CardHeader>
                      </Card>
                  ) : (geoStatus !== 'allowed') ? (
                       <GeoVerificationCard 
                          status={geoStatus}
                          onAllow={checkBrowserPermission}
                          onManualSubmit={checkManualLocation}
                          onResetLocation={resetLocation}
                          manualLocation={manualLocation}
                          mainWhatsappNumber={mainWhatsappNumber}
                          tourId={tour?.id}
                          tourDestination={tour?.destination}
                      />
                  ) : (
                      <fieldset disabled={isSubmitting}>
                          <Card className={cn("rounded-2xl border-border/80 shadow-sm", isSubmitting && "bg-muted/50")}>
                              <CardHeader className="pb-4 border-b border-border/60">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                  <div>
                                    <CardTitle className="flex items-center gap-2.5 text-xl sm:text-2xl font-headline">
                                      <UsersIcon className="w-6 h-6 text-primary"/>
                                      Datos de los Pasajeros
                                    </CardTitle>
                                    <CardDescription className="mt-1">
                                      {isSoldOut ? 'Este viaje está agotado.' : 'Completá los datos de cada viajero para generar tu solicitud de reserva.'}
                                    </CardDescription>
                                  </div>
                                  <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                                    {bookingPassengers.length} {bookingPassengers.length === 1 ? 'pasajero' : 'pasajeros'}
                                  </span>
                                </div>
                              </CardHeader>
                              
                              <CardContent className="space-y-5 pt-6">
                                  {bookingPassengers.map((passenger, index) => {
                                      const isMainPassenger = index === 0;
                                      const complete = isProfileComplete(passenger);
                                      return (
                                          <div key={passenger.id} className="p-5 border border-border/80 rounded-2xl bg-background/70 space-y-4">
                                              <div className="flex justify-between items-center">
                                                  <div className="flex items-center gap-2.5">
                                                      <span className="h-6 w-6 rounded-lg bg-primary/10 text-primary text-xs font-bold flex items-center justify-center tabular-nums">
                                                        {index + 1}
                                                      </span>
                                                      <h3 className="font-headline font-bold text-base sm:text-lg">
                                                        {isMainPassenger ? 'Pasajero Principal' : (passenger.isCompanion === false ? 'Familiar' : 'Acompañante')}
                                                      </h3>
                                                  </div>
                                                  {!isMainPassenger && (
                                                      <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10" onClick={() => removePassenger(passenger.id)}>
                                                        <Trash2 className="w-4 h-4"/>
                                                      </Button>
                                                  )}
                                              </div>
                                              {complete && !passenger.isNew ? (
                                                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-muted/40 border border-border/60">
                                                      <div className="flex items-center gap-2.5">
                                                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                                        <div>
                                                          <p className="font-semibold text-sm">{passenger.fullName}</p>
                                                          <p className="text-xs text-muted-foreground tabular-nums">DNI {passenger.dni}</p>
                                                        </div>
                                                      </div>
                                                      <Button variant="outline" size="sm" className="rounded-xl" onClick={() => setEditingMember(passenger as BookingPassenger)}>
                                                        Editar datos
                                                      </Button>
                                                  </div>
                                              ) : (
                                                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                                      <div className="space-y-1.5">
                                                        <Label>Nombre y Apellido Completo</Label>
                                                        <Input value={passenger.fullName} onChange={(e) => handlePassengerChange(passenger.id, 'fullName', e.target.value)} placeholder="Ej: Juan Carlos Pérez" className="rounded-xl" />
                                                      </div>
                                                      <div className="space-y-1.5">
                                                        <Label>DNI (sin puntos)</Label>
                                                        <Input value={passenger.dni} onChange={(e) => handlePassengerChange(passenger.id, 'dni', e.target.value)} placeholder="Ej: 35123456" className="rounded-xl tabular-nums" />
                                                      </div>
                                                      {isMainPassenger && (
                                                        <div className="space-y-1.5">
                                                          <Label>Teléfono de contacto (WhatsApp)</Label>
                                                          <Input value={passenger.phone || ''} onChange={(e) => handlePassengerChange(passenger.id, 'phone', e.target.value)} placeholder="Ej: 3412233445" className="rounded-xl tabular-nums" />
                                                        </div>
                                                      )}
                                                      <div className="space-y-1.5">
                                                        <Label>Fecha de nacimiento</Label>
                                                        <DatePicker date={passenger.dob} setDate={(d) => handlePassengerChange(passenger.id, 'dob', d)} placeholder="Seleccionar fecha" captionLayout="dropdown-buttons" fromYear={new Date().getFullYear() - 100} toYear={new Date().getFullYear()} />
                                                      </div>
                                                  </div>
                                              )}

                                              {tour.insurance?.active && (
                                                <div className="pt-2 border-t border-border/50 flex items-center justify-between gap-2">
                                                  <label htmlFor={`ins-${passenger.id}`} className="flex items-center gap-2 text-xs sm:text-sm font-medium cursor-pointer">
                                                    <Checkbox
                                                      id={`ins-${passenger.id}`}
                                                      checked={insuredGuestIds.includes(passenger.id)}
                                                      onCheckedChange={(checked) => handleGuestInsurance(passenger.id, checked === true)}
                                                    />
                                                    <span>Sumar asistencia médica para este pasajero (+{currencySymbol}{tour.insurance.cost.toLocaleString('es-AR')})</span>
                                                  </label>
                                                </div>
                                              )}
                                          </div>
                                      )
                                  })}
                                  
                                  {familyMembers.length > 0 && (
                                      <div className="p-4 border border-border/70 rounded-2xl bg-muted/20 space-y-3">
                                          <Label className="font-headline font-bold flex items-center gap-2 text-sm">
                                            <Users className="w-4 h-4 text-primary" />
                                            Añadir rápido desde mi grupo familiar
                                          </Label>
                                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                            {familyMembers.map(member => {
                                                const isMemberComplete = isProfileComplete(member);
                                                const isSelected = bookingPassengers.some(bp => bp.id === member.id);
                                                return (
                                                    <div key={member.id} className="flex items-center justify-between p-2.5 rounded-xl border border-border/60 bg-background hover:border-primary/40 transition-colors">
                                                        <div className="flex items-center gap-2.5">
                                                            <Checkbox id={`member-${member.id}`} checked={isSelected} onCheckedChange={(checked) => checked === true ? addFamilyMemberToBooking(member) : removePassenger(member.id)} />
                                                            <Label htmlFor={`member-${member.id}`} className="font-medium text-sm cursor-pointer">{member.fullName}</Label>
                                                        </div>
                                                        {!isMemberComplete && (
                                                            <Button variant="outline" size="sm" className="h-7 text-xs rounded-lg" onClick={() => setEditingMember(member as BookingPassenger)}>Completar</Button>
                                                        )}
                                                    </div>
                                                )
                                            })}
                                          </div>
                                      </div>
                                  )}

                                  {bookingPassengers.length < availableSeats && (
                                    <Button variant="outline" onClick={addPassenger} className="rounded-xl font-semibold">
                                      <PlusIcon className="mr-2 h-4 w-4"/>
                                      Añadir otro pasajero
                                    </Button>
                                  )}
                              </CardContent>
                          </Card>

                          {devFlags.realtimeSeatSelection && tour.allowClientSeatSelection && (
                            <ClientSeatPicker
                              tour={tour}
                              reservations={reservations}
                              layoutConfig={layoutConfig}
                              requiredCount={Math.max(1, bookingPassengers.length)}
                              selectedSeats={selectedSeats}
                              onChange={setSelectedSeats}
                              disabled={isSubmitting || isSoldOut}
                            />
                          )}
                      </fieldset>
                  )}
                </div>
            </div>

            {/* Right Column: Sticky Reservation Summary */}
            <div className="lg:col-span-4">
              <Card className="sticky top-24 rounded-2xl border-border/80 shadow-lg">
                <CardHeader className="pb-4 border-b border-border/60">
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center gap-2.5 text-xl font-headline">
                      <TicketIcon className="w-5 h-5 text-primary" />
                      Resumen de Reserva
                    </CardTitle>
                    {categoryInfo && (
                      <span className="text-[11px] font-semibold uppercase tracking-widest text-primary">
                        {categoryInfo.label}
                      </span>
                    )}
                  </div>
                  <CardDescription className="flex justify-between items-center pt-1 text-xs">
                    <span className="tabular-nums">Pasajeros: <strong>{bookingPassengers.length}</strong></span>
                    <span className={cn("font-semibold tabular-nums", availableSeats > 5 ? "text-emerald-600" : "text-amber-600")}>
                      {availableSeats} disponibles
                    </span>
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-5 pt-5">
                  <div className="p-4 space-y-2.5 rounded-xl bg-muted/40 border border-border/60 text-sm">
                      {totalPassengers > 0 && (
                          bookingPassengers.map((p, index) => {
                          const age = calculateAge(p.dob);
                          let price = tour.price;
                          if (childTier && age < 12) { price = childTier.price; }
                          return (
                            <div key={p.id || index} className="flex justify-between items-center font-medium">
                              <span className="truncate pr-2 text-foreground/85">{p.fullName || `Pasajero ${index + 1}`}</span>
                              <span className="font-semibold tabular-nums shrink-0">{currencySymbol}{price.toLocaleString('es-AR')}</span>
                            </div>
                          );
                          })
                      )}
                      
                      {tour.insurance?.active && insuredGuestIds.length > 0 && (
                          <div className="flex justify-between font-medium text-xs border-t pt-2.5 mt-2 border-border/60">
                              <span className="flex items-center gap-1.5 text-emerald-700">
                                <ShieldCheck className="w-4 h-4"/>
                                Seguro Médico ({insuredGuestIds.length})
                              </span>
                              <span className="tabular-nums font-semibold">
                                {currencySymbol}{(insuredGuestIds.length * tour.insurance.cost).toLocaleString('es-AR')}
                              </span>
                          </div>
                      )}
                  </div>

                  <Separator />

                  <div className="flex items-baseline justify-between">
                      <div>
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">Total estimado</span>
                        <span className="text-xs text-muted-foreground">Impuestos incluidos</span>
                      </div>
                      <span className="text-3xl font-extrabold font-headline text-foreground tabular-nums">
                        {currencySymbol}{totalPrice.toLocaleString('es-AR')}
                      </span>
                  </div>

                  {isSoldOut ? (
                      <Button className="w-full text-base h-12 rounded-xl font-bold" size="lg" disabled>
                        CUPOS AGOTADOS
                      </Button>
                  ) : (
                      <div className="space-y-2.5">
                          {devFlags.onlinePaymentGateway && tour.enableOnlinePayment && (
                            <Button
                              type="button"
                              className="w-full text-base h-12 rounded-xl font-semibold shadow-md bg-emerald-600 hover:bg-emerald-700 text-white"
                              size="lg"
                              onClick={handleConfirmOnlinePayment}
                              disabled={isBookingDisabled || totalPassengers === 0 || !allPassengersDataComplete || isStartingOnlinePay}
                            >
                              {isStartingOnlinePay ? (
                                <Loader2 className="w-5 h-5 animate-spin" />
                              ) : (
                                <>
                                  <CreditCard className="w-4 h-4 mr-2" />
                                  {(tour.onlineDepositPercent ?? 100) < 100
                                    ? `Pagar seña online (${tour.onlineDepositPercent}%)`
                                    : "Pagar online ahora"}
                                </>
                              )}
                            </Button>
                          )}
                          <Button
                            variant={devFlags.onlinePaymentGateway && tour.enableOnlinePayment ? "outline" : "default"}
                            className="w-full text-base h-12 rounded-xl font-semibold shadow-md group"
                            size="lg"
                            onClick={handleConfirmReservation}
                            disabled={isBookingDisabled || totalPassengers === 0 || !allPassengersDataComplete}
                          >
                              {isSubmitting && !isStartingOnlinePay ? <Loader2 className="w-5 h-5 animate-spin"/> : (
                                devFlags.onlinePaymentGateway && tour.enableOnlinePayment
                                  ? 'Reservar por WhatsApp (clásico)'
                                  : 'Solicitar Reserva'
                              )}
                              {!isSubmitting && <ArrowRight className="w-4 h-4 ml-2 transition-transform duration-300 group-hover:translate-x-1" />}
                          </Button>
                          <p className="text-xs text-muted-foreground text-center leading-relaxed">
                            {devFlags.onlinePaymentGateway && tour.enableOnlinePayment
                              ? "Podés abonar online al instante o coordinar el pago por WhatsApp como siempre."
                              : "El pago y la seña se coordinan directamente por WhatsApp al confirmar tu solicitud."}
                          </p>
                      </div>
                  )}

                  {tour.isPublic && (
                    <div className="pt-2 border-t border-border/60">
                      <WhatsAppTripInfoButton
                        tourId={tour.id}
                        destination={tour.destination}
                        defaultPhone={bookingPassengers[0]?.phone || ""}
                        agencyWhatsapp={mainWhatsappNumber}
                      />
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </main>

      {/* Fixed Mobile Bottom Reservation Bar */}
      {!existingReservationForUser && (
        <div className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-background/95 backdrop-blur-xl border-t border-border/80 px-4 py-3 shadow-2xl">
          <div className="container flex items-center justify-between gap-4 px-0 pr-16">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Total ({totalPassengers} {totalPassengers === 1 ? 'pasajero' : 'pasajeros'})
              </p>
              <p className="text-xl font-extrabold font-headline text-foreground tabular-nums leading-tight">
                {currencySymbol}{totalPrice.toLocaleString('es-AR')}
              </p>
            </div>
            {isSoldOut ? (
              <Button disabled className="rounded-xl font-bold px-6">Agotado</Button>
            ) : (!allPassengersDataComplete || geoStatus !== 'allowed') ? (
              <Button
                type="button"
                className="rounded-xl font-semibold px-5 h-11"
                onClick={() => {
                  document.getElementById('passengers-form-section')?.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                Completar datos
              </Button>
            ) : (
              <Button
                type="button"
                className="rounded-xl font-semibold px-5 h-11 shadow-sm"
                onClick={handleConfirmReservation}
                disabled={isBookingDisabled}
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Solicitar Reserva'}
                {!isSubmitting && <ArrowRight className="w-4 h-4 ml-1.5" />}
              </Button>
            )}
          </div>
        </div>
      )}

      <SiteFooter />
    </div>
  )
}

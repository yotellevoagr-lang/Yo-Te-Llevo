
"use client"

import { useState, useMemo, useEffect, useCallback } from "react"
import dynamic from "next/dynamic"
import { useNotificationHighlight, type NotificationTargetParams } from "@/hooks/use-notification-highlight"
import {
  Card,
  CardContent,
} from "@/components/ui/card"
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { PlusCircle, MoreHorizontal, Edit, Trash2, FileText, ShieldAlert, Compass, MapPin, Globe, HelpCircle, Archive, ArchiveRestore, ChevronLeft, ChevronRight, Layers } from "lucide-react"
import type { Tour, TourCategory, Reservation, LayoutCategory, TransportUnit, BoardingPoint, GeneralSettings, CustomLayoutConfig } from "@/lib/types"
import { TOUR_CATEGORY_LABELS } from "@/lib/types"
import { TripForm } from "@/components/admin/trip-form"
import { isTourHistorical, paginateItems } from "@/lib/firestore-archive-utils"

const TripHubDialog = dynamic(
  () => import("@/components/admin/trip-hub-dialog").then((m) => m.TripHubDialog),
  { ssr: false }
);
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { useToast } from "@/hooks/use-toast"
import { getAllFromCollection_client, getDocumentById, saveTour, deleteDocument, saveDocument } from "@/lib/firestore-services"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { deleteFileFromStorage, deleteMultipleFilesFromStorage, isStorageUrl } from "@/lib/storage-service"


type GlobalTextType = 'observations' | 'cancellationPolicy' | null;
type CategoryFilterMode = 'all' | TourCategory | 'unassigned';

const MAX_POPUP_TOURS = 3;

export default function TripsPage() {
  const [tours, setTours] = useState<Tour[]>([])
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [boardingPoints, setBoardingPoints] = useState<BoardingPoint[]>([]);
  const [layoutConfig, setLayoutConfig] = useState<Record<LayoutCategory, Record<string, CustomLayoutConfig>>>({ vehicles: {}, airplanes: {}, cruises: {} });
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [selectedTour, setSelectedTour] = useState<Tour | null>(null)
  const [hubTour, setHubTour] = useState<Tour | null>(null)
  
  const [globalTextType, setGlobalTextType] = useState<GlobalTextType>(null);
  const [generalSettings, setGeneralSettings] = useState<GeneralSettings | null>(null);
  const [globalText, setGlobalText] = useState("");
  const { toast } = useToast();

  const fetchData = async () => {
    const [toursData, reservationsData, boardingPointsData, settingsData, layoutConfigData] = await Promise.all([
      getAllFromCollection_client<Tour>('tours'),
      getAllFromCollection_client<Reservation>('reservations'),
      getAllFromCollection_client<BoardingPoint>('boarding_points'),
      getDocumentById<GeneralSettings>('settings', 'general'),
      getDocumentById<any>('settings', 'layouts')
    ]);

    const processedTours = toursData.map(t => {
      // Firestore Timestamps need to be converted to JS Date objects
      const date = (t.date as any)?.toDate ? (t.date as any).toDate() : new Date(t.date);
      return { ...t, date };
    });

    setTours(processedTours);
    setReservations(reservationsData);
    setBoardingPoints(boardingPointsData);
    if(settingsData) {
      setGeneralSettings(settingsData);
    }
    if(layoutConfigData) setLayoutConfig(layoutConfigData);
  }

  useEffect(() => {
    fetchData();
  }, [])
  
  useEffect(() => {
    if (globalTextType === 'observations' && generalSettings) {
      setGlobalText(generalSettings.observations || "");
    } else if (globalTextType === 'cancellationPolicy' && generalSettings) {
      setGlobalText(generalSettings.cancellationPolicy || "");
    }
  }, [globalTextType, generalSettings]);

  const [filterMode, setFilterMode] = useState<'active' | 'all' | 'past' | 'archived'>('active');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilterMode>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const handleNotifTarget = useCallback((params: NotificationTargetParams) => {
    setCategoryFilter('all');
    if (params.highlight?.startsWith('trip:')) {
      setFilterMode('all');
    }
  }, []);

  useNotificationHighlight({
    ready: tours.length > 0,
    onTarget: handleNotifTarget,
  });

  const timeFilteredTours = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    return tours.filter(tour => {
      const historical = isTourHistorical(tour);
      if (filterMode === 'archived') return historical;
      if (historical) return false;
      if (!tour.date) return filterMode === 'all';
      const tourDate = (tour.date as any)?.toDate ? (tour.date as any).toDate() : new Date(tour.date);
      const isUpcoming = tourDate >= startOfToday;
      if (filterMode === 'active') return isUpcoming;
      if (filterMode === 'past') return !isUpcoming;
      return true; // 'all' (active + recent <= 6 months)
    });
  }, [tours, filterMode]);

  const categoryCounts = useMemo(() => {
    let miniturismo = 0;
    let nacional = 0;
    let internacional = 0;
    let unassigned = 0;
    timeFilteredTours.forEach(tour => {
      if (tour.category === 'miniturismo') miniturismo++;
      else if (tour.category === 'nacional') nacional++;
      else if (tour.category === 'internacional') internacional++;
      else unassigned++;
    });
    return {
      all: timeFilteredTours.length,
      miniturismo,
      nacional,
      internacional,
      unassigned,
    };
  }, [timeFilteredTours]);

  const activeTours = useMemo(() => {
    if (categoryFilter === 'all') return timeFilteredTours;
    if (categoryFilter === 'unassigned') return timeFilteredTours.filter(t => !t.category);
    return timeFilteredTours.filter(t => t.category === categoryFilter);
  }, [timeFilteredTours, categoryFilter]);

  useEffect(() => {
    setPage(1);
  }, [filterMode, categoryFilter, pageSize]);

  const paginatedTours = useMemo(
    () => paginateItems(activeTours, page, pageSize),
    [activeTours, page, pageSize]
  );

  const counts = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    let active = 0;
    let past = 0;
    let archived = 0;
    tours.forEach(tour => {
      if (isTourHistorical(tour)) {
        archived++;
        return;
      }
      if (!tour.date) return;
      const tourDate = (tour.date as any)?.toDate ? (tour.date as any).toDate() : new Date(tour.date);
      if (tourDate >= startOfToday) active++;
      else past++;
    });
    return { active, past, archived, total: active + past };
  }, [tours]);
  
  const getOccupiedCount = (tourId: string) => {
    return reservations
        .filter(r => r.tripId === tourId)
        .reduce((sum, r) => sum + r.paxCount, 0);
  }

  const getTourCapacity = (tour: Tour): number => {
    if (!tour.transportUnits || !layoutConfig) return 0;
    return tour.transportUnits.reduce((acc, unit) => {
        const config = layoutConfig[unit.category]?.[unit.type];
        return acc + (config?.capacity || 0);
    }, 0);
  }

  const getTransportUnitsByType = (tour: Tour): Partial<Record<LayoutCategory, number>> => {
    if (!tour.transportUnits) return {};
    return tour.transportUnits.reduce((acc, unit) => {
      acc[unit.category] = (acc[unit.category] || 0) + 1;
      return acc;
    }, {} as Partial<Record<LayoutCategory, number>>);
  };

  const activeTransportTypes = useMemo(() => {
    const types = new Set<LayoutCategory>();
    activeTours.forEach(tour => {
      if (tour.transportUnits) {
        tour.transportUnits.forEach(unit => types.add(unit.category));
      }
    });
    return Array.from(types);
  }, [activeTours]);

  const hasFeaturedTours = useMemo(() => activeTours.some(t => t.isFeatured), [activeTours]);

  const handleCreate = () => {
    setSelectedTour(null)
    setIsFormOpen(true)
  }

  const handleEdit = (tour: Tour) => {
    setSelectedTour(tour)
    setIsFormOpen(true)
  }

  const handleSave = async (tourData: Tour) => {
    const tourToSave: Partial<Tour> = { ...tourData };
    
    if (!tourToSave.id) {
        const globalSettings = await getDocumentById<GeneralSettings>('settings', 'general');
        tourToSave.observations = globalSettings?.observations || "";
        tourToSave.cancellationPolicy = globalSettings?.cancellationPolicy || "";
    }
    
    await saveTour(tourToSave, tourToSave.id);
    await fetchData();

    // Notify other tabs that data has changed
    window.dispatchEvent(new Event('storage'));

    setIsFormOpen(false);
    setSelectedTour(null);
    toast({title: "Viaje Guardado", description: "Los datos del viaje han sido actualizados."})
  };

  const handleDelete = async (tourId: string) => {
    try {
        const tourToDelete = tours.find(t => t.id === tourId);
        
        const reservationsToDelete = reservations.filter(r => r.tripId === tourId);
        for (const res of reservationsToDelete) {
            if (res.installments) {
                for (const inst of res.installments.details) {
                    if (inst.isPaid && inst.transactionId) {
                        await deleteDocument('transactions', inst.transactionId);
                    }
                }
            }
            await deleteDocument('reservations', res.id);
        }
        await deleteDocument('tours', tourId);
        
        if (tourToDelete) {
            const urlsToDelete: string[] = [];
            if (tourToDelete.backgroundImage && isStorageUrl(tourToDelete.backgroundImage)) {
                urlsToDelete.push(tourToDelete.backgroundImage);
            }
            if (tourToDelete.gallery && tourToDelete.gallery.length > 0) {
                for (const item of tourToDelete.gallery) {
                    if (isStorageUrl(item.url)) {
                        urlsToDelete.push(item.url);
                    }
                }
            }
            if (urlsToDelete.length > 0) {
                await deleteMultipleFilesFromStorage(urlsToDelete);
            }
        }
        
        await fetchData();
        window.dispatchEvent(new Event('storage'));
        toast({title: "Viaje Eliminado", description: "El viaje y todas sus reservas y transacciones asociadas han sido eliminados.", variant: "destructive"});
    } catch (error) {
        toast({ title: "Error al eliminar", description: "No se pudo completar la eliminación del viaje y sus datos asociados.", variant: "destructive" });
    }
  }
  
  const handleSaveGlobalText = async () => {
    if (!globalTextType) return;

    const currentSettings = await getDocumentById<GeneralSettings>('settings', 'general') || {};
    const updatedSettings: GeneralSettings = {
        ...currentSettings,
        [globalTextType]: globalText
    };

    await saveDocument('settings', updatedSettings, 'general');
    await fetchData();
    window.dispatchEvent(new Event('storage'));
    toast({ title: `Texto global de "${globalTextType === 'observations' ? 'Observaciones' : 'Política de Cancelación'}" guardado.` });
    setGlobalTextType(null);
  }

  const handleCategoryChange = async (tour: Tour, value: string) => {
    const newCategory = value === 'unassigned' ? undefined : (value as TourCategory);
    const updatedTour: Tour = { ...tour, category: newCategory };
    await saveTour(updatedTour, tour.id);
    setTours(prevTours => prevTours.map(t => t.id === tour.id ? updatedTour : t));
    window.dispatchEvent(new Event('storage'));
    toast({
      title: "Categoría actualizada",
      description: newCategory
        ? `El viaje "${tour.destination}" ahora está en ${TOUR_CATEGORY_LABELS[newCategory]}.`
        : `El viaje "${tour.destination}" quedó sin categoría asignada.`,
    });
  };

  const handleToggleChange = async (tour: Tour, field: 'isPublic' | 'isFeatured' | 'showAsPopup', value: boolean) => {
    const updatedTour: Tour = { ...tour, [field]: value };
    
    // If we're setting a tour as popup, check the limit.
    if (field === 'showAsPopup' && value) {
        const popupCount = timeFilteredTours.filter(t => t.showAsPopup).length;
        if (popupCount >= MAX_POPUP_TOURS) {
            toast({
                title: "Límite de Popups alcanzado",
                description: `Solo puedes tener ${MAX_POPUP_TOURS} viajes en el popup a la vez. Desactiva otro primero.`,
                variant: "destructive"
            });
            return; // Prevent update
        }
    }
    
    // If a trip is no longer featured, it can't be a popup.
    if (field === 'isFeatured' && !value) {
        updatedTour.showAsPopup = false;
    }


    await saveTour(updatedTour, tour.id);
    setTours(prevTours => prevTours.map(t => t.id === tour.id ? updatedTour : t));
    window.dispatchEvent(new Event('storage'));
    
    let message = "";
    if (field === 'isPublic') message = `El viaje a ${tour.destination} ahora es ${value ? 'público' : 'privado'}.`;
    if (field === 'isFeatured') message = `El viaje a ${tour.destination} ahora ${value ? 'es destacado' : 'ya no es destacado'}.`;
    if (field === 'showAsPopup') message = `El viaje a ${tour.destination} ${value ? 'se mostrará en el popup' : 'ya no se mostrará en el popup'}.`;

    toast({ title: "Visibilidad actualizada", description: message });
  }

  const handleToggleArchive = async (tour: Tour) => {
    const nextArchived = !tour.isArchived;
    const updatedTour: Tour = { ...tour, isArchived: nextArchived };
    await saveTour(updatedTour, tour.id);
    setTours(prev => prev.map(t => t.id === tour.id ? updatedTour : t));
    window.dispatchEvent(new Event('storage'));
    toast({
      title: nextArchived ? "Viaje archivado" : "Viaje restaurado",
      description: nextArchived
        ? `"${tour.destination}" se movió al archivo histórico.`
        : `"${tour.destination}" volvió al listado activo.`,
    });
  };
  
  const isDialogForObservations = globalTextType === 'observations';

  return (
    <div className="space-y-6">
      <Dialog open={!!globalTextType} onOpenChange={(open) => !open && setGlobalTextType(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {isDialogForObservations ? "Observaciones Globales" : "Política de Cancelación Global"}
            </DialogTitle>
            <DialogDescription>
              {isDialogForObservations 
                ? "Este texto se añadirá a todos los viajes nuevos y existentes. Ideal para información importante y recurrente."
                : "Define la política de cancelación que se aplicará a todos los viajes."}
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-2">
              <Label htmlFor="global-textarea">{isDialogForObservations ? "Observaciones" : "Política de Cancelación"}</Label>
              <Textarea 
                id="global-textarea"
                value={globalText}
                onChange={(e) => setGlobalText(e.target.value)}
                className="h-48"
              />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGlobalTextType(null)}>Cancelar</Button>
            <Button onClick={handleSaveGlobalText}>Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


      <TripForm
        isOpen={isFormOpen}
        onOpenChange={setIsFormOpen}
        onSave={handleSave}
        tour={selectedTour}
        boardingPoints={boardingPoints}
      />
      <TripHubDialog
        tour={hubTour}
        capacity={hubTour ? getTourCapacity(hubTour) : undefined}
        isOpen={Boolean(hubTour)}
        onOpenChange={(open) => {
          if (!open) setHubTour(null)
        }}
        scope="admin"
        canViewProfitability
        onEditTrip={(t) => {
          setHubTour(null)
          handleEdit(t)
        }}
      />
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold">Gestión de Viajes</h2>
          <p className="text-muted-foreground">
            Aquí podrás crear, editar y clasificar los viajes en Miniturismo, Nacional e Internacional.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 self-end sm:self-center">
            <Button variant="outline" onClick={() => setGlobalTextType('observations')}>
              <FileText className="mr-2 h-4 w-4" /> Observaciones
            </Button>
            <Button variant="outline" onClick={() => setGlobalTextType('cancellationPolicy')}>
              <ShieldAlert className="mr-2 h-4 w-4" /> Política Cancelación
            </Button>
            <Button onClick={handleCreate}>
              <PlusCircle className="mr-2 h-4 w-4" />
              Crear Nuevo Viaje
            </Button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={filterMode === 'active' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilterMode('active')}
          >
            Próximos ({counts.active})
          </Button>
          <Button
            variant={filterMode === 'all' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilterMode('all')}
          >
            Activos ({counts.total})
          </Button>
          <Button
            variant={filterMode === 'past' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilterMode('past')}
          >
            Recientes &lt;6m ({counts.past})
          </Button>
          <Button
            variant={filterMode === 'archived' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilterMode('archived')}
            className="gap-1.5"
          >
            <Archive className="w-3.5 h-3.5" />
            Histórico &gt;6m ({counts.archived})
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant={categoryFilter === 'all' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setCategoryFilter('all')}
            className="rounded-xl"
          >
            Todas las categorías ({categoryCounts.all})
          </Button>
          <Button
            variant={categoryFilter === 'miniturismo' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setCategoryFilter('miniturismo')}
            className="rounded-xl gap-1.5"
          >
            <Compass className="w-3.5 h-3.5" />
            Miniturismo ({categoryCounts.miniturismo})
          </Button>
          <Button
            variant={categoryFilter === 'nacional' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setCategoryFilter('nacional')}
            className="rounded-xl gap-1.5"
          >
            <MapPin className="w-3.5 h-3.5" />
            Nacional ({categoryCounts.nacional})
          </Button>
          <Button
            variant={categoryFilter === 'internacional' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setCategoryFilter('internacional')}
            className="rounded-xl gap-1.5"
          >
            <Globe className="w-3.5 h-3.5" />
            Internacional ({categoryCounts.internacional})
          </Button>
          {categoryCounts.unassigned > 0 && (
            <Button
              variant={categoryFilter === 'unassigned' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setCategoryFilter('unassigned')}
              className={cn(
                "rounded-xl gap-1.5",
                categoryFilter !== 'unassigned' && "border-amber-500/40 text-amber-700 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/20"
              )}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              Por separar ({categoryCounts.unassigned})
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="w-full overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Público</TableHead>
                  <TableHead>Destacado</TableHead>
                  {hasFeaturedTours && <TableHead>Popup</TableHead>}
                  <TableHead>Destino</TableHead>
                  <TableHead>Categoría</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Precio</TableHead>
                  <TableHead>Asientos</TableHead>
                  {activeTransportTypes.includes('vehicles') && <TableHead>Vehículos</TableHead>}
                  {activeTransportTypes.includes('airplanes') && <TableHead>Aviones</TableHead>}
                  {activeTransportTypes.includes('cruises') && <TableHead>Cruceros</TableHead>}
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedTours.items.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={11} className="h-24 text-center">
                      {categoryFilter !== 'all'
                        ? 'No hay viajes en esta categoría.'
                        : filterMode === 'active'
                        ? 'No hay viajes próximos.'
                        : filterMode === 'archived'
                        ? 'No hay viajes en el archivo histórico (>6 meses).'
                        : filterMode === 'past'
                        ? 'No hay viajes pasados recientes.'
                        : 'No hay viajes registrados.'}
                    </TableCell>
                  </TableRow>
                ) : paginatedTours.items.map((tour) => {
                  const occupiedCount = getOccupiedCount(tour.id);
                  const capacity = getTourCapacity(tour);
                  const availableSeats = capacity - occupiedCount;
                  const unitsByType = getTransportUnitsByType(tour);
                  const currencySymbol = tour.currency === 'USD' ? 'U$S' : '$';

                  return (
                    <TableRow
                      key={tour.id}
                      data-notif-target={`trip:${tour.id}`}
                      className={cn(!tour.isPublic && "bg-orange-50 dark:bg-orange-950/20", tour.isFeatured && "bg-pink-100/70 hover:bg-pink-200/70 dark:bg-pink-950/30")}
                    >
                      <TableCell>
                          <Switch
                              checked={tour.isPublic}
                              onCheckedChange={(checked) => handleToggleChange(tour, 'isPublic', checked)}
                              aria-label="Publicar viaje"
                          />
                      </TableCell>
                       <TableCell>
                          <Switch
                              checked={tour.isFeatured}
                              onCheckedChange={(checked) => handleToggleChange(tour, 'isFeatured', checked)}
                              aria-label="Marcar como destacado"
                          />
                      </TableCell>
                      {hasFeaturedTours && (
                        <TableCell>
                          {tour.isFeatured && (
                             <Switch
                                checked={tour.showAsPopup}
                                onCheckedChange={(checked) => handleToggleChange(tour, 'showAsPopup', checked)}
                                aria-label="Mostrar en popup"
                            />
                          )}
                        </TableCell>
                      )}
                      <TableCell className="font-medium">
                        <button
                          type="button"
                          onClick={() => setHubTour(tour)}
                          className="text-left font-semibold text-foreground hover:text-primary hover:underline underline-offset-4 transition-colors"
                          title="Abrir Centro del Viaje (Reservas, Pasajeros, Check-in, Exportar y Clima)"
                        >
                          {tour.destination}
                        </button>
                      </TableCell>
                      <TableCell>
                        <Select
                          value={tour.category || 'unassigned'}
                          onValueChange={(val) => handleCategoryChange(tour, val)}
                        >
                          <SelectTrigger
                            className={cn(
                              "h-8 w-[150px] text-xs font-semibold rounded-lg",
                              !tour.category && "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                            )}
                          >
                            <SelectValue placeholder="Sin separar" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="unassigned">Sin separar</SelectItem>
                            <SelectItem value="miniturismo">Miniturismo</SelectItem>
                            <SelectItem value="nacional">Nacional</SelectItem>
                            <SelectItem value="internacional">Internacional</SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        {new Date(tour.date).toLocaleDateString("es-AR", {
                          year: "numeric",
                          month: "long",
                          day: "numeric",
                        })}
                      </TableCell>
                      <TableCell>{currencySymbol}{tour.price.toLocaleString("es-AR")}</TableCell>
                      <TableCell>
                         <div className="flex items-center gap-2">
                            <Badge variant="secondary">Ocup: {occupiedCount}</Badge>
                            <Badge variant={availableSeats > 5 ? "default" : "destructive"}>Disp: {availableSeats}</Badge>
                          </div>
                      </TableCell>
                      {activeTransportTypes.includes('vehicles') && <TableCell>{unitsByType.vehicles || 0}</TableCell>}
                      {activeTransportTypes.includes('airplanes') && <TableCell>{unitsByType.airplanes || 0}</TableCell>}
                      {activeTransportTypes.includes('cruises') && <TableCell>{unitsByType.cruises || 0}</TableCell>}
                      <TableCell className="text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 px-2.5 text-xs gap-1.5"
                            onClick={() => setHubTour(tour)}
                            title="Abrir Centro del Viaje"
                          >
                            <Layers className="h-3.5 w-3.5 text-primary" />
                            <span className="hidden xl:inline">Centro</span>
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" className="h-8 w-8 p-0">
                                <span className="sr-only">Abrir menú</span>
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => setHubTour(tour)}>
                                <Layers className="mr-2 h-4 w-4 text-primary" />
                                Centro del Viaje
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleEdit(tour)}>
                                <Edit className="mr-2 h-4 w-4" />
                                Editar
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleToggleArchive(tour)}>
                                {tour.isArchived ? (
                                  <>
                                    <ArchiveRestore className="mr-2 h-4 w-4" />
                                    Restaurar de histórico
                                  </>
                                ) : (
                                  <>
                                    <Archive className="mr-2 h-4 w-4" />
                                    Archivar en histórico
                                  </>
                                )}
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleDelete(tour.id)} className="text-destructive">
                                <Trash2 className="mr-2 h-4 w-4" />
                                Eliminar
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
          {paginatedTours.totalItems > pageSize && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 mt-4 border-t border-border/60 text-xs text-muted-foreground">
              <div className="flex items-center gap-2 tabular-nums">
                <span>
                  Mostrando {paginatedTours.startIndex + 1}–{paginatedTours.endIndex} de {paginatedTours.totalItems} viajes
                </span>
                <Select value={String(pageSize)} onValueChange={(v) => setPageSize(Number(v))}>
                  <SelectTrigger className="h-7 w-[88px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="20">20 / pág</SelectItem>
                    <SelectItem value="50">50 / pág</SelectItem>
                    <SelectItem value="100">100 / pág</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  disabled={!paginatedTours.hasPrev}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                  Anterior
                </Button>
                <span className="px-2 font-medium text-foreground tabular-nums">
                  {paginatedTours.page} / {paginatedTours.totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  disabled={!paginatedTours.hasNext}
                  onClick={() => setPage((p) => Math.min(paginatedTours.totalPages, p + 1))}
                >
                  Siguiente
                  <ChevronRight className="w-3.5 h-3.5 ml-1" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
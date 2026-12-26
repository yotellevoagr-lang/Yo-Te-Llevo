
"use client"

import { useState, useMemo, useEffect, useCallback } from "react"
import dynamic from "next/dynamic"
import { useNotificationHighlight, type NotificationTargetParams } from "@/hooks/use-notification-highlight"
import {
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui/card"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import Link from "next/link"
import { UserPlus, MapPin, Search, Wand2, Compass, Globe, HelpCircle, LayoutGrid, LayoutList, Archive, ChevronLeft, ChevronRight, UserRoundSearch, AlertTriangle, Clock } from "lucide-react"
import type { Tour, TourCategory, Reservation, LayoutCategory, Seller, Passenger, BoardingPoint, Pension, RoomType, TransportUnit, Transaction, CustomLayoutConfig, SeatLocationPreference, GeneralSettings } from "@/lib/types"
import { TOUR_CATEGORY_LABELS } from "@/lib/types"
import { Input } from "@/components/ui/input"
import { cn, generateDisplayID } from "@/lib/utils"
import { getAllFromCollection_client, saveReservation, savePassenger, saveTour, deleteDocument, saveDocument, getDocumentById } from "@/lib/firestore-services"
import { useToast } from "@/hooks/use-toast"
import { ReservationDetailPanel } from "@/components/admin/reservation-detail-panel"
import type { ActiveTransportUnitInfo } from "@/components/admin/reservation-manage-dialog"
import { isTourHistorical, paginateItems } from "@/lib/firestore-archive-utils"
import { useDevFeatureFlags } from "@/lib/dev-feature-flags"
import { ReservationsCompactTable } from "@/components/admin/reservations-compact-table"
import { Passenger360Drawer } from "@/components/admin/passenger-360-drawer"
import { evaluateReservationHoldAlert, resolveReservationHoldConfig } from "@/lib/agency-operations-utils"

const AddReservationForm = dynamic(
  () => import("@/components/admin/add-reservation-form").then((m) => m.AddReservationForm),
  { ssr: false }
);
const ReservationFromTextImporter = dynamic(
  () => import("@/components/admin/reservation-from-text-importer").then((m) => m.ReservationFromTextImporter),
  { ssr: false }
);
const AssignTierDialog = dynamic(
  () => import("@/components/admin/assign-tier-dialog").then((m) => m.AssignTierDialog),
  { ssr: false }
);
const PassengerForm = dynamic(
  () => import("@/components/admin/passenger-form").then((m) => m.PassengerForm),
  { ssr: false }
);
const ReservationManageDialog = dynamic(
  () => import("@/components/admin/reservation-manage-dialog").then((m) => m.ReservationManageDialog),
  { ssr: false }
);

type CategoryFilterMode = 'all' | TourCategory | 'unassigned';

const formatDate = (date: any): string => {
    if (!date) return 'N/A';
    const d = date.toDate ? date.toDate() : new Date(date);
    if (isNaN(d.getTime())) return 'Fecha Inválida';
    return d.toLocaleDateString('es-AR');
}

const getPaymentColor = (finalPrice: number, balance: number): string => {
    if (finalPrice === 0) {
        return 'bg-gray-400';
    }
    if (balance <= 0) {
        return 'bg-emerald-500';
    }
    if (balance < finalPrice) {
        return 'bg-amber-500';
    }
    return 'bg-rose-500';
};

type EditReservationState = {
  isOpen: boolean;
  reservation: Reservation | null;
  originalReservation: Reservation | null;
}

type AddReservationState = {
    isOpen: boolean;
    tour: Tour | null;
}

type AssignTierState = {
    isOpen: boolean;
    reservationId: string | null;
}

export default function ReservationsPage() {
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [allTours, setAllTours] = useState<Tour[]>([]);
  const [activeTours, setActiveTours] = useState<Tour[]>([]);
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [passengers, setPassengers] = useState<Passenger[]>([]);
  const [boardingPoints, setBoardingPoints] = useState<BoardingPoint[]>([]);
  const [pensions, setPensions] = useState<Pension[]>([]);
  const [roomTypes, setRoomTypes] = useState<RoomType[]>([]);
  const [layoutConfig, setLayoutConfig] = useState<Record<LayoutCategory, Record<string, CustomLayoutConfig>> | null>(null);
  
  const [activeUnit, setActiveUnit] = useState<ActiveTransportUnitInfo>(null);
  const [editingReservation, setEditingReservation] = useState<EditReservationState>({ isOpen: false, reservation: null, originalReservation: null });
  const [addingReservation, setAddingReservation] = useState<AddReservationState>({ isOpen: false, tour: null });
  const [assignTierState, setAssignTierState] = useState<AssignTierState>({ isOpen: false, reservationId: null });
  const [isNewPassengerFormOpen, setIsNewPassengerFormOpen] = useState(false);
  const [isTextImporterOpen, setIsTextImporterOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilterMode>('all');
  const [openTripIds, setOpenTripIds] = useState<string[]>([]);
  const [openResIds, setOpenResIds] = useState<Record<string, string>>({});
  const [showHistoricalArchive, setShowHistoricalArchive] = useState(false);
  const [tripsPage, setTripsPage] = useState(1);
  const TRIPS_PER_PAGE = 12;
  const { flags: devFlags } = useDevFeatureFlags();
  const [densityMode, setDensityMode] = useState<'cards' | 'compact'>('cards');
  const [drawerPassenger, setDrawerPassenger] = useState<Passenger | null>(null);
  const [generalSettings, setGeneralSettings] = useState<GeneralSettings | null>(null);
  const [onlyOverdueHold, setOnlyOverdueHold] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('ytl_admin_res_density');
      if (saved === 'compact' || saved === 'cards') {
        setDensityMode(saved);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleDensityChange = (mode: 'cards' | 'compact') => {
    setDensityMode(mode);
    try {
      window.localStorage.setItem('ytl_admin_res_density', mode);
    } catch {
      // ignore storage errors
    }
  };

  const [isSavingReservation, setIsSavingReservation] = useState(false);

  const handleNotifTarget = useCallback((params: NotificationTargetParams) => {
    setSearchTerm("");
    setCategoryFilter('all');

    const tripsToOpen = new Set<string>();
    if (params.tripId) {
      tripsToOpen.add(params.tripId);
    }
    if (params.highlight === 'res-pending') {
      reservations.filter(r => r.status === 'Pendiente').forEach(r => tripsToOpen.add(r.tripId));
    } else if (params.highlight === 'res-unpaid') {
      reservations.filter(r => r.paymentStatus !== 'Pagado').forEach(r => tripsToOpen.add(r.tripId));
    } else if (params.highlight === 'res-seats') {
      reservations
        .filter(r => r.status === 'Confirmado' && ((r.assignedSeats?.length || 0) + (r.assignedCabins?.length || 0)) < r.paxCount)
        .forEach(r => tripsToOpen.add(r.tripId));
    }

    if (tripsToOpen.size > 0) {
      setOpenTripIds((prev) => Array.from(new Set([...prev, ...tripsToOpen])));
    }
    if (params.resId) {
      setOpenResIds((prev) => ({ ...prev, [params.resId!]: params.resId! }));
    }
  }, [reservations]);

  useNotificationHighlight({
    ready: allTours.length > 0 && reservations.length > 0,
    onTarget: handleNotifTarget,
  });

  const fetchData = async () => {
    const [
        reservationsData,
        toursData,
        sellersData,
        passengersData,
        boardingPointsData,
        pensionsData,
        roomTypesData,
        layoutConfigData,
        generalSettingsData
    ] = await Promise.all([
        getAllFromCollection_client<Reservation>('reservations'),
        getAllFromCollection_client<Tour>('tours'),
        getAllFromCollection_client<Seller>('sellers'),
        getAllFromCollection_client<Passenger>('passengers'),
        getAllFromCollection_client<BoardingPoint>('boarding_points'),
        getAllFromCollection_client<Pension>('pensions'),
        getAllFromCollection_client<RoomType>('room_types'),
        getDocumentById<any>('settings', 'layouts'),
        getDocumentById<GeneralSettings>('settings', 'general')
    ]);

    const processedTours = toursData.map(t => {
      const date = (t.date as any)?.toDate ? (t.date as any).toDate() : new Date(t.date);
      return { ...t, date };
    });

    setReservations(reservationsData);
    setAllTours(processedTours);
    setSellers(sellersData);
    setPassengers(passengersData);
    setBoardingPoints(boardingPointsData);
    setPensions(pensionsData);
    setRoomTypes(roomTypesData);
    if(layoutConfigData) setLayoutConfig(layoutConfigData);
    if(generalSettingsData) setGeneralSettings(generalSettingsData);
  }

  useEffect(() => {
    fetchData();
  }, [])
  

  
  const historicalCounts = useMemo(() => {
    let trips = 0;
    let resCount = 0;
    const historicalIds = new Set<string>();
    for (const tour of allTours) {
      if (isTourHistorical(tour)) {
        trips++;
        historicalIds.add(tour.id);
      }
    }
    for (const r of reservations) {
      if (historicalIds.has(r.tripId)) resCount++;
    }
    return { trips, reservations: resCount };
  }, [allTours, reservations]);

  useEffect(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    if (showHistoricalArchive) {
      const archived = allTours
        .filter((tour) => isTourHistorical(tour))
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      setActiveTours(archived);
    } else {
      const filteredActiveTours = allTours.filter(
        (tour) => !tour.isArchived && tour.date && new Date(tour.date) >= now
      );
      setActiveTours(filteredActiveTours);
    }
    setTripsPage(1);
  }, [allTours, showHistoricalArchive]);

  const handleTripCategoryChange = async (tour: Tour, value: string) => {
    const newCategory = value === 'unassigned' ? undefined : (value as TourCategory);
    const updatedTour: Tour = { ...tour, category: newCategory };
    await saveTour(updatedTour, tour.id);
    setAllTours(prev => prev.map(t => t.id === tour.id ? updatedTour : t));
    window.dispatchEvent(new Event('storage'));
    toast({
      title: "Categoría actualizada",
      description: newCategory
        ? `Las reservas de "${tour.destination}" ahora están en ${TOUR_CATEGORY_LABELS[newCategory]}.`
        : `El viaje "${tour.destination}" quedó sin categoría asignada.`,
    });
  };

  const categoryCounts = useMemo(() => {
    const counts = {
      all: { trips: 0, reservations: 0 },
      miniturismo: { trips: 0, reservations: 0 },
      nacional: { trips: 0, reservations: 0 },
      internacional: { trips: 0, reservations: 0 },
      unassigned: { trips: 0, reservations: 0 },
    };
    activeTours.forEach(tour => {
      const resCount = reservations.filter(r => r.tripId === tour.id).length;
      counts.all.trips++;
      counts.all.reservations += resCount;
      if (tour.category === 'miniturismo') {
        counts.miniturismo.trips++;
        counts.miniturismo.reservations += resCount;
      } else if (tour.category === 'nacional') {
        counts.nacional.trips++;
        counts.nacional.reservations += resCount;
      } else if (tour.category === 'internacional') {
        counts.internacional.trips++;
        counts.internacional.reservations += resCount;
      } else {
        counts.unassigned.trips++;
        counts.unassigned.reservations += resCount;
      }
    });
    return counts;
  }, [activeTours, reservations]);

  const holdConfig = useMemo(
    () => resolveReservationHoldConfig(generalSettings),
    [generalSettings]
  );

  const overdueHoldInfo = useMemo(() => {
    const overdueIds = new Set<string>();
    const overdueTripIds = new Set<string>();
    let warningCount = 0;

    if (!holdConfig.enabled) {
      return { overdueIds, overdueTripIds, warningCount };
    }

    const activeTourIdSet = new Set(activeTours.map((t) => t.id));
    for (const res of reservations) {
      if (!activeTourIdSet.has(res.tripId)) continue;
      const alert = evaluateReservationHoldAlert(res, holdConfig);
      if (alert.status === "overdue") {
        overdueIds.add(res.id);
        overdueTripIds.add(res.tripId);
      } else if (alert.status === "warning") {
        warningCount++;
      }
    }
    return { overdueIds, overdueTripIds, warningCount };
  }, [reservations, activeTours, holdConfig]);

  const handleToggleOverdueHoldFilter = () => {
    setOnlyOverdueHold((prev) => {
      const next = !prev;
      if (next && overdueHoldInfo.overdueTripIds.size > 0) {
        setOpenTripIds(Array.from(overdueHoldInfo.overdueTripIds));
      }
      return next;
    });
  };

  const reservationsByTrip = useMemo(() => {
    let filteredReservations = reservations;
    if (onlyOverdueHold) {
        filteredReservations = filteredReservations.filter(res => overdueHoldInfo.overdueIds.has(res.id));
    }
    if (searchTerm) {
        const lowercasedTerm = searchTerm.toLowerCase();
        filteredReservations = filteredReservations.filter(res => {
            const tour = allTours.find(t => t.id === res.tripId);
            const mainPassenger = passengers.find(p => p.id === res.passengerIds?.[0]);
            
            const displayId = generateDisplayID('R', res, tour, mainPassenger).toLowerCase();

            return res.passenger.toLowerCase().includes(lowercasedTerm) ||
                   (mainPassenger && mainPassenger.dni.includes(lowercasedTerm)) ||
                   displayId.includes(lowercasedTerm);
        });
    }
    
    const getTourCapacity = (tour: Tour): number => {
        if (!tour.transportUnits || !layoutConfig) return 0;
        return tour.transportUnits.reduce((acc, unit) => {
            const config = layoutConfig[unit.category]?.[unit.type];
            return acc + (config?.capacity || 0);
        }, 0);
    }

    const categoryFilteredTours = activeTours.filter(tour => {
      if (categoryFilter === 'all') return true;
      if (categoryFilter === 'unassigned') return !tour.category;
      return tour.category === categoryFilter;
    });

    return categoryFilteredTours.reduce((acc, tour) => {
        const tripReservations = filteredReservations.filter(res => res.tripId === tour.id);
        const occupiedCount = tripReservations.reduce((sum, r) => sum + r.paxCount, 0);
        const capacity = getTourCapacity(tour);
        const availableSeats = capacity - occupiedCount;
        
        if (tripReservations.length > 0 || (!onlyOverdueHold && searchTerm && tour.destination.toLowerCase().includes(searchTerm.toLowerCase()))) {
            acc[tour.id] = {
                tour,
                reservations: tripReservations,
                availableSeats: availableSeats,
                occupiedCount: occupiedCount
            };
        } else if (!searchTerm && !onlyOverdueHold) {
             acc[tour.id] = { tour, reservations: [], availableSeats: availableSeats, occupiedCount: occupiedCount };
        }
        return acc;
    }, {} as Record<string, { tour: Tour, reservations: Reservation[], availableSeats: number, occupiedCount: number }>);
  }, [reservations, activeTours, allTours, passengers, searchTerm, layoutConfig, categoryFilter, onlyOverdueHold, overdueHoldInfo]);

  useEffect(() => {
    setTripsPage(1);
  }, [searchTerm, categoryFilter, showHistoricalArchive, onlyOverdueHold]);

  const paginatedTripsList = useMemo(
    () => paginateItems(Object.values(reservationsByTrip), tripsPage, TRIPS_PER_PAGE),
    [reservationsByTrip, tripsPage]
  );


  const getExpandedTransportList = (tour: Tour): TransportUnit[] => {
    return tour.transportUnits || [];
  }

  
  const handleAddReservation = async (newReservation: Reservation) => {
    try {
        await fetchData();
        window.dispatchEvent(new Event('storage'));
        toast({ title: "Reserva Creada", description: "La nueva reserva ha sido guardada."});
        setAddingReservation({ isOpen: false, tour: null });
    } catch (error) {
        toast({ title: "Error", description: "No se pudo actualizar la lista de reservas.", variant: "destructive"});
    }
  }
  
  const handlePassengerCreated = async (newPassenger: Passenger) => {
      await savePassenger(newPassenger);
      await fetchData();
  }

  const handleUpdateReservation = async () => {
    if (!editingReservation.reservation || !editingReservation.originalReservation) return;

    setIsSavingReservation(true);
    try {
        const updatedReservation = { ...editingReservation.reservation };
        const originalReservation = { ...editingReservation.originalReservation };

        const tour = allTours.find(t => t.id === updatedReservation.tripId);
        if (!tour) throw new Error("Viaje no encontrado");

        const reservationPassengers = passengers.filter(p => updatedReservation.passengerIds.includes(p.id));
        const calculatedPrice = reservationPassengers.reduce((total, p) => {
            const tier = tour.pricingTiers?.find(t => t.id === p.tierId);
            return total + (tier?.price ?? tour.price);
        }, 0);
        
        updatedReservation.finalPrice = calculatedPrice;

        const newInstallments = (updatedReservation.installments?.details || []).map(item => ({ ...item }));
        const originalInstallments = originalReservation.installments?.details || [];

        for (let i = 0; i < newInstallments.length; i++) {
            const newInst = newInstallments[i];
            const originalInst = originalInstallments[i];

            const wasJustPaid = newInst.isPaid && (!originalInst || !originalInst.isPaid);
            const wasJustUnpaid = !newInst.isPaid && originalInst && originalInst.isPaid;

            if (wasJustPaid) {
                const transaction: Omit<Transaction, 'id'> = {
                    amount: newInst.amount,
                    currency: tour?.currency || 'ARS',
                    date: newInst.paidAt || new Date(),
                    description: `Pago cuota reserva ${updatedReservation.id}`,
                    type: 'income',
                    category: 'Reservation Payment',
                    relatedId: updatedReservation.id,
                    method: newInst.paymentMethod || 'Efectivo',
                };
                const transactionId = await saveDocument('transactions', transaction);
                newInstallments[i].transactionId = transactionId;
            } else if (wasJustUnpaid && originalInst?.transactionId) {
                await deleteDocument('transactions', originalInst.transactionId);
                newInstallments[i].transactionId = undefined;
            }
        }
        
        updatedReservation.installments = {
            count: updatedReservation.installments?.count ?? newInstallments.length,
            details: newInstallments
        };
        
        const paidAmount = newInstallments.filter(inst => inst.isPaid).reduce((sum, inst) => sum + inst.amount, 0);
        const balance = updatedReservation.finalPrice - paidAmount;
        
        if (balance <= 0) {
            updatedReservation.paymentStatus = 'Pagado';
        } else if (paidAmount > 0) {
            updatedReservation.paymentStatus = 'Parcial';
        } else {
            updatedReservation.paymentStatus = 'Pendiente';
        }

        await saveReservation(updatedReservation, updatedReservation.id);
        
        await fetchData();
        window.dispatchEvent(new Event('storage'));
        setEditingReservation({isOpen: false, reservation: null, originalReservation: null });
        toast({ title: "Reserva Actualizada", description: "Los cambios han sido guardados y las transacciones actualizadas."});
    } catch(error: any) {
        console.error("Error updating reservation and transactions:", error);
        toast({ title: "Error", description: error.message || "No se pudieron guardar los cambios.", variant: "destructive"});
    } finally {
        setIsSavingReservation(false);
    }
  }

  const handleDelete = async (reservationId: string) => {
    try {
        const reservationToDelete = reservations.find(r => r.id === reservationId);
        if (reservationToDelete?.installments) {
            for (const inst of reservationToDelete.installments.details) {
                if (inst.isPaid && inst.transactionId) {
                    await deleteDocument('transactions', inst.transactionId);
                }
            }
        }
        await deleteDocument('reservations', reservationId);
        
        await fetchData();
        window.dispatchEvent(new Event('storage'));
        setEditingReservation({isOpen: false, reservation: null, originalReservation: null });
        toast({ title: "Reserva Eliminada", variant: "destructive"});
    } catch(error: any) {
        console.error("Error deleting reservation:", error);
        toast({ title: "Error", description: error.message || "No se pudo eliminar la reserva.", variant: "destructive"});
    }
  }

  const handleAssignment = (reservationId: string, assignmentId: string, unitNumber: number, type: 'seat' | 'cabin') => {
      setEditingReservation(prev => {
        if (!prev.reservation || prev.reservation.id !== reservationId) return prev;

        let updatedRes = { ...prev.reservation };
        
        if (type === 'seat') {
            updatedRes.assignedSeats = updatedRes.assignedSeats || [];
            const isAlreadyAssigned = updatedRes.assignedSeats.some(s => s.seatId === assignmentId && s.unit === unitNumber);
            
            if (isAlreadyAssigned) {
                updatedRes.assignedSeats = updatedRes.assignedSeats.filter(s => !(s.seatId === assignmentId && s.unit === unitNumber));
            } else {
                 const totalAssignments = (updatedRes.assignedSeats.length || 0) + (updatedRes.assignedCabins?.length || 0);
                 if (totalAssignments < updatedRes.paxCount) {
                      updatedRes.assignedSeats.push({ seatId: assignmentId, unit: unitNumber });
                 }
            }
        } else if (type === 'cabin') {
             updatedRes.assignedCabins = updatedRes.assignedCabins || [];
             const isAlreadyAssigned = updatedRes.assignedCabins.some(c => c.cabinId === assignmentId && c.unit === unitNumber);

             if (isAlreadyAssigned) {
                updatedRes.assignedCabins = updatedRes.assignedCabins.filter(c => !(c.cabinId === assignmentId && c.unit === unitNumber));
             } else {
                 const totalAssignments = (updatedRes.assignedSeats?.length || 0) + (updatedRes.assignedCabins?.length || 0);
                 if (totalAssignments < updatedRes.paxCount) {
                     updatedRes.assignedCabins.push({ cabinId: assignmentId, unit: unitNumber });
                 }
             }
        }
        return { ...prev, reservation: updatedRes };
      });
  };

  const getOccupiedForTour = (tourId: string, unitNumber: number, currentReservationId: string) => {
    const occupiedSeats = reservations
      .filter(res => res.tripId === tourId && res.id !== currentReservationId)
      .flatMap(res => res.assignedSeats || [])
      .filter(seat => seat.unit === unitNumber)
      .map(seat => seat.seatId);
      
    const occupiedCabins = reservations
      .filter(res => res.tripId === tourId && res.id !== currentReservationId)
      .flatMap(res => res.assignedCabins || [])
      .filter(cabin => cabin.unit === unitNumber)
      .map(cabin => cabin.cabinId);
      
    return { occupiedSeats, occupiedCabins };
  };
  
  const handleDialogOpen = (tour: Tour, reservation: Reservation) => {
    setEditingReservation({ isOpen: true, reservation: JSON.parse(JSON.stringify(reservation)), originalReservation: JSON.parse(JSON.stringify(reservation)) });
    const unitList = getExpandedTransportList(tour);
    if (unitList.length > 0) {
      const firstUnit = unitList[0];
      setActiveUnit({ unitNumber: firstUnit.id, category: firstUnit.category, type: firstUnit.type });
    } else {
      setActiveUnit(null);
    }
  };

  const handlePassengerTierChange = async (passengerIds: string[], tierId: string) => {
    const batch = passengerIds.map(pId => ({
        id: pId,
        tierId: tierId
    }));
    await Promise.all(batch.map(p => savePassenger(p, p.id)));
    
    setPassengers(prev => prev.map(p => {
        if (passengerIds.includes(p.id)) {
            return { ...p, tierId };
        }
        return p;
    }));
    toast({ title: "Tarifas actualizadas." });
  }

  const handleRemovePassengerFromReservation = (passengerIdToRemove: string) => {
    setEditingReservation(prev => {
        if (!prev.reservation) return prev;
        const currentIds = prev.reservation.passengerIds;
        
        if (currentIds.length <= 1) {
            toast({ title: "Acción no permitida", description: "La reserva debe tener al menos un pasajero. Para eliminarlo, cancela la reserva completa.", variant: "destructive" });
            return prev;
        }

        const newPassengerIds = currentIds.filter(id => id !== passengerIdToRemove);
        let newPrincipalName = prev.reservation.passenger;

        if (currentIds[0] === passengerIdToRemove) {
            const newPrincipal = passengers.find(p => p.id === newPassengerIds[0]);
            newPrincipalName = newPrincipal?.fullName || 'Desconocido';
        }

        return {
            ...prev,
            reservation: { 
                ...prev.reservation, 
                passenger: newPrincipalName,
                passengerIds: newPassengerIds, 
                paxCount: newPassengerIds.length 
            }
        }
    });
  };

  const handleAddPassengerToReservation = (passengerIdToAdd: string) => {
      if (!passengerIdToAdd) return;
      setEditingReservation(prev => {
          if (!prev.reservation) return prev;
          if (prev.reservation.passengerIds.includes(passengerIdToAdd)) {
              toast({ title: "Duplicado", description: "Este pasajero ya está en la reserva.", variant: "default" });
              return prev;
          }
          const newPassengerIds = [...prev.reservation.passengerIds, passengerIdToAdd];
          return {
              ...prev,
              reservation: { ...prev.reservation, passengerIds: newPassengerIds, paxCount: newPassengerIds.length }
          };
      });
  };

  const handleUpdatePassengerBoardingPoint = async (passengerId: string, boardingPointId: string) => {
    const passenger = passengers.find(p => p.id === passengerId);
    if (!passenger) return;
    const nextBpId = boardingPointId === 'none' ? undefined : boardingPointId;
    const updatedPassenger: Passenger = {
      ...passenger,
      boardingPointId: nextBpId,
    };
    try {
      await savePassenger({ ...passenger, boardingPointId: nextBpId ?? (null as any) }, passengerId);
      const currentRes = editingReservation.reservation;
      const updatesByPassengerId: Record<string, Passenger> = { [passengerId]: updatedPassenger };

      if (currentRes?.boardingPointId) {
        const prevValidResBp = boardingPoints.some(bp => bp.id === currentRes.boardingPointId)
          ? currentRes.boardingPointId
          : undefined;
        if (prevValidResBp) {
          for (const otherId of currentRes.passengerIds) {
            if (otherId === passengerId) continue;
            const otherPassenger = passengers.find(p => p.id === otherId);
            if (otherPassenger && !otherPassenger.boardingPointId) {
              const preserved = { ...otherPassenger, boardingPointId: prevValidResBp };
              updatesByPassengerId[otherId] = preserved;
              await savePassenger(preserved, otherId);
            }
          }
        }
        await saveReservation({ boardingPointId: null as any }, currentRes.id);
        setEditingReservation(prev =>
          prev.reservation
            ? { ...prev, reservation: { ...prev.reservation, boardingPointId: undefined } }
            : prev
        );
        setReservations(prev =>
          prev.map(r => (r.id === currentRes.id ? { ...r, boardingPointId: undefined } : r))
        );
      }

      setPassengers(prev => prev.map(p => updatesByPassengerId[p.id] || p));
      toast({ title: "Embarque actualizado", description: `Punto de embarque de ${passenger.fullName} actualizado.` });
    } catch {
      toast({ title: "Error", description: "No se pudo actualizar el embarque.", variant: "destructive" });
    }
  };

  const handleTogglePassengerRetired = async (passengerId: string, isRetired: boolean) => {
    const passenger = passengers.find(p => p.id === passengerId);
    if (!passenger) return;
    const updatedPassenger: Passenger = { ...passenger, isRetired };
    try {
      await savePassenger(updatedPassenger, passengerId);
      setPassengers(prev => prev.map(p => (p.id === passengerId ? updatedPassenger : p)));
      toast({
        title: isRetired ? "Marcado como jubilado/a" : "Marca de jubilado quitada",
        description: `${passenger.fullName} actualizado.`,
      });
    } catch {
      toast({
        title: "Error",
        description: "No se pudo actualizar la condición de jubilado.",
        variant: "destructive",
      });
    }
  };

  const handleUpdatePassengerSeatType = async (passengerId: string, seatType: SeatLocationPreference) => {
    if (!editingReservation.reservation) return;
    const currentReservation = editingReservation.reservation;
    const currentMap = { ...(currentReservation.passengerSeatTypes || {}) };
    if (seatType === 'sin_preferencia') {
      delete currentMap[passengerId];
    } else {
      currentMap[passengerId] = seatType;
    }

    setEditingReservation(prev => {
      if (!prev.reservation) return prev;
      return {
        ...prev,
        reservation: {
          ...prev.reservation,
          passengerSeatTypes: currentMap,
        },
      };
    });

    setReservations(prev =>
      prev.map(r => (r.id === currentReservation.id ? { ...r, passengerSeatTypes: currentMap } : r))
    );

    try {
      await saveReservation({ passengerSeatTypes: currentMap }, currentReservation.id);
    } catch {
      // Saved on modal confirm as well
    }
  };

  const handleNewPassengerCreatedAndAdded = async (passengerData: Passenger) => {
      try {
          const newPassengerId = await savePassenger(passengerData, passengerData.id);
          await fetchData();
          handleAddPassengerToReservation(newPassengerId);
          setIsNewPassengerFormOpen(false);
          toast({ title: "Pasajero Creado", description: `${passengerData.fullName} ha sido creado y añadido a la reserva.` });
      } catch (error) {
          toast({ title: "Error", description: "No se pudo crear el nuevo pasajero.", variant: "destructive" });
      }
  }

  const handleSetPrincipal = (newPrincipalId: string) => {
    setEditingReservation(prev => {
        if (!prev.reservation) return prev;
        const currentIds = prev.reservation.passengerIds;
        if (!currentIds.includes(newPrincipalId)) return prev;

        const newPrincipalPassenger = passengers.find(p => p.id === newPrincipalId);
        if (!newPrincipalPassenger) return prev;

        const newPassengerIds = [newPrincipalId, ...currentIds.filter(id => id !== newPrincipalId)];

        return {
            ...prev,
            reservation: {
                ...prev.reservation,
                passenger: newPrincipalPassenger.fullName,
                passengerIds: newPassengerIds
            }
        };
    });
  };




  return (
    <>
    {addingReservation.tour && (
        <AddReservationForm 
            isOpen={addingReservation.isOpen}
            onOpenChange={(open) => setAddingReservation({ isOpen: open, tour: open ? addingReservation.tour : null })}
            onSave={handleAddReservation}
            tour={addingReservation.tour}
            passengers={passengers}
            allReservations={reservations}
            onPassengerCreated={handlePassengerCreated}
            onPassengerUpdated={(updated) => setPassengers(prev => prev.map(p => p.id === updated.id ? updated : p))}
            sellers={sellers}
            boardingPoints={boardingPoints}
            roomTypes={roomTypes}
        />
    )}

    <AssignTierDialog 
        isOpen={assignTierState.isOpen}
        onOpenChange={(open) => setAssignTierState({isOpen: open, reservationId: open ? assignTierState.reservationId : null})}
        reservation={reservations.find(r => r.id === assignTierState.reservationId) || null}
        tour={allTours.find(t => t.id === reservations.find(r => r.id === assignTierState.reservationId)?.tripId) || null}
        passengers={passengers}
        onPassengerTierChange={handlePassengerTierChange}
    />
    
    <PassengerForm
        isOpen={isNewPassengerFormOpen}
        onOpenChange={setIsNewPassengerFormOpen}
        onSave={handleNewPassengerCreatedAndAdded}
        passenger={null}
        allPassengers={passengers}
        boardingPoints={boardingPoints}
    />

    <ReservationFromTextImporter
        isOpen={isTextImporterOpen}
        onOpenChange={setIsTextImporterOpen}
        onReservationCreated={fetchData}
    />

    <ReservationManageDialog
      isOpen={editingReservation.isOpen}
      onOpenChange={(open) =>
        setEditingReservation({
          isOpen: open,
          reservation: open ? editingReservation.reservation : null,
          originalReservation: open ? editingReservation.originalReservation : null,
        })
      }
      reservation={editingReservation.reservation}
      tour={allTours.find(t => t.id === editingReservation.reservation?.tripId) || null}
      passengers={passengers}
      allReservations={reservations}
      sellers={sellers}
      boardingPoints={boardingPoints}
      pensions={pensions}
      roomTypes={roomTypes}
      activeUnit={activeUnit}
      onActiveUnitChange={setActiveUnit}
      onChangeReservation={(updater) =>
        setEditingReservation((prev) =>
          prev.reservation ? { ...prev, reservation: updater(prev.reservation) } : prev
        )
      }
      onUpdatePassengerBoardingPoint={handleUpdatePassengerBoardingPoint}
      onUpdatePassengerSeatType={handleUpdatePassengerSeatType}
      onTogglePassengerRetired={handleTogglePassengerRetired}
      onSetPrincipal={handleSetPrincipal}
      onRemovePassenger={handleRemovePassengerFromReservation}
      onAddPassenger={handleAddPassengerToReservation}
      onOpenNewPassengerForm={() => setIsNewPassengerFormOpen(true)}
      onAssignment={handleAssignment}
      getOccupiedForTour={getOccupiedForTour}
      onSave={handleUpdateReservation}
      onDelete={handleDelete}
      isSaving={isSavingReservation}
    />

    {devFlags.passenger360Drawer && (
      <Passenger360Drawer
        passenger={drawerPassenger}
        open={Boolean(drawerPassenger)}
        onOpenChange={(open) => {
          if (!open) setDrawerPassenger(null);
        }}
        allPassengers={passengers}
        reservations={reservations}
        tours={allTours}
        boardingPoints={boardingPoints}
        onSelectPassenger={(p) => setDrawerPassenger(p)}
        onPassengerUpdated={(updated) => {
          setPassengers((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
          setDrawerPassenger(updated);
        }}
      />
    )}


    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight font-headline">Gestión de Reservas</h2>
          <p className="text-muted-foreground text-sm mt-0.5">
            Visualizá las reservas separadas por categoría (Miniturismo, Nacional e Internacional), asigná asientos y gestioná pagos.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {historicalCounts.trips > 0 && (
            <Button
              variant={showHistoricalArchive ? "default" : "outline"}
              size="sm"
              onClick={() => setShowHistoricalArchive((v) => !v)}
              className="rounded-xl gap-1.5"
            >
              <Archive className="h-4 w-4" />
              {showHistoricalArchive
                ? "Volver a viajes activos"
                : `Histórico >6m (${historicalCounts.trips})`}
            </Button>
          )}
          <Button variant="outline" onClick={() => setIsTextImporterOpen(true)} className="shrink-0 rounded-xl border-primary/30 hover:bg-primary/5">
            <Wand2 className="mr-2 h-4 w-4 text-primary" />
            Crear desde WhatsApp (IA)
          </Button>
        </div>
      </div>

      {/* Pestañas de separación por Categoría */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {([
          { key: 'all' as const, label: 'Todas las reservas', icon: LayoutGrid, stats: categoryCounts.all, accent: false },
          { key: 'miniturismo' as const, label: 'Miniturismo', icon: Compass, stats: categoryCounts.miniturismo, accent: false },
          { key: 'nacional' as const, label: 'Nacional', icon: MapPin, stats: categoryCounts.nacional, accent: false },
          { key: 'internacional' as const, label: 'Internacional', icon: Globe, stats: categoryCounts.internacional, accent: false },
          ...(categoryCounts.unassigned.trips > 0
            ? [{ key: 'unassigned' as const, label: 'Por separar', icon: HelpCircle, stats: categoryCounts.unassigned, accent: true }]
            : []),
        ]).map(({ key, label, icon: Icon, stats, accent }) => {
          const active = categoryFilter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setCategoryFilter(key)}
              className={cn(
                "flex items-center gap-3 p-3.5 rounded-xl border text-left transition-all",
                active
                  ? accent
                    ? "bg-amber-600 text-white border-amber-600 shadow-md"
                    : "bg-primary text-primary-foreground border-primary shadow-md"
                  : accent
                  ? "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/15"
                  : "bg-card text-foreground border-border/70 hover:border-primary/40 hover:bg-muted/40"
              )}
            >
              <div className={cn(
                "h-9 w-9 rounded-lg flex items-center justify-center shrink-0",
                active
                  ? "bg-white/20 text-white"
                  : accent
                  ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                  : "bg-primary/10 text-primary"
              )}>
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-sm truncate">{label}</p>
                <p className={cn(
                  "text-xs tabular-nums truncate mt-0.5",
                  active ? "text-white/85" : "text-muted-foreground"
                )}>
                  {stats.reservations} {stats.reservations === 1 ? 'reserva' : 'reservas'} · {stats.trips} {stats.trips === 1 ? 'viaje' : 'viajes'}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {holdConfig.enabled && (overdueHoldInfo.overdueIds.size > 0 || overdueHoldInfo.warningCount > 0) && (
        <div className={cn(
          "flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm",
          overdueHoldInfo.overdueIds.size > 0
            ? "border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-100"
            : "border-border bg-muted/40 text-foreground"
        )}>
          <div className="flex items-start sm:items-center gap-2.5">
            {overdueHoldInfo.overdueIds.size > 0 ? (
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <Clock className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5 sm:mt-0" />
            )}
            <div className="space-y-0.5">
              {overdueHoldInfo.overdueIds.size > 0 ? (
                <p className="font-medium leading-snug">
                  <span className="tabular-nums font-bold">{overdueHoldInfo.overdueIds.size}</span>{" "}
                  {overdueHoldInfo.overdueIds.size === 1 ? "reserva lleva" : "reservas llevan"} más de{" "}
                  <span className="tabular-nums font-semibold">{holdConfig.holdHours} h</span> sin seña registrada.
                </p>
              ) : (
                <p className="font-medium leading-snug">
                  <span className="tabular-nums font-bold">{overdueHoldInfo.warningCount}</span>{" "}
                  {overdueHoldInfo.warningCount === 1 ? "reserva está" : "reservas están"} próxima a vencer el plazo de{" "}
                  <span className="tabular-nums font-semibold">{holdConfig.holdHours} h</span> sin seña.
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {overdueHoldInfo.overdueIds.size > 0 && (
              <Button
                type="button"
                size="sm"
                variant={onlyOverdueHold ? "default" : "outline"}
                onClick={handleToggleOverdueHoldFilter}
                className="h-8 text-xs"
              >
                {onlyOverdueHold ? "Mostrar todas" : `Ver solo vencidas (${overdueHoldInfo.overdueIds.size})`}
              </Button>
            )}
            <Button asChild type="button" size="sm" variant="ghost" className="h-8 text-xs">
              <Link href="/admin/dashboard/settings">Ajustar plazo</Link>
            </Button>
          </div>
        </div>
      )}

      <Card className="border-border/70 shadow-sm rounded-2xl overflow-hidden">
        <CardHeader className="pb-4 border-b border-border/60 bg-muted/20">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input 
                        placeholder="Buscar por nombre de pasajero, DNI, destino o ID de reserva..."
                        className="pl-10 h-10 rounded-xl bg-background"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground shrink-0 px-1">
                    {devFlags.compactAdminDensity && (
                      <div
                        className="inline-flex items-center rounded-lg border border-border/80 bg-background p-0.5"
                        role="group"
                        aria-label="Modo de visualización"
                      >
                        <button
                          type="button"
                          onClick={() => handleDensityChange('cards')}
                          className={cn(
                            "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors",
                            densityMode === 'cards'
                              ? "bg-primary text-primary-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          <LayoutGrid className="w-3.5 h-3.5" />
                          Tarjetas
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDensityChange('compact')}
                          className={cn(
                            "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors",
                            densityMode === 'compact'
                              ? "bg-primary text-primary-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          <LayoutList className="w-3.5 h-3.5" />
                          Tabla Compacta
                        </button>
                      </div>
                    )}
                    <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-green-500" />Pagado</span>
                    <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-orange-500" />Parcial</span>
                    <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-red-500" />Pendiente</span>
                </div>
            </div>
        </CardHeader>
        <CardContent className="pt-5">
           {Object.keys(reservationsByTrip).length === 0 ? (
                <div className="py-14 text-center flex flex-col items-center justify-center gap-2 text-muted-foreground">
                    <p className="font-medium text-foreground">No hay viajes o reservas en esta sección</p>
                    <p className="text-sm max-w-md">
                        {categoryFilter !== 'all'
                          ? 'Todavía no hay viajes asignados a esta categoría o con los criterios buscados. Podés clasificar los viajes directamente desde el selector de categoría de cada viaje.'
                          : 'No se encontraron reservas con los criterios de búsqueda.'}
                    </p>
                    {categoryFilter !== 'all' && (
                        <Button variant="outline" size="sm" onClick={() => setCategoryFilter('all')} className="mt-2 rounded-xl">
                            Ver todas las categorías
                        </Button>
                    )}
                </div>
            ) : (
                <Accordion type="multiple" value={openTripIds} onValueChange={setOpenTripIds} className="w-full space-y-3">
                    {paginatedTripsList.items.map(({ tour, reservations: tripReservations, availableSeats, occupiedCount }) => {
                       return (
                       <AccordionItem value={tour.id} key={tour.id} className="border border-border/70 rounded-xl overflow-hidden bg-card">
                           <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-muted/35 hover:bg-muted/60 px-4 py-2 transition-colors gap-2">
                               <AccordionTrigger className="flex-1 text-base font-medium hover:no-underline py-1.5 text-left">
                                   <div className="flex flex-wrap items-center gap-2.5 pr-3">
                                       <span className="font-bold text-foreground text-base sm:text-lg">{tour.destination}</span>
                                       <span className="text-xs text-muted-foreground tabular-nums">
                                         · {formatDate(tour.date)} · {tripReservations.length} {tripReservations.length === 1 ? 'reserva' : 'reservas'}
                                       </span>
                                   </div>
                               </AccordionTrigger>
                               <div className="flex flex-wrap items-center gap-2 shrink-0 pb-1.5 sm:pb-0">
                                   <Select
                                       value={tour.category || 'unassigned'}
                                       onValueChange={(val) => handleTripCategoryChange(tour, val)}
                                   >
                                       <SelectTrigger
                                           className={cn(
                                               "h-7 w-[148px] text-xs font-medium rounded-lg",
                                               !tour.category && "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300"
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
                                   <Badge variant="secondary" className="tabular-nums">Ocup: {occupiedCount}</Badge>
                                   <Badge variant={availableSeats > 5 ? "default" : "destructive"} className="tabular-nums">Disp: {availableSeats}</Badge>
                               </div>
                           </div>
                           <AccordionContent className="p-4 pt-3 border-t border-border/60">
                                <div className="flex items-center justify-between pb-3 mb-3 border-b border-border/50">
                                    <p className="text-xs text-muted-foreground">
                                        Lista de reservas activas para <span className="font-semibold text-foreground">{tour.destination}</span>
                                    </p>
                                    <Button size="sm" className="rounded-xl" onClick={() => setAddingReservation({isOpen: true, tour: tour})}>
                                        <UserPlus className="mr-2 h-4 w-4"/>
                                        Agregar Reserva
                                    </Button>
                                </div>
                               {tripReservations.length > 0 ? (
                                devFlags.compactAdminDensity && densityMode === 'compact' ? (
                                  <ReservationsCompactTable
                                    tour={tour}
                                    tripReservations={tripReservations}
                                    passengers={passengers}
                                    boardingPoints={boardingPoints}
                                    sellers={sellers}
                                    pensions={pensions}
                                    roomTypes={roomTypes}
                                    openResIds={openResIds}
                                    onToggleExpand={(resId) =>
                                      setOpenResIds((prev) => ({
                                        ...prev,
                                        [resId]: prev[resId] === resId ? "" : resId,
                                      }))
                                    }
                                    onAssignTier={(resId) => setAssignTierState({ isOpen: true, reservationId: resId })}
                                    onManage={handleDialogOpen}
                                    onOpenPassenger360={
                                      devFlags.passenger360Drawer
                                        ? (p) => setDrawerPassenger(p)
                                        : undefined
                                    }
                                  />
                                ) : (
                                <div className="space-y-2">
                                {tripReservations.map((res, index) => {
                                    const reservationPassengers = passengers.filter(p => res.passengerIds.includes(p.id));
                                    const mainPassenger = passengers.find(p => p.id === res.passengerIds?.[0]);
                                    const calculatedPrice = reservationPassengers.reduce((total, p) => {
                                        const tier = tour.pricingTiers?.find(t => t.id === p.tierId);
                                        return total + (tier?.price ?? tour.price);
                                    }, 0);
                                    
                                    const paidAmount = res.installments?.details.reduce((sum, inst) => inst.isPaid ? sum + inst.amount : sum, 0) || 0;
                                    const balance = Math.max(0, calculatedPrice - paidAmount);
                                    const paymentColor = getPaymentColor(calculatedPrice, calculatedPrice - paidAmount);
                                    const assignedCount = (res.assignedSeats?.length || 0) + (res.assignedCabins?.length || 0);
                                    const notifTags = [
                                        res.status === 'Pendiente' ? 'res-pending' : '',
                                        res.paymentStatus !== 'Pagado' ? 'res-unpaid' : '',
                                        res.status === 'Confirmado' && assignedCount < res.paxCount ? 'res-seats' : '',
                                    ].filter(Boolean).join(' ');

                                    return (
                                        <Accordion
                                            key={`${res.id}-${index}`}
                                            type="single"
                                            collapsible
                                            value={openResIds[res.id] || ""}
                                            onValueChange={(val) => setOpenResIds((prev) => ({ ...prev, [res.id]: val }))}
                                        >
                                            <AccordionItem
                                                value={res.id}
                                                data-notif-target={`res:${res.id}`}
                                                data-notif-tags={notifTags || undefined}
                                                className="border border-border/70 rounded-xl overflow-hidden"
                                            >
                                                <div className="flex items-center bg-background hover:bg-muted/30">
                                                  <AccordionTrigger className="flex-1 px-4 py-3 hover:no-underline text-sm sm:text-base">
                                                      <div className="flex flex-wrap items-center justify-between w-full pr-3 gap-2">
                                                          <div className="flex items-center gap-2.5 min-w-0">
                                                              <div className={cn("w-2.5 h-2.5 rounded-full shrink-0", paymentColor)}></div>
                                                              <span className="font-semibold truncate">{res.passenger}</span>
                                                              <span className="text-xs text-muted-foreground font-medium hidden sm:inline">· {res.status}</span>
                                                          </div>
                                                          <div className="flex items-center gap-2.5 text-xs text-muted-foreground tabular-nums">
                                                              <span>{res.paxCount} pax</span>
                                                              <span className="hidden sm:inline">·</span>
                                                              <span className={cn("hidden sm:inline", assignedCount >= res.paxCount ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400")}>
                                                                  {assignedCount}/{res.paxCount} lug.
                                                              </span>
                                                              <span>·</span>
                                                              <span className="font-semibold text-foreground">${calculatedPrice.toLocaleString('es-AR')}</span>
                                                              {balance > 0 && (
                                                                  <span className="hidden md:inline text-amber-700 dark:text-amber-400 font-medium">
                                                                      (Saldo ${balance.toLocaleString('es-AR')})
                                                                  </span>
                                                              )}
                                                          </div>
                                                      </div>
                                                  </AccordionTrigger>
                                                  {devFlags.passenger360Drawer && mainPassenger && (
                                                    <Button
                                                      type="button"
                                                      variant="ghost"
                                                      size="icon"
                                                      className="h-8 w-8 mr-2 shrink-0 text-muted-foreground hover:text-primary"
                                                      title={`Ver Ficha 360° de ${mainPassenger.fullName}`}
                                                      onClick={() => setDrawerPassenger(mainPassenger)}
                                                    >
                                                      <UserRoundSearch className="w-4 h-4" />
                                                    </Button>
                                                  )}
                                                </div>
                                                <AccordionContent className="p-3.5 sm:p-4 bg-muted/20 border-t border-border/50">
                                                    <ReservationDetailPanel
                                                        reservation={res}
                                                        tour={tour}
                                                        passengers={passengers}
                                                        boardingPoints={boardingPoints}
                                                        sellers={sellers}
                                                        pensions={pensions}
                                                        roomTypes={roomTypes}
                                                        onAssignTier={() => setAssignTierState({ isOpen: true, reservationId: res.id })}
                                                        onManage={() => handleDialogOpen(tour, res)}
                                                        onTogglePassengerRetired={handleTogglePassengerRetired}
                                                    />
                                                </AccordionContent>
                                            </AccordionItem>
                                        </Accordion>
                                    )
                                })}
                                </div>
                                )
                               ) : (
                                <div className="text-center text-muted-foreground py-8 text-sm">
                                    No hay reservas registradas para este viaje aún.
                                </div>
                               )}
                           </AccordionContent>
                       </AccordionItem>
                       )
                    })}
                </Accordion>
            )}
            {paginatedTripsList.totalPages > 1 && (
              <div className="flex items-center justify-between pt-4 mt-4 border-t border-border/60 text-xs text-muted-foreground">
                <span className="tabular-nums">
                  Mostrando viajes {paginatedTripsList.startIndex + 1}–{paginatedTripsList.endIndex} de {paginatedTripsList.totalItems}
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-xs"
                    disabled={!paginatedTripsList.hasPrev}
                    onClick={() => setTripsPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                    Anterior
                  </Button>
                  <span className="px-2 font-medium text-foreground tabular-nums">
                    {paginatedTripsList.page} / {paginatedTripsList.totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-xs"
                    disabled={!paginatedTripsList.hasNext}
                    onClick={() => setTripsPage((p) => Math.min(paginatedTripsList.totalPages, p + 1))}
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
    </>
  )
}
    

    






    

"use client"

import { useEffect, useState, useMemo, useCallback } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useToast } from "@/hooks/use-toast"
import type { Passenger, Seller, Reservation, PaymentStatus, Tour, BoardingPoint, RoomType, CreatorContext, SeatLocationPreference } from "@/lib/types"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select"
import { SearchableSelect } from "@/components/searchable-select"
import { UserPlus, XCircle, Trash2, Users, Armchair, Award } from "lucide-react"
import { Checkbox } from "../ui/checkbox"
import { ScrollArea } from "../ui/scroll-area"
import { DatePicker } from "../ui/date-picker"
import { savePassenger, saveReservation, isDniUnique } from "@/lib/firestore-services"
import { validatePassengerRequiredFields } from "@/lib/employee-permissions"
import { useAuth } from "@/components/auth/auth-provider"
import { cn } from "@/lib/utils"
import { Card } from "@/components/ui/card"

interface AddReservationFormProps {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  onSave: (reservation: Reservation) => void
  tour: Tour
  passengers: Passenger[]
  allReservations: Reservation[]
  onPassengerCreated: (newPassenger: Passenger) => void
  onPassengerUpdated?: (updatedPassenger: Passenger) => void
  sellers: Seller[]
  boardingPoints: BoardingPoint[]
  roomTypes: RoomType[]
}

type BookingPassenger = Partial<Omit<Passenger, 'id'>> & {
    tempId: string;
    isNew: boolean;
    existingId?: string;
    seatLocationPreference?: SeatLocationPreference;
};

const createNewBookingPassenger = (): BookingPassenger => ({
    tempId: `new-${Date.now()}-${Math.random()}`,
    isNew: true,
    firstName: "",
    lastName: "",
    fullName: "",
    dni: "",
    dob: null,
    phone: "",
    family: "",
    nationality: "Argentina",
    province: "",
    isRetired: false,
    tierId: "adult",
    seatLocationPreference: "sin_preferencia",
});


export function AddReservationForm({ 
    isOpen, onOpenChange, onSave, tour, passengers, allReservations, 
    onPassengerCreated, onPassengerUpdated, sellers, boardingPoints, roomTypes 
}: AddReservationFormProps) {
    const [bookingPassengers, setBookingPassengers] = useState<BookingPassenger[]>([createNewBookingPassenger()]);
    const [reservationDetails, setReservationDetails] = useState({
        sellerId: undefined as string | undefined,
        paymentStatus: "Pendiente" as PaymentStatus,
        boardingPointId: undefined as string | undefined,
        roomTypeId: undefined as string | undefined,
        finalPrice: tour.price,
    });
    
    const { toast } = useToast();
    const { user, userRole } = useAuth();

    useEffect(() => {
        if (isOpen) {
            setBookingPassengers([createNewBookingPassenger()]);
            setReservationDetails({
                sellerId: undefined,
                paymentStatus: "Pendiente",
                boardingPointId: undefined,
                roomTypeId: undefined,
                finalPrice: tour.price,
            });
        }
    }, [isOpen, tour.price]);
    
    useEffect(() => {
        const total = bookingPassengers.reduce((acc, passenger) => {
            const tier = tour.pricingTiers?.find(t => t.id === passenger.tierId);
            return acc + (tier?.price ?? tour.price);
        }, 0);
        setReservationDetails(prev => ({...prev, finalPrice: total}));
    }, [bookingPassengers, tour]);


    const availablePassengersForSearch = useMemo(() => {
        const bookedPassengerIdsForThisTour = new Set(
          allReservations
            .filter(r => r.tripId === tour.id)
            .flatMap(r => r.passengerIds || [])
        );
        const alreadyInBookingListIds = new Set(
            bookingPassengers.filter(p => p.existingId).map(p => p.existingId)
        );
        
        return passengers.filter(p => !bookedPassengerIdsForThisTour.has(p.id) && !alreadyInBookingListIds.has(p.id));
    }, [passengers, allReservations, tour.id, bookingPassengers]);

    const sellerOptions = useMemo(() => {
        return sellers.map(s => ({
          value: s.id,
          label: s.name,
          keywords: [s.dni]
        }));
    }, [sellers]);
    
    const familyMembersToAdd = useMemo(() => {
        if (bookingPassengers.length === 0 || bookingPassengers[0].isNew) return [];
        const mainPassenger = bookingPassengers[0];
        if (!mainPassenger.family) return [];

        const alreadyInBookingIds = new Set(bookingPassengers.map(bp => bp.existingId));

        return passengers.filter(p => p.family === mainPassenger.family && !alreadyInBookingIds.has(p.id));
    }, [bookingPassengers, passengers]);

    const handlePassengerDataChange = (tempId: string, field: keyof BookingPassenger, value: any) => {
        setBookingPassengers(prev => prev.map(p => {
            if (p.tempId === tempId) {
                return { ...p, [field]: value };
            }
            return p;
        }));
    }
    
    const handleSelectExistingPassenger = (tempId: string, passengerId: string) => {
         const passenger = passengers.find(p => p.id === passengerId);
         if (!passenger) return;
         
         const dobFromDb = passenger.dob as any;
         let dobDate: Date | null = null;
         if (dobFromDb) {
             dobDate = dobFromDb.toDate ? dobFromDb.toDate() : new Date(dobFromDb);
         }

         const parts = String(passenger.fullName || "").trim().split(/\s+/);
         const fallbackFirst = parts[0] || "";
         const fallbackLast = parts.slice(1).join(" ");

         setBookingPassengers(prev => prev.map(p => {
            if (p.tempId === tempId) {
                return {
                    ...p,
                    ...passenger,
                    firstName: passenger.firstName || fallbackFirst,
                    lastName: passenger.lastName || fallbackLast,
                    nationality: passenger.nationality || "Argentina",
                    province: passenger.province || "",
                    isRetired: Boolean(passenger.isRetired),
                    dob: dobDate,
                    isNew: false,
                    existingId: passenger.id,
                };
            }
            return p;
         }));

         const isFirstPassenger = bookingPassengers.findIndex(p => p.tempId === tempId) === 0;
         if (isFirstPassenger && passenger.boardingPointId) {
             setReservationDetails(prev => ({...prev, boardingPointId: passenger.boardingPointId}));
         }
    }

    const addPassengerSlot = () => {
        setBookingPassengers(prev => [...prev, createNewBookingPassenger()]);
    }
    
    const removePassengerSlot = (tempId: string) => {
        setBookingPassengers(prev => prev.filter(p => p.tempId !== tempId));
    }
    
    const addFamilyMemberToBooking = (member: Passenger) => {
        const newBookingPassenger: BookingPassenger = {
            tempId: `existing-${member.id}`,
            isNew: false,
            existingId: member.id,
            ...member,
            dob: member.dob ? (member.dob instanceof Date ? member.dob : new Date(member.dob)) : null,
        };
        setBookingPassengers(prev => [...prev, newBookingPassenger]);
    };

    const handleSubmitReservation = async () => {
        if (bookingPassengers.length === 0) {
            toast({ title: "Faltan datos", description: "Agregá al menos un pasajero.", variant: "destructive" });
            return;
        }

        const creator: CreatorContext = {
            by: user!.id,
            role: userRole as 'admin' | 'employee',
        };
        
        const passengerIds: string[] = [];
        const passengerSeatTypes: Record<string, SeatLocationPreference> = {};
        let resolvedMainPassengerName = "";
        
        for (let idx = 0; idx < bookingPassengers.length; idx++) {
            const bp = bookingPassengers[idx];
            const firstName = String(bp.firstName || "").trim();
            const lastName = String(bp.lastName || "").trim();
            const computedFullName = `${firstName} ${lastName}`.trim() || String(bp.fullName || "").trim();
            const dni = String(bp.dni || "").trim();
            const nationality = String(bp.nationality || "").trim();
            const province = String(bp.province || "").trim();

            if (bp.isNew) {
                const validation = validatePassengerRequiredFields({
                    firstName,
                    lastName,
                    fullName: computedFullName,
                    dni,
                    nationality,
                    province,
                });
                if (!validation.valid) {
                    toast({
                        title: `Datos incompletos (Pasajero ${idx + 1})`,
                        description: `Completá: ${validation.missingFields.join(", ")}. Embarque y demás datos son opcionales.`,
                        variant: "destructive",
                    });
                    return;
                }
            } else if (!computedFullName || !dni) {
                toast({
                    title: "Datos incompletos",
                    description: `Faltan datos para el pasajero "${computedFullName || 'desconocido'}".`,
                    variant: "destructive",
                });
                return;
            }

            if (idx === 0) {
                resolvedMainPassengerName = computedFullName;
            }

            let resolvedPassengerId = '';
            if (bp.isNew) {
                const isUnique = await isDniUnique(dni);
                if (!isUnique) {
                     toast({ title: "DNI ya registrado", description: `El DNI ${dni} ya está asociado a una cuenta. Buscalo en la lista.`, variant: "destructive" });
                     return;
                }
                const payload: Partial<Passenger> = {
                    firstName,
                    lastName,
                    fullName: computedFullName,
                    dni,
                    nationality,
                    province,
                    dob: bp.dob || null,
                    phone: String(bp.phone || "").trim(),
                    family: String(bp.family || "").trim() || `Familia ${lastName || computedFullName.split(' ').pop()}`.trim(),
                    isRetired: Boolean(bp.isRetired),
                    tierId: bp.tierId || "adult",
                };
                const newId = await savePassenger(payload);
                resolvedPassengerId = newId;
                passengerIds.push(newId);
                onPassengerCreated({ ...payload, id: newId } as Passenger);
            } else if (bp.existingId) {
                const existingPax = passengers.find(p => p.id === bp.existingId);
                const updates: Partial<Passenger> = {
                    phone: bp.phone,
                    dob: bp.dob,
                    isRetired: Boolean(bp.isRetired),
                };
                await savePassenger(updates, bp.existingId);
                if (existingPax && onPassengerUpdated) {
                    onPassengerUpdated({ ...existingPax, ...updates });
                }
                resolvedPassengerId = bp.existingId;
                passengerIds.push(bp.existingId);
            }

            if (resolvedPassengerId && bp.seatLocationPreference && bp.seatLocationPreference !== 'sin_preferencia') {
                passengerSeatTypes[resolvedPassengerId] = bp.seatLocationPreference;
            }
        }
        
        const mainPassengerName = resolvedMainPassengerName || bookingPassengers[0].fullName || "Pasajero";

        const reservationToSave: Omit<Reservation, 'id'> = {
            tripId: tour.id,
            passenger: mainPassengerName,
            passengerIds: passengerIds,
            passengerSeatTypes: Object.keys(passengerSeatTypes).length > 0 ? passengerSeatTypes : undefined,
            paxCount: bookingPassengers.length,
            assignedSeats: [],
            assignedCabins: [],
            status: 'Pendiente',
            paymentStatus: reservationDetails.paymentStatus,
            sellerId: reservationDetails.sellerId || 'unassigned',
            finalPrice: reservationDetails.finalPrice,
            boardingPointId: reservationDetails.boardingPointId || undefined,
            roomTypeId: reservationDetails.roomTypeId === 'none' ? undefined : reservationDetails.roomTypeId,
            createdBy: creator
        }

        const newId = await saveReservation(reservationToSave);
        onSave({ id: newId, ...reservationToSave});
    }

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-3xl flex flex-col h-[90vh]">
                <DialogHeader>
                    <DialogTitle>Agregar Reserva a {tour.destination}</DialogTitle>
                    <DialogDescription>
                        Busca o crea los pasajeros y completa los detalles de la reserva.
                    </DialogDescription>
                </DialogHeader>

                <ScrollArea className="flex-grow pr-6 -mr-6 mt-4 border-t pt-4">
                   <div className="space-y-4">
                     {bookingPassengers.map((pax, index) => (
                        <Card key={pax.tempId} className="p-4 relative">
                            <Label className="font-semibold text-base mb-2 block">{index === 0 ? 'Pasajero Principal' : `Acompañante ${index + 1}`}</Label>
                            {index > 0 && (
                                <Button variant="ghost" size="icon" className="absolute top-2 right-2 h-7 w-7 text-destructive" onClick={() => removePassengerSlot(pax.tempId)}>
                                    <Trash2 className="w-4 h-4"/>
                                </Button>
                            )}
                            <div className="space-y-4">
                               <SearchableSelect
                                  options={availablePassengersForSearch.map(p => ({ value: p.id, label: `${p.fullName} (${p.dni})`, keywords: [p.dni]}))}
                                  value={pax.existingId || ''}
                                  onChange={(val) => handleSelectExistingPassenger(pax.tempId, val)}
                                  placeholder="Buscar pasajero existente..."
                                  className="col-span-2"
                               />
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <Label>Nombre *</Label>
                                        <Input
                                          value={pax.firstName || ''}
                                          onChange={e => {
                                            const first = e.target.value;
                                            handlePassengerDataChange(pax.tempId, 'firstName', first);
                                            handlePassengerDataChange(pax.tempId, 'fullName', `${first} ${pax.lastName || ''}`.trim());
                                          }}
                                          disabled={!pax.isNew}
                                          placeholder="Nombre"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label>Apellido *</Label>
                                        <Input
                                          value={pax.lastName || ''}
                                          onChange={e => {
                                            const last = e.target.value;
                                            handlePassengerDataChange(pax.tempId, 'lastName', last);
                                            handlePassengerDataChange(pax.tempId, 'fullName', `${pax.firstName || ''} ${last}`.trim());
                                          }}
                                          disabled={!pax.isNew}
                                          placeholder="Apellido"
                                        />
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="space-y-1">
                                        <Label>DNI *</Label>
                                        <Input value={pax.dni || ''} onChange={e => handlePassengerDataChange(pax.tempId, 'dni', e.target.value)} disabled={!pax.isNew} placeholder="Sin puntos"/>
                                    </div>
                                    <div className="space-y-1">
                                        <Label>Nacionalidad *</Label>
                                        <Input value={pax.nationality || ''} onChange={e => handlePassengerDataChange(pax.tempId, 'nationality', e.target.value)} disabled={!pax.isNew && !!pax.nationality} placeholder="Argentina"/>
                                    </div>
                                    <div className="space-y-1">
                                        <Label>Provincia *</Label>
                                        <Input value={pax.province || ''} onChange={e => handlePassengerDataChange(pax.tempId, 'province', e.target.value)} disabled={!pax.isNew && !!pax.province} placeholder="Ej: Buenos Aires"/>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <Label>Fecha de Nacimiento <span className="text-muted-foreground font-normal text-xs">(opcional)</span></Label>
                                        <DatePicker 
                                          date={pax.dob ? new Date(pax.dob) : undefined} 
                                          setDate={d => handlePassengerDataChange(pax.tempId, 'dob', d)} 
                                          disabled={!pax.isNew && !!pax.dob}
                                          captionLayout="dropdown-buttons"
                                          fromYear={new Date().getFullYear() - 100}
                                          toYear={new Date().getFullYear()}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label>Teléfono <span className="text-muted-foreground font-normal text-xs">(opcional)</span></Label>
                                        <Input value={pax.phone || ''} onChange={e => handlePassengerDataChange(pax.tempId, 'phone', e.target.value)} disabled={!pax.isNew && !!pax.phone} />
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                                    <div className="space-y-1">
                                        <Label className="flex items-center gap-1.5">
                                            <Armchair className="w-4 h-4 text-primary" />
                                            Ubicación / Tipo de Asiento deseado
                                        </Label>
                                        <Select
                                            value={pax.seatLocationPreference || 'sin_preferencia'}
                                            onValueChange={(val: SeatLocationPreference) => handlePassengerDataChange(pax.tempId, 'seatLocationPreference', val)}
                                        >
                                            <SelectTrigger>
                                                <SelectValue placeholder="Seleccionar ubicación de asiento..." />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="sin_preferencia">Sin preferencia</SelectItem>
                                                <SelectItem value="cama">Butaca Cama</SelectItem>
                                                <SelectItem value="panoramica">Panorámica</SelectItem>
                                                <SelectItem value="cafetera">Cafetera</SelectItem>
                                                <SelectItem value="semicama">Butaca Semicama</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <label
                                      htmlFor={`add-res-retired-${pax.tempId}`}
                                      className={cn(
                                        "flex items-center justify-between gap-2 h-10 px-3 rounded-md border cursor-pointer transition-colors",
                                        pax.isRetired
                                          ? "border-indigo-500/40 bg-indigo-500/10"
                                          : "border-border bg-muted/20 hover:bg-muted/40"
                                      )}
                                    >
                                      <span className="flex items-center gap-2 text-xs font-medium text-foreground">
                                        <Checkbox
                                          id={`add-res-retired-${pax.tempId}`}
                                          checked={Boolean(pax.isRetired)}
                                          onCheckedChange={(checked) =>
                                            handlePassengerDataChange(pax.tempId, 'isRetired', Boolean(checked))
                                          }
                                        />
                                        <span>Es jubilado/a</span>
                                      </span>
                                      <Award
                                        className={cn(
                                          "w-4 h-4 shrink-0",
                                          pax.isRetired
                                            ? "text-indigo-600 dark:text-indigo-400"
                                            : "text-muted-foreground/50"
                                        )}
                                      />
                                    </label>
                                </div>
                            </div>
                        </Card>
                     ))}
                     <Button variant="outline" size="sm" onClick={addPassengerSlot}><UserPlus className="w-4 h-4 mr-2"/>Añadir Pasajero</Button>
                     
                     {familyMembersToAdd.length > 0 && (
                        <Card className="p-4 mt-4">
                            <Label className="font-semibold text-base mb-2 block flex items-center gap-2"><Users className="w-5 h-5"/> Añadir desde Grupo Familiar</Label>
                             <div className="space-y-2">
                                {familyMembersToAdd.map(member => (
                                    <div key={member.id} className="flex items-center justify-between p-2 rounded-md hover:bg-muted/50">
                                        <p>{member.fullName} <span className="text-xs text-muted-foreground">({member.dni})</span></p>
                                        <Button size="sm" variant="secondary" onClick={() => addFamilyMemberToBooking(member)}>
                                            <UserPlus className="w-4 h-4 mr-2"/> Añadir
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        </Card>
                     )}
                   </div>
                   
                   <div className="space-y-4 pt-6 mt-6 border-t">
                      <div className="grid grid-cols-2 gap-4">
                         <div className="space-y-2">
                            <Label htmlFor="paxCount">Cantidad de Pasajeros</Label>
                            <Input id="paxCount" type="number" value={bookingPassengers.length} disabled />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="finalPrice">Precio Final (Total)</Label>
                            <Input id="finalPrice" type="number" value={reservationDetails.finalPrice} onChange={(e) => setReservationDetails(prev => ({...prev, finalPrice: parseFloat(e.target.value) || 0}))} />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="seller">Vendedor/a</Label>
                            <SearchableSelect options={sellerOptions} value={reservationDetails.sellerId || ''} onChange={(value) => setReservationDetails(prev => ({...prev, sellerId: value}))} placeholder="Buscar vendedor..." listHeight="h-32"/>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="paymentStatus">Estado de Pago</Label>
                            <Select value={reservationDetails.paymentStatus} onValueChange={(val: PaymentStatus) => setReservationDetails(prev => ({...prev, paymentStatus: val}))}>
                                <SelectTrigger id="paymentStatus"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="Pendiente">Pendiente</SelectItem>
                                    <SelectItem value="Parcial">Parcial</SelectItem>
                                    <SelectItem value="Pagado">Pagado</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                     <div className="space-y-2">
                        <Label htmlFor="roomTypeId">Tipo de Habitación</Label>
                        <Select value={reservationDetails.roomTypeId} onValueChange={(val) => setReservationDetails(prev => ({...prev, roomTypeId: val}))}>
                            <SelectTrigger id="roomTypeId"><SelectValue placeholder="Seleccionar habitación..."/></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="none">Sin habitación</SelectItem>
                                {roomTypes.map(rt => <SelectItem key={rt.id} value={rt.id}>{rt.name}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="boardingPointId">
                          Punto de Embarque{" "}
                          <span className="text-muted-foreground font-normal text-xs">(opcional — se puede asignar después)</span>
                        </Label>
                        <Select
                          value={reservationDetails.boardingPointId || "none"}
                          onValueChange={(val) => setReservationDetails(prev => ({...prev, boardingPointId: val === "none" ? undefined : val}))}
                        >
                            <SelectTrigger id="boardingPointId"><SelectValue placeholder="Sin asignar (opcional)"/></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="none">Sin asignar (completar luego)</SelectItem>
                                {boardingPoints.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                   </div>
                </ScrollArea>
                
                <DialogFooter className="mt-auto pt-4 border-t shrink-0">
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button onClick={handleSubmitReservation} disabled={bookingPassengers.length === 0}>Guardar Reserva</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

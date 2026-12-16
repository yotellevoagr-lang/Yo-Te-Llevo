"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { useAuth } from "@/components/auth/auth-provider";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Loader2,
  ArrowLeft,
  Plane,
  History,
  Package,
  Compass,
  MapPin,
  Globe,
  LayoutGrid,
  Users,
  QrCode,
  ListChecks,
  Armchair,
  Clock,
  CreditCard,
  Gift,
} from "lucide-react";
import { getAllFromCollection_client, getDocumentById } from "@/lib/firestore-services";
import type {
  Tour,
  TourCategory,
  Reservation,
  Passenger,
  BoardingPoint,
  Pension,
  RoomType,
  GeneralSettings,
} from "@/lib/types";
import Image from "next/image";
import { getDisplayUrl, cn } from "@/lib/utils";
import Link from "next/link";
import { useNotificationHighlight } from "@/hooks/use-notification-highlight";
import { useFeatureVisibility } from "@/hooks/use-feature-visibility";
import {
  ClientTripDetailDialog,
  type ClientTripModalTab,
} from "@/components/client/client-trip-detail-dialog";

const CATEGORY_LABELS: Record<TourCategory, string> = {
  miniturismo: "Miniturismo",
  nacional: "Nacional",
  internacional: "Internacional",
};

function getDaysUntil(date: Date): number {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTrip = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return Math.round((startTrip - startToday) / (24 * 60 * 60 * 1000));
}

function TripCard({
  reservation,
  tour,
  boardingPointName,
  isUpcoming,
  onOpenDetail,
}: {
  reservation: Reservation;
  tour: Tour;
  boardingPointName?: string;
  isUpcoming: boolean;
  onOpenDetail: (reservation: Reservation, tour: Tour, tab: ClientTripModalTab) => void;
}) {
  const imageUrl = tour.backgroundImage || "";
  const categoryLabel = tour.category ? CATEGORY_LABELS[tour.category] : "Viaje Grupal";
  const finalPrice = reservation.finalPrice || 0;
  const paidAmount =
    reservation.paymentStatus === "Pagado"
      ? finalPrice
      : (reservation.installments?.details || []).reduce(
          (sum, d) => sum + (d.isPaid ? d.amount : 0),
          0
        );
  const balance = reservation.paymentStatus === "Pagado" ? 0 : Math.max(0, finalPrice - paidAmount);
  const paymentPct = finalPrice > 0 ? Math.min(100, Math.round((paidAmount / finalPrice) * 100)) : 100;
  const currencyPrefix = tour.currency === "USD" ? "US$" : "$";
  const diffDays = getDaysUntil(tour.date);

  const seatsLabel = [
    ...(reservation.assignedSeats || []).map((s) => s.seatId),
    ...(reservation.assignedCabins || []).map((c) => `Cam. ${c.cabinId}`),
  ].join(", ");

  return (
    <Card
      data-notif-target={`res:${reservation.id}`}
      className="overflow-hidden rounded-2xl border-border/80 bg-card hover:border-primary/40 transition-colors flex flex-col"
    >
      <CardContent className="p-0 flex-1 flex flex-col">
        <div className="relative w-full aspect-[16/10] bg-muted overflow-hidden">
          {imageUrl ? (
            <Image
              src={getDisplayUrl(imageUrl)}
              alt={tour.destination}
              fill
              className="object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-800 to-slate-900 text-white/80">
              <Plane className="w-10 h-10" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/25" />
          <div className="absolute top-3 left-3.5 right-3.5 flex items-center justify-between text-xs font-medium text-white">
            <span>{categoryLabel}</span>
            <span
              className={cn(
                "px-2 py-0.5 rounded-md text-[11px] font-semibold",
                reservation.status === "Confirmado"
                  ? "bg-emerald-600/90 text-white"
                  : "bg-amber-600/90 text-white"
              )}
            >
              {reservation.status}
            </span>
          </div>
          <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between gap-2 text-white">
            <h3 className="font-headline font-bold text-lg leading-snug line-clamp-1">
              {tour.destination}
            </h3>
            {isUpcoming && (
              <span className="text-xs font-semibold text-amber-200 whitespace-nowrap shrink-0 tabular-nums">
                {diffDays === 0 ? "Hoy" : diffDays === 1 ? "Mañana" : `En ${diffDays} d`}
              </span>
            )}
          </div>
        </div>

        <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {tour.date.toLocaleDateString("es-AR", {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })}
                {tour.departureTime ? ` · ${tour.departureTime}` : ""}
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-foreground/85 tabular-nums">
                <Users className="w-3.5 h-3.5 text-primary" />
                {reservation.paxCount} {reservation.paxCount === 1 ? "pax" : "pax"}
              </span>
            </div>

            {isUpcoming && (boardingPointName || seatsLabel) && (
              <div className="text-xs text-muted-foreground space-y-1 pt-1">
                {boardingPointName && (
                  <p className="flex items-center gap-1.5 truncate">
                    <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="truncate">{boardingPointName}</span>
                  </p>
                )}
                {seatsLabel && (
                  <p className="flex items-center gap-1.5 truncate tabular-nums">
                    <Armchair className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="truncate">Butacas: {seatsLabel}</span>
                  </p>
                )}
              </div>
            )}

            {/* Payment progress bar */}
            {isUpcoming && finalPrice > 0 && (
              <div className="pt-2 border-t border-border/60 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span
                    className={cn(
                      "font-semibold",
                      balance === 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-amber-600 dark:text-amber-400"
                    )}
                  >
                    {balance === 0 ? "Pagado 100%" : `Saldo: ${currencyPrefix}${Math.round(balance).toLocaleString("es-AR")}`}
                  </span>
                  <span className="text-muted-foreground tabular-nums">{paymentPct}%</span>
                </div>
                <Progress value={paymentPct} className="h-1.5" />
              </div>
            )}
          </div>

          {/* Action buttons */}
          <div className="pt-2 border-t border-border/60 flex items-center gap-2">
            <Button
              size="sm"
              className="flex-1 h-8 text-xs"
              onClick={() => onOpenDetail(reservation, tour, "pass")}
            >
              <QrCode className="w-3.5 h-3.5 mr-1.5" />
              {isUpcoming ? "Pase QR" : "Ver Pase"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="flex-1 h-8 text-xs"
              onClick={() =>
                onOpenDetail(reservation, tour, isUpcoming ? "checklist" : "payments")
              }
            >
              {isUpcoming ? (
                <>
                  <ListChecks className="w-3.5 h-3.5 mr-1.5" />
                  Detalles
                </>
              ) : (
                <>
                  <CreditCard className="w-3.5 h-3.5 mr-1.5" />
                  Resumen
                </>
              )}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function MyTripsPage() {
  const { user, loading: authLoading } = useAuth();
  const { visibility } = useFeatureVisibility();
  const router = useRouter();
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [allPassengers, setAllPassengers] = useState<Passenger[]>([]);
  const [boardingPoints, setBoardingPoints] = useState<BoardingPoint[]>([]);
  const [pensions, setPensions] = useState<Pension[]>([]);
  const [roomTypes, setRoomTypes] = useState<RoomType[]>([]);
  const [generalSettings, setGeneralSettings] = useState<GeneralSettings | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<"all" | TourCategory>("all");
  const [isLoading, setIsLoading] = useState(true);

  const [detailState, setDetailState] = useState<{
    open: boolean;
    reservation: Reservation | null;
    tour: Tour | null;
    tab: ClientTripModalTab;
  }>({
    open: false,
    reservation: null,
    tour: null,
    tab: "pass",
  });

  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        router.replace("/login");
        return;
      }

      const fetchData = async () => {
        setIsLoading(true);
        const [
          allReservations,
          allTours,
          passengersList,
          bpList,
          pensionsList,
          roomTypesList,
          settingsDoc,
        ] = await Promise.all([
          getAllFromCollection_client<Reservation>("reservations").catch(() => [] as Reservation[]),
          getAllFromCollection_client<Tour>("tours").catch(() => [] as Tour[]),
          getAllFromCollection_client<Passenger>("passengers").catch(() => [] as Passenger[]),
          getAllFromCollection_client<BoardingPoint>("boarding_points").catch(
            () => [] as BoardingPoint[]
          ),
          getAllFromCollection_client<Pension>("pensions").catch(() => [] as Pension[]),
          getAllFromCollection_client<RoomType>("room_types").catch(() => [] as RoomType[]),
          getDocumentById<GeneralSettings>("settings", "general").catch(() => null),
        ]);

        const userReservations = allReservations.filter(
          (r) => Array.isArray(r.passengerIds) && r.passengerIds.includes(user.id)
        );
        const processedTours = allTours.map((t) => ({
          ...t,
          date: t.date
            ? new Date((t.date as any).seconds ? (t.date as any).toDate() : t.date)
            : new Date(),
        }));

        setReservations(userReservations);
        setTours(processedTours);
        setAllPassengers(passengersList);
        setBoardingPoints(bpList);
        setPensions(pensionsList);
        setRoomTypes(roomTypesList);
        setGeneralSettings(settingsDoc);
        setIsLoading(false);
      };

      fetchData();
    }
  }, [user, authLoading, router]);

  const handleNotifTarget = useCallback(() => {
    setSelectedCategory("all");
  }, []);

  useNotificationHighlight({
    ready: !authLoading && !isLoading,
    onTarget: handleNotifTarget,
  });

  const currentPassenger = useMemo(
    () => allPassengers.find((p) => p.id === user?.id) || null,
    [allPassengers, user?.id]
  );

  const bpMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const bp of boardingPoints) map.set(bp.id, bp.name);
    return map;
  }, [boardingPoints]);

  const { upcomingTrips, completedTrips, totalTripsCount, nextTrip } = useMemo(() => {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const userTours = reservations
      .map((res) => {
        const tour = tours.find((t) => t.id === res.tripId);
        return tour ? { reservation: res, tour } : null;
      })
      .filter((item): item is { reservation: Reservation; tour: Tour } => Boolean(item));

    const allUpcoming = userTours
      .filter(
        (item) =>
          item.tour.date >= todayStart &&
          (item.reservation.status === "Confirmado" || item.reservation.status === "Pendiente")
      )
      .sort((a, b) => a.tour.date.getTime() - b.tour.date.getTime());

    const filteredByCat =
      selectedCategory === "all"
        ? userTours
        : userTours.filter((item) => item.tour.category === selectedCategory);

    const upcoming = filteredByCat
      .filter(
        (item) =>
          item.tour.date >= todayStart &&
          (item.reservation.status === "Confirmado" || item.reservation.status === "Pendiente")
      )
      .sort((a, b) => a.tour.date.getTime() - b.tour.date.getTime());

    const completed = filteredByCat
      .filter((item) => item.tour.date < todayStart)
      .sort((a, b) => b.tour.date.getTime() - a.tour.date.getTime());

    return {
      upcomingTrips: upcoming,
      completedTrips: completed.slice(0, 9),
      totalTripsCount: userTours.filter((item) => item.tour.date < todayStart).length,
      nextTrip: allUpcoming[0] || null,
    };
  }, [reservations, tours, selectedCategory]);

  const openDetailModal = (
    reservation: Reservation,
    tour: Tour,
    tab: ClientTripModalTab = "pass"
  ) => {
    setDetailState({ open: true, reservation, tour, tab });
  };

  if (authLoading || isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-10 h-10 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-background">
      <SiteHeader />

      <ClientTripDetailDialog
        open={detailState.open}
        onOpenChange={(open) => setDetailState((prev) => ({ ...prev, open }))}
        initialTab={detailState.tab}
        reservation={detailState.reservation}
        tour={detailState.tour}
        passenger={currentPassenger}
        allPassengers={allPassengers}
        boardingPoints={boardingPoints}
        pensions={pensions}
        roomTypes={roomTypes}
        generalSettings={generalSettings}
      />

      <main className="flex-1 py-10 md:py-14">
        <div className="container max-w-5xl space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="rounded-xl -ml-2 text-muted-foreground hover:text-foreground"
            >
              <Link href="/profile">
                <ArrowLeft className="mr-1.5 h-4 w-4" />
                Volver a Mi Perfil
              </Link>
            </Button>
            {visibility.benefitsClients && (
              <Button asChild variant="outline" size="sm" className="rounded-xl">
                <Link href="/profile/benefits">
                  <Gift className="mr-1.5 h-4 w-4 text-primary" />
                  Mis Beneficios
                </Link>
              </Button>
            )}
          </div>

          {/* Header & Summary */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 p-6 sm:p-8 rounded-2xl border border-border/80 bg-card">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-primary">
                Mis reservas, pases de abordo y preparación
              </p>
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold font-headline">
                Mis Viajes
              </h1>
              <p className="text-sm text-muted-foreground max-w-xl">
                Descargá tu Pase de Abordo con código QR, revisá tus cuotas, punto de embarque, pronóstico del clima y tu checklist antes de viajar.
              </p>
            </div>

            <div className="flex items-center gap-3.5 p-4 rounded-xl bg-primary/10 text-primary shrink-0">
              <Package className="w-7 h-7" />
              <div>
                <p className="text-xs font-medium">Viajes realizados</p>
                <p className="text-2xl font-extrabold font-headline tabular-nums leading-none mt-0.5">
                  {totalTripsCount}
                </p>
              </div>
            </div>
          </div>

          {/* Featured Next Departure Spotlight */}
          {nextTrip && (
            <div className="p-5 sm:p-6 rounded-2xl border border-primary/30 bg-primary/[0.04] flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-semibold text-primary">Tu próxima salida</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {(() => {
                      const d = getDaysUntil(nextTrip.tour.date);
                      return d === 0 ? "¡Sale hoy!" : d === 1 ? "¡Sale mañana!" : `Faltan ${d} días`;
                    })()}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {nextTrip.tour.date.toLocaleDateString("es-AR", {
                      weekday: "short",
                      day: "2-digit",
                      month: "long",
                    })}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold font-headline">
                  {nextTrip.tour.destination}
                </h2>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground pt-0.5">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-primary" />
                    Presentación: {nextTrip.tour.presentationTime || "30 min antes"}
                    {nextTrip.tour.departureTime ? ` · Salida ${nextTrip.tour.departureTime}` : ""}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-primary" />
                    {bpMap.get(nextTrip.reservation.boardingPointId || "") ||
                      nextTrip.tour.departurePoint ||
                      "Embarque a confirmar"}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  onClick={() => openDetailModal(nextTrip.reservation, nextTrip.tour, "pass")}
                  className="whitespace-nowrap"
                >
                  <QrCode className="w-4 h-4 mr-1.5" />
                  Abrir Pase de Abordo QR
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openDetailModal(nextTrip.reservation, nextTrip.tour, "checklist")}
                  className="whitespace-nowrap"
                >
                  <ListChecks className="w-4 h-4 mr-1.5" />
                  Checklist y Clima
                </Button>
              </div>
            </div>
          )}

          {/* Category Filter Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {(
              [
                { key: "all" as const, label: "Todas las categorías", icon: LayoutGrid },
                { key: "miniturismo" as const, label: "Miniturismo", icon: Compass },
                { key: "nacional" as const, label: "Nacional", icon: MapPin },
                { key: "internacional" as const, label: "Internacional", icon: Globe },
              ] as const
            ).map(({ key, label, icon: Icon }) => {
              const active = selectedCategory === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedCategory(key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors border",
                    active
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-card text-foreground/80 border-border/80 hover:border-primary/40"
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              );
            })}
          </div>

          <section className="space-y-10">
            <div className="space-y-4">
              <h2 className="text-xl sm:text-2xl font-headline font-bold flex items-center gap-2.5">
                <Plane className="w-5 h-5 text-primary" />
                Próximos Viajes y Reservas
              </h2>
              {upcomingTrips.length > 0 ? (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {upcomingTrips.map((item) => (
                    <TripCard
                      key={item.reservation.id}
                      reservation={item.reservation}
                      tour={item.tour}
                      boardingPointName={
                        bpMap.get(item.reservation.boardingPointId || "") ||
                        item.tour.departurePoint
                      }
                      isUpcoming={true}
                      onOpenDetail={openDetailModal}
                    />
                  ))}
                </div>
              ) : (
                <div className="text-sm text-muted-foreground p-8 border border-dashed border-border/80 rounded-2xl text-center bg-card/50 space-y-3">
                  <p>
                    No tenés viajes próximos en esta categoría. ¡Explorá nuestro catálogo para tu próxima aventura!
                  </p>
                  <Button asChild size="sm">
                    <Link href="/tours">Explorar viajes disponibles</Link>
                  </Button>
                </div>
              )}
            </div>

            <div className="space-y-4">
              <h2 className="text-xl sm:text-2xl font-headline font-bold flex items-center gap-2.5">
                <History className="w-5 h-5 text-primary" />
                Últimos Viajes Realizados
              </h2>
              {completedTrips.length > 0 ? (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {completedTrips.map((item) => (
                    <TripCard
                      key={item.reservation.id}
                      reservation={item.reservation}
                      tour={item.tour}
                      boardingPointName={
                        bpMap.get(item.reservation.boardingPointId || "") ||
                        item.tour.departurePoint
                      }
                      isUpcoming={false}
                      onOpenDetail={openDetailModal}
                    />
                  ))}
                </div>
              ) : (
                <div className="text-sm text-muted-foreground p-8 border border-dashed border-border/80 rounded-2xl text-center bg-card/50">
                  Aún no registrás viajes completados en esta categoría.
                </div>
              )}
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

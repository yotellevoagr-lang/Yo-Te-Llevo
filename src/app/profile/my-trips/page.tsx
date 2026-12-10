"use client"

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { useAuth } from "@/components/auth/auth-provider";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, ArrowLeft, Plane, History, Package, Compass, MapPin, Globe, LayoutGrid, Users } from "lucide-react";
import { getAllFromCollection_client } from "@/lib/firestore-services";
import type { Tour, TourCategory, Reservation } from "@/lib/types";
import Image from "next/image";
import { getDisplayUrl, cn } from "@/lib/utils";
import Link from "next/link";

const CATEGORY_LABELS: Record<TourCategory, string> = {
    miniturismo: 'Miniturismo',
    nacional: 'Nacional',
    internacional: 'Internacional',
};

const TripHistoryCard = ({ reservation, tour }: { reservation: Reservation, tour: Tour }) => {
    const imageUrl = tour.backgroundImage || "https://placehold.co/400x300.png?text=Viaje";
    const categoryLabel = tour.category ? CATEGORY_LABELS[tour.category] : 'Viaje Grupal';

    return (
        <Card className="overflow-hidden rounded-2xl border-border/80 bg-card shadow-sm hover:shadow-md transition-all group">
            <CardContent className="p-0">
                <div className="relative w-full aspect-[16/10] bg-muted overflow-hidden">
                    <Image
                        src={getDisplayUrl(imageUrl)}
                        alt={tour.destination}
                        fill
                        className="object-cover transition-transform duration-500 group-hover:scale-105"
                        data-ai-hint="travel landscape"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/30" />
                    <div className="absolute top-3 left-3.5 right-3.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-widest text-white/95 drop-shadow">
                        <span>{categoryLabel}</span>
                        <span>{reservation.status}</span>
                    </div>
                </div>
                <div className="p-4 space-y-2">
                    <h3 className="font-headline font-bold text-lg text-foreground leading-snug line-clamp-1">
                        {tour.destination}
                    </h3>
                    <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
                        <span>
                            {new Date(tour.date).toLocaleDateString('es-AR', { year: 'numeric', month: 'short', day: 'numeric' })}
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-foreground/85 tabular-nums">
                            <Users className="w-3.5 h-3.5 text-primary" />
                            {reservation.paxCount} {reservation.paxCount === 1 ? 'pasajero' : 'pasajeros'}
                        </span>
                    </div>
                </div>
            </CardContent>
        </Card>
    )
};

export default function MyTripsPage() {
    const { user, loading: authLoading } = useAuth();
    const router = useRouter();
    const [reservations, setReservations] = useState<Reservation[]>([]);
    const [tours, setTours] = useState<Tour[]>([]);
    const [selectedCategory, setSelectedCategory] = useState<'all' | TourCategory>('all');
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        if (!authLoading) {
            if (!user) {
                router.replace('/login');
                return;
            }
            
            const fetchData = async () => {
                setIsLoading(true);
                const [allReservations, allTours] = await Promise.all([
                    getAllFromCollection_client<Reservation>('reservations'),
                    getAllFromCollection_client<Tour>('tours')
                ]);

                const userReservations = allReservations.filter(r => r.passengerIds.includes(user.id));
                const processedTours = allTours.map(t => ({
                    ...t,
                    date: t.date ? new Date((t.date as any).seconds ? (t.date as any).toDate() : t.date) : new Date()
                }));
                
                setReservations(userReservations);
                setTours(processedTours);
                setIsLoading(false);
            };

            fetchData();
        }
    }, [user, authLoading, router]);

    const { upcomingTrips, completedTrips, totalTripsCount } = useMemo(() => {
        const now = new Date();
        const userTours = reservations.map(res => {
            const tour = tours.find(t => t.id === res.tripId);
            return tour ? { reservation: res, tour } : null;
        }).filter((item): item is { reservation: Reservation; tour: Tour } => Boolean(item));

        const filteredByCat = selectedCategory === 'all'
            ? userTours
            : userTours.filter(item => item.tour.category === selectedCategory);

        const upcoming = filteredByCat
            .filter(item => item.tour.date >= now && item.reservation.status === 'Confirmado')
            .sort((a, b) => a.tour.date.getTime() - b.tour.date.getTime());

        const completed = filteredByCat
            .filter(item => item.tour.date < now)
            .sort((a, b) => b.tour.date.getTime() - a.tour.date.getTime());
            
        return {
            upcomingTrips: upcoming,
            completedTrips: completed.slice(0, 6),
            totalTripsCount: userTours.filter(item => item.tour.date < now).length
        };
    }, [reservations, tours, selectedCategory]);

    if (authLoading || isLoading) {
        return (
            <div className="flex items-center justify-center min-h-screen">
                <Loader2 className="w-10 h-10 animate-spin text-primary"/>
            </div>
        );
    }

    return (
        <div className="flex flex-col min-h-screen bg-background">
            <SiteHeader />
            <main className="flex-1 py-10 md:py-16">
                <div className="container max-w-5xl space-y-8">
                    <Button asChild variant="ghost" size="sm" className="rounded-xl -ml-2 text-muted-foreground hover:text-foreground">
                        <Link href="/profile">
                            <ArrowLeft className="mr-1.5 h-4 w-4" />
                            Volver a Mi Perfil
                        </Link>
                    </Button>

                    {/* Header & Summary Card */}
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 p-6 sm:p-8 rounded-2xl border border-border/80 bg-card shadow-sm">
                        <div className="space-y-1.5">
                            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
                                MIS RESERVAS Y EXPERIENCIAS
                            </p>
                            <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold font-headline">
                                Mi Historial de Viajes
                            </h1>
                            <p className="text-sm text-muted-foreground">
                                Consultá tus próximas salidas confirmadas y tus viajes realizados separados por categoría.
                            </p>
                        </div>

                        <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-primary/10 text-primary shrink-0">
                            <Package className="w-7 h-7"/>
                            <div>
                                <p className="text-xs font-semibold uppercase tracking-wider">Viajes Realizados</p>
                                <p className="text-2xl font-extrabold font-headline tabular-nums leading-none mt-0.5">{totalTripsCount}</p>
                            </div>
                        </div>
                    </div>

                    {/* Category Filter Tabs */}
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                        {([
                            { key: 'all' as const, label: 'Todas las categorías', icon: LayoutGrid },
                            { key: 'miniturismo' as const, label: 'Miniturismo', icon: Compass },
                            { key: 'nacional' as const, label: 'Nacional', icon: MapPin },
                            { key: 'internacional' as const, label: 'Internacional', icon: Globe },
                        ]).map(({ key, label, icon: Icon }) => {
                            const active = selectedCategory === key;
                            return (
                                <button
                                    key={key}
                                    type="button"
                                    onClick={() => setSelectedCategory(key)}
                                    className={cn(
                                        "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all border",
                                        active
                                            ? "bg-primary text-primary-foreground border-primary shadow-sm"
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
                                <Plane className="w-5 h-5 text-primary"/>
                                Próximos Viajes Confirmados
                            </h2>
                            {upcomingTrips.length > 0 ? (
                                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                    {upcomingTrips.map(item => (
                                        <TripHistoryCard key={item.reservation.id} reservation={item.reservation} tour={item.tour} />
                                    ))}
                                </div>
                            ) : (
                                <div className="text-sm text-muted-foreground p-8 border border-dashed border-border/80 rounded-2xl text-center bg-card/50">
                                    No tenés viajes confirmados en esta categoría. ¡Explorá nuestro catálogo para tu próxima aventura!
                                </div>
                            )}
                        </div>

                        <div className="space-y-4">
                            <h2 className="text-xl sm:text-2xl font-headline font-bold flex items-center gap-2.5">
                                <History className="w-5 h-5 text-primary"/>
                                Últimos Viajes Realizados
                            </h2>
                            {completedTrips.length > 0 ? (
                                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                    {completedTrips.map(item => (
                                        <TripHistoryCard key={item.reservation.id} reservation={item.reservation} tour={item.tour} />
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

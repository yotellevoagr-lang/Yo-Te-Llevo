"use client"

import { useMemo, useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header"
import { SiteFooter } from "@/components/site-footer"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ArrowRight, Maximize, Loader2, Image as ImageIcon, Compass, MapPin, Globe, Sparkles, LayoutGrid } from "lucide-react"
import { getAllFromCollection_client, getCachedCollectionSync } from "@/lib/firestore-services";
import { getDisplayUrl, cn } from "@/lib/utils";
import type { Flyer, Tour, TourCategory } from "@/lib/types";

const CATEGORY_LABEL: Record<TourCategory, string> = {
    miniturismo: 'Miniturismo',
    nacional: 'Nacional',
    internacional: 'Internacional',
};

const FlyerCard = ({ flyer, tour, onImageClick, showPromo = false }: { flyer: Flyer, tour?: Tour, onImageClick: (flyer: Flyer) => void, showPromo?: boolean }) => {
    const categoryLabel = tour?.category ? CATEGORY_LABEL[tour.category] : null;
    const formattedDate = tour?.date
        ? new Date((tour.date as any)?.seconds ? (tour.date as any).toDate() : tour.date).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })
        : null;

    return (
        <Card className="w-full overflow-hidden transition-all duration-300 border border-border/80 bg-card rounded-2xl group hover:shadow-xl hover:border-primary/40 hover:-translate-y-1 flex flex-col">
            <CardContent className="p-0 flex flex-col flex-1">
                <div className="relative overflow-hidden aspect-[9/16] cursor-pointer bg-muted/40" onClick={() => onImageClick(flyer)}>
                    {flyer.type === 'video' ? (
                        <video 
                            src={getDisplayUrl(flyer.url)} 
                            autoPlay 
                            muted 
                            loop 
                            playsInline
                            className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105" 
                        />
                    ) : (
                        <Image
                            src={getDisplayUrl(flyer.url)}
                            alt={flyer.name || tour?.destination || 'Flyer'}
                            fill
                            sizes="(max-width: 640px) 100vw, (max-width: 768px) 50vw, (max-width: 1024px) 33vw, 25vw"
                            className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                        />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/30 flex flex-col justify-between p-4">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-widest text-white/95 drop-shadow">
                                {showPromo ? 'Promoción' : categoryLabel || 'Flyer'}
                            </span>
                            <div className="bg-black/35 backdrop-blur-md p-2 rounded-lg text-white opacity-80 group-hover:opacity-100 transition-opacity">
                                <Maximize className="w-4 h-4"/>
                            </div>
                        </div>

                        <div className="space-y-1">
                            {flyer.name && (
                                <p className="text-xs font-medium text-white/80 line-clamp-1">{flyer.name}</p>
                            )}
                            {tour && (
                                <>
                                    <p className="text-white font-headline font-bold text-lg leading-tight drop-shadow-sm">
                                        {tour.destination}
                                    </p>
                                    <p className="text-xs text-white/80 font-medium tabular-nums">
                                        {formattedDate && <span>Salida {formattedDate}</span>}
                                        {formattedDate && tour.price ? <span className="mx-1.5">·</span> : null}
                                        {tour.price ? (
                                            <span>
                                                {tour.currency === 'USD' ? 'USD ' : '$'}
                                                {Number(tour.price).toLocaleString('es-AR')}
                                            </span>
                                        ) : null}
                                    </p>
                                </>
                            )}
                        </div>
                    </div>
                </div>
                {tour && (
                    <div className="p-4 bg-card border-t border-border/60 mt-auto">
                        <Button asChild size="default" className="w-full rounded-xl font-semibold shadow-sm">
                            <Link href={`/booking/${tour.id}`} prefetch={false}>
                                Reservar este viaje
                                <ArrowRight className="w-4 h-4 ml-1.5" />
                            </Link>
                        </Button>
                    </div>
                )}
            </CardContent>
        </Card>
    )
}

export default function FlyersPage() {
    const [flyers, setFlyers] = useState<Flyer[]>([]);
    const [tours, setTours] = useState<Tour[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [selectedFilter, setSelectedFilter] = useState<'all' | 'promo' | TourCategory>('all');
    const [isViewerOpen, setIsViewerOpen] = useState(false);
    const [viewingMedia, setViewingMedia] = useState<{ url: string; type: 'image' | 'video' } | null>(null);

    const fetchData = async () => {
        const cachedFlyers = getCachedCollectionSync<Flyer>('flyers');
        const cachedTours = getCachedCollectionSync<Tour>('tours');
        if (cachedFlyers && cachedFlyers.length > 0) {
            setFlyers(cachedFlyers);
            if (cachedTours) setTours(cachedTours);
            setIsLoading(false);
        } else {
            setIsLoading(true);
        }
        try {
            const [flyersData, toursData] = await Promise.all([
                getAllFromCollection_client<Flyer>('flyers'),
                getAllFromCollection_client<Tour>('tours'),
            ]);
            setFlyers(flyersData);
            setTours(toursData);
        } catch (error) {
            console.error('Error al cargar flyers:', error);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    const handleImageClick = (flyer: Flyer) => {
        setViewingMedia({ url: flyer.url, type: flyer.type });
        setIsViewerOpen(true);
    };

    const promotionalFlyers = useMemo(() => flyers.filter(f => f.isGeneralPromotion && !f.tourId), [flyers]);
    
    const flyersByTrip = useMemo(() => {
        const tripFlyers = flyers.filter(f => f.tourId);
        return tripFlyers.reduce((acc, flyer) => {
            if (flyer.tourId) {
                if (!acc[flyer.tourId]) {
                    const tour = tours.find(t => t.id === flyer.tourId);
                    if (tour) {
                        acc[flyer.tourId] = { tour, flyers: [] };
                    }
                }
                 if (acc[flyer.tourId]) {
                    acc[flyer.tourId].flyers.push(flyer);
                }
            }
            return acc;
        }, {} as Record<string, { tour: Tour; flyers: Flyer[] }>);
    }, [flyers, tours]);
    
    const unassignedFlyers = useMemo(() => {
        return flyers.filter(f => !f.isGeneralPromotion && !f.tourId);
    }, [flyers]);

    const filteredTripGroups = useMemo(() => {
        const groups = Object.values(flyersByTrip);
        if (selectedFilter === 'all') return groups;
        if (selectedFilter === 'promo') return [];
        return groups.filter(g => g.tour.category === selectedFilter);
    }, [flyersByTrip, selectedFilter]);
    
    const sortFlyersByPromo = (flyersList: Flyer[]) => {
        return [...flyersList].sort((a, b) => {
            if (a.isGeneralPromotion && !b.isGeneralPromotion) return -1;
            if (!a.isGeneralPromotion && b.isGeneralPromotion) return 1;
            return 0;
        });
    };

    const showPromoSection = (selectedFilter === 'all' || selectedFilter === 'promo') && promotionalFlyers.length > 0;
    const showUnassignedSection = selectedFilter === 'all' && unassignedFlyers.length > 0;
    const isEmpty = !showPromoSection && filteredTripGroups.length === 0 && !showUnassignedSection;

    return (
        <div className="flex flex-col min-h-screen bg-background">
        <SiteHeader />
        <main className="flex-1">
            <Dialog open={isViewerOpen} onOpenChange={setIsViewerOpen}>
                <DialogContent className="max-w-4xl max-h-[90vh] bg-transparent border-none shadow-none p-2">
                    <DialogHeader>
                        <DialogTitle className="sr-only">Vista Previa del Flyer</DialogTitle>
                    </DialogHeader>
                    <div className="flex justify-center items-center h-full">
                        {viewingMedia?.type === 'video' ? (
                            <video src={getDisplayUrl(viewingMedia.url)} controls autoPlay className="max-w-full max-h-[85vh] rounded-xl" />
                        ) : (
                            <Image src={getDisplayUrl(viewingMedia?.url)} alt="Vista previa del flyer" width={1000} height={1000} className="max-w-full max-h-[85vh] object-contain rounded-xl"/>
                        )}
                    </div>
                </DialogContent>
            </Dialog>

            <div className="container py-10 md:py-16">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
                    <div className="space-y-2 max-w-2xl">
                        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
                            GALERÍA VISUAL Y OFERTAS
                        </p>
                        <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight font-headline text-foreground">
                            Flyers y Promociones
                        </h1>
                        <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                            Explorá las placas informativas de cada salida, conocé los detalles de un vistazo y reservá tu lugar directamente.
                        </p>
                    </div>

                    {/* Category Filter Bar */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar p-1.5 rounded-2xl bg-muted/60 border border-border/60 shrink-0">
                        {([
                            { key: 'all' as const, label: 'Todos', icon: LayoutGrid },
                            { key: 'promo' as const, label: 'Promociones', icon: Sparkles },
                            { key: 'miniturismo' as const, label: 'Miniturismo', icon: Compass },
                            { key: 'nacional' as const, label: 'Nacional', icon: MapPin },
                            { key: 'internacional' as const, label: 'Internacional', icon: Globe },
                        ]).map(({ key, label, icon: Icon }) => {
                            const active = selectedFilter === key;
                            return (
                                <button
                                    key={key}
                                    type="button"
                                    onClick={() => setSelectedFilter(key)}
                                    className={cn(
                                        "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all",
                                        active
                                            ? "bg-primary text-primary-foreground shadow-sm"
                                            : "text-foreground/75 hover:text-foreground hover:bg-background/60"
                                    )}
                                >
                                    <Icon className="w-3.5 h-3.5" />
                                    {label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {isLoading ? (
                    <div className="flex justify-center items-center h-64">
                        <Loader2 className="w-10 h-10 animate-spin text-primary" />
                    </div>
                ) : (
                    <div className="space-y-14">
                        {showPromoSection && (
                            <section className="space-y-5">
                                <div className="flex items-baseline justify-between border-b border-border/60 pb-3">
                                    <div>
                                        <p className="text-xs font-semibold uppercase tracking-widest text-primary">Destacados</p>
                                        <h2 className="text-2xl sm:text-3xl font-bold font-headline">Promociones Especiales</h2>
                                    </div>
                                    <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                                        {promotionalFlyers.length} {promotionalFlyers.length === 1 ? 'flyer' : 'flyers'}
                                    </span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                                    {promotionalFlyers.map(flyer => (
                                        <FlyerCard key={flyer.id} flyer={flyer} onImageClick={handleImageClick} showPromo />
                                    ))}
                                </div>
                            </section>
                        )}
                        
                        {filteredTripGroups.map(({ tour, flyers: tripFlyers }) => (
                            <section key={tour.id} className="space-y-5">
                                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border/60 pb-3">
                                    <div className="flex items-baseline gap-3">
                                        <h2 className="text-2xl sm:text-3xl font-bold font-headline">{tour.destination}</h2>
                                        {tour.category && (
                                            <span className="text-xs font-semibold uppercase tracking-widest text-primary">
                                                · {CATEGORY_LABEL[tour.category]}
                                            </span>
                                        )}
                                    </div>
                                    <Link
                                        href={`/booking/${tour.id}`}
                                        prefetch={false}
                                        className="text-xs sm:text-sm font-semibold text-primary hover:underline inline-flex items-center gap-1"
                                    >
                                        Ver viaje y reservar
                                        <ArrowRight className="w-3.5 h-3.5" />
                                    </Link>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                                    {sortFlyersByPromo(tripFlyers).map(flyer => (
                                        <FlyerCard key={flyer.id} flyer={flyer} tour={tour} onImageClick={handleImageClick} showPromo={flyer.isGeneralPromotion}/>
                                    ))}
                                </div>
                            </section>
                        ))}
                        
                        {showUnassignedSection && (
                            <section className="space-y-5">
                                <div className="flex items-baseline justify-between border-b border-border/60 pb-3">
                                    <h2 className="text-2xl sm:text-3xl font-bold font-headline">Más Novedades</h2>
                                    <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                                        {unassignedFlyers.length} {unassignedFlyers.length === 1 ? 'flyer' : 'flyers'}
                                    </span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                                    {unassignedFlyers.map(flyer => (
                                        <FlyerCard key={flyer.id} flyer={flyer} onImageClick={handleImageClick}/>
                                    ))}
                                </div>
                            </section>
                        )}

                        {isEmpty && (
                            <Card className="rounded-2xl border-dashed border-border/80 bg-card/50">
                                <CardContent className="p-14 text-center flex flex-col items-center gap-3">
                                    <ImageIcon className="w-12 h-12 text-muted-foreground/50"/>
                                    <p className="text-lg font-headline font-bold">No hay flyers en esta categoría</p>
                                    <p className="text-sm text-muted-foreground max-w-md">
                                        {selectedFilter !== 'all'
                                            ? 'Probá seleccionando otra categoría o explorá todos los flyers disponibles.'
                                            : 'No hay flyers o promociones cargados en este momento. ¡Volvé pronto!'}
                                    </p>
                                    {selectedFilter !== 'all' && (
                                        <Button variant="outline" size="sm" onClick={() => setSelectedFilter('all')} className="mt-2 rounded-xl">
                                            Ver todos los flyers
                                        </Button>
                                    )}
                                </CardContent>
                            </Card>
                        )}
                    </div>
                )}
            </div>
        </main>
        <SiteFooter />
        </div>
    )
}

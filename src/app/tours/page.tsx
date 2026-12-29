"use client"
import { useMemo, useState, useEffect } from 'react';
import Image from 'next/image';
import { SiteHeader } from "@/components/site-header"
import { SiteFooter } from "@/components/site-footer"
import { TourCard, TourCardSkeleton } from "@/components/tour-card"
import type { Tour, TourCategory, Reservation, CustomLayoutConfig, LayoutCategory } from '@/lib/types';
import { Card } from '@/components/ui/card';
import Link from 'next/link';
import { Filter, X, Search, Calendar, Compass, Sparkles, MapPin, Globe, LayoutGrid, SlidersHorizontal, Luggage, ArrowRight } from 'lucide-react';
import { getAllFromCollection_client, getCachedCollectionSync, getDocumentById } from '@/lib/firestore-services';
import {
  getCachedPublicCatalogSync,
  getPublicCatalog,
  hydrateCatalogTours,
  isPublicCatalogConfigured,
} from '@/lib/public-catalog-client';
import { useDevFeatureFlags } from '@/lib/dev-feature-flags';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { RevealOnScroll } from '@/components/client/reveal-on-scroll';
import { ValiMascotSvg } from '@/components/client/vali-mascot-svg';

const CATEGORY_HORIZON_META: Record<
  'all' | TourCategory,
  { image: string; eyebrow: string; title: string; subtitle: string }
> = {
  all: {
    image: '/api/assets/travel/hero-horizon.jpg',
    eyebrow: 'CATÁLOGO DE SALIDAS GRUPALES',
    title: 'Todos Nuestros Viajes',
    subtitle: 'Explorá el catálogo completo o elegí entre Miniturismo, Nacional e Internacional para encontrar tu próxima experiencia.',
  },
  miniturismo: {
    image: '/api/assets/travel/cat-miniturismo.jpg',
    eyebrow: 'ESCAPADAS CORTAS Y TRASLADOS',
    title: 'Miniturismo',
    subtitle: 'Termas, recitales y salidas de fin de semana para desconectar cerca sin complicaciones.',
  },
  nacional: {
    image: '/api/assets/travel/cat-nacional.jpg',
    eyebrow: 'POR TODA ARGENTINA',
    title: 'Viajes Nacionales',
    subtitle: 'Patagonia, Cataratas, Norte y Sierras con bus confortable, alojamiento y coordinación permanente.',
  },
  internacional: {
    image: '/api/assets/travel/cat-internacional.jpg',
    eyebrow: 'DESTINOS DEL MUNDO',
    title: 'Viajes Internacionales',
    subtitle: 'Playas paradisíacas, Brasil y circuitos internacionales organizados de principio a fin.',
  },
};

export default function ToursPage() {
  const [tours, setTours] = useState<Tour[]>([]);
  const [r2Availability, setR2Availability] = useState<Record<string, { occupiedCount: number; capacity: number; available: number }>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<'all' | TourCategory>('all');
  const [selectedTab, setSelectedTab] = useState<string>("all");
  const [sortOrder, setSortOrder] = useState<"default" | "price-asc" | "price-desc">("default");
  const [exchangeRate, setExchangeRate] = useState<number | null>(null);
  const { flags: devFlags } = useDevFeatureFlags();
  const [reservationsForAvailability, setReservationsForAvailability] = useState<Reservation[]>([]);
  const [layoutConfig, setLayoutConfig] = useState<Record<LayoutCategory, Record<string, CustomLayoutConfig>> | null>(null);

  useEffect(() => {
    if (!devFlags.realtimeSeatSelection) return;
    let mounted = true;
    if (isPublicCatalogConfigured()) {
      getPublicCatalog().then((catalog) => {
        if (!mounted) return;
        if (catalog?.settings?.layouts) setLayoutConfig(catalog.settings.layouts);
      });
      return () => {
        mounted = false;
      };
    }
    getDocumentById<Record<LayoutCategory, Record<string, CustomLayoutConfig>>>('settings', 'layouts')
      .catch(() => null)
      .then((layoutsData) => {
        if (!mounted) return;
        if (layoutsData) setLayoutConfig(layoutsData);
      });
    return () => {
      mounted = false;
    };
  }, [devFlags.realtimeSeatSelection]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const categoryParam = params.get('category');
      const monthParam = params.get('month');
      const filterParam = params.get('filter');
      const qParam = params.get('q');
      const tagParam = params.get('tag');
      if (categoryParam === 'miniturismo' || categoryParam === 'nacional' || categoryParam === 'internacional') {
        setSelectedCategory(categoryParam);
      }
      if (monthParam) setSelectedTab(monthParam);
      else if (filterParam === 'escapadas') setSelectedCategory('miniturismo');
      if (qParam) setSearchQuery(qParam);
      if (tagParam) setSelectedTags([tagParam]);
    }
  }, []);
  
  useEffect(() => {
    const processTours = (list: Tour[]) =>
      list.map(t => ({
        ...t,
        date: t.date ? new Date((t.date as any).seconds ? (t.date as any).toDate() : t.date) : new Date()
      }));

    const fetchData = async () => {
        if (isPublicCatalogConfigured()) {
            const cachedCatalog = getCachedPublicCatalogSync();
            if (cachedCatalog && cachedCatalog.tours.length > 0) {
                setTours(hydrateCatalogTours(cachedCatalog.tours));
                if (cachedCatalog.tripAvailability) {
                    setR2Availability(cachedCatalog.tripAvailability);
                }
                setIsLoading(false);
            } else {
                setIsLoading(true);
            }
            const catalog = await getPublicCatalog();
            if (catalog) {
                setTours(hydrateCatalogTours(catalog.tours));
                if (catalog.tripAvailability) {
                    setR2Availability(catalog.tripAvailability);
                }
                setIsLoading(false);
                return;
            }
        }

        const cached = getCachedCollectionSync<Tour>('tours');
        if (cached && cached.length > 0) {
            setTours(processTours(cached));
            setIsLoading(false);
        } else {
            setIsLoading(true);
        }

        const toursData = await getAllFromCollection_client<Tour>('tours');
        setTours(processTours(toursData));
        setIsLoading(false);
    };

    const fetchExchangeRate = async () => {
        try {
            const cachedRate = localStorage.getItem('ytl_exchange_rate');
            const cachedTs = Number(localStorage.getItem('ytl_exchange_rate_ts') || '0');
            const isFresh = Boolean(cachedRate) && Date.now() - cachedTs < 15 * 60 * 1000;
            if (cachedRate) {
                setExchangeRate(Number(cachedRate) || 1000);
            }
            if (isFresh || (typeof navigator !== 'undefined' && !navigator.onLine)) {
                if (!cachedRate) setExchangeRate(1000);
                return;
            }
            const response = await fetch('https://dolarapi.com/v1/dolares/blue');
            const data = await response.json();
            if (data && data.venta) {
                setExchangeRate(data.venta);
                localStorage.setItem('ytl_exchange_rate', String(data.venta));
                localStorage.setItem('ytl_exchange_rate_ts', String(Date.now()));
            }
        } catch {
            setExchangeRate(prev => prev || 1000);
        }
    };
    
    fetchData();
    fetchExchangeRate();
  }, []);

  const activeTours = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    return tours.filter(tour => {
      if (!tour.isPublic || !tour.date) return false;
      const tourDate = (tour.date as any)?.toDate ? (tour.date as any).toDate() : new Date(tour.date);
      return tourDate >= startOfToday;
    });
  }, [tours]);

  const categoryCounts = useMemo(() => {
    let miniturismo = 0;
    let nacional = 0;
    let internacional = 0;
    activeTours.forEach(t => {
      if (t.category === 'miniturismo') miniturismo++;
      else if (t.category === 'nacional') nacional++;
      else if (t.category === 'internacional') internacional++;
    });
    return {
      all: activeTours.length,
      miniturismo,
      nacional,
      internacional,
    };
  }, [activeTours]);

  useEffect(() => {
    const usedTags = new Set(activeTours.flatMap(tour => tour.tags || []));
    setAvailableTags(Array.from(usedTags));
  }, [activeTours]);

  const monthTabs = useMemo(() => {
    const monthsMap = new Map<string, string>();
    const sorted = [...activeTours].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    sorted.forEach(tour => {
      const d = new Date(tour.date);
      if (isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!monthsMap.has(key)) {
        const monthName = d.toLocaleDateString('es-AR', { month: 'long' });
        const capitalized = monthName.charAt(0).toUpperCase() + monthName.slice(1);
        monthsMap.set(key, capitalized);
      }
    });
    return Array.from(monthsMap.entries()).map(([key, label]) => ({ key, label }));
  }, [activeTours]);

  const filteredAndSortedTours = useMemo(() => {
    let filtered = activeTours;

    if (selectedCategory !== 'all') {
      filtered = filtered.filter(tour => tour.category === selectedCategory);
    }

    if (searchQuery.trim() !== "") {
      const q = searchQuery.trim().toLowerCase();
      filtered = filtered.filter(tour =>
        tour.destination.toLowerCase().includes(q) ||
        (tour.origin && tour.origin.toLowerCase().includes(q)) ||
        (tour.departurePoint && tour.departurePoint.toLowerCase().includes(q)) ||
        (tour.description && tour.description.toLowerCase().includes(q)) ||
        (tour.tags && tour.tags.some(tag => tag.toLowerCase().includes(q)))
      );
    }

    if (selectedTab !== "all") {
      if (selectedTab === "featured") {
        filtered = filtered.filter(t => t.isFeatured);
      } else {
        filtered = filtered.filter(tour => {
          const d = new Date(tour.date);
          if (isNaN(d.getTime())) return false;
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          return key === selectedTab;
        });
      }
    }

    if (selectedTags.length > 0) {
      filtered = filtered.filter(tour => 
        selectedTags.some(tag => tour.tags?.includes(tag))
      );
    }
    
    const getNormalizedPrice = (tour: Tour): number => {
        if (tour.currency === 'USD' && exchangeRate) {
            return tour.price * exchangeRate;
        }
        return tour.price;
    }

    switch (sortOrder) {
      case 'price-asc':
        return [...filtered].sort((a, b) => getNormalizedPrice(a) - getNormalizedPrice(b));
      case 'price-desc':
        return [...filtered].sort((a, b) => getNormalizedPrice(b) - getNormalizedPrice(a));
      case 'default':
      default:
        return [...filtered].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    }
  }, [activeTours, selectedCategory, searchQuery, selectedTab, selectedTags, sortOrder, exchangeRate]);

  const handleTagToggle = (tag: string) => {
    setSelectedTags(prev => 
      prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]
    );
  };

  const hasActiveFilters = selectedCategory !== "all" || searchQuery.trim() !== "" || selectedTab !== "all" || selectedTags.length > 0;

  const clearAllFilters = () => {
    setSelectedCategory("all");
    setSearchQuery("");
    setSelectedTab("all");
    setSelectedTags([]);
  };

  const renderContent = () => {
    if (isLoading) {
      return Array.from({ length: 4 }).map((_, index) => (
        <TourCardSkeleton key={`skeleton-${index}`} />
      ));
    }
    
    if (filteredAndSortedTours.length === 0) {
      return (
         <div className="col-span-full flex flex-col items-center justify-center py-16 px-4 text-center border border-dashed border-border/80 rounded-2xl bg-card/70">
          <div className="mb-3">
            <ValiMascotSvg size={64} mood="curious" />
          </div>
          <p className="text-lg font-headline font-bold">Todavía no encontramos viajes en esta sección</p>
          <p className="text-sm text-muted-foreground mt-1.5 max-w-md leading-relaxed">
            {selectedCategory !== 'all'
              ? 'Vali sigue buscando fechas para esta categoría. Mientras tanto podés explorar el catálogo completo en "Todos los viajes".'
              : 'Probá buscando otro destino o limpiá los filtros seleccionados para ver todas las salidas disponibles.'}
          </p>
          {hasActiveFilters && (
            <Button variant="outline" size="sm" onClick={clearAllFilters} className="mt-5 rounded-xl font-semibold">
              Ver todos los viajes
            </Button>
          )}
        </div>
      );
    }

    const getAvailabilityForTour = (tour: Tour) => {
      if (devFlags.realtimeSeatSelection && layoutConfig && tour.transportUnits?.length) {
        const capacity = tour.transportUnits.reduce((acc, unit) => {
          const cfg = layoutConfig[unit.category]?.[unit.type];
          return acc + (cfg?.capacity || 0);
        }, 0);
        if (capacity > 0 && reservationsForAvailability.length > 0) {
          const occupied = reservationsForAvailability
            .filter((r) => r.tripId === tour.id)
            .reduce((sum, r) => sum + (r.paxCount || 0), 0);
          return {
            available: Math.max(0, capacity - occupied),
            capacity,
            allowSeatSelection: Boolean(tour.allowClientSeatSelection),
          };
        }
      }
      const r2 = r2Availability[tour.id];
      if (r2 && r2.capacity > 0) {
        return {
          available: r2.available,
          capacity: r2.capacity,
          allowSeatSelection: Boolean(tour.allowClientSeatSelection),
        };
      }
      return undefined;
    };

    return filteredAndSortedTours.map((tour, idx) => (
      <RevealOnScroll key={tour.id} delayMs={Math.min((idx % 4) * 70, 210)}>
        <div data-vali-hide-target="true">
          <TourCard tour={tour} availability={getAvailabilityForTour(tour)} />
        </div>
      </RevealOnScroll>
    ));
  }

  const activeHorizon = CATEGORY_HORIZON_META[selectedCategory];

  return (
    <div className="flex flex-col min-h-screen bg-background">
      <SiteHeader />
      <main className="flex-1">
        {/* Category-Reactive Photographic Horizon Banner */}
        <section
          data-header-surface="dark"
          data-vali-section="tours-banner"
          className="relative w-full overflow-hidden border-b border-border/60 bg-slate-950"
        >
          {(['all', 'miniturismo', 'nacional', 'internacional'] as const).map((catKey) => (
            <Image
              key={catKey}
              src={CATEGORY_HORIZON_META[catKey].image}
              alt={CATEGORY_HORIZON_META[catKey].title}
              fill
              unoptimized
              sizes="100vw"
              priority={catKey === 'all'}
              className={cn(
                "object-cover transition-all duration-700 ease-out brightness-[0.52]",
                selectedCategory === catKey ? "opacity-100 scale-100" : "opacity-0 scale-105"
              )}
            />
          ))}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/35" />

          <div className="relative z-10 container py-12 md:py-16">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div key={selectedCategory} className="space-y-2.5 max-w-2xl text-white ytl-pop-in">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-primary-foreground/90">
                  {activeHorizon.eyebrow}
                </p>
                <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold font-headline tracking-tight drop-shadow-md">
                  {activeHorizon.title}
                </h1>
                <p className="text-sm sm:text-base text-white/90 leading-relaxed">
                  {activeHorizon.subtitle}
                </p>
              </div>
              {!isLoading && (
                <div className="text-xs sm:text-sm font-medium text-white/90 tabular-nums shrink-0 bg-black/45 backdrop-blur-md border border-white/15 px-3.5 py-2 rounded-xl self-start md:self-auto">
                  Mostrando <span className="font-bold text-white">{filteredAndSortedTours.length}</span> de <span className="font-bold text-white">{activeTours.length}</span> salidas disponibles
                </div>
              )}
            </div>
          </div>
        </section>

        <div className="container py-8 md:py-12">

          {/* Primary Category Selector Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
            {([
              { key: 'all' as const, label: 'Todos los viajes', sub: 'Catálogo completo', count: categoryCounts.all, icon: LayoutGrid },
              { key: 'miniturismo' as const, label: 'Miniturismo', sub: 'Escapadas y traslados', count: categoryCounts.miniturismo, icon: Compass },
              { key: 'nacional' as const, label: 'Nacional', sub: 'Por toda Argentina', count: categoryCounts.nacional, icon: MapPin },
              { key: 'internacional' as const, label: 'Internacional', sub: 'Destinos del mundo', count: categoryCounts.internacional, icon: Globe },
            ]).map(({ key, label, sub, count, icon: Icon }) => {
              const isSelected = selectedCategory === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedCategory(key)}
                  className={cn(
                    "flex items-center gap-3.5 p-4 rounded-2xl border text-left transition-all duration-200",
                    isSelected
                      ? "bg-primary text-primary-foreground border-primary shadow-md"
                      : "bg-card text-foreground border-border/80 hover:border-primary/40 hover:bg-muted/40"
                  )}
                >
                  <div className={cn(
                    "h-10 w-10 rounded-xl flex items-center justify-center shrink-0 transition-colors",
                    isSelected ? "bg-white/20 text-white" : "bg-primary/10 text-primary"
                  )}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="font-headline font-bold text-sm sm:text-base truncate">{label}</p>
                      <span className={cn(
                        "text-xs font-bold tabular-nums shrink-0",
                        isSelected ? "text-white/90" : "text-muted-foreground"
                      )}>
                        {count}
                      </span>
                    </div>
                    <p className={cn(
                      "text-xs truncate mt-0.5",
                      isSelected ? "text-primary-foreground/80" : "text-muted-foreground"
                    )}>
                      {sub}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
          
          {/* Filter Console */}
          <Card data-vali-hide-target="true" className="mb-8 p-4 sm:p-5 rounded-2xl border-border/80 bg-card/90 shadow-sm space-y-4">
            {/* Row 1: Search bar + Sort selector */}
            <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por destino, punto de salida o palabra clave..."
                  className="pl-10 pr-9 h-11 rounded-xl bg-background border-border/80"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <SlidersHorizontal className="w-4 h-4 text-muted-foreground hidden sm:block" />
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap">Ordenar:</span>
                <Select value={sortOrder} onValueChange={(val) => setSortOrder(val as any)}>
                  <SelectTrigger className="w-full sm:w-[190px] h-11 rounded-xl bg-background border-border/80 font-medium">
                    <SelectValue placeholder="Ordenar" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">Próximas salidas</SelectItem>
                    <SelectItem value="price-asc">Menor precio</SelectItem>
                    <SelectItem value="price-desc">Mayor precio</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Row 2: Horizontal tabs by Month & Tags */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar pt-3 border-t border-border/60">
              <button
                type="button"
                onClick={() => setSelectedTab("all")}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all shrink-0",
                  selectedTab === "all"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "bg-muted/60 text-foreground/75 hover:bg-muted hover:text-foreground"
                )}
              >
                Todos los meses
              </button>

              {monthTabs.map(month => (
                <button
                  key={month.key}
                  type="button"
                  onClick={() => setSelectedTab(month.key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all shrink-0",
                    selectedTab === month.key
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-muted/60 text-foreground/75 hover:bg-muted hover:text-foreground"
                  )}
                >
                  <Calendar className="w-3.5 h-3.5" />
                  {month.label}
                </button>
              ))}

              {activeTours.some(t => t.isFeatured) && (
                <button
                  type="button"
                  onClick={() => setSelectedTab("featured")}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all shrink-0",
                    selectedTab === "featured"
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-muted/60 text-foreground/75 hover:bg-muted hover:text-foreground"
                  )}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Destacados
                </button>
              )}

              {availableTags.map(tag => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleTagToggle(tag)}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all shrink-0 border",
                    selectedTags.includes(tag)
                      ? "bg-primary/15 text-primary border-primary/40"
                      : "bg-background text-muted-foreground border-border/80 hover:border-primary/30 hover:text-foreground"
                  )}
                >
                  #{tag}
                  {selectedTags.includes(tag) && <X className="w-3 h-3 ml-0.5" />}
                </button>
              ))}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground whitespace-nowrap ml-auto shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  Limpiar filtros
                </button>
              )}
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {renderContent()}
          </div>

          <div className="mt-12 rounded-2xl border border-primary/20 bg-primary/5 p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                <Luggage className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-headline font-bold text-foreground">
                  ¿Ya elegiste tu próximo viaje?
                </h2>
                <p className="text-sm text-muted-foreground">
                  Armá tu checklist interactiva según el clima y revisá qué documentación llevar en el micro.
                </p>
              </div>
            </div>
            <Button asChild variant="outline" className="rounded-xl shrink-0 gap-2 border-primary/30 hover:bg-primary hover:text-primary-foreground">
              <Link href="/prepare-trip">
                Prepará tu Viaje
                <ArrowRight className="w-4 h-4" />
              </Link>
            </Button>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}

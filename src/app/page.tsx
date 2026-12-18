"use client"
import { useMemo, useState, useEffect, useRef } from "react"
import Link from "next/link"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { SiteHeader } from "@/components/site-header"
import { SiteFooter } from "@/components/site-footer"
import { Button } from "@/components/ui/button"
import { TourCard } from "@/components/tour-card"
import {
  MapPinIcon,
  ArrowRight,
  PlaneIcon,
  SparklesIcon,
  Calendar,
  Users,
  ShieldCheck,
  CreditCard,
  Compass,
  Globe,
  Bus,
  HeartHandshake,
} from "lucide-react"
import type { Tour, TourCategory, GeneralSettings, AboutUsBlock } from "@/lib/types"
import { SearchableSelect } from "@/components/searchable-select"
import { cn, getDisplayUrl } from "@/lib/utils"
import { useTranslation } from "react-i18next"
import { getAllFromCollection_client, getDocumentById, getCachedCollectionSync, getCachedDocSync } from "@/lib/firestore-services"
import { FeaturedTripPopup } from "@/components/featured-trip-popup"
import { resolveHeroCarouselSlides, type HeroCarouselSlide } from "@/lib/carousel-utils"

const Slideshow = ({ items }: { items: HeroCarouselSlide[] }) => {
    const [currentIndex, setCurrentIndex] = useState(0);
    const timeoutRef = useRef<NodeJS.Timeout | null>(null);

    const resetTimeout = () => {
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
        }
    };

    useEffect(() => {
        resetTimeout();
        if (items.length > 1) {
            timeoutRef.current = setTimeout(
                () => setCurrentIndex((prevIndex) => (prevIndex === items.length - 1 ? 0 : prevIndex + 1)),
                5500
            );
        }
        return () => {
            resetTimeout();
        };
    }, [currentIndex, items.length]);

    if (items.length === 0) {
      return (
        <div className="absolute inset-0 z-0 bg-gradient-to-br from-slate-900 via-slate-800 to-primary/70" />
      );
    }

    const safeIndex = currentIndex >= items.length ? 0 : currentIndex;
    const currentItem = items[safeIndex];

    return (
        <>
            <div className="absolute inset-0 z-0 overflow-hidden bg-slate-950">
                {items.map((item, index) => {
                    const imageUrl = getDisplayUrl(item.image);
                    if (!imageUrl) return null;
                    return (
                        <Image
                            key={item.id}
                            src={imageUrl}
                            alt={item.title}
                            fill
                            sizes="100vw"
                            loading="eager"
                            fetchPriority={index === 0 ? "high" : "auto"}
                            className={cn(
                                "brightness-[0.58] transition-all duration-1000 ease-out object-cover",
                                index === safeIndex ? "opacity-100 scale-100" : "opacity-0 scale-105"
                            )}
                        />
                    );
                })}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/45" />
            </div>

            {currentItem && (
                <div className="absolute bottom-5 sm:bottom-7 inset-x-0 z-20 pointer-events-none">
                    <div className="container px-4 md:px-6 flex flex-col sm:flex-row items-center justify-between gap-3">
                        {currentItem.href ? (
                            <Link
                                href={currentItem.href}
                                prefetch={false}
                                className="pointer-events-auto inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-black/60 hover:bg-black/80 backdrop-blur-md border border-white/15 text-white text-xs sm:text-sm font-medium transition-all shadow-lg group"
                            >
                                <MapPinIcon className="w-4 h-4 text-primary shrink-0" />
                                <span className="truncate max-w-[220px] sm:max-w-[340px]">{currentItem.title}</span>
                                <span className="text-primary-foreground/90 font-semibold inline-flex items-center gap-1 ml-1 group-hover:translate-x-0.5 transition-transform">
                                    · {currentItem.ctaLabel || 'Ver salida'}
                                    <ArrowRight className="w-3.5 h-3.5" />
                                </span>
                            </Link>
                        ) : (
                            <div className="pointer-events-auto inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-black/55 backdrop-blur-md border border-white/15 text-white text-xs sm:text-sm font-medium shadow-lg">
                                <MapPinIcon className="w-4 h-4 text-primary shrink-0" />
                                <span className="truncate max-w-[220px] sm:max-w-[340px]">{currentItem.title}</span>
                                {currentItem.subtitle && (
                                    <span className="text-white/75 truncate max-w-[220px] hidden sm:inline">
                                        · {currentItem.subtitle}
                                    </span>
                                )}
                            </div>
                        )}

                        {items.length > 1 && (
                            <div className="pointer-events-auto flex items-center gap-2 bg-black/50 backdrop-blur-md px-3 py-1.5 rounded-xl border border-white/15">
                                {items.map((item, idx) => (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => setCurrentIndex(idx)}
                                        aria-label={`Ver ${item.title}`}
                                        className={cn(
                                            "h-2 rounded-full transition-all duration-300",
                                            idx === safeIndex ? "w-6 bg-primary" : "w-2 bg-white/50 hover:bg-white/85"
                                        )}
                                    />
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </>
    );
};


export default function Home() {
  const [tours, setTours] = useState<Tour[]>([])
  const [generalSettings, setGeneralSettings] = useState<GeneralSettings | null>(null);
  const [featuredCategoryFilter, setFeaturedCategoryFilter] = useState<'all' | TourCategory>('all');
  const router = useRouter()
  const { t } = useTranslation();

  const processTourDates = (list: Tour[]) =>
    list.map(t => {
      const date = (t.date as any)?.toDate ? (t.date as any).toDate() : new Date(t.date);
      return { ...t, date };
    });

  const loadData = async () => {
    const cachedTours = getCachedCollectionSync<Tour>('tours');
    if (cachedTours && cachedTours.length > 0) {
      setTours(processTourDates(cachedTours));
    }
    const cachedSettings = getCachedDocSync<GeneralSettings>('settings', 'general');
    if (cachedSettings) {
      setGeneralSettings(cachedSettings);
    }

    const [toursData, settingsData] = await Promise.all([
      getAllFromCollection_client<Tour>('tours'),
      getDocumentById<GeneralSettings>('settings', 'general'),
    ]);

    setTours(processTourDates(toursData));
    setGeneralSettings(settingsData);
  };

  useEffect(() => {
    loadData();
    window.addEventListener('storage', loadData);
    return () => {
      window.removeEventListener('storage', loadData);
    };
  }, [])

  const activeTours = useMemo(() => {
    if (!tours.length) return [];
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
  
  const featuredTours = useMemo(() => {
    const explicitFeatured = activeTours.filter(tour => tour.isFeatured);
    return explicitFeatured.length > 0 ? explicitFeatured : activeTours.slice(0, 6);
  }, [activeTours]);

  const filteredFeaturedTours = useMemo(() => {
    if (featuredCategoryFilter === 'all') return featuredTours;
    return featuredTours.filter(tour => tour.category === featuredCategoryFilter);
  }, [featuredTours, featuredCategoryFilter]);

  const popupTours = useMemo(() => {
    return activeTours.filter(tour => tour.isFeatured && tour.showAsPopup);
  }, [activeTours]);
  
  const destinationOptions = useMemo(() => {
    return activeTours.map(tour => ({
      value: tour.id,
      label: tour.destination,
      price: tour.price,
      currency: tour.currency
    }));
  }, [activeTours]);
  
  const handleDestinationSelect = (tourId: string) => {
    if (tourId && destinationOptions.some(opt => opt.value === tourId)) {
      router.push(`/booking/${tourId}`)
    }
  }

  const carouselItems = useMemo(() => {
    return resolveHeroCarouselSlides(activeTours, generalSettings?.fallbackCarouselImages);
  }, [activeTours, generalSettings?.fallbackCarouselImages]);

  const quickMonthLinks = useMemo(() => {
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
    return Array.from(monthsMap.entries()).slice(0, 2).map(([key, label]) => ({ key, label }));
  }, [activeTours]);

  return (
    <div className="flex flex-col min-h-screen">
      <SiteHeader />
      <FeaturedTripPopup tours={popupTours} />
      <main className="flex-1">
        {/* Hero Portada Principal */}
        <section className="relative w-full min-h-[84vh] md:min-h-[88vh] py-20 flex items-center justify-center text-center text-white overflow-hidden">
          <Slideshow items={carouselItems} />

          <div className="container px-4 md:px-6 z-10 pb-12">
            <p className="text-xs sm:text-sm font-semibold tracking-wide text-white/85 mb-3 animate-fade-in-down">
              Salidas grupales acompañadas · Turismo nacional, internacional y escapadas
            </p>
            <h1 className="text-4xl font-headline sm:text-5xl md:text-6xl drop-shadow-lg animate-fade-in-down">
              {t('hero.title')}
            </h1>
            <p className="max-w-2xl mx-auto mt-4 text-base sm:text-lg md:text-xl text-white/90 drop-shadow-md animate-fade-in-down leading-relaxed" style={{ animationDelay: '0.15s' }}>
              {t('hero.subtitle')}
            </p>

            {/* Buscador principal */}
            <div className="max-w-2xl mx-auto mt-8 animate-fade-in-up overflow-visible" style={{ animationDelay: '0.3s' }}>
              <div className="p-4 sm:p-5 rounded-2xl shadow-2xl bg-background/95 backdrop-blur-xl border border-white/20 text-foreground">
                <div className="flex items-center justify-between px-1 pb-2">
                  <p className="text-xs font-semibold text-muted-foreground">
                    ¿A dónde querés viajar?
                  </p>
                  <Link
                    href="/tours"
                    className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1"
                  >
                    {`Ver catálogo completo (${categoryCounts.all})`}
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>

                <div className="pb-3">
                  <SearchableSelect
                    options={destinationOptions}
                    value={""}
                    onChange={handleDestinationSelect}
                    placeholder={t('hero.destination_placeholder')}
                    listHeight="h-72"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-border/70 text-xs">
                  <span className="text-muted-foreground font-medium mr-0.5">Explorar:</span>
                  <Link
                    href="/tours?category=miniturismo"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary font-semibold transition-colors"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    Miniturismo
                  </Link>
                  <Link
                    href="/tours?category=nacional"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary font-semibold transition-colors"
                  >
                    <MapPinIcon className="w-3.5 h-3.5" />
                    Nacional
                  </Link>
                  <Link
                    href="/tours?category=internacional"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary font-semibold transition-colors"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    Internacional
                  </Link>
                  {quickMonthLinks.map(m => (
                    <Link
                      key={m.key}
                      href={`/tours?month=${m.key}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted hover:bg-foreground hover:text-background text-foreground/80 font-medium transition-colors"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      {m.label}
                    </Link>
                  ))}
                </div>
              </div>

              {/* Clean unboxed trust strip */}
              <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs sm:text-sm text-white/90 font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-primary shrink-0" />
                  Salidas grupales acompañadas
                </span>
                <span aria-hidden="true" className="text-white/40 hidden sm:inline">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
                  Atención personalizada
                </span>
                <span aria-hidden="true" className="text-white/40 hidden sm:inline">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-primary shrink-0" />
                  Reserva con seña o pagos en cuotas
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Sección: Explorá por Categoría (Miniturismo, Nacional, Internacional) */}
        <section className="w-full py-16 md:py-20 bg-background border-b border-border/60">
          <div className="container px-4 md:px-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-primary tracking-wide">
                  Experiencias a tu medida
                </p>
                <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold font-headline tracking-tight text-foreground">
                  Elegí cómo querés vivir tu próximo viaje
                </h2>
              </div>
              <Link
                href="/tours"
                className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline shrink-0"
              >
                {`Ver todas las salidas disponibles (${categoryCounts.all})`}
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {([
                {
                  key: 'miniturismo' as const,
                  title: 'Miniturismo',
                  subtitle: 'Escapadas cortas, recitales, termas y salidas de fin de semana para desconectar cerca.',
                  icon: Compass,
                  count: categoryCounts.miniturismo,
                  href: '/tours?category=miniturismo',
                },
                {
                  key: 'nacional' as const,
                  title: 'Nacional',
                  subtitle: 'Recorré los paisajes más increíbles de Argentina con transporte, hotel y coordinación permanente.',
                  icon: MapPinIcon,
                  count: categoryCounts.nacional,
                  href: '/tours?category=nacional',
                },
                {
                  key: 'internacional' as const,
                  title: 'Internacional',
                  subtitle: 'Playas, capitales históricas y circuitos internacionales organizados de principio a fin.',
                  icon: Globe,
                  count: categoryCounts.internacional,
                  href: '/tours?category=internacional',
                },
              ]).map((cat) => {
                const Icon = cat.icon;
                return (
                  <Link
                    key={cat.key}
                    href={cat.href}
                    prefetch={false}
                    className="group relative flex flex-col justify-between p-6 sm:p-7 rounded-2xl border border-border/80 bg-card hover:border-primary/50 hover:shadow-lg transition-all duration-300"
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="h-12 w-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                          <Icon className="w-6 h-6" />
                        </div>
                        <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                          {cat.count > 0 ? `${cat.count} ${cat.count === 1 ? 'salida' : 'salidas'}` : 'Explorar'}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        <h3 className="text-xl font-bold font-headline text-foreground group-hover:text-primary transition-colors">
                          {cat.title}
                        </h3>
                        <p className="text-sm text-muted-foreground leading-relaxed">
                          {cat.subtitle}
                        </p>
                      </div>
                    </div>
                    <div className="pt-5 mt-5 border-t border-border/60 flex items-center justify-between text-sm font-semibold text-primary">
                      <span>{`Ver viajes de ${cat.title}`}</span>
                      <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* Sección: Viajes Destacados / Próximas Salidas */}
        {featuredTours.length > 0 && (
          <section className="w-full py-16 md:py-24 bg-muted/35 border-b border-border/60">
            <div className="container px-4 md:px-6">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
                <div className="space-y-2 max-w-2xl">
                  <p className="text-xs font-semibold text-primary tracking-wide">
                    {t('featured.badge')}
                  </p>
                  <h2 className="text-3xl md:text-4xl font-bold tracking-tight sm:text-5xl font-headline text-foreground">
                    {t('featured.title')}
                  </h2>
                  <p className="text-muted-foreground text-base sm:text-lg">
                    {t('featured.subtitle')}
                  </p>
                </div>

                {/* Segmented interactive category control */}
                <div className="inline-flex flex-wrap items-center gap-1 p-1.5 bg-card border border-border/80 rounded-xl shadow-sm self-start md:self-auto">
                  {([
                    { key: 'all' as const, label: 'Todos' },
                    { key: 'miniturismo' as const, label: 'Miniturismo', icon: Compass },
                    { key: 'nacional' as const, label: 'Nacional', icon: MapPinIcon },
                    { key: 'internacional' as const, label: 'Internacional', icon: Globe },
                  ]).map(({ key, label, icon: Icon }) => {
                    const active = featuredCategoryFilter === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setFeaturedCategoryFilter(key)}
                        className={cn(
                          "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all",
                          active
                            ? "bg-primary text-primary-foreground shadow-sm"
                            : "text-foreground/70 hover:text-foreground hover:bg-muted/60"
                        )}
                      >
                        {Icon && <Icon className="w-3.5 h-3.5" />}
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredFeaturedTours.length === 0 ? (
                <div className="py-14 px-4 text-center space-y-3 rounded-2xl border border-dashed border-border bg-card">
                  <p className="text-foreground font-medium">
                    Todavía no hay viajes asignados a esta categoría en destacados.
                  </p>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto">
                    Podés ver todas las salidas activas o explorar el catálogo completo de viajes.
                  </p>
                  <Button variant="outline" size="sm" onClick={() => setFeaturedCategoryFilter('all')} className="rounded-xl mt-2">
                    Ver todos los viajes destacados
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-7 md:grid-cols-2 lg:grid-cols-3">
                  {filteredFeaturedTours.map((tour, i) => (
                    <div key={tour.id} className="animate-fade-in-up" style={{ animationDelay: `${0.1 * (i + 1)}s` }}>
                      <TourCard tour={tour} />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-center mt-12">
                <Button asChild size="lg" variant="outline" className="rounded-xl px-6 text-base font-semibold bg-card hover:bg-primary hover:text-primary-foreground hover:border-primary transition-colors">
                  <Link href="/tours">
                    {t('featured.view_all')}
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Link>
                </Button>
              </div>
            </div>
          </section>
        )}

        {/* Sección: Sobre Nosotros */}
        <section
            className="w-full py-16 md:py-24"
            style={(() => {
                const s = generalSettings?.aboutUsStyle;
                if (!s || !s.bgType || s.bgType === 'none') return {};
                if (s.bgType === 'color') return s.bgColor ? { backgroundColor: s.bgColor } : {};
                if (s.bgType === 'gradient') {
                    const c1 = s.bgColor || 'transparent';
                    const c3 = s.bgColorTo || 'transparent';
                    const stops = [c1, s.bgColorMid, c3].filter(Boolean).join(', ');
                    return { background: `linear-gradient(${s.bgDirection || 'to bottom right'}, ${stops})` };
                }
                return {};
            })()}
        >
            <div className="container px-4 md:px-6">
              <div className="grid items-center gap-12 lg:grid-cols-12">
                  <div className="lg:col-span-7 space-y-5 animate-fade-in-up">
                      <p
                          className="text-xs font-semibold text-primary tracking-wide rich-text"
                          dangerouslySetInnerHTML={{ __html: generalSettings?.aboutUsText?.badge || t('about.badge') }}
                      />
                      <h2
                          className="text-3xl md:text-4xl font-bold tracking-tight font-headline text-foreground sm:text-5xl rich-text"
                          dangerouslySetInnerHTML={{ __html: generalSettings?.aboutUsText?.title || t('about.title') }}
                      />
                      {generalSettings?.aboutUsText?.blocks && generalSettings.aboutUsText.blocks.length > 0 ? (
                          <div className="space-y-3 pt-1">
                              {generalSettings.aboutUsText.blocks.map((block: AboutUsBlock) =>
                                  block.type === 'subtitle' ? (
                                      <h3
                                          key={block.id}
                                          className="text-xl font-bold text-primary mt-5"
                                          style={block.color ? { color: block.color } : undefined}
                                          dangerouslySetInnerHTML={{ __html: block.text }}
                                      />
                                  ) : block.type === 'paragraph' ? (
                                      <div
                                          key={block.id}
                                          className="text-base sm:text-lg text-muted-foreground leading-relaxed rich-text"
                                          style={block.color ? { color: block.color } : undefined}
                                          dangerouslySetInnerHTML={{ __html: block.text }}
                                      />
                                  ) : (
                                      <div key={block.id} className="flex items-center gap-2.5 pt-1" style={block.color ? { color: block.color } : undefined}>
                                          {block.icon && <span className="text-xl">{block.icon}</span>}
                                          {block.text && <span className="font-medium rich-text" dangerouslySetInnerHTML={{ __html: block.text }} />}
                                      </div>
                                  )
                              )}
                          </div>
                      ) : (
                          <>
                              <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
                                  {generalSettings?.aboutUsText?.p1 || t('about.p1')}
                              </p>
                              <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
                                  {generalSettings?.aboutUsText?.p2 || t('about.p2')}
                              </p>
                              <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                                  <div className="flex items-start gap-3 p-4 rounded-xl border border-border/70 bg-card">
                                    <PlaneIcon className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                                    <span className="text-sm font-medium text-foreground">{generalSettings?.aboutUsText?.feature1 || t('about.feature1')}</span>
                                  </div>
                                  <div className="flex items-start gap-3 p-4 rounded-xl border border-border/70 bg-card">
                                    <SparklesIcon className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                                    <span className="text-sm font-medium text-foreground">{generalSettings?.aboutUsText?.feature2 || t('about.feature2')}</span>
                                  </div>
                              </div>
                          </>
                      )}

                      {/* Pilares de confianza */}
                      <div className="pt-6 border-t border-border/60 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                        <div className="flex items-center gap-2.5">
                          <Bus className="w-4 h-4 text-primary shrink-0" />
                          <span className="font-medium text-foreground/85">Unidades confortables</span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <HeartHandshake className="w-4 h-4 text-primary shrink-0" />
                          <span className="font-medium text-foreground/85">Coordinación en viaje</span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <CreditCard className="w-4 h-4 text-primary shrink-0" />
                          <span className="font-medium text-foreground/85">Facilidades de pago</span>
                        </div>
                      </div>
                  </div>

                  <div className="lg:col-span-5 relative w-full h-80 sm:h-96 lg:h-[430px] animate-fade-in-up" style={{ animationDelay: "0.2s"}}>
                      {generalSettings?.aboutUsMedia && getDisplayUrl(generalSettings.aboutUsMedia.url) ? (
                          generalSettings.aboutUsMedia.type === 'video' ? (
                              <video
                                  src={getDisplayUrl(generalSettings.aboutUsMedia.url)}
                                  autoPlay
                                  loop
                                  muted
                                  playsInline
                                  className="w-full h-full object-cover rounded-2xl shadow-xl border border-border/50"
                              />
                          ) : (
                              <Image
                                src={getDisplayUrl(generalSettings.aboutUsMedia.url)}
                                alt="Sobre Nosotros"
                                className="object-cover rounded-2xl shadow-xl border border-border/50"
                                fill
                                loading="eager"
                                sizes="(max-width: 768px) 100vw, 45vw"
                                data-ai-hint="happy travelers"
                              />
                          )
                      ) : (
                          <Image
                            src="https://placehold.co/600x400.png"
                            alt="Grupo de amigos viajando"
                            className="object-cover rounded-2xl shadow-xl border border-border/50"
                            fill
                            loading="eager"
                            sizes="(max-width: 768px) 100vw, 45vw"
                            data-ai-hint="friends traveling"
                          />
                      )}
                  </div>
              </div>
            </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}

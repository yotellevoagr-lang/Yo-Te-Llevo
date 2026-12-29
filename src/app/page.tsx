"use client"
import { useMemo, useState, useEffect, useRef, type CSSProperties } from "react"
import Link from "next/link"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { SiteHeader } from "@/components/site-header"
import { SiteFooter } from "@/components/site-footer"
import { ValiHeroTitle } from "@/components/client/vali-hero-title"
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
  ChevronLeft,
  ChevronRight,
  Shuffle,
  Mountain,
  Sun,
  Coffee,
} from "lucide-react"
import type { Tour, TourCategory, GeneralSettings, AboutUsBlock } from "@/lib/types"
import { SearchableSelect } from "@/components/searchable-select"
import { cn, getDisplayUrl } from "@/lib/utils"
import { useTranslation } from "react-i18next"
import { getAllFromCollection_client, getDocumentById, getCachedCollectionSync, getCachedDocSync } from "@/lib/firestore-services"
import {
  getCachedPublicCatalogSync,
  getPublicCatalog,
  hydrateCatalogTours,
  isPublicCatalogConfigured,
} from "@/lib/public-catalog-client"
import dynamic from "next/dynamic"
const FeaturedTripPopup = dynamic(
  () => import("@/components/featured-trip-popup").then((m) => m.FeaturedTripPopup),
  { ssr: false }
)
import { resolveHeroCarouselSlides, type HeroCarouselSlide } from "@/lib/carousel-utils"
import { ValiMascotSvg } from "@/components/client/vali-mascot-svg"
import { RevealOnScroll } from "@/components/client/reveal-on-scroll"
import {
  TRAVEL_MOOD_OPTIONS,
  pickRecommendedTourForMood,
  type TravelMoodKey,
} from "@/lib/client-experience-utils"

const HERO_FALLBACK_IMAGE = "/api/assets/travel/hero-horizon.jpg"

function isDarkCssColor(raw: string): boolean {
  const value = raw.trim().toLowerCase()
  if (!value) return false
  if (value === "black") return true

  let r: number | null = null
  let g: number | null = null
  let b: number | null = null

  const hex3 = value.match(/^#([0-9a-f]{3})$/)
  const hex6 = value.match(/^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/)
  const rgbMatch = value.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/)

  if (hex3) {
    r = parseInt(hex3[1][0] + hex3[1][0], 16)
    g = parseInt(hex3[1][1] + hex3[1][1], 16)
    b = parseInt(hex3[1][2] + hex3[1][2], 16)
  } else if (hex6) {
    r = parseInt(hex6[1].slice(0, 2), 16)
    g = parseInt(hex6[1].slice(2, 4), 16)
    b = parseInt(hex6[1].slice(4, 6), 16)
  } else if (rgbMatch) {
    r = Number(rgbMatch[1])
    g = Number(rgbMatch[2])
    b = Number(rgbMatch[3])
  }

  if (r === null || g === null || b === null) return false
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  return luminance < 0.35
}

function getAboutBlockColorProps(color?: string): {
  className: string
  style?: CSSProperties
} {
  if (!color || !color.trim()) {
    return { className: "ytl-about-dark-safe", style: undefined }
  }
  const trimmed = color.trim()
  if (isDarkCssColor(trimmed)) {
    return {
      className: "ytl-about-dark-safe",
      style: { "--about-light-color": trimmed } as CSSProperties,
    }
  }
  return {
    className: "ytl-about-dark-safe",
    style: { color: trimmed },
  }
}

const Slideshow = ({
  items,
  isHydrated,
}: {
  items: HeroCarouselSlide[]
  isHydrated: boolean
}) => {
  const [currentIndex, setCurrentIndex] = useState(0)
  const [prevIndex, setPrevIndex] = useState<number | null>(null)
  const [firstSlideLoaded, setFirstSlideLoaded] = useState(false)
  const timeoutRef = useRef<NodeJS.Timeout | null>(null)

  const resetTimeout = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
  }

  const effectiveItems: HeroCarouselSlide[] =
    items.length > 0
      ? items
      : isHydrated
        ? [
            {
              id: "default-horizon",
              image: HERO_FALLBACK_IMAGE,
              title: "Patagonia & Destinos de Argentina",
              subtitle: "Salidas grupales acompañadas todo el año",
              isFallback: true,
            },
          ]
        : []

  const safeIndex = effectiveItems.length > 0 && currentIndex >= effectiveItems.length ? 0 : currentIndex
  const currentItem = effectiveItems[safeIndex]

  // Safety timeout so next-slide preloading and auto-advance never stall if an image hangs
  useEffect(() => {
    if (effectiveItems.length === 0 || firstSlideLoaded) return
    const timer = setTimeout(() => setFirstSlideLoaded(true), 2500)
    return () => clearTimeout(timer)
  }, [effectiveItems.length, firstSlideLoaded])

  // Auto-advance every 6s once the first slide is ready, pausing while tab is hidden
  useEffect(() => {
    resetTimeout()
    if (effectiveItems.length <= 1 || !firstSlideLoaded) return

    const scheduleAdvance = () => {
      resetTimeout()
      if (typeof document !== "undefined" && document.hidden) return
      timeoutRef.current = setTimeout(() => {
        setPrevIndex(safeIndex)
        setCurrentIndex((prev) => (prev >= effectiveItems.length - 1 ? 0 : prev + 1))
      }, 6000)
    }

    scheduleAdvance()

    const handleVisibilityChange = () => {
      if (document.hidden) {
        resetTimeout()
      } else {
        scheduleAdvance()
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange)
    return () => {
      resetTimeout()
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [safeIndex, effectiveItems.length, firstSlideLoaded])

  const handleStep = (delta: number) => {
    if (effectiveItems.length <= 1) return
    setPrevIndex(safeIndex)
    setCurrentIndex((prev) => (prev + delta + effectiveItems.length) % effectiveItems.length)
  }

  const handleJump = (idx: number) => {
    if (idx === safeIndex) return
    setPrevIndex(safeIndex)
    setCurrentIndex(idx)
  }

  // Windowed mounting: only keep current slide, outgoing crossfade slide, and next slide (once slide 0 loaded)
  const visibleIndices = useMemo(() => {
    const set = new Set<number>()
    if (effectiveItems.length === 0) return set
    set.add(safeIndex)
    if (prevIndex !== null && prevIndex !== safeIndex && prevIndex < effectiveItems.length) {
      set.add(prevIndex)
    }
    if (firstSlideLoaded && effectiveItems.length > 1) {
      set.add((safeIndex + 1) % effectiveItems.length)
    }
    return set
  }, [effectiveItems.length, safeIndex, prevIndex, firstSlideLoaded])

  return (
    <>
      <div className="absolute inset-0 z-0 overflow-hidden bg-slate-950">
        {effectiveItems.map((item, index) => {
          if (!visibleIndices.has(index)) return null
          const imageUrl = getDisplayUrl(item.image) || HERO_FALLBACK_IMAGE
          const isCurrent = index === safeIndex
          return (
            <Image
              key={item.id}
              src={imageUrl}
              alt={item.title}
              fill
              quality={70}
              unoptimized={imageUrl.startsWith("/api/assets/")}
              sizes="(max-width: 768px) 100vw, (max-width: 1440px) 100vw, 1920px"
              priority={isCurrent}
              loading="eager"
              fetchPriority={isCurrent ? "high" : "low"}
              onLoad={isCurrent && !firstSlideLoaded ? () => setFirstSlideLoaded(true) : undefined}
              onError={isCurrent && !firstSlideLoaded ? () => setFirstSlideLoaded(true) : undefined}
              className={cn(
                "brightness-[0.58] transition-opacity duration-1000 ease-out object-cover",
                isCurrent ? "opacity-100 ytl-hero-kenburns" : "opacity-0 scale-105"
              )}
            />
          )
        })}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/50" />
      </div>

      {currentItem && (
        <div className="absolute bottom-5 sm:bottom-7 inset-x-0 z-20 pointer-events-none">
          <div className="container px-4 sm:pl-56 sm:pr-24 flex flex-col sm:flex-row items-center justify-between gap-3">
            {currentItem.href ? (
              <Link
                href={currentItem.href}
                prefetch={false}
                className="pointer-events-auto inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 text-white text-xs sm:text-sm font-medium transition-all shadow-lg group"
              >
                <MapPinIcon className="w-4 h-4 text-primary shrink-0" />
                <span className="truncate max-w-[200px] sm:max-w-[340px]">{currentItem.title}</span>
                <span className="text-primary-foreground/95 font-semibold inline-flex items-center gap-1 ml-1 group-hover:translate-x-0.5 transition-transform">
                  · {currentItem.ctaLabel || "Ver salida"}
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </Link>
            ) : (
              <div className="pointer-events-auto inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-black/50 backdrop-blur-md border border-white/15 text-white text-xs sm:text-sm font-medium shadow-lg">
                <MapPinIcon className="w-4 h-4 text-primary shrink-0" />
                <span className="truncate max-w-[210px] sm:max-w-[340px]">{currentItem.title}</span>
                {currentItem.subtitle && (
                  <span className="text-white/75 truncate max-w-[220px] hidden sm:inline">
                    · {currentItem.subtitle}
                  </span>
                )}
              </div>
            )}

            {effectiveItems.length > 1 && (
              <div className="pointer-events-auto flex items-center gap-1.5 bg-black/50 backdrop-blur-md px-2.5 py-1.5 rounded-xl border border-white/15">
                <button
                  type="button"
                  onClick={() => handleStep(-1)}
                  aria-label="Imagen anterior"
                  className="h-6 w-6 rounded-lg flex items-center justify-center text-white/80 hover:text-white hover:bg-white/15 transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <div className="flex items-center gap-1.5 px-1">
                  {effectiveItems.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleJump(idx)}
                      aria-label={`Ver ${item.title}`}
                      className={cn(
                        "h-2 rounded-full transition-all duration-300",
                        idx === safeIndex ? "w-6 bg-primary" : "w-2 bg-white/50 hover:bg-white/85"
                      )}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => handleStep(1)}
                  aria-label="Siguiente imagen"
                  className="h-6 w-6 rounded-lg flex items-center justify-center text-white/80 hover:text-white hover:bg-white/15 transition-colors"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}

const MOOD_ICONS: Record<TravelMoodKey, React.ElementType> = {
  escapada: Compass,
  montana: Mountain,
  playa: Sun,
  relax: Coffee,
}

export default function Home() {
  const [tours, setTours] = useState<Tour[]>([])
  const [tripAvailability, setTripAvailability] = useState<Record<string, { occupiedCount: number; capacity: number; available: number }>>({})
  const [generalSettings, setGeneralSettings] = useState<GeneralSettings | null>(null)
  const [catalogHydrated, setCatalogHydrated] = useState(false)
  const [featuredCategoryFilter, setFeaturedCategoryFilter] = useState<"all" | TourCategory>("all")
  const [selectedMood, setSelectedMood] = useState<TravelMoodKey>("montana")
  const [moodSeed, setMoodSeed] = useState(0)
  const router = useRouter()
  const { t } = useTranslation()

  const processTourDates = (list: Tour[]) =>
    list.map((tourItem) => {
      const date = (tourItem.date as any)?.toDate ? (tourItem.date as any).toDate() : new Date(tourItem.date)
      return { ...tourItem, date }
    })

  const loadData = async () => {
    try {
      if (isPublicCatalogConfigured()) {
        const cachedCatalog = getCachedPublicCatalogSync()
        if (cachedCatalog) {
          if (cachedCatalog.tours.length > 0) {
            setTours(hydrateCatalogTours(cachedCatalog.tours))
          }
          if (cachedCatalog.tripAvailability) {
            setTripAvailability(cachedCatalog.tripAvailability)
          }
          if (cachedCatalog.settings?.general) {
            setGeneralSettings(cachedCatalog.settings.general)
          }
          if (cachedCatalog.tours.length > 0 || cachedCatalog.settings?.general) {
            setCatalogHydrated(true)
          }
        }
        const catalog = await getPublicCatalog()
        if (catalog) {
          setTours(hydrateCatalogTours(catalog.tours))
          if (catalog.tripAvailability) {
            setTripAvailability(catalog.tripAvailability)
          }
          setGeneralSettings(catalog.settings?.general ?? null)
          return
        }
      }

      const cachedTours = getCachedCollectionSync<Tour>("tours")
      if (cachedTours && cachedTours.length > 0) {
        setTours(processTourDates(cachedTours))
        setCatalogHydrated(true)
      }
      const cachedSettings = getCachedDocSync<GeneralSettings>("settings", "general")
      if (cachedSettings) {
        setGeneralSettings(cachedSettings)
        setCatalogHydrated(true)
      }

      const [toursData, settingsData] = await Promise.all([
        getAllFromCollection_client<Tour>("tours"),
        getDocumentById<GeneralSettings>("settings", "general"),
      ])

      setTours(processTourDates(toursData))
      setGeneralSettings(settingsData)
    } finally {
      setCatalogHydrated(true)
    }
  }

  useEffect(() => {
    loadData()
    window.addEventListener("storage", loadData)
    return () => {
      window.removeEventListener("storage", loadData)
    }
  }, [])

  const activeTours = useMemo(() => {
    if (!tours.length) return []
    const startOfToday = new Date()
    startOfToday.setHours(0, 0, 0, 0)
    return tours.filter((tour) => {
      if (!tour.isPublic || !tour.date) return false
      const tourDate = (tour.date as any)?.toDate ? (tour.date as any).toDate() : new Date(tour.date)
      return tourDate >= startOfToday
    })
  }, [tours])

  const categoryCounts = useMemo(() => {
    let miniturismo = 0
    let nacional = 0
    let internacional = 0
    activeTours.forEach((tourItem) => {
      if (tourItem.category === "miniturismo") miniturismo++
      else if (tourItem.category === "nacional") nacional++
      else if (tourItem.category === "internacional") internacional++
    })
    return {
      all: activeTours.length,
      miniturismo,
      nacional,
      internacional,
    }
  }, [activeTours])

  const featuredTours = useMemo(() => {
    const explicitFeatured = activeTours.filter((tour) => tour.isFeatured)
    return explicitFeatured.length > 0 ? explicitFeatured : activeTours.slice(0, 6)
  }, [activeTours])

  const filteredFeaturedTours = useMemo(() => {
    if (featuredCategoryFilter === "all") return featuredTours
    return featuredTours.filter((tour) => tour.category === featuredCategoryFilter)
  }, [featuredTours, featuredCategoryFilter])

  const popupTours = useMemo(() => {
    return activeTours.filter((tour) => tour.isFeatured && tour.showAsPopup)
  }, [activeTours])

  const destinationOptions = useMemo(() => {
    return activeTours.map((tour) => ({
      value: tour.id,
      label: tour.destination,
      price: tour.price,
      currency: tour.currency,
    }))
  }, [activeTours])

  const handleDestinationSelect = (tourId: string) => {
    if (tourId && destinationOptions.some((opt) => opt.value === tourId)) {
      router.push(`/booking/${tourId}`)
    }
  }

  const carouselItems = useMemo(() => {
    return resolveHeroCarouselSlides(activeTours, generalSettings?.fallbackCarouselImages)
  }, [activeTours, generalSettings?.fallbackCarouselImages])

  const quickMonthLinks = useMemo(() => {
    const monthsMap = new Map<string, string>()
    const sorted = [...activeTours].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    sorted.forEach((tour) => {
      const d = new Date(tour.date)
      if (isNaN(d.getTime())) return
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
      if (!monthsMap.has(key)) {
        const monthName = d.toLocaleDateString("es-AR", { month: "long" })
        const capitalized = monthName.charAt(0).toUpperCase() + monthName.slice(1)
        monthsMap.set(key, capitalized)
      }
    })
    return Array.from(monthsMap.entries()).slice(0, 2).map(([key, label]) => ({ key, label }))
  }, [activeTours])

  const currentMoodOption = useMemo(
    () => TRAVEL_MOOD_OPTIONS.find((m) => m.key === selectedMood) || TRAVEL_MOOD_OPTIONS[0],
    [selectedMood]
  )

  const moodRecommendedTour = useMemo(
    () => pickRecommendedTourForMood(activeTours, selectedMood, null, moodSeed),
    [activeTours, selectedMood, moodSeed]
  )

  return (
    <div className="flex flex-col min-h-screen">
      <SiteHeader />
      <FeaturedTripPopup tours={popupTours} availabilityMap={tripAvailability} />
      <main className="flex-1">
        {/* Hero Editorial Portada Principal */}
        <section
          data-header-surface="dark"
          data-vali-section="hero"
          className="relative w-full min-h-[84vh] md:min-h-[88vh] py-20 flex items-center justify-center text-center text-white overflow-hidden"
        >
          <Slideshow items={carouselItems} isHydrated={catalogHydrated} />

          <div className="container px-4 md:px-6 z-10 pb-14">
            <p className="text-xs sm:text-sm font-semibold uppercase tracking-[0.2em] text-white/90 mb-3 animate-fade-in-down">
              Salidas grupales acompañadas · Turismo nacional, internacional y escapadas
            </p>
            <ValiHeroTitle
              text={t("hero.title")}
              className="text-4xl font-headline sm:text-5xl md:text-6xl lg:text-7xl drop-shadow-lg animate-fade-in-down leading-[1.06]"
            />
            <p
              className="max-w-2xl mx-auto mt-4 text-base sm:text-lg md:text-xl text-white/90 drop-shadow-md animate-fade-in-down leading-relaxed"
              style={{ animationDelay: "0.14s" }}
            >
              {t("hero.subtitle")}
            </p>

            {/* Buscador principal */}
            <div className="max-w-2xl mx-auto mt-8 animate-fade-in-up overflow-visible" style={{ animationDelay: "0.26s" }}>
              <div data-vali-hide-target="true" className="p-4 sm:p-5 rounded-2xl shadow-2xl bg-background/95 backdrop-blur-xl border border-white/25 text-foreground">
                <div className="flex items-center justify-between px-1 pb-2.5">
                  <p className="text-xs font-semibold text-muted-foreground">
                    ¿A dónde querés viajar?
                  </p>
                  <Link
                    href="/tours"
                    className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 group"
                  >
                    {`Ver catálogo completo (${categoryCounts.all})`}
                    <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </div>

                <div className="pb-3">
                  <SearchableSelect
                    options={destinationOptions}
                    value={""}
                    onChange={handleDestinationSelect}
                    placeholder={t("hero.destination_placeholder")}
                    listHeight="h-72"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-border/70 text-xs">
                  <span className="text-muted-foreground font-medium mr-0.5">Explorar:</span>
                  <Link
                    href="/tours?category=miniturismo"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary font-semibold transition-all duration-200 hover:-translate-y-0.5"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    Miniturismo
                  </Link>
                  <Link
                    href="/tours?category=nacional"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary font-semibold transition-all duration-200 hover:-translate-y-0.5"
                  >
                    <MapPinIcon className="w-3.5 h-3.5" />
                    Nacional
                  </Link>
                  <Link
                    href="/tours?category=internacional"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary font-semibold transition-all duration-200 hover:-translate-y-0.5"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    Internacional
                  </Link>
                  {quickMonthLinks.map((m) => (
                    <Link
                      key={m.key}
                      href={`/tours?month=${m.key}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted hover:bg-foreground hover:text-background text-foreground/80 font-medium transition-all duration-200"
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

        {/* Sección: Explorá por Categoría — Showcase Fotográfico Asimétrico Editorial */}
        <section
          data-vali-section="categories"
          className="w-full py-16 md:py-24 bg-background border-b border-border/60"
        >
          <div className="container px-4 md:px-6">
            <RevealOnScroll>
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
                <div className="space-y-2 max-w-2xl">
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
                    EXPERIENCIAS A TU MEDIDA
                  </p>
                  <h2 className="text-3xl sm:text-4xl md:text-5xl font-bold font-headline tracking-tight text-foreground">
                    Elegí cómo querés vivir tu próximo viaje
                  </h2>
                </div>
                <Link
                  href="/tours"
                  className="group inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline shrink-0"
                >
                  {`Ver todas las salidas (${categoryCounts.all})`}
                  <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                </Link>
              </div>
            </RevealOnScroll>

            {/* 12-Column Asymmetric Photographic Editorial Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Dominant Left Feature: Nacional */}
              <RevealOnScroll className="lg:col-span-7">
                <Link
                  href="/tours?category=nacional"
                  prefetch={false}
                  data-vali-hide-target="true"
                  className="group relative block h-[360px] sm:h-[440px] lg:h-[520px] rounded-3xl overflow-hidden border border-border/70 shadow-lg hover:shadow-2xl transition-all duration-500"
                >
                  <Image
                    src="/api/assets/travel/cat-nacional.jpg"
                    alt="Viajes Nacionales por Argentina"
                    fill
                    unoptimized
                    sizes="(max-width: 1024px) 100vw, 58vw"
                    className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/20" />
                  <div className="absolute inset-0 p-6 sm:p-8 flex flex-col justify-between text-white">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-white/90">
                      <span className="inline-flex items-center gap-1.5">
                        <MapPinIcon className="w-4 h-4 text-primary" />
                        Por toda Argentina
                      </span>
                      <span className="tabular-nums">
                        {categoryCounts.nacional > 0
                          ? `${categoryCounts.nacional} ${categoryCounts.nacional === 1 ? "salida" : "salidas"}`
                          : "Explorar"}
                      </span>
                    </div>

                    <div className="space-y-3 max-w-lg">
                      <h3 className="text-3xl sm:text-4xl font-headline font-bold leading-tight drop-shadow">
                        Nacional
                      </h3>
                      <p className="text-sm sm:text-base text-white/90 leading-relaxed">
                        Recorré Cataratas, Patagonia, Sierras y el Norte Argentino con bus confortable, hotel y coordinación permanente.
                      </p>
                      <span className="inline-flex items-center gap-2 pt-1 text-sm font-semibold text-white group-hover:text-primary-foreground">
                        Ver viajes nacionales
                        <ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1.5" />
                      </span>
                    </div>
                  </div>
                </Link>
              </RevealOnScroll>

              {/* Stacked Right Editorial Cards: Miniturismo & Internacional */}
              <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-6">
                <RevealOnScroll delayMs={90}>
                  <Link
                    href="/tours?category=miniturismo"
                    prefetch={false}
                    data-vali-hide-target="true"
                    className="group relative block h-[248px] rounded-3xl overflow-hidden border border-border/70 shadow-lg hover:shadow-2xl transition-all duration-500"
                  >
                    <Image
                      src="/api/assets/travel/cat-miniturismo.jpg"
                      alt="Escapadas de Miniturismo y Termas"
                      fill
                      unoptimized
                      sizes="(max-width: 1024px) 100vw, 42vw"
                      className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/20" />
                    <div className="absolute inset-0 p-6 flex flex-col justify-between text-white">
                      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.16em] text-white/90">
                        <span className="inline-flex items-center gap-1.5">
                          <Compass className="w-3.5 h-3.5 text-primary" />
                          Escapadas cortas
                        </span>
                        <span className="tabular-nums">
                          {categoryCounts.miniturismo > 0
                            ? `${categoryCounts.miniturismo} ${categoryCounts.miniturismo === 1 ? "salida" : "salidas"}`
                            : "Explorar"}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        <h3 className="text-2xl font-headline font-bold drop-shadow">Miniturismo</h3>
                        <p className="text-xs sm:text-sm text-white/85 leading-relaxed line-clamp-2">
                          Termas, recitales y salidas de fin de semana para desconectar cerca.
                        </p>
                        <span className="inline-flex items-center gap-1.5 pt-1 text-xs sm:text-sm font-semibold text-white">
                          Ver escapadas
                          <ArrowRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-1.5" />
                        </span>
                      </div>
                    </div>
                  </Link>
                </RevealOnScroll>

                <RevealOnScroll delayMs={160}>
                  <Link
                    href="/tours?category=internacional"
                    prefetch={false}
                    className="group relative block h-[248px] rounded-3xl overflow-hidden border border-border/70 shadow-lg hover:shadow-2xl transition-all duration-500"
                  >
                    <Image
                      src="/api/assets/travel/cat-internacional.jpg"
                      alt="Destinos Internacionales y Playas"
                      fill
                      unoptimized
                      sizes="(max-width: 1024px) 100vw, 42vw"
                      className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/20" />
                    <div className="absolute inset-0 p-6 flex flex-col justify-between text-white">
                      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.16em] text-white/90">
                        <span className="inline-flex items-center gap-1.5">
                          <Globe className="w-3.5 h-3.5 text-primary" />
                          Más allá de fronteras
                        </span>
                        <span className="tabular-nums">
                          {categoryCounts.internacional > 0
                            ? `${categoryCounts.internacional} ${categoryCounts.internacional === 1 ? "salida" : "salidas"}`
                            : "Explorar"}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        <h3 className="text-2xl font-headline font-bold drop-shadow">Internacional</h3>
                        <p className="text-xs sm:text-sm text-white/85 leading-relaxed line-clamp-2">
                          Playas paradisíacas, Brasil y circuitos internacionales organizados de principio a fin.
                        </p>
                        <span className="inline-flex items-center gap-1.5 pt-1 text-xs sm:text-sm font-semibold text-white">
                          Ver internacionales
                          <ArrowRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-1.5" />
                        </span>
                      </div>
                    </div>
                  </Link>
                </RevealOnScroll>
              </div>
            </div>
          </div>
        </section>

        {/* Sección: Viajes Destacados / Próximas Salidas */}
        {featuredTours.length > 0 && (
          <section
            data-vali-section="featured"
            className="w-full py-16 md:py-24 bg-muted/35 border-b border-border/60"
          >
            <div className="container px-4 md:px-6">
              <RevealOnScroll>
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
                  <div className="space-y-2 max-w-2xl">
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
                      {t("featured.badge")}
                    </p>
                    <h2 className="text-3xl md:text-4xl font-bold tracking-tight sm:text-5xl font-headline text-foreground">
                      {t("featured.title")}
                    </h2>
                    <p className="text-muted-foreground text-base sm:text-lg">
                      {t("featured.subtitle")}
                    </p>
                  </div>

                  {/* Segmented interactive category control */}
                  <div className="inline-flex flex-wrap items-center gap-1 p-1.5 bg-card border border-border/80 rounded-xl shadow-sm self-start md:self-auto">
                    {([
                      { key: "all" as const, label: "Todos" },
                      { key: "miniturismo" as const, label: "Miniturismo", icon: Compass },
                      { key: "nacional" as const, label: "Nacional", icon: MapPinIcon },
                      { key: "internacional" as const, label: "Internacional", icon: Globe },
                    ]).map(({ key, label, icon: Icon }) => {
                      const active = featuredCategoryFilter === key
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setFeaturedCategoryFilter(key)}
                          className={cn(
                            "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all duration-200",
                            active
                              ? "bg-primary text-primary-foreground shadow-sm"
                              : "text-foreground/70 hover:text-foreground hover:bg-muted/60"
                          )}
                        >
                          {Icon && <Icon className="w-3.5 h-3.5" />}
                          {label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </RevealOnScroll>

              {filteredFeaturedTours.length === 0 ? (
                <div className="py-14 px-4 text-center space-y-3 rounded-2xl border border-dashed border-border bg-card">
                  <p className="text-foreground font-medium">
                    Todavía no hay viajes asignados a esta categoría en destacados.
                  </p>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto">
                    Podés ver todas las salidas activas o explorar el catálogo completo de viajes.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setFeaturedCategoryFilter("all")}
                    className="rounded-xl mt-2"
                  >
                    Ver todos los viajes destacados
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-7 md:grid-cols-2 lg:grid-cols-3">
                  {filteredFeaturedTours.map((tour, i) => (
                    <RevealOnScroll key={tour.id} delayMs={Math.min(i * 80, 320)}>
                      <div data-vali-hide-target="true">
                        <TourCard tour={tour} availability={tripAvailability[tour.id]} />
                      </div>
                    </RevealOnScroll>
                  ))}
                </div>
              )}

              <div className="flex justify-center mt-12">
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="rounded-xl px-7 text-base font-semibold bg-card hover:bg-primary hover:text-primary-foreground hover:border-primary transition-all"
                >
                  <Link href="/tours">
                    {t("featured.view_all")}
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Link>
                </Button>
              </div>
            </div>
          </section>
        )}

        {/* Sección Interactiva con Vali (La Valija Viajera): Buscador por Estado de Ánimo */}
        <section
          data-vali-section="mood"
          className="w-full py-16 md:py-24 bg-background border-b border-border/60"
        >
          <div className="container px-4 md:px-6">
            <RevealOnScroll>
              <div data-vali-hide-target="true" className="rounded-3xl border border-border/80 bg-card shadow-sm overflow-hidden">
                <div className="grid grid-cols-1 lg:grid-cols-12">
                  {/* Left Rail: Vali Mascot + Mood Selector */}
                  <div className="lg:col-span-7 p-6 sm:p-10 space-y-6">
                    <div className="flex items-start gap-4">
                      <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-primary/[0.08] border border-primary/20 flex items-center justify-center shrink-0">
                        <ValiMascotSvg size={68} mood="excited" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
                          CONOCÉ A VALI · TU VALIJA VIAJERA
                        </p>
                        <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold font-headline tracking-tight text-foreground">
                          ¿No sabés a dónde ir? Te ayudo a elegir
                        </h2>
                      </div>
                    </div>

                    <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                      Elegí qué plan te tienta hoy y Vali arma la valija con una salida recomendada para vos.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {TRAVEL_MOOD_OPTIONS.map((mood) => {
                        const Icon = MOOD_ICONS[mood.key]
                        const isSelected = selectedMood === mood.key
                        return (
                          <button
                            key={mood.key}
                            type="button"
                            onClick={() => {
                              setSelectedMood(mood.key)
                              setMoodSeed(0)
                            }}
                            className={cn(
                              "flex items-start gap-3 p-4 rounded-2xl border text-left transition-all duration-200",
                              isSelected
                                ? "bg-primary text-primary-foreground border-primary shadow-md -translate-y-0.5"
                                : "bg-background/70 text-foreground border-border/80 hover:border-primary/45 hover:bg-muted/40"
                            )}
                          >
                            <div
                              className={cn(
                                "h-9 w-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5",
                                isSelected ? "bg-white/20 text-white" : "bg-primary/10 text-primary"
                              )}
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-headline font-bold text-sm sm:text-base leading-snug">
                                {mood.label}
                              </p>
                              <p
                                className={cn(
                                  "text-xs mt-0.5 leading-snug",
                                  isSelected ? "text-primary-foreground/85" : "text-muted-foreground"
                                )}
                              >
                                {mood.tagline}
                              </p>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Right Rail: Vali Live Recommendation Stage */}
                  <div className="lg:col-span-5 p-6 sm:p-10 bg-muted/35 border-t lg:border-t-0 lg:border-l border-border/70 flex flex-col justify-between gap-6">
                    <div className="space-y-4">
                      <div className="rounded-2xl bg-card border border-border/75 p-4 shadow-sm">
                        <p className="text-xs font-semibold text-primary mb-1">Vali dice:</p>
                        <p className="text-sm text-foreground/90 leading-relaxed">
                          &ldquo;{currentMoodOption.valiReply}&rdquo;
                        </p>
                      </div>

                      {moodRecommendedTour ? (
                        <div
                          key={`${moodRecommendedTour.id}-${moodSeed}`}
                          className="rounded-2xl border border-primary/30 bg-card p-5 space-y-3 shadow-sm ytl-pop-in"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-primary">
                            <span className="uppercase tracking-[0.14em]">Salida recomendada</span>
                            <span className="tabular-nums text-foreground font-bold text-sm">
                              {moodRecommendedTour.currency === "USD" ? "U$S" : "$"}
                              {moodRecommendedTour.price.toLocaleString("es-AR")}
                            </span>
                          </div>
                          <h3 className="text-xl font-headline font-bold text-foreground leading-snug">
                            {moodRecommendedTour.destination}
                          </h3>
                          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
                            Salida:{" "}
                            {new Date(moodRecommendedTour.date).toLocaleDateString("es-AR", {
                              day: "numeric",
                              month: "long",
                              year: "numeric",
                            })}
                          </p>
                          <div className="pt-2 flex flex-wrap gap-2">
                            <Button asChild size="sm" className="flex-1 rounded-xl font-semibold ytl-btn-shine">
                              <Link href={`/booking/${moodRecommendedTour.id}`} prefetch={false}>
                                Ver salida y reservar
                                <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                              </Link>
                            </Button>
                            {activeTours.length > 1 && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setMoodSeed((prev) => prev + 1)}
                                className="rounded-xl font-semibold"
                              >
                                <Shuffle className="w-3.5 h-3.5 mr-1.5" />
                                Otra idea
                              </Button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-3">
                          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
                            Explorá este estilo
                          </p>
                          <h3 className="text-xl font-headline font-bold text-foreground">
                            Salidas de {currentMoodOption.label}
                          </h3>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            Mirá todas nuestras fechas disponibles o escribinos por WhatsApp para avisarte cuando abramos nuevos cupos.
                          </p>
                          <Button asChild size="sm" className="w-full rounded-xl font-semibold ytl-btn-shine">
                            <Link href={currentMoodOption.fallbackHref} prefetch={false}>
                              Explorar salidas
                              <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                            </Link>
                          </Button>
                        </div>
                      )}
                    </div>

                    {/* Minimal 3-step travel journey strip */}
                    <div className="pt-4 border-t border-border/70 grid grid-cols-3 gap-3 text-xs">
                      <div>
                        <span className="font-headline text-primary text-sm">01.</span>
                        <p className="font-semibold text-foreground mt-0.5">Elegí destino</p>
                      </div>
                      <div>
                        <span className="font-headline text-primary text-sm">02.</span>
                        <p className="font-semibold text-foreground mt-0.5">Reservá online</p>
                      </div>
                      <div>
                        <span className="font-headline text-primary text-sm">03.</span>
                        <p className="font-semibold text-foreground mt-0.5">Subí y disfrutá</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </RevealOnScroll>
          </div>
        </section>

        {/* Sección: Sobre Nosotros */}
        <section
          data-vali-section="about"
          className="relative w-full py-16 md:py-24 overflow-hidden bg-gradient-to-b from-background via-muted/25 to-background border-y border-border/60"
        >
          {/* Ambient tint preserving admin-configured aboutUsStyle without hurting contrast */}
          {(() => {
            const s = generalSettings?.aboutUsStyle
            if (!s || !s.bgType || s.bgType === "none") return null
            const styleObj =
              s.bgType === "color" && s.bgColor
                ? { backgroundColor: s.bgColor }
                : s.bgType === "gradient"
                  ? {
                      background: `linear-gradient(${s.bgDirection || "to bottom right"}, ${[
                        s.bgColor || "transparent",
                        s.bgColorMid,
                        s.bgColorTo || "transparent",
                      ]
                        .filter(Boolean)
                        .join(", ")})`,
                    }
                  : null
            if (!styleObj) return null
            return (
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none opacity-[0.14] dark:opacity-[0.12]"
                style={styleObj}
              />
            )
          })()}

          <div className="container relative z-10 px-4 md:px-6">
            <div className="grid items-center gap-10 lg:gap-14 lg:grid-cols-12">
              <RevealOnScroll className="lg:col-span-7 space-y-5">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20">
                  <span
                    className="text-xs font-semibold uppercase tracking-[0.18em] text-primary rich-text"
                    dangerouslySetInnerHTML={{ __html: generalSettings?.aboutUsText?.badge || t("about.badge") }}
                  />
                </div>
                <h2
                  className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight font-headline text-foreground leading-[1.12] rich-text"
                  dangerouslySetInnerHTML={{ __html: generalSettings?.aboutUsText?.title || t("about.title") }}
                />
                {generalSettings?.aboutUsText?.blocks && generalSettings.aboutUsText.blocks.length > 0 ? (
                  <div className="space-y-3.5 pt-1">
                    {generalSettings.aboutUsText.blocks.map((block: AboutUsBlock) => {
                      const colorProps = getAboutBlockColorProps(block.color)
                      if (block.type === "subtitle") {
                        return (
                          <h3
                            key={block.id}
                            className={cn(
                              "flex items-center gap-2.5 text-lg sm:text-xl font-bold font-headline text-foreground pt-3",
                              colorProps.className
                            )}
                            style={colorProps.style}
                          >
                            <span className="w-1.5 h-5 rounded-full bg-primary shrink-0" aria-hidden="true" />
                            <span className="rich-text" dangerouslySetInnerHTML={{ __html: block.text }} />
                          </h3>
                        )
                      }
                      if (block.type === "paragraph") {
                        return (
                          <div
                            key={block.id}
                            className={cn(
                              "text-base sm:text-[17px] text-muted-foreground leading-relaxed max-w-2xl rich-text",
                              colorProps.className
                            )}
                            style={colorProps.style}
                            dangerouslySetInnerHTML={{ __html: block.text }}
                          />
                        )
                      }
                      return (
                        <div
                          key={block.id}
                          className={cn(
                            "flex items-start gap-3.5 p-3.5 sm:p-4 rounded-2xl border border-border/70 bg-card/95 backdrop-blur-sm shadow-sm hover:border-primary/35 hover:shadow-md transition-all",
                            colorProps.className
                          )}
                          style={colorProps.style}
                        >
                          {block.icon && (
                            <span
                              className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/15 flex items-center justify-center text-lg shrink-0"
                              aria-hidden="true"
                            >
                              {block.icon}
                            </span>
                          )}
                          {block.text && (
                            <span
                              className="text-sm sm:text-[15px] leading-relaxed text-foreground/90 font-medium pt-1.5 rich-text ytl-about-dark-safe"
                              dangerouslySetInnerHTML={{ __html: block.text }}
                            />
                          )}
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <>
                    <p className="text-base sm:text-[17px] text-muted-foreground leading-relaxed max-w-2xl">
                      {generalSettings?.aboutUsText?.p1 || t("about.p1")}
                    </p>
                    <p className="text-base sm:text-[17px] text-muted-foreground leading-relaxed max-w-2xl">
                      {generalSettings?.aboutUsText?.p2 || t("about.p2")}
                    </p>
                    <div className="pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="flex items-start gap-3.5 p-4 rounded-2xl border border-border/70 bg-card/95 backdrop-blur-sm shadow-sm hover:border-primary/35 transition-colors">
                        <span className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/15 flex items-center justify-center shrink-0">
                          <PlaneIcon className="w-5 h-5 text-primary" />
                        </span>
                        <span className="text-sm font-medium text-foreground leading-relaxed pt-1">
                          {generalSettings?.aboutUsText?.feature1 || t("about.feature1")}
                        </span>
                      </div>
                      <div className="flex items-start gap-3.5 p-4 rounded-2xl border border-border/70 bg-card/95 backdrop-blur-sm shadow-sm hover:border-primary/35 transition-colors">
                        <span className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/15 flex items-center justify-center shrink-0">
                          <SparklesIcon className="w-5 h-5 text-primary" />
                        </span>
                        <span className="text-sm font-medium text-foreground leading-relaxed pt-1">
                          {generalSettings?.aboutUsText?.feature2 || t("about.feature2")}
                        </span>
                      </div>
                    </div>
                  </>
                )}

                {/* Pilares de confianza */}
                <div className="pt-5 border-t border-border/60 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                  <div className="flex items-center gap-2.5 rounded-xl border border-border/60 bg-card/80 px-3.5 py-2.5 shadow-sm">
                    <Bus className="w-4 h-4 text-primary shrink-0" />
                    <span className="font-medium text-foreground/85">Unidades confortables</span>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-xl border border-border/60 bg-card/80 px-3.5 py-2.5 shadow-sm">
                    <HeartHandshake className="w-4 h-4 text-primary shrink-0" />
                    <span className="font-medium text-foreground/85">Coordinación en viaje</span>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-xl border border-border/60 bg-card/80 px-3.5 py-2.5 shadow-sm">
                    <CreditCard className="w-4 h-4 text-primary shrink-0" />
                    <span className="font-medium text-foreground/85">Facilidades de pago</span>
                  </div>
                </div>
              </RevealOnScroll>

              <RevealOnScroll delayMs={120} className="lg:col-span-5">
                <div data-vali-hide-target="true" className="relative w-full h-80 sm:h-[420px] lg:h-[520px] rounded-3xl overflow-hidden shadow-xl border border-border/60 bg-card ring-1 ring-black/5 group">
                  {generalSettings?.aboutUsMedia && getDisplayUrl(generalSettings.aboutUsMedia.url) ? (
                    generalSettings.aboutUsMedia.type === "video" ? (
                      <video
                        src={getDisplayUrl(generalSettings.aboutUsMedia.url)}
                        autoPlay
                        loop
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Image
                        src={getDisplayUrl(generalSettings.aboutUsMedia.url)}
                        alt="Sobre Nosotros"
                        className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                        fill
                        loading="eager"
                        sizes="(max-width: 768px) 100vw, 45vw"
                        data-ai-hint="happy travelers"
                      />
                    )
                  ) : (
                    <Image
                      src="/api/assets/travel/about-travelers.jpg"
                      alt="Grupo de viajeros disfrutando un mirador al atardecer"
                      className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                      fill
                      unoptimized
                      loading="eager"
                      sizes="(max-width: 768px) 100vw, 45vw"
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/55 via-black/20 to-transparent pointer-events-none"
                  />
                  <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-2 pointer-events-none">
                    <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-xs font-medium text-white shadow-sm">
                      <span className="w-2 h-2 rounded-full bg-primary shrink-0" />
                      YO TE LLEVO · Comunidad en movimiento
                    </span>
                  </div>
                </div>
              </RevealOnScroll>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}

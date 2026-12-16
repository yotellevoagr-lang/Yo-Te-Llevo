import type { FallbackCarouselImage, Tour } from './types';

export interface HeroCarouselSlide {
  id: string;
  image: string;
  title: string;
  subtitle?: string;
  href?: string;
  ctaLabel?: string;
  isFallback: boolean;
}

export function normalizeFallbackCarouselImages(
  raw?: FallbackCarouselImage[] | null
): FallbackCarouselImage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is FallbackCarouselImage => Boolean(item && typeof item.url === 'string' && item.url.trim().length > 0))
    .map((item, idx) => ({
      id: item.id?.trim() || `fallback-slide-${idx + 1}`,
      url: item.url.trim(),
      title: item.title?.trim() || '',
      subtitle: item.subtitle?.trim() || '',
      linkUrl: item.linkUrl?.trim() || '',
    }));
}

export function resolveHeroCarouselSlides(
  activeTours: Array<Pick<Tour, 'id' | 'destination' | 'backgroundImage'>>,
  fallbackImages?: FallbackCarouselImage[] | null
): HeroCarouselSlide[] {
  const tripSlides: HeroCarouselSlide[] = [];

  for (const tour of activeTours) {
    const img = tour.backgroundImage?.trim();
    if (!img) continue;
    tripSlides.push({
      id: tour.id,
      image: img,
      title: tour.destination,
      href: `/booking/${tour.id}`,
      ctaLabel: 'Ver salida',
      isFallback: false,
    });
  }

  if (tripSlides.length > 0) {
    return tripSlides;
  }

  const normalizedFallbacks = normalizeFallbackCarouselImages(fallbackImages);
  return normalizedFallbacks.map((item, index) => ({
    id: item.id,
    image: item.url,
    title: item.title || `Destino destacado ${index + 1}`,
    subtitle: item.subtitle || undefined,
    href: item.linkUrl || undefined,
    ctaLabel: item.linkUrl ? 'Explorar' : undefined,
    isFallback: true,
  }));
}

export function moveCarouselSlide<T extends { id: string }>(
  items: T[],
  id: string,
  direction: 'up' | 'down'
): T[] {
  const idx = items.findIndex((item) => item.id === id);
  if (idx === -1) return items;
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= items.length) return items;

  const copy = [...items];
  const [moved] = copy.splice(idx, 1);
  copy.splice(targetIdx, 0, moved);
  return copy;
}

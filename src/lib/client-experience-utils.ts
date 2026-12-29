import type { Tour } from './types';

export type ValiMood =
  | 'waving'
  | 'excited'
  | 'curious'
  | 'celebrating'
  | 'helpful'
  | 'watching'
  | 'peeking'
  | 'privacy'
  | 'relieved'
  | 'rolling'
  | 'dizzy'
  | 'sleeping'
  | 'dancing'
  | 'thinking'
  | 'love'
  | 'spin'
  | 'tornado'
  | 'hiding'
  | 'sneaking'
  | 'surprised'
  | 'laughing'
  | 'proud'
  | 'shy'
  | 'shivering'
  | 'grabbing'
  | 'backflip'
  | 'moonwalk'
  | 'confetti'
  | 'superhero_fly'
  | 'juggling'
  | 'karate'
  | 'guitar_solo'
  | 'mate_sip'
  | 'selfie'
  | 'parachute'
  | 'rocket_boost'
  | 'meditate'
  | 'sneeze'
  | 'tango_spin'
  | 'surfing'
  | 'skiing'
  | 'paper_plane'
  | 'map_check'
  | 'salute'
  | 'rofl'
  | 'yawn'
  | 'jump_scare'
  | 'pout'
  | 'applause'
  | 'hiccup'
  | 'umbrella_rain'
  | 'magic_trick'
  | 'ninja_poof'
  | 'skateboard'
  | 'bubbles'
  | 'dj_beat'
  | 'low_battery'
  | 'paparazzi';

export type ValiOutfit =
  | 'default'
  | 'classic'
  | 'explorer'
  | 'beach'
  | 'mountain'
  | 'winter'
  | 'party'
  | 'gaucho'
  | 'pilot'
  | 'argentina'
  | 'spa'
  | 'festive'
  | 'diver'
  | 'chef'
  | 'tango'
  | 'astronaut'
  | 'pirate'
  | 'superhero'
  | 'rockstar'
  | 'detective'
  | 'ninja'
  | 'royalty'
  | 'camping'
  | 'viking'
  | 'wizard'
  | 'gamer'
  | 'soccer'
  | 'artist'
  | 'cowboy'
  | 'mashup'
  | 'admin'
  | 'employee'
  | 'community'
  | 'vote';

export type TravelMoodKey = 'escapada' | 'montana' | 'playa' | 'relax';

export interface TravelMoodOption {
  key: TravelMoodKey;
  label: string;
  tagline: string;
  categoryHint: 'miniturismo' | 'nacional' | 'internacional';
  keywords: string[];
  fallbackHref: string;
  valiReply: string;
}

export interface MascotRouteContext {
  mood: ValiMood;
  greeting: string;
  tip: string;
  primaryCta: {
    label: string;
    href: string;
  };
  secondaryCta: {
    label: string;
    href: string;
  };
}

export interface RouteTransitionMeta {
  sectionLabel: string;
  eyebrow: string;
}

const NON_CLIENT_PREFIXES = ['/admin', '/employee', '/dev', '/coordinator', '/api'];

export function isClientFacingRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return true;
  const normalized = pathname.trim().toLowerCase();
  if (!normalized) return true;
  return !NON_CLIENT_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

export const TRAVEL_MOOD_OPTIONS: TravelMoodOption[] = [
  {
    key: 'escapada',
    label: 'Escapada corta',
    tagline: 'Finde cerca, termas o recital',
    categoryHint: 'miniturismo',
    keywords: ['terma', 'miniturismo', 'escapada', 'finde', 'dia', 'día', 'traslado', 'recital', 'tigre', 'tandil', 'colon', 'colón', 'federacion', 'federación'],
    fallbackHref: '/tours?category=miniturismo',
    valiReply: '¡Amo las escapadas cortas! Armo el bolso liviano y salimos a desconectar sin pedir tantos días.',
  },
  {
    key: 'montana',
    label: 'Montaña y paisajes',
    tagline: 'Patagonia, sierras y norte argentino',
    categoryHint: 'nacional',
    keywords: ['bariloche', 'mendoza', 'salta', 'jujuy', 'cordoba', 'córdoba', 'carlospaz', 'carlos paz', 'merlo', 'patagonia', 'calafate', 'ushuaia', 'cataratas', 'iguazu', 'iguazú', 'norte', 'sierra'],
    fallbackHref: '/tours?category=nacional',
    valiReply: '¡Abrigo listo y cámara en mano! Los paisajes de Argentina en grupo se viven el doble.',
  },
  {
    key: 'playa',
    label: 'Playa y sol',
    tagline: 'Mar, arena blanca y calorcito',
    categoryHint: 'internacional',
    keywords: ['brasil', 'florianopolis', 'florianópolis', 'camboriu', 'camboriú', 'buzios', 'rio', 'río', 'caribe', 'cancun', 'cancún', 'punta', 'playa', 'mar del plata', 'costa', 'gesell', 'pinamar'],
    fallbackHref: '/tours?category=internacional',
    valiReply: '¡Ya metí lentes de sol y protector! Nada le gana a bajar del micro directo a la arena.',
  },
  {
    key: 'relax',
    label: 'Relax y desconexión',
    tagline: 'Todo organizado, cero estrés',
    categoryHint: 'nacional',
    keywords: ['terma', 'relax', 'spa', 'descanso', 'pension', 'pensión', 'hotel', 'all inclusive', 'lago', 'merlo', 'federacion', 'federación', 'cataratas'],
    fallbackHref: '/tours',
    valiReply: 'Vos solo elegí el asiento: traslado, hotel y coordinación van por nuestra cuenta.',
  },
];

export function getMascotContextForPath(pathname: string | null | undefined): MascotRouteContext {
  const path = (pathname || '/').toLowerCase();

  if (path.startsWith('/tours')) {
    return {
      mood: 'curious',
      greeting: '¡Hola! Soy Vali, tu valija viajera.',
      tip: 'Podés filtrar por Miniturismo, Nacional o Internacional, o tocar "¡Sorprendeme!" para que elija un destino por vos.',
      primaryCta: { label: 'Ver promociones y flyers', href: '/flyers' },
      secondaryCta: { label: 'Consultar con el equipo', href: '/contact' },
    };
  }

  if (path.startsWith('/booking')) {
    return {
      mood: 'celebrating',
      greeting: '¡Qué buena elección de destino!',
      tip: 'Completá los datos de los pasajeros y elegí tu punto de embarque. Después coordinamos tu seña por WhatsApp.',
      primaryCta: { label: 'Ver más salidas', href: '/tours' },
      secondaryCta: { label: 'Tengo una duda', href: '/contact' },
    };
  }

  if (path.startsWith('/flyers')) {
    return {
      mood: 'excited',
      greeting: '¡Placas listas para compartir!',
      tip: 'Tocá cualquier flyer para verlo en grande, descargarlo o mandárselo al grupo de amigos por WhatsApp.',
      primaryCta: { label: 'Explorar catálogo completo', href: '/tours' },
      secondaryCta: { label: 'Escribir a la agencia', href: '/contact' },
    };
  }

  if (path.startsWith('/contact')) {
    return {
      mood: 'helpful',
      greeting: '¿Armamos tu próximo viaje juntos?',
      tip: 'Podés pedir que te enviemos la ficha de un viaje directo a tu WhatsApp o escanear el QR de nuestros canales.',
      primaryCta: { label: 'Ver próximas salidas', href: '/tours' },
      secondaryCta: { label: 'Ver flyers vigentes', href: '/flyers' },
    };
  }

  if (path.startsWith('/profile')) {
    return {
      mood: 'celebrating',
      greeting: '¡Tu pasaporte viajero al día!',
      tip: 'Desde acá podés seguir tus reservas, ver tus próximos embarques y acceder a tus beneficios.',
      primaryCta: { label: 'Buscar próximo viaje', href: '/tours' },
      secondaryCta: { label: 'Novedades y flyers', href: '/flyers' },
    };
  }

  return {
    mood: 'waving',
    greeting: '¡Hola! Soy Vali, ya estoy lista para salir.',
    tip: 'Te ayudo a descubrir salidas grupales acompañadas. Tocá "¡Sorprendeme!" o explorá según tus ganas de viajar.',
    primaryCta: { label: 'Explorar todos los viajes', href: '/tours' },
    secondaryCta: { label: 'Ver flyers y promos', href: '/flyers' },
  };
}

export function getRouteTransitionMeta(pathname: string | null | undefined): RouteTransitionMeta {
  const path = (pathname || '/').toLowerCase();
  if (path.startsWith('/tours')) return { eyebrow: 'Catálogo', sectionLabel: 'Próximas salidas' };
  if (path.startsWith('/flyers')) return { eyebrow: 'Galería', sectionLabel: 'Flyers y promociones' };
  if (path.startsWith('/contact')) return { eyebrow: 'Asesoramiento', sectionLabel: 'Contacto directo' };
  if (path.startsWith('/booking')) return { eyebrow: 'Tu reserva', sectionLabel: 'Preparando viaje' };
  if (path.startsWith('/community')) return { eyebrow: 'Comunidad', sectionLabel: 'Viajeros' };
  if (path.startsWith('/raffles')) return { eyebrow: 'Sorteos', sectionLabel: 'Premios viajeros' };
  if (path.startsWith('/profile')) return { eyebrow: 'Mi cuenta', sectionLabel: 'Panel del viajero' };
  return { eyebrow: 'YO TE LLEVO', sectionLabel: 'Inicio' };
}

export function pickRecommendedTourForMood(
  tours: Tour[],
  moodKey: TravelMoodKey | 'surprise',
  excludeTourId?: string | null,
  seedIndex = 0
): Tour | null {
  if (!tours || tours.length === 0) return null;

  const pool =
    excludeTourId && tours.length > 1
      ? tours.filter((t) => t.id !== excludeTourId)
      : tours;

  if (moodKey === 'surprise') {
    const safeIdx = Math.abs(seedIndex) % pool.length;
    return pool[safeIdx] ?? pool[0] ?? null;
  }

  const mood = TRAVEL_MOOD_OPTIONS.find((m) => m.key === moodKey);
  if (!mood) return pool[0] ?? null;

  const scored = pool.map((tour) => {
    let score = 0;
    const haystack = [
      tour.destination || '',
      tour.description || '',
      ...(tour.tags || []),
    ]
      .join(' ')
      .toLowerCase();

    if (tour.category === mood.categoryHint) score += 3;
    for (const kw of mood.keywords) {
      if (haystack.includes(kw)) score += 2;
    }
    if (moodKey === 'escapada' && typeof tour.nights === 'number' && tour.nights <= 2) {
      score += 2;
    }
    if (moodKey === 'relax' && typeof tour.nights === 'number' && tour.nights >= 3) {
      score += 1;
    }
    if (tour.isFeatured) score += 1;
    return { tour, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const topScore = scored[0]?.score ?? 0;
  const topMatches = scored.filter((item) => item.score === topScore);
  const picked = topMatches[Math.abs(seedIndex) % topMatches.length];
  return picked?.tour ?? pool[0] ?? null;
}

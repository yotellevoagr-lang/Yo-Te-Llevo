export type ThemeVariantId =
  | 'light-classic'
  | 'light-blush'
  | 'light-fuchsia'
  | 'light-lavender'
  | 'light-orchid'
  | 'dark-classic'
  | 'dark-rose'
  | 'dark-magenta'
  | 'dark-amethyst'
  | 'dark-plum';

export interface ThemeVariant {
  id: ThemeVariantId;
  mode: 'light' | 'dark';
  nameEs: string;
  nameEn: string;
  descriptionEs: string;
  descriptionEn: string;
  isClassic?: boolean;
  preview: {
    bg: string;
    card: string;
    primary: string;
    secondary: string;
    text: string;
    border: string;
  };
}

export const THEME_VARIANT_STORAGE_KEY = 'ytl-theme-variant';
export const THEME_VARIANT_EVENT = 'ytl-theme-variant-change';

export const THEME_VARIANTS: ThemeVariant[] = [
  {
    id: 'light-classic',
    mode: 'light',
    nameEs: 'Claro Clásico',
    nameEn: 'Classic Light',
    descriptionEs: 'Paleta rosa original de YO TE LLEVO',
    descriptionEn: 'Original bright YO TE LLEVO rose palette',
    isClassic: true,
    preview: {
      bg: '#fdfaf7',
      card: '#ffffff',
      primary: '#e63963',
      secondary: '#faeef1',
      text: '#161c2d',
      border: '#e8e2db',
    },
  },
  {
    id: 'light-blush',
    mode: 'light',
    nameEs: 'Rosa Pastel',
    nameEn: 'Soft Blush',
    descriptionEs: 'Fondo pétalo delicado y rosa frambuesa',
    descriptionEn: 'Delicate petal-pink canvas & berry rose',
    preview: {
      bg: '#fdf5f8',
      card: '#fffcfd',
      primary: '#e92063',
      secondary: '#fadce6',
      text: '#341923',
      border: '#edd4dc',
    },
  },
  {
    id: 'light-fuchsia',
    mode: 'light',
    nameEs: 'Fucsia Vibrante',
    nameEn: 'Vivid Fuchsia',
    descriptionEs: 'Blanco perlado con acentos fucsia intenso',
    descriptionEn: 'Pearly white with vivid magenta-fuchsia',
    preview: {
      bg: '#fcf6fa',
      card: '#ffffff',
      primary: '#df1692',
      secondary: '#f8dcf0',
      text: '#311628',
      border: '#e9d3e1',
    },
  },
  {
    id: 'light-lavender',
    mode: 'light',
    nameEs: 'Lavanda Suave',
    nameEn: 'Soft Lavender',
    descriptionEs: 'Bruma lila clara con morado luminoso',
    descriptionEn: 'Airy lilac mist with luminous violet',
    preview: {
      bg: '#f9f5fd',
      card: '#ffffff',
      primary: '#8c2ddf',
      secondary: '#ecdefa',
      text: '#261834',
      border: '#e0d3ec',
    },
  },
  {
    id: 'light-orchid',
    mode: 'light',
    nameEs: 'Orquídea Real',
    nameEn: 'Royal Orchid',
    descriptionEs: 'Tonos orquídea y púrpura elegante',
    descriptionEn: 'Warm orchid canvas & refined purple',
    preview: {
      bg: '#fbf6fc',
      card: '#fefcfe',
      primary: '#a626ba',
      secondary: '#f2dff6',
      text: '#2f1632',
      border: '#e5d3e8',
    },
  },
  {
    id: 'dark-classic',
    mode: 'dark',
    nameEs: 'Oscuro Clásico',
    nameEn: 'Classic Dark',
    descriptionEs: 'Modo nocturno original de YO TE LLEVO',
    descriptionEn: 'Original YO TE LLEVO dark mode',
    isClassic: true,
    preview: {
      bg: '#0d1017',
      card: '#141923',
      primary: '#eb4c73',
      secondary: '#202634',
      text: '#f1f5f9',
      border: '#252c3b',
    },
  },
  {
    id: 'dark-rose',
    mode: 'dark',
    nameEs: 'Rosa Nocturno',
    nameEn: 'Midnight Rose',
    descriptionEs: 'Borgoña oscuro con destellos rosa vivo',
    descriptionEn: 'Deep burgundy dark with glowing rose',
    preview: {
      bg: '#190d11',
      card: '#25151a',
      primary: '#f24a7d',
      secondary: '#382128',
      text: '#f7eef1',
      border: '#422830',
    },
  },
  {
    id: 'dark-magenta',
    mode: 'dark',
    nameEs: 'Terciopelo Fucsia',
    nameEn: 'Velvet Magenta',
    descriptionEs: 'Vino aterciopelado y fucsia radiante',
    descriptionEn: 'Velvety dark wine & radiant fuchsia',
    preview: {
      bg: '#190d15',
      card: '#261520',
      primary: '#f042b0',
      secondary: '#3a2232',
      text: '#f7eef4',
      border: '#44293b',
    },
  },
  {
    id: 'dark-amethyst',
    mode: 'dark',
    nameEs: 'Amatista Oscura',
    nameEn: 'Dark Amethyst',
    descriptionEs: 'Noche morada profunda y brillo amatista',
    descriptionEn: 'Deep royal purple & amethyst glow',
    preview: {
      bg: '#130c1a',
      card: '#1e1428',
      primary: '#ad5ef2',
      secondary: '#2f213d',
      text: '#f3eef9',
      border: '#39294a',
    },
  },
  {
    id: 'dark-plum',
    mode: 'dark',
    nameEs: 'Ciruela OLED',
    nameEn: 'Plum OLED',
    descriptionEs: 'Negro puro con morado orquídea brillante',
    descriptionEn: 'True black OLED with bright orchid violet',
    preview: {
      bg: '#000000',
      card: '#130d14',
      primary: '#dd58ee',
      secondary: '#271a29',
      text: '#f9f4f9',
      border: '#352437',
    },
  },
];

export const LIGHT_VARIANTS = THEME_VARIANTS.filter((v) => v.mode === 'light');
export const DARK_VARIANTS = THEME_VARIANTS.filter((v) => v.mode === 'dark');

export function isValidThemeVariant(value: unknown): value is ThemeVariantId {
  return typeof value === 'string' && THEME_VARIANTS.some((v) => v.id === value);
}

export function getThemeVariantById(id: string | null | undefined): ThemeVariant | undefined {
  if (!id) return undefined;
  return THEME_VARIANTS.find((v) => v.id === id);
}

export function getDataThemeAttributeValue(variantId: ThemeVariantId): string | null {
  const variant = getThemeVariantById(variantId);
  if (!variant || variant.isClassic) {
    return null;
  }
  return variant.id;
}

export function resolveFallbackVariantForMode(mode: string | undefined): ThemeVariantId {
  return mode === 'dark' ? 'dark-classic' : 'light-classic';
}

export function getSavedThemeVariant(): ThemeVariantId | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(THEME_VARIANT_STORAGE_KEY);
    return isValidThemeVariant(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function applyThemeVariantToDom(variantId: ThemeVariantId): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const attr = getDataThemeAttributeValue(variantId);
  if (attr) {
    root.setAttribute('data-theme-variant', attr);
  } else {
    root.removeAttribute('data-theme-variant');
  }
}

export function selectThemeVariant(
  variantId: ThemeVariantId,
  setTheme: (theme: string) => void
): ThemeVariant | undefined {
  const variant = getThemeVariantById(variantId);
  if (!variant) return undefined;

  applyThemeVariantToDom(variant.id);
  setTheme(variant.mode);

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(THEME_VARIANT_STORAGE_KEY, variant.id);
      window.dispatchEvent(new CustomEvent(THEME_VARIANT_EVENT, { detail: variant.id }));
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }
  return variant;
}

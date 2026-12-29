import type { ValiOutfit } from "./client-experience-utils";
import type { ValiItineraryStop, ValiPackingItem } from "./vali-stage2-utils";

export type ValiStampId =
  | "first-chat"
  | "packing-pro"
  | "widget-collector"
  | "destination-scout"
  | "vali-bestie"
  | "smart-planner"
  | "joke-lover"
  | "quiz-master"
  | "hide-seeker"
  | "letter-catcher"
  | "hide-master"
  | "rps-champion"
  | "letter-guardian";

export type ValiWardrobeChoice = "auto" | ValiOutfit;

export interface ValiStampDefinition {
  id: ValiStampId;
  title: string;
  description: string;
  xp: number;
  icon: "sparkles" | "luggage" | "pin" | "compass" | "heart" | "share";
  secret?: boolean;
}

export interface ValiWardrobeOption {
  id: ValiWardrobeChoice;
  label: string;
  minXp: number;
}

export interface ValiPassportState {
  unlockedStamps: ValiStampId[];
  wardrobeChoice: ValiWardrobeChoice;
  updatedAt?: string;
}

export interface ValiLevelSummary {
  level: number;
  title: string;
  xp: number;
  nextLevelXp: number | null;
  progressPct: number;
  unlockedCount: number;
  totalStamps: number;
}

export const VALI_PASSPORT_STORAGE_KEY = "ytl_vali_passport_v1";
export const VALI_PASSPORT_UPDATED_EVENT = "ytl-vali-passport-updated";

export const VALI_STAMPS_CATALOG: readonly ValiStampDefinition[] = [
  {
    id: "first-chat",
    title: "Primer Saludo",
    description: "Iniciaste una charla con Vali",
    xp: 20,
    icon: "sparkles",
  },
  {
    id: "packing-pro",
    title: "Valija Lista",
    description: "Armaste o tildaste tu checklist de viaje",
    xp: 25,
    icon: "luggage",
  },
  {
    id: "widget-collector",
    title: "Inicio a Medida",
    description: "Fijaste un widget en tu pantalla de inicio",
    xp: 25,
    icon: "pin",
  },
  {
    id: "destination-scout",
    title: "Explorador",
    description: "Consultaste destinos, clima o salidas",
    xp: 20,
    icon: "compass",
  },
  {
    id: "vali-bestie",
    title: "Amigo de Vali",
    description: "Le hiciste cosquillas a Vali 3 veces",
    xp: 30,
    icon: "heart",
  },
  {
    id: "smart-planner",
    title: "Planificador Pro",
    description: "Compartiste un plan o simulaste cuotas",
    xp: 30,
    icon: "share",
  },
  {
    id: "joke-lover",
    title: "Buen Humor",
    description: "Te reíste con un chiste de Vali",
    xp: 25,
    icon: "sparkles",
  },
  {
    id: "quiz-master",
    title: "Maestro del Quiz",
    description: "Completaste el Quiz Viajero de Vali",
    xp: 25,
    icon: "compass",
  },
  {
    id: "hide-seeker",
    title: "¡Te Encontré!",
    description: "Encontraste y llamaste a Vali escondida",
    xp: 25,
    icon: "heart",
  },
  {
    id: "letter-catcher",
    title: "Guardia de Letras",
    description: "Atrapaste a Vali guardando el título del inicio",
    xp: 25,
    icon: "sparkles",
  },
  {
    id: "hide-master",
    title: "Detective Maestro",
    description: "Logro secreto: encontraste a Vali escondida 3 veces",
    xp: 40,
    icon: "compass",
    secret: true,
  },
  {
    id: "rps-champion",
    title: "Campeón de Piedra, Papel o Tijera",
    description: "Logro secreto: le ganaste 3 veces a Vali",
    xp: 40,
    icon: "sparkles",
    secret: true,
  },
  {
    id: "letter-guardian",
    title: "Rescatista del Título",
    description: "Logro secreto: recuperaste las letras robadas del inicio",
    xp: 35,
    icon: "heart",
    secret: true,
  },
] as const;

// 5 trajes gratis para cualquiera (incluidos visitantes sin cuenta) + 22 desbloqueables por XP (Admin: todos abiertos)
export const VALI_WARDROBE_OPTIONS: readonly ValiWardrobeOption[] = [
  { id: "auto", label: "Automático", minXp: 0 },
  { id: "classic", label: "Clásica", minXp: 0 },
  { id: "beach", label: "Playera", minXp: 0 },
  { id: "winter", label: "Invierno", minXp: 0 },
  { id: "argentina", label: "Selección", minXp: 0 },
  { id: "explorer", label: "Exploradora", minXp: 0 },
  { id: "party", label: "Fiesta VIP", minXp: 20 },
  { id: "gaucho", label: "Gaucho", minXp: 25 },
  { id: "pilot", label: "Capitán", minXp: 35 },
  { id: "spa", label: "Termas", minXp: 45 },
  { id: "festive", label: "Fiestas", minXp: 55 },
  { id: "diver", label: "Buzo", minXp: 65 },
  { id: "chef", label: "Chef", minXp: 75 },
  { id: "tango", label: "Tango", minXp: 85 },
  { id: "camping", label: "Campamento", minXp: 95 },
  { id: "cowboy", label: "Vaquero", minXp: 105 },
  { id: "soccer", label: "Futbolera", minXp: 115 },
  { id: "artist", label: "Artista", minXp: 125 },
  { id: "detective", label: "Detective", minXp: 135 },
  { id: "rockstar", label: "Rockstar", minXp: 145 },
  { id: "gamer", label: "Gamer", minXp: 155 },
  { id: "pirate", label: "Pirata", minXp: 165 },
  { id: "ninja", label: "Ninja", minXp: 175 },
  { id: "viking", label: "Vikingo", minXp: 185 },
  { id: "wizard", label: "Maga", minXp: 195 },
  { id: "superhero", label: "Superheroína", minXp: 205 },
  { id: "astronaut", label: "Astronauta", minXp: 215 },
  { id: "royalty", label: "Realeza", minXp: 230 },
] as const;

const VALID_STAMP_IDS = new Set<ValiStampId>(VALI_STAMPS_CATALOG.map((s) => s.id));
const VALID_WARDROBE_CHOICES = new Set<ValiWardrobeChoice>([
  ...VALI_WARDROBE_OPTIONS.map((o) => o.id),
  "mashup",
]);

const LEVEL_TIERS = [
  { level: 1, title: "Viajero Curioso", minXp: 0 },
  { level: 2, title: "Explorador", minXp: 45 },
  { level: 3, title: "Aventurero Pro", minXp: 95 },
  { level: 4, title: "Coleccionista de Looks", minXp: 150 },
  { level: 5, title: "Embajador Yo Te Llevo", minXp: 210 },
] as const;

export function normalizeValiPassport(raw: unknown): ValiPassportState {
  if (!raw || typeof raw !== "object") {
    return { unlockedStamps: [], wardrobeChoice: "auto" };
  }
  const obj = raw as Partial<ValiPassportState>;
  const seen = new Set<ValiStampId>();
  const unlockedStamps: ValiStampId[] = [];
  if (Array.isArray(obj.unlockedStamps)) {
    for (const id of obj.unlockedStamps) {
      if (typeof id === "string" && VALID_STAMP_IDS.has(id as ValiStampId) && !seen.has(id as ValiStampId)) {
        seen.add(id as ValiStampId);
        unlockedStamps.push(id as ValiStampId);
      }
    }
  }
  const wardrobeChoice: ValiWardrobeChoice =
    typeof obj.wardrobeChoice === "string" &&
    VALID_WARDROBE_CHOICES.has(obj.wardrobeChoice as ValiWardrobeChoice)
      ? (obj.wardrobeChoice as ValiWardrobeChoice)
      : "auto";
  return {
    unlockedStamps,
    wardrobeChoice,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : undefined,
  };
}

export function computeValiLevelSummary(state: ValiPassportState): ValiLevelSummary {
  const xp = state.unlockedStamps.reduce((sum, id) => {
    const def = VALI_STAMPS_CATALOG.find((s) => s.id === id);
    return sum + (def?.xp ?? 0);
  }, 0);

  let currentTierIdx = 0;
  for (let i = 0; i < LEVEL_TIERS.length; i++) {
    if (xp >= LEVEL_TIERS[i].minXp) {
      currentTierIdx = i;
    }
  }

  const currentTier = LEVEL_TIERS[currentTierIdx];
  const nextTier = LEVEL_TIERS[currentTierIdx + 1] ?? null;

  const progressPct = nextTier
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            ((xp - currentTier.minXp) / Math.max(1, nextTier.minXp - currentTier.minXp)) *
              100
          )
        )
      )
    : 100;

  return {
    level: currentTier.level,
    title: currentTier.title,
    xp,
    nextLevelXp: nextTier ? nextTier.minXp : null,
    progressPct,
    unlockedCount: state.unlockedStamps.length,
    totalStamps: VALI_STAMPS_CATALOG.length,
  };
}

export function unlockStampInState(
  state: ValiPassportState,
  stampId: ValiStampId
): { next: ValiPassportState; newlyUnlocked: ValiStampDefinition | null } {
  if (!VALID_STAMP_IDS.has(stampId) || state.unlockedStamps.includes(stampId)) {
    return { next: state, newlyUnlocked: null };
  }
  const def = VALI_STAMPS_CATALOG.find((s) => s.id === stampId) ?? null;
  return {
    next: {
      ...state,
      unlockedStamps: [...state.unlockedStamps, stampId],
      updatedAt: new Date().toISOString(),
    },
    newlyUnlocked: def,
  };
}

export interface ValiUnlockOptions {
  /** Signed-in status. Guests (false) can only use the 5 starter free outfits (minXp === 0). */
  isAuthenticated?: boolean;
  /** Admins (true) unlock every single outfit automatically with zero XP requirement. */
  isAdmin?: boolean;
}

export function isWardrobeOptionUnlocked(
  choice: ValiWardrobeChoice,
  xp: number,
  options?: ValiUnlockOptions
): boolean {
  if (choice === "mashup") return true;
  if (options?.isAdmin === true) return true;
  const opt = VALI_WARDROBE_OPTIONS.find((o) => o.id === choice);
  if (!opt) return false;
  if (opt.minXp === 0) return true;
  if (options?.isAuthenticated === false) return false;
  return xp >= opt.minXp;
}

export function resolveEffectiveValiOutfit(params: {
  autoOutfit: ValiOutfit;
  wardrobeChoice: ValiWardrobeChoice;
  xp: number;
  isStaffPanel: boolean;
  isAuthenticated?: boolean;
  isAdmin?: boolean;
}): ValiOutfit {
  if (params.wardrobeChoice === "mashup") {
    return "mashup";
  }
  if (params.wardrobeChoice === "auto") {
    return params.autoOutfit;
  }
  if (
    !isWardrobeOptionUnlocked(params.wardrobeChoice, params.xp, {
      isAuthenticated: params.isAuthenticated,
      isAdmin: params.isAdmin,
    })
  ) {
    return params.autoOutfit;
  }
  return params.wardrobeChoice;
}

export function formatPackingListForShare(
  items: ValiPackingItem[],
  checkedMap?: Record<string, boolean>,
  msgPrefix?: string
): string {
  const header = "🧳 Checklist de valija armada con Vali · YO TE LLEVO";
  const lines = items.map((item) => {
    const key = msgPrefix ? `${msgPrefix}:${item.id}` : item.id;
    const done = Boolean(checkedMap?.[key]);
    return `${done ? "✅" : "⬜"} ${item.label}`;
  });
  return [header, "", ...lines, "", "Planificá tu próximo viaje en YO TE LLEVO."].join("\n");
}

export function formatItineraryForShare(stops: ValiItineraryStop[]): string {
  const header = "🗺️ Mini-itinerario sugerido por Vali · YO TE LLEVO";
  const lines = stops.map((s) => `• ${s.day} — ${s.title}: ${s.detail}`);
  return [header, "", ...lines, "", "Consultá fechas y cuotas en YO TE LLEVO."].join("\n");
}

export function loadValiPassport(): ValiPassportState {
  if (typeof window === "undefined") {
    return { unlockedStamps: [], wardrobeChoice: "auto" };
  }
  try {
    const raw = localStorage.getItem(VALI_PASSPORT_STORAGE_KEY);
    if (!raw) return { unlockedStamps: [], wardrobeChoice: "auto" };
    return normalizeValiPassport(JSON.parse(raw));
  } catch {
    return { unlockedStamps: [], wardrobeChoice: "auto" };
  }
}

export function saveValiPassport(state: ValiPassportState): ValiPassportState {
  const clean = normalizeValiPassport(state);
  if (typeof window === "undefined") return clean;
  try {
    localStorage.setItem(VALI_PASSPORT_STORAGE_KEY, JSON.stringify(clean));
    window.dispatchEvent(new CustomEvent(VALI_PASSPORT_UPDATED_EVENT, { detail: clean }));
  } catch {
    // ignore storage errors
  }
  return clean;
}

export function unlockValiPassportStamp(
  stampId: ValiStampId
): { state: ValiPassportState; newlyUnlocked: ValiStampDefinition | null } {
  const current = loadValiPassport();
  const { next, newlyUnlocked } = unlockStampInState(current, stampId);
  if (newlyUnlocked) {
    saveValiPassport(next);
  }
  return { state: next, newlyUnlocked };
}

export function setValiWardrobePreference(
  choice: ValiWardrobeChoice,
  options?: ValiUnlockOptions
): ValiPassportState {
  const current = loadValiPassport();
  const summary = computeValiLevelSummary(current);
  if (!isWardrobeOptionUnlocked(choice, summary.xp, options)) {
    return current;
  }
  return saveValiPassport({
    ...current,
    wardrobeChoice: choice,
    updatedAt: new Date().toISOString(),
  });
}

// --- Secret Achievements / Easter Eggs (Vali #5) ---

export const VALI_SECRETS_STORAGE_KEY = "ytl_vali_secrets_v1";

export type ValiSecretProgressKey = "hideFound" | "rpsWins" | "lettersRecovered";

export interface ValiSecretProgress {
  hideFound: number;
  rpsWins: number;
  lettersRecovered: number;
}

const DEFAULT_SECRET_PROGRESS: ValiSecretProgress = {
  hideFound: 0,
  rpsWins: 0,
  lettersRecovered: 0,
};

const SECRET_THRESHOLDS: Record<ValiSecretProgressKey, { target: number; stampId: ValiStampId }> = {
  hideFound: { target: 3, stampId: "hide-master" },
  rpsWins: { target: 3, stampId: "rps-champion" },
  lettersRecovered: { target: 1, stampId: "letter-guardian" },
};

export function normalizeValiSecretProgress(raw: unknown): ValiSecretProgress {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SECRET_PROGRESS };
  const obj = raw as Partial<ValiSecretProgress>;
  return {
    hideFound: Math.max(0, Math.floor(Number(obj.hideFound) || 0)),
    rpsWins: Math.max(0, Math.floor(Number(obj.rpsWins) || 0)),
    lettersRecovered: Math.max(0, Math.floor(Number(obj.lettersRecovered) || 0)),
  };
}

export function incrementValiSecretProgressState(
  current: ValiSecretProgress,
  key: ValiSecretProgressKey
): { next: ValiSecretProgress; count: number; targetStampId?: ValiStampId } {
  const clean = normalizeValiSecretProgress(current);
  const nextCount = clean[key] + 1;
  const next: ValiSecretProgress = { ...clean, [key]: nextCount };
  const threshold = SECRET_THRESHOLDS[key];
  return {
    next,
    count: nextCount,
    targetStampId: nextCount >= threshold.target ? threshold.stampId : undefined,
  };
}

export function loadValiSecretProgress(): ValiSecretProgress {
  if (typeof window === "undefined") return { ...DEFAULT_SECRET_PROGRESS };
  try {
    const raw = localStorage.getItem(VALI_SECRETS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SECRET_PROGRESS };
    return normalizeValiSecretProgress(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SECRET_PROGRESS };
  }
}

export function recordValiSecretProgress(key: ValiSecretProgressKey): {
  count: number;
  unlockedStampId?: ValiStampId;
  newlyUnlocked: ValiStampDefinition | null;
} {
  const current = loadValiSecretProgress();
  const { next, count, targetStampId } = incrementValiSecretProgressState(current, key);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(VALI_SECRETS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  if (!targetStampId) {
    return { count, newlyUnlocked: null };
  }
  const { newlyUnlocked } = unlockValiPassportStamp(targetStampId);
  return {
    count,
    unlockedStampId: newlyUnlocked ? targetStampId : undefined,
    newlyUnlocked,
  };
}


import type { ValiOutfit } from "./client-experience-utils";
import type { ValiItineraryStop, ValiPackingItem } from "./vali-stage2-utils";

export type ValiStampId =
  | "first-chat"
  | "packing-pro"
  | "widget-collector"
  | "destination-scout"
  | "vali-bestie"
  | "smart-planner";

export type ValiWardrobeChoice = "auto" | ValiOutfit;

export interface ValiStampDefinition {
  id: ValiStampId;
  title: string;
  description: string;
  xp: number;
  icon: "sparkles" | "luggage" | "pin" | "compass" | "heart" | "share";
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
] as const;

export const VALI_WARDROBE_OPTIONS: readonly ValiWardrobeOption[] = [
  { id: "auto", label: "Automático", minXp: 0 },
  { id: "classic", label: "Clásica", minXp: 0 },
  { id: "explorer", label: "Exploradora", minXp: 0 },
  { id: "beach", label: "Playera", minXp: 0 },
  { id: "winter", label: "Invierno", minXp: 0 },
  { id: "party", label: "Fiesta VIP", minXp: 0 },
  { id: "gaucho", label: "Gaucho", minXp: 0 },
  { id: "pilot", label: "Capitán", minXp: 0 },
  { id: "argentina", label: "Selección", minXp: 0 },
  { id: "spa", label: "Termas", minXp: 0 },
  { id: "festive", label: "Fiestas", minXp: 0 },
  { id: "diver", label: "Buzo", minXp: 0 },
  { id: "chef", label: "Chef", minXp: 0 },
] as const;

const VALID_STAMP_IDS = new Set<ValiStampId>(VALI_STAMPS_CATALOG.map((s) => s.id));
const VALID_WARDROBE_CHOICES = new Set<ValiWardrobeChoice>(
  VALI_WARDROBE_OPTIONS.map((o) => o.id)
);

const LEVEL_TIERS = [
  { level: 1, title: "Viajero Curioso", minXp: 0 },
  { level: 2, title: "Explorador", minXp: 45 },
  { level: 3, title: "Aventurero Pro", minXp: 90 },
  { level: 4, title: "Embajador Yo Te Llevo", minXp: 135 },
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

export function isWardrobeOptionUnlocked(
  choice: ValiWardrobeChoice,
  xp: number
): boolean {
  const opt = VALI_WARDROBE_OPTIONS.find((o) => o.id === choice);
  if (!opt) return false;
  return xp >= opt.minXp;
}

export function resolveEffectiveValiOutfit(params: {
  autoOutfit: ValiOutfit;
  wardrobeChoice: ValiWardrobeChoice;
  xp: number;
  isStaffPanel: boolean;
}): ValiOutfit {
  if (params.wardrobeChoice === "auto") {
    return params.autoOutfit;
  }
  if (!isWardrobeOptionUnlocked(params.wardrobeChoice, params.xp)) {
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
  choice: ValiWardrobeChoice
): ValiPassportState {
  const current = loadValiPassport();
  const summary = computeValiLevelSummary(current);
  if (!isWardrobeOptionUnlocked(choice, summary.xp)) {
    return current;
  }
  return saveValiPassport({
    ...current,
    wardrobeChoice: choice,
    updatedAt: new Date().toISOString(),
  });
}

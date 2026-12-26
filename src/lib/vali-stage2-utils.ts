import type { HomeWidgetId } from "./home-widgets-store";

export type ValiTravelStyle = "playa" | "montana" | "escapada" | "termas" | "ciudad";

export interface ValiTravelerMemory {
  preferredStyle?: ValiTravelStyle;
  passengers?: number;
  budgetArs?: number;
  preferredMonth?: string;
  departureCity?: string;
  updatedAt?: string;
}

export interface ValiPackingItem {
  id: string;
  label: string;
  category: "documentos" | "ropa" | "esenciales";
}

export interface ValiItineraryStop {
  day: string;
  title: string;
  detail: string;
}

export const VALI_MEMORY_STORAGE_KEY = "ytl_vali_traveler_memory_v1";

const MONTHS_RE =
  /\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|verano|invierno|semana santa|feriado)\b/i;

/**
 * Pure extractor: detects natural Argentine Spanish travel preferences mentioned in chat
 * (style, party size, budget cap, travel month/season) so Vali remembers context across sessions.
 */
export function extractMemoryPreferencesFromMessage(
  text: string,
  current: ValiTravelerMemory = {}
): ValiTravelerMemory {
  const clean = (text || "").trim();
  if (!clean) return current;
  const lower = clean.toLowerCase();

  let changed = false;
  const next: ValiTravelerMemory = { ...current };

  // 1. Travel style
  if (/\b(playa|mar|brasil|caribe|arena|calor)\b/.test(lower)) {
    next.preferredStyle = "playa";
    changed = true;
  } else if (/\b(monta[ñn]a|patagonia|bariloche|nieve|sierras|mendoza|salta|jujuy)\b/.test(lower)) {
    next.preferredStyle = "montana";
    changed = true;
  } else if (/\b(termas|federaci[oó]n|relax|spa)\b/.test(lower)) {
    next.preferredStyle = "termas";
    changed = true;
  } else if (/\b(escapada|finde|fin de semana|miniturismo|recital|corto)\b/.test(lower)) {
    next.preferredStyle = "escapada";
    changed = true;
  }

  // 2. Party size (e.g. "somos 4", "para 2 personas", "3 pasajeros", "en pareja", "viajo solo")
  const paxMatch = lower.match(/\b(?:somos|para|con|viajamos)\s+(\d{1,2})\b|\b(\d{1,2})\s+(?:personas?|pasajeros?|pax|lugares?)\b/);
  if (paxMatch) {
    const n = Number(paxMatch[1] || paxMatch[2]);
    if (n >= 1 && n <= 12) {
      next.passengers = n;
      changed = true;
    }
  } else if (/\b(en pareja|con mi pareja|los dos|para dos)\b/.test(lower)) {
    next.passengers = 2;
    changed = true;
  } else if (/\b(viajo solo|viajo sola|para uno|para una)\b/.test(lower)) {
    next.passengers = 1;
    changed = true;
  }

  // 3. Budget in ARS (e.g. "$150.000", "200000 pesos", "hasta 120 mil", "presupuesto de 180k")
  const kMatch = lower.match(/\b(\d{2,4})\s*(?:mil|k)\b/);
  const fullMatch = lower.match(/\$\s*(\d{2,3}(?:[.\s]\d{3})+|\d{5,7})\b|\b(\d{5,7})\s*(?:pesos|ars)\b/);
  if (kMatch) {
    const val = Number(kMatch[1]) * 1000;
    if (val >= 20_000 && val <= 20_000_000) {
      next.budgetArs = val;
      changed = true;
    }
  } else if (fullMatch) {
    const digits = (fullMatch[1] || fullMatch[2] || "").replace(/[^\d]/g, "");
    const val = Number(digits);
    if (val >= 20_000 && val <= 20_000_000) {
      next.budgetArs = val;
      changed = true;
    }
  }

  // 4. Preferred month or season
  const monthMatch = lower.match(MONTHS_RE);
  if (monthMatch) {
    const rawMonth = monthMatch[1];
    next.preferredMonth = rawMonth.charAt(0).toUpperCase() + rawMonth.slice(1);
    changed = true;
  }

  if (changed) {
    next.updatedAt = new Date().toISOString();
  }
  return next;
}

export function buildValiMemorySummary(memory: ValiTravelerMemory | null | undefined): string[] {
  if (!memory) return [];
  const chips: string[] = [];
  if (memory.preferredStyle) {
    const labels: Record<ValiTravelStyle, string> = {
      playa: "Estilo: Playa y sol",
      montana: "Estilo: Montaña y paisajes",
      escapada: "Estilo: Escapada corta",
      termas: "Estilo: Termas y relax",
      ciudad: "Estilo: Ciudad y cultura",
    };
    chips.push(labels[memory.preferredStyle]);
  }
  if (memory.passengers) {
    chips.push(`${memory.passengers} ${memory.passengers === 1 ? "pasajero" : "pasajeros"}`);
  }
  if (memory.budgetArs) {
    chips.push(`Hasta $${memory.budgetArs.toLocaleString("es-AR")}`);
  }
  if (memory.preferredMonth) {
    chips.push(`Fecha: ${memory.preferredMonth}`);
  }
  return chips;
}

export function loadValiTravelerMemory(): ValiTravelerMemory {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(VALI_MEMORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as ValiTravelerMemory) : {};
  } catch {
    return {};
  }
}

export function saveValiTravelerMemory(memory: ValiTravelerMemory): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(VALI_MEMORY_STORAGE_KEY, JSON.stringify(memory));
  } catch {
    // ignore private storage restrictions
  }
}

export function clearValiTravelerMemory(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(VALI_MEMORY_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Generates an instant, zero-latency fallback packing checklist if AI is unavailable or offline.
 */
export function buildLocalPackingChecklist(query: string): ValiPackingItem[] {
  const lower = (query || "").toLowerCase();
  const base: ValiPackingItem[] = [
    { id: "dni", label: "DNI físico vigente (obligatorio para embarcar)", category: "documentos" },
    { id: "qr", label: "Pase QR descargado en el celular desde Mis Viajes", category: "documentos" },
    { id: "bus-layer", label: "Abrigo liviano + almohadilla para el micro", category: "esenciales" },
    { id: "charger", label: "Cargador de celular y batería portátil", category: "esenciales" },
  ];

  if (/\b(playa|mar|brasil|verano|calor|agua|termas)\b/.test(lower)) {
    return [
      ...base,
      { id: "swim", label: "Malla / traje de baño y ojotas", category: "ropa" },
      { id: "sun", label: "Protector solar, gorra y lentes de sol", category: "esenciales" },
      { id: "towel", label: "Toalla de secado rápido y bolsa para ropa húmeda", category: "ropa" },
    ];
  }
  if (/\b(bariloche|patagonia|nieve|invierno|monta[ñn]a|mendoza|salta)\b/.test(lower)) {
    return [
      ...base,
      { id: "thermal", label: "Campera abrigada, buzo polar y remeras térmicas", category: "ropa" },
      { id: "boots", label: "Calzado cómodo impermeable y medias extra", category: "ropa" },
      { id: "lip", label: "Protector labial y crema hidratante para el frío", category: "esenciales" },
    ];
  }
  return [
    ...base,
    { id: "shoes", label: "Zapatillas cómodas para caminatas y excursiones", category: "ropa" },
    { id: "rain", label: "Piloto liviano o campera rompeviento", category: "ropa" },
    { id: "bottle", label: "Botella reutilizable para hidratarte en paseos", category: "esenciales" },
  ];
}

export function detectWidgetPinIntent(text: string): HomeWidgetId | null {
  const lower = (text || "").toLowerCase();
  if (!/(fijar|poner|agregar|anclar|widget|inicio)/.test(lower)) return null;
  if (/(clima|tiempo|lluvia|temperatura)/.test(lower)) return "weather";
  if (/(cuota|se[ñn]a|cotiz|precio)/.test(lower)) return "quote";
  if (/(salida|cuenta regresiva|falta|proximo|pr[oó]ximo)/.test(lower)) return "countdown";
  if (/(vali|tip|consejo)/.test(lower)) return "vali-spark";
  return null;
}

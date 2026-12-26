export type HomeWidgetId = "countdown" | "weather" | "quote" | "vali-spark";

export interface HomeWidgetMeta {
  id: HomeWidgetId;
  title: string;
  shortLabel: string;
  description: string;
}

export const HOME_WIDGET_CATALOG: readonly HomeWidgetMeta[] = [
  {
    id: "countdown",
    title: "Próxima Salida",
    shortLabel: "Salidas",
    description: "Cuenta regresiva en vivo hacia el próximo viaje grupal.",
  },
  {
    id: "weather",
    title: "Clima en Vivo",
    shortLabel: "Clima",
    description: "Temperatura real del destino y consejo de valija de Vali.",
  },
  {
    id: "quote",
    title: "Cotizador Express",
    shortLabel: "Cuotas",
    description: "Calculá seña del 30% y cuotas para tu grupo al instante.",
  },
  {
    id: "vali-spark",
    title: "Vali Diario",
    shortLabel: "Vali",
    description: "Tip viajero del día y destino sorpresa elegido por Vali.",
  },
] as const;

export const VALID_HOME_WIDGET_IDS = new Set<HomeWidgetId>([
  "countdown",
  "weather",
  "quote",
  "vali-spark",
]);

export const HOME_WIDGETS_STORAGE_KEY = "ytl_pinned_home_widgets_v1";
export const HOME_WIDGETS_UPDATED_EVENT = "ytl-home-widgets-updated";
export const OPEN_MOBILE_WIDGETS_EVENT = "ytl-open-mobile-widgets";

export function normalizePinnedWidgets(raw: unknown): HomeWidgetId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<HomeWidgetId>();
  const out: HomeWidgetId[] = [];
  for (const item of raw) {
    if (
      typeof item === "string" &&
      VALID_HOME_WIDGET_IDS.has(item as HomeWidgetId) &&
      !seen.has(item as HomeWidgetId)
    ) {
      seen.add(item as HomeWidgetId);
      out.push(item as HomeWidgetId);
    }
  }
  return out;
}

export function togglePinnedWidgetList(
  current: HomeWidgetId[],
  id: HomeWidgetId
): HomeWidgetId[] {
  if (!VALID_HOME_WIDGET_IDS.has(id)) return current;
  if (current.includes(id)) {
    return current.filter((w) => w !== id);
  }
  return [...current, id];
}

export function pinWidgetInList(
  current: HomeWidgetId[],
  id: HomeWidgetId
): HomeWidgetId[] {
  if (!VALID_HOME_WIDGET_IDS.has(id)) return current;
  if (current.includes(id)) return current;
  return [...current, id];
}

export function reorderPinnedWidgetList(
  current: HomeWidgetId[],
  id: HomeWidgetId,
  direction: "up" | "down"
): HomeWidgetId[] {
  const idx = current.indexOf(id);
  if (idx === -1) return current;
  const targetIdx = direction === "up" ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= current.length) return current;
  const next = [...current];
  const [moved] = next.splice(idx, 1);
  next.splice(targetIdx, 0, moved);
  return next;
}

export function loadPinnedHomeWidgets(): HomeWidgetId[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(HOME_WIDGETS_STORAGE_KEY);
    if (!raw) return [];
    return normalizePinnedWidgets(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function savePinnedHomeWidgets(list: HomeWidgetId[]): HomeWidgetId[] {
  const clean = normalizePinnedWidgets(list);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(HOME_WIDGETS_STORAGE_KEY, JSON.stringify(clean));
      window.dispatchEvent(
        new CustomEvent(HOME_WIDGETS_UPDATED_EVENT, { detail: clean })
      );
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export function togglePinnedHomeWidget(id: HomeWidgetId): HomeWidgetId[] {
  return savePinnedHomeWidgets(
    togglePinnedWidgetList(loadPinnedHomeWidgets(), id)
  );
}

export function pinHomeWidget(id: HomeWidgetId): HomeWidgetId[] {
  return savePinnedHomeWidgets(pinWidgetInList(loadPinnedHomeWidgets(), id));
}

export function openMobileWidgetsPicker(tab?: HomeWidgetId) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(OPEN_MOBILE_WIDGETS_EVENT, { detail: { tab } })
  );
}

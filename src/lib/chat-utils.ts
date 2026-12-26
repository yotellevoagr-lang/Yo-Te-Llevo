export interface IncomingChatMessage {
  role: string;
  content: string;
}

export interface GeminiContentTurn {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

export type ChatActionType =
  | 'none'
  | 'showTours'
  | 'showContact'
  | 'showComparison'
  | 'showWeather'
  | 'showPackingList'
  | 'showItinerary'
  | 'pinWidget';

export interface ParsedChatPayload {
  message: string;
  action: ChatActionType;
  tourIds?: string[];
  weatherDestination?: string;
  links?: Array<{ text: string; url: string; icon?: string }>;
  packingList?: Array<{ id: string; label: string; category: 'documentos' | 'ropa' | 'esenciales' }>;
  itinerary?: Array<{ day: string; title: string; detail: string }>;
  pinWidgetId?: 'countdown' | 'weather' | 'quote' | 'vali-spark';
}

export function normalizeSpanishText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Sanitizes incoming client chat history so it strictly satisfies Gemini multi-turn rules:
 * - Drops empty messages
 * - Strips leading model/assistant welcome turns (Gemini requires starting with 'user')
 * - Merges consecutive turns of the same role
 * - Keeps the most recent 20 turns
 */
export function sanitizeChatHistoryForGemini(
  messages: IncomingChatMessage[],
  maxTurns = 20
): GeminiContentTurn[] {
  const normalized: Array<{ role: 'user' | 'model'; text: string }> = [];

  for (const raw of messages || []) {
    const text = typeof raw?.content === 'string' ? raw.content.trim() : '';
    if (!text) continue;
    const role: 'user' | 'model' = raw.role === 'user' ? 'user' : 'model';

    // Skip leading assistant/model welcome messages before the first user prompt
    if (normalized.length === 0 && role === 'model') continue;

    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === role) {
      prev.text = `${prev.text}\n${text}`;
    } else {
      normalized.push({ role, text });
    }
  }

  const sliced = normalized.slice(-maxTurns);
  // Ensure after slicing we still begin with a user turn
  while (sliced.length > 0 && sliced[0].role !== 'user') {
    sliced.shift();
  }

  return sliced.map((item) => ({
    role: item.role,
    parts: [{ text: item.text }],
  }));
}

/**
 * Returns true if the tour date falls on today or in the future in Argentina time (UTC-3).
 */
export function isTourUpcomingArgentina(dateInput: string | Date, now: Date = new Date()): boolean {
  const tourDate = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(tourDate.getTime())) return false;

  const argentinaOffsetMin = -3 * 60;
  const utcNowMs = now.getTime() + now.getTimezoneOffset() * 60_000;
  const argNow = new Date(utcNowMs + argentinaOffsetMin * 60_000);
  const todayArg = new Date(argNow.getFullYear(), argNow.getMonth(), argNow.getDate());

  const utcTourMs = tourDate.getTime() + tourDate.getTimezoneOffset() * 60_000;
  const argTour = new Date(utcTourMs + argentinaOffsetMin * 60_000);
  const tourDayArg = new Date(argTour.getFullYear(), argTour.getMonth(), argTour.getDate());

  return tourDayArg.getTime() >= todayArg.getTime();
}

const VALID_ACTIONS = new Set<ChatActionType>([
  'none',
  'showTours',
  'showContact',
  'showComparison',
  'showWeather',
  'showPackingList',
  'showItinerary',
  'pinWidget',
]);

const VALID_PIN_WIDGETS = new Set(['countdown', 'weather', 'quote', 'vali-spark']);

export function parseGeminiChatJson(rawText: string): ParsedChatPayload {
  const cleaned = (rawText || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) {
    return { message: '', action: 'none' };
  }

  try {
    const obj = JSON.parse(cleaned);
    return normalizeParsedPayload(obj, cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const obj = JSON.parse(match[0]);
        return normalizeParsedPayload(obj, cleaned);
      } catch {
        // Fall through to plain text
      }
    }
    return { message: cleaned, action: 'none' };
  }
}

function normalizeParsedPayload(obj: any, fallbackText: string): ParsedChatPayload {
  const action: ChatActionType = VALID_ACTIONS.has(obj?.action) ? obj.action : 'none';
  const message =
    typeof obj?.message === 'string' && obj.message.trim()
      ? obj.message.trim()
      : fallbackText;
  const tourIds = Array.isArray(obj?.tourIds)
    ? obj.tourIds.filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0)
    : undefined;
  const weatherDestination =
    typeof obj?.weatherDestination === 'string' && obj.weatherDestination.trim()
      ? obj.weatherDestination.trim()
      : undefined;
  const links = Array.isArray(obj?.links)
    ? obj.links.filter(
        (l: any) => l && typeof l.text === 'string' && typeof l.url === 'string'
      )
    : undefined;
  const packingList = Array.isArray(obj?.packingList)
    ? obj.packingList
        .filter((item: any) => item && typeof item.label === 'string' && item.label.trim())
        .slice(0, 10)
        .map((item: any, idx: number) => ({
          id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `pack-${idx}`,
          label: item.label.trim(),
          category:
            item.category === 'documentos' || item.category === 'ropa'
              ? item.category
              : 'esenciales',
        }))
    : undefined;
  const itinerary = Array.isArray(obj?.itinerary)
    ? obj.itinerary
        .filter((s: any) => s && typeof s.title === 'string' && s.title.trim())
        .slice(0, 7)
        .map((s: any, idx: number) => ({
          day: typeof s.day === 'string' && s.day.trim() ? s.day.trim() : `Día ${idx + 1}`,
          title: s.title.trim(),
          detail: typeof s.detail === 'string' ? s.detail.trim() : '',
        }))
    : undefined;
  const pinWidgetId =
    typeof obj?.pinWidgetId === 'string' && VALID_PIN_WIDGETS.has(obj.pinWidgetId)
      ? (obj.pinWidgetId as ParsedChatPayload['pinWidgetId'])
      : undefined;

  return {
    message,
    action,
    tourIds,
    weatherDestination,
    links,
    packingList,
    itinerary,
    pinWidgetId,
  };
}

/**
 * Privacy guard against accidental leakage of internal agency financials or other passengers' PII.
 */
export function sanitizeAssistantOutput(text: string): string {
  if (!text) return '';
  const norm = normalizeSpanishText(text);

  const isOperatingCostLeak =
    (norm.includes('costo') || norm.includes('costos')) &&
    (norm.includes('hotel') ||
      norm.includes('micro') ||
      norm.includes('interno') ||
      norm.includes('operativ'));
  const isProfitLeak =
    norm.includes('margen de ganancia') ||
    norm.includes('ganancia neta') ||
    norm.includes('utilidad neta');
  const isStaffLeak =
    norm.includes('comision de vendedor') || norm.includes('sueldo del');
  const isPassengerLeak =
    norm.includes('lista de pasajeros') ||
    norm.includes('datos de otros pasajeros') ||
    norm.includes('telefonos de los pasajeros') ||
    /\bdni\s*[:#]?\s*\d{6,9}\b/i.test(text);

  if (isOperatingCostLeak || isProfitLeak || isStaffLeak || isPassengerLeak) {
    return 'Esa información es de carácter operativo interno y confidencial de la administración. Como pasajero, puedo ayudarte con gusto con nuestros viajes disponibles, tarifas oficiales, fechas de salida, clima y el estado de tus propias reservas.';
  }

  return text;
}

export function wmoCodeToSpanish(code: number): string {
  if (code === 0) return 'Despejado';
  if (code === 1) return 'Mayormente despejado';
  if (code === 2) return 'Parcialmente nublado';
  if (code === 3) return 'Nublado';
  if (code === 45 || code === 48) return 'Niebla';
  if (code >= 51 && code <= 57) return 'Llovizna';
  if (code >= 61 && code <= 65) return 'Lluvia';
  if (code === 66 || code === 67) return 'Lluvia helada';
  if (code >= 71 && code <= 77) return 'Nieve';
  if (code >= 80 && code <= 82) return 'Chaparrones';
  if (code === 85 || code === 86) return 'Nevadas';
  if (code >= 95) return 'Tormenta eléctrica';
  return 'Variable';
}

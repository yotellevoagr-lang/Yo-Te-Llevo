/**
 * Pure utilities for Vali human-advisor handoff:
 * - Natural Spanish (AR) intent detection for asking to talk to a real person/advisor
 * - Argentina business-hours parser (`America/Argentina/Buenos_Aires`)
 * - Vali smart reply suggestions for Admin/Employee staff replying inside Vali's live chat
 * - WhatsApp escalation link builder
 */

export interface BusinessHoursStatus {
  isOpen: boolean;
  hoursLabel: string;
  currentArTime: string;
}

export interface LiveChatPublicTour {
  id: string;
  destination: string;
  date: string;
  price: number;
  currency?: string;
  days?: number;
  nights?: number;
}

export interface LiveChatMessageInput {
  sender: string;
  text: string;
}

const DEFAULT_HOURS_LABEL = 'Lun a Vie 9:00 a 18:00 · Sáb 9:00 a 13:00 (hora AR)';

function normalizeText(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Detects ANY natural phrasing where a client asks to speak with a human advisor,
 * agency staff member, or real person — avoiding false positives on phrases like
 * "somos 4 personas para Bariloche" or "precio por persona".
 */
export function detectHumanAdvisorIntent(text: string): boolean {
  const q = normalizeText(text);
  if (!q || q.length < 3) return false;

  // Exclude obvious trip-quote / per-person price questions unless they also ask for a human
  const explicitHumanPatterns: RegExp[] = [
    /\b(hablar|chatear|comunicarme|charlar|conversar|consultar|escribir)\s+(con|a)\s+(un|una|algun|alguna|el|la|alguien)?\s*(persona|asesor|asesora|humano|humana|agente|vendedor|vendedora|empleado|empleada|admin|administrador|administradora|dueno|duena|encargado|encargada|soporte|atencion|staff|equipo|operador|operadora|representante|especialista|alguien de la agencia|alguien real|la agencia|ustedes)\b/,
    /\b(pasame|comunicame|derivame|conectame|transferime|poneme|llevame)\s+(con|a)\s+(un|una|algun|alguna|el|la|alguien)?\s*(persona|asesor|asesora|humano|humana|agente|vendedor|vendedora|empleado|empleada|admin|administrador|administradora|encargado|encargada|soporte|staff|equipo|operador|operadora|la agencia|alguien)\b/,
    /\b(persona|asesor|asesora|agente|atencion|operador|operadora|empleado|empleada)\s+(real|humano|humana|de verdad|en vivo|personalizada)\b/,
    /\bno\s+quiero\s+(un\s+|el\s+|hablar\s+con\s+un\s+|hablar\s+con\s+el\s+)?(bot|robot|ia|inteligencia artificial|maquina|automatico|respuesta automatica)\b/,
    /\b(basta|cansado|cansada)\s+(del|de\s+este)?\s*(bot|robot|ia|maquina)\b/,
    /\b(quiero|necesito|prefiero|busco|pido)\s+(que\s+me\s+atienda\s+)?(un|una|algun|alguna)?\s*(asesor|asesora|humano|humana|vendedor|vendedora|operador|operadora|atencion personalizada|atencion humana|soporte humano|alguien real|una persona)\b/,
    /\b(que\s+me\s+atienda|me\s+puede\s+atender|atenderme)\s+(un|una|alguien)?\s*(persona|humano|asesor|asesora|agente|vendedor|empleado|alguien)\b/,
    /\bhay\s+alguien\s+(ahi|disponible|conectado|conectada|en\s+linea|atendiendo|de\s+la\s+agencia|real|humano|para\s+hablar|que\s+me\s+atienda)\b/,
    /\b(esta|estan)\s+(disponible|conectado|conectada|conectados|conectadas|atendiendo)\s*(algun\s+asesor|un\s+asesor|la\s+agencia|alguien)?\b/,
    /\bhablar\s+con\s+alguien\b/,
    /\bcontactar\s+(con\s+)?(un|una|la|el)?\s*(asesor|asesora|humano|agencia|vendedor|equipo|staff|soporte|alguien)\b/,
    /\b(asistencia|atencion|ayuda|soporte)\s+(humana|personalizada|de\s+un\s+asesor|de\s+una\s+persona|real)\b/,
    /^(asesor|asesora|humano|humana|agente|operador|operadora|soporte|hablar con asesor|quiero asesor|necesito asesor|atencion al cliente|alguien)$/,
  ];

  return explicitHumanPatterns.some((rx) => rx.test(q));
}

interface TimeRange {
  startMin: number;
  endMin: number;
}

interface ParsedDayRule {
  days: number[]; // 0=Sun..6=Sat
  ranges: TimeRange[];
}

const DAY_TOKEN_MAP: Record<string, number> = {
  dom: 0,
  domingo: 0,
  domingos: 0,
  lun: 1,
  lunes: 1,
  mar: 2,
  martes: 2,
  mie: 3,
  mier: 3,
  miercoles: 3,
  jue: 4,
  jueves: 4,
  vie: 5,
  viernes: 5,
  sab: 6,
  sabado: 6,
  sabados: 6,
};

function expandDayRange(startDay: number, endDay: number): number[] {
  const out: number[] = [];
  let d = startDay;
  for (let i = 0; i < 7; i++) {
    out.push(d);
    if (d === endDay) break;
    d = (d + 1) % 7;
  }
  return out;
}

function parseMinutes(hourStr: string, minStr?: string): number | null {
  const h = Number(hourStr);
  const m = minStr ? Number(minStr) : 0;
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 24 || m < 0 || m > 59) {
    return null;
  }
  if (h === 24 && m > 0) return null;
  return h * 60 + m;
}

function extractTimeRanges(segment: string): TimeRange[] {
  const ranges: TimeRange[] = [];
  const rx = /\b(\d{1,2})(?::(\d{2}))?\s*(?:hs?|hrs?|horas?)?\s*(?:a|al|-|–|—|hasta)\s*(\d{1,2})(?::(\d{2}))?\s*(?:hs?|hrs?|horas?)?\b/g;
  let match: RegExpExecArray | null;
  while ((match = rx.exec(segment)) !== null) {
    const startMin = parseMinutes(match[1], match[2]);
    const endMin = parseMinutes(match[3], match[4]);
    if (startMin !== null && endMin !== null && startMin !== endMin) {
      ranges.push({ startMin, endMin });
    }
  }
  return ranges;
}

function parseDaysFromSegment(segment: string): number[] {
  if (/\btodos\s+los\s+dias\b|\blunes\s+a\s+domingo\b|\blun\s+a\s+dom\b/.test(segment)) {
    return [0, 1, 2, 3, 4, 5, 6];
  }
  const dayNamesPattern =
    '(domingos?|lunes|martes|miercoles|jueves|viernes|sabados?|dom|lun|mar|mier|mie|jue|vie|sab)';
  const rangeRx = new RegExp(`\\b${dayNamesPattern}\\s*(?:a|al|-|–|—)\\s*${dayNamesPattern}\\b`, 'g');
  const found = new Set<number>();

  let m: RegExpExecArray | null;
  while ((m = rangeRx.exec(segment)) !== null) {
    const d1 = DAY_TOKEN_MAP[m[1]];
    const d2 = DAY_TOKEN_MAP[m[2]];
    if (d1 !== undefined && d2 !== undefined) {
      expandDayRange(d1, d2).forEach((d) => found.add(d));
    }
  }

  const singleRx = new RegExp(`\\b${dayNamesPattern}\\b`, 'g');
  while ((m = singleRx.exec(segment)) !== null) {
    const d = DAY_TOKEN_MAP[m[1]];
    if (d !== undefined) found.add(d);
  }

  return Array.from(found);
}

function getArgentinaDayAndMinutes(now: Date): {
  weekday: number;
  minutes: number;
  currentArTime: string;
} {
  const tz = 'America/Argentina/Buenos_Aires';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const weekdayStr = (parts.find((p) => p.type === 'weekday')?.value || 'Mon').toLowerCase();
  const weekdayMap: Record<string, number> = {
    sun: 0,
    mon: 1,
    tue: 2,
    wed: 3,
    thu: 4,
    fri: 5,
    sat: 6,
  };
  let hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 12);
  if (hour === 24) hour = 0;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);

  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return {
    weekday: weekdayMap[weekdayStr] ?? 1,
    minutes: hour * 60 + minute,
    currentArTime: `${hh}:${mm}`,
  };
}

function isMinutesInRanges(minutes: number, ranges: TimeRange[]): boolean {
  return ranges.some((r) =>
    r.endMin > r.startMin
      ? minutes >= r.startMin && minutes < r.endMin
      : minutes >= r.startMin || minutes < r.endMin
  );
}

function getDefaultRules(): ParsedDayRule[] {
  return [
    { days: [1, 2, 3, 4, 5], ranges: [{ startMin: 9 * 60, endMin: 18 * 60 }] },
    { days: [6], ranges: [{ startMin: 9 * 60, endMin: 13 * 60 }] },
  ];
}

function parseBusinessHoursRules(hoursStr: string): ParsedDayRule[] | 'always_open' | null {
  const norm = normalizeText(hoursStr);
  if (!norm) return null;
  if (/\b24\s*(?:hs?|hrs?|horas?|\/7)\b|\bsiempre\s+abierto\b/.test(norm)) {
    return 'always_open';
  }

  // Split by common rule separators like "y ", "|", ";", "•", "·", "\n"
  // Note: keep " / " inside time ranges together by only splitting when followed by a day keyword
  const chunks = norm
    .split(/(?:[|;•·\n]+|\s+y\s+(?=(?:lun|mar|mie|jue|vie|sab|dom|todos)))/)
    .map((c) => c.trim())
    .filter(Boolean);

  const rules: ParsedDayRule[] = [];
  for (const chunk of chunks) {
    if (/\b(cerrado|no\s+atendemos)\b/.test(chunk)) {
      continue;
    }
    const ranges = extractTimeRanges(chunk);
    if (ranges.length === 0) continue;
    const days = parseDaysFromSegment(chunk);
    rules.push({
      days: days.length > 0 ? days : [1, 2, 3, 4, 5],
      ranges,
    });
  }

  return rules.length > 0 ? rules : null;
}

/**
 * Evaluates whether the agency is currently within business hours in Argentina
 * (`America/Argentina/Buenos_Aires`), supporting common Spanish schedule strings.
 * Falls back to Mon–Fri 09:00–18:00 and Sat 09:00–13:00 AR when unconfigured/unparseable.
 */
export function isWithinBusinessHoursArgentina(
  hoursStr?: string | null,
  now: Date = new Date()
): BusinessHoursStatus {
  const rawLabel = (hoursStr || '').trim();
  const hoursLabel = rawLabel || DEFAULT_HOURS_LABEL;
  const { weekday, minutes, currentArTime } = getArgentinaDayAndMinutes(now);

  const parsed = rawLabel ? parseBusinessHoursRules(rawLabel) : null;
  if (parsed === 'always_open') {
    return { isOpen: true, hoursLabel, currentArTime };
  }

  const rules = parsed || getDefaultRules();
  const isOpen = rules.some(
    (rule) => rule.days.includes(weekday) && isMinutesInRanges(minutes, rule.ranges)
  );

  return {
    isOpen,
    hoursLabel,
    currentArTime,
  };
}

/**
 * Builds a safe WhatsApp link pre-filled with the client's inquiry summary.
 */
export function buildAdvisorWhatsappUrl(
  phoneRaw: string | undefined | null,
  clientSummary: string
): string | null {
  const digits = String(phoneRaw || '').replace(/\D/g, '');
  if (digits.length < 8) return null;
  const cleanSummary = (clientSummary || 'Quiero consultar por un viaje.')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260);
  const msg = `¡Hola! Vengo desde el chat de Vali en la web. Mi consulta: ${cleanSummary}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
}

/**
 * Generates 3 contextual smart reply suggestions (Argentine Spanish voseo) for staff
 * replying to a client inside Vali's live chat.
 */
export function generateValiStaffReplySuggestions(input: {
  clientName?: string;
  messages: LiveChatMessageInput[];
  publicTours: LiveChatPublicTour[];
  agencyWhatsapp?: string;
}): string[] {
  const firstName = (input.clientName || '').trim().split(/\s+/)[0];
  const greeting = firstName ? `¡Hola ${firstName}!` : '¡Hola!';

  const clientText = input.messages
    .filter((m) => m.sender === 'client')
    .slice(-4)
    .map((m) => m.text)
    .join(' ');
  const normText = normalizeText(clientText);

  const suggestions: string[] = [];
  const pushUnique = (s: string) => {
    const clean = s.trim();
    if (clean && !suggestions.includes(clean) && suggestions.length < 3) {
      suggestions.push(clean);
    }
  };

  // 1. Check if the client mentioned a specific public tour destination
  const matchedTour = input.publicTours.find((tour) => {
    const destNorm = normalizeText(tour.destination);
    if (!destNorm) return false;
    if (normText.includes(destNorm)) return true;
    const tokens = destNorm.split(' ').filter((w) => w.length >= 4);
    return tokens.some((token) => normText.includes(token));
  });

  if (matchedTour) {
    const currency = matchedTour.currency === 'USD' ? 'U$S' : '$';
    const priceLabel = `${currency}${Number(matchedTour.price || 0).toLocaleString('es-AR')}`;
    const parsedDate = new Date(matchedTour.date);
    const dateLabel = Number.isNaN(parsedDate.getTime())
      ? ''
      : parsedDate.toLocaleDateString('es-AR', {
          day: 'numeric',
          month: 'short',
          timeZone: 'America/Argentina/Buenos_Aires',
        });
    const dur =
      matchedTour.days && matchedTour.nights
        ? ` (${matchedTour.days} días / ${matchedTour.nights} noches)`
        : '';
    pushUnique(
      `${greeting} Para ${matchedTour.destination}${dur}${dateLabel ? ` salimos el ${dateLabel}` : ''} y el valor actual es ${priceLabel} por persona. ¿Cuántos lugares necesitarías?`
    );
  }

  // 2. Payment / deposit / installments intent
  if (/(pago|pagar|sena|cuota|mercadopago|mercado pago|transferencia|tarjeta|precio|valor|costo|cuanto sale)/.test(normText)) {
    pushUnique(
      `${greeting} Podés reservar tu lugar dejando una seña y luego ir cancelando el saldo. Aceptamos transferencia y Mercado Pago. ¿Para qué destino y cuántas personas sería?`
    );
  }

  // 3. Boarding / schedule / departures intent
  if (/(embarque|subo|subir|parada|salida|horario|donde sale|micro|butaca|asiento|colectivo)/.test(normText)) {
    pushUnique(
      `${greeting} Trabajamos con distintos puntos de embarque según cada salida. Decime de qué zona salís y qué viaje te interesa así te confirmo el horario exacto.`
    );
  }

  // 4. WhatsApp follow-up option if configured
  const waDigits = String(input.agencyWhatsapp || '').replace(/\D/g, '');
  if (waDigits.length >= 8) {
    pushUnique(
      `Si te resulta más cómodo seguir por WhatsApp, te puedo enviar por ahí el detalle completo, fotos y disponibilidad actualizada. ¿Te paso el link?`
    );
  }

  // 5. Warm default follow-ups to ensure we always return 3 useful suggestions
  pushUnique(
    `${greeting} Soy asesor de YO TE LLEVO, ya estoy leyendo tu consulta. Contame qué destino o fecha estás buscando y te paso las mejores opciones.`
  );
  pushUnique(
    `¿Cuántas personas viajarían y desde qué zona saldrían? Así te armo una propuesta exacta con cupos disponibles.`
  );
  pushUnique(
    `¡Perfecto! Si querés, te reservo los lugares ahora mismo o te comparto el enlace directo para completar la reserva desde la web.`
  );

  return suggestions.slice(0, 3);
}

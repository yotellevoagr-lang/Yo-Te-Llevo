import crypto from "node:crypto";
import type { WhatsAppApiConfig } from "./types";

export interface PublicTourSummary {
  id: string;
  destination: string;
  date: string; // ISO
  price: number;
  currency: string;
  days?: number;
  nights?: number;
  category?: string;
  isFeatured?: boolean;
  availableSeats?: number;
  tags?: string[];
  description?: string;
  departureTime?: string;
  presentationTime?: string;
  departurePoint?: string;
  origin?: string;
}

export interface AgencyContactSummary {
  whatsapp?: string;
  phone?: string;
  email?: string;
  address?: string;
  hours?: string;
  instagram?: string;
  website?: string;
}

export interface WhatsAppInteractiveButton {
  id: string;
  title: string; // Meta max 20 chars
}

export interface WhatsAppListRow {
  id: string;
  title: string; // Meta max 24 chars
  description?: string; // Meta max 72 chars
}

export interface WhatsAppBotReply {
  text: string;
  intent:
    | "menu"
    | "catalog"
    | "category"
    | "tour_detail"
    | "booking_help"
    | "boarding_points"
    | "contact"
    | "ai_fallback"
    | "unknown";
  buttons?: WhatsAppInteractiveButton[];
  listButtonLabel?: string; // Meta max 20 chars
  listSectionTitle?: string; // Meta max 24 chars
  listRows?: WhatsAppListRow[];
  matchedTourIds?: string[];
}

const CATEGORY_META: Record<string, { label: string; aliases: string[] }> = {
  miniturismo: {
    label: "Miniturismo",
    aliases: ["miniturismo", "mini turismo", "escapada", "escapadas", "dia", "día", "fullday", "full day"],
  },
  nacional: {
    label: "Nacional",
    aliases: ["nacional", "nacionales", "argentina", "pais", "país"],
  },
  internacional: {
    label: "Internacional",
    aliases: ["internacional", "internacionales", "exterior", "brasil", "chile", "uruguay", "europa"],
  },
};

export function normalizeText(input: string): string {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function truncateMeta(text: string, maxLen: number): string {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1))}…`;
}

/**
 * Normalizes a phone number to international E.164 digits (no leading +).
 * Handles common Argentine mobile formats cleanly (e.g. 11 5555-1234 -> 5491155551234).
 */
export function normalizeWhatsAppPhone(raw: string): string | null {
  let digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return null;

  // Strip leading 00 international prefix
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }
  // Handle Argentine local formats: 011..., 11... (10 digits)
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = `549${digits.slice(1)}`;
  } else if (digits.length === 10 && !digits.startsWith("54")) {
    digits = `549${digits}`;
  } else if (digits.length === 12 && digits.startsWith("54") && !digits.startsWith("549")) {
    // 54 + 10 digits without mobile 9 -> insert 9 for WhatsApp Argentina
    digits = `549${digits.slice(2)}`;
  }

  if (digits.length < 10 || digits.length > 15) {
    return null;
  }
  return digits;
}

/**
 * Constant-time token verification for Meta Webhook GET challenge.
 */
export function verifyWebhookToken(
  providedToken: string | null,
  expectedToken: string | undefined
): boolean {
  if (!providedToken || !expectedToken || expectedToken.trim().length === 0) {
    return false;
  }
  const a = Buffer.from(providedToken, "utf8");
  const b = Buffer.from(expectedToken.trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Verifies Meta's X-Hub-Signature-256 HMAC header against the raw webhook request body.
 */
export function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string | undefined
): boolean {
  if (!appSecret || !appSecret.trim()) {
    // Fail-closed: never accept unsigned webhooks when secret is missing
    return false;
  }
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }
  const providedHex = signatureHeader.slice("sha256=".length).trim();
  if (!/^[a-fA-F0-9]{64}$/.test(providedHex)) {
    return false;
  }
  const expectedHex = crypto
    .createHmac("sha256", appSecret.trim())
    .update(rawBody, "utf8")
    .digest("hex");

  const a = Buffer.from(providedHex, "hex");
  const b = Buffer.from(expectedHex, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function formatTourPriceForWhatsApp(tour: PublicTourSummary): string {
  const amount = Number(tour.price) || 0;
  if (amount <= 0) return "Consultar tarifa";
  const prefix = tour.currency === "USD" ? "USD " : "$";
  return `${prefix}${amount.toLocaleString("es-AR")}`;
}

export function formatTourDateForWhatsApp(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "Fecha a confirmar";
  return d.toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "America/Argentina/Buenos_Aires",
  });
}

export function buildWhatsAppTripCardText(
  tour: PublicTourSummary,
  appUrl: string,
  config?: WhatsAppApiConfig,
  contact?: AgencyContactSummary | null
): string {
  const showPrice = config?.includePrices !== false;
  const showLinks = config?.includeBookingLinks !== false;
  const cleanAppUrl = (appUrl || "").replace(/\/+$/, "");

  const lines: string[] = [];
  lines.push(`*${tour.destination}*`);

  const dateStr = formatTourDateForWhatsApp(tour.date);
  const durationParts = [
    tour.days ? `${tour.days} ${tour.days === 1 ? "día" : "días"}` : null,
    tour.nights ? `${tour.nights} ${tour.nights === 1 ? "noche" : "noches"}` : null,
  ].filter(Boolean);

  lines.push(`Fecha de salida: *${dateStr}*`);
  if (durationParts.length > 0) {
    lines.push(`Duración: ${durationParts.join(" / ")}`);
  }
  if (showPrice) {
    lines.push(`Tarifa por persona: *${formatTourPriceForWhatsApp(tour)}*`);
  }
  if (tour.departurePoint || tour.origin) {
    lines.push(`Salida desde: ${tour.departurePoint || tour.origin}`);
  }
  if (tour.presentationTime || tour.departureTime) {
    const times = [
      tour.presentationTime ? `Presentación ${tour.presentationTime}` : null,
      tour.departureTime ? `Salida ${tour.departureTime}` : null,
    ].filter(Boolean);
    lines.push(`Horarios: ${times.join(" · ")}`);
  }
  if (typeof tour.availableSeats === "number" && tour.availableSeats > 0) {
    lines.push(`Cupos disponibles: ${tour.availableSeats}`);
  }

  if (tour.description?.trim()) {
    const snippet = tour.description.trim().slice(0, 320);
    lines.push("");
    lines.push(`${snippet}${tour.description.trim().length > 320 ? "..." : ""}`);
  }

  if (showLinks && cleanAppUrl) {
    lines.push("");
    lines.push(`Reservá online acá: ${cleanAppUrl}/booking/${tour.id}`);
  }

  if (contact?.hours) {
    lines.push(`Atención: ${contact.hours}`);
  }

  return lines.join("\n");
}

function findMatchingTours(query: string, tours: PublicTourSummary[]): PublicTourSummary[] {
  const norm = normalizeText(query);
  if (!norm || norm.length < 3) return [];

  // Exact or substring destination match first
  const direct = tours.filter((t) => {
    const dest = normalizeText(t.destination);
    if (!dest) return false;
    if (dest.includes(norm) || norm.includes(dest)) return true;
    const destWords = dest.split(/\s+/).filter((w) => w.length >= 4);
    if (destWords.some((w) => norm.includes(w))) return true;
    if (Array.isArray(t.tags) && t.tags.some((tag) => norm.includes(normalizeText(tag)))) {
      return true;
    }
    return false;
  });

  return direct;
}

function buildToursListReply(params: {
  intro: string;
  tours: PublicTourSummary[];
  intent: WhatsAppBotReply["intent"];
  sectionTitle: string;
  appUrl: string;
  config?: WhatsAppApiConfig;
}): WhatsAppBotReply {
  const { intro, tours, intent, sectionTitle, appUrl, config } = params;
  const showPrice = config?.includePrices !== false;
  const showLinks = config?.includeBookingLinks !== false;
  const cleanAppUrl = (appUrl || "").replace(/\/+$/, "");

  if (tours.length === 0) {
    return {
      intent,
      text: `${intro}\n\nPor el momento no tenemos salidas públicas disponibles en esa categoría. Escribí *menu* para ver otras opciones o consultar con un asesor.`,
      buttons: [
        { id: "action:all_tours", title: "Ver todos los viajes" },
        { id: "action:contact", title: "Hablar con asesor" },
      ],
      matchedTourIds: [],
    };
  }

  const top = tours.slice(0, 10);
  const summaryLines = top.slice(0, 6).map((t, i) => {
    const dateStr = formatTourDateForWhatsApp(t.date);
    const pricePart = showPrice ? ` · ${formatTourPriceForWhatsApp(t)}` : "";
    return `${i + 1}. *${t.destination}* (${dateStr}${pricePart})`;
  });

  const footer =
    showLinks && cleanAppUrl
      ? `\n\nElegí un destino de la lista o mirá el catálogo completo en: ${cleanAppUrl}/tours`
      : "\n\nElegí un destino de la lista o escribí el nombre del lugar para ver todos los detalles.";

  return {
    intent,
    text: `${intro}\n\n${summaryLines.join("\n")}${footer}`,
    listButtonLabel: "Ver viajes",
    listSectionTitle: truncateMeta(sectionTitle, 24),
    listRows: top.map((t) => ({
      id: `tour:${t.id}`,
      title: truncateMeta(t.destination, 24),
      description: truncateMeta(
        `${formatTourDateForWhatsApp(t.date)}${showPrice ? ` · ${formatTourPriceForWhatsApp(t)}` : ""}`,
        72
      ),
    })),
    matchedTourIds: top.map((t) => t.id),
  };
}

/**
 * Deterministic real-time travel bot engine for WhatsApp Business Cloud API.
 * Always answers with real public upcoming tours, boarding points, and agency contact info.
 */
export function buildDeterministicWhatsAppReply(params: {
  messageText?: string;
  interactiveId?: string;
  tours: PublicTourSummary[];
  boardingPoints: string[];
  contact?: AgencyContactSummary | null;
  config?: WhatsAppApiConfig;
  appUrl: string;
}): WhatsAppBotReply {
  const {
    messageText = "",
    interactiveId = "",
    tours,
    boardingPoints,
    contact,
    config,
    appUrl,
  } = params;

  const cleanAppUrl = (appUrl || "").replace(/\/+$/, "");
  const normInteractive = String(interactiveId || "").trim();
  const normText = normalizeText(messageText);

  // 1. Direct interactive tour selection (`tour:<id>`)
  if (normInteractive.startsWith("tour:")) {
    const tourId = normInteractive.slice("tour:".length);
    const found = tours.find((t) => t.id === tourId);
    if (found) {
      return {
        intent: "tour_detail",
        text: buildWhatsAppTripCardText(found, cleanAppUrl, config, contact),
        buttons: [
          { id: "action:booking_help", title: "Cómo reservar" },
          { id: "action:all_tours", title: "Ver más viajes" },
          { id: "action:contact", title: "Hablar con asesor" },
        ],
        matchedTourIds: [found.id],
      };
    }
  }

  // 2. Interactive category selection (`cat:<category>`)
  if (normInteractive.startsWith("cat:")) {
    const cat = normInteractive.slice("cat:".length);
    const catTours = tours.filter((t) => t.category === cat);
    const label = CATEGORY_META[cat]?.label || cat;
    return buildToursListReply({
      intro: `Estas son las próximas salidas de *${label}*:`,
      tours: catTours,
      intent: "category",
      sectionTitle: label,
      appUrl: cleanAppUrl,
      config,
    });
  }

  // 3. Interactive quick actions
  if (normInteractive === "action:all_tours") {
    return buildToursListReply({
      intro: "Estos son nuestros próximos viajes disponibles:",
      tours,
      intent: "catalog",
      sectionTitle: "Próximos viajes",
      appUrl: cleanAppUrl,
      config,
    });
  }

  if (normInteractive === "action:booking_help") {
    return {
      intent: "booking_help",
      text: [
        "*¿Cómo reservar tu lugar?*",
        "1. Elegí tu destino y fecha de salida.",
        "2. Ingresá los datos de los pasajeros y tu punto de embarque.",
        "3. Confirmá con la seña o el pago total según el viaje.",
        "4. Descargá tu pase de abordo QR desde *Mis Viajes* en la web.",
        cleanAppUrl ? `\nIngresá acá para reservar: ${cleanAppUrl}/tours` : "",
      ]
        .filter(Boolean)
        .join("\n"),
      buttons: [
        { id: "action:all_tours", title: "Ver próximos viajes" },
        { id: "action:boarding", title: "Puntos de embarque" },
        { id: "action:contact", title: "Hablar con asesor" },
      ],
    };
  }

  if (normInteractive === "action:boarding") {
    const bpList =
      boardingPoints.length > 0
        ? boardingPoints.slice(0, 12).map((bp) => `• ${bp}`).join("\n")
        : "Los puntos de embarque se confirman según cada salida en la web.";
    return {
      intent: "boarding_points",
      text: `*Puntos de embarque habituales:*\n\n${bpList}\n\nAl reservar podés elegir el punto que te quede más cómodo.`,
      buttons: [
        { id: "action:all_tours", title: "Ver próximos viajes" },
        { id: "action:contact", title: "Hablar con asesor" },
      ],
    };
  }

  if (normInteractive === "action:contact") {
    const contactLines = [
      contact?.phone ? `Teléfono: ${contact.phone}` : null,
      contact?.address ? `Oficina: ${contact.address}` : null,
      contact?.hours ? `Horarios: ${contact.hours}` : null,
      contact?.email ? `Email: ${contact.email}` : null,
      contact?.instagram ? `Instagram: ${contact.instagram}` : null,
      cleanAppUrl ? `Web: ${cleanAppUrl}/contact` : null,
    ].filter(Boolean);

    const awayNote = config?.awayMessage?.trim()
      ? `\n\n${config.awayMessage.trim()}`
      : "";

    return {
      intent: "contact",
      text:
        contactLines.length > 0
          ? `*Canales de atención de YO TE LLEVO:*\n\n${contactLines.join("\n")}${awayNote}\n\nUn asesor también puede continuar esta conversación por acá.`
          : `*Atención al cliente de YO TE LLEVO*\nEscribinos tu consulta detallada y un asesor te responderá a la brevedad.${awayNote}`,
      buttons: [
        { id: "action:all_tours", title: "Ver próximos viajes" },
        { id: "action:booking_help", title: "Cómo reservar" },
      ],
    };
  }

  // 4. Greetings & explicit menu requests
  const isGreeting =
    !normText ||
    /^(hola|buenas|buen dia|buenos dias|buenas tardes|buenas noches|menu|inicio|start|ayuda|info|informacion|hi|hello)\b/.test(
      normText
    );

  if (isGreeting) {
    const welcome =
      config?.welcomeMessage?.trim() ||
      "¡Hola! Bienvenido/a al canal oficial de *YO TE LLEVO*. Te ayudo al instante con información de viajes, fechas, precios y reservas.";
    const hoursLine = config?.businessHoursNote?.trim()
      ? `\n_${config.businessHoursNote.trim()}_`
      : "";

    return {
      intent: "menu",
      text: `${welcome}${hoursLine}\n\nElegí una opción o escribime directamente el destino que buscás (por ejemplo: *Bariloche*, *Cataratas* o *Miniturismo*):`,
      buttons: [
        { id: "action:all_tours", title: "Próximos viajes" },
        { id: "action:booking_help", title: "Cómo reservar" },
        { id: "action:contact", title: "Atención / Oficina" },
      ],
    };
  }

  // 5. Category text matching
  for (const [catKey, meta] of Object.entries(CATEGORY_META)) {
    if (meta.aliases.some((alias) => normText.includes(alias))) {
      const catTours = tours.filter((t) => t.category === catKey);
      return buildToursListReply({
        intro: `Estas son nuestras salidas disponibles en *${meta.label}*:`,
        tours: catTours,
        intent: "category",
        sectionTitle: meta.label,
        appUrl: cleanAppUrl,
        config,
      });
    }
  }

  // 6. Specific destination match
  const matchedTours = findMatchingTours(normText, tours);
  if (matchedTours.length === 1) {
    return {
      intent: "tour_detail",
      text: buildWhatsAppTripCardText(matchedTours[0], cleanAppUrl, config, contact),
      buttons: [
        { id: "action:booking_help", title: "Cómo reservar" },
        { id: "action:all_tours", title: "Ver más viajes" },
        { id: "action:contact", title: "Hablar con asesor" },
      ],
      matchedTourIds: [matchedTours[0].id],
    };
  }
  if (matchedTours.length > 1) {
    return buildToursListReply({
      intro: `Encontré *${matchedTours.length} salidas* relacionadas con tu búsqueda:`,
      tours: matchedTours,
      intent: "catalog",
      sectionTitle: "Resultados",
      appUrl: cleanAppUrl,
      config,
    });
  }

  // 7. General catalog / pricing queries
  if (
    /\b(viaje|viajes|salida|salidas|destino|destinos|precio|precios|tarifa|tarifas|promo|promos|promocion|disponible|disponibles|catalogo|paquete|paquetes|oferta|ofertas)\b/.test(
      normText
    )
  ) {
    return buildToursListReply({
      intro: "Estos son nuestros próximos viajes publicados con cupo abierto:",
      tours,
      intent: "catalog",
      sectionTitle: "Próximos viajes",
      appUrl: cleanAppUrl,
      config,
    });
  }

  // 8. Booking / payment / installment queries
  if (/\b(reserva|reservar|sena|seña|pago|pagos|cuota|cuotas|transferencia|tarjeta|inscribir)\b/.test(normText)) {
    return buildDeterministicWhatsAppReply({
      interactiveId: "action:booking_help",
      tours,
      boardingPoints,
      contact,
      config,
      appUrl: cleanAppUrl,
    });
  }

  // 9. Boarding points queries
  if (/\b(embarque|subo|subir|parada|paradas|donde sale|desde donde)\b/.test(normText)) {
    return buildDeterministicWhatsAppReply({
      interactiveId: "action:boarding",
      tours,
      boardingPoints,
      contact,
      config,
      appUrl: cleanAppUrl,
    });
  }

  // 10. Contact / office / human agent queries
  if (/\b(contacto|telefono|direccion|oficina|horario|horarios|asesor|humano|persona|ubicacion)\b/.test(normText)) {
    return buildDeterministicWhatsAppReply({
      interactiveId: "action:contact",
      tours,
      boardingPoints,
      contact,
      config,
      appUrl: cleanAppUrl,
    });
  }

  // 11. Unmatched query -> signal caller it may invoke AI fallback or return helpful menu
  return {
    intent: "unknown",
    text: `No encontré un destino exacto para "${truncateMeta(messageText, 60)}". Podés ver los próximos viajes disponibles o escribirnos qué destino y fecha estás buscando:`,
    buttons: [
      { id: "action:all_tours", title: "Ver próximos viajes" },
      { id: "action:booking_help", title: "Cómo reservar" },
      { id: "action:contact", title: "Hablar con asesor" },
    ],
  };
}

/**
 * Converts a WhatsAppBotReply into a valid Meta WhatsApp Cloud API v21.0 JSON message payload.
 */
export function buildMetaCloudMessagePayload(
  toDigits: string,
  reply: WhatsAppBotReply
): Record<string, unknown> {
  // Interactive List when we have multiple tour rows
  if (reply.listRows && reply.listRows.length > 0) {
    return {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: toDigits,
      type: "interactive",
      interactive: {
        type: "list",
        body: { text: reply.text.slice(0, 1024) },
        action: {
          button: truncateMeta(reply.listButtonLabel || "Ver opciones", 20),
          sections: [
            {
              title: truncateMeta(reply.listSectionTitle || "Viajes", 24),
              rows: reply.listRows.slice(0, 10).map((row) => ({
                id: truncateMeta(row.id, 200),
                title: truncateMeta(row.title, 24),
                ...(row.description
                  ? { description: truncateMeta(row.description, 72) }
                  : {}),
              })),
            },
          ],
        },
      },
    };
  }

  // Interactive Reply Buttons (1..3 buttons)
  if (reply.buttons && reply.buttons.length > 0 && reply.text.length <= 1024) {
    return {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: toDigits,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: reply.text },
        action: {
          buttons: reply.buttons.slice(0, 3).map((b) => ({
            type: "reply",
            reply: {
              id: truncateMeta(b.id, 256),
              title: truncateMeta(b.title, 20),
            },
          })),
        },
      },
    };
  }

  // Plain formatted text message with link preview enabled
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: toDigits,
    type: "text",
    text: {
      preview_url: true,
      body: reply.text.slice(0, 4096),
    },
  };
}

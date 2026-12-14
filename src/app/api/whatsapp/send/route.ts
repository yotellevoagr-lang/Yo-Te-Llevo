import { NextRequest, NextResponse } from "next/server";
import {
  WhatsAppBotReply,
  buildWhatsAppTripCardText,
  normalizeWhatsAppPhone,
} from "@/lib/whatsapp-bot-utils";
import {
  checkClientTripInfoRateLimit,
  loadWhatsAppCatalogAndSettings,
  maskPhoneNumber,
  recordWhatsAppActivity,
  resolveAppOrigin,
  sendMetaWhatsAppPayload,
  verifyStaffBearerToken,
} from "@/lib/whatsapp-server";

export const runtime = "nodejs";

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}

export async function POST(request: NextRequest) {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Solicitud JSON inválida." }, { status: 400 });
  }

  const mode = String(body?.mode || "trip_info_request");
  const rawPhone = String(body?.phone || "");
  const normalizedPhone = normalizeWhatsAppPhone(rawPhone);

  if (!normalizedPhone) {
    return NextResponse.json(
      {
        success: false,
        error: "Ingresá un número de WhatsApp válido (ej: 11 5555-1234 o +54 9 11 5555-1234).",
      },
      { status: 400 }
    );
  }

  const appUrl = resolveAppOrigin(request);

  // --- Mode 1: Client-facing "Recibir info de este viaje en mi WhatsApp" ---
  if (mode === "trip_info_request") {
    const tourId = String(body?.tourId || "").trim();
    if (!tourId) {
      return NextResponse.json(
        { success: false, error: "Seleccioná un viaje para recibir su información." },
        { status: 400 }
      );
    }

    // Rate limit per recipient phone AND per client IP
    const ipKey = `ip:${getClientIp(request)}`;
    const phoneKey = `phone:${normalizedPhone}`;
    const ipLimit = checkClientTripInfoRateLimit(ipKey, 5, 5 * 60 * 1000);
    const phoneLimit = checkClientTripInfoRateLimit(phoneKey, 3, 5 * 60 * 1000);

    if (!ipLimit.allowed || !phoneLimit.allowed) {
      const retry = Math.max(ipLimit.retryAfterSec, phoneLimit.retryAfterSec);
      return NextResponse.json(
        {
          success: false,
          code: "RATE_LIMITED",
          error: `Ya enviamos información recientemente. Por favor esperá ${retry} segundos antes de solicitar otro envío.`,
        },
        { status: 429 }
      );
    }

    const { tours, contact, config } = await loadWhatsAppCatalogAndSettings();
    const tour = tours.find((t) => t.id === tourId);
    if (!tour) {
      return NextResponse.json(
        {
          success: false,
          error: "El viaje seleccionado ya no está disponible públicamente.",
        },
        { status: 404 }
      );
    }

    const cardText = buildWhatsAppTripCardText(tour, appUrl, config, contact);
    const reply: WhatsAppBotReply = {
      intent: "tour_detail",
      text: `¡Hola! Acá tenés la ficha oficial del viaje que solicitaste desde nuestra web:\n\n${cardText}`,
      buttons: [
        { id: "action:booking_help", title: "Cómo reservar" },
        { id: "action:all_tours", title: "Ver otros viajes" },
        { id: "action:contact", title: "Hablar con asesor" },
      ],
      matchedTourIds: [tour.id],
    };

    const agencyWhatsappDigits = normalizeWhatsAppPhone(
      config.displayPhoneNumber || contact?.whatsapp || ""
    );
    const fallbackUrl = agencyWhatsappDigits
      ? `https://wa.me/${agencyWhatsappDigits}?text=${encodeURIComponent(
          `¡Hola! Quisiera recibir información completa sobre el viaje a ${tour.destination} (${appUrl}/booking/${tour.id}).`
        )}`
      : null;

    if (config.enabled === false) {
      return NextResponse.json(
        {
          success: false,
          code: "NOT_CONFIGURED",
          error: "El envío automático por API está pausado temporalmente.",
          fallbackUrl,
          previewText: cardText,
        },
        { status: 200 }
      );
    }

    const sendRes = await sendMetaWhatsAppPayload(normalizedPhone, reply);
    const masked = maskPhoneNumber(normalizedPhone);

    recordWhatsAppActivity({
      direction: "outbound",
      phoneMasked: masked,
      summary: `Ficha web enviada: ${tour.destination}`,
      intent: "client_trip_info",
      status: sendRes.ok
        ? "delivered"
        : sendRes.code === "NOT_CONFIGURED"
        ? "not_configured"
        : "failed",
      error: sendRes.error,
    });

    if (!sendRes.ok) {
      if (sendRes.code === "NOT_CONFIGURED") {
        return NextResponse.json(
          {
            success: false,
            code: "NOT_CONFIGURED",
            error:
              "La conexión oficial con WhatsApp Cloud API todavía no tiene sus credenciales activas en el servidor.",
            fallbackUrl,
            previewText: cardText,
          },
          { status: 200 }
        );
      }

      return NextResponse.json(
        {
          success: false,
          code: "META_ERROR",
          error:
            sendRes.error ||
            "No pudimos entregar el mensaje por WhatsApp API en este momento.",
          fallbackUrl,
        },
        { status: 502 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        messageId: sendRes.messageId,
        destination: tour.destination,
        phoneMasked: masked,
      },
      { status: 200 }
    );
  }

  // --- Modes 2, 3, 4: Staff-only outbound actions ---
  if (
    mode !== "staff_trip_card" &&
    mode !== "staff_message" &&
    mode !== "test_connection"
  ) {
    return NextResponse.json(
      { success: false, error: "Modo de envío no reconocido." },
      { status: 400 }
    );
  }

  const auth = await verifyStaffBearerToken(request);
  if (!auth.ok) {
    return NextResponse.json(
      { success: false, error: auth.reason || "No autorizado." },
      { status: 401 }
    );
  }

  const { tours, contact, config } = await loadWhatsAppCatalogAndSettings();
  let reply: WhatsAppBotReply;
  let logSummary = "";

  if (mode === "staff_trip_card") {
    const tourId = String(body?.tourId || "").trim();
    const tour = tours.find((t) => t.id === tourId);
    if (!tour) {
      return NextResponse.json(
        { success: false, error: "El viaje seleccionado no existe o no es público próximo." },
        { status: 404 }
      );
    }
    const customIntro = String(body?.customMessage || "").trim().slice(0, 300);
    const card = buildWhatsAppTripCardText(tour, appUrl, config, contact);
    reply = {
      intent: "tour_detail",
      text: customIntro ? `${customIntro}\n\n${card}` : card,
      buttons: [
        { id: "action:booking_help", title: "Cómo reservar" },
        { id: "action:all_tours", title: "Ver otros viajes" },
      ],
      matchedTourIds: [tour.id],
    };
    logSummary = `Staff envió ficha: ${tour.destination}`;
  } else if (mode === "staff_message") {
    const message = String(body?.message || "").trim();
    if (!message || message.length > 1500) {
      return NextResponse.json(
        { success: false, error: "El mensaje debe tener entre 1 y 1500 caracteres." },
        { status: 400 }
      );
    }
    reply = {
      intent: "contact",
      text: message,
    };
    logSummary = `Staff envió mensaje: ${message}`;
  } else {
    // test_connection
    reply = {
      intent: "menu",
      text: `Prueba de conexión exitosa desde el panel oficial de *YO TE LLEVO* (${tours.length} viajes públicos activos en catálogo).`,
      buttons: [
        { id: "action:all_tours", title: "Ver próximos viajes" },
        { id: "action:contact", title: "Atención / Oficina" },
      ],
    };
    logSummary = "Mensaje de prueba de conexión API";
  }

  const sendRes = await sendMetaWhatsAppPayload(normalizedPhone, reply);
  const masked = maskPhoneNumber(normalizedPhone);

  recordWhatsAppActivity({
    direction: "outbound",
    phoneMasked: masked,
    summary: logSummary,
    intent: mode,
    status: sendRes.ok
      ? "delivered"
      : sendRes.code === "NOT_CONFIGURED"
      ? "not_configured"
      : "failed",
    error: sendRes.error,
  });

  if (!sendRes.ok) {
    return NextResponse.json(
      {
        success: false,
        code: sendRes.code || "META_ERROR",
        error: sendRes.error || "No se pudo enviar el mensaje por WhatsApp API.",
      },
      { status: sendRes.code === "NOT_CONFIGURED" ? 400 : 502 }
    );
  }

  return NextResponse.json(
    {
      success: true,
      messageId: sendRes.messageId,
      phoneMasked: masked,
    },
    { status: 200 }
  );
}

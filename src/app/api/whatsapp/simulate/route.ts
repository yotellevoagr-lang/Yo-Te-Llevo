import { NextRequest, NextResponse } from "next/server";
import { buildMetaCloudMessagePayload } from "@/lib/whatsapp-bot-utils";
import {
  generateWhatsAppReply,
  loadWhatsAppCatalogAndSettings,
  recordWhatsAppActivity,
  resolveAppOrigin,
  verifyStaffBearerToken,
} from "@/lib/whatsapp-server";

export const runtime = "nodejs";

/**
 * Staff-only live bot simulator: executes the exact same WhatsApp webhook engine
 * against live public upcoming tours in Firestore and returns both the reply
 * and the exact Meta Cloud API v21.0 JSON payload.
 */
export async function POST(request: NextRequest) {
  const auth = await verifyStaffBearerToken(request);
  if (!auth.ok) {
    return NextResponse.json(
      { success: false, error: auth.reason || "No autorizado." },
      { status: 401 }
    );
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "JSON inválido." }, { status: 400 });
  }

  const messageText = String(body?.messageText || "").slice(0, 500);
  const interactiveId = String(body?.interactiveId || "").slice(0, 200);
  const rawOverride =
    body?.configOverride && typeof body.configOverride === "object"
      ? (body.configOverride as Record<string, unknown>)
      : undefined;

  const { tours, boardingPoints, contact, config } = await loadWhatsAppCatalogAndSettings();
  const safeOverride: Partial<typeof config> = {};
  if (rawOverride) {
    if (typeof rawOverride.enabled === "boolean") safeOverride.enabled = rawOverride.enabled;
    if (typeof rawOverride.autoReplyEnabled === "boolean") safeOverride.autoReplyEnabled = rawOverride.autoReplyEnabled;
    if (typeof rawOverride.useAiFallback === "boolean") safeOverride.useAiFallback = rawOverride.useAiFallback;
    if (typeof rawOverride.includeBookingLinks === "boolean") safeOverride.includeBookingLinks = rawOverride.includeBookingLinks;
    if (typeof rawOverride.includePrices === "boolean") safeOverride.includePrices = rawOverride.includePrices;
    if (typeof rawOverride.welcomeMessage === "string") safeOverride.welcomeMessage = rawOverride.welcomeMessage.slice(0, 600);
    if (typeof rawOverride.awayMessage === "string") safeOverride.awayMessage = rawOverride.awayMessage.slice(0, 600);
    if (typeof rawOverride.businessHoursNote === "string") safeOverride.businessHoursNote = rawOverride.businessHoursNote.slice(0, 300);
    if (typeof rawOverride.displayPhoneNumber === "string") safeOverride.displayPhoneNumber = rawOverride.displayPhoneNumber.slice(0, 32);
  }
  const mergedConfig = { ...config, ...safeOverride };
  const appUrl = resolveAppOrigin(request);

  const reply = await generateWhatsAppReply({
    messageText,
    interactiveId,
    tours,
    boardingPoints,
    contact,
    config: mergedConfig,
    appUrl,
  });

  const metaPayload = buildMetaCloudMessagePayload("5491100000000", reply);

  recordWhatsAppActivity({
    direction: "simulator",
    phoneMasked: "Simulador",
    summary: `Entrada: "${messageText || interactiveId}" -> ${reply.intent}`,
    intent: reply.intent,
    status: "simulated",
  });

  return NextResponse.json(
    {
      success: true,
      reply,
      metaPayload,
      publicToursCount: tours.length,
    },
    { status: 200 }
  );
}

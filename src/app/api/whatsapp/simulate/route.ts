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
  const configOverride =
    body?.configOverride && typeof body.configOverride === "object"
      ? body.configOverride
      : undefined;

  const { tours, boardingPoints, contact, config } = await loadWhatsAppCatalogAndSettings();
  const mergedConfig = { ...config, ...configOverride };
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

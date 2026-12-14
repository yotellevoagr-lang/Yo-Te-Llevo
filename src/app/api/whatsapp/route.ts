import { NextRequest, NextResponse } from "next/server";
import {
  normalizeWhatsAppPhone,
  verifyMetaSignature,
  verifyWebhookToken,
} from "@/lib/whatsapp-bot-utils";
import {
  generateWhatsAppReply,
  loadWhatsAppCatalogAndSettings,
  markMetaMessageAsRead,
  maskPhoneNumber,
  recordWhatsAppActivity,
  resolveAppOrigin,
  sendMetaWhatsAppPayload,
} from "@/lib/whatsapp-server";

export const runtime = "nodejs";

/**
 * Meta WhatsApp Cloud API Webhook Verification (GET).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN;

  if (mode === "subscribe" && challenge && verifyWebhookToken(token, expectedToken)) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  return new NextResponse("Forbidden", { status: 403 });
}

/**
 * Meta WhatsApp Cloud API Inbound Webhook Receiver (POST).
 */
export async function POST(request: NextRequest) {
  let rawBody = "";
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json({ error: "Cuerpo inválido" }, { status: 400 });
  }

  // Verify Meta HMAC-SHA256 signature whenever WHATSAPP_APP_SECRET is configured
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (appSecret && appSecret.trim().length > 0) {
    const signature = request.headers.get("x-hub-signature-256");
    if (!verifyMetaSignature(rawBody, signature, appSecret)) {
      return NextResponse.json({ error: "Firma de webhook inválida" }, { status: 401 });
    }
  }

  let body: any;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  try {
    const entries: any[] = Array.isArray(body?.entry) ? body.entry : [];
    const incomingMessages: Array<{
      id: string;
      from: string;
      text: string;
      interactiveId: string;
    }> = [];

    for (const entry of entries) {
      const changes: any[] = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = change?.value;
        const messages: any[] = Array.isArray(value?.messages) ? value.messages : [];
        for (const msg of messages) {
          const fromDigits = normalizeWhatsAppPhone(msg?.from || "");
          if (!fromDigits) continue;

          let text = "";
          let interactiveId = "";

          if (msg.type === "text" && msg.text?.body) {
            text = String(msg.text.body).trim();
          } else if (msg.type === "interactive") {
            const btn = msg.interactive?.button_reply;
            const list = msg.interactive?.list_reply;
            if (btn?.id) {
              interactiveId = String(btn.id);
              text = String(btn.title || "");
            } else if (list?.id) {
              interactiveId = String(list.id);
              text = String(list.title || "");
            }
          } else if (msg.type === "button" && msg.button?.text) {
            text = String(msg.button.text).trim();
          }

          if (text || interactiveId) {
            incomingMessages.push({
              id: String(msg.id || ""),
              from: fromDigits,
              text,
              interactiveId,
            });
          }
        }
      }
    }

    if (incomingMessages.length === 0) {
      // Delivery status updates or non-text events: acknowledge cleanly to Meta
      return NextResponse.json({ status: "ignored" }, { status: 200 });
    }

    const { tours, boardingPoints, contact, config } = await loadWhatsAppCatalogAndSettings();
    const appUrl = resolveAppOrigin(request);

    const autoReplyActive = config.enabled !== false && config.autoReplyEnabled !== false;

    for (const incoming of incomingMessages) {
      const masked = maskPhoneNumber(incoming.from);

      recordWhatsAppActivity({
        direction: "inbound",
        phoneMasked: masked,
        summary: incoming.text || incoming.interactiveId,
        intent: incoming.interactiveId ? "interactive" : "message",
        status: "delivered",
      });

      if (incoming.id) {
        await markMetaMessageAsRead(incoming.id);
      }

      if (!autoReplyActive) {
        recordWhatsAppActivity({
          direction: "outbound",
          phoneMasked: masked,
          summary: "Respuesta automática pausada desde el panel de administración",
          intent: "paused",
          status: "skipped",
        });
        continue;
      }

      const reply = await generateWhatsAppReply({
        messageText: incoming.text,
        interactiveId: incoming.interactiveId,
        tours,
        boardingPoints,
        contact,
        config,
        appUrl,
      });

      const sendRes = await sendMetaWhatsAppPayload(incoming.from, reply);

      recordWhatsAppActivity({
        direction: "outbound",
        phoneMasked: masked,
        summary: reply.text,
        intent: reply.intent,
        status: sendRes.ok
          ? "delivered"
          : sendRes.code === "NOT_CONFIGURED"
          ? "not_configured"
          : "failed",
        error: sendRes.error,
      });
    }

    return NextResponse.json(
      { status: "processed", count: incomingMessages.length },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("[WhatsApp Webhook Error]:", error?.message || error);
    // Return 200 so Meta doesn't endlessly retry malformed payloads, while logging failure
    return NextResponse.json({ status: "error_handled" }, { status: 200 });
  }
}

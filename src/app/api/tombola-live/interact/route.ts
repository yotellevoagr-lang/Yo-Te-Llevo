import { NextRequest, NextResponse } from "next/server";
import {
  ALLOWED_LIVE_REACTIONS,
  emitLiveCheer,
  emitLiveReaction,
  getLiveHubSnapshot,
  resetLiveHubCheers,
  type LiveReactionEmoji,
} from "@/lib/tombola-live-hub";
import { requireAdminCaller } from "@/lib/server-auth";
import { checkServerRateLimit, getTrustedClientIp } from "@/lib/server-rate-limit";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getLiveHubSnapshot(), {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: NextRequest) {
  let body: {
    type?: string;
    emoji?: string;
    author?: string;
    text?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
  }

  const clientIp = getTrustedClientIp(request);

  if (body.type === "reaction") {
    const rl = checkServerRateLimit({
      key: `tombola:reaction:${clientIp}`,
      maxRequests: 35,
      windowMs: 60 * 1000,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Demasiadas reacciones seguidas. Esperá unos segundos." },
        { status: 429 }
      );
    }
    const emoji = body.emoji as LiveReactionEmoji;
    if (!ALLOWED_LIVE_REACTIONS.has(emoji)) {
      return NextResponse.json({ error: "Reacción no permitida." }, { status: 400 });
    }
    const ev = emitLiveReaction(emoji);
    return NextResponse.json({ ok: true, event: ev });
  }

  if (body.type === "cheer") {
    const rl = checkServerRateLimit({
      key: `tombola:cheer:${clientIp}`,
      maxRequests: 10,
      windowMs: 60 * 1000,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Enviaste demasiados mensajes seguidos. Esperá un momento." },
        { status: 429 }
      );
    }
    const text = typeof body.text === "string" ? body.text.trim().slice(0, 140) : "";
    if (!text) {
      return NextResponse.json({ error: "Escribí un mensaje." }, { status: 400 });
    }
    const author =
      typeof body.author === "string"
        ? body.author.trim().slice(0, 32) || "Espectador"
        : "Espectador";
    const msg = emitLiveCheer(author, text);
    return NextResponse.json({ ok: true, message: msg });
  }

  if (body.type === "reset") {
    const authResult = await requireAdminCaller(request);
    if (!authResult.ok) {
      return NextResponse.json(
        { error: authResult.error },
        { status: authResult.status }
      );
    }
    resetLiveHubCheers();
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Tipo de evento desconocido." }, { status: 400 });
}

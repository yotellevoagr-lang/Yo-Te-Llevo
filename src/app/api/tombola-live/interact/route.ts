import { NextRequest, NextResponse } from "next/server";
import {
  ALLOWED_LIVE_REACTIONS,
  emitLiveCheer,
  emitLiveReaction,
  getLiveHubSnapshot,
  resetLiveHubCheers,
  type LiveReactionEmoji,
} from "@/lib/tombola-live-hub";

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

  if (body.type === "reaction") {
    const emoji = body.emoji as LiveReactionEmoji;
    if (!ALLOWED_LIVE_REACTIONS.has(emoji)) {
      return NextResponse.json({ error: "Reacción no permitida." }, { status: 400 });
    }
    const ev = emitLiveReaction(emoji);
    return NextResponse.json({ ok: true, event: ev });
  }

  if (body.type === "cheer") {
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text) {
      return NextResponse.json({ error: "Escribí un mensaje." }, { status: 400 });
    }
    const author = typeof body.author === "string" ? body.author : "Espectador";
    const msg = emitLiveCheer(author, text);
    return NextResponse.json({ ok: true, message: msg });
  }

  if (body.type === "reset") {
    resetLiveHubCheers();
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Tipo de evento desconocido." }, { status: 400 });
}

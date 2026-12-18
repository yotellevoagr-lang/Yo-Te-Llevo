import { NextRequest, NextResponse } from "next/server";
import { stopRtmpRelaySession } from "@/lib/rtmp-relay-manager";
import { isTrustedSameOrigin } from "../_origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isTrustedSameOrigin(request)) {
    return NextResponse.json(
      { error: "Origen de solicitud no permitido." },
      { status: 403 }
    );
  }

  let sessionId = request.headers.get("x-stream-session")?.trim() || "";
  let token = request.headers.get("x-stream-token")?.trim() || "";

  if (!sessionId || !token) {
    try {
      const body = (await request.json()) as {
        sessionId?: unknown;
        token?: unknown;
      };
      if (!sessionId && typeof body.sessionId === "string") {
        sessionId = body.sessionId.trim();
      }
      if (!token && typeof body.token === "string") {
        token = body.token.trim();
      }
    } catch {
      // Ignore empty body
    }
  }

  if (!sessionId || !token) {
    return NextResponse.json(
      { ok: false, error: "Sesión de transmisión inválida." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const stopped = stopRtmpRelaySession(sessionId, token);
  return NextResponse.json(
    { ok: stopped },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

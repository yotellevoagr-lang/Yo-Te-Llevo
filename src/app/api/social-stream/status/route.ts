import { NextRequest, NextResponse } from "next/server";
import { getRtmpRelayStatus } from "@/lib/rtmp-relay-manager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const sessionId = request.nextUrl.searchParams.get("sessionId")?.trim() || "";
  const token = request.headers.get("x-stream-token")?.trim() || "";

  if (!sessionId || !token) {
    return NextResponse.json(
      { error: "Sesión o token faltante." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const status = getRtmpRelayStatus(sessionId, token);
  if (!status) {
    return NextResponse.json(
      { error: "Sesión no encontrada." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(status, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}

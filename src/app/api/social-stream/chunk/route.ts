import { NextRequest, NextResponse } from "next/server";
import { writeRtmpRelayChunk } from "@/lib/rtmp-relay-manager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB safety cap per chunk

export async function POST(request: NextRequest) {
  const sessionId = request.headers.get("x-stream-session")?.trim() || "";
  const token = request.headers.get("x-stream-token")?.trim() || "";

  if (!sessionId || !token) {
    return NextResponse.json(
      { ok: false, error: "Credenciales de transmisión faltantes." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const parsedLength = Number(contentLengthHeader);
    if (Number.isFinite(parsedLength) && parsedLength > MAX_CHUNK_BYTES) {
      return NextResponse.json(
        { ok: false, error: "Bloque de video demasiado grande." },
        { status: 413, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  let arrayBuffer: ArrayBuffer;
  try {
    arrayBuffer = await request.arrayBuffer();
  } catch {
    return NextResponse.json(
      { ok: false, error: "No se pudo leer el bloque de video." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (arrayBuffer.byteLength === 0) {
    return NextResponse.json(
      { ok: false, error: "Bloque de video vacío." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (arrayBuffer.byteLength > MAX_CHUNK_BYTES) {
    return NextResponse.json(
      { ok: false, error: "Bloque de video demasiado grande." },
      { status: 413, headers: { "Cache-Control": "no-store" } }
    );
  }

  const result = writeRtmpRelayChunk(sessionId, token, Buffer.from(arrayBuffer));

  if (!result.ok) {
    const statusCode =
      result.status === "stopped" && result.bytesSent === 0 ? 401 : 409;
    return NextResponse.json(result, {
      status: statusCode,
      headers: { "Cache-Control": "no-store" },
    });
  }

  return NextResponse.json(result, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}

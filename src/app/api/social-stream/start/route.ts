import { NextRequest, NextResponse } from "next/server";
import {
  validateStreamTarget,
  type SocialStreamTargetInput,
  type StreamAspectRatio,
  type ValidatedStreamTarget,
} from "@/lib/rtmp-relay-utils";
import { startRtmpRelaySession } from "@/lib/rtmp-relay-manager";
import { isTrustedSameOrigin } from "../_origin";
import { requireAdminCaller } from "@/lib/server-auth";
import { checkServerRateLimit } from "@/lib/server-rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isTrustedSameOrigin(request)) {
    return NextResponse.json(
      { error: "Origen de solicitud no permitido." },
      { status: 403 }
    );
  }

  const authResult = await requireAdminCaller(request);
  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error },
      { status: authResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const rl = checkServerRateLimit({
    key: `social-stream:start:${authResult.user.uid}`,
    maxRequests: 10,
    windowMs: 10 * 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Demasiados inicios de transmisión seguidos. Esperá unos minutos." },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Cuerpo JSON inválido." },
      { status: 400 }
    );
  }

  const record = body as {
    targets?: unknown;
    aspect?: unknown;
  };

  if (!Array.isArray(record.targets) || record.targets.length === 0) {
    return NextResponse.json(
      { error: "Seleccioná al menos una red social con su Clave de transmisión." },
      { status: 400 }
    );
  }

  if (record.targets.length > 4) {
    return NextResponse.json(
      { error: "Podés transmitir hasta en 4 redes sociales simultáneamente." },
      { status: 400 }
    );
  }

  const aspect: StreamAspectRatio =
    record.aspect === "9:16" ? "9:16" : "16:9";

  const seenPlatforms = new Set<string>();
  const validatedTargets: ValidatedStreamTarget[] = [];
  const rawSecrets: string[] = [];

  for (const item of record.targets) {
    const candidate = item as SocialStreamTargetInput;
    const res = validateStreamTarget(candidate);
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    if (seenPlatforms.has(res.target.platform)) {
      continue;
    }
    seenPlatforms.add(res.target.platform);
    validatedTargets.push(res.target);
    if (typeof candidate.streamKey === "string" && candidate.streamKey.trim()) {
      rawSecrets.push(candidate.streamKey.trim());
    }
  }

  try {
    const session = startRtmpRelaySession(validatedTargets, rawSecrets, aspect);
    return NextResponse.json(
      {
        sessionId: session.sessionId,
        token: session.token,
        platforms: session.platforms,
        aspect,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "No se pudo iniciar la transmisión en vivo.";
    return NextResponse.json(
      { error: message },
      { status: 409, headers: { "Cache-Control": "no-store" } }
    );
  }
}

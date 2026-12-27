import { NextRequest, NextResponse } from "next/server";
import {
  fetchLiveCommentsForPost,
  getSocialSession,
  SOCIAL_SESSION_COOKIE,
} from "@/lib/social-oauth";
import type { SocialPlatform } from "@/lib/social-raffle-utils";
import { requireAdminCaller } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

const VALID_PLATFORMS = new Set<SocialPlatform>([
  "instagram",
  "facebook",
  "youtube",
  "tiktok",
]);

export async function GET(request: NextRequest) {
  const authResult = await requireAdminCaller(request);
  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error },
      { status: authResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const platform = request.nextUrl.searchParams.get("platform") || "";
  const accountId = request.nextUrl.searchParams.get("accountId") || "";
  const postId = request.nextUrl.searchParams.get("postId") || "";

  if (!VALID_PLATFORMS.has(platform as SocialPlatform) || !accountId || !postId) {
    return NextResponse.json(
      { error: "Faltan parámetros platform, accountId o postId." },
      { status: 400 }
    );
  }

  const sid = request.cookies.get(SOCIAL_SESSION_COOKIE)?.value;
  const session = getSocialSession(sid);
  if (!session) {
    return NextResponse.json(
      { error: "Sesión de red social no conectada. Volvé a conectar tu cuenta." },
      { status: 401 }
    );
  }

  try {
    const comments = await fetchLiveCommentsForPost(
      session,
      platform as SocialPlatform,
      accountId,
      postId
    );
    return NextResponse.json(
      { comments },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "No se pudieron obtener los comentarios de la publicación.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

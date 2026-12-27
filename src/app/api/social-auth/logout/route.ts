import { NextRequest, NextResponse } from "next/server";
import {
  disconnectSocialProvider,
  getSocialSession,
  isAllowedRequestOrigin,
  SOCIAL_SESSION_COOKIE,
  type SocialOAuthProvider,
} from "@/lib/social-oauth";
import { requireAdminCaller } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

const VALID_PROVIDERS = new Set<SocialOAuthProvider>(["meta", "youtube", "tiktok"]);

export async function POST(request: NextRequest) {
  const originHeader = request.headers.get("origin");
  if (!isAllowedRequestOrigin(originHeader)) {
    return NextResponse.json(
      { error: "Solicitud rechazada por validación de origen." },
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

  let provider: SocialOAuthProvider | undefined;
  try {
    const body = (await request.json()) as { provider?: string };
    if (body?.provider && VALID_PROVIDERS.has(body.provider as SocialOAuthProvider)) {
      provider = body.provider as SocialOAuthProvider;
    }
  } catch {
    // Empty body means disconnect all providers in session
  }

  const sid = request.cookies.get(SOCIAL_SESSION_COOKIE)?.value;
  disconnectSocialProvider(sid, provider);

  const response = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } }
  );

  // If no providers remain in the session, expire the session cookie
  if (!getSocialSession(sid)) {
    response.cookies.set(SOCIAL_SESSION_COOKIE, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }

  return response;
}

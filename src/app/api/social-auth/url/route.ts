import { NextRequest, NextResponse } from "next/server";
import {
  buildProviderAuthorizeUrl,
  createSocialOAuthState,
  getProviderEnvStatus,
  getSocialRedirectUri,
  SOCIAL_CALLBACK_PATH,
  SOCIAL_STATE_COOKIE,
  type SocialOAuthProvider,
} from "@/lib/social-oauth";
import { requireAdminCaller } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

const VALID_PROVIDERS = new Set<SocialOAuthProvider>(["meta", "youtube", "tiktok"]);

export async function GET(request: NextRequest) {
  const authResult = await requireAdminCaller(request);
  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error },
      { status: authResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const rawProvider = request.nextUrl.searchParams.get("provider") || "";
  if (!VALID_PROVIDERS.has(rawProvider as SocialOAuthProvider)) {
    return NextResponse.json(
      { error: "Proveedor de red social inválido." },
      { status: 400 }
    );
  }
  const provider = rawProvider as SocialOAuthProvider;

  const envStatus = getProviderEnvStatus()[provider];
  if (!envStatus.configured) {
    return NextResponse.json(
      {
        error: `Faltan configurar las credenciales del servidor para conectar esta red: ${envStatus.missingVars.join(", ")}.`,
        missingVars: envStatus.missingVars,
        redirectUri: getSocialRedirectUri(),
      },
      { status: 400 }
    );
  }

  const { state, nonce } = createSocialOAuthState(provider);
  const built = buildProviderAuthorizeUrl(provider, state);
  if (!built.url) {
    return NextResponse.json(
      {
        error: built.error || "No se pudo iniciar la conexión OAuth.",
        missingVars: built.missingVars || [],
        redirectUri: getSocialRedirectUri(),
      },
      { status: 400 }
    );
  }

  const response = NextResponse.json(
    { url: built.url, provider },
    { headers: { "Cache-Control": "no-store" } }
  );

  response.cookies.set(SOCIAL_STATE_COOKIE, nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: SOCIAL_CALLBACK_PATH,
    maxAge: 60 * 10,
  });

  return response;
}

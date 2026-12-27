import { NextRequest, NextResponse } from "next/server";
import {
  consumeSocialOAuthState,
  exchangeCodeAndDiscoverAccounts,
  getOrCreateSessionId,
  renderSocialOAuthCallbackHtml,
  saveProviderConnection,
  SOCIAL_CALLBACK_PATH,
  SOCIAL_SESSION_COOKIE,
  SOCIAL_STATE_COOKIE,
} from "@/lib/social-oauth";

export const dynamic = "force-dynamic";

function buildCallbackResponse(
  html: string,
  status: number,
  sessionIdToSet?: string
): NextResponse {
  const response = new NextResponse(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
    },
  });

  // Always clear the single-use CSRF state cookie
  response.cookies.set(SOCIAL_STATE_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: SOCIAL_CALLBACK_PATH,
    maxAge: 0,
  });

  if (sessionIdToSet) {
    response.cookies.set(SOCIAL_SESSION_COOKIE, sessionIdToSet, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
  }

  return response;
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const providerError = searchParams.get("error");
  const providerErrorDesc =
    searchParams.get("error_description") || searchParams.get("error_reason") || "";

  if (providerError) {
    return buildCallbackResponse(
      renderSocialOAuthCallbackHtml(
        false,
        undefined,
        providerErrorDesc || `Autorización cancelada (${providerError}).`
      ),
      400
    );
  }

  const incomingState = searchParams.get("state") || undefined;
  const code = searchParams.get("code") || undefined;
  const cookieNonce = request.cookies.get(SOCIAL_STATE_COOKIE)?.value;

  const stateCheck = consumeSocialOAuthState(incomingState, cookieNonce);
  if (!stateCheck.valid || !stateCheck.provider) {
    return buildCallbackResponse(
      renderSocialOAuthCallbackHtml(
        false,
        undefined,
        "La solicitud de autorización expiró o no es válida. Intentá conectar nuevamente."
      ),
      400
    );
  }

  const provider = stateCheck.provider;

  if (!code) {
    return buildCallbackResponse(
      renderSocialOAuthCallbackHtml(
        false,
        provider,
        "No se recibió el código de autorización de la red social."
      ),
      400
    );
  }

  try {
    const bundle = await exchangeCodeAndDiscoverAccounts(provider, code);
    const existingSid = request.cookies.get(SOCIAL_SESSION_COOKIE)?.value;
    const sessionId = getOrCreateSessionId(existingSid);
    saveProviderConnection(sessionId, provider, bundle);

    return buildCallbackResponse(
      renderSocialOAuthCallbackHtml(true, provider),
      200,
      sessionId
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Error al completar la conexión con la red social.";
    return buildCallbackResponse(
      renderSocialOAuthCallbackHtml(false, provider, message),
      500
    );
  }
}

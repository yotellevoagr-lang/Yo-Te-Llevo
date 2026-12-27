import { NextRequest, NextResponse } from "next/server";
import {
  getProviderEnvStatus,
  getSocialRedirectUri,
  getSocialSession,
  SOCIAL_SESSION_COOKIE,
  stripTokensForClient,
  type ClientSafeSocialAccount,
  type SocialOAuthProvider,
} from "@/lib/social-oauth";
import type { SocialPlatform } from "@/lib/social-raffle-utils";
import { requireAdminCaller } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authResult = await requireAdminCaller(request);
  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error },
      { status: authResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const sid = request.cookies.get(SOCIAL_SESSION_COOKIE)?.value;
  const session = getSocialSession(sid);

  const accountsByPlatform: Record<SocialPlatform, ClientSafeSocialAccount[]> = {
    instagram: [],
    facebook: [],
    youtube: [],
    tiktok: [],
  };

  const connectedProviders: SocialOAuthProvider[] = [];

  if (session) {
    const providers = Object.entries(session.providers) as Array<
      [SocialOAuthProvider, NonNullable<(typeof session.providers)[SocialOAuthProvider]>]
    >;

    for (const [provider, bundle] of providers) {
      if (!bundle) continue;
      connectedProviders.push(provider);
      const safeAccounts = stripTokensForClient(bundle.accounts);
      for (const acc of safeAccounts) {
        if (accountsByPlatform[acc.platform]) {
          accountsByPlatform[acc.platform].push(acc);
        }
      }
    }
  }

  return NextResponse.json(
    {
      redirectUri: getSocialRedirectUri(),
      envStatus: getProviderEnvStatus(),
      connectedProviders,
      accounts: accountsByPlatform,
    },
    {
      headers: { "Cache-Control": "no-store" },
    }
  );
}

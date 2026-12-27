import { NextRequest, NextResponse } from "next/server";
import { getFreeEmailProviderConfig, verifyFirebaseUserBearer } from "@/lib/security-auth-server";
import { getWhatsAppEnvStatus } from "@/lib/whatsapp-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const emailCfg = getFreeEmailProviderConfig();
  const waStatus = getWhatsAppEnvStatus();

  // Only reveal specific email provider name to authenticated callers
  let includeProviderName = false;
  if (request.headers.get("authorization")) {
    const authRes = await verifyFirebaseUserBearer(request);
    includeProviderName = authRes.ok;
  }

  return NextResponse.json(
    {
      totpReady: true,
      passkeyReady: true,
      recoveryCodesReady: true,
      emailOtpReady: Boolean(emailCfg.provider),
      emailProvider: includeProviderName ? emailCfg.provider : null,
      whatsappOtpReady: waStatus.hasApiToken && waStatus.hasPhoneNumberId,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

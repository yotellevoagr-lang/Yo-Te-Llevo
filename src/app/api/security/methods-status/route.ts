import { NextResponse } from "next/server";
import { getFreeEmailProviderConfig } from "@/lib/security-auth-server";
import { getWhatsAppEnvStatus } from "@/lib/whatsapp-server";

export const runtime = "nodejs";

export async function GET() {
  const emailCfg = getFreeEmailProviderConfig();
  const waStatus = getWhatsAppEnvStatus();

  return NextResponse.json({
    totpReady: true,
    passkeyReady: true,
    recoveryCodesReady: true,
    emailOtpReady: Boolean(emailCfg.provider),
    emailProvider: emailCfg.provider,
    whatsappOtpReady: waStatus.hasApiToken && waStatus.hasPhoneNumberId,
  });
}

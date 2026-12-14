import { NextRequest, NextResponse } from "next/server";
import {
  getWhatsAppActivityLogs,
  getWhatsAppEnvStatus,
  loadWhatsAppCatalogAndSettings,
  verifyStaffBearerToken,
} from "@/lib/whatsapp-server";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const envStatus = getWhatsAppEnvStatus();

  // Check if caller is authenticated staff to also include recent activity logs & live catalog count
  const auth = await verifyStaffBearerToken(request);

  if (auth.ok) {
    const { tours, config } = await loadWhatsAppCatalogAndSettings();
    return NextResponse.json(
      {
        ...envStatus,
        publicToursCount: tours.length,
        botEnabled: config.enabled !== false,
        autoReplyEnabled: config.autoReplyEnabled !== false,
        recentActivity: getWhatsAppActivityLogs().slice(0, 40),
        role: auth.role,
      },
      { status: 200 }
    );
  }

  // Public non-secret readiness check (never reveals logs or secrets)
  return NextResponse.json(
    {
      ready: envStatus.ready,
      graphApiVersion: envStatus.graphApiVersion,
      webhookPath: envStatus.webhookPath,
    },
    { status: 200 }
  );
}

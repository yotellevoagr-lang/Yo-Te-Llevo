import { NextRequest, NextResponse } from "next/server";
import { verifyDevSessionToken } from "@/lib/dev-panel-auth";
import {
  FRESH_LOCALSTORAGE_TTL_MS,
  FRESH_MEMORY_TTL_MS,
  STALE_MEMORY_TTL_MS,
} from "@/lib/cache-budget-utils";
import {
  ADMIN_OFFLINE_COLLECTIONS,
  COMPANY_PC_EMPLOYEE_COLLECTIONS,
} from "@/lib/offline-vault-utils";
import { firebaseConfig } from "@/lib/firebase";
import { requireAdminCaller } from "@/lib/server-auth";

export const runtime = "nodejs";

function hasConfiguredEnv(key: string): boolean {
  const v = process.env[key];
  if (!v || typeof v !== "string") return false;
  const trimmed = v.trim();
  return (
    trimmed.length > 0 &&
    !trimmed.toLowerCase().includes("dummy") &&
    !trimmed.toLowerCase().includes("placeholder")
  );
}

/**
 * GET /api/dev-panel/diagnostics
 * Protected by active Firebase Admin auth + bound X-Dev-Session HMAC token.
 */
export async function GET(req: NextRequest) {
  const adminAuth = await requireAdminCaller(req);
  if (!adminAuth.ok) {
    return NextResponse.json({ error: adminAuth.error }, { status: adminAuth.status });
  }

  const token = req.headers.get("x-dev-session") || "";
  const session = verifyDevSessionToken(token);
  if (!session || session.uid !== adminAuth.user.uid) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const mem = process.memoryUsage();
  const toMb = (bytes: number) => Math.round((bytes / (1024 * 1024)) * 10) / 10;

  return NextResponse.json({
    timestamp: new Date().toISOString(),
    server: {
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      nodeEnv: process.env.NODE_ENV || "development",
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: {
        rss: toMb(mem.rss),
        heapUsed: toMb(mem.heapUsed),
        heapTotal: toMb(mem.heapTotal),
        external: toMb(mem.external),
      },
    },
    firebase: {
      projectId: firebaseConfig.projectId,
      databaseId: "(default)",
      authDomain: firebaseConfig.authDomain,
      hasMeasurementId: Boolean(firebaseConfig.measurementId),
    },
    integrations: {
      firebaseAdminSdk: hasConfiguredEnv("FIREBASE_SERVICE_ACCOUNT_KEY"),
      geminiApi: hasConfiguredEnv("GEMINI_API_KEY") || hasConfiguredEnv("GOOGLE_GENAI_API_KEY"),
      arcaCredentials: hasConfiguredEnv("ARCA_CERT") && hasConfiguredEnv("ARCA_PRIVATE_KEY"),
      whatsappCloudApi:
        hasConfiguredEnv("WHATSAPP_API_TOKEN") && hasConfiguredEnv("WHATSAPP_PHONE_NUMBER_ID"),
      resendEmail: hasConfiguredEnv("RESEND_API_KEY"),
      brevoEmail: hasConfiguredEnv("BREVO_API_KEY"),
      devPasswordEnvOverride: hasConfiguredEnv("DEV_PANEL_PASSWORD"),
    },
    architecture: {
      cacheTtlMinutes: {
        ramFresh: Math.round(FRESH_MEMORY_TTL_MS / 60_000),
        localStorageFresh: Math.round(FRESH_LOCALSTORAGE_TTL_MS / 60_000),
        swrWindow: Math.round(STALE_MEMORY_TTL_MS / 60_000),
      },
      offlineVaultCollections: {
        adminCount: ADMIN_OFFLINE_COLLECTIONS.length,
        companyPcCount: COMPANY_PC_EMPLOYEE_COLLECTIONS.length,
      },
      knownListeners: [
        {
          name: "Analítica en vivo (presence)",
          route: "/admin/dashboard/analytics",
          bound: "limit(50) · últimos 5 min",
        },
        {
          name: "Analítica en vivo (page_views)",
          route: "/admin/dashboard/analytics",
          bound: "limit(30)",
        },
        {
          name: "Check-in en vivo (reservations)",
          route: "/admin/dashboard/tickets (solo modo Check-in)",
          bound: "where('tripId', '==', selectedTripId)",
        },
        {
          name: "Feed Comunidad (community_posts)",
          route: "/community",
          bound: "limit(60)",
        },
        {
          name: "Tómbola en vivo (settings/tombola_live)",
          route: "/raffles/live",
          bound: "1 documento",
        },
      ],
    },
  });
}

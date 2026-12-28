import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdminAuth, getFirebaseAdminDb } from "@/lib/firebase-admin";
import { getFreeEmailProviderConfig } from "@/lib/security-auth-server";
import { checkServerRateLimit, getTrustedClientIp } from "@/lib/server-rate-limit";
import {
  buildDirectResetUrl,
  buildPasswordResetEmailHtml,
  sendBrandedTransactionalEmail,
} from "@/lib/email-templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_ORIGIN = "https://yotellevo.cc";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function resolveSafeSiteOrigin(req: NextRequest): string {
  const origin = req.headers.get("origin")?.trim() || "";
  if (
    /^https:\/\/([a-z0-9-]+\.)*yotellevo\.cc$/i.test(origin) ||
    /^https:\/\/[a-z0-9-]+--yo-te-llevo-1021c\.[a-z0-9.-]+\.hosted\.app$/i.test(origin) ||
    /^http:\/\/localhost(:\d{2,5})?$/i.test(origin)
  ) {
    return origin;
  }
  return DEFAULT_ORIGIN;
}

async function getBrandLogoUrl(): Promise<string | null> {
  const adminDb = getFirebaseAdminDb();
  if (!adminDb) return null;
  try {
    const snap = await adminDb.collection("settings").doc("general").get();
    if (!snap.exists) return null;
    const raw = snap.data()?.logoUrl;
    if (typeof raw === "string" && /^https:\/\//i.test(raw.trim())) {
      return raw.trim();
    }
    return null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || !EMAIL_REGEX.test(email) || email.length > 254) {
    return NextResponse.json(
      { ok: false, error: "Ingresá un correo electrónico válido." },
      { status: 400 }
    );
  }

  const ip = getTrustedClientIp(req);
  const ipLimit = checkServerRateLimit({
    key: `password_reset_ip:${ip}`,
    maxRequests: 8,
    windowMs: 10 * 60_000,
    blockDurationMs: 10 * 60_000,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Demasiadas solicitudes. Esperá ${ipLimit.retryAfterSec} segundos e intentá nuevamente.`,
      },
      { status: 429 }
    );
  }

  const emailLimit = checkServerRateLimit({
    key: `password_reset_email:${email}`,
    maxRequests: 3,
    windowMs: 10 * 60_000,
    blockDurationMs: 10 * 60_000,
  });
  if (!emailLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Ya enviamos un enlace recientemente. Esperá ${emailLimit.retryAfterSec} segundos.`,
      },
      { status: 429 }
    );
  }

  const emailCfg = getFreeEmailProviderConfig();
  const adminAuth = getFirebaseAdminAuth();
  if (!emailCfg.provider || !emailCfg.apiKey || !adminAuth) {
    return NextResponse.json({ ok: false, fallbackToClient: true }, { status: 200 });
  }

  const siteOrigin = resolveSafeSiteOrigin(req);

  try {
    const firebaseLink = await adminAuth.generatePasswordResetLink(email, {
      url: `${siteOrigin}/auth/action`,
      handleCodeInApp: true,
    });

    const resetUrl = buildDirectResetUrl(firebaseLink, siteOrigin);
    const logoUrl = await getBrandLogoUrl();
    const html = buildPasswordResetEmailHtml({
      resetUrl,
      recipientEmail: email,
      logoUrl,
      siteUrl: siteOrigin,
    });

    const sendRes = await sendBrandedTransactionalEmail({
      to: email,
      subject: "Restablecé tu contraseña · YO TE LLEVO",
      html,
    });

    if (!sendRes.ok) {
      console.error("[Password Reset Email Error]:", sendRes.code, sendRes.error);
      return NextResponse.json(
        {
          ok: false,
          fallbackToClient: true,
          quotaExceeded: sendRes.code === "QUOTA_EXCEEDED",
        },
        { status: 200 }
      );
    }

    return NextResponse.json({ ok: true, provider: emailCfg.provider });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || "";
    if (code === "auth/user-not-found") {
      // Anti-enumeration: respond identically whether the email exists or not
      return NextResponse.json({ ok: true });
    }
    console.error("[Password Reset Error]:", code || (err as Error)?.message || err);
    return NextResponse.json({ ok: false, fallbackToClient: true }, { status: 200 });
  }
}

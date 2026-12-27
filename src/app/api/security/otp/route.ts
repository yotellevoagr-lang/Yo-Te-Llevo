import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { timingSafeEqualStr } from "@/lib/two-factor-utils";
import {
  getFreeEmailProviderConfig,
  verifyFirebaseUserBearer,
} from "@/lib/security-auth-server";
import { normalizeWhatsAppPhone } from "@/lib/whatsapp-bot-utils";
import {
  maskPhoneNumber,
  recordWhatsAppActivity,
  sendMetaWhatsAppPayload,
} from "@/lib/whatsapp-server";

export const runtime = "nodejs";

type OtpChannel = "email" | "whatsapp";

interface StoredOtpRecord {
  hash: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
  targetMasked: string;
}

const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 45 * 1000;
const EMAIL_OTP_TTL_MS = 10 * 60 * 1000;
const WA_OTP_TTL_MS = 5 * 60 * 1000;

const globalForOtp = globalThis as unknown as {
  __ytl2faOtpStore?: Map<string, StoredOtpRecord>;
  __ytl2faOtpPepper?: string;
};

function getOtpStore(): Map<string, StoredOtpRecord> {
  if (!globalForOtp.__ytl2faOtpStore) {
    globalForOtp.__ytl2faOtpStore = new Map();
  }
  return globalForOtp.__ytl2faOtpStore;
}

function getServerPepper(): string {
  if (!globalForOtp.__ytl2faOtpPepper) {
    globalForOtp.__ytl2faOtpPepper = crypto.randomBytes(32).toString("hex");
  }
  return globalForOtp.__ytl2faOtpPepper;
}

function hashOtp(uid: string, channel: OtpChannel, code: string): string {
  return crypto
    .createHmac("sha256", getServerPepper())
    .update(`${uid}:${channel}:${code}`)
    .digest("hex");
}

function maskEmail(email: string): string {
  const [local, domain] = String(email || "").split("@");
  if (!local || !domain) return "***";
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

async function sendFreeTransactionalEmail(params: {
  to: string;
  code: string;
  purposeLabel: string;
}): Promise<{ ok: boolean; code?: "EMAIL_NOT_CONFIGURED" | "PROVIDER_ERROR"; error?: string }> {
  const cfg = getFreeEmailProviderConfig();
  if (!cfg.provider || !cfg.apiKey) {
    return {
      ok: false,
      code: "EMAIL_NOT_CONFIGURED",
      error:
        "Para enviar códigos por correo gratis, agregá RESEND_API_KEY (o BREVO_API_KEY) en Settings → Secrets.",
    };
  }

  const subject = `${params.code} es tu código de verificación de YO TE LLEVO`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #0f172a;">
      <p style="font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: #64748b; margin: 0 0 8px;">YO TE LLEVO · Seguridad de Cuenta</p>
      <h2 style="font-size: 20px; margin: 0 0 12px;">${params.purposeLabel}</h2>
      <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 20px;">
        Ingresá el siguiente código de 6 dígitos para confirmar tu identidad. Expira en 10 minutos y es de un solo uso:
      </p>
      <div style="background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 10px; padding: 18px; text-align: center; font-size: 32px; font-weight: 700; letter-spacing: 0.3em; font-family: monospace; color: #0f172a;">
        ${params.code}
      </div>
      <p style="font-size: 12px; color: #64748b; margin-top: 20px; line-height: 1.5;">
        Si no solicitaste este código, podés ignorar este mensaje y te recomendamos cambiar tu contraseña.
      </p>
    </div>
  `;

  try {
    if (cfg.provider === "resend") {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: cfg.fromEmail,
          to: [params.to],
          subject,
          html,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        return {
          ok: false,
          code: "PROVIDER_ERROR",
          error: errData?.message || `Resend respondió con estado ${res.status}`,
        };
      }
      return { ok: true };
    }

    // Brevo free tier (300 emails/day free)
    const fromMatch = cfg.fromEmail.match(/^(.*)<([^>]+)>$/);
    const senderName = fromMatch ? fromMatch[1].trim() || "YO TE LLEVO" : "YO TE LLEVO";
    const senderEmail = fromMatch ? fromMatch[2].trim() : cfg.fromEmail;

    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": cfg.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: params.to }],
        subject,
        htmlContent: html,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return {
        ok: false,
        code: "PROVIDER_ERROR",
        error: errData?.message || `Brevo respondió con estado ${res.status}`,
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      code: "PROVIDER_ERROR",
      error: "No se pudo conectar con el proveedor de correo.",
    };
  }
}

export async function POST(request: NextRequest) {
  const user = await verifyFirebaseUserBearer(request);
  if (!user.ok) {
    return NextResponse.json({ ok: false, error: user.reason }, { status: 401 });
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }

  const action = String(body?.action || "");
  const store = getOtpStore();

  // --- Send Email OTP ---
  if (action === "send_email") {
    if (!user.email) {
      return NextResponse.json(
        { ok: false, error: "Tu cuenta no tiene un correo electrónico asociado." },
        { status: 400 }
      );
    }

    const key = `${user.uid}:email`;
    const existing = store.get(key);
    const now = Date.now();
    if (existing && now - existing.lastSentAt < RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((RESEND_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
      return NextResponse.json(
        {
          ok: false,
          code: "RATE_LIMITED",
          error: `Esperá ${waitSec} segundos antes de pedir un nuevo código.`,
        },
        { status: 429 }
      );
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const purpose =
      body?.purpose === "setup"
        ? "Activación de 2FA por correo"
        : "Verificación de inicio de sesión";

    const sendRes = await sendFreeTransactionalEmail({
      to: user.email,
      code,
      purposeLabel: purpose,
    });

    if (!sendRes.ok) {
      return NextResponse.json(
        { ok: false, code: sendRes.code, error: sendRes.error },
        { status: sendRes.code === "EMAIL_NOT_CONFIGURED" ? 503 : 502 }
      );
    }

    const targetMasked = maskEmail(user.email);
    store.set(key, {
      hash: hashOtp(user.uid, "email", code),
      expiresAt: now + EMAIL_OTP_TTL_MS,
      attempts: 0,
      lastSentAt: now,
      targetMasked,
    });

    return NextResponse.json({
      ok: true,
      channel: "email",
      targetMasked,
      expiresInSeconds: Math.floor(EMAIL_OTP_TTL_MS / 1000),
    });
  }

  // --- Send WhatsApp OTP ---
  if (action === "send_whatsapp") {
    const isSetup = body?.purpose === "setup";
    let targetPhoneRaw = isSetup ? String(body?.phone || "") : "";

    if (!isSetup) {
      // Never trust client-supplied phone during login 2FA: always read stored verified phone from Firestore
      const { getFirebaseAdminDb } = await import("@/lib/firebase-admin");
      const adminDb = getFirebaseAdminDb();
      const cols: Array<"admin" | "employees" | "passengers"> = ["admin", "employees", "passengers"];
      if (adminDb) {
        for (const col of cols) {
          const snap = await adminDb.collection(col).doc(user.uid).get();
          const storedPhone = snap.exists ? snap.data()?.twoFactor?.whatsappPhone : undefined;
          if (typeof storedPhone === "string" && storedPhone.trim()) {
            targetPhoneRaw = storedPhone.trim();
            break;
          }
        }
      } else {
        const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "yo-te-llevo-1021c";
        for (const col of cols) {
          try {
            const r = await fetch(
              `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${col}/${encodeURIComponent(user.uid)}`,
              { headers: { Authorization: `Bearer ${user.idToken}` }, cache: "no-store", signal: AbortSignal.timeout(5000) }
            );
            if (!r.ok) continue;
            const d = await r.json();
            const stored = d?.fields?.twoFactor?.mapValue?.fields?.whatsappPhone?.stringValue;
            if (stored && stored.trim()) {
              targetPhoneRaw = stored.trim();
              break;
            }
          } catch {}
        }
      }
      if (!targetPhoneRaw) {
        return NextResponse.json(
          {
            ok: false,
            error: "Tu cuenta no tiene un número de WhatsApp verificado configurado para 2FA.",
          },
          { status: 400 }
        );
      }
    }

    const normalizedPhone = normalizeWhatsAppPhone(targetPhoneRaw);
    if (!normalizedPhone) {
      return NextResponse.json(
        {
          ok: false,
          error: "Ingresá un número de WhatsApp válido (ej: 11 5555-1234).",
        },
        { status: 400 }
      );
    }

    const key = `${user.uid}:whatsapp`;
    const existing = store.get(key);
    const now = Date.now();
    if (existing && now - existing.lastSentAt < RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((RESEND_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
      return NextResponse.json(
        {
          ok: false,
          code: "RATE_LIMITED",
          error: `Esperá ${waitSec} segundos antes de pedir un nuevo código por WhatsApp.`,
        },
        { status: 429 }
      );
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const targetMasked = maskPhoneNumber(normalizedPhone);

    const waRes = await sendMetaWhatsAppPayload(normalizedPhone, {
      intent: "contact",
      text: `🔐 *Código de verificación YO TE LLEVO*\n\nTu código de seguridad es: *${code}*\n\nExpira en 5 minutos. No compartas este código con nadie.`,
    });

    recordWhatsAppActivity({
      direction: "outbound",
      phoneMasked: targetMasked,
      summary: "Código 2FA enviado al usuario",
      intent: "2fa_otp",
      status: waRes.ok
        ? "delivered"
        : waRes.code === "NOT_CONFIGURED"
        ? "not_configured"
        : "failed",
      error: waRes.error,
    });

    if (!waRes.ok) {
      return NextResponse.json(
        {
          ok: false,
          code: waRes.code === "NOT_CONFIGURED" ? "WHATSAPP_NOT_CONFIGURED" : "PROVIDER_ERROR",
          error:
            waRes.code === "NOT_CONFIGURED"
              ? "Para usar códigos por WhatsApp, configurá WHATSAPP_API_TOKEN y WHATSAPP_PHONE_NUMBER_ID en Settings → Secrets."
              : waRes.error || "No pudimos enviar el código por WhatsApp.",
        },
        { status: waRes.code === "NOT_CONFIGURED" ? 503 : 502 }
      );
    }

    store.set(key, {
      hash: hashOtp(user.uid, "whatsapp", code),
      expiresAt: now + WA_OTP_TTL_MS,
      attempts: 0,
      lastSentAt: now,
      targetMasked,
    });

    return NextResponse.json({
      ok: true,
      channel: "whatsapp",
      phoneNormalized: normalizedPhone,
      targetMasked,
      expiresInSeconds: Math.floor(WA_OTP_TTL_MS / 1000),
    });
  }

  // --- Verify Email or WhatsApp OTP ---
  if (action === "verify") {
    const channel: OtpChannel = body?.channel === "whatsapp" ? "whatsapp" : "email";
    const digits = String(body?.code || "").replace(/\D/g, "");
    if (!/^\d{6}$/.test(digits)) {
      return NextResponse.json(
        { ok: false, valid: false, error: "Ingresá el código de 6 dígitos." },
        { status: 400 }
      );
    }

    const key = `${user.uid}:${channel}`;
    const record = store.get(key);
    if (!record) {
      return NextResponse.json(
        { ok: false, valid: false, error: "No hay un código activo. Solicitá uno nuevo." },
        { status: 400 }
      );
    }

    if (Date.now() > record.expiresAt) {
      store.delete(key);
      return NextResponse.json(
        { ok: false, valid: false, error: "El código expiró. Solicitá uno nuevo." },
        { status: 410 }
      );
    }

    if (record.attempts >= MAX_ATTEMPTS) {
      store.delete(key);
      return NextResponse.json(
        {
          ok: false,
          valid: false,
          error: "Superaste los intentos permitidos. Solicitá un nuevo código.",
        },
        { status: 429 }
      );
    }

    const candidateHash = hashOtp(user.uid, channel, digits);
    if (!timingSafeEqualStr(candidateHash, record.hash)) {
      record.attempts += 1;
      store.set(key, record);
      return NextResponse.json(
        {
          ok: false,
          valid: false,
          error: `Código incorrecto. Te quedan ${Math.max(0, MAX_ATTEMPTS - record.attempts)} intentos.`,
        },
        { status: 400 }
      );
    }

    // Consume code immediately (single-use)
    store.delete(key);
    return NextResponse.json({ ok: true, valid: true, method: channel });
  }

  return NextResponse.json({ ok: false, error: "Acción OTP no soportada." }, { status: 400 });
}

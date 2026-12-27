import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdminAuth, getFirebaseAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseBearerToken } from "@/lib/server-auth";
import { checkServerRateLimit, getTrustedClientIp } from "@/lib/server-rate-limit";
import { getFreeEmailProviderConfig } from "@/lib/security-auth-server";
import { writeServerSecurityLog } from "@/lib/server-security-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CODE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_VERIFY_ATTEMPTS = 5;

function getCodePepper(): string {
  return (
    process.env.VERIFICATION_CODE_SECRET?.trim() ||
    process.env.DEV_PANEL_SESSION_SECRET?.trim() ||
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() ||
    "ytl-email-verify-v2"
  );
}

function hashVerificationCode(uid: string, code: string): string {
  return crypto
    .createHmac("sha256", getCodePepper())
    .update(`${uid}:${code}`)
    .digest("hex");
}

function timingSafeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(String(a), "utf8");
  const bufB = Buffer.from(String(b), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function sendVerificationCodeEmail(to: string, code: string): Promise<{ ok: boolean; error?: string }> {
  const cfg = getFreeEmailProviderConfig();
  if (!cfg.provider || !cfg.apiKey) {
    return { ok: false, error: "Proveedor de correo transaccional no configurado." };
  }

  const subject = `${code} es tu código de verificación de correo - YO TE LLEVO`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #0f172a;">
      <p style="font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: #64748b; margin: 0 0 8px;">YO TE LLEVO · Verificación de Correo</p>
      <h2 style="font-size: 20px; margin: 0 0 12px;">Confirmá tu dirección de email</h2>
      <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 20px;">
        Ingresá este código de 6 dígitos en la web para activar tu cuenta. Expira en 15 minutos y es de un solo uso:
      </p>
      <div style="background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 10px; padding: 18px; text-align: center; font-size: 32px; font-weight: 700; letter-spacing: 0.3em; font-family: monospace; color: #0f172a;">
        ${code}
      </div>
      <p style="font-size: 12px; color: #64748b; margin-top: 20px;">
        Si no creaste esta cuenta, podés ignorar este mensaje.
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
        body: JSON.stringify({ from: cfg.fromEmail, to: [to], subject, html }),
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      return res.ok ? { ok: true } : { ok: false, error: `Error del proveedor de correo (${res.status}).` };
    }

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
        to: [{ email: to }],
        subject,
        htmlContent: html,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    return res.ok ? { ok: true } : { ok: false, error: `Error del proveedor de correo (${res.status}).` };
  } catch {
    return { ok: false, error: "Error conectando con el proveedor de correo." };
  }
}

/**
 * POST /api/verify-email
 * Requires an authenticated Firebase Bearer token (cannot verify or issue codes for another user!).
 * Actions:
 *  - "send": generates a cryptographically secure 6-digit code server-side, stores its HMAC hash
 *            with 15m TTL & attempt counter in server-only `verification_codes/{uid}`, and emails it.
 *  - "verify" (default): verifies the caller's own code with constant-time comparison,
 *            enforces attempt limits & expiration, marks `emailVerified: true`, and deletes the code.
 */
export async function POST(req: NextRequest) {
  const ip = getTrustedClientIp(req);
  const ipLimit = checkServerRateLimit({
    key: `verify_email_ip:${ip}`,
    maxRequests: 20,
    windowMs: 10 * 60_000,
    blockDurationMs: 10 * 60_000,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: `Demasiados intentos. Esperá ${ipLimit.retryAfterSec} segundos.` },
      { status: 429 }
    );
  }

  // Always verify account ownership via Firebase Bearer token
  const authRes = await verifyFirebaseBearerToken(req, { requireEmailVerified: false });
  if (!authRes.ok) {
    return NextResponse.json(
      { error: "Iniciá sesión en tu cuenta para verificar tu correo electrónico." },
      { status: 401 }
    );
  }

  const adminDb = getFirebaseAdminDb();
  const adminAuth = getFirebaseAdminAuth();
  if (!adminDb || !adminAuth) {
    return NextResponse.json(
      { error: "Servicio de verificación no disponible en este momento." },
      { status: 503 }
    );
  }

  let body: { action?: unknown; code?: unknown; uid?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  const uid = authRes.user.uid;
  const email = authRes.user.email;

  // Explicitly block attempts to target a different UID
  if (typeof body?.uid === "string" && body.uid.trim() && body.uid.trim() !== uid) {
    await writeServerSecurityLog({
      role: "client",
      actorId: uid,
      actorEmail: email,
      action: "email_verification_mismatch",
      detail: `Intento de verificar otro UID (${body.uid.trim().slice(0, 40)}).`,
      severity: "warning",
    });
    return NextResponse.json(
      { error: "No podés verificar el correo electrónico de otra cuenta." },
      { status: 403 }
    );
  }

  if (authRes.user.emailVerified) {
    return NextResponse.json({ success: true, alreadyVerified: true });
  }

  const action = body?.action === "send" ? "send" : "verify";
  const docRef = adminDb.collection("verification_codes").doc(uid);

  try {
    if (action === "send") {
      if (!email) {
        return NextResponse.json({ error: "Tu cuenta no tiene un correo asociado." }, { status: 400 });
      }

      const existingSnap = await docRef.get();
      const nowMs = Date.now();
      if (existingSnap.exists) {
        const prev = existingSnap.data() || {};
        const lastSentMs = typeof prev.lastSentAtMs === "number" ? prev.lastSentAtMs : 0;
        if (nowMs - lastSentMs < RESEND_COOLDOWN_MS) {
          const waitSec = Math.ceil((RESEND_COOLDOWN_MS - (nowMs - lastSentMs)) / 1000);
          return NextResponse.json(
            { error: `Esperá ${waitSec} segundos antes de solicitar un nuevo código.` },
            { status: 429 }
          );
        }
      }

      const code = String(crypto.randomInt(100000, 1000000));
      const sendRes = await sendVerificationCodeEmail(email, code);
      if (!sendRes.ok) {
        return NextResponse.json(
          {
            success: false,
            codeSent: false,
            error: "Usá el enlace de verificación enviado por Firebase a tu correo electrónico.",
          },
          { status: 503 }
        );
      }

      await docRef.set({
        codeHash: hashVerificationCode(uid, code),
        email,
        attempts: 0,
        lastSentAtMs: nowMs,
        expiresAtMs: nowMs + CODE_TTL_MS,
        createdAt: new Date(nowMs),
      });

      return NextResponse.json({
        success: true,
        codeSent: true,
        expiresInSeconds: Math.floor(CODE_TTL_MS / 1000),
      });
    }

    // --- ACTION: VERIFY ---
    const userLimit = checkServerRateLimit({
      key: `verify_email_uid:${uid}`,
      maxRequests: 10,
      windowMs: 10 * 60_000,
      blockDurationMs: 10 * 60_000,
    });
    if (!userLimit.allowed) {
      return NextResponse.json(
        { error: `Demasiados intentos fallidos. Esperá ${userLimit.retryAfterSec} segundos.` },
        { status: 429 }
      );
    }

    const code = typeof body?.code === "string" ? body.code.replace(/\D/g, "") : "";
    if (!/^\d{6}$/.test(code)) {
      return NextResponse.json({ error: "Ingresá un código válido de 6 dígitos." }, { status: 400 });
    }

    const codeDoc = await docRef.get();
    if (!codeDoc.exists) {
      return NextResponse.json(
        { error: "No hay un código activo. Solicitá uno nuevo." },
        { status: 404 }
      );
    }

    const data = codeDoc.data() || {};
    const nowMs = Date.now();
    const expiresAtMs =
      typeof data.expiresAtMs === "number"
        ? data.expiresAtMs
        : data.expiresAt?.toDate
        ? data.expiresAt.toDate().getTime()
        : 0;

    if (!expiresAtMs || nowMs > expiresAtMs) {
      await docRef.delete();
      return NextResponse.json(
        { error: "El código expiró. Solicitá uno nuevo." },
        { status: 410 }
      );
    }

    const attempts = Number(data.attempts) || 0;
    if (attempts >= MAX_VERIFY_ATTEMPTS) {
      await docRef.delete();
      return NextResponse.json(
        { error: "Superaste el límite de intentos. Solicitá un nuevo código." },
        { status: 429 }
      );
    }

    // Only accept hashed server-generated codes (reject any legacy unhashed client-written docs)
    const storedHash = typeof data.codeHash === "string" ? data.codeHash : "";
    if (!storedHash || storedHash.length !== 64) {
      await docRef.delete();
      return NextResponse.json(
        { error: "El código anterior fue invalidado por seguridad. Solicitá uno nuevo." },
        { status: 410 }
      );
    }

    const candidateHash = hashVerificationCode(uid, code);
    if (!timingSafeEqualHex(candidateHash, storedHash)) {
      const nextAttempts = attempts + 1;
      if (nextAttempts >= MAX_VERIFY_ATTEMPTS) {
        await docRef.delete();
        return NextResponse.json(
          { error: "Superaste el límite de intentos. Solicitá un nuevo código." },
          { status: 429 }
        );
      }
      await docRef.update({ attempts: nextAttempts });
      return NextResponse.json(
        {
          error: `Código incorrecto. Te quedan ${MAX_VERIFY_ATTEMPTS - nextAttempts} intentos.`,
        },
        { status: 400 }
      );
    }

    await adminAuth.updateUser(uid, { emailVerified: true });
    await docRef.delete(); // Single-use invalidation

    await writeServerSecurityLog({
      role: "client",
      actorId: uid,
      actorEmail: email,
      action: "email_verified",
      detail: "Correo electrónico verificado mediante código seguro de un solo uso.",
      severity: "info",
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[api/verify-email] Error:", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ error: "Error interno del servidor." }, { status: 500 });
  }
}

import { getFreeEmailProviderConfig } from "./security-auth-server";

const DEFAULT_SITE_URL = "https://yotellevo.cc";
const DEFAULT_LOGO_URL = "https://yotellevo.cc/api/pwa/icon?size=192";

export function escapeEmailHtml(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHttpsUrl(raw?: string | null, fallback = DEFAULT_LOGO_URL): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  return fallback;
}

/**
 * Rewrites a Firebase Auth `firebaseapp.com/__/auth/action` reset link into a clean
 * direct link on the agency's own domain (`/auth/action?mode=resetPassword&oobCode=...`).
 */
export function buildDirectResetUrl(firebaseActionLink: string, siteOrigin = DEFAULT_SITE_URL): string {
  try {
    const parsed = new URL(firebaseActionLink);
    const oobCode = parsed.searchParams.get("oobCode");
    if (!oobCode) return firebaseActionLink;
    const cleanOrigin = siteOrigin.replace(/\/+$/, "");
    const mode = parsed.searchParams.get("mode") || "resetPassword";
    return `${cleanOrigin}/auth/action?mode=${encodeURIComponent(mode)}&oobCode=${encodeURIComponent(oobCode)}`;
  } catch {
    return firebaseActionLink;
  }
}

export function renderYtlBrandedEmailHtml(opts: {
  preheader: string;
  badge: string;
  title: string;
  bodyHtml: string;
  footerNote: string;
  logoUrl?: string | null;
  siteUrl?: string;
}): string {
  const safeLogo = escapeEmailHtml(sanitizeHttpsUrl(opts.logoUrl, DEFAULT_LOGO_URL));
  const safeSite = escapeEmailHtml(sanitizeHttpsUrl(opts.siteUrl, DEFAULT_SITE_URL).replace(/\/+$/, ""));
  const safePreheader = escapeEmailHtml(opts.preheader);
  const safeBadge = escapeEmailHtml(opts.badge);
  const safeTitle = escapeEmailHtml(opts.title);
  const safeFooterNote = escapeEmailHtml(opts.footerNote);

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle} · YO TE LLEVO</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${safePreheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 8px 24px rgba(15,23,42,0.06);">
          <!-- Top accent bar -->
          <tr>
            <td style="height:4px;background:linear-gradient(90deg,#E95289 0%,#f43f5e 55%,#fb7185 100%);background-color:#E95289;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <!-- Brand header -->
          <tr>
            <td style="background-color:#0f172a;padding:24px 28px;text-align:center;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center">
                <tr>
                  <td style="padding-right:12px;vertical-align:middle;">
                    <img src="${safeLogo}" alt="YO TE LLEVO" width="44" height="44" style="display:block;width:44px;height:44px;border-radius:10px;border:1px solid rgba(255,255,255,0.18);object-fit:cover;" />
                  </td>
                  <td style="text-align:left;vertical-align:middle;">
                    <div style="font-size:18px;font-weight:800;letter-spacing:0.06em;color:#ffffff;line-height:1.15;">YO TE LLEVO</div>
                    <div style="font-size:11px;font-weight:500;letter-spacing:0.04em;color:#cbd5e1;margin-top:2px;">Agencia de Viajes y Turismo</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Main body -->
          <tr>
            <td style="padding:28px 28px 24px;">
              <div style="display:inline-block;background-color:#fdf2f8;color:#be185d;border:1px solid #fbcfe8;border-radius:999px;padding:4px 12px;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;margin-bottom:14px;">
                ${safeBadge}
              </div>
              <h1 style="margin:0 0 12px;font-size:22px;font-weight:800;line-height:1.25;color:#0f172a;">
                ${safeTitle}
              </h1>
              ${opts.bodyHtml}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px;border-top:1px solid #e2e8f0;padding-top:16px;">
                <tr>
                  <td style="font-size:12px;line-height:1.55;color:#64748b;">
                    ${safeFooterNote}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background-color:#f8fafc;padding:18px 28px;border-top:1px solid #e2e8f0;text-align:center;">
              <p style="margin:0 0 4px;font-size:12px;font-weight:600;color:#334155;">
                Equipo de YO TE LLEVO
              </p>
              <p style="margin:0;font-size:11px;color:#64748b;">
                <a href="${safeSite}" style="color:#E95289;text-decoration:none;font-weight:600;">yotellevo.cc</a>
                &nbsp;·&nbsp; Correo automático, por favor no respondas a este mensaje.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildPasswordResetEmailHtml(params: {
  resetUrl: string;
  recipientEmail?: string;
  logoUrl?: string | null;
  siteUrl?: string;
}): string {
  const safeUrl = escapeEmailHtml(params.resetUrl);
  const safeEmail = params.recipientEmail ? escapeEmailHtml(params.recipientEmail) : "";
  const accountLine = safeEmail
    ? `Recibimos un pedido para restablecer la contraseña de tu cuenta <strong style="color:#0f172a;">${safeEmail}</strong>.`
    : `Recibimos un pedido para restablecer la contraseña de tu cuenta en <strong style="color:#0f172a;">YO TE LLEVO</strong>.`;

  const bodyHtml = `
    <p style="margin:0 0 18px;font-size:14px;line-height:1.65;color:#334155;">
      ${accountLine} Hacé clic en el botón de abajo para elegir una nueva clave de forma segura:
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;">
      <tr>
        <td align="center">
          <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#E95289;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:14px 28px;border-radius:12px;box-shadow:0 4px 12px rgba(233,82,137,0.32);">
            Restablecer mi contraseña
          </a>
        </td>
      </tr>
    </table>
    <div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;margin-top:16px;">
      <p style="margin:0 0 6px;font-size:11px;font-weight:600;color:#475569;">
        ¿El botón no funciona? Copiá y pegá este enlace en tu navegador:
      </p>
      <p style="margin:0;font-size:11px;line-height:1.45;word-break:break-all;">
        <a href="${safeUrl}" style="color:#be185d;text-decoration:underline;">${safeUrl}</a>
      </p>
    </div>
  `;

  return renderYtlBrandedEmailHtml({
    preheader: "Tocá el botón para crear tu nueva contraseña en YO TE LLEVO.",
    badge: "Recuperación de Cuenta",
    title: "Restablecé tu contraseña",
    bodyHtml,
    footerNote:
      "Si no pediste restablecer tu contraseña, podés ignorar este correo tranquilamente: tu cuenta sigue protegida y tu clave actual no cambió.",
    logoUrl: params.logoUrl,
    siteUrl: params.siteUrl,
  });
}

export function buildVerifyEmailCodeHtml(params: {
  code: string;
  logoUrl?: string | null;
  siteUrl?: string;
}): string {
  const safeCode = escapeEmailHtml(params.code);
  const bodyHtml = `
    <p style="margin:0 0 18px;font-size:14px;line-height:1.65;color:#334155;">
      Ingresá este código de 6 dígitos en la web para confirmar tu dirección de correo electrónico y activar tu cuenta. Expira en <strong style="color:#0f172a;">15 minutos</strong> y es de un solo uso:
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;">
      <tr>
        <td style="background-color:#fdf2f8;border:2px dashed #f472b6;border-radius:14px;padding:20px;text-align:center;">
          <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:34px;font-weight:800;letter-spacing:0.32em;color:#9d174d;padding-left:0.32em;">
            ${safeCode}
          </div>
        </td>
      </tr>
    </table>
    <p style="margin:0;font-size:13px;line-height:1.55;color:#475569;">
      Por tu seguridad, nunca compartas este código con otras personas.
    </p>
  `;

  return renderYtlBrandedEmailHtml({
    preheader: `${params.code} es tu código para verificar tu cuenta en YO TE LLEVO.`,
    badge: "Verificación de Correo",
    title: "Confirmá tu email",
    bodyHtml,
    footerNote:
      "Si no creaste una cuenta en YO TE LLEVO, podés ignorar este mensaje sin ningún problema.",
    logoUrl: params.logoUrl,
    siteUrl: params.siteUrl,
  });
}

export function buildSecurityOtpEmailHtml(params: {
  code: string;
  purposeLabel: string;
  logoUrl?: string | null;
  siteUrl?: string;
}): string {
  const safeCode = escapeEmailHtml(params.code);
  const bodyHtml = `
    <p style="margin:0 0 18px;font-size:14px;line-height:1.65;color:#334155;">
      Ingresá el siguiente código de 6 dígitos para confirmar tu identidad. Expira en <strong style="color:#0f172a;">10 minutos</strong> y es de un solo uso:
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;">
      <tr>
        <td style="background-color:#f8fafc;border:2px solid #cbd5e1;border-radius:14px;padding:20px;text-align:center;">
          <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:34px;font-weight:800;letter-spacing:0.32em;color:#0f172a;padding-left:0.32em;">
            ${safeCode}
          </div>
        </td>
      </tr>
    </table>
    <p style="margin:0;font-size:13px;line-height:1.55;color:#475569;">
      Nunca te vamos a pedir este código por teléfono ni por WhatsApp.
    </p>
  `;

  return renderYtlBrandedEmailHtml({
    preheader: `${params.code} es tu código de seguridad de YO TE LLEVO.`,
    badge: "Seguridad de Cuenta",
    title: params.purposeLabel,
    bodyHtml,
    footerNote:
      "Si no solicitaste este código, te recomendamos ignorar este mensaje y cambiar tu contraseña desde tu perfil.",
    logoUrl: params.logoUrl,
    siteUrl: params.siteUrl,
  });
}

export async function sendBrandedTransactionalEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<{
  ok: boolean;
  code?: "EMAIL_NOT_CONFIGURED" | "QUOTA_EXCEEDED" | "PROVIDER_ERROR";
  error?: string;
}> {
  const cfg = getFreeEmailProviderConfig();
  if (!cfg.provider || !cfg.apiKey) {
    return {
      ok: false,
      code: "EMAIL_NOT_CONFIGURED",
      error: "Proveedor de correo transaccional no configurado (BREVO_API_KEY o RESEND_API_KEY).",
    };
  }

  const isQuotaError = (status: number, message: string): boolean =>
    status === 402 ||
    status === 429 ||
    /\b(limit|quota|credit|credits|exceeded|daily|max)\b/i.test(message);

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
          subject: params.subject,
          html: params.html,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const errMsg = String(errData?.message || `Resend respondió con estado ${res.status}`);
        return {
          ok: false,
          code: isQuotaError(res.status, errMsg) ? "QUOTA_EXCEEDED" : "PROVIDER_ERROR",
          error: errMsg,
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
        subject: params.subject,
        htmlContent: params.html,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      const errMsg = String(errData?.message || `Brevo respondió con estado ${res.status}`);
      return {
        ok: false,
        code: isQuotaError(res.status, errMsg) ? "QUOTA_EXCEEDED" : "PROVIDER_ERROR",
        error: errMsg,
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

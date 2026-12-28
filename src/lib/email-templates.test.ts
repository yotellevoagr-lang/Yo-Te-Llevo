import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildDirectResetUrl,
  buildPasswordResetEmailHtml,
  buildSecurityOtpEmailHtml,
  buildVerifyEmailCodeHtml,
  escapeEmailHtml,
} from "./email-templates";

describe("email-templates", () => {
  it("escapes HTML special characters safely", () => {
    assert.equal(
      escapeEmailHtml(`<script>alert("x")</script> & 'test'`),
      `&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;test&#39;`
    );
  });

  it("rewrites firebaseapp.com password reset links to yotellevo.cc direct URL", () => {
    const firebaseUrl =
      "https://yo-te-llevo-1021c.firebaseapp.com/__/auth/action?apiKey=TEST&mode=resetPassword&oobCode=ABC_123-xyz&continueUrl=https%3A%2F%2Fyotellevo.cc%2Fauth%2Faction";
    assert.equal(
      buildDirectResetUrl(firebaseUrl, "https://yotellevo.cc"),
      "https://yotellevo.cc/auth/action?mode=resetPassword&oobCode=ABC_123-xyz"
    );

    const invalidUrl = "not-a-url";
    assert.equal(buildDirectResetUrl(invalidUrl, "https://yotellevo.cc"), invalidUrl);
  });

  it("builds branded HTML password reset email with button and escaped inputs", () => {
    const html = buildPasswordResetEmailHtml({
      resetUrl: "https://yotellevo.cc/auth/action?mode=resetPassword&oobCode=CODE1",
      recipientEmail: `user+test@example.com`,
      logoUrl: "javascript:alert(1)",
    });

    assert.ok(html.includes("YO TE LLEVO"));
    assert.ok(html.includes("Restablecer mi contraseña"));
    assert.ok(html.includes("https://yotellevo.cc/auth/action?mode=resetPassword&amp;oobCode=CODE1"));
    assert.ok(!html.includes("javascript:alert(1)"));
    assert.ok(html.includes("https://yotellevo.cc/api/pwa/icon?size=192"));
  });

  it("builds branded verification and 2FA OTP emails containing the 6-digit code", () => {
    const verifyHtml = buildVerifyEmailCodeHtml({ code: "482910" });
    assert.ok(verifyHtml.includes("482910"));
    assert.ok(verifyHtml.includes("Confirmá tu email"));
    assert.ok(verifyHtml.includes("15 minutos"));

    const otpHtml = buildSecurityOtpEmailHtml({
      code: "731524",
      purposeLabel: "Verificación <2FA>",
    });
    assert.ok(otpHtml.includes("731524"));
    assert.ok(otpHtml.includes("Verificación &lt;2FA&gt;"));
    assert.ok(otpHtml.includes("10 minutos"));
  });
});

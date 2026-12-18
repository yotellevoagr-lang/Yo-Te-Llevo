import type { NextRequest } from "next/server";
import { getExpectedOrigin } from "@/lib/social-oauth";

/**
 * Verifies that state-changing social-stream requests come from a trusted
 * same-origin browser context (matching configured APP_URL or the active host).
 */
export function isTrustedSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  if (origin === getExpectedOrigin()) return true;

  try {
    const parsedOrigin = new URL(origin);
    const reqHost = (
      request.headers.get("x-forwarded-host") ||
      request.headers.get("host") ||
      ""
    )
      .split(",")[0]
      .trim();

    if (!reqHost || parsedOrigin.host !== reqHost) return false;
    if (parsedOrigin.protocol === "https:") return true;
    if (
      parsedOrigin.protocol === "http:" &&
      (parsedOrigin.hostname === "localhost" || parsedOrigin.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

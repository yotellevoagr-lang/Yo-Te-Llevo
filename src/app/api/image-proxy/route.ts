import { NextRequest, NextResponse } from "next/server";
import { isDelinquentStorageUrl } from "@/lib/utils";
import { checkServerRateLimit, getTrustedClientIp } from "@/lib/server-rate-limit";
import {
  readBoundedResponseBuffer,
  validateSafeOutboundHttpsUrl,
} from "@/lib/server-security-utils";

export const runtime = "nodejs";

const ALLOWED_IMAGE_HOSTS = [
  "firebasestorage.googleapis.com",
  "lh3.googleusercontent.com",
  "images.unsplash.com",
  "cdn.yotellevo.cc",
] as const;

const ALLOWED_RASTER_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

const MAX_PROXY_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB

function isAllowedOwnStorageBucket(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  if (host !== "firebasestorage.googleapis.com") return true;
  const projectBucket = (
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "yo-te-llevo-1021c.firebasestorage.app"
  ).toLowerCase();
  const legacyBucket = "yo-te-llevo-1021c.appspot.com";
  const path = decodeURIComponent(url.pathname).toLowerCase();
  return (
    path.startsWith(`/v0/b/${projectBucket}/o/`) ||
    path.startsWith(`/v0/b/${legacyBucket}/o/`)
  );
}

/**
 * GET /api/image-proxy?url=<https-url>
 * Strictly hardened raster-only image proxy:
 * - Rate-limited per IP
 * - Blocks SSRF (DNS/IP check, HTTPS only, no redirects, own Firebase bucket only)
 * - Blocks SVG/HTML/JS XSS and unbounded video streaming (max 8 MB)
 * - Forces `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`
 */
export async function GET(req: NextRequest) {
  const ip = getTrustedClientIp(req);
  const rate = checkServerRateLimit({
    key: `image_proxy:${ip}`,
    maxRequests: 60,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return new NextResponse("Demasiadas solicitudes", { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const imageUrl = searchParams.get("url")?.trim();

  if (!imageUrl || imageUrl.length > 2048) {
    return new NextResponse("URL no proporcionada o inválida", { status: 400 });
  }

  if (isDelinquentStorageUrl(imageUrl)) {
    return new NextResponse("Recurso no disponible", { status: 410 });
  }

  const urlCheck = await validateSafeOutboundHttpsUrl(imageUrl, {
    allowedHosts: ALLOWED_IMAGE_HOSTS,
    resolveDns: true,
  });

  if (!urlCheck.ok || !isAllowedOwnStorageBucket(urlCheck.url)) {
    return new NextResponse("URL no permitida", { status: 403 });
  }

  try {
    const response = await fetch(urlCheck.url.toString(), {
      method: "GET",
      redirect: "manual", // Never follow redirects to prevent SSRF pivot
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "image/webp,image/png,image/jpeg,image/gif,image/avif" },
    });

    if (response.status >= 300 && response.status < 400) {
      return new NextResponse("Redirecciones no permitidas", { status: 403 });
    }

    if (!response.ok) {
      return new NextResponse("No se pudo obtener la imagen", { status: 404 });
    }

    const rawContentType = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!ALLOWED_RASTER_MIME.has(rawContentType)) {
      return new NextResponse("Tipo de contenido no permitido", { status: 415 });
    }

    const bounded = await readBoundedResponseBuffer(response, MAX_PROXY_IMAGE_BYTES);
    if (!bounded.ok) {
      return new NextResponse(bounded.reason, { status: 413 });
    }

    const headers = new Headers();
    headers.set("Content-Type", rawContentType);
    headers.set("Cache-Control", "public, max-age=3600");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Content-Security-Policy", "default-src 'none'; sandbox");

    return new NextResponse(new Uint8Array(bounded.buffer), { status: 200, headers });
  } catch {
    return new NextResponse("Error interno del servidor", { status: 500 });
  }
}
